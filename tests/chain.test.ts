import { describe, expect, it, vi } from "vitest";
import { createChain, NO_ANSWER } from "../src/chain.js";

describe("createChain", () => {
  it("передаёт найденные фрагменты модели и возвращает источники", async () => {
    const generate = vi.fn(async (prompt: string) => {
      expect(prompt).toContain("<source id=\"1\" name=\"rag.txt\">");
      expect(prompt).toContain("RAG дополняет запрос найденным контекстом.");
      expect(prompt).toContain("Что такое RAG?");
      return "RAG дополняет запрос найденным контекстом [1].";
    });

    const chain = createChain(
      async () => [
        {
          content: "RAG дополняет запрос найденным контекстом.",
          source: "rag.txt",
          score: 0.9,
        },
      ],
      generate,
    );

    const result = await chain.invoke("Что такое RAG?");

    expect(result.answer).toBe("RAG дополняет запрос найденным контекстом [1].");
    expect(result.sources[0]?.source).toBe("rag.txt");
    expect(generate).toHaveBeenCalledOnce();
  });

  it("не вызывает модель, если поиск ничего не нашёл", async () => {
    const generate = vi.fn(async () => "не должен вызываться");
    const chain = createChain(async () => [], generate);

    const result = await chain.invoke("Неизвестный вопрос");

    expect(result.answer).toBe(NO_ANSWER);
    expect(result.sources).toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });
});
