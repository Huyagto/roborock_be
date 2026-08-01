import * as repo from "@/modules/access-management/repository/access-management.repository.js";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { readErrorLogs } from "@/shared/system/error-log.service.js";
import { pagination } from "@/shared/utils/pagination.js";
import { getOnlineUserIds } from "@/shared/realtime/event-bus.js";

import {
  auditLogDto,
  loginLogDto,
} from "./access-management.helpers.js";

const BACKUP_DIR = path.resolve(process.cwd(), "storage", "system-backups");

function topologicalSortTables(tableNames, dependencies) {
  const names = [...new Set(tableNames)];
  const incoming = new Map(names.map((name) => [name, 0]));
  const outgoing = new Map(names.map((name) => [name, new Set()]));

  dependencies.forEach((item) => {
    const tableName = item.table_name || item.tableName;
    const dependsOn = item.depends_on || item.dependsOn;
    if (!incoming.has(tableName) || !incoming.has(dependsOn)) return;
    if (outgoing.get(dependsOn).has(tableName)) return;
    outgoing.get(dependsOn).add(tableName);
    incoming.set(tableName, incoming.get(tableName) + 1);
  });

  const queue = names.filter((name) => incoming.get(name) === 0);
  const result = [];

  while (queue.length) {
    const current = queue.shift();
    result.push(current);
    outgoing.get(current).forEach((next) => {
      incoming.set(next, incoming.get(next) - 1);
      if (incoming.get(next) === 0) queue.push(next);
    });
  }

  return result.length === names.length ? result : names;
}

async function ensureBackupDir() {
  await mkdir(BACKUP_DIR, { recursive: true });
}

async function listAuditLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const { items, total } = await repo.listAuditLogs({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map(auditLogDto),
    pagination: pagination(page, limit, total),
  };
}

async function listStaffChangeHistory(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const trackedActions = [
    "user.create",
    "user.profile.update",
    "user.role.update",
    "user.branches.replace",
  ];

  const { items, total } = await repo.listAuditLogs({
    ...query,
    actions: trackedActions,
    skip: (page - 1) * limit,
    take: limit,
  });

  return {
    items: items.map(auditLogDto),
    pagination: pagination(page, limit, total),
  };
}

async function listLoginLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const { items, total } = await repo.listLoginLogs({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  const onlineUserIds = await getOnlineUserIds();
  return {
    items: items.map((item) => ({
      ...loginLogDto(item),
      online: onlineUserIds.has(Number(item.userId || item.user?.id)),
    })),
    pagination: pagination(page, limit, total),
  };
}

async function listErrorLogs(query = {}) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const allItems = await readErrorLogs();
  const filteredItems = allItems.filter((item) => {
    const createdAt = item.createdAt ? new Date(item.createdAt) : null;
    if (!createdAt || Number.isNaN(createdAt.getTime())) return !query.from && !query.to;
    if (query.from && createdAt < query.from) return false;
    if (query.to && createdAt > query.to) return false;
    return true;
  });
  const start = (page - 1) * limit;
  const items = filteredItems.slice(start, start + limit);
  return {
    items,
    pagination: pagination(page, limit, filteredItems.length),
  };
}

async function listSystemBackups() {
  await ensureBackupDir();
  const files = await readdir(BACKUP_DIR);
  const backups = await Promise.all(
    files
      .filter((fileName) => fileName.endsWith(".json"))
      .map(async (fileName) => {
        const filePath = path.join(BACKUP_DIR, fileName);
        const fileStat = await stat(filePath);
        return {
          fileName,
          sizeBytes: fileStat.size,
          createdAt: fileStat.birthtime,
          updatedAt: fileStat.mtime,
        };
      }),
  );

  return backups.sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt));
}

async function createSystemBackup(actor) {
  await ensureBackupDir();

  const tableNames = (await repo.listPublicTables()).map((item) => item.table_name || item.tableName);
  const dependencies = await repo.listTableDependencies();
  const orderedTables = topologicalSortTables(tableNames, dependencies);
  const tables = {};

  for (const tableName of orderedTables) {
    tables[tableName] = await repo.listTableRows(tableName);
  }

  const snapshot = {
    meta: {
      version: 1,
      createdAt: new Date().toISOString(),
      createdBy: actor?.userId || null,
      tableCount: orderedTables.length,
    },
    tables,
  };

  const fileName = `system-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  const filePath = path.join(BACKUP_DIR, fileName);
  await writeFile(filePath, JSON.stringify(snapshot, null, 2), "utf8");

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "system.backup.create",
    description: `Created system backup ${fileName}`,
    newValue: { fileName, tableCount: orderedTables.length },
    ipAddress: actor?.ipAddress,
  });

  return {
    fileName,
    filePath,
    tableCount: orderedTables.length,
    createdAt: snapshot.meta.createdAt,
  };
}

async function restoreSystemBackup({ fileName }, actor) {
  await ensureBackupDir();
  const filePath = path.join(BACKUP_DIR, fileName);
  const snapshot = JSON.parse(await readFile(filePath, "utf8"));
  const tableNames = Object.keys(snapshot.tables || {});
  const dependencies = await repo.listTableDependencies();
  const orderedTables = topologicalSortTables(tableNames, dependencies);

  await repo.truncateTables([...orderedTables].reverse());

  for (const tableName of orderedTables) {
    const rows = snapshot.tables?.[tableName] || [];
    for (const row of rows) {
      await repo.insertTableRow(tableName, row);
    }
    await repo.syncTableSequence(tableName);
  }

  await recordAudit({
    userId: actor?.userId,
    module: "access-management",
    action: "system.backup.restore",
    description: `Restored system backup ${fileName}`,
    newValue: { fileName, tableCount: orderedTables.length },
    ipAddress: actor?.ipAddress,
  });

  return {
    fileName,
    restoredAt: new Date().toISOString(),
    tableCount: orderedTables.length,
  };
}

export {
  createSystemBackup,
  listAuditLogs,
  listErrorLogs,
  listLoginLogs,
  listStaffChangeHistory,
  listSystemBackups,
  restoreSystemBackup,
};

