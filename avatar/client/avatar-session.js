import {
  AgentEventsEnum,
  LiveAvatarSession,
  SessionEvent,
} from "@heygen/liveavatar-web-sdk";
import { base64ToBinaryString, installLiteAudioPatch } from "./lite-audio-patch.js";

installLiteAudioPatch();

export function createAvatarController(video) {
  let session = null;
  let speaking = false;
  const listeners = new Set();

  function emit(event) {
    for (const listener of listeners) listener(event);
  }

  return {
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get speaking() {
      return speaking;
    },
    get connected() {
      return Boolean(session);
    },
    async start(sessionToken) {
      await this.stop();
      const next = new LiveAvatarSession(sessionToken, {
        voiceChat: { autoStart: false },
      });
      session = next;
      next.on(SessionEvent.SESSION_STREAM_READY, () => {
        if (session !== next) return;
        next.attach(video);
        video.play().catch(() => {});
        emit({ type: "stream" });
      });
      next.on(AgentEventsEnum.AVATAR_SPEAK_STARTED, () => {
        if (session !== next) return;
        speaking = true;
        emit({ type: "speak-start" });
      });
      next.on(AgentEventsEnum.AVATAR_SPEAK_ENDED, () => {
        if (session !== next) return;
        speaking = false;
        emit({ type: "speak-end" });
      });
      next.on(SessionEvent.SESSION_DISCONNECTED, () => {
        if (session !== next) return;
        speaking = false;
        session = null;
        emit({ type: "disconnected" });
      });
      try {
        await next.start();
      } catch (error) {
        if (session === next) session = null;
        try {
          await next.stop();
        } catch {
          // The failed start already closed the session.
        }
        throw error;
      }
      if (session === next) emit({ type: "connected" });
    },
    speak(audioBase64) {
      if (!session) throw new Error("Start a session before the avatar can speak.");
      session.repeatAudio(base64ToBinaryString(audioBase64));
    },
    interrupt() {
      speaking = false;
      try {
        session?.interrupt();
      } catch {
        // The session is already stopped.
      }
    },
    async stop() {
      const current = session;
      session = null;
      speaking = false;
      if (!current) return;
      try {
        await current.stop();
      } catch {
        // The session is already stopped.
      }
    },
  };
}
