import "dotenv/config";
import { pathToFileURL } from "node:url";

import prisma from "@/config/prisma.js";
import { KNOWLEDGE_ARTICLES } from "./seed-knowledge-base.mjs";
import { syncProductKnowledge } from "@/modules/knowledge/service/knowledge-product-catalog.service.js";
import { syncKnowledgeArticles } from "@/modules/knowledge/service/knowledge.service.js";

async function main() {
  const curatedResults = await syncKnowledgeArticles(KNOWLEDGE_ARTICLES);
  const catalog = await syncProductKnowledge();
  const curated = {
    total: curatedResults.length,
    created: curatedResults.filter((result) => result.action === "created").length,
    updated: curatedResults.filter((result) => result.action === "updated").length,
    reindexed: curatedResults.filter((result) => result.action === "reindexed").length,
    unchanged: curatedResults.filter((result) => result.action === "unchanged").length,
    pendingReindex: curatedResults.filter((result) => !result.indexed).length,
  };
  const { results: catalogResults, ...catalogSummary } = catalog;
  const summary = { curated, catalog: catalogSummary };

  console.log(JSON.stringify(summary, null, 2));

  if (curated.pendingReindex || catalog.pendingReindex) {
    process.exitCode = 1;
  }

  return { ...summary, catalogResults };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

export { main };
