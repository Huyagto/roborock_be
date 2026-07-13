import express from "express";

import { authMiddleware, requirePermission, validate } from "@/middleware/index.js";

import * as controller from "../controller/knowledge.controller.js";
import * as validation from "../validation/knowledge.validation.js";

const router = express.Router();

router.use(authMiddleware);

router.post("/articles", requirePermission("page_section.update"), validate(validation.knowledgeArticleBodySchema), controller.createArticle);
router.patch("/articles/:id", requirePermission("page_section.update"), validate(validation.knowledgeArticleParamsSchema, "params"), validate(validation.knowledgeArticlePatchSchema), controller.updateArticle);
router.post("/articles/:id/reindex", requirePermission("page_section.update"), validate(validation.knowledgeArticleParamsSchema, "params"), controller.reindexArticle);
router.get("/articles", requirePermission("page_section.read"), validate(validation.knowledgeArticleQuerySchema, "query"), controller.listArticles);
router.get("/articles/:id", requirePermission("page_section.read"), validate(validation.knowledgeArticleParamsSchema, "params"), controller.getArticle);

export default router;
