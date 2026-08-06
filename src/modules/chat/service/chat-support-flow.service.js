import prisma from "@/config/prisma.js";
import * as afterSalesService from "@/modules/after-sales/service/after-sales.service.js";
import { listDeviceUnits } from "@/shared/domain/device-code.js";

const quick = (id, label, value = label) => ({ id, label, value });
const ACTIVE_AFTER_SALES_STATUSES = { notIn: ["COMPLETED", "REJECTED", "CANCELLED"] };

async function findActiveAfterSalesCase(userId, state = {}) {
  if (!userId || (!state.orderItemId && !state.posOrderItemId)) return null;

  return prisma.afterSalesCase.findFirst({
    where: {
      customerId: Number(userId),
      ...(state.orderItemId
        ? { orderItemId: Number(state.orderItemId) }
        : { posOrderItemId: Number(state.posOrderItemId) }),
      ...(state.serialNumber ? { serialNumber: state.serialNumber } : {}),
      status: ACTIVE_AFTER_SALES_STATUSES,
    },
    select: {
      id: true,
      code: true,
      status: true,
      requestedAt: true,
    },
    orderBy: { requestedAt: "desc" },
  });
}

function buildExistingAfterSalesDraft(activeCase) {
  const statusLabels = {
    WAITING_FOR_PRODUCT: "Chờ tiếp nhận sản phẩm",
    SERIAL_MISMATCH: "Cần xác minh lại serial",
    PRODUCT_RECEIVED: "Đã tiếp nhận sản phẩm",
    TECH_INSPECTING: "Kỹ thuật đang kiểm tra",
    WAITING_REPLACEMENT_APPROVAL: "Chờ duyệt đổi máy",
    TECH_RECHECK_REQUIRED: "Cần kỹ thuật kiểm tra lại",
    REPLACEMENT_APPROVED: "Đã duyệt đổi máy",
    READY_TO_DELIVER_REPLACEMENT: "Máy thay thế sẵn sàng bàn giao",
    WAITING_CUSTOMER_SUPPLIER_CONFIRMATION: "Chờ khách xác nhận gửi nhà cung cấp",
    WAITING_SUPPLIER_DISPATCH: "Chờ gửi nhà cung cấp",
    SENT_TO_SUPPLIER: "Đã gửi nhà cung cấp",
    READY_TO_RETURN: "Sẵn sàng trả sản phẩm",
  };
  const statusLabel = statusLabels[activeCase.status] || "Đang xử lý";
  return {
    answer: `Sản phẩm này đang có yêu cầu ${activeCase.code} chưa hoàn tất. Trạng thái hiện tại: ${statusLabel}. Bạn không cần tạo thêm yêu cầu mới; hãy mở hồ sơ hiện có để theo dõi hoặc bổ sung thông tin.`,
    actions: [quick(`view-after-sales-${activeCase.id}`, "Xem yêu cầu hiện có", `AFTER_SALES:${activeCase.id}`)],
    sources: [],
    escalate: false,
  };
}
const normalized = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const technicalComplaint = (value) => /(khong len nguon|khong hut|khong ve dock|bao loi|dock khong|robot bi hu|kiem tra may)/.test(normalized(value));
const explicitConfirmation = (value) => ["xac nhan", "xac nhan gui", "xac nhan gui yeu cau", "dong y gui"].includes(normalized(value).trim());
const pickId = (value, prefix) => Number(new RegExp(`${prefix}:(\\d+)`, "i").exec(String(value || ""))?.[1]);

function buildComplaintDescriptionPrompt(category) {
  const normalizedCategory = normalized(category);

  if (normalizedCategory.includes("giao hang")) {
    return "Bạn vui lòng mô tả chi tiết vấn đề giao hàng đã xảy ra, chẳng hạn giao trễ, giao sai sản phẩm hoặc sản phẩm bị ảnh hưởng khi vận chuyển.";
  }

  if (normalizedCategory.includes("thanh toan") || normalizedCategory.includes("hoan tien")) {
    return "Bạn vui lòng mô tả chi tiết vấn đề thanh toán hoặc hoàn tiền đang gặp phải.";
  }

  if (normalizedCategory.includes("phuc vu") || normalizedCategory.includes("trai nghiem")) {
    return "Bạn vui lòng mô tả chi tiết trải nghiệm phục vụ khiến bạn chưa hài lòng.";
  }

  return "Bạn vui lòng mô tả chi tiết vấn đề đã xảy ra để Customer Service hỗ trợ đúng nội dung.";
}

