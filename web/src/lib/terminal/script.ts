// Terminal Script: a small, safe indicator language for SCRP. It is parsed and
// interpreted here (never eval'd), works on whole series at once, and can only
// call the functions listed in FUNCS.
//
//   // a moving average with bands
//   len = 20
//   ma = sma(close, len)
//   plot(ma, "MA")
//   plot(ma + 2 * stdev(close, len), "Upper")
//   alert(crossover(close, ma), "Close crossed the MA")

import { type Bar, ema as emaS, rsi as rsiS, sma as smaS, trueRange, vwapSeries } from "./quant";

type V = number | (number | null)[] | string | boolean;
type Node =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "id"; v: string }
  | { k: "call"; f: string; args: Node[] }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "neg"; a: Node }
  | { k: "not"; a: Node };

export type Plot = { name: string; values: (number | null)[]; overlay: boolean };
export type ScriptResult = { plots: Plot[]; hlines: { price: number; name: string }[]; alerts: { name: string; at: number[] }[]; error?: string; ms: number };

const MAX_LINES = 200;

function tokenize(src: string) {
  const out: { t: string; v: string }[] = [];
  const re = /\s*(?:(\d+\.?\d*(?:e[+-]?\d+)?)|("[^"\n]*"|'[^'\n]*')|([A-Za-z_][A-Za-z0-9_]*)|(>=|<=|==|!=|&&|\|\||[-+*/(),<>=!]))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`Unexpected "${src.slice(i).trim()[0]}"`);
    if (m[1]) out.push({ t: "num", v: m[1] });
    else if (m[2]) out.push({ t: "str", v: m[2].slice(1, -1) });
    else if (m[3]) out.push({ t: "id", v: m[3] });
    else out.push({ t: "op", v: m[4] });
    i = re.lastIndex;
  }
  return out;
}

const PREC: Record<string, number> = { "||": 1, or: 1, "&&": 2, and: 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6 };

function parse(tokens: { t: string; v: string }[]) {
  let p = 0;
  const peek = () => tokens[p];
  const eat = (v?: string) => {
    const t = tokens[p++];
    if (!t || (v && t.v !== v)) throw new Error(v ? `Expected "${v}"` : "Unexpected end of line");
    return t;
  };
  const primary = (): Node => {
    const t = eat();
    if (t.t === "num") return { k: "num", v: Number(t.v) };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.v === "(") { const e = expr(0); eat(")"); return e; }
    if (t.v === "-") return { k: "neg", a: primary() };
    if (t.v === "!" || t.v === "not") return { k: "not", a: primary() };
    if (t.t === "id") {
      if (peek()?.v === "(") {
        eat("(");
        const args: Node[] = [];
        if (peek()?.v !== ")") { args.push(expr(0)); while (peek()?.v === ",") { eat(","); args.push(expr(0)); } }
        eat(")");
        return { k: "call", f: t.v, args };
      }
      return { k: "id", v: t.v };
    }
    throw new Error(`Unexpected "${t.v}"`);
  };
  const expr = (min: number): Node => {
    let a = primary();
    while (peek() && PREC[peek().v] !== undefined && PREC[peek().v] > min) {
      const op = eat().v;
      a = { k: "bin", op, a, b: expr(PREC[op]) };
    }
    return a;
  };
  const e = expr(0);
  if (p < tokens.length) throw new Error(`Unexpected "${tokens[p].v}"`);
  return e;
}

