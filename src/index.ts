import path from "node:path";
import { fileURLToPath } from "node:url";
import { createChain } from "./chain.js";
import { createClaudeCliGenerator } from "./claude-cli.js";
import { loadDocuments } from "./load-documents.js";
import { RagSystem } from "./rag.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const sourceParent = path.resolve(currentDirectory, "..");
const projectDirectory =
  path.basename(sourceParent) === "dist"
    ? path.resolve(sourceParent, "..")
    : sourceParent;
const dataDirectory = path.join(projectDirectory, "data");

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(" ").trim();

  if (!question) {
    console.log('Использование: npm run dev -- "ваш вопрос"');
    process.exitCode = 1;
    return;
  }

  const documents = await loadDocuments(dataDirectory);

  if (documents.length === 0) {
    throw new Error(`В каталоге ${dataDirectory} нет непустых .txt или .md файлов`);
  }

  const rag = new RagSystem();
  const chunksAdded = await rag.addDocuments(documents);
  const generate = createClaudeCliGenerator({
    cwd: projectDirectory,
    model: process.env.CLAUDE_MODEL,
  });
  const chain = createChain(
    (query) => rag.searchSources(query, 3),
    generate,
  );
  const result = await chain.invoke(question);

  console.log(`Загружено документов: ${documents.length}`);
  console.log(`Создано фрагментов: ${chunksAdded}`);
  console.log(`Вопрос: ${question}\n`);
  console.log(`Ответ:\n${result.answer}`);
  console.log("\nНайденные источники:");

  if (result.sources.length === 0) {
    console.log("Источники не найдены.");
    return;
  }

  for (const [index, source] of result.sources.entries()) {
    const score = source.score === undefined ? "—" : source.score.toFixed(4);
    console.log(`[${index + 1}] ${source.source} (сходство: ${score})`);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Ошибка: ${message}`);
  process.exitCode = 1;
});
