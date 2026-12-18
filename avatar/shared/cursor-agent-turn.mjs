import { spawnCursorAgent } from "./cursor-cli.mjs";
import { loadEnv, projectRoot } from "./env.mjs";
import { openaiToCli } from "cursor-agent-api-proxy/dist/adapter/openai-to-cli.js";

const DEFAULT_TIMEOUT_MS = 300_000;

export function cursorTurnTimeoutMs() {
  loadEnv();
  const sec = Number(process.env.MIRACLE_TURN_TIMEOUT_SEC);
  if (Number.isFinite(sec) && sec >= 60 && sec <= 900) return Math.round(sec * 1000);
  return DEFAULT_TIMEOUT_MS;
}

/**
 * Run the Cursor Agent CLI in read-only "ask" mode so Miracle speaks in
 * character instead of narrating repo tool use (the HTTP proxy uses --yolo).
 */
export async function completeViaCursorAgent(
  messages,
  { model = "auto", timeoutMs = cursorTurnTimeoutMs() } = {},
) {
  const { prompt, model: cliModel } = openaiToCli({
    model,
    messages,
    stream: false,
  });

  return new Promise((resolve, reject) => {
    const child = spawnCursorAgent(
      [
        "-p",
        "--mode",
        "ask",
        "--trust",
        "--output-format",
        "text",
        "--model",
        cliModel,
      ],
      {
        cwd: projectRoot,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      fn(value);
    };

    const timer = setTimeout(() => {
      finish(reject, timeoutError(timeoutMs));
    }, timeoutMs);

    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => finish(reject, error));
    child.on("close", (code) => {
      const text = stdout.trim();
      if (code === 0 && text) {
        finish(resolve, text);
        return;
      }
      const detail = (stderr || stdout || "").trim();
      finish(
        reject,
        new Error(detail || `Cursor Agent exited with code ${code ?? "unknown"}`),
      );
    });

    child.stdin?.write(prompt);
    child.stdin?.end();
  });
}

function timeoutError(timeoutMs) {
  const error = new Error(`Cursor Agent timed out after ${Math.round(timeoutMs / 1000)}s.`);
  error.status = 504;
  return error;
}