type S = (number | null)[];
const isS = (v: V): v is S => Array.isArray(v);
function lift(v: V, n: number): S {
  if (isS(v)) return v;
  if (typeof v === "number") return new Array(n).fill(v);
  if (typeof v === "boolean") return new Array(n).fill(v ? 1 : 0);
  throw new Error("Expected a number or series");
}
const num = (v: V, what: string) => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${what} must be a number`);
  return v;
};
function zip(a: V, b: V, n: number, f: (x: number, y: number) => number): V {
  if (typeof a === "number" && typeof b === "number") return f(a, b);
  const A = lift(a, n), B = lift(b, n);
  return A.map((x, i) => (x === null || B[i] === null ? null : f(x, B[i] as number)));
}
const fill = (s: S) => s.map((v) => (v === null ? NaN : v));
const back = (s: number[]): S => s.map((v) => (Number.isFinite(v) ? v : null));
function rolling(s: S, n: number, f: (w: number[]) => number): S {
  return s.map((_, i) => {
    if (i < n - 1) return null;
    const w = s.slice(i - n + 1, i + 1);
    if (w.some((x) => x === null)) return null;
    return f(w as number[]);
  });
}

export const FUNCS: Record<string, string> = {
  sma: "sma(series, length): simple moving average",
  ema: "ema(series, length): exponential moving average",
  rsi: "rsi(series, length): relative strength index, 0–100",
  stdev: "stdev(series, length): rolling standard deviation",
  highest: "highest(series, length): rolling maximum",
  lowest: "lowest(series, length): rolling minimum",
  change: "change(series, length=1): difference from n bars ago",
  atr: "atr(length): average true range",
  vwap: "vwap(): volume-weighted average price, anchored at the first bar",
  crossover: "crossover(a, b): 1 on the bar a crosses above b",
  crossunder: "crossunder(a, b): 1 on the bar a crosses below b",
  abs: "abs(x)", max: "max(a, b)", min: "min(a, b)",
  iff: "iff(condition, a, b): a where the condition holds, else b",
  plot: "plot(series, \"name\", overlay=1): draw a line (overlay 0 puts it in its own pane)",
  hline: "hline(price, \"name\"): a horizontal line",
  alert: "alert(condition, \"name\"): mark the bars where the condition is true",
};

export function runScript(src: string, bars: Bar[]): ScriptResult {
  const t0 = Date.now();
  const n = bars.length;
  const env: Record<string, V> = {
    open: bars.map((b) => b.o), high: bars.map((b) => b.h), low: bars.map((b) => b.l), close: bars.map((b) => b.c),
    volume: bars.map((b) => b.v), hl2: bars.map((b) => (b.h + b.l) / 2), hlc3: bars.map((b) => (b.h + b.l + b.c) / 3),
  };
  const res: ScriptResult = { plots: [], hlines: [], alerts: [], ms: 0 };
  const ev = (e: Node): V => {
    switch (e.k) {
      case "num": return e.v;
      case "str": return e.v;
      case "id": {
        if (e.v === "true") return 1;
        if (e.v === "false") return 0;
        if (!Object.hasOwn(env, e.v)) throw new Error(`Unknown name "${e.v}"`);
        return env[e.v];
      }
      case "neg": { const a = ev(e.a); return typeof a === "number" ? -a : lift(a, n).map((x) => (x === null ? null : -x)); }
      case "not": { const a = ev(e.a); return typeof a === "number" ? (a ? 0 : 1) : lift(a, n).map((x) => (x === null ? null : x ? 0 : 1)); }
      case "bin": {
        const a = ev(e.a), b = ev(e.b);
        const ops: Record<string, (x: number, y: number) => number> = {
          "+": (x, y) => x + y, "-": (x, y) => x - y, "*": (x, y) => x * y, "/": (x, y) => (y === 0 ? NaN : x / y),
          ">": (x, y) => +(x > y), "<": (x, y) => +(x < y), ">=": (x, y) => +(x >= y), "<=": (x, y) => +(x <= y),
          "==": (x, y) => +(x === y), "!=": (x, y) => +(x !== y), "&&": (x, y) => +(!!x && !!y), and: (x, y) => +(!!x && !!y),
          "||": (x, y) => +(!!x || !!y), or: (x, y) => +(!!x || !!y),
        };
        return zip(a, b, n, ops[e.op]);
      }
      case "call": {
        const a = e.args.map(ev);
        const len = (i: number) => { const v = num(a[i], `${e.f}'s length`); if (v < 1 || v > 2000) throw new Error(`${e.f}'s length must be 1–2000`); return Math.round(v); };
        switch (e.f) {
          case "sma": return back(fill(smaS(fill(lift(a[0], n)), len(1)) as S));
          case "ema": return back(fill(emaS(fill(lift(a[0], n)), len(1)) as S));
          case "rsi": return back(fill(rsiS(fill(lift(a[0], n)), len(1)) as S));
          case "stdev": return rolling(lift(a[0], n), len(1), (w) => { const m = w.reduce((s, x) => s + x, 0) / w.length; return Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, w.length - 1)); });
          case "highest": return rolling(lift(a[0], n), len(1), (w) => Math.max(...w));
          case "lowest": return rolling(lift(a[0], n), len(1), (w) => Math.min(...w));
          case "change": { const s = lift(a[0], n), k = a.length > 1 ? len(1) : 1; return s.map((v, i) => (i < k || v === null || s[i - k] === null ? null : v - (s[i - k] as number))); }
          case "atr": { const tr = trueRange(bars); return rolling(tr, len(0), (w) => w.reduce((s, x) => s + x, 0) / w.length); }
          case "vwap": return vwapSeries(bars).map((x) => x.vwap);
          case "crossover": case "crossunder": {
            const A = lift(a[0], n), B = lift(a[1], n), up = e.f === "crossover";
            return A.map((x, i) => {
              if (!i || x === null || B[i] === null || A[i - 1] === null || B[i - 1] === null) return null;
              return up ? +(x > (B[i] as number) && (A[i - 1] as number) <= (B[i - 1] as number)) : +(x < (B[i] as number) && (A[i - 1] as number) >= (B[i - 1] as number));
            });
          }
          case "abs": return typeof a[0] === "number" ? Math.abs(a[0]) : lift(a[0], n).map((x) => (x === null ? null : Math.abs(x)));
          case "max": return zip(a[0], a[1], n, Math.max);
          case "min": return zip(a[0], a[1], n, Math.min);
          case "iff": { const c = lift(a[0], n), x = lift(a[1], n), y = lift(a[2], n); return c.map((v, i) => (v === null ? null : v ? x[i] : y[i])); }
          case "plot": {
            if (res.plots.length >= 12) throw new Error("At most 12 plots");
            res.plots.push({ values: lift(a[0], n), name: typeof a[1] === "string" ? a[1] : `Plot ${res.plots.length + 1}`, overlay: a.length > 2 ? !!a[2] : true });
            return 0;
          }
          case "hline": res.hlines.push({ price: num(a[0], "hline's price"), name: typeof a[1] === "string" ? a[1] : "" }); return 0;
          case "alert": {
            const c = lift(a[0], n);
            res.alerts.push({ name: typeof a[1] === "string" ? a[1] : "Alert", at: c.flatMap((v, i) => (v ? [i] : [])) });
            return 0;
          }
          default: throw new Error(`Unknown function "${e.f}"`);
        }
      }
    }
  };
  const lines = src.split("\n");
  if (lines.length > MAX_LINES) return { ...res, error: `Scripts are limited to ${MAX_LINES} lines.`, ms: 0 };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\/\/.*$/, "").trim();
    if (!line) continue;
    try {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*(.+)$/.exec(line);
      if (m) {
        if (["open", "high", "low", "close", "volume", "hl2", "hlc3"].includes(m[1])) throw new Error(`"${m[1]}" is built in and can't be reassigned`);
        env[m[1]] = ev(parse(tokenize(m[2])));
      } else ev(parse(tokenize(line)));
    } catch (err) {
      return { ...res, error: `Line ${i + 1}: ${(err as Error).message}`, ms: Date.now() - t0 };
    }
  }
  res.ms = Date.now() - t0;
  return res;
}

export const EXAMPLES: { name: string; code: string }[] = [
  { name: "Moving average", code: "// A simple moving average\nlen = 20\nma = sma(close, len)\nplot(ma, \"MA 20\")" },
  { name: "Bollinger bands", code: "len = 20\nmid = sma(close, len)\ndev = 2 * stdev(close, len)\nplot(mid, \"Mid\")\nplot(mid + dev, \"Upper\")\nplot(mid - dev, \"Lower\")" },
  { name: "VWAP cross alert", code: "v = vwap()\nplot(v, \"VWAP\")\nalert(crossover(close, v), \"Back above VWAP\")\nalert(crossunder(close, v), \"Lost VWAP\")" },
  { name: "RSI pane", code: "r = rsi(close, 14)\nplot(r, \"RSI 14\", 0)\nalert(r < 30, \"Oversold\")" },
  { name: "EMA ribbon", code: "plot(ema(close, 9), \"EMA 9\")\nplot(ema(close, 21), \"EMA 21\")\nplot(ema(close, 55), \"EMA 55\")" },
  { name: "ATR stop", code: "stop = highest(high, 10) - 2 * atr(14)\nplot(stop, \"Long stop\")" },
];
