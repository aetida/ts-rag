import { Embeddings, type EmbeddingsParams } from "@langchain/core/embeddings";

/**
 * Локальные эмбеддинги для демонстрации RAG без внешней модели и API-ключа.
 * Текст преобразуется в нормализованный вектор методом feature hashing.
 */
export class LocalHashEmbeddings extends Embeddings {
  private readonly dimensions: number;

  constructor(
    dimensions = 512,
    params: EmbeddingsParams = {},
  ) {
    super(params);

    if (!Number.isInteger(dimensions) || dimensions <= 0) {
      throw new Error("Размерность вектора должна быть положительным целым числом");
    }

    this.dimensions = dimensions;
  }

  async embedDocuments(documents: string[]): Promise<number[][]> {
    return documents.map((document) => this.embed(document));
  }

  async embedQuery(document: string): Promise<number[]> {
    return this.embed(document);
  }

  private embed(text: string): number[] {
    const vector = Array<number>(this.dimensions).fill(0);
    const tokens = this.tokenize(text);

    for (const token of tokens) {
      const hash = this.hash(token);
      const index = hash % this.dimensions;
      const sign = (hash & 1) === 0 ? 1 : -1;
      vector[index] = (vector[index] ?? 0) + sign;
    }

    const norm = Math.hypot(...vector);
    return norm === 0 ? vector : vector.map((value) => value / norm);
  }

  private tokenize(text: string): string[] {
    const words = text.toLocaleLowerCase("ru-RU").match(/[\p{L}\p{N}]+/gu) ?? [];
    const features = [...words];

    // Биграммы добавляют немного информации о порядке соседних слов.
    for (let index = 0; index < words.length - 1; index += 1) {
      features.push(`${words[index]}_${words[index + 1]}`);
    }

    return features;
  }

  private hash(value: string): number {
    let hash = 2166136261;

    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }

    return hash >>> 0;
  }
}
