"use client";

import { useState } from "react";
import { chatReplyToView, type ChatView } from "@/lib/chat-view";
import type { ChatReply } from "@/lib/types";

export function AskForm({ siteId }: { siteId: string }) {
  const [view, setView] = useState<ChatView | null>(null);

  async function onSubmit(formData: FormData) {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        siteId,
        text: formData.get("text"),
      }),
    });
    const reply = (await res.json()) as ChatReply | { error: string };
    if ("error" in reply) {
      setView({ message: reply.error });
      return;
    }
    setView(chatReplyToView(reply));
  }

  return (
    <form action={onSubmit}>
      <label>
        Ask
        <input name="text" required />
      </label>
      <button type="submit">Send</button>
      {view ? (
        <div>
          <p>{view.message}</p>
          {view.cameraName ? <p>{view.cameraName}</p> : null}
          {view.occurredAt ? <p>{view.occurredAt}</p> : null}
          {view.clipId ? (
            <video controls src={`/api/clips/${view.clipId}`} />
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
