import { createAvatarController } from "./avatar-session.js";
import { createSpeechInput } from "./stt.js";
import { patchDeskUpdatedLine } from "../shared/snapshot-time.mjs";

const statusEl = document.querySelector("#status");
const setupEl = document.querySelector("#setup");
const nameEl = document.querySelector("#persona-name");
const roleEl = document.querySelector("#persona-role");
const deskTickerEl = document.querySelector("#desk-ticker");
const deskTickerMetaEl = document.querySelector("#desk-ticker-meta");
const deskTickerPriceEl = document.querySelector("#desk-ticker-price");
const stageNote = document.querySelector("#stage-note");
const logEl = document.querySelector("#log");
const draftEl = document.querySelector("#draft");
const contextEl = document.querySelector("#context");
const pullChartBtn = document.querySelector("#pull-chart");
const startBtn = document.querySelector("#start");
const endBtn = document.querySelector("#end");
const interruptBtn = document.querySelector("#interrupt");
const talkBtn = document.querySelector("#talk");
const form = document.querySelector("#composer");
const video = document.querySelector("#avatar");
const snapshotDrawer = document.querySelector("#snapshot-drawer");
const setupDrawer = document.querySelector("#setup-drawer");
const fitMq = window.matchMedia("(max-width: 640px)");

function syncFitPanels() {
  const avatarOff = document.body.classList.contains("avatar-off");
  const mobile = fitMq.matches;
  const openPanels = avatarOff ? true : !mobile;
  if (snapshotDrawer) snapshotDrawer.open = openPanels;
  if (setupDrawer) setupDrawer.open = openPanels;
}

syncFitPanels();
fitMq.addEventListener("change", syncFitPanels);

const history = [];
const personaSelect = document.querySelector("#persona");
const personaPicker = document.querySelector("#persona-picker");
let personas = [];
let personaId = "miracle";
let voiceConfigured = false;
let health = null;
let contextDirty = false;
let deskAgeTimer = null;
let busy = false;
let generation = 0;
let live = false;

const avatar = createAvatarController(video);
avatar.on((event) => {
  if (event.type === "connected" || event.type === "stream") {
    live = true;
    stageNote.hidden = true;
    setStatus(health?.sandbox ? "Sandbox session is live." : "Session is live.");
    syncButtons();
  }
  if (event.type === "speak-start") setStatus("Speaking.");
  if (event.type === "speak-end" && live) {
    setStatus(health?.sandbox ? "Sandbox session is live." : "Session is live.");
  }
  if (event.type === "disconnected") {
    live = false;
    stageNote.hidden = false;
    stageNote.textContent = "The session ended.";
    setStatus("Session ended.");
    syncButtons();
  }
});

const speech = createSpeechInput({
  onPartial(text) {
    draftEl.value = text;
  },
  onFinal(text) {
    draftEl.value = text;
    submitTurn(text);
  },
  onError() {
    setStatus("The microphone could not start. Type the line instead.");
  },
});

if (!speech.supported) {
  talkBtn.hidden = true;
  renderSetupNotes([
    "This browser has no speech recognition. Type instead. Chrome supports it.",
  ]);
}

function renderSetupNotes(notes) {
  setupEl.replaceChildren();
  if (!notes.length) return;
  const list = document.createElement("ul");
  list.className = "setup-notes";
  for (const note of notes) {
    const item = document.createElement("li");
    item.textContent = note;
    list.appendChild(item);
  }
  setupEl.appendChild(list);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submitTurn(draftEl.value);
});

personaSelect.addEventListener("change", () => {
  const persona = personas.find((item) => item.id === personaSelect.value);
  if (!persona || persona.id === personaId) return;
  generation += 1;
  history.length = 0;
  logEl.replaceChildren();
  draftEl.value = "";
  if (live) avatar.stop();
  showPersona(persona);
  renderSetup();
  setStatus(`${persona.displayName} is ready.`);
});

