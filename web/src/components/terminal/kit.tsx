"use client";

// Shared building blocks for the Terminal's functions: data hooks, charts and
// small display atoms. Charts draw in real pixels from a ResizeObserver, so
// they stay sharp and readable at any panel size, on a phone or a wide screen.

import { Component, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { byDay, isRth, type Bar } from "@/lib/terminal/quant";

/* ---------------- tones ---------------- */
export const C = { bull: "#4fe3f0", bear: "#ff5fa8", amber: "#f4b740", blue: "#7aa2ff", green: "#41d17d", tx: "#f2f2f4", tx2: "#a3a3ab", tx3: "#6c6c75", line: "#27272c", card2: "#1a1a1e", violet: "#b18cff" };
export const SERIES = [C.blue, C.amber, C.bull, C.bear, C.green, C.violet, "#ffffff", "#ff9f5a"];

/* ---------------- desk context ---------------- */
export type Sym = "NQ" | "ES";
export type Desk = { src: string; setSrc: (s: string) => void; canEdit: boolean; user: string; open: (code: string) => void };
export const DeskCtx = createContext<Desk>({ src: "yahoo", setSrc: () => {}, canEdit: false, user: "", open: () => {} });
export const useDesk = () => useContext(DeskCtx);

/* ---------------- fetching ---------------- */
export async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j as T;
}

// One in-flight request per URL, shared by every panel that asks within the TTL.
const SHARED = new Map<string, { at: number; p: Promise<unknown> }>();
function shared<T>(url: string, ttl: number): Promise<T> {
  const hit = SHARED.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.p as Promise<T>;
  const p = jfetch<T>(url);
  SHARED.set(url, { at: Date.now(), p });
  p.catch(() => SHARED.delete(url));
  return p;
}

export function useJson<T>(url: string | null, everyMs = 0, ttl = 15_000) {
  // Kept with the URL it came from, so another instrument's data is never shown as this one's.
  const [res, setRes] = useState<{ url: string | null; data: T | null; err: string | null }>({ url: null, data: null, err: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    const load = () =>
      shared<T>(url, ttl)
        .then((j) => { if (alive) setRes({ url, data: j, err: null }); })
        .catch((e) => { if (alive) setRes((r) => ({ url, data: r.url === url ? r.data : null, err: e.message })); });
    load();
    const t = everyMs ? setInterval(load, everyMs) : undefined;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [url, everyMs, ttl, tick]);
  const current = url === null || res.url === url;
  return { data: current ? res.data : null, err: current ? res.err : null, loading: !current, reload: () => { if (url) SHARED.delete(url); setTick((x) => x + 1); } };
}

export type Pt = [string, number];
type LiveRes = { ok: true; data: unknown; at: string } | { ok: false; error: string };
export function useLive(slugs: string[], everyMs = 120_000) {
  const key = slugs.join(",");
  const q = useJson<{ results: Record<string, LiveRes> }>(key ? `/api/vault/terminal/live?slugs=${key}` : null, everyMs, 30_000);
  const res = q.data?.results ?? {};
  const data = <T,>(slug: string): T | null => { const r = res[slug]; return r && r.ok ? (r.data as T) : null; };
  const err = (slug: string) => { const r = res[slug]; return r && !r.ok ? r.error : q.err; };
  return { data, err, loading: q.loading };
}

export type BarsRes = { symbol: string; source: string; interval: string; bars: Bar[]; meta: { last: number; prev: number; name: string; at: number } };
/** Bars for the panel's instrument from the desk's bars source (Yahoo, or one of your vault datasets). */
export function useBars(sym: string, interval: string, range?: string) {
  const { src } = useDesk();
  const url = useMemo(() => {
    if (src.startsWith("ds:") && interval !== "1d") {
      const [, id, dsym] = src.split(":");
      return `/api/vault/terminal/market?kind=dataset&id=${id}${dsym ? `&sym=${encodeURIComponent(sym === "NQ" || sym === "ES" ? dsym.replace(/^(NQ|ES)/, sym) : dsym)}` : ""}`;
    }
    return `/api/vault/terminal/market?kind=bars&sym=${encodeURIComponent(sym)}&i=${interval}${range ? `&r=${range}` : ""}`;
  }, [src, sym, interval, range]);
  return useJson<BarsRes>(url, interval === "1d" ? 0 : 60_000, 20_000);
}

export function useNow(ms = 1000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock starts after mount to avoid SSR hydration mismatch
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Measures an element. The element is state, not a ref, so a chart that first
 * shows "no data" and mounts its box later is still measured and drawn. */
export function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number, T | null] {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w, el];
}

