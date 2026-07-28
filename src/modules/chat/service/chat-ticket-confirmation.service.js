import prisma from "@/config/prisma.js";

import { getSessionMetadata } from "./chat-session.service.js";

const PENDING_TICKET_METADATA_KEY = "pendingTicketConfirmation";
const TICKET_CONFIRM_VALUES = new Set([
  "xac nhan tao ticket",
  "xac nhan tao yeu cau",
  "xac nhan",
  "dong y",
  "dong y tao",
  "tao ticket",
  "tao ho tro",
  "tao yeu cau",
  "ok tao ticket",
  "ok",
]);
const TICKET_CANCEL_VALUES = new Set([
  "chua toi muon bo sung",
  "toi muon bo sung",
  "bo sung thong tin",
  "chua",
  "khong",
  "huy",
  "huy tao ticket",
  "de toi bo sung",
]);

function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function createAction(id, label, value = label) {
  return { id, label, value };
}

function getPendingTicketConfirmation(session) {
  const metadata = getSessionMetadata(session);
  const pending = metadata[PENDING_TICKET_METADATA_KEY];

  if (!pending || typeof pending !== "object" || Array.isArray(pending)) {
    return null;
  }

  if (!pending.toolName || !pending.args) {
    return null;
  }

  return pending;
}

function isTicketConfirmationMessage(message) {
  const normalized = normalizeText(message);
  if (TICKET_CONFIRM_VALUES.has(normalized)) {
    return true;
  }

  return (
    normalized.includes("xac nhan") ||
    normalized.includes("dong y tao") ||
    normalized.includes("tao giup") ||
    normalized.includes("gui di")
  );
}

function isTicketCancellationMessage(message) {
  const normalized = normalizeText(message);
  if (TICKET_CANCEL_VALUES.has(normalized)) {
    return true;
  }

  return (
    normalized.includes("bo sung") ||
    normalized.includes("chua tao") ||
    normalized.includes("khong tao") ||
    normalized.includes("huy tao")
  );
}

function buildTicketConfirmationDraft(pendingConfirmation) {
  const ticketType =
    pendingConfirmation.toolName === "createServiceTicket" ? "yêu cầu bảo hành/sửa lỗi" : "ticket hỗ trợ";
  const subject = String(pendingConfirmation.args?.subject || "").trim();
  const details = String(pendingConfirmation.args?.message || "").trim();
  const lines = [
    `Mình đã chuẩn bị ${ticketType} với nội dung sau:`,
    subject ? `Tiêu đề: ${subject}` : null,
    details ? `Mô tả: ${details}` : null,
    "Bạn xác nhận để mình tạo ticket nhé?",
  ].filter(Boolean);

  return {
    answer: lines.join("\n"),
    actions: [
      createAction("ticket-confirm", "Xác nhận tạo ticket", "Xác nhận tạo ticket"),
      createAction("ticket-cancel", "Chưa, tôi muốn bổ sung", "Chưa, tôi muốn bổ sung"),
    ],
    sources: [],
    escalate: false,
  };
}

function buildTicketCreatedDraft(ticket, pendingConfirmation) {
  const ticketCode = ticket?.code || ticket?.ticketCode || ticket?.publicId || ticket?.id;
  const ticketType =
    pendingConfirmation?.toolName === "createServiceTicket" ? "yêu cầu bảo hành" : "ticket hỗ trợ";

  return {
    answer: ticketCode
      ? `Mình đã tạo ${ticketType} thành công. Mã ticket của bạn là ${ticketCode}.`
      : `Mình đã tạo ${ticketType} thành công. Đội hỗ trợ sẽ tiếp nhận và phản hồi sớm cho bạn.`,
    actions: [],
    sources: [],
    escalate: false,
  };
}

function buildTicketCancelledDraft() {
  return {
    answer:
      "Mình chưa tạo ticket nhé. Bạn cứ nhắn thêm mã đơn, tên sản phẩm, thời gian mua hoặc mô tả lỗi để mình cập nhật lại trước khi gửi.",
    actions: [],
    sources: [],
    escalate: false,
  };
}

async function updateSessionPendingConfirmation(sessionId, pendingConfirmation) {
  const session = await prisma.chatSession.findUnique({
    where: { id: Number(sessionId) },
    select: { metadata: true },
  });
  const metadata = getSessionMetadata(session);

  if (pendingConfirmation) {
    metadata[PENDING_TICKET_METADATA_KEY] = pendingConfirmation;
  } else {
    delete metadata[PENDING_TICKET_METADATA_KEY];
  }

  return prisma.chatSession.update({
    where: { id: Number(sessionId) },
    data: {
      metadata: Object.keys(metadata).length ? metadata : null,
    },
  });
}

export {
  buildTicketCancelledDraft,
  buildTicketConfirmationDraft,
  buildTicketCreatedDraft,
  createAction,
  getPendingTicketConfirmation,
  isTicketCancellationMessage,
  isTicketConfirmationMessage,
  updateSessionPendingConfirmation,
};

