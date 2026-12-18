import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv, projectRoot } from "../shared/env.mjs";
import { withCursorAgentPath } from "../shared/cursor-cli.mjs";

loadEnv();

const env = withCursorAgentPath();

const entry = fileURLToPath(
  new URL("../node_modules/cursor-agent-api-proxy/dist/server/standalone.js", import.meta.url),
);
const args = process.argv.slice(2);
const command = args[0] || "run";
const port = args[1] || "4646";

async function ensureRun() {
  if (command !== "run") return;
  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (health.ok) {
      console.log(
        `Cursor LLM proxy is already running on http://127.0.0.1:${port} — no need to start another copy.`,
      );
      console.log("After `cursor:login`, refresh Miracle; you do not have to restart the proxy.");
      process.exit(0);
    }
  } catch {
    /* port free or proxy not healthy yet */
  }
}

await ensureRun();

const child = spawn(
  process.execPath,
  [entry, command, ...(command === "run" ? [port] : args.slice(1))],
  { stdio: "inherit", env, cwd: projectRoot },
);

child.on("exit", (code) => process.exit(code ?? 1));