/* ---------------- formatting ---------------- */
export const fmtN = (n: number | null | undefined, d = 2) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const fmtS = (n: number | null | undefined, d = 2) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${n > 0 ? "+" : ""}${fmtN(n, d)}`);
export const fmtPct = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : `${(n * 100).toFixed(d)}%`);
const TF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const DF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
export const fmtT = (t: number) => TF.format(new Date(t));
export const fmtD = (t: number) => DF.format(new Date(t));
export const tone = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) || x === 0 ? "" : x > 0 ? "text-[#4fe3f0]" : "text-[#ff5fa8]");
function ticks(lo: number, hi: number, n = 5) {
  const span = hi - lo || 1;
  const raw = span / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Number(v.toFixed(8)));
  return out;
}
const fmtAxis = (v: number) => (Math.abs(v) >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 0 }) : Math.abs(v) >= 10 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(2));

/* ---------------- atoms ---------------- */
export function Loading({ text = "Loading…" }: { text?: string }) {
  return <p className="py-6 text-center text-[13px] text-slate-500">{text}</p>;
}
export function Missing({ text, data = true }: { text: string; data?: boolean }) {
  const { open } = useDesk();
  return (
    <div className="t-card flex flex-col items-start gap-2">
      <span className="text-[13px] text-slate-400">{text}</span>
      {data && <button className="t-btn" onClick={() => open("DATA")}>Data connections</button>}
    </div>
  );
}
export function Err({ e }: { e: string | null }) {
  if (!e) return null;
  return <Missing text={e} />;
}
export function Stat({ label, value, sub, tn }: { label: string; value: ReactNode; sub?: ReactNode; tn?: number | null }) {
  return (
    <div className="t-stat">
      <span className="t-kick">{label}</span>
      <span className={clsx("t-val", tn !== undefined && tone(tn))}>{value}</span>
      {sub !== undefined && <span className="t-sub">{sub}</span>}
    </div>
  );
}
export function Stats({ children }: { children: ReactNode }) {
  return <div className="t-stats">{children}</div>;
}
export function Card({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("t-card", className)}>
      {(title || right) && (
        <header className="mb-2 flex items-center justify-between gap-2">
          {title && <h3 className="t-h">{title}</h3>}
          {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
export function Seg<T extends string | number>({ value, options, onChange, small }: { value: T; options: (T | [T, string])[]; onChange: (v: T) => void; small?: boolean }) {
  return (
    <div className={clsx("t-seg", small && "sm")}>
      {options.map((o) => {
        const [v, l] = (Array.isArray(o) ? o : [o, String(o)]) as [T, string];
        return <button key={String(v)} className={clsx(value === v && "on")} onClick={() => onChange(v)}>{l}</button>;
      })}
    </div>
  );
}
/** A number box you can type freely in ("0.", "-", an empty box); only complete, in-range numbers are passed on. */
export function NumInput({ value, onChange, min = -Infinity, max = Infinity, int, signed, className }: { value: number; onChange: (v: number) => void; min?: number; max?: number; int?: boolean; signed?: boolean; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      className={clsx("t-input", className)}
      // the iPhone number pads have no minus key
      inputMode={signed ? "text" : int ? "numeric" : "decimal"}
      value={text ?? String(value)}
      onChange={(e) => {
        setText(e.target.value);
        const s = e.target.value.trim().replace(",", ".");
        const n = Number(s);
        if (s && Number.isFinite(n) && n >= min && n <= max) onChange(int ? Math.round(n) : n);
      }}
      onBlur={() => setText(null)}
    />
  );
}
/** Keeps a function that fails to draw from taking the other panels down with it. */
export class PanelBoundary extends Component<{ resetKey: string; children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.err !== null) this.setState({ err: null });
  }
  static getDerivedStateFromError(e: unknown) {
    return { err: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.err === null) return this.props.children;
    return (
      <div className="t-card flex flex-col items-start gap-2">
        <span className="text-[13px] text-slate-400">This function could not be drawn: {this.state.err}</span>
        <button className="t-btn" onClick={() => this.setState({ err: null })}>Try again</button>
      </div>
    );
  }
}
export function Note({ children }: { children: ReactNode }) {
  return <p className="t-note">{children}</p>;
}
export function Table({ head, rows, align }: { head: ReactNode[]; rows: ReactNode[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="t-tablewrap">
      <table className="t-table">
        <thead><tr>{head.map((h, i) => <th key={i} className={align?.[i] === "l" ? "text-left" : ""}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={align?.[j] === "l" ? "text-left" : ""}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export function Meter({ value, min = -1, max = 1, labels }: { value: number; min?: number; max?: number; labels?: [string, string] }) {
  const pct = Number.isFinite(value) ? ((Math.min(max, Math.max(min, value)) - min) / (max - min)) * 100 : 50;
  return (
    <div>
      <div className="gauge"><i style={{ left: `${pct}%` }} /></div>
      {labels && <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  );
}
export function Source({ children }: { children: ReactNode }) {
  return <div className="t-source">{children}</div>;
}

/* ---------------- charts ---------------- */
type HL = { price: number; label?: string; color?: string; dash?: boolean };
type Line = { values: (number | null)[]; color?: string; name?: string; width?: number };
type Band = { lo: number; hi: number; color?: string; label?: string };
type Mark = { i: number; price: number; color?: string; up?: boolean };

/** Candles with overlays, an optional lower pane and a profile on the right. Wheel or pinch zooms, drag pans, a tap reads one bar. */
export function Candles({
  bars, height = 320, lines = [], hlines = [], bands = [], marks = [], pane, profile, initial = 160, shade,
}: {
  bars: Bar[]; height?: number; lines?: Line[]; hlines?: HL[]; bands?: Band[]; marks?: Mark[];
  pane?: { values: (number | null)[]; kind?: "bars" | "line"; name?: string; color?: string; zero?: boolean };
  profile?: { prices: number[]; vols: number[]; step: number; poc?: number; vah?: number; val?: number };
  initial?: number; shade?: (t: number) => string | null;
}) {
  const [ref, w, el] = useWidth<HTMLDivElement>();
  const [count, setCount] = useState(initial);
  const [off, setOff] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; off: number; moved: boolean } | null>(null);
  const touches = useRef(new Map<number, number>());
  const pinch = useRef<{ gap: number; count: number } | null>(null);
  const n = bars.length;
  const cnt = Math.max(20, Math.min(count, n));
  // A native listener: React's wheel handler is passive and would scroll the panel as well.
  useEffect(() => {
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const next = Math.max(20, Math.min(n, Math.round(cnt * (e.deltaY > 0 ? 1.15 : 0.87))));
      if (next === cnt) return; // fully zoomed: let the panel scroll
      e.preventDefault();
      setCount(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [el, cnt, n]);
  const end = Math.max(cnt, n - off), start = Math.max(0, end - cnt);
  const vis = bars.slice(start, end);
  const axisW = w < 420 ? 52 : 64, profW = profile ? Math.min(90, w * 0.16) : 0;
  const plotW = Math.max(10, w - axisW - profW);
  const paneH = pane ? Math.round(height * 0.22) : 0;
  const mainH = height - paneH - 18;
  const lows = vis.map((b) => b.l), highs = vis.map((b) => b.h);
  for (const l of lines) for (let i = start; i < end; i++) { const v = l.values[i]; if (v !== null && v !== undefined && Number.isFinite(v)) { lows.push(v); highs.push(v); } }
  let lo = Math.min(...lows), hi = Math.max(...highs);
  const pad = (hi - lo) * 0.06 || 1;
  lo -= pad; hi += pad;
  const y = (p: number) => ((hi - p) / (hi - lo)) * mainH;
  const bw = plotW / Math.max(1, vis.length);
  const x = (i: number) => (i - start + 0.5) * bw;
  const barAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const i = start + Math.floor(px / bw);
    return px < plotW && i >= start && i < end ? i : null;
  };
  const gap = () => { const [a, b] = [...touches.current.values()]; return Math.max(10, Math.abs(a - b)); };
  const release = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.type === "pointerup" && e.pointerType !== "mouse" && drag.current && !drag.current.moved) setHover(barAt(e));
    touches.current.delete(e.pointerId);
    pinch.current = null;
    drag.current = null;
  };
  const hb = hover !== null ? bars[hover] : bars[n - 1];
  const paneVals = pane ? pane.values.slice(start, end).map((v) => (v === null || !Number.isFinite(v) ? null : v)) : [];
  const pv = paneVals.filter((v): v is number => v !== null);
  const pLo = pane ? Math.min(0, ...pv) : 0, pHi = pane ? Math.max(0, ...pv) : 1;
  const py = (v: number) => mainH + 18 + ((pHi - v) / (pHi - pLo || 1)) * (paneH - 4);
  const pmax = profile ? Math.max(...profile.vols) : 1;
  if (!n) return <Loading text="No bars yet." />;
  return (
    <div ref={ref} className="t-chart select-none" style={{ minHeight: height + 22 }}>
      {w > 0 && (
        <svg width={w} height={height}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType !== "mouse") touches.current.set(e.pointerId, e.clientX);
            if (touches.current.size === 2) { pinch.current = { gap: gap(), count: cnt }; drag.current = null; setHover(null); return; }
            drag.current = { x: e.clientX, off, moved: false };
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") { drag.current = null; setHover(null); } }}
          onPointerMove={(e) => {
            if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, e.clientX);
            if (pinch.current && touches.current.size === 2) { setCount(Math.max(20, Math.min(n, Math.round((pinch.current.count * pinch.current.gap) / gap())))); return; }
            if (drag.current) {
              const dx = e.clientX - drag.current.x;
              if (!drag.current.moved && Math.abs(dx) < 5) return;
              drag.current.moved = true;
              setHover(null);
              setOff(Math.max(0, Math.min(n - cnt, drag.current.off + Math.round(dx / bw))));
              return;
            }
            if (e.pointerType === "mouse") setHover(barAt(e));
          }}
        >
          {shade && vis.map((b, k) => { const s = shade(b.t); return s ? <rect key={`s${k}`} x={k * bw} y={0} width={bw + 0.5} height={mainH} fill={s} /> : null; })}
          {ticks(lo, hi, Math.max(3, Math.floor(mainH / 60))).map((v) => (
            <g key={v}>
              <line x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={1} />
              <text x={plotW + profW + 4} y={y(v) + 4} className="t-ax">{fmtAxis(v)}</text>
            </g>
          ))}
          {bands.map((b, i) => <g key={`b${i}`}><rect x={0} width={plotW} y={y(Math.max(b.lo, b.hi))} height={Math.max(2, Math.abs(y(b.lo) - y(b.hi)))} fill={b.color ?? "rgba(122,162,255,.14)"} />{b.label && <text x={4} y={y(Math.max(b.lo, b.hi)) + 11} className="t-ax" fill={C.tx2}>{b.label}</text>}</g>)}
          {profile && profile.prices.map((p, i) => {
            const yy = y(p + profile.step), hh = Math.max(1, y(p) - y(p + profile.step) - 0.5);
            if (yy > mainH || yy + hh < 0) return null;
            const inVa = profile.val !== undefined && profile.vah !== undefined && p >= profile.val && p <= profile.vah;
            return <rect key={`p${i}`} x={plotW + profW - (profile.vols[i] / pmax) * (profW - 4)} y={yy} width={(profile.vols[i] / pmax) * (profW - 4)} height={hh} fill={p === profile.poc ? C.amber : inVa ? "rgba(122,162,255,.55)" : "rgba(163,163,171,.28)"} />;
          })}
          {vis.map((b, k) => {
            const up = b.c >= b.o, col = up ? C.bull : C.bear, cx = k * bw + bw / 2;
            return (
              <g key={b.t}>
                <line x1={cx} x2={cx} y1={y(b.h)} y2={y(b.l)} stroke={col} strokeWidth={1} />
                <rect x={k * bw + Math.max(0.5, bw * 0.15)} width={Math.max(1, bw * 0.7)} y={y(Math.max(b.o, b.c))} height={Math.max(1, Math.abs(y(b.o) - y(b.c)))} fill={up ? col : col} opacity={up ? 0.9 : 0.85} />
              </g>
            );
          })}
          {lines.map((l, li) => {
            let d = "";
            for (let i = start; i < end; i++) { const v = l.values[i]; if (v === null || v === undefined || !Number.isFinite(v)) { d += " "; continue; } d += `${d.endsWith(" ") || !d ? "M" : "L"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; }
            return <path key={`l${li}`} d={d.replace(/ +/g, " ")} fill="none" stroke={l.color ?? SERIES[li % SERIES.length]} strokeWidth={l.width ?? 1.5} />;
          })}
          {hlines.filter((h) => h.price > lo && h.price < hi).map((h, i) => (
            <g key={`h${i}`}>
              <line x1={0} x2={plotW} y1={y(h.price)} y2={y(h.price)} stroke={h.color ?? C.amber} strokeDasharray={h.dash ? "4 4" : undefined} strokeWidth={1} opacity={0.9} />
              {h.label && w > 360 && <text x={4} y={y(h.price) - 3} className="t-ax" fill={h.color ?? C.amber}>{h.label}</text>}
              <rect x={plotW + profW} y={y(h.price) - 8} width={axisW} height={16} rx={4} fill={h.color ?? C.amber} />
              <text x={plotW + profW + 4} y={y(h.price) + 4} className="t-ax" fill="#0b0b0d">{fmtAxis(h.price)}</text>
            </g>
          ))}
          {marks.filter((m) => m.i >= start && m.i < end).map((m, i) => <path key={`m${i}`} d={m.up ? `M${x(m.i)},${y(m.price) + 4}l-4,7h8z` : `M${x(m.i)},${y(m.price) - 4}l-4,-7h8z`} fill={m.color ?? (m.up ? C.bull : C.bear)} />)}
          {(() => { const last = bars[n - 1]; const yy = y(last.c); return yy > 0 && yy < mainH ? <g><line x1={0} x2={plotW} y1={yy} y2={yy} stroke={C.tx2} strokeDasharray="2 3" /><rect x={plotW + profW} y={yy - 8} width={axisW} height={16} rx={4} fill={C.tx} /><text x={plotW + profW + 4} y={yy + 4} className="t-ax" fill="#0b0b0d">{fmtAxis(last.c)}</text></g> : null; })()}
          {pane && (
            <g>
              <line x1={0} x2={plotW} y1={py(0)} y2={py(0)} stroke={C.line} />
              {pane.kind === "line"
                ? <path d={paneVals.map((v, k) => (v === null ? "" : `${k && paneVals[k - 1] !== null ? "L" : "M"}${(k * bw + bw / 2).toFixed(1)},${py(v).toFixed(1)}`)).join("")} fill="none" stroke={pane.color ?? C.blue} strokeWidth={1.4} />
                : paneVals.map((v, k) => (v === null ? null : <rect key={k} x={k * bw + bw * 0.15} width={Math.max(1, bw * 0.7)} y={Math.min(py(v), py(0))} height={Math.max(1, Math.abs(py(v) - py(0)))} fill={v >= 0 ? C.bull : C.bear} opacity={0.7} />))}
              {pane.name && <text x={4} y={mainH + 30} className="t-ax">{pane.name}</text>}
            </g>
          )}
          {vis.filter((_, k) => k % Math.max(1, Math.ceil(vis.length / Math.max(2, Math.floor(plotW / 90)))) === 0).map((b) => (
            <text key={`t${b.t}`} x={x(bars.indexOf(b))} y={mainH + 13} textAnchor="middle" className="t-ax">{(bars[n - 1].t - bars[0].t) / Math.max(1, n) > 20 * 3600_000 ? fmtD(b.t) : fmtT(b.t)}</text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={height - 2} stroke={C.tx3} strokeDasharray="3 3" />}
        </svg>
      )}
      {hb && (
        <div className="t-readout">
          {fmtD(hb.t)} {fmtT(hb.t)} · O {fmtN(hb.o)} H {fmtN(hb.h)} L {fmtN(hb.l)} C <b className={tone(hb.c - hb.o)}>{fmtN(hb.c)}</b> · V {hb.v.toLocaleString()}
          {hover !== null && lines.filter((l) => l.name).map((l, i) => <span key={i} style={{ color: l.color ?? SERIES[i % SERIES.length] }}> · {l.name} {fmtN(l.values[hover] ?? null)}</span>)}
          {hover !== null && pane?.name && <span> · {pane.name} {fmtN(pane.values[hover] ?? null)}</span>}
        </div>
      )}
    </div>
  );
}

