const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// LiveAvatar expects agent.speak audio as base64 PCM 16-bit 24 kHz mono.
// @heygen/liveavatar-web-sdk@0.0.24 sends the raw binary string from repeatAudio().
// Encode on the way out when the chunk is not already base64, so a later SDK
// release that encodes itself is left alone.
export function encodeSpeakFrame(data) {
  if (typeof data !== "string" || !data.includes('"agent.speak"')) return data;
  try {
    const message = JSON.parse(data);
    const speaks = message?.type === "agent.speak" || message?.type === "agent.speak_end";
    if (speaks && typeof message.audio === "string" && message.audio && !BASE64.test(message.audio)) {
      message.audio = btoa(message.audio);
      return JSON.stringify(message);
    }
  } catch {
    // Leave the frame unchanged when it is not a speak command.
  }
  return data;
}

export function installLiteAudioPatch() {
  if (typeof WebSocket === "undefined" || WebSocket.prototype.__avatarLitePatch) return;
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function patchedSend(data) {
    return send.call(this, encodeSpeakFrame(data));
  };
  WebSocket.prototype.__avatarLitePatch = true;
}

export function base64ToBinaryString(value) {
  return atob(String(value).replace(/\s/g, ""));
}
