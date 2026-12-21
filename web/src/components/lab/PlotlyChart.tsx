"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

// Plotly touches `window` at import time, so it must never be pulled into the
// server bundle — dynamic import with ssr:false is the standard escape hatch.
const Plot = dynamic(() => import("react-plotly.js"), { ssr: false });

export type PlotlyFigure = {
  data: unknown[];
  layout?: Record<string, unknown>;
};

/** Breaks a long title into lines of about `max` characters. */
function wrap(s: string, max: number): string[] {
  const out: string[] = [];
  for (const word of s.split(" ")) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + word.length < max) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

export default function PlotlyChart({
  figure,
  filenameForExport = "chart",
  className = "",
}: {
  figure: PlotlyFigure;
  filenameForExport?: string;
  className?: string;
}) {
  // The figure is drawn at its box's size. It arrives styled for a wide page (a fixed
  // height, a title beside the legend, drag to zoom), which on a phone ran past the
  // box, hid the title and trapped scrolling.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const narrow = !!size && size.w < 560;
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

  const layout = useMemo(() => {
    const base = (figure.layout ?? {}) as Record<string, unknown>;
    const l: Record<string, unknown> = { ...base, autosize: true };
    if (size && size.h > 0) l.height = size.h;
    if (touch) l.dragmode = false;
    if (narrow) {
      const text = String((base.title as { text?: string } | undefined)?.text ?? "").split("<br>")[0];
      const lines = wrap(text, Math.floor(size!.w / 8));
      l.title = { text: lines.join("<br>"), x: 0.02, xanchor: "left", y: 1, yanchor: "top", pad: { t: 14 }, font: { size: 14 } };
      l.margin = { l: 48, r: base.yaxis2 ? 44 : 14, t: 26 + 18 * lines.length, b: 40 };
      l.legend = { ...((base.legend as object) ?? {}), orientation: "h", x: 0, xanchor: "left", y: -0.14, yanchor: "top", font: { size: 11 } };
      // the dates speak for themselves; their axis title sits where the legend now goes
      const x = base.xaxis as { title?: { text?: string } } | undefined;
      if (x?.title?.text === "Date") l.xaxis = { ...x, title: undefined };
      l.font = { ...((base.font as object) ?? {}), size: 11 };
    }
    return l;
  }, [figure.layout, size, narrow, touch]);

  return (
    <div ref={setBox} className={`min-w-0 overflow-hidden ${className}`}>
      {size && <Plot
        data={figure.data as never}
        layout={layout as never}
        config={{
          responsive: true,
          displaylogo: false,
          ...(touch ? { displayModeBar: false, scrollZoom: false } : {}),
          toImageButtonOptions: { format: "png", filename: filenameForExport, scale: 2 },
          modeBarButtonsToAdd: [],
        }}
        useResizeHandler
        style={{ width: "100%", height: "100%" }}
      />}
    </div>
  );
}
