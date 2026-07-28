import prisma from "../src/config/prisma.js";

const [tables] = await prisma.$queryRawUnsafe(`
  SELECT
    to_regclass('public.shifts')::text AS shifts,
    to_regclass('public.attendances')::text AS attendances,
    to_regclass('public.payrolls')::text AS payrolls,
    to_regclass('public.payment_attempts')::text AS payment_attempts,
    to_regclass('public.stock_shortage_requests')::text AS shortages,
    to_regclass('public.purchase_orders')::text AS purchase_orders,
    to_regclass('public.after_sales_cases')::text AS after_sales,
    to_regclass('public.supplier_return_cases')::text AS supplier_returns,
    to_regclass('public.transfer_movements')::text AS transfer_movements,
    to_regclass('public.inventory_allocations')::text AS inventory_allocations,
    to_regclass('public.payment_reconciliation_runs')::text AS payment_reconciliation_runs,
    to_regclass('public.product_serials')::text AS product_serials,
    to_regclass('public.supplier_return_settlements')::text AS supplier_return_settlements,
    to_regclass('public.knowledge_articles')::text AS knowledge
`);
const permissionKeys = ["stock_shortage.read", "purchase_order.read", "goods_receipt.post", "after_sales.read", "after_sales.exception_approve", "supplier_return.read", "supplier_return.receive_replacement"];
const permissions = await prisma.permission.count({ where: { key: { in: permissionKeys } } });
const roles = await prisma.role.findMany({
  where: { name: { in: ["WAREHOUSE_STAFF", "OPERATIONS_MANAGER", "BOD"] } },
  select: { name: true, permissions: { where: { permission: { key: { in: permissionKeys } } }, select: { permission: { select: { key: true } } } } },
});
if (tables.shifts || tables.attendances || tables.payrolls) throw new Error("Removed workforce tables still exist");
for (const key of ["payment_attempts", "shortages", "purchase_orders", "after_sales", "supplier_returns", "supplier_return_settlements", "transfer_movements", "inventory_allocations", "payment_reconciliation_runs", "product_serials", "knowledge"]) if (!tables[key]) throw new Error(`Missing table: ${key}`);
if (permissions !== permissionKeys.length) throw new Error("Workflow permission configuration is incomplete");
console.log(JSON.stringify({ tables, permissions, roles }, null, 2));
await prisma.$disconnect();
