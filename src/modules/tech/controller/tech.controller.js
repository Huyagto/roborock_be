import prisma from "@/config/prisma.js";

async function listAppointments(req, res) {
  const appointments = await prisma.appointment.findMany({
    include: {
      customer: {
        select: {
          id: true,
          fullName: true,
          email: true,
          profiles: {
            select: { phone: true },
            orderBy: { isDefault: "desc" },
            take: 1,
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  res.json(
    appointments.map((appointment) => ({
      ...appointment,
      customer: appointment.customer
        ? {
            id: appointment.customer.id,
            fullName: appointment.customer.fullName,
            email: appointment.customer.email,
            phone: appointment.customer.profiles?.[0]?.phone || "",
          }
        : null,
    }))
  );
}

async function listDiagnostics(req, res) {
  const diagnostics = await prisma.diagnosticResult.findMany({
    include: {
      technician: { select: { id: true, fullName: true } },
      faultyProduct: { select: { id: true, reason: true, product: { select: { name: true, sku: true } } } }
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  res.json(diagnostics);
}

async function listParts(req, res) {
  const parts = await prisma.part.findMany({
    orderBy: { name: "asc" },
    take: 50,
  });
  res.json(parts);
}

export default {
  listAppointments,
  listDiagnostics,
  listParts
};
