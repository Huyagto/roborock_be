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

async function createAttendance(req, res) {
  const { userId, date, checkIn, checkOut, status = "PRESENT", note } = req.body || {};
  if (!userId || !date || !checkIn) {
    throw { status: 400, message: "userId, date and checkIn are required", code: "VALIDATION_ERROR" };
  }

  const attendance = await prisma.attendance.create({
    data: {
      userId: Number(userId),
      date: new Date(date),
      checkIn: new Date(checkIn),
      checkOut: checkOut ? new Date(checkOut) : null,
      status,
      note: note || null,
    },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });

  return success(res, 201, "Attendance created successfully", attendance);
}

async function updateAttendance(req, res) {
  const { date, checkIn, checkOut, status, note } = req.body || {};
  const attendance = await prisma.attendance.update({
    where: { id: Number(req.params.id) },
    data: {
      ...(date !== undefined ? { date: new Date(date) } : {}),
      ...(checkIn !== undefined ? { checkIn: new Date(checkIn) } : {}),
      ...(checkOut !== undefined ? { checkOut: checkOut ? new Date(checkOut) : null } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(note !== undefined ? { note } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });

  return success(res, 200, "Attendance updated successfully", attendance);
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

async function createPayroll(req, res) {
  const { userId, month, year, baseSalary, allowance = 0, deduction = 0, status = "DRAFT" } = req.body || {};
  if (!userId || !month || !year || baseSalary === undefined) {
    throw { status: 400, message: "userId, month, year and baseSalary are required", code: "VALIDATION_ERROR" };
  }

  const payroll = await prisma.payroll.create({
    data: {
      userId: Number(userId),
      month: Number(month),
      year: Number(year),
      baseSalary: Number(baseSalary),
      allowance: Number(allowance || 0),
      deduction: Number(deduction || 0),
      netSalary: Number(baseSalary) + Number(allowance || 0) - Number(deduction || 0),
      status,
    },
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
  });

  return success(res, 201, "Payroll created successfully", payroll);
}

async function updatePayroll(req, res) {
  const current = await prisma.payroll.findUnique({ where: { id: Number(req.params.id) } });
  if (!current) {
    throw { status: 404, message: "Payroll not found", code: "RESOURCE_NOT_FOUND" };
  }

  const baseSalary = req.body?.baseSalary !== undefined ? Number(req.body.baseSalary) : Number(current.baseSalary);
  const allowance = req.body?.allowance !== undefined ? Number(req.body.allowance) : Number(current.allowance);
  const deduction = req.body?.deduction !== undefined ? Number(req.body.deduction) : Number(current.deduction);

  const payroll = await prisma.payroll.update({
    where: { id: Number(req.params.id) },
    data: {
      ...(req.body?.month !== undefined ? { month: Number(req.body.month) } : {}),
      ...(req.body?.year !== undefined ? { year: Number(req.body.year) } : {}),
      ...(req.body?.status !== undefined ? { status: req.body.status } : {}),
      ...(req.body?.baseSalary !== undefined ? { baseSalary } : {}),
      ...(req.body?.allowance !== undefined ? { allowance } : {}),
      ...(req.body?.deduction !== undefined ? { deduction } : {}),
      netSalary: baseSalary + allowance - deduction,
    },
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
  });

  return success(res, 200, "Payroll updated successfully", payroll);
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
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedPhone = String(phone || "").trim();
  const normalizedPosition = String(position || "").trim().toUpperCase();

  if (!fullName || String(fullName).trim().length < 2) {
    throw { status: 400, message: "Candidate full name is required", code: "VALIDATION_ERROR" };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw { status: 400, message: "Candidate email is invalid", code: "VALIDATION_ERROR" };
  }

  if (!/^(0|\+84)\d{8,10}$/.test(normalizedPhone.replace(/\s+/g, ""))) {
    throw { status: 400, message: "Candidate phone is invalid", code: "VALIDATION_ERROR" };
  }

  const candidate = await prisma.candidate.create({
    data: {
      fullName: String(fullName).trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      position: normalizedPosition,
      notes,
      resumeUrl,
      status: "NEW",
    },
  });

  return success(res, 201, "Candidate created successfully", candidate);
}

async function updateCandidate(req, res) {
  const candidate = await prisma.candidate.update({
    where: { id: Number(req.params.id) },
    data: {
      ...(req.body?.fullName !== undefined ? { fullName: req.body.fullName } : {}),
      ...(req.body?.email !== undefined ? { email: req.body.email } : {}),
      ...(req.body?.phone !== undefined ? { phone: req.body.phone } : {}),
      ...(req.body?.position !== undefined ? { position: req.body.position } : {}),
      ...(req.body?.status !== undefined ? { status: req.body.status } : {}),
      ...(req.body?.resumeUrl !== undefined ? { resumeUrl: req.body.resumeUrl } : {}),
      ...(req.body?.notes !== undefined ? { notes: req.body.notes } : {}),
    },
  });

  return success(res, 200, "Candidate updated successfully", candidate);
}

export default {
  listAttendance,
  createAttendance,
  updateAttendance,
  listPayroll,
  createPayroll,
  updatePayroll,
  listCandidates,
  createCandidate,
  updateCandidate,
};
