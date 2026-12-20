// Pure helpers for the London Strategic Edge feed (no server imports, so tests can load them).
import type { Bar } from "./quant";

export const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const parseTime = (s: string) => Date.parse(s.trim().replace(" ", "T").replace(/(\.\d{3})\d+/, "$1") + (/[zZ]$/.test(s.trim()) ? "" : "Z"));

/** Parse the export CSV: "time","open","high","low","close","volume","trades"[,"date"]. */
export function parseLseCsv(text: string): Bar[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = lines[0].split(",").map((h) => h.replace(/"/g, "").trim().toLowerCase());
  const ix = (k: string) => head.indexOf(k);
  const [ti, oi, hi, li, ci, vi] = ["time", "open", "high", "low", "close", "volume"].map(ix);
  if (ti < 0 || ci < 0) throw new Error("LSE sent an unexpected file.");
  const out: Bar[] = [];
  for (const line of lines.slice(1)) {
    const f = line.split(",").map((x) => x.replace(/"/g, ""));
    const t = parseTime(f[ti]);
    const o = Number(f[oi]), h = Number(f[hi]), l = Number(f[li]), c = Number(f[ci]);
    if (!Number.isFinite(t) || ![o, h, l, c].every(Number.isFinite)) continue;
    out.push({ t, o, h, l, c, v: vi >= 0 ? Number(f[vi]) || 0 : 0 });
  }
  return out.sort((a, b) => a.t - b.t);
}

