function getToolDefinitions() {
  return [
    {
      type: "function",
      name: "searchKnowledgeBase",
      description: "Tìm nội dung knowledge base tĩnh hoặc bán tĩnh liên quan đến câu hỏi hiện tại.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string" },
          categories: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },
    {
      type: "function",
      name: "getPolicyArticle",
      description: "Lấy một bài chính sách phù hợp theo category hoặc từ khóa.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["category"],
        properties: {
          category: { type: "string" },
          search: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "searchProducts",
      description: "Tìm sản phẩm phù hợp theo query. Dùng khi người dùng muốn tư vấn model hoặc đang mô tả nhu cầu.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "recommendProducts",
      description: "Gợi ý tối đa ba sản phẩm đang bán từ catalog thật theo nhu cầu, diện tích, thú cưng, thảm và ngân sách của khách hàng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "getProductDetail",
      description: "Lấy chi tiết một sản phẩm theo id, slug hoặc sku.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["identifier"],
        properties: {
          identifier: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "compareProducts",
      description: "So sánh tối đa 3 sản phẩm theo id, slug hoặc sku.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["identifiers"],
        properties: {
          identifiers: {
            type: "array",
            items: { type: "string" },
            minItems: 2,
            maxItems: 3,
          },
        },
      },
    },
    {
      type: "function",
      name: "getRecentOrders",
      description: "Lấy danh sách đơn hàng gần đây của người dùng đã đăng nhập.",
      parameters: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
    },
    {
      type: "function",
      name: "findOrderByCode",
      description: "Tìm đơn hàng theo mã đơn. Chỉ dùng cho người dùng đã đăng nhập hoặc khi đã có quyền xem đơn tương ứng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: { type: "string" },
        },
      },
    },
    {
      type: "function",
      name: "createSupportTicket",
      description: "Tạo ticket hỗ trợ đơn hàng hoặc chăm sóc khách hàng khi người dùng đã yêu cầu rõ ràng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "message", "confirmedByUser"],
        properties: {
          subject: { type: "string" },
          message: { type: "string" },
          orderId: { type: "number" },
          productId: { type: "number" },
          confirmedByUser: { type: "boolean" },
        },
      },
    },
    {
      type: "function",
      name: "createServiceTicket",
      description: "Tạo ticket bảo hành hoặc lỗi máy khi người dùng đã yêu cầu rõ ràng.",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "message", "confirmedByUser"],
        properties: {
          subject: { type: "string" },
          message: { type: "string" },
          orderId: { type: "number" },
          productId: { type: "number" },
          type: { type: "string" },
          confirmedByUser: { type: "boolean" },
        },
      },
    },
  ];
}

export { getToolDefinitions };
