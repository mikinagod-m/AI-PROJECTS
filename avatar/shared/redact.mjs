const TOKEN_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g,
  /sk-[A-Za-z0-9_-]{8,}/g,
  /Bearer\s+\S+/gi,
  /X-API-KEY["']?\s*[:=]\s*\S+/gi,
  /xi-api-key["']?\s*[:=]\s*\S+/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}/g,
];

function secretValues() {
  const values = [];
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || value.length < 8) continue;
    if (!/KEY|TOKEN|SECRET|PASSWORD/i.test(key)) continue;
    values.push(value);
  }
  return values;
}

export function redact(value) {
  let out = String(value ?? "");
  for (const secret of secretValues()) {
    out = out.split(secret).join("[redacted]");
  }
  for (const pattern of TOKEN_PATTERNS) {
    out = out.replace(pattern, "[redacted]");
  }
  return out;
}

export function safeProviderDetail(value) {
  const clean = redact(value).replace(/\s+/g, " ").trim().slice(0, 180);
  if (!clean || /api[_ ]?key|token|secret|authorization/i.test(clean)) return "";
  return clean;
}
