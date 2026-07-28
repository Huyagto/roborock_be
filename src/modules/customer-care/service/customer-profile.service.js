import * as repo from "@/modules/customer-care/repository/customer-care.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { listDeviceUnits } from "@/shared/domain/device-code.js";
import bcrypt from "bcryptjs";
import env from "@/config/env.js";
import { getScope } from "@/modules/customer-care/service/customer-care-scope.service.js";
import { toNumber } from "@/modules/customer-care/domain/customer-care.policy.js";

async function listCustomers(userId, query = {}) {
  await getScope(userId);
  const customers = await repo.listCustomers(query);
  return customers.map((customer) => ({
    ...customer,
    phone: customer.profiles?.[0]?.phone || null,
    address: customer.profiles?.[0]?.address || null,
    orders: customer.orders.map((order) => ({ ...order, totalAmount: toNumber(order.totalAmount) })),
  }));
}

async function createCustomer(userId, payload) {
  await getScope(userId);
  const password = await bcrypt.hash(`customer-${Date.now()}`, Number(env.BCRYPT_SALT_ROUNDS));
  const created = await repo.createCustomer({
    fullName: payload.fullName,
    email: payload.email,
    phone: payload.phone,
    address: payload.address,
    status: payload.status,
    password,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer.create",
    description: `Created customer ${created.email}`,
    newValue: { id: created.id, email: created.email, fullName: created.fullName },
  });

  return {
    ...created,
    phone: created.profiles?.[0]?.phone || null,
    address: created.profiles?.[0]?.address || null,
  };
}

async function updateCustomer(userId, id, payload) {
  await getScope(userId);
  const current = await repo.getCustomerById(id);
  if (!current) {
    throw { status: 404, message: "Customer not found", code: "RESOURCE_NOT_FOUND" };
  }

  const updated = await repo.updateCustomer(id, payload);
  await recordAudit({
    userId,
    module: "workbench",
    action: "customer.update",
    description: `Updated customer ${updated.email}`,
    oldValue: current,
    newValue: updated,
  });

  return {
    ...updated,
    phone: updated.profiles?.[0]?.phone || null,
    address: updated.profiles?.[0]?.address || null,
  };
}

async function getCustomerCareHistory(userId, customerId) {
  await getScope(userId);
  const history = await repo.getCustomerCareHistory(customerId);
  if (!history) {
    throw { status: 404, message: "Customer not found", code: "RESOURCE_NOT_FOUND" };
  }
  return {
    ...history,
    phone: history.profiles?.[0]?.phone || null,
    address: history.profiles?.[0]?.address || null,
    posOrders: (history.posOrders || []).map((order) => ({
      ...order,
      totalAmount: toNumber(order.totalAmount),
      items: (order.items || []).map((item) => ({ ...item, price: toNumber(item.price), deviceUnits: listDeviceUnits("POS", item) })),
    })),
    orders: (history.orders || []).map((order) => ({ ...order, totalAmount: toNumber(order.totalAmount) })),
  };
}

export {
  createCustomer,
  getCustomerCareHistory,
  listCustomers,
  updateCustomer,
};
