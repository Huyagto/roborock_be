import express from "express";

import { authMiddleware, validate } from "@/middleware/index.js";

import * as controller from "../controller/knowledge.controller.js";
import * as validation from "../validation/knowledge.validation.js";

const router = express.Router();

router.use(authMiddleware);

router.post("/articles", validate(validation.knowledgeArticleBodySchema), controller.createArticle);
router.patch("/articles/:id", validate(validation.knowledgeArticleParamsSchema, "params"), validate(validation.knowledgeArticlePatchSchema), controller.updateArticle);
router.post("/articles/:id/reindex", validate(validation.knowledgeArticleParamsSchema, "params"), controller.reindexArticle);
router.get("/articles", validate(validation.knowledgeArticleQuerySchema, "query"), controller.listArticles);
router.get("/articles/:id", validate(validation.knowledgeArticleParamsSchema, "params"), controller.getArticle);

export default router;
