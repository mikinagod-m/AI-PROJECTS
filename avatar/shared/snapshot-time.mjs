/** Human desk clock + age labels (webhook / snapshot header). */

export function formatReceivedClock(isoOrMs) {
  const d =
    typeof isoOrMs === "number" && Number.isFinite(isoOrMs)
      ? new Date(isoOrMs)
      : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return String(isoOrMs);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const se = String(d.getSeconds()).padStart(2, "0");
  return `${y}-${mo}-${day} - ${h}:${mi}:${se}`;
}

export function formatAgeWords(seconds) {
  const s = Math.max(0, Math.round(Number(seconds)));
  if (s < 45) return "just now";
  if (s < 90) return "1 min ago";
  if (s < 3600) {
    const m = Math.round(s / 60);
    return `${m} min${m === 1 ? "" : "s"} ago`;
  }
  const h = Math.floor(s / 3600);
  const remM = Math.round((s % 3600) / 60);
  if (remM < 1) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${h} hour${h === 1 ? "" : "s"} ${remM} min${remM === 1 ? "" : "s"} ago`;
}

export function deskBarTimeMs(webhookState) {
  if (!webhookState || typeof webhookState !== "object") return null;
  let best = null;
  const t = Number(webhookState.t);
  if (Number.isFinite(t)) best = t;
  const layers = webhookState.layers;
  if (layers && typeof layers === "object") {
    for (const v of Object.values(layers)) {
      const n = Number(v);
      if (Number.isFinite(n) && (best === null || n > best)) best = n;
    }
  }
  return best;
}

export function freshAgeSeconds(receivedAtIso) {
  if (!receivedAtIso) return null;
  const t = Date.parse(receivedAtIso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.round((Date.now() - t) / 1000));
}

/** Clock = latest bar close (layers / t); age = time since bridge received. */
export function formatDeskUpdatedLine(webhookState) {
  const received = webhookState?.bridge_received_at;
  const barMs = deskBarTimeMs(webhookState);
  const clockSource = barMs != null ? barMs : received;
  if (!clockSource) {
    return `Desk updated: ${formatReceivedClock(new Date().toISOString())} (CDP pull — no webhook yet)`;
  }
  const clock = formatReceivedClock(clockSource);
  const ageSec =
    freshAgeSeconds(received) ??
    (typeof webhookState?.age_seconds === "number"
      ? Math.round(webhookState.age_seconds)
      : null);
  if (typeof ageSec === "number") {
    return `Desk updated: ${clock} (${formatAgeWords(ageSec)})`;
  }
  return `Desk updated: ${clock}`;
}

export function patchDeskUpdatedLine(snapshotText, webhookState) {
  const line = formatDeskUpdatedLine(webhookState);
  const lines = String(snapshotText || "").split(/\r?\n/);
  const idx = lines.findIndex((l) => l.startsWith("Desk updated:"));
  if (idx === -1) return null;
  lines[idx] = line;
  return lines.join("\n");
}