import { Document } from "@langchain/core/documents";
import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import type { ChainSource } from "./chain.js";
import { LocalHashEmbeddings } from "./local-embeddings.js";

export interface SearchResult {
  document: Document;
  score: number;
}

export interface RagOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  embeddingDimensions?: number;
}

export class RagSystem {
  private readonly splitter: RecursiveCharacterTextSplitter;
  private readonly vectorStore: MemoryVectorStore;
  private indexedChunks = 0;

  constructor(options: RagOptions = {}) {
    this.splitter = new RecursiveCharacterTextSplitter({
      chunkSize: options.chunkSize ?? 500,
      chunkOverlap: options.chunkOverlap ?? 100,
    });

    this.vectorStore = new MemoryVectorStore(
      new LocalHashEmbeddings(options.embeddingDimensions ?? 512),
    );
  }

  async addDocuments(documents: Document[]): Promise<number> {
    const chunks = await this.splitter.splitDocuments(documents);

    if (chunks.length > 0) {
      await this.vectorStore.addDocuments(chunks);
      this.indexedChunks += chunks.length;
    }

    return chunks.length;
  }

  async search(query: string, limit = 3): Promise<SearchResult[]> {
    const normalizedQuery = query.trim();

    if (!normalizedQuery) {
      throw new Error("Поисковый запрос не должен быть пустым");
    }

    if (this.indexedChunks === 0) {
      throw new Error("Сначала добавьте документы в индекс");
    }

    const results = await this.vectorStore.similaritySearchWithScore(
      normalizedQuery,
      limit,
    );

    return results.map(([document, score]) => ({ document, score }));
  }

  async searchSources(query: string, limit = 3): Promise<ChainSource[]> {
    const results = await this.search(query, limit);

    return results.map(({ document, score }) => ({
      content: document.pageContent,
      source: String(document.metadata.source ?? "неизвестный источник"),
      score,
    }));
  }

  buildContext(results: SearchResult[]): string {
    return results
      .map(({ document }, index) => {
        const source = String(document.metadata.source ?? "неизвестный источник");
        return `[Фрагмент ${index + 1}; источник: ${source}]\n${document.pageContent}`;
      })
      .join("\n\n");
  }

  get chunksCount(): number {
    return this.indexedChunks;
  }
}