pullChartBtn?.addEventListener("click", async () => {
  pullChartBtn.disabled = true;
  setStatus("Reading your TradingView chart.");
  try {
    const response = await fetch(`/api/chart/pull?persona=${encodeURIComponent(personaId)}`);
    const payload = await response.json();
    if (!response.ok) {
      const steps = Array.isArray(payload.setup) ? payload.setup.join(" ") : "";
      throw new Error([payload.error, steps].filter(Boolean).join(" "));
    }
    contextEl.value = payload.snapshot || "";
    contextDirty = false;
    applyDeskTicker(deskTickerFromSnapshot(contextEl.value));
    startDeskAgeTicker();
    setStatus("Chart snapshot loaded.");
  } catch (error) {
    setStatus(error.message || "Could not read the chart.");
  } finally {
    pullChartBtn.disabled = false;
  }
});

document.querySelector("#clear").addEventListener("click", () => {
  generation += 1;
  history.length = 0;
  logEl.replaceChildren();
  draftEl.value = "";
  busy = false;
  syncButtons();
  setStatus("Conversation cleared.");
});

startBtn.addEventListener("click", startSession);
endBtn.addEventListener("click", () => avatar.stop());
contextEl?.addEventListener("input", () => {
  contextDirty = true;
  stopDeskAgeTicker();
});

function stopDeskAgeTicker() {
  if (deskAgeTimer) {
    clearInterval(deskAgeTimer);
    deskAgeTimer = null;
  }
}

function startDeskAgeTicker() {
  stopDeskAgeTicker();
  const hasSnapshot = contextEl?.value?.includes("Desk updated:");
  if (!hasSnapshot) {
    void refreshDeskHeader();
    return;
  }
  deskAgeTimer = setInterval(() => {
    void refreshDeskUpdatedLine();
    void refreshDeskHeader();
  }, 30_000);
  void refreshDeskHeader();
}

function formatHeaderPrice(price) {
  return Number(price).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function deskTickerMetaLine(ticker) {
  const parts = [];
  if (ticker.symbol) parts.push(ticker.symbol);
  if (ticker.timeframe) parts.push(`${ticker.timeframe}m`);
  return parts.join(" @ ");
}

function applyDeskTicker(ticker) {
  if (!deskTickerEl || !deskTickerPriceEl) return;
  if (ticker?.price == null || !Number.isFinite(Number(ticker.price))) {
    deskTickerEl.hidden = true;
    return;
  }
  if (deskTickerMetaEl) {
    deskTickerMetaEl.textContent = deskTickerMetaLine(ticker) || "Desk";
  }
  deskTickerPriceEl.textContent = formatHeaderPrice(ticker.price);
  deskTickerEl.hidden = false;
}

function deskTickerFromSnapshot(text) {
  const body = String(text || "");
  if (!body) return null;
  const sym = body.match(/^Symbol:\s*(.+?)\s*@\s*(\S+)/m);
  const webhook = body.match(/^Webhook last close:\s*([\d.]+)/m);
  const barClose = body.match(/^Last loaded bar close:\s*([\d.]+)/m);
  const windowLast = body.match(/Loaded window:.*last ([\d.]+)/);
  const price = webhook?.[1] ?? barClose?.[1] ?? windowLast?.[1];
  if (!price) return null;
  let symbol = sym?.[1]?.trim() ?? null;
  if (symbol) {
    const colon = symbol.indexOf(":");
    if (colon >= 0) symbol = symbol.slice(colon + 1);
  }
  const tf = sym?.[2]?.replace(/\s*\(chart TF\)$/i, "").trim() ?? null;
  return { symbol, timeframe: tf, price: Number(price) };
}

async function refreshDeskHeader() {
  try {
    const response = await fetch("/api/webhook-desk");
    const payload = await response.json();
    if (payload.ticker?.price != null) {
      applyDeskTicker(payload.ticker);
      return;
    }
  } catch {
    /* ignore */
  }
  if (contextEl?.value && !contextDirty) {
    applyDeskTicker(deskTickerFromSnapshot(contextEl.value));
  }
}

async function refreshDeskUpdatedLine() {
  if (contextDirty || busy || !contextEl?.value) return;
  try {
    const response = await fetch("/api/webhook-desk");
    const payload = await response.json();
    if (!payload.ok || !payload.state) return;
    const next = patchDeskUpdatedLine(contextEl.value, payload.state);
    if (next) contextEl.value = next;
    if (payload.ticker) applyDeskTicker(payload.ticker);
  } catch {
    /* ignore */
  }
}

interruptBtn.addEventListener("click", () => {
  generation += 1;
  avatar.interrupt();
  busy = false;
  syncButtons();
  if (live) setStatus("Interrupted.");
});

talkBtn.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  if (!speech.supported || busy) return;
  talkBtn.setPointerCapture(event.pointerId);
  if (avatar.speaking) avatar.interrupt();
  setStatus("Listening.");
  speech.start();
});
talkBtn.addEventListener("pointerup", () => speech.stop());
talkBtn.addEventListener("pointercancel", () => speech.stop());

