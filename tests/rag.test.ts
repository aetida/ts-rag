import { Document } from "@langchain/core/documents";
import { describe, expect, it } from "vitest";
import { LocalHashEmbeddings } from "../src/local-embeddings.js";
import { RagSystem } from "../src/rag.js";

describe("LocalHashEmbeddings", () => {
  it("возвращает нормализованные векторы одинаковой размерности", async () => {
    const embeddings = new LocalHashEmbeddings(64);
    const [first, second] = await embeddings.embedDocuments([
      "векторный поиск",
      "статическая типизация",
    ]);

    expect(first).toHaveLength(64);
    expect(second).toHaveLength(64);
    expect(Math.hypot(...(first ?? []))).toBeCloseTo(1);
  });
});

describe("RagSystem", () => {
  it("находит документ с совпадающими терминами", async () => {
    const rag = new RagSystem({ chunkSize: 200, chunkOverlap: 20 });

    await rag.addDocuments([
      new Document({
        pageContent: "RAG использует векторный поиск по базе знаний.",
        metadata: { source: "rag.txt" },
      }),
      new Document({
        pageContent: "TypeScript поддерживает статическую типизацию.",
        metadata: { source: "typescript.txt" },
      }),
    ]);

    const [result] = await rag.search("Как работает векторный поиск?", 1);

    expect(result?.document.metadata.source).toBe("rag.txt");
    expect(rag.buildContext(result ? [result] : [])).toContain("векторный поиск");
  });

  it("не разрешает искать до индексации", async () => {
    const rag = new RagSystem();
    await expect(rag.search("запрос")).rejects.toThrow("Сначала добавьте документы");
  });
});