/** Lines over an index or a set of labels, with optional shaded bands (a cone). */
export function Lines({
  series, height = 200, labels, bands = [], zero, hlines = [], yFmt = fmtAxis, legend = true,
}: {
  series: { values: (number | null)[]; color?: string; name?: string; width?: number; dash?: boolean }[];
  height?: number; labels?: string[]; bands?: { lo: (number | null)[]; hi: (number | null)[]; color?: string }[];
  zero?: boolean; hlines?: { v: number; label?: string; color?: string }[]; yFmt?: (v: number) => string; legend?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = Math.max(0, ...series.map((s) => s.values.length), ...bands.map((b) => b.lo.length));
  const all = [...series.flatMap((s) => s.values), ...bands.flatMap((b) => [...b.lo, ...b.hi]), ...hlines.map((h) => h.v), ...(zero ? [0] : [])].filter((v): v is number => v !== null && Number.isFinite(v));
  if (!n || !all.length) return <Loading text="Nothing to draw yet." />;
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad; hi += pad;
  const axisW = 54, H = height - 18, pw = Math.max(10, w - axisW);
  const x = (i: number) => (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
  const y = (v: number) => ((hi - v) / (hi - lo)) * H;
  const read = (e: React.PointerEvent<SVGSVGElement>) => { const i = Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left) / pw) * (n - 1)); setHover(i >= 0 && i < n ? i : null); };
  const path = (vals: (number | null)[]) => vals.map((v, i) => (v === null || !Number.isFinite(v) ? "" : `${i && vals[i - 1] !== null && Number.isFinite(vals[i - 1] as number) ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join("");
  return (
    <div ref={ref} className="t-chart" style={{ height: height + (legend && series.some((s) => s.name) ? 18 : 0) }}>
      {w > 0 && (
        <svg width={w} height={height}
          onPointerDown={read} onPointerMove={read}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
          {ticks(lo, hi, Math.max(3, Math.floor(H / 45))).map((v) => <g key={v}><line x1={0} x2={pw} y1={y(v)} y2={y(v)} stroke={C.line} /><text x={pw + 4} y={y(v) + 4} className="t-ax">{yFmt(v)}</text></g>)}
          {zero && <line x1={0} x2={pw} y1={y(0)} y2={y(0)} stroke={C.tx3} />}
          {bands.map((b, i) => {
            const top = b.hi.map((v, k) => (v === null ? null : `${x(k).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
            const bot = b.lo.map((v, k) => (v === null ? null : `${x(k).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).reverse();
            return <polygon key={i} points={[...top, ...bot].join(" ")} fill={b.color ?? "rgba(122,162,255,.16)"} />;
          })}
          {hlines.map((h, i) => <g key={`h${i}`}><line x1={0} x2={pw} y1={y(h.v)} y2={y(h.v)} stroke={h.color ?? C.amber} strokeDasharray="4 4" />{h.label && <text x={4} y={y(h.v) - 3} className="t-ax" fill={h.color ?? C.amber}>{h.label}</text>}</g>)}
          {series.map((s, i) => <path key={i} d={path(s.values)} fill="none" stroke={s.color ?? SERIES[i % SERIES.length]} strokeWidth={s.width ?? 1.6} strokeDasharray={s.dash ? "4 3" : undefined} />)}
          {labels && labels.filter((_, k) => k % Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 80)))) === 0).map((l) => { const k = labels.indexOf(l); return <text key={`${l}${k}`} x={x(k)} y={H + 13} textAnchor="middle" className="t-ax">{l}</text>; })}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke={C.tx3} strokeDasharray="3 3" />}
        </svg>
      )}
      {legend && series.some((s) => s.name) && (
        <div className="t-readout">
          {hover !== null && labels ? `${labels[hover]} · ` : ""}
          {series.filter((s) => s.name).map((s, i) => <span key={i} style={{ color: s.color ?? SERIES[i % SERIES.length] }}>{i ? " · " : ""}{s.name}{hover !== null ? ` ${yFmt((s.values[hover] ?? NaN) as number)}` : ""}</span>)}
        </div>
      )}
    </div>
  );
}

/** Vertical bars (a histogram or a signed series). */
export function Columns({ values, labels, height = 160, color, signed, hl }: { values: number[]; labels?: string[]; height?: number; color?: string; signed?: boolean; hl?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const n = values.length;
  if (!n) return <Loading text="Nothing to draw yet." />;
  const lo = Math.min(0, ...values), hi = Math.max(0, ...values);
  const H = height - (labels ? 16 : 2);
  const y = (v: number) => ((hi - v) / (hi - lo || 1)) * H;
  const bw = w / n;
  return (
    <div ref={ref} className="t-chart" style={{ minHeight: height + 22 }}>
      {w > 0 && (
        <svg width={w} height={height}>
          {values.map((v, i) => <rect key={i} x={i * bw + bw * 0.12} width={Math.max(1, bw * 0.76)} y={Math.min(y(v), y(0))} height={Math.max(1, Math.abs(y(v) - y(0)))} fill={i === hl ? C.amber : signed ? (v >= 0 ? C.bull : C.bear) : color ?? C.blue} opacity={0.85} />)}
          <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke={C.line} />
          {labels && labels.map((l, i) => (i % Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 46)))) === 0 ? <text key={i} x={i * bw + bw / 2} y={height - 3} textAnchor="middle" className="t-ax">{l}</text> : null))}
        </svg>
      )}
    </div>
  );
}

/** Horizontal bars by label (a profile, a ladder, a ranking). */
export function HBars({ rows, signed, fmt = (v: number) => fmtN(v, 0), max: maxIn, mark }: { rows: { label: string; value: number; color?: string; sub?: string }[]; signed?: boolean; fmt?: (v: number) => string; max?: number; mark?: string }) {
  const max = maxIn ?? Math.max(1e-12, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="grid gap-[3px]">
      {rows.map((r, i) => (
        <div key={i} className={clsx("t-hbar", mark === r.label && "mark")}>
          <span className="lab">{r.label}</span>
          <span className={clsx("track", signed && "signed")}>
            <i style={signed ? { width: `${(Math.abs(r.value) / max) * 50}%`, [r.value >= 0 ? "left" : "right"]: "50%", background: r.color ?? (r.value >= 0 ? C.bull : C.bear) } : { width: `${(Math.abs(r.value) / max) * 100}%`, background: r.color ?? C.blue }} />
          </span>
          <span className="num">{fmt(r.value)}{r.sub ? <em> {r.sub}</em> : null}</span>
        </div>
      ))}
    </div>
  );
}

/** A heatmap grid with row and column labels. */
export function Heat({ rows, cols, values, fmt = (v: number) => fmtN(v, 2), diverging }: { rows: string[]; cols: string[]; values: (number | null)[][]; fmt?: (v: number) => string; diverging?: boolean }) {
  const flat = values.flat().filter((v): v is number => v !== null && Number.isFinite(v));
  const mx = Math.max(1e-12, ...flat.map(Math.abs)), mn = Math.min(...flat), mxx = Math.max(...flat);
  const col = (v: number | null) => {
    if (v === null || !Number.isFinite(v)) return "transparent";
    if (diverging) return v >= 0 ? `rgba(79,227,240,${0.12 + 0.75 * (v / mx)})` : `rgba(255,95,168,${0.12 + 0.75 * (-v / mx)})`;
    return `rgba(122,162,255,${0.08 + 0.8 * ((v - mn) / (mxx - mn || 1))})`;
  };
  return (
    <div className="t-tablewrap">
      <table className="t-heat">
        <thead><tr><th />{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r}><th>{r}</th>{values[i].map((v, j) => <td key={j} style={{ background: col(v) }}>{v === null || !Number.isFinite(v) ? "" : fmt(v)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Spark({ values, w = 90, h = 26, color }: { values: number[]; w?: number; h?: number; color?: string }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * w).toFixed(1)},${(h - ((v - lo) / (hi - lo || 1)) * h).toFixed(1)}`).join("");
  return <svg width={w} height={h} className="shrink-0"><path d={d} fill="none" stroke={color ?? (values[values.length - 1] >= values[0] ? C.bull : C.bear)} strokeWidth={1.4} /></svg>;
}

/* ---------------- view props ---------------- */
/** What every function view receives from its panel. */
export type VP = { sym: Sym; tab: number; now: Date | null; setTab: (t: number) => void };
/** Session-aware split of bars: the trading days, today's bars, the previous day's. */
export function useDays(bars: Bar[] | undefined) {
  return useMemo(() => {
    const days = bars?.length ? byDay(bars) : [];
    // the latest session that has New York hours (on a weekend or before 9:30, the last full one)
    const rthDay = [...days].reverse().find((d) => d.bars.some((x) => isRth(x.t)))?.bars ?? ([] as Bar[]);
    return { days, today: days[days.length - 1]?.bars ?? ([] as Bar[]), prev: days[days.length - 2]?.bars ?? ([] as Bar[]), rthDay };
  }, [bars]);
}
/** Bars, or the reason there are none, ready for a view. */
export function BarsGate({ q, min = 60, children }: { q: { data: BarsRes | null; err: string | null; loading: boolean }; min?: number; children: (r: BarsRes) => ReactNode }) {
  if (q.err && !q.data) return <Missing text={`Bars: ${q.err}`} />;
  if (!q.data) return <Loading text="Loading bars…" />;
  if (q.data.bars.length < min) return <Missing text={`Only ${q.data.bars.length} bars from ${q.data.source}; this needs at least ${min}.`} />;
  return <>{children(q.data)}</>;
}
