// Parsing for market data uploads (OHLCV bars). Pure functions, no database,
// so the same code runs in the browser, the API and the tests.

export type Bar = { t: string; o: number; h: number; l: number; c: number; v: number | null };
export type BarParse = { bars: Bar[]; errors: string[]; symbols: string[] };

export const MAX_BARS_PER_UPLOAD = 50_000;
export const MAX_RECORDS_PER_UPLOAD = 20_000;

/** Kinds of market data a dataset can hold. "ohlcv" is stored as bars; the rest as records. */
export const DATA_KINDS = [
  { id: "ohlcv", label: "OHLCV bars", desc: "Open/high/low/close/volume bars at a fixed resolution (1s, 1m, 1h, 1D…)" },
  { id: "trades", label: "Trades (tick)", desc: "Every trade: price, size, aggressor side" },
  { id: "tbbo", label: "Quotes / TBBO", desc: "Top of book: best bid/ask price and size, often with each trade" },
  { id: "mbp-1", label: "MBP-1", desc: "Market by price, top level: book updates at the best bid/ask" },
  { id: "mbp-10", label: "MBP-10", desc: "Market by price, 10 levels of depth" },
  { id: "mbo", label: "MBO (order book)", desc: "Market by order: every add/cancel/modify/trade/fill message with order id" },
  { id: "stats", label: "Statistics", desc: "Settlement, open interest, session high/low and similar daily figures" },
  { id: "other", label: "Other", desc: "Any other time-stamped data (economic events, indicators, signals, COT…)" },
] as const;
export const DATA_KIND_IDS: string[] = DATA_KINDS.map((k) => k.id);

export type DataRecord = { t: string; seq: number; data: Record<string, unknown> };
export type RecordParse = { records: DataRecord[]; errors: string[]; symbols: string[] };

/** Offset of an IANA time zone from UTC at a given instant, in ms. */
function tzOffset(ms: number, tz: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

export function validTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const NAIVE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d+)?)?)?$/;
const US = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?$/;
const COMPACT = /^(\d{4})(\d{2})(\d{2})(?:[ T]?(\d{2}):?(\d{2})(?::?(\d{2}))?)?$/;

/**
 * Turn a timestamp into ISO UTC. Accepts ISO with an offset or Z, unix
 * seconds/milliseconds, "YYYY-MM-DD HH:MM[:SS]", "MM/DD/YYYY HH:MM [AM]" and
 * "YYYYMMDD HHMMSS". Times without an offset are read in `tz` (default UTC).
 */
export function toUtcIso(raw: string | number, tz = "UTC"): string | null {
  if (typeof raw === "number" || /^\d{9,13}(\.\d+)?$/.test(String(raw).trim())) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const ms = n > 1e11 ? n : n * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return null;
  let m = NAIVE.exec(s);
  let parts: number[] | null = null;
  if (m) parts = [+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), Math.round(Number(m[7] ?? 0) * 1000)];
  else if ((m = US.exec(s))) {
    let h = +(m[4] ?? 0);
    if (m[7]) h = (h % 12) + (/p/i.test(m[7]) ? 12 : 0);
    parts = [+m[3], +m[1], +m[2], h, +(m[5] ?? 0), +(m[6] ?? 0), 0];
  } else if ((m = COMPACT.exec(s))) parts = [+m[1], +m[2], +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), 0];
  if (parts) {
    const [y, mo, d, h, mi, se, ms] = parts;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 60) return null;
    const guess = Date.UTC(y, mo - 1, d, h, mi, se, ms);
    if (tz === "UTC") return new Date(guess).toISOString();
    let t = guess - tzOffset(guess, tz);
    const off2 = tzOffset(t, tz);
    if (guess - off2 !== t) t = guess - off2; // across a DST change
    return new Date(t).toISOString();
  }
  // Has an explicit offset / Z, or some other format Date understands.
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,$\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function finish(rows: Bar[], errors: string[], symbols: Set<string>): BarParse {
  // Sort by time and keep the last copy of any duplicate time.
  const byT = new Map<string, Bar>();
  for (const b of rows) byT.set(b.t, b);
  const bars = [...byT.values()].sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  if (bars.length > MAX_BARS_PER_UPLOAD)
    errors.unshift(`Too many bars (${bars.length}). Upload at most ${MAX_BARS_PER_UPLOAD.toLocaleString("en-US")} per request; split the file.`);
  return { bars, errors, symbols: [...symbols] };
}

