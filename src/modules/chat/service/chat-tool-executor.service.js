import * as tools from "../domain/chat.tools.js";

function parseJsonArguments(argumentsText) {
  try {
    return argumentsText ? JSON.parse(argumentsText) : {};
  } catch {
    return {};
  }
}

function buildTicketConfirmationResult(name, args) {
  return {
    ok: false,
    requiresConfirmation: true,
    confirmation: {
      toolName: name,
      args: {
        subject: args.subject,
        message: args.message,
        orderId: args.orderId,
        productId: args.productId,
        ...(name === "createServiceTicket" ? { type: args.type || "PRODUCT_FAULT" } : {}),
      },
    },
  };
}

async function executeToolCall(toolCall, context) {
  const name = String(toolCall?.name || "");
  const args = parseJsonArguments(toolCall?.arguments);
  const { user, toolState, currentMessage } = context;

  try {
    switch (name) {
      case "searchKnowledgeBase": {
        const data = await tools.searchKnowledgeBase(args.query, { categories: args.categories });
        toolState.knowledgeResults = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.knowledgeResults };
      }
      case "getPolicyArticle": {
        const data = await tools.getPolicyArticle(args.category, args.search || currentMessage);
        toolState.policyArticles = data ? [data] : [];
        return { ok: true, data };
      }
      case "searchProducts": {
        const data = await tools.searchProducts(args.query);
        toolState.products = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.products };
      }
      case "recommendProducts": {
        const data = await tools.recommendProducts(args.query);
        toolState.recommendations = Array.isArray(data?.items) ? data.items : [];
        toolState.recommendationProfile = data?.profile || null;
        return { ok: true, data };
      }
      case "getProductDetail": {
        const data = await tools.getProductDetail(args.identifier);
        toolState.productDetails = data ? [data] : [];
        return { ok: true, data };
      }
      case "compareProducts": {
        const data = await tools.compareProducts(args.identifiers);
        toolState.productComparison = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.productComparison };
      }
      case "getRecentOrders": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể xem đơn hàng gần đây." };
        }
        const data = await tools.getRecentOrders(user.id);
        toolState.recentOrders = Array.isArray(data) ? data : [];
        return { ok: true, data: toolState.recentOrders };
      }
      case "findOrderByCode": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tra cứu đơn theo mã." };
        }
        const data = await tools.findOrderByCode(user.id, args.code);
        toolState.matchedOrders = data ? [data] : [];
        return { ok: true, data };
      }
      case "createSupportTicket": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tạo ticket hỗ trợ." };
        }
        if (!args.confirmedByUser) {
          return buildTicketConfirmationResult(name, args);
        }
        const data = await tools.createSupportTicket({
          customerId: user.id,
          subject: args.subject,
          message: args.message,
          orderId: args.orderId,
          productId: args.productId,
          metadata: { source: "tool-orchestration" },
        });
        toolState.createdTickets.push(data);
        return { ok: true, data };
      }
      case "createServiceTicket": {
        if (!user?.id) {
          return { ok: false, error: "Người dùng chưa đăng nhập nên chưa thể tạo ticket service." };
        }
        if (!args.confirmedByUser) {
          return buildTicketConfirmationResult(name, args);
        }
        const data = await tools.createServiceTicket({
          customerId: user.id,
          subject: args.subject,
          message: args.message,
          orderId: args.orderId,
          productId: args.productId,
          type: args.type || "PRODUCT_FAULT",
          metadata: { source: "tool-orchestration" },
        });
        toolState.createdTickets.push(data);
        return { ok: true, data };
      }
      default:
        return { ok: false, error: `Tool ${name} is not supported.` };
    }
  } catch (error) {
    return {
      ok: false,
      error: error?.message || `Tool ${name} failed.`,
    };
  }
}

export { executeToolCall, parseJsonArguments };