async function updateFlow(session, flowStep, flowState, conversationType = session.conversationType) {
  const changed = await prisma.chatSession.updateMany({ where: { id: session.id, flowVersion: session.flowVersion }, data: { conversationType, flowStep, flowState, flowVersion: { increment: 1 } } });
  if (changed.count !== 1) throw { status: 409, code: "CHAT_FLOW_CHANGED", message: "The support flow changed in another request. Please retry." };
  return { ...session, conversationType, flowStep, flowState, flowVersion: session.flowVersion + 1 };
}

async function createComplaintFromFlow(user, session, state) {
  const assigned = await prisma.user.findFirst({ where: { status: "ACTIVE", role: { name: "CUSTOMER_SERVICE_STAFF" } }, select: { id: true } });
  return prisma.$transaction(async (tx) => {
    const ticket = await tx.customerTicket.create({ data: { customerId: user.id, orderId: state.orderId || null, productId: state.productId || null, branchId: state.branchId || null, assignedServiceId: assigned?.id, type: "COMPLAINT", status: "OPEN", subject: `Khiếu nại: ${state.category}`.slice(0, 200), message: state.description, source: "chat-assistant", metadata: { conversationId: session.publicId, category: state.category } } });
    if (assigned) await tx.notification.create({ data: { userId: assigned.id, title: "Khiếu nại mới", message: `Ticket #${ticket.id} cần Customer Service tiếp nhận`, entityType: "CUSTOMER_TICKET", entityId: ticket.id, actionUrl: "/staff/service-staff" } });
    await tx.auditLog.create({ data: { userId: user.id, module: "complaint", action: "CREATE", description: `Chatbot created complaint #${ticket.id}`, newValue: { ticketId: ticket.id, status: ticket.status } } });
    return ticket;
  });
}

