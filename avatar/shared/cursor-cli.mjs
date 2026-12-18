import fs from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { projectRoot } from "./env.mjs";

const shimDir = path.join(projectRoot, "scripts", "cursor-agent-shim");

function localAppData() {
  if (process.env.LOCALAPPDATA?.trim()) return process.env.LOCALAPPDATA.trim();
  if (process.env.USERPROFILE?.trim()) {
    return path.join(process.env.USERPROFILE.trim(), "AppData", "Local");
  }
  return "";
}

export function cursorAgentInstallDir() {
  return path.join(localAppData(), "cursor-agent");
}

export function isCursorAgentInstalled() {
  if (process.platform === "win32") {
    return fs.existsSync(path.join(cursorAgentInstallDir(), "agent.cmd"));
  }
  return true;
}

export function resolveCursorAgentExecutable() {
  if (process.platform === "win32") {
    const cmd = path.join(cursorAgentInstallDir(), "agent.cmd");
    if (fs.existsSync(cmd)) return cmd;
    const shim = path.join(shimDir, "agent.bat");
    if (fs.existsSync(shim)) return shim;
  }
  return "agent";
}

export function withCursorAgentPath(env = process.env) {
  const agentDir = cursorAgentInstallDir();
  const prefix = [shimDir, agentDir].filter((dir) => dir && fs.existsSync(dir));
  const pathKey = process.platform === "win32" ? "Path" : "PATH";
  const merged = [...prefix, env[pathKey] || env.PATH || ""].filter(Boolean).join(path.delimiter);
  const next = { ...env, [pathKey]: merged };
  if (process.platform === "win32") next.PATH = merged;
  return next;
}

export function spawnCursorAgent(args, options = {}) {
  const exe = resolveCursorAgentExecutable();
  const env = withCursorAgentPath(options.env);
  return spawn(exe, args, {
    stdio: options.stdio ?? "inherit",
    env,
    shell: process.platform === "win32",
    cwd: options.cwd,
  });
}

export function hasCursorAgentCredentials(env = process.env) {
  return Boolean(
    env.CURSOR_API_KEY?.trim() ||
      env.CURSOR_AUTH_TOKEN?.trim() ||
      env.CURSOR_API_KEY_FILE?.trim(),
  );
}

let authCache = { checkedAt: 0, ok: false };

export async function probeCursorAgentAuth(timeoutMs = 20_000) {
  if (!isCursorAgentInstalled() && !hasCursorAgentCredentials()) return false;
  if (hasCursorAgentCredentials()) return true;

  const now = Date.now();
  if (authCache.ok && now - authCache.checkedAt < 60_000) return true;

  let ok = await agentWhoamiOnce(timeoutMs);
  if (!ok) ok = await agentWhoamiOnce(timeoutMs);
  if (ok) {
    authCache.ok = true;
    authCache.checkedAt = now;
  } else {
    authCache.ok = false;
    authCache.checkedAt = 0;
  }
  return ok;
}

function agentWhoamiOnce(timeoutMs) {
  return new Promise((resolve) => {
    const child = spawnCursorAgent(["whoami"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.on("close", (code) => finish(code === 0));
    child.on("error", () => finish(false));
  });
}

export function invalidateCursorAgentAuthCache() {
  authCache.checkedAt = 0;
}