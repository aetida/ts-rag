import { spawn } from "node:child_process";

const DEFAULT_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_OUTPUT_BYTES = 1_000_000;

export interface ClaudeCliOptions {
  /** Путь или имя исполняемого файла Claude Code CLI. */
  executable?: string;
  /** Аргументы перед флагами Claude CLI (полезно для обёрток и тестов). */
  executableArgs?: string[];
  /** Рабочий каталог процесса Claude CLI. */
  cwd?: string;
  /** Необязательный идентификатор или алиас модели, принимаемый CLI. */
  model?: string;
  /** Максимальная продолжительность запроса. */
  timeoutMs?: number;
  /** Ограничение для stdout и stderr по отдельности. */
  maxOutputBytes?: number;
  /** Дополнительные переменные окружения. */
  env?: NodeJS.ProcessEnv;
  /** Позволяет отменить запрос извне. */
  signal?: AbortSignal;
}

export class ClaudeCliError extends Error {
  constructor(
    message: string,
    public readonly exitCode: number | null = null,
    public readonly stderr = "",
  ) {
    super(message);
    this.name = "ClaudeCliError";
  }
}

/**
 * Асинхронно запускает `claude -p` и передаёт промпт через stdin.
 *
 * Процесс запускается напрямую, без shell. Инструменты Claude Code отключены:
 * этот вызов предназначен только для генерации текста, а не для изменения файлов.
 */
export function generateWithClaudeCli(
  prompt: string,
  options: ClaudeCliOptions = {},
): Promise<string> {
  if (!prompt.trim()) {
    return Promise.reject(new ClaudeCliError("Промпт не должен быть пустым"));
  }

  const executable = options.executable ?? "claude";
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;

  if (timeoutMs <= 0) {
    return Promise.reject(
      new ClaudeCliError("Тайм-аут должен быть положительным числом"),
    );
  }

  const argumentsList = [
    ...(options.executableArgs ?? []),
    "-p",
    "--output-format",
    "text",
    "--tools",
    "",
    "--permission-mode",
    "dontAsk",
  ];

  if (options.model) {
    argumentsList.push("--model", options.model);
  }

  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, argumentsList, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let outputLimitExceeded = false;
    let aborted = false;
    let settled = false;

    const finish = (callback: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abortHandler);
      callback();
    };

    const terminate = (): void => {
      if (!child.killed) child.kill();
    };

    const abortHandler = (): void => {
      aborted = true;
      terminate();
    };

    const timer = setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs);

    options.signal?.addEventListener("abort", abortHandler, { once: true });
    if (options.signal?.aborted) abortHandler();

    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, "utf8") > maxOutputBytes) {
        outputLimitExceeded = true;
        terminate();
      }
    });

    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      if (Buffer.byteLength(stderr, "utf8") > maxOutputBytes) {
        outputLimitExceeded = true;
        terminate();
      }
    });

    child.on("error", (error) => {
      finish(() =>
        reject(
          new ClaudeCliError(
            `Не удалось запустить Claude CLI: ${error.message}`,
            null,
            stderr.trim(),
          ),
        ),
      );
    });

    child.on("close", (code) => {
      finish(() => {
        const diagnostic = stderr.trim();

        if (aborted) {
          reject(new ClaudeCliError("Запрос к Claude CLI отменён", code, diagnostic));
          return;
        }

        if (timedOut) {
          reject(
            new ClaudeCliError(
              `Claude CLI не ответил за ${timeoutMs} мс`,
              code,
              diagnostic,
            ),
          );
          return;
        }

        if (outputLimitExceeded) {
          reject(
            new ClaudeCliError(
              `Вывод Claude CLI превысил ${maxOutputBytes} байт`,
              code,
              diagnostic,
            ),
          );
          return;
        }

        if (code !== 0) {
          reject(
            new ClaudeCliError(
              diagnostic || `Claude CLI завершился с кодом ${String(code)}`,
              code,
              diagnostic,
            ),
          );
          return;
        }

        const result = stdout.trim();
        if (!result) {
          reject(
            new ClaudeCliError(
              "Claude CLI вернул пустой ответ",
              code,
              diagnostic,
            ),
          );
          return;
        }

        resolve(result);
      });
    });

    child.stdin.on("error", () => {
      // Ошибка stdin обычно сопровождается `error`/`close` процесса,
      // где формируется основное диагностическое сообщение.
    });
    child.stdin.end(prompt, "utf8");
  });
}

export function generate(prompt: string): Promise<string> {
  return generateWithClaudeCli(prompt);
}

export function createClaudeCliGenerator(
  options: ClaudeCliOptions = {},
): (prompt: string) => Promise<string> {
  return (prompt) => generateWithClaudeCli(prompt, options);
}
