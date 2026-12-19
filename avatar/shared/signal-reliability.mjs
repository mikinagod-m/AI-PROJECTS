import { utcMsToLondonIso } from "./trade-import.mjs";

const LAYER_FLAG = {
  h7: (data) => data?.dxyOk !== false,
  tsm: (data) => data?.rsiOk !== false,
  range: (data) => data?.oscOk !== false,
  smc: (data) => data?.dxyCorrOk !== false,
};

/** 7H-style London session blocks (hour in Europe/London). */
export function londonSessionBlock(utcMs) {
  const iso = utcMsToLondonIso(utcMs);
  const hour = Number(iso.slice(11, 13));
  if (hour >= 18 || hour < 1) return "18:00–01:00";
  if (hour >= 1 && hour < 8) return "01:00–08:00";
  if (hour >= 8 && hour < 15) return "08:00–15:00";
  return "15:00–18:00";
}

export function londonHourLabel(utcMs) {
  return utcMsToLondonIso(utcMs).slice(11, 13) + ":00";
}

/**
 * @param {object[]} logRows — /signal-log rows
 */
export function computeSignalReliability(logRows) {
  const layers = ["h7", "tsm", "range", "smc"];
  const summary = {};
  const byHour = {};
  const bySession = {};

  for (const layer of layers) {
    const layerRows = logRows.filter((r) => r.layer === layer);
    let bad = 0;
    const flagFn = LAYER_FLAG[layer];
    for (const row of layerRows) {
      const ok = flagFn(row.data);
      if (!ok) bad += 1;
      const hour = londonHourLabel(row.t);
      const session = londonSessionBlock(row.t);
      if (!byHour[hour]) byHour[hour] = {};
      if (!byHour[hour][layer]) byHour[hour][layer] = { total: 0, bad: 0 };
      byHour[hour][layer].total += 1;
      if (!ok) byHour[hour][layer].bad += 1;

      if (!bySession[session]) bySession[session] = {};
      if (!bySession[session][layer]) bySession[session][layer] = { total: 0, bad: 0 };
      bySession[session][layer].total += 1;
      if (!ok) bySession[session][layer].bad += 1;
    }
    summary[layer] = {
      total: layerRows.length,
      feedUnavailable: bad,
      unavailableRate: layerRows.length ? bad / layerRows.length : null,
    };
  }

  return { summary, byHour, bySession };
}