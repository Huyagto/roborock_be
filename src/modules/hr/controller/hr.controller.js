import prisma from "@/config/prisma.js";
import success from "@/shared/responses/success.js";

async function listAttendance(req, res) {
  const { userId, limit = 50 } = req.query;
  const where = userId ? { userId: Number(userId) } : {};

  const attendances = await prisma.attendance.findMany({
    where,
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
    orderBy: { date: "desc" },
    take: Number(limit),
  });

  return success(res, 200, "Attendance retrieved successfully", attendances);
}

async function listPayroll(req, res) {
  const { userId, month, year, limit = 50 } = req.query;
  const where = {
    ...(userId && { userId: Number(userId) }),
    ...(month && { month: Number(month) }),
    ...(year && { year: Number(year) }),
  };

  const payrolls = await prisma.payroll.findMany({
    where,
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          role: { select: { name: true } },
        },
      },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take: Number(limit),
  });

  return success(res, 200, "Payroll retrieved successfully", payrolls);
}

async function listCandidates(req, res) {
  const { status, limit = 50 } = req.query;
  const where = status ? { status } : {};

  const candidates = await prisma.candidate.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return success(res, 200, "Candidates retrieved successfully", candidates);
}

async function createCandidate(req, res) {
  const { fullName, email, phone, position, notes, resumeUrl } = req.body;
  const candidate = await prisma.candidate.create({
    data: {
      fullName,
      email,
      phone,
      position,
      notes,
      resumeUrl,
      status: "NEW",
    },
  });

  return success(res, 201, "Candidate created successfully", candidate);
}

export default {
  listAttendance,
  listPayroll,
  listCandidates,
  createCandidate,
};
