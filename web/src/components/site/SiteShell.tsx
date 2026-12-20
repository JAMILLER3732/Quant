"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { API_BASE } from "@/lib/api";

type NavItem = { href: string; label: string; short?: string; icon: string; mono?: boolean; dim?: boolean; tab?: boolean };

// Sidebar on desktop, bottom tab bar on phones (items with tab: true).
const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", short: "Home", icon: "◎", tab: true },
  { href: "/lab", label: "Quant Lab", short: "Lab", icon: "∑", tab: true },
  { href: "/terminal", label: "Terminal", icon: "▤", tab: true },
  { href: "/examples", label: "Examples", icon: "▦", tab: true },
  { href: "/blog", label: "Insights", icon: "✎", tab: true },
  { href: "/vault", label: "~/vault", icon: "⌘", mono: true },
  { href: "/admin", label: "Admin", icon: "⚙︎", dim: true },
];

function isOn(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

function EngineStatus() {
  const [state, setState] = useState<"checking" | "online" | "offline">("checking");
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    fetch(`${API_BASE}/api/health`, { signal: ctrl.signal })
      .then((r) => alive && setState(r.ok ? "online" : "offline"))
      .catch(() => alive && setState("offline"))
      .finally(() => clearTimeout(t));
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, []);
  return (
    <span className="s-pill" title="Python quant engine status">
      <span className={clsx("s-pulse", state === "online" && "on")} />
      <span className="text-slate-300">
        {state === "checking" ? "Engine…" : state === "online" ? "Engine live" : "Engine offline"}
      </span>
    </span>
  );
}

export default function SiteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const current = NAV.find((n) => isOn(pathname, n.href));
  const sections = NAV.filter((n) => n.tab);

  return (
    <div className="site-body flex min-h-screen w-full text-slate-100">
      <aside className="s-side">
        <Link href="/" className="flex items-center gap-2 px-3 pt-1.5 pb-5 font-bold tracking-tight">
          <span className="inline-block h-2 w-2 rounded-full bg-sky-400" />
          Quant
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={clsx("s-navbtn", isOn(pathname, n.href) && "on", n.mono && "font-mono", n.dim && "opacity-70")}
            >
              <span className="ic">{n.icon}</span>
              <span>{n.label}</span>
            </Link>
          ))}
        </nav>
        <p className="px-3 text-[11.5px] leading-snug text-slate-500">
          Every number is calculated from your data by the Python quant engine.
        </p>
      </aside>

      <div className="s-main min-w-0 flex-1 pt-4 pr-6 pb-10 pl-2">
        <header className="mt-0.5 mb-[18px] flex flex-wrap items-center gap-2.5">
          <Link href="/" className="s-pill light" aria-label="Home">
            <b>QUANT</b>
            <span className="dot" />
          </Link>
          <EngineStatus />
          <nav className="s-seg s-top-seg" aria-label="Sections">
            {sections.map((n) => (
              <Link key={n.href} href={n.href} className={clsx(isOn(pathname, n.href) && "on")}>
                {n.short ?? n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex gap-2">
            <Link href="/vault" className="s-round font-mono text-sky-400" title="Research vault" aria-label="Research vault">
              ~
            </Link>
            <Link href="/admin" className="s-round text-slate-400" title="Admin" aria-label="Admin">
              ⚙︎
            </Link>
          </div>
        </header>

        <main>{children}</main>

        <footer className="mt-10 text-center text-xs text-slate-500">
          Every chart and statistic on this platform is calculated from your uploaded data by the Python quant
          engine — nothing is fabricated or hard-coded.
        </footer>
      </div>

      <nav className="s-tabbar" aria-label="Sections">
        {sections.map((n) => (
          <Link key={n.href} href={n.href} className={clsx(isOn(pathname, n.href) && "on")}>
            <span className="ic">{n.icon}</span>
            <span>{n.short ?? n.label}</span>
          </Link>
        ))}
      </nav>
      <div className="s-wm">{(current?.label ?? "QUANT").toUpperCase()}</div>
    </div>
  );
}
