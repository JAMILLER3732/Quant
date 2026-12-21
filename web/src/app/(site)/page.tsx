import Link from "next/link";

const PILLARS = [
  {
    n: "01",
    kick: "UPLOAD & VALIDATE",
    title: "Drop in your data",
    body: "Excel/CSV portfolio or market data. The engine detects structure, guesses column roles, and runs a data-quality report before anything is calculated.",
  },
  {
    n: "02",
    kick: "PYTHON QUANT ENGINE",
    title: "Real calculations",
    body: "Every chart is backed by a real calculation — pandas/NumPy/SciPy running documented, testable formulas. No fabricated numbers, ever.",
  },
  {
    n: "03",
    kick: "UNDERSTAND, THEN EXPORT",
    title: "Explained and exportable",
    body: "Every method explains what it calculates, its assumptions, and its limitations — then lets you download the chart and the underlying results.",
  },
];

const TILES = [
  { href: "/lab", ic: "∑", title: "Quant Lab", body: "Upload, map, pick a method, get results" },
  { href: "/terminal", ic: "▤", title: "Terminal", body: "Session bias, levels and market tools" },
  { href: "/examples", ic: "▦", title: "Examples", body: "Every method run on a real portfolio" },
  { href: "/blog", ic: "✎", title: "Insights", body: "Research and market commentary" },
];

export default function Home() {
  return (
    <div className="grid grid-cols-12 gap-3 sm:gap-4">
      <section className="s-card col-span-12 lg:col-span-8">
        <div className="s-kick">
          <b>QUANT</b>QUANTITATIVE FINANCE PORTFOLIO ANALYTICS
        </div>
        <h1 className="mt-3.5 text-[clamp(36px,11.2vw,44px)] leading-[1.02] font-bold tracking-[-0.035em] sm:text-[clamp(40px,6.2vw,64px)]">
          Upload data.
          <span className="block text-sky-400">Select a methodology.</span>
          <span className="block text-slate-500">Get correct charts.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-slate-400">
          A research workstation for portfolio analytics, risk, optimization, and backtesting — every result is
          calculated from your data by a documented, tested Python quant engine.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Link href="/lab" className="s-btn pri">
            Open the Quant Lab →
          </Link>
          <Link href="/terminal" className="s-btn">
            Open the Terminal
          </Link>
        </div>
      </section>

      <section className="s-card col-span-12 lg:col-span-4">
        <div className="s-kick">JUMP TO</div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-1">
          {TILES.map((t) => (
            <Link key={t.href} href={t.href} className="s-tile hover:border-slate-700">
              <span className="w-5 text-center text-lg text-emerald-400">{t.ic}</span>
              <span>
                <b className="block text-sm">{t.title}</b>
                <span className="text-xs text-slate-400">{t.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {PILLARS.map((p) => (
        <section key={p.n} className="s-card col-span-12 md:col-span-4">
          <div className="s-kick">
            <b>{p.n}</b>
            {p.kick}
          </div>
          <h3 className="mt-2.5 mb-2 text-2xl font-bold tracking-[-0.02em]">{p.title}</h3>
          <p className="text-[13px] leading-relaxed text-slate-400">{p.body}</p>
        </section>
      ))}
    </div>
  );
}
