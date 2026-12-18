const MAX_MESSAGE_CHARS = 4000;
const MAX_CONTEXT_CHARS = 9000;

export function trimHistory(messages, maxTurns) {
  const clean = [];
  if (!Array.isArray(messages)) return clean;
  for (const message of messages) {
    if (!message || (message.role !== "user" && message.role !== "assistant")) continue;
    if (typeof message.content !== "string") continue;
    const content = message.content.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!content) continue;
    clean.push({ role: message.role, content });
  }
  const cap = Math.max(1, Number(maxTurns) || 1) * 2;
  const tail = clean.slice(-cap);
  if (tail[0]?.role === "assistant") tail.shift();
  return tail;
}

export function buildMessages({ systemPrompt, context, history, userText, maxTurns }) {
  const prompt = String(systemPrompt || "").trim();
  const snapshot = String(context || "").trim().slice(0, MAX_CONTEXT_CHARS);
  const system = snapshot
    ? `${prompt}\n\nMarket snapshot (replaces the previous snapshot; this is not conversation history):\n${snapshot}`
    : prompt;
  const turns = trimHistory([...(history || []), { role: "user", content: userText }], maxTurns);
  return { system, turns };
}

export function toOpenAIMessages(built) {
  return [{ role: "system", content: built.system }, ...built.turns];
}
