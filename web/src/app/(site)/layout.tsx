import Link from "next/link";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-slate-800 bg-slate-950/95 backdrop-blur sticky top-0 z-40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
            <span>Quant Analytics Platform</span>
          </Link>
          <nav className="flex items-center gap-6 text-sm text-slate-300">
            <Link href="/" className="hover:text-white transition-colors">
              Dashboard
            </Link>
            <Link href="/lab" className="hover:text-white transition-colors">
              Quant Lab
            </Link>
            <Link href="/examples" className="hover:text-white transition-colors">
              Examples
            </Link>
            <Link href="/blog" className="hover:text-white transition-colors">
              Insights
            </Link>
            <Link href="/vault" className="font-mono text-emerald-400 hover:text-emerald-300 transition-colors">
              ~/vault
            </Link>
            <Link href="/admin" className="hover:text-white transition-colors text-slate-500">
              Admin
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
        Every chart and statistic on this platform is calculated from your uploaded data by the Python quant
        engine — nothing is fabricated or hard-coded.
      </footer>
    </>
  );
}
