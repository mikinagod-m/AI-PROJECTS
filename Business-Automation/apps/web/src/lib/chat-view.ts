import type { ChatReply } from "./types";

export type ChatView = {
  message: string;
  cameraName?: string;
  occurredAt?: string;
  clipId?: string;
};

function occurredAtIso(value: Date | string): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

export function chatReplyToView(reply: ChatReply): ChatView {
  if (!reply.ok) {
    return { message: reply.text };
  }
  return {
    message: reply.text,
    cameraName: reply.cameraName,
    occurredAt: occurredAtIso(reply.occurredAt),
    clipId: reply.clipId,
  };
}
