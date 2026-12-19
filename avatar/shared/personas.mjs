import fs from "node:fs";
import path from "node:path";
import { projectRoot } from "./env.mjs";

const RESERVED = new Set(["shared", "client", "node_modules", "dist", "docs", "public"]);

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

export function listPersonas() {
  const entries = fs.readdirSync(projectRoot, { withFileTypes: true });
  const personas = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || RESERVED.has(entry.name)) continue;
    const configPath = path.join(projectRoot, entry.name, "avatar.config.json");
    if (!fs.existsSync(configPath)) continue;
    personas.push(loadPersona(entry.name));
  }
  return personas.sort((a, b) => a.id.localeCompare(b.id));
}

export function loadPersona(id) {
  if (!/^[a-z0-9-]+$/.test(id)) fail(400, "Unknown persona.");
  const dir = path.join(projectRoot, id);
  const configPath = path.join(dir, "avatar.config.json");
  if (!fs.existsSync(configPath)) fail(404, "Unknown persona.");
  let config;
  try {
    config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  } catch {
    fail(500, `Could not read ${id}/avatar.config.json.`);
  }
  if (config.id !== id) {
    fail(500, `Persona folder "${id}" has id "${config.id}". They must match.`);
  }
  const promptName = config.systemPromptFile || "system-prompt.md";
  if (promptName.includes("..") || path.isAbsolute(promptName) || promptName.includes("/") || promptName.includes("\\")) {
    fail(500, `Persona ${id} has an invalid system prompt path.`);
  }
  const promptPath = path.join(dir, promptName);
  if (!fs.existsSync(promptPath)) fail(500, `Missing ${id}/${promptName}.`);
  let systemPrompt = fs.readFileSync(promptPath, "utf8").trim();
  if (!systemPrompt) fail(500, `${id}/${promptName} is empty.`);

  const thesisName = config.deskThesisFile;
  if (thesisName != null && thesisName !== "") {
    if (
      thesisName.includes("..") ||
      path.isAbsolute(thesisName) ||
      thesisName.includes("/") ||
      thesisName.includes("\\")
    ) {
      fail(500, `Persona ${id} has an invalid desk thesis path.`);
    }
    const thesisPath = path.join(dir, thesisName);
    if (fs.existsSync(thesisPath)) {
      const thesis = fs.readFileSync(thesisPath, "utf8").trim();
      if (thesis) {
        systemPrompt = `${systemPrompt}\n\nDesk thesis (operator session plan — levels must match webhook desk):\n${thesis}`;
      }
    }
  }

  return {
    id,
    displayName: String(config.displayName || id),
    description: String(config.description || ""),
    avatarIdEnv: String(config.avatarIdEnv || ""),
    voiceIdEnv: String(config.voiceIdEnv || ""),
    systemPrompt,
    maxTokens: Number(config.llm?.maxTokens) || 220,
    temperature: Number(config.llm?.temperature ?? 0.4),
    model: config.llm?.model ? String(config.llm.model) : "",
    maxTurns: Number(config.memory?.maxTurns) || 12,
  };
}

export function publicPersona(persona) {
  return {
    id: persona.id,
    displayName: persona.displayName,
    description: persona.description,
  };
}