function makeBar(t: string | null, o: unknown, h: unknown, l: unknown, c: unknown, v: unknown, where: string, errors: string[]): Bar | null {
  const close = num(c);
  if (!t) {
    if (errors.length < 8) errors.push(`${where}: unreadable time — skipped.`);
    return null;
  }
  if (close === null) {
    if (errors.length < 8) errors.push(`${where}: no close price — skipped.`);
    return null;
  }
  const open = num(o) ?? close;
  const high = num(h) ?? Math.max(open, close);
  const low = num(l) ?? Math.min(open, close);
  if (high < low) {
    if (errors.length < 8) errors.push(`${where}: high is below low — skipped.`);
    return null;
  }
  return { t, o: open, h: high, l: low, c: close, v: num(v) };
}

/** JSON bars: [{t|time|timestamp, o|open, h|high, l|low, c|close, v|volume}] or [[t,o,h,l,c,v], …]. */
export function barsFromJson(input: unknown[], tz = "UTC"): BarParse {
  const errors: string[] = [];
  const rows: Bar[] = [];
  input.forEach((x, i) => {
    const where = `bars[${i}]`;
    if (Array.isArray(x)) {
      const b = makeBar(toUtcIso(x[0] as string, tz), x[1], x[2], x[3], x[4], x[5], where, errors);
      if (b) rows.push(b);
    } else if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      const t = o.t ?? o.time ?? o.timestamp ?? o.ts ?? o.date ?? o.datetime;
      const b = makeBar(
        t === undefined || t === null ? null : toUtcIso(t as string, tz),
        o.o ?? o.open, o.h ?? o.high, o.l ?? o.low, o.c ?? o.close ?? o.price ?? o.last, o.v ?? o.volume ?? o.vol, where, errors,
      );
      if (b) rows.push(b);
    } else if (errors.length < 8) errors.push(`${where}: must be an object or an array — skipped.`);
  });
  return finish(rows, errors, new Set());
}

function splitLine(l: string, d: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i];
    if (ch === '"') {
      if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q;
    } else if (ch === d && !q) { out.push(cur.trim()); cur = ""; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * CSV/TSV bars as exported by most platforms (TradingView, NinjaTrader,
 * Sierra Chart, Databento, Polygon…). Needs a header row. Columns are matched
 * by name: date/time (or one datetime/timestamp column), open, high, low,
 * close (or last/price), volume, and optionally symbol.
 */
export function barsFromCsv(text: string, tz = "UTC"): BarParse {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  const errors: string[] = [];
  if (lines.length < 2) return { bars: [], errors: ["Need a header row and at least one bar."], symbols: [] };
  const delim = [",", "\t", ";", "|"].map((d) => ({ d, n: splitLine(lines[0], d).length })).sort((a, b) => b.n - a.n)[0].d;
  const header = splitLine(lines[0], delim).map((h) => h.toLowerCase().replace(/[<>"]/g, "").trim());
  const find = (...res: RegExp[]) => {
    for (const re of res) {
      const i = header.findIndex((h) => re.test(h));
      if (i >= 0) return i;
    }
    return -1;
  };
  const dt = find(/^(datetime|timestamp|ts_event|ts|time_?stamp|date_?time|bar_?time)$/);
  const dateI = dt >= 0 ? -1 : find(/^(date|day|trade_?date)$/);
  const timeI = dt >= 0 ? -1 : find(/^(time|bar time)$/);
  const single = dt >= 0 ? dt : dateI < 0 ? timeI : -1;
  const oI = find(/^(open|o|open_?price)$/);
  const hI = find(/^(high|h|high_?price)$/);
  const lI = find(/^(low|l|low_?price)$/);
  const cI = find(/^(close|c|last|price|close_?price|settle)$/);
  const vI = find(/^(volume|vol|v|total_?volume)$/);
  const sI = find(/^(symbol|ticker|instrument|contract|sym)$/);
  if (single < 0 && dateI < 0) return { bars: [], errors: ["No time column. Name it time, date, datetime or timestamp."], symbols: [] };
  if (cI < 0) return { bars: [], errors: ["No close column. Name it close, last or price."], symbols: [] };
  const rows: Bar[] = [];
  const symbols = new Set<string>();
  lines.slice(1).forEach((line, i) => {
    const c = splitLine(line, delim);
    const rawT = single >= 0 ? c[single] : timeI >= 0 ? `${c[dateI]} ${c[timeI]}` : c[dateI];
    const b = makeBar(toUtcIso(rawT ?? "", tz), c[oI], c[hI], c[lI], c[cI], vI >= 0 ? c[vI] : null, `Row ${i + 2}`, errors);
    if (b) rows.push(b);
    if (sI >= 0 && c[sI]) symbols.add(c[sI].toUpperCase());
  });
  return finish(rows, errors, symbols);
}

const TIME_KEYS = ["ts_event", "ts", "timestamp", "time", "datetime", "date_time", "ts_recv", "date"];
const SEQ_KEYS = ["sequence", "seq", "sequence_number"];

function cell(v: string): unknown {
  if (v === "") return null;
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v) && !(v.length > 15 && !v.includes("."))) return Number(v);
  return v;
}

function finishRecords(rows: { t: string; data: Record<string, unknown>; seq: number | null }[], errors: string[], symbols: Set<string>): RecordParse {
  // seq: the source's sequence number if it has one, else the record's position
  // among records with the same time, so re-uploading the same file overwrites.
  const nth = new Map<string, number>();
  const records = rows.map((r) => {
    const k = r.t;
    const n = nth.get(k) ?? 0;
    nth.set(k, n + 1);
    return { t: r.t, seq: r.seq ?? n, data: r.data };
  });
  records.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.seq - b.seq));
  if (records.length > MAX_RECORDS_PER_UPLOAD)
    errors.unshift(`Too many records (${records.length}). Upload at most ${MAX_RECORDS_PER_UPLOAD.toLocaleString("en-US")} per request; split the file.`);
  return { records, errors, symbols: [...symbols] };
}

