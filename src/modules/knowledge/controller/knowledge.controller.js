import success from "@/shared/responses/success.js";

import * as service from "../service/knowledge.service.js";

async function createArticle(req, res, next) {
  try {
    return success(
      res,
      201,
      "Knowledge article created successfully",
      await service.createArticle(req.validated || req.body),
    );
  } catch (error) {
    next(error);
  }
}

async function updateArticle(req, res, next) {
  try {
    return success(
      res,
      200,
      "Knowledge article updated successfully",
      await service.updateArticle(req.params.id, req.validated || req.body),
    );
  } catch (error) {
    next(error);
  }
}

async function reindexArticle(req, res, next) {
  try {
    return success(
      res,
      200,
      "Knowledge article reindexed successfully",
      await service.reindexArticleById(req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

async function listArticles(req, res, next) {
  try {
    return success(
      res,
      200,
      "Knowledge articles retrieved successfully",
      await service.listArticles(req.validated || req.query),
    );
  } catch (error) {
    next(error);
  }
}

async function getArticle(req, res, next) {
  try {
    return success(
      res,
      200,
      "Knowledge article retrieved successfully",
      await service.getArticle(req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

export { createArticle, getArticle, listArticles, reindexArticle, updateArticle };