window.addEventListener("pagehide", () => {
  stopDeskAgeTicker();
  avatar.stop();
});

const panelDesk = document.querySelector("#panel-desk");
const panelReview = document.querySelector("#panel-review");
const reviewCsvEl = document.querySelector("#review-csv");
const reviewQuestionEl = document.querySelector("#review-question");
const reviewOutputEl = document.querySelector("#review-output");
const reviewNarrationEl = document.querySelector("#review-narration");
const reviewRunBtn = document.querySelector("#review-run");
let lastReviewPayload = null;

function setAppMode(mode) {
  const desk = mode === "desk";
  if (panelDesk) panelDesk.hidden = !desk;
  if (panelReview) panelReview.hidden = desk;
  for (const btn of document.querySelectorAll(".mode-tab")) {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  }
}

for (const btn of document.querySelectorAll(".mode-tab")) {
  btn.addEventListener("click", () => setAppMode(btn.dataset.mode || "desk"));
}

reviewRunBtn?.addEventListener("click", async () => {
  const csv = reviewCsvEl?.value?.trim();
  if (!csv) {
    setStatus("Paste broker CSV in Review first.");
    return;
  }
  reviewRunBtn.disabled = true;
  reviewRunBtn.textContent = "Running…";
  setStatus("Edge-Finder: joining trades to signal log.");
  try {
    const response = await fetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        csvText: csv,
        question: reviewQuestionEl?.value?.trim() || "",
        narrate: true,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Review failed.");
    lastReviewPayload = payload;
    const { narration, ...json } = payload;
    if (reviewOutputEl) reviewOutputEl.textContent = JSON.stringify(json, null, 2);
    if (reviewNarrationEl) {
      reviewNarrationEl.replaceChildren();
      if (narration) {
        const p = document.createElement("p");
        p.textContent = narration;
        reviewNarrationEl.append(p);
      }
    }
    setStatus("Review complete.");
  } catch (error) {
    setStatus(error.message || "Review failed.");
  } finally {
    reviewRunBtn.disabled = false;
    reviewRunBtn.textContent = "Run review";
  }
});

document.querySelector("#review-copy-json")?.addEventListener("click", async () => {
  if (!lastReviewPayload) return;
  const { narration: _n, ...json } = lastReviewPayload;
  await navigator.clipboard.writeText(JSON.stringify(json, null, 2));
  setStatus("Review JSON copied.");
});

boot();

async function refreshHealth() {
  try {
    health = await (await fetch("/api/health")).json();
    renderSetup();
    if (health.llmConfigured && !busy) setStatus("Ready for a line.");
  } catch {
    /* ignore */
  }
}

async function boot() {
  try {
    const [healthResponse, personaResponse] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/personas"),
    ]);
    health = await healthResponse.json();
    const payload = await personaResponse.json();
    personas = payload.personas || [];
    for (const persona of personas) {
      const option = document.createElement("option");
      option.value = persona.id;
      option.textContent = persona.displayName;
      personaSelect.append(option);
    }
    personaPicker.hidden = personas.length < 2;
    const initial = personas.find((item) => item.id === "miracle") || personas[0];
    if (initial) {
      personaSelect.value = initial.id;
      showPersona(initial);
    }
    renderSetup();
    if (health.llmProvider === "placeholder") setStatus("Placeholder model is on.");
    else if (
      health.llmProvider === "cursor" &&
      health.cursorTransport === "proxy" &&
      health.cursorProxyUp === false
    ) {
      setStatus("Cursor LLM proxy is off.");
    } else if (health.llmProvider === "cursor" && health.cursorAgentAuthenticated === false) {
      setStatus("Cursor Agent needs sign-in.");
    } else setStatus("Ready for a line.");
  } catch (error) {
    const network =
      error?.message === "Failed to fetch" ||
      /fetch failed|networkerror/i.test(String(error?.message || ""));
    setStatus(
      network
        ? `Miracle is not reachable at ${window.location.origin} — run Start Miracle Desk (or pnpm dev) on the host Mac, then refresh.`
        : "The local server did not answer.",
    );
  }
  void refreshDeskHeader();
  syncButtons();
  window.addEventListener("focus", () => {
    refreshHealth();
  });
}

