"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useVault } from "./VaultContext";

export type Series = { name: string; color: string; values: number[] };

const PALETTE = ["accent", "kw", "str", "num", "fn", "type", "warn", "ok", "err"];
export const seriesColor = (i: number) => `var(--v-${PALETTE[i % PALETTE.length]})`;

function niceTicks(lo: number, hi: number, n = 5): number[] {
  if (lo === hi) return [lo];
  const span = hi - lo;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return v.toFixed(a < 10 && a !== 0 ? 2 : 0);
}

/** Drawing width: 800 units scaled to fit on wide screens; on a phone the real
 * width in pixels, so axis text stays readable instead of shrinking with the chart. */
function useDrawWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(800);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const px = Math.floor(e.contentRect.width);
      if (px > 0) setW(px < 640 ? px : 800);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/** Multi-series line chart with optional drawdown sub-panel and hover readout. */
export function LineChart({
  series,
  height = 260,
  drawdown,
  xLabel = "trade #",
  zeroLine = true,
  price = false,
}: {
  series: Series[];
  height?: number;
  drawdown?: number[];
  xLabel?: string;
  zeroLine?: boolean;
  /** Values are prices: show them in full instead of as money / compact. */
  price?: boolean;
}) {
  const priceFmt = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const { fmt } = useVault();
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [box, W] = useDrawWidth();
  const ddH = drawdown ? 70 : 0;
  const H = height;
  const pad = { l: W < 640 ? 46 : 56, r: 12, t: 10, b: 22 };
  const mainH = H - ddH - pad.t - pad.b - (drawdown ? 10 : 0);
  const maxLen = Math.max(1, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values);
  // loops, not Math.min(...all): spreading a very long trade log overflows the stack
  let lo = zeroLine ? 0 : Infinity, hi = zeroLine ? 0 : -Infinity;
  for (const v of all) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const yTicks = useMemo(() => niceTicks(lo, hi), [lo, hi]);
  const x = (i: number) => pad.l + (maxLen <= 1 ? 0 : (i / (maxLen - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (hi === lo ? mainH / 2 : (1 - (v - lo) / (hi - lo)) * mainH);
  const ddLo = drawdown ? drawdown.reduce((a, v) => Math.min(a, v), -1e-9) : 0;
  const ddTop = pad.t + mainH + 10;
  const yd = (v: number) => ddTop + (v / ddLo) * ddH;

  if (!all.length) return <div className="py-8 text-center text-xs text-v-cmt">{"// no data to plot"}</div>;

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (maxLen - 1));
    setHover(Math.max(0, Math.min(maxLen - 1, i)));
  };

  return (
    <div ref={box} className="relative w-full">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: "auto", touchAction: "pan-y" }} onPointerDown={onMove} onPointerMove={onMove} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--v-border)" strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--v-muted)">
              {price ? priceFmt(t) : compact(t)}
            </text>
          </g>
        ))}
        {series.map((s) => (
          <polyline
            key={s.name}
            fill="none"
            stroke={s.color}
            strokeWidth={1.6}
            strokeLinejoin="round"
            points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
          />
        ))}
        {drawdown && (
          <>
            <text x={pad.l - 6} y={ddTop + 8} textAnchor="end" fontSize="10" fill="var(--v-muted)">
              DD
            </text>
            <line x1={pad.l} x2={W - pad.r} y1={ddTop} y2={ddTop} stroke="var(--v-border)" />
            <polygon
              fill="color-mix(in srgb, var(--v-err) 30%, transparent)"
              stroke="var(--v-err)"
              strokeWidth={1}
              points={`${x(0)},${ddTop} ${drawdown.map((v, i) => `${x(i)},${yd(v)}`).join(" ")} ${x(drawdown.length - 1)},${ddTop}`}
            />
            <text x={pad.l - 6} y={ddTop + ddH} textAnchor="end" fontSize="10" fill="var(--v-err)">
              {compact(ddLo)}
            </text>
          </>
        )}
        <text x={W - pad.r} y={H - 4} textAnchor="end" fontSize="10" fill="var(--v-muted)">
          {xLabel} →
        </text>
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--v-muted)" strokeDasharray="3 3" />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-v border border-v-border bg-v-bg2/95 px-2 py-1 text-[11px]">
          <div className="text-v-muted">
            {xLabel} {hover + 1}
          </div>
          {series.map((s) =>
            s.values[hover] !== undefined ? (
              <div key={s.name} className="flex items-center gap-2">
                <span className="inline-block h-2 w-2" style={{ background: s.color }} />
                <span className="max-w-[16ch] truncate">{s.name}</span>
                <span className="ml-auto tabular-nums text-v-num">{price ? priceFmt(s.values[hover]) : fmt.money(s.values[hover])}</span>
              </div>
            ) : null
          )}
          {drawdown && drawdown[hover] !== undefined && (
            <div className="text-v-err tabular-nums">dd {fmt.money(drawdown[hover])}</div>
          )}
        </div>
      )}
      {series.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-3" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function Histogram({ bins, height = 160 }: { bins: { x0: number; x1: number; count: number }[]; height?: number }) {
  const [box, W] = useDrawWidth();
  const H = height, pad = { l: 36, r: 8, t: 8, b: 20 };
  if (!bins.length) return null;
  const max = Math.max(...bins.map((b) => b.count));
  const bw = (W - pad.l - pad.r) / bins.length;
  return (
    <div ref={box}>
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: "auto" }}>
      {bins.map((b, i) => {
        const h = max ? (b.count / max) * (H - pad.t - pad.b) : 0;
        const neg = b.x1 <= 0;
        return (
          <g key={i}>
            <rect
              x={pad.l + i * bw + 1}
              y={H - pad.b - h}
              width={Math.max(1, bw - 2)}
              height={h}
              fill={neg ? "var(--v-err)" : "var(--v-ok)"}
              opacity={0.75}
            >
              <title>{`${compact(b.x0)} … ${compact(b.x1)}: ${b.count}`}</title>
            </rect>
          </g>
        );
      })}
      <text x={pad.l} y={H - 4} fontSize="10" fill="var(--v-muted)">
        {compact(bins[0].x0)}
      </text>
      <text x={W - pad.r} y={H - 4} fontSize="10" textAnchor="end" fill="var(--v-muted)">
        {compact(bins[bins.length - 1].x1)}
      </text>
      <text x={pad.l - 4} y={pad.t + 8} fontSize="10" textAnchor="end" fill="var(--v-muted)">
        {max}
      </text>
    </svg>
    </div>
  );
}

export function Sparkline({ values, width = 90, height = 22 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-v-cmt text-[10px]">—</span>;
  const lo = Math.min(...values), hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${hi === lo ? height / 2 : height - ((v - lo) / (hi - lo)) * height}`).join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg width={width} height={height} className="inline-block align-middle">
      <polyline fill="none" stroke={up ? "var(--v-ok)" : "var(--v-err)"} strokeWidth={1.3} points={pts} />
    </svg>
  );
}

/** Horizontal bar list (used for funnels / breakdowns). */
export function Bars({ rows }: { rows: { label: React.ReactNode; value: number; color: string; href?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,min(10rem,42%))_minmax(0,1fr)_2.5rem] items-center gap-2 text-xs">
          <div className="truncate">{r.label}</div>
          <div className="h-3 rounded-v bg-v-bg3 overflow-hidden">
            <div className="h-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color, opacity: 0.8 }} />
          </div>
          <div className="text-right tabular-nums text-v-num">{r.value}</div>
        </div>
      ))}
    </div>
  );
}
