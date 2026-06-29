import prisma from "@/config/prisma.js";

const branches = await prisma.branch.findMany({ orderBy: { id: "asc" } });
const warehouses = await prisma.warehouse.findMany({
  include: { branch: true },
  orderBy: { id: "asc" },
});

console.log(JSON.stringify({
  branches: branches.map((branch) => ({
    id: branch.id,
    name: branch.name,
    email: branch.email,
    managerId: branch.managerId,
  })),
  warehouses: warehouses.map((warehouse) => ({
    id: warehouse.id,
    name: warehouse.name,
    branchId: warehouse.branchId,
    branch: warehouse.branch.name,
    email: warehouse.branch.email,
  })),
}, null, 2));

await prisma.$disconnect();