function showPersona(persona) {
  personaId = persona.id;
  voiceConfigured = Boolean(persona.voiceConfigured);
  nameEl.textContent = persona.displayName;
  roleEl.textContent = persona.description || "Private session";
  document.title = persona.displayName;
}

function renderSetup() {
  if (!health) return;
  const notes = [];
  if (!health.liveAvatarConfigured) {
    notes.push("LiveAvatar key is not set. Start session stays off until LIVEAVATAR_API_KEY is in .env.");
  } else if (health.sandbox) {
    notes.push(
      "Sandbox mode uses LiveAvatar's fixed public test face — not the avatar you picked in the dashboard. MIRACLE_AVATAR_ID is ignored until you set LIVEAVATAR_SANDBOX=false.",
    );
    if (health.liveAvatarIgnoresCustomBecauseSandbox) {
      notes.push("You already set MIRACLE_AVATAR_ID; turn sandbox off and End session → Start session to stream that avatar.");
    }
  } else if (!health.liveAvatarCustomIdSet) {
    notes.push("Set MIRACLE_AVATAR_ID in .env to the avatar id from app.liveavatar.com (Avatars → copy id).");
  } else if (health.liveAvatarUsesCustomAvatar && health.liveAvatarAvatarId) {
    const tail = health.liveAvatarAvatarId.slice(-8);
    notes.push(`Custom avatar id …${tail} — End session and Start again after changing .env.`);
  }
  if (health.llmProvider === "placeholder") {
    notes.push(
      "The language model is the placeholder. Set LLM_PROVIDER=cursor and start the Cursor LLM proxy to run Miracle's prompt through your Cursor subscription.",
    );
  } else if (
    health.llmProvider === "cursor" &&
    health.cursorTransport === "proxy" &&
    health.cursorProxyUp === false
  ) {
    notes.push(
      `Start the Cursor LLM proxy at ${health.cursorProxyRoot || "127.0.0.1:4646"} (corepack pnpm cursor:proxy). Or set CURSOR_LLM_TRANSPORT=direct in .env and restart dev.`,
    );
  } else if (health.llmProvider === "cursor" && health.cursorAgentAuthenticated === false) {
    notes.push(
      "The proxy is up but the Cursor Agent CLI is not signed in (the Cursor editor login is separate). Run `corepack pnpm cursor:login` in the avatar folder, then `corepack pnpm cursor:check`. Or put CURSOR_API_KEY from cursor.com/settings in .env and restart the proxy.",
    );
  } else if (health.llmProvider === "cursor" && health.cursorTransport === "direct") {
    notes.push("Turns call the Cursor Agent CLI in read-only ask mode (no separate proxy).");
  } else if (health.llmProvider === "cursor") {
    notes.push("Turns run through your Cursor subscription via the local LLM proxy.");
  }
  if (!voiceConfigured) {
    notes.push("Voice stays silent until ELEVENLABS_API_KEY and MIRACLE_ELEVENLABS_VOICE_ID are set. Text still comes back.");
  }
  if (health.tradingViewChartConnected === false) {
    notes.push(
      "TradingView link: start Chrome with remote debugging (see docs/tradingview.md), open your XAU 3m chart with 7H-Fractal, TSI-RSI Direction, Range Oscillator v4, and SMC Target v2, then use Pull from chart.",
    );
  } else if (health.tradingViewChartConnected === true) {
    notes.push("TradingView chart tab is reachable — Pull from chart fills the market snapshot.");
  }
  if (health.tradingViewWebhookLive === false) {
    notes.push(
      "Live desk webhook: deploy tv-bridge on Railway and set TV_BRIDGE_URL in .env (docs/miracle-railway.md), or run tv:bridge + tunnel locally.",
    );
  } else if (health.tradingViewWebhookLive === true) {
    notes.push("Live desk webhook is fresh — Pull from chart includes narrator / TSI-RSI / Range / SMC rows.");
  }
  if (health.wideContext === true) {
    notes.push(
      "Wide context is on: each Send adds Yahoo gold/DXY tape and headline RSS on top of your desk snapshot (desk prices still win for levels).",
    );
  }
  if (!speech.supported) {
    notes.unshift("This browser has no speech recognition. Type instead. Chrome supports it.");
  }
  renderSetupNotes(notes);
}

