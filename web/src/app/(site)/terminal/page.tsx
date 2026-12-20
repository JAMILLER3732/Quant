import Link from "next/link";

export const metadata = { title: "Terminal · Quant Analytics Platform" };

// The Terminal is the home for the Session Bias tools (NQ / ES session calls,
// GEX, levels, expected move, calendar, record, journal). This page is the
// entry point; the modules light up as each one is implemented.
const MODULES = [
  { ic: "↗", title: "Session bias", body: "Bullish / bearish calls for NQ and ES in Asia, London and New York, frozen at each lock and graded." },
  { ic: "▮", title: "GEX & strikes", body: "Gamma exposure, strike chart and key levels from QQQ / SPX options chains." },
  { ic: "◷", title: "Session clock", body: "Countdown to each session's lock, open and close." },
  { ic: "≈", title: "Expected move", body: "Typical move by volatility band and options-implied range." },
  { ic: "▦", title: "Calendar & red folder", body: "High-impact USD releases, CPI / PPI and Fed events that cap conviction." },
  { ic: "✓", title: "Record", body: "Every graded call, hit rate by market and session." },
  { ic: "✎", title: "Journal", body: "Your own notes against each session's call." },
  { ic: "⊞", title: "More to come", body: "Additional features will be added here over time." },
];

const SESSIONS = [
  { k: "ASIA", t: "6:00 PM – 2:00 AM ET" },
  { k: "LONDON", t: "2:00 AM – 9:30 AM ET" },
  { k: "NEW YORK", t: "9:30 AM – 4:00 PM ET" },
];

export default function TerminalPage() {
  return (
    <div className="grid grid-cols-12 gap-3 sm:gap-4">
      <section className="s-card col-span-12">
        <div className="s-kick flex justify-between">
          <span>
            <b>NQ · ES</b>TERMINAL
          </span>
          <span className="s-blu">BETA</span>
        </div>
        <h1 className="mt-3.5 text-[44px] leading-[1.02] font-bold tracking-[-0.035em] sm:text-[clamp(40px,6.2vw,64px)]">
          Session Bias
          <span className="mt-2 block text-xl font-medium tracking-normal text-slate-500">
            Calls for each futures session, made from data published before the lock.
          </span>
        </h1>
        <div className="mt-5">
          <Link href="/vault/terminal" className="s-btn pri">Open the Terminal →</Link>
          <span className="ml-3 text-[12.5px] text-slate-400">Members only, inside the research vault.</span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="s-chip">NQ</span>
          <span className="s-chip">ES</span>
          <span className="s-chip text-slate-400">Asia · London · New York</span>
        </div>
      </section>

      {SESSIONS.map((s, i) => (
        <section key={s.k} className="s-card col-span-12 md:col-span-4">
          <div className="s-kick">
            <b>{String(i + 1).padStart(2, "0")}</b>
            {s.k}
          </div>
          <div className="mt-2 mb-1 text-2xl font-bold tracking-[-0.02em] text-slate-500">Coming soon</div>
          <div className="text-[12.5px] text-slate-400">{s.t}</div>
        </section>
      ))}

      <section className="s-card col-span-12">
        <div className="s-sect">MODULES</div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m) => (
            <div key={m.title} className="s-tile">
              <span className="w-5 text-center text-lg text-emerald-400">{m.ic}</span>
              <span>
                <b className="block text-sm">{m.title}</b>
                <span className="text-xs text-slate-400">{m.body}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[12.5px] text-slate-400">
          Meanwhile, the <Link href="/lab" className="text-emerald-400 underline underline-offset-2">Quant Lab</Link>{" "}
          runs every portfolio method on your own data.
        </p>
      </section>
    </div>
  );
}
