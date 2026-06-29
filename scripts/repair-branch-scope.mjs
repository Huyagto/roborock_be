import prisma from "@/config/prisma.js";

async function getBranchWithWarehouse(branchEmail) {
  const warehouse = await prisma.warehouse.findFirst({
    where: { branch: { email: branchEmail } },
    include: { branch: true },
    orderBy: { id: "asc" },
  });

  if (!warehouse) {
    throw new Error(`No warehouse found for branch email ${branchEmail}`);
  }

  return warehouse.branch;
}

async function setUserBranches(email, branchIds) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new Error(`User not found: ${email}`);
  }

  await prisma.branchStaff.deleteMany({ where: { staffId: user.id } });
  await prisma.branchStaff.createMany({
    skipDuplicates: true,
    data: branchIds.map((branchId) => ({ staffId: user.id, branchId })),
  });

  return user;
}

const q1 = await getBranchWithWarehouse("q1@roborock.com");
const q7 = await getBranchWithWarehouse("q7@roborock.com");

const q1Users = [
  "supervisor.q1@roborock.com",
  "pos.q1@roborock.com",
  "service@roborock.com",
  "tech@roborock.com",
  "warehouse@roborock.com",
];

const q7Users = [
  "supervisor.q7@roborock.com",
  "pos.q7@roborock.com",
];

for (const email of q1Users) {
  await setUserBranches(email, [q1.id]);
}

for (const email of q7Users) {
  await setUserBranches(email, [q7.id]);
}

await prisma.branch.update({
  where: { id: q1.id },
  data: { manager: { connect: { email: "supervisor.q1@roborock.com" } } },
});

await prisma.branch.update({
  where: { id: q7.id },
  data: { manager: { connect: { email: "supervisor.q7@roborock.com" } } },
});

console.log(JSON.stringify({
  q1: { id: q1.id, name: q1.name },
  q7: { id: q7.id, name: q7.name },
  q1Users,
  q7Users,
}, null, 2));

await prisma.$disconnect();