async function startSession() {
  setStatus("Opening the session.");
  startBtn.disabled = true;
  try {
    const response = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ persona: personaId }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not start a session.");
    await avatar.start(payload.sessionToken);
  } catch (error) {
    setStatus(error.message || "Could not start a session.");
    syncButtons();
  }
}

async function submitTurn(raw) {
  const text = raw.trim();
  if (!text) return;
  if (busy) {
    setStatus("Still working on the last line. Wait or click Interrupt if a session is live.");
    return;
  }
  const turn = ++generation;
  busy = true;
  syncButtons();
  addLine("You", text);
  draftEl.value = "";
  setStatus(contextDirty ? "Thinking." : "Refreshing chart, then thinking.");
  try {
    const response = await fetch("/api/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        persona: personaId,
        text,
        context: contextEl.value,
        history,
        autoPull: true,
        contextDirty,
      }),
    });
    let payload = {};
    try {
      payload = await response.json();
    } catch {
      throw new Error("The server returned a bad response. Restart pnpm dev and try again.");
    }
    if (turn !== generation) return;
    if (!response.ok) throw new Error(payload.error || "The turn failed.");
    if (typeof payload.snapshot === "string" && payload.snapshotRefreshed) {
      contextEl.value = payload.snapshot;
      contextDirty = false;
      applyDeskTicker(deskTickerFromSnapshot(contextEl.value));
      startDeskAgeTicker();
    }
    history.push({ role: "user", content: text }, { role: "assistant", content: payload.text });
    addLine(nameEl.textContent, payload.text);
    if (payload.audioBase64 && live) {
      avatar.speak(payload.audioBase64);
      setStatus("Sending the line to the avatar.");
    } else if (live) {
      setStatus("Text is back. Voice is not configured, so the avatar stayed quiet.");
    } else {
      setStatus("Text is back. Start a session when you want the avatar to say it.");
    }
    if (payload.snapshotWarning && !payload.snapshotRefreshed) {
      setStatus(`${payload.snapshotWarning} Text is back.`);
    }
  } catch (error) {
    if (turn !== generation) return;
    const message = error.message || "The turn failed.";
    setStatus(message);
    if (/not signed in|authentication required/i.test(message)) {
      refreshHealth();
    }
  } finally {
    if (turn === generation) {
      busy = false;
      syncButtons();
    } else if (busy) {
      busy = false;
      syncButtons();
    }
  }
}

function addLine(who, text) {
  const line = document.createElement("p");
  const name = document.createElement("span");
  name.className = "who";
  name.textContent = who;
  line.append(name, document.createTextNode(text));
  logEl.append(line);
  logEl.scrollTop = logEl.scrollHeight;
}

function setStatus(text) {
  statusEl.textContent = text;
  const hot = text === "Speaking." || text === "Listening." || text === "Thinking.";
  document.body.dataset.energy = hot ? "hot" : live ? "on" : "idle";
}

function syncButtons() {
  startBtn.disabled = live || busy || !health?.liveAvatarConfigured;
  endBtn.disabled = !live;
  interruptBtn.disabled = !live;
  talkBtn.disabled = busy;
  const sendBtn = document.querySelector("#send");
  if (sendBtn) {
    sendBtn.disabled = busy;
    sendBtn.textContent = busy ? "Thinking…" : "Send";
  }
}
