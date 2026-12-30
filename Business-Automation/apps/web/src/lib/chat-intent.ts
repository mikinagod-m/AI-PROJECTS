import type { ChatIntent } from "./types";

export function parseChatIntent(text: string): ChatIntent {
  const t = text.toLowerCase();
  if (t.includes("last animal") || t.includes("where's the dog") || t.includes("wheres the dog")) {
    return { kind: "last_label", label: "animal" };
  }
  if (t.includes("last vehicle")) {
    return { kind: "last_label", label: "vehicle" };
  }
  if (t.includes("who came in last") || t.includes("last person")) {
    return { kind: "last_label", label: "person" };
  }
  return { kind: "unsupported" };
}
