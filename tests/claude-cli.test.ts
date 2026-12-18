import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateWithClaudeCli } from "../src/claude-cli.js";

const temporaryDirectories: string[] = [];

async function createFakeCli(source: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "rag-cli-test-"));
  temporaryDirectories.push(directory);
  const scriptPath = path.join(directory, "fake-cli.cjs");
  await writeFile(scriptPath, source, "utf8");
  return scriptPath;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("generateWithClaudeCli", () => {
  it("передаёт промпт через stdin и возвращает stdout", async () => {
    const executable = await createFakeCli(`
      process.stdin.setEncoding("utf8");
      let input = "";
      process.stdin.on("data", chunk => input += chunk);
      process.stdin.on("end", () => process.stdout.write("Ответ на: " + input));
    `);

    const result = await generateWithClaudeCli("Что такое RAG?", {
      executable: process.execPath,
      executableArgs: [executable],
    });

    expect(result).toBe("Ответ на: Что такое RAG?");
  });

  it("возвращает stderr при ненулевом коде", async () => {
    const executable = await createFakeCli(`
      process.stderr.write("тестовая ошибка");
      process.exit(7);
    `);

    await expect(
      generateWithClaudeCli("вопрос", {
        executable: process.execPath,
        executableArgs: [executable],
      }),
    ).rejects.toMatchObject({
      exitCode: 7,
      stderr: "тестовая ошибка",
    });
  });
});
