"use client";

import { PageHeader } from "@/components/vault/ui";

// The Terminal is the home for the Session Bias tools (NQ / ES session calls,
// GEX, levels, expected move, calendar, record). This page is the entry point;
// each module lights up as it is implemented.
const MODULES = [
  { ic: "↗", title: "Session bias", body: "Bullish / bearish calls for NQ and ES in Asia, London and New York, frozen at each lock and graded." },
  { ic: "▮", title: "GEX & strikes", body: "Gamma exposure, strike chart and key levels from QQQ / SPX options chains." },
  { ic: "◷", title: "Session clock", body: "Countdown to each session's lock, open and close." },
  { ic: "≈", title: "Expected move", body: "Typical move by volatility band and the options-implied range." },
  { ic: "▦", title: "Calendar & red folder", body: "High-impact USD releases, CPI / PPI and Fed events that cap conviction." },
  { ic: "✓", title: "Record", body: "Every graded call, with hit rate by market and session." },
  { ic: "✎", title: "Session journal", body: "Your notes against each session's call." },
  { ic: "⊞", title: "More to come", body: "Additional features will be added here over time." },
];

const SESSIONS = [
  { k: "ASIA", t: "6:00 PM – 2:00 AM ET" },
  { k: "LONDON", t: "2:00 AM – 9:30 AM ET" },
  { k: "NEW YORK", t: "9:30 AM – 4:00 PM ET" },
];

export default function TerminalPage() {
  return (
    <div>
      <PageHeader path={["terminal"]} title="Terminal" sub="Session Bias and market tools for NQ and ES." />
      <div className="grid grid-cols-12 gap-3 sm:gap-4">
        <section className="vs-card col-span-12">
          <div className="vs-kick flex justify-between">
            <span>
              <b>NQ · ES</b>SESSION BIAS
            </span>
            <span style={{ color: "var(--v-accent)" }}>BETA</span>
          </div>
          <div className="mt-3.5 text-[44px] leading-[1.02] font-bold tracking-[-0.035em] sm:text-[clamp(40px,6.2vw,64px)]">
            Session Bias
            <span className="mt-2 block text-xl font-medium tracking-normal text-v-cmt">
              Calls for each futures session, made from data published before the lock.
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="vs-chip">NQ</span>
            <span className="vs-chip">ES</span>
            <span className="vs-chip text-v-muted">Asia · London · New York</span>
          </div>
        </section>

        {SESSIONS.map((s, i) => (
          <section key={s.k} className="vs-card col-span-12 md:col-span-4">
            <div className="vs-kick">
              <b>{String(i + 1).padStart(2, "0")}</b>
              {s.k}
            </div>
            <div className="mt-2 mb-1 text-2xl font-bold tracking-[-0.02em] text-v-cmt">Coming soon</div>
            <div className="text-[12.5px] text-v-muted">{s.t}</div>
          </section>
        ))}

        <section className="vs-card col-span-12">
          <div className="vs-kick" style={{ color: "var(--v-accent)" }}>MODULES</div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {MODULES.map((m) => (
              <div key={m.title} className="vs-tile">
                <span className="w-5 text-center text-lg" style={{ color: "var(--v-accent)" }}>{m.ic}</span>
                <span>
                  <b className="block text-sm">{m.title}</b>
                  <span className="text-xs text-v-muted">{m.body}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
