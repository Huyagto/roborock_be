import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const LOG_DIR = path.resolve(process.cwd(), "storage", "logs");
const ERROR_LOG_FILE = path.join(LOG_DIR, "error.log");

async function ensureLogDir() {
  await mkdir(LOG_DIR, { recursive: true });
}

async function appendErrorLog(entry) {
  await ensureLogDir();
  await appendFile(ERROR_LOG_FILE, `${JSON.stringify(entry)}\n`, "utf8");
}

async function readErrorLogs(limit = 100) {
  try {
    const content = await readFile(ERROR_LOG_FILE, "utf8");
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, index) => {
        try {
          return JSON.parse(line);
        } catch {
          return { id: `legacy-${index}`, level: "error", message: line, createdAt: null };
        }
      })
      .slice(-Number(limit || 100))
      .reverse();
  } catch {
    return [];
  }
}

export {
  ERROR_LOG_FILE,
  appendErrorLog,
  readErrorLogs,
};