function recordFromObject(o: Record<string, unknown>, tz: string, where: string, errors: string[], symbols: Set<string>) {
  const tKey = TIME_KEYS.find((k) => o[k] !== undefined && o[k] !== null && o[k] !== "");
  const t = tKey ? toUtcIso(o[tKey] as string, tz) : null;
  if (!t) {
    if (errors.length < 8) errors.push(`${where}: no readable time (use ts_event, timestamp or time) — skipped.`);
    return null;
  }
  const sKey = SEQ_KEYS.find((k) => o[k] !== undefined && o[k] !== null && o[k] !== "");
  const seq = sKey !== undefined && Number.isFinite(Number(o[sKey])) ? Number(o[sKey]) : null;
  const sym = o.symbol ?? o.ticker ?? o.instrument;
  if (typeof sym === "string" && sym) symbols.add(sym.toUpperCase());
  return { t, seq, data: o };
}

/** Event records as JSON objects. Each needs a time field (ts_event, timestamp, time…); every field is kept. */
export function recordsFromJson(input: unknown[], tz = "UTC"): RecordParse {
  const errors: string[] = [];
  const symbols = new Set<string>();
  const rows: { t: string; data: Record<string, unknown>; seq: number | null }[] = [];
  input.forEach((x, i) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) {
      if (errors.length < 8) errors.push(`records[${i}] must be an object — skipped.`);
      return;
    }
    const r = recordFromObject(x as Record<string, unknown>, tz, `records[${i}]`, errors, symbols);
    if (r) rows.push(r);
  });
  return finishRecords(rows, errors, symbols);
}

/** Event records as CSV with a header row (e.g. a Databento CSV export). Every column is kept. */
export function recordsFromCsv(text: string, tz = "UTC"): RecordParse {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (lines.length < 2) return { records: [], errors: ["Need a header row and at least one record."], symbols: [] };
  const delim = [",", "\t", ";", "|"].map((d) => ({ d, n: splitLine(lines[0], d).length })).sort((a, b) => b.n - a.n)[0].d;
  const header = splitLine(lines[0], delim).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const errors: string[] = [];
  const symbols = new Set<string>();
  const rows: { t: string; data: Record<string, unknown>; seq: number | null }[] = [];
  lines.slice(1).forEach((line, i) => {
    const c = splitLine(line, delim);
    const o: Record<string, unknown> = {};
    header.forEach((h, j) => {
      if (h) o[h] = cell(c[j] ?? "");
    });
    const r = recordFromObject(o, tz, `Row ${i + 2}`, errors, symbols);
    if (r) rows.push(r);
  });
  return finishRecords(rows, errors, symbols);
}

/** Front-month style contract code → root: ESZ5 → ES, NQH25 → NQ, CL → CL. */
export function symbolRoot(sym: string): string {
  const s = sym.toUpperCase().replace(/\..*$/, "");
  const m = /^([A-Z0-9]{1,4}?)[FGHJKMNQUVXZ]\d{1,2}$/.exec(s);
  return m ? m[1] : s;
}

/** The vault's dataset naming convention: "ES · ohlcv 1m · Databento". */
export function conventionalDatasetName(symbol: string, kind: string, resolution?: string, vendor?: string): string {
  const parts = [symbolRoot(symbol), [kind, kind === "ohlcv" ? resolution : ""].filter(Boolean).join(" ")];
  if (vendor) parts.push(vendor);
  return parts.join(" · ");
}
