import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sharedDir = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(sharedDir, "..");

let loadedMtime = null;

export function loadEnv() {
  const file = path.join(projectRoot, ".env");
  if (!fs.existsSync(file)) return;
  const mtime = fs.statSync(file).mtimeMs;
  if (loadedMtime === mtime) return;
  loadedMtime = mtime;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    // .env in this project is the source of truth when the file changes (avoids
    // stale LIVEAVATAR_SANDBOX=true from the parent shell blocking LIVEAVATAR_SANDBOX=false).
    process.env[key] = value;
  }
}
