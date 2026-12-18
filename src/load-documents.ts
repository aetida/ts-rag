import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Document } from "@langchain/core/documents";

const SUPPORTED_EXTENSIONS = new Set([".txt", ".md"]);

export async function loadDocuments(directory: string): Promise<Document[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const fileNames = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => SUPPORTED_EXTENSIONS.has(path.extname(name).toLowerCase()))
    .sort((left, right) => left.localeCompare(right));

  const documents = await Promise.all(
    fileNames.map(async (fileName) => {
      const filePath = path.join(directory, fileName);
      const pageContent = await readFile(filePath, "utf8");

      return new Document({
        pageContent,
        metadata: { source: fileName },
      });
    }),
  );

  return documents.filter((document) => document.pageContent.trim().length > 0);
}
