(() => {
  const STACK = ["7H-Fractal", "TSI-RSI", "Range Oscillator", "SMC Target"];

  function chartWidget() {
    try {
      const wv = window.TradingViewApi?._activeChartWidgetWV?.value?.();
      if (wv?._chartWidget) return wv._chartWidget;
    } catch (e) {
      /* ignore */
    }
    try {
      const api = window.TradingViewApi?.chart?.();
      if (api?._chartWidget) return api._chartWidget;
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  function matchesStack(name) {
    if (!name) return false;
    return STACK.some((token) => name.toLowerCase().includes(token.toLowerCase()));
  }

  function extractTableRows(items) {
    const tables = Object.create(null);
    for (const item of items) {
      const v = item.raw;
      if (!v) continue;
      const tid = v.tid || 0;
      if (!tables[tid]) tables[tid] = Object.create(null);
      if (!tables[tid][v.row]) tables[tid][v.row] = Object.create(null);
      tables[tid][v.row][v.col] = v.t || "";
    }
    const formatted = [];
    for (const tid of Object.keys(tables)) {
      const rows = tables[tid];
      const rowNums = Object.keys(rows)
        .map(Number)
        .sort((a, b) => a - b);
      for (const rn of rowNums) {
        const cols = rows[rn];
        const colNums = Object.keys(cols)
          .map(Number)
          .sort((a, b) => a - b);
        const line = colNums
          .map((cn) => cols[cn])
          .filter(Boolean)
          .join(" | ");
        if (line.trim()) formatted.push(line.trim());
      }
    }
    return formatted;
  }

  function tableCellsFromSource(s) {
    const items = [];
    try {
      const pc = s._graphics?._primitivesCollection;
      if (!pc?.dwgtablecells) return items;
      const outer = pc.dwgtablecells;
      const inner = outer.get?.("tableCells");
      let coll = inner?.get?.(false);
      if (!coll?._primitivesDataById?.size && outer._primitivesDataById?.size) {
        coll = outer;
      }
      if (coll?._primitivesDataById) {
        coll._primitivesDataById.forEach((v, id) => {
          items.push({ id, raw: v });
        });
      }
    } catch (e) {
      /* ignore */
    }
    return items;
  }

  function graphicsItems(s, collectionName, mapKey) {
    const items = [];
    try {
      const pc = s._graphics?._primitivesCollection;
      const outer = pc?.[collectionName];
      if (!outer) return items;
      const inner = outer.get?.(mapKey);
      let coll = inner?.get?.(false);
      if (!coll?._primitivesDataById?.size && outer._primitivesDataById?.size) {
        coll = outer;
      }
      if (coll?._primitivesDataById) {
        coll._primitivesDataById.forEach((v, id) => {
          items.push({ id, raw: v });
        });
      }
    } catch (e) {
      /* ignore */
    }
    return items;
  }

  function labelsFromSource(s) {
    return graphicsItems(s, "dwglabels", "labels").map((item) => {
      const v = item.raw || {};
      return {
        text: (v.t || "").trim(),
        price: v.y != null ? Math.round(v.y * 100) / 100 : null,
      };
    });
  }

  function horizontalLevelsFromSource(s) {
    const levels = [];
    const seen = new Set();
    for (const item of graphicsItems(s, "dwglines", "lines")) {
      const v = item.raw || {};
      if (v.y1 == null || v.y1 !== v.y2) continue;
      const y = Math.round(v.y1 * 100) / 100;
      if (seen.has(y)) continue;
      seen.add(y);
      levels.push(y);
    }
    levels.sort((a, b) => b - a);
    return levels;
  }

  function recentBars(apiChart, count = 48) {
    const out = [];
    try {
      const barsObj = apiChart?.getSeries?.()?.data?.()?.bars?.();
      const n = barsObj?.size?.() ?? 0;
      const start = Math.max(0, n - count);
      for (let i = start; i < n; i++) {
        const b = barsObj.valueAt(i);
        if (!b || b.length < 5) continue;
        out.push({
          t: b[0],
          o: Math.round(b[1] * 100) / 100,
          h: Math.round(b[2] * 100) / 100,
          l: Math.round(b[3] * 100) / 100,
          c: Math.round(b[4] * 100) / 100,
        });
      }
    } catch (e) {
      /* ignore */
    }
    return out;
  }

  function barSummary(bars) {
    if (!bars.length) return null;
    let hi = bars[0].h;
    let lo = bars[0].l;
    for (const b of bars) {
      hi = Math.max(hi, b.h);
      lo = Math.min(lo, b.l);
    }
    const first = bars[0];
    const last = bars[bars.length - 1];
    const change = last.c - first.o;
    return {
      bars: bars.length,
      high: hi,
      low: lo,
      range: Math.round((hi - lo) * 100) / 100,
      netChange: Math.round(change * 100) / 100,
      lastClose: last.c,
    };
  }

  function dataWindowValues(s) {
    const values = {};
    try {
      const dwv = s.dataWindowView?.();
      const items = dwv?.items?.();
      if (!items) return values;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item?._title && item._value && item._value !== "∅") {
          values[item._title] = item._value;
        }
      }
    } catch (e) {
      /* ignore */
    }
    return values;
  }

  function allChartWidgets() {
    const widgets = [];
    const seen = new Set();
    const add = (w) => {
      if (!w || seen.has(w)) return;
      seen.add(w);
      widgets.push(w);
    };
    try {
      const cwc = window.TradingViewApi?._chartWidgetCollection;
      const all = cwc?.getAll?.() || [];
      for (let i = 0; i < all.length; i++) {
        const c = all[i];
        if (c?._chartWidget) add(c._chartWidget);
        else if (c?.model) add(c);
      }
    } catch (e) {
      /* ignore */
    }
    add(chartWidget());
    return widgets;
  }

  const widgets = allChartWidgets();
  const apiChart = window.TradingViewApi?.chart?.();
  if (!widgets.length && !apiChart) {
    return {
      connected: false,
      error: "TradingView chart widget unavailable — focus the chart tab once.",
    };
  }

  let symbol = null;
  let interval = null;
  let lastBar = null;
  let studies = [];

  try {
    symbol = apiChart?.symbol?.() ?? null;
    interval = apiChart?.resolution?.() ?? null;
    const barsObj = apiChart?.getSeries?.()?.data?.()?.bars?.();
    const n = barsObj?.size?.() ?? 0;
    const last = n ? barsObj.valueAt(n - 1) : null;
    if (last) {
      lastBar = { t: last[0], o: last[1], h: last[2], l: last[3], c: last[4] };
    }
    studies = (apiChart?.getAllStudies?.() || []).map((s) => ({
      name: s.name || "?",
      id: String(s.id || ""),
    }));
  } catch (e) {
    /* ignore */
  }

  const recent = recentBars(apiChart, 48);
  const summary = barSummary(recent);

  const studyTables = [];
  const dataWindows = [];
  const studyLabels = [];
  const studyLevels = [];
  const seenStudy = new Set();

  const ingestSources = (sources) => {
    for (let si = 0; si < sources.length; si++) {
      const s = sources[si];
      if (!s?.metaInfo) continue;
      let name = "";
      try {
        const meta = s.metaInfo();
        name = meta.description || meta.shortDescription || "";
      } catch (e) {
        continue;
      }
      if (!matchesStack(name)) continue;
      if (seenStudy.has(name)) continue;
      seenStudy.add(name);

      const tableItems = tableCellsFromSource(s);
      if (tableItems.length) {
        studyTables.push({ name, rows: extractTableRows(tableItems) });
      }

      const dw = dataWindowValues(s);
      if (Object.keys(dw).length) {
        dataWindows.push({ name, values: dw });
      }

      const labels = labelsFromSource(s)
        .filter((l) => l.text || l.price != null)
        .slice(0, 40);
      if (labels.length) studyLabels.push({ name, labels });

      const levels = horizontalLevelsFromSource(s).slice(0, 30);
      if (levels.length) studyLevels.push({ name, levels });
    }
  };

  for (const cw of widgets) {
    try {
      const sources = cw?.model?.()?.model?.()?.dataSources?.() || [];
      ingestSources(sources);
    } catch (e) {
      /* ignore pane */
    }
  }

  return {
    connected: true,
    symbol,
    interval,
    lastBar,
    recentBars: recent,
    barSummary: summary,
    studies,
    studyTables,
    dataWindows,
    studyLabels,
    studyLevels,
  };
})()