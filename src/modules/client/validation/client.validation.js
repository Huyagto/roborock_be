import { z } from "zod";

function numberLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    return Number(value);
  }, schema);
}

function booleanLike(schema) {
  return z.preprocess((value) => {
    if (value === "" || value === undefined || value === null) return undefined;
    if (typeof value === "boolean") return value;
    return value === "true" || value === "1";
  }, schema);
}

const productQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(12)),
  search: z.string().optional(),
  categoryId: numberLike(z.number().int().positive().optional()),
  categorySlug: z.string().optional(),
  isFeatured: booleanLike(z.boolean().optional()),
  view: z.enum(["catalog", "full"]).default("catalog"),
  sortBy: z.enum(["createdAt", "updatedAt", "name", "priceOnline", "sortOrder"]).default("sortOrder"),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

const categoryQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(100).default(50)),
  search: z.string().optional(),
  parentId: numberLike(z.number().int().positive().optional()),
});

const bannerQuerySchema = z.object({
  page: z.string().optional(),
});

const videoQuerySchema = z.object({
  pageKey: z.string().optional(),
  sectionKey: z.string().optional(),
});

const pageSectionQuerySchema = z.object({
  page: z.string().optional(),
  pageKey: z.string().optional(),
});

const onlineOrderCreateSchema = z.object({
  paymentMethod: z.enum(["COD", "ZALOPAY", "VNPAY"]),
  shipping: z.object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(8).max(20),
    email: z.string().trim().email().max(100).optional().or(z.literal("")),
    address: z.string().trim().min(5).max(500),
    provinceId: numberLike(z.number().int().positive().optional()),
    provinceName: z.string().trim().max(120).optional(),
    districtId: numberLike(z.number().int().positive().optional()),
    districtName: z.string().trim().max(100).optional(),
    wardCode: z.string().trim().min(1).max(20).optional(),
    wardName: z.string().trim().max(100).optional(),
    latitude: numberLike(z.number().min(-90).max(90).optional()),
    longitude: numberLike(z.number().min(-180).max(180).optional()),
  }),
  note: z.string().trim().max(500).optional(),
  items: z.array(
    z.object({
      productId: z.coerce.number().int().positive(),
      quantity: z.coerce.number().int().positive(),
    }),
  ).min(1),
});

const customerTicketCreateSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  orderId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  type: z.enum(["GENERAL", "ORDER_SUPPORT", "PRODUCT_FAULT", "WARRANTY", "FEEDBACK"]).default("GENERAL"),
  subject: z.string().trim().min(3).max(200),
  message: z.string().trim().min(3).max(2000),
});

const supportAssistantAnalyzeSchema = z.object({
  message: z.string().trim().min(5).max(2000),
});

const supportAssistantTicketCreateSchema = z.object({
  message: z.string().trim().min(5).max(2000),
});

const customerTicketQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(50).default(10)),
  tab: z.enum(["support", "warranty"]).optional(),
  status: z.string().trim().max(60).optional(),
  search: z.string().trim().max(200).optional(),
});

const notificationQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(50).default(10)),
  isRead: z.enum(["true", "false"]).optional(),
  unreadOnly: z.enum(["true", "false"]).optional(),
  entityType: z.string().trim().max(50).optional(),
});

const notificationStatusSchema = z.object({
  isRead: z.boolean(),
});

const onlineOrderQuerySchema = z.object({
  page: numberLike(z.number().int().positive().default(1)),
  limit: numberLike(z.number().int().positive().max(50).default(3)),
  status: z.string().trim().optional(),
  search: z.string().trim().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
});

export {
  productQuerySchema,
  categoryQuerySchema,
  bannerQuerySchema,
  videoQuerySchema,
  pageSectionQuerySchema,
  onlineOrderCreateSchema,
  onlineOrderQuerySchema,
  customerTicketCreateSchema,
  supportAssistantAnalyzeSchema,
  supportAssistantTicketCreateSchema,
  customerTicketQuerySchema,
  notificationQuerySchema,
  notificationStatusSchema,
};
