import { loadEnv } from "../shared/env.mjs";
import { spawnCursorAgent } from "../shared/cursor-cli.mjs";

loadEnv();

const child = spawnCursorAgent(process.argv.slice(2), { stdio: "inherit" });

child.on("exit", (code) => process.exit(code ?? 1));