async function handleStructuredSupportFlow({ user, session, message }) {
  if (!["COMPLAINT", "WARRANTY"].includes(session.conversationType)) return null;
  if (!user?.id) return { answer: session.conversationType === "COMPLAINT" ? "Vui lòng đăng nhập để tiếp tục gửi khiếu nại của bạn." : "Vui lòng đăng nhập để tiếp tục quy trình bảo hành và xác minh sản phẩm của bạn.", actions: [quick("login", "Đăng nhập", "Tôi sẽ đăng nhập")], sources: [], escalate: false };
  const state = session.flowState && typeof session.flowState === "object" ? session.flowState : {};

  if (session.conversationType === "COMPLAINT") {
    if (technicalComplaint(message) && session.flowStep !== "SWITCH_CONFIRM") {
      await updateFlow(session, "SWITCH_CONFIRM", { ...state, description: message });
      return { answer: "Vấn đề bạn mô tả liên quan đến tình trạng kỹ thuật. Customer Service không kiểm tra lỗi máy. Bạn có muốn chuyển sang quy trình Bảo hành để Technical tiếp nhận không?", actions: [quick("switch-warranty", "Chuyển sang Bảo hành"), quick("continue-complaint", "Tiếp tục khiếu nại về phục vụ"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "SWITCH_CONFIRM") {
      if (normalized(message).includes("chuyen sang bao hanh")) {
        await updateFlow(session, "ORDER", { carriedDescription: state.description }, "WARRANTY");
        return { answer: "Đã chuyển sang quy trình Bảo hành và giữ lại phần mô tả của bạn. Hãy chọn đơn hàng có sản phẩm cần kiểm tra.", actions: [quick("load-orders", "Chọn đơn hàng", "Hiển thị đơn hàng")], sources: [], escalate: false };
      }
      await updateFlow(session, "DESCRIPTION", { ...state, category: state.category || "Trải nghiệm phục vụ" });
      return { answer: "Bạn muốn phản ánh về cách phục vụ hoặc quá trình xử lý nào?", actions: [], sources: [], escalate: false };
    }
    if (session.flowStep === "CATEGORY") {
      await updateFlow(session, "DESCRIPTION", { ...state, category: message });
      return { answer: buildComplaintDescriptionPrompt(message), actions: [], sources: [], escalate: false };
    }
    if (session.flowStep === "DESCRIPTION") {
      const next = { ...state, description: message };
      await updateFlow(session, "CONFIRM", next);
      return { answer: `Thông tin khiếu nại:\n\n- Nhóm: ${next.category}\n- Nội dung: ${next.description}\n\nChỉ tạo ticket sau khi bạn xác nhận.`, actions: [quick("confirm", "Xác nhận gửi"), quick("edit", "Chỉnh sửa"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "CONFIRM") {
      if (normalized(message).includes("chinh sua")) { await updateFlow(session, "DESCRIPTION", state); return { answer: "Hãy nhập lại nội dung khiếu nại bạn muốn gửi.", actions: [], sources: [], escalate: false }; }
      if (normalized(message).includes("huy")) { await updateFlow(session, "CANCELLED", state); return { answer: "Đã hủy yêu cầu khiếu nại.", actions: [], sources: [], escalate: false }; }
      if (!explicitConfirmation(message)) return { answer: "Mình chưa gửi khiếu nại. Hãy chọn “Xác nhận gửi” nếu thông tin đã đúng, hoặc chọn chỉnh sửa/hủy.", actions: [quick("confirm", "Xác nhận gửi"), quick("edit", "Chỉnh sửa"), quick("cancel", "Hủy")], sources: [], escalate: false };
      const submitting = await updateFlow(session, "SUBMITTING", state);
      let ticket;
      try {
        ticket = await createComplaintFromFlow(user, session, state);
      } catch (error) {
        await updateFlow(submitting, "CONFIRM", state);
        throw error;
      }
      await prisma.chatSession.update({ where: { id: session.id }, data: { flowStep: "SUBMITTED", flowState: { ...state, ticketId: ticket.id }, flowVersion: { increment: 1 } } });
      return { answer: `Khiếu nại #${ticket.id} đã được gửi đến Customer Service. Bạn có thể theo dõi trong lịch sử hỗ trợ.`, actions: [], sources: [], escalate: false };
    }
  }

  if (session.conversationType === "WARRANTY") {
    if (session.flowStep === "ORDER") {
      const selectedId = pickId(message, "ORDER");
      if (!selectedId) {
        const orders = await prisma.order.findMany({ where: { customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } }, orderBy: { deliveredAt: "desc" }, take: 8 });
        return { answer: orders.length ? "Chọn đơn hàng có sản phẩm cần kiểm tra:" : "Bạn chưa có đơn hàng đã giao đủ điều kiện tạo yêu cầu bảo hành.", actions: orders.map((order) => quick(`order-${order.id}`, `${order.code} · ${new Date(order.deliveredAt || order.createdAt).toLocaleDateString("vi-VN")}`, `ORDER:${order.id}`)), sources: [], escalate: false };
      }
      const order = await prisma.order.findFirst({ where: { id: selectedId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } } });
      if (!order) return { answer: "Đơn hàng không hợp lệ hoặc không thuộc tài khoản của bạn.", actions: [quick("reload", "Chọn lại đơn hàng", "Hiển thị đơn hàng")], sources: [], escalate: false };
      await updateFlow(session, "PRODUCT", { ...state, orderId: order.id });
      return { answer: "Chọn sản phẩm cần Technical kiểm tra:", actions: order.items.map((item) => quick(`item-${item.id}`, `${item.product.name} · SL ${item.quantity}`, `ITEM:${item.id}`)), sources: [], escalate: false };
    }
    if (session.flowStep === "PRODUCT") {
      const itemId = pickId(message, "ITEM");
      const order = await prisma.order.findFirst({ where: { id: state.orderId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } } });
      const item = order?.items.find((row) => row.id === itemId);
      if (!item) return { answer: "Sản phẩm không thuộc đơn hàng đã chọn.", actions: [], sources: [], escalate: false };
      const deviceUnits = listDeviceUnits("ONLINE", item);
      const activeCases = await prisma.afterSalesCase.findMany({ where: { customerId: user.id, orderItemId: item.id, status: ACTIVE_AFTER_SALES_STATUSES }, select: { id: true, code: true, status: true, serialNumber: true, requestedAt: true } });
      await updateFlow(session, "DEVICE", { ...state, orderItemId: item.id, productId: item.productId, productName: item.product.name });
      return {
        answer: `Chọn mã thiết bị ${item.product.name} cần bảo hành:`,
        actions: deviceUnits.map((unit) => {
          const activeCase = activeCases.find((entry) => entry.serialNumber === unit.deviceCode);
          const label = `Thiết bị ${unit.unitIndex} · ${unit.deviceCode}${activeCase ? ` · Đang xử lý ${activeCase.code}` : ""}`;
          return quick(`device-${unit.unitIndex}`, label, `DEVICE:${unit.unitIndex}`);
        }),
        sources: [],
        escalate: false,
      };
    }
    if (session.flowStep === "DEVICE") {
      const selectedUnitIndex = pickId(message, "DEVICE");
      const order = await prisma.order.findFirst({ where: { id: state.orderId, customerId: user.id, status: "DELIVERED" }, include: { items: { include: { product: true, serials: true } } } });
      const item = order?.items.find((row) => row.id === Number(state.orderItemId));
      const deviceUnits = item ? listDeviceUnits("ONLINE", item) : [];
      const selectedDevice = deviceUnits.find((unit) => unit.unitIndex === selectedUnitIndex);
      if (!item || !selectedDevice) {
        return { answer: "Vui lòng chọn một mã thiết bị trong danh sách.", actions: deviceUnits.map((unit) => quick(`device-${unit.unitIndex}`, `Thiết bị ${unit.unitIndex} · ${unit.deviceCode}`, `DEVICE:${unit.unitIndex}`)), sources: [], escalate: false };
      }
      const activeCase = await findActiveAfterSalesCase(user.id, { orderItemId: item.id, serialNumber: selectedDevice.deviceCode });
      if (activeCase) {
        await updateFlow(session, "EXISTING_CASE", { ...state, serialNumber: selectedDevice.deviceCode, activeCaseId: activeCase.id });
        return buildExistingAfterSalesDraft(activeCase);
      }
      const start = order.deliveredAt || order.updatedAt; const end = new Date(start); end.setMonth(end.getMonth() + Number(item.warrantyMonthsAtPurchase ?? item.product.warrantyMonths ?? 24)); const coverage = end >= new Date() ? "ACTIVE" : "EXPIRED";
      const next = { ...state, orderItemId: item.id, productId: item.productId, productName: item.product.name, serialNumber: selectedDevice.deviceCode, warrantyStatus: coverage, warrantyStartDate: new Date(start).toISOString(), warrantyEndDate: end.toISOString() };
      await updateFlow(session, "ISSUE", next);
      return { answer: `${item.product.name}\nMã thiết bị: ${selectedDevice.deviceCode}\nBắt đầu bảo hành: ${new Date(start).toLocaleDateString("vi-VN")}\nHết hạn: ${end.toLocaleDateString("vi-VN")}\nTrạng thái: ${coverage === "ACTIVE" ? "Còn bảo hành" : "Đã hết bảo hành"}\n\nSản phẩm đang gặp vấn đề nào?`, actions: ["Không lên nguồn", "Không hút bụi", "Không quay về dock", "Báo mã lỗi", "Không kết nối ứng dụng", "Tiếng động bất thường", "Dock không hoạt động", "Vấn đề khác"].map((label, index) => quick(`issue-${index}`, label)), sources: [], escalate: false };
    }
    if (session.flowStep === "ISSUE") { await updateFlow(session, "DESCRIPTION", { ...state, issueCategory: message }); return { answer: "Vui lòng mô tả thêm biểu hiện và thời điểm lỗi bắt đầu xảy ra.", actions: [], sources: [], escalate: false }; }
    if (session.flowStep === "DESCRIPTION") { await updateFlow(session, "DELIVERY", { ...state, description: state.carriedDescription || message }); return { answer: "Bạn muốn gửi sản phẩm đến chi nhánh bằng cách nào?", actions: [quick("dropoff", "Tôi tự mang máy đến", "SELF_DROPOFF"), quick("pickup", "Yêu cầu đơn vị vận chuyển", "CARRIER_PICKUP")], sources: [], escalate: false }; }
    if (session.flowStep === "DELIVERY") {
      const deliveryMethod = String(message).includes("CARRIER_PICKUP") ? "CARRIER_PICKUP" : "SELF_DROPOFF"; const next = { ...state, deliveryMethod };
      await updateFlow(session, "CONFIRM", next);
      return { answer: `Thông tin yêu cầu:\n- Sản phẩm: ${next.productName}\n- Mã thiết bị: ${next.serialNumber}\n- Bảo hành: ${next.warrantyStatus === "ACTIVE" ? "Còn hạn" : "Hết hạn"}\n- Lỗi: ${next.issueCategory}\n- Cách gửi: ${deliveryMethod === "SELF_DROPOFF" ? "Tự mang đến chi nhánh" : "Yêu cầu nhận máy"}\n\nXác nhận gửi yêu cầu?`, actions: [quick("confirm", "Xác nhận gửi yêu cầu"), quick("cancel", "Hủy")], sources: [], escalate: false };
    }
    if (session.flowStep === "CONFIRM") {
      if (normalized(message).includes("huy")) { await updateFlow(session, "CANCELLED", state); return { answer: "Đã hủy yêu cầu bảo hành.", actions: [], sources: [], escalate: false }; }
      if (!explicitConfirmation(message)) return { answer: "Mình chưa tạo yêu cầu. Hãy chọn “Xác nhận gửi yêu cầu” nếu thông tin đã đúng, hoặc chọn hủy.", actions: [quick("confirm", "Xác nhận gửi yêu cầu"), quick("cancel", "Hủy")], sources: [], escalate: false };
      const submitting = await updateFlow(session, "SUBMITTING", state);
      let created;
      try {
        created = await afterSalesService.createSelf(user.id, { orderId: state.orderId, orderItemId: state.orderItemId, productId: state.productId, type: "WARRANTY", componentType: "MAIN_DEVICE", requestedQuantity: 1, deviceCode: state.serialNumber || undefined, issueCategory: state.issueCategory, deliveryMethod: state.deliveryMethod, reason: state.description });
      } catch (error) {
        if (["AFTER_SALES_QUANTITY_EXCEEDED", "SERIAL_ALREADY_IN_ACTIVE_CASE", "DEVICE_ALREADY_IN_ACTIVE_CASE"].includes(error?.code)) {
          const activeCase = await findActiveAfterSalesCase(user.id, state);
          if (activeCase) {
            await updateFlow(submitting, "EXISTING_CASE", { ...state, activeCaseId: activeCase.id });
            return buildExistingAfterSalesDraft(activeCase);
          }
        }
        await updateFlow(submitting, "CONFIRM", state);
        throw error;
      }
      await prisma.chatSession.update({ where: { id: session.id }, data: { flowStep: "SUBMITTED", flowState: { ...state, caseId: created.id }, flowVersion: { increment: 1 } } });
      return { answer: `Yêu cầu ${created.code} đã được tạo và chuyển trực tiếp đến Technical. Trạng thái hiện tại: chờ nhận sản phẩm.`, actions: [], sources: [], escalate: false };
    }
  }
  return { answer: "Quy trình này đã hoàn tất. Bạn có thể mở một yêu cầu hỗ trợ mới từ menu Hỗ trợ.", actions: [], sources: [], escalate: false };
}

export { handleStructuredSupportFlow };

