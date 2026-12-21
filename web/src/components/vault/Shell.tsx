"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { stageById } from "@/lib/vault/config";
import { api, useDebounced, useFetch } from "@/lib/vault/client";
import { caseName, fileName, LANGS } from "@/lib/vault/lang";
import { REFERENCE } from "@/lib/vault/library";
import { clock, globexStatus } from "@/lib/vault/market";
import { THEMES } from "@/lib/vault/themes";
import type { Strategy } from "@/lib/vault/types";
import { useVault } from "./VaultContext";
import { Avatar, Kbd } from "./ui";

// Asks for the plain drawing of a symbol; iPhones otherwise show some as colour emoji.
const txt = (s: string) => `${s}\uFE0E`;

type NavItem = { href: string; icon: string; label: string; file: string; key: string; admin?: boolean; owner?: boolean };

const NAV: NavItem[] = [
  { href: "/vault", icon: "⌂", label: "Dashboard", file: "README.md", key: "d" },
  { href: "/vault/pipeline", icon: "▦", label: "Pipeline", file: "pipeline.kanban", key: "p" },
  { href: "/vault/strategies", icon: "λ", label: "Strategies", file: "strategies/", key: "s" },
  { href: "/vault/journal", icon: "✎", label: "Journal", file: "journal/", key: "j" },
  { href: "/vault/methodology", icon: "ƒ", label: "Methodology", file: "methodology/", key: "f" },
  { href: "/vault/terminal", icon: "▤", label: "Terminal", file: "terminal.app", key: "x" },
  { href: "/vault/experiments", icon: "⚗", label: "Experiments", file: "experiments/", key: "e" },
  { href: "/vault/datasets", icon: "⛁", label: "Datasets", file: "datasets/", key: "a" },
  { href: "/vault/instruments", icon: "∑", label: "Instruments", file: "instruments.yaml", key: "i" },
  { href: "/vault/activity", icon: "⎇", label: "Activity", file: "git.log", key: "l" },
  { href: "/vault/team", icon: "☺", label: "Team", file: "team.toml", key: "t" },
  { href: "/vault/settings", icon: "⚙", label: "Settings", file: "settings.json", key: "," },
  { href: "/vault/docs", icon: "?", label: "Docs & API", file: "docs.md", key: "h" },
  { href: "/vault/workspace", icon: "⛭", label: "Workspace", file: "workspace.config", key: "w", admin: true },
  { href: "/vault/morphe", icon: "◉", label: "Morphe log", file: "morphe.log", key: "m", owner: true },
];

/** Admin pages for admins; owner-only pages (the private Morphe log) for the owner alone. */
function canSee(n: NavItem, isAdmin: boolean, isOwner: boolean) {
  return n.owner ? isOwner : !n.admin || isAdmin;
}

type Tab = { href: string; title: string };

export default function Shell({ children }: { children: React.ReactNode }) {
  const v = useVault();
  const { prefs, setPrefs, me, config, lang, isAdmin } = v;
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteSeed, setPaletteSeed] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tabs, setTabs] = useState<Tab[]>([]);

  // ---- tabs (recently opened pages, persisted per browser) ----
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
      setTabs(JSON.parse(localStorage.getItem("vault-tabs") ?? "[]"));
    } catch {
      /* ignore */
    }
  }, []);
  const saveTabs = (t: Tab[]) => {
    setTabs(t);
    localStorage.setItem("vault-tabs", JSON.stringify(t));
  };
  useEffect(() => {
    const nav = NAV.find((n) => n.href === pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- persists the opened tab to localStorage too
    setTabs((cur) => {
      if (cur.some((t) => t.href === pathname)) return cur;
      const next = [...cur, { href: pathname, title: nav?.file ?? pathname.split("/").pop() ?? pathname }].slice(-10);
      localStorage.setItem("vault-tabs", JSON.stringify(next));
      return next;
    });
  }, [pathname]);
  useEffect(() => {
    const h = (e: Event) => {
      const { href, title } = (e as CustomEvent).detail as Tab;
      setTabs((cur) => {
        const next = cur.map((t) => (t.href === href ? { ...t, title } : t));
        localStorage.setItem("vault-tabs", JSON.stringify(next));
        return next;
      });
    };
    window.addEventListener("vault:title", h);
    return () => window.removeEventListener("vault:title", h);
  }, []);
  const closeTab = (href: string) => {
    const idx = tabs.findIndex((t) => t.href === href);
    const next = tabs.filter((t) => t.href !== href);
    saveTabs(next);
    if (href === pathname) router.push(next[Math.max(0, idx - 1)]?.href ?? "/vault");
  };

  // ---- keyboard shortcuts ----
  const seq = useRef<string>("");
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName) || target.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "p") && !e.shiftKey) {
        e.preventDefault();
        setPaletteSeed("");
        setPaletteOpen((o) => !o);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setPaletteSeed(">");
        setPaletteOpen(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "b") {
        if (typing) return;
        e.preventDefault();
        setPrefs({ showSidebar: !prefs.showSidebar });
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") {
        setHelpOpen((o) => !o);
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        setPaletteSeed("");
        setPaletteOpen(true);
        return;
      }
      if (seq.current === "g") {
        seq.current = "";
        const n = NAV.find((x) => x.key === e.key);
        if (n) router.push(n.href);
        return;
      }
      if (seq.current === "n") {
        seq.current = "";
        const map: Record<string, string> = { s: "/vault/strategies/new", j: "/vault/journal/new", e: "/vault/experiments/new", a: "/vault/datasets/new", f: "/vault/methodology/new" };
        if (map[e.key]) router.push(map[e.key]);
        return;
      }
      if (e.key === "g" || e.key === "n") {
        seq.current = e.key;
        setTimeout(() => (seq.current = ""), 1200);
        return;
      }
      if (prefs.vimNav && (e.key === "j" || e.key === "k")) {
        const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-nav-row]"));
        if (!rows.length) return;
        const i = rows.findIndex((r) => r === document.activeElement);
        const next = rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "j" ? 1 : -1)))];
        next?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [router, prefs.showSidebar, prefs.vimNav, setPrefs]);

  // close the mobile drawer on navigation (derived-state pattern)
  const [navPath, setNavPath] = useState(pathname);
  if (navPath !== pathname) {
    setNavPath(pathname);
    setMobileNav(false);
  }

  const navItems = NAV.filter((n) => canSee(n, isAdmin, me.role === "owner"));
  const active = (href: string) => (href === "/vault" ? pathname === "/vault" : pathname.startsWith(href));
  const crumbs = pathname.split("/").filter(Boolean);
  const signOut = async () => {
    await api("auth/logout", { method: "POST" });
    router.push("/vault/login");
    router.refresh();
  };
  const openPalette = (seed: string) => {
    setPaletteSeed(seed);
    setPaletteOpen(true);
  };

  if (prefs.layout === "session")
    return (
      <SessionChrome navItems={navItems} active={active} onPalette={openPalette} onHelp={() => setHelpOpen(true)} onSignOut={signOut}>
        {children}
        {paletteOpen && <Palette seed={paletteSeed} onClose={() => setPaletteOpen(false)} />}
        {helpOpen && <Help onClose={() => setHelpOpen(false)} />}
      </SessionChrome>
    );

  return (
    <>
      {/* title bar */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-v-border bg-v-bg2 px-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <button className="v-tap md:hidden px-1 text-v-muted" onClick={() => setMobileNav((o) => !o)} aria-label="Toggle navigation">
            ☰
          </button>
          <span className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
          </span>
          <Link href="/vault" className="truncate font-semibold text-v-fg">
            {config.name}
          </Link>
          <span className="hidden truncate text-v-cmt sm:inline">{lang.comment} {config.tagline}</span>
        </div>
        <button
          onClick={() => { setPaletteSeed(""); setPaletteOpen(true); }}
          className="hidden w-full max-w-md items-center justify-between rounded-v border border-v-border bg-v-bg px-2 py-0.5 text-v-muted hover:border-v-accent sm:flex"
        >
          <span>⌕ search files, commands, themes…</span>
          <Kbd>⌘K</Kbd>
        </button>
        <div className="flex items-center gap-2">
          <Link href="/vault/settings" className="flex items-center gap-1.5 text-v-muted hover:text-v-fg">
            <Avatar name={me.display_name || me.username} color={me.avatar_color} size={18} />
            <span className="hidden sm:inline">{me.username}@vault</span>
          </Link>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* activity bar */}
        <nav className={clsx("w-11 shrink-0 flex-col items-center gap-1 border-r border-v-border bg-v-bg2 py-2", mobileNav ? "flex" : "hidden md:flex")}>
          {navItems.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              title={`${n.label}  (g ${n.key})`}
              className={clsx(
                "flex h-8 w-8 items-center justify-center rounded-v text-base transition-colors",
                active(n.href) ? "bg-v-bg3 text-v-accent" : "text-v-muted hover:text-v-fg"
              )}
              style={active(n.href) ? { boxShadow: "inset 2px 0 0 var(--v-accent)" } : undefined}
            >
              {txt(n.icon)}
            </Link>
          ))}
          <div className="flex-1" />
          <button title="Keyboard shortcuts (?)" onClick={() => setHelpOpen(true)} className="h-8 w-8 rounded-v text-v-muted hover:text-v-fg">
            ?
          </button>
          <button
            title="Sign out"
            onClick={signOut}
            className="h-8 w-8 rounded-v text-v-muted hover:text-v-err"
          >
            ⏻
          </button>
        </nav>

        {/* explorer */}
        {prefs.showSidebar && (
          <aside
            className={clsx("shrink-0 flex-col overflow-y-auto border-r border-v-border bg-v-bg2", mobileNav ? "flex absolute inset-y-8 left-11 z-40 w-64" : "hidden md:flex")}
            style={!mobileNav ? { width: prefs.sidebarWidth } : undefined}
          >
            <Explorer />
          </aside>
        )}

        {/* editor area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {prefs.showTabs && tabs.length > 0 && (
            <div className="flex shrink-0 overflow-x-auto border-b border-v-border bg-v-bg2 text-xs">
              {tabs.map((t) => (
                <div
                  key={t.href}
                  className={clsx(
                    "group flex shrink-0 items-center gap-2 border-r border-v-border px-3 py-1.5",
                    t.href === pathname ? "bg-v-bg text-v-fg" : "text-v-muted hover:text-v-fg"
                  )}
                  style={t.href === pathname ? { boxShadow: "inset 0 1px 0 var(--v-accent)" } : undefined}
                >
                  <Link href={t.href} className="max-w-[22ch] truncate">
                    {t.title}
                  </Link>
                  <button className="opacity-40 hover:text-v-err group-hover:opacity-100" onClick={() => closeTab(t.href)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {prefs.showBreadcrumbs && (
            <div className="shrink-0 truncate border-b border-v-border/60 px-4 py-1 text-[11px] text-v-muted">
              {crumbs.map((c, i) => (
                <span key={i}>
                  {i > 0 && <span className="mx-1">›</span>}
                  <Link href={"/" + crumbs.slice(0, i + 1).join("/")} className="hover:text-v-fg">
                    {c}
                  </Link>
                </span>
              ))}
            </div>
          )}
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6">{children}</div>
          </main>
        </div>
      </div>

      {prefs.showStatusBar && <StatusBar onPalette={(s) => { setPaletteSeed(s); setPaletteOpen(true); }} />}
      {paletteOpen && <Palette seed={paletteSeed} onClose={() => setPaletteOpen(false)} />}
      {helpOpen && <Help onClose={() => setHelpOpen(false)} />}
    </>
  );
}

/* ---------------- session layout ---------------- */
// Primary sections: the pill bar on desktop and the bottom tab bar on phones.
const PRIMARY = ["/vault", "/vault/pipeline", "/vault/terminal", "/vault/journal"];
// The desktop pill bar has room for one more; phones reach it from Home and More.
const PILLS = [...PRIMARY, "/vault/methodology"];

function GlobexPill() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock starts after mount to avoid SSR hydration mismatch
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const g = now ? globexStatus(now) : null;
  return (
    <span className="vs-pill" title="CME Globex session (holidays not modeled)">
      <span className={clsx("vs-pulse", g?.open && "on")} />
      <span className="truncate text-v-muted">
        {g && now ? <><span className="max-[820px]:hidden">Globex </span>{`${g.label} · NY ${clock("America/New_York", now)}`}</> : "…"}
      </span>
    </span>
  );
}

function SessionChrome({
  navItems,
  active,
  onPalette,
  onHelp,
  onSignOut,
  children,
}: {
  navItems: NavItem[];
  active: (href: string) => boolean;
  onPalette: (seed: string) => void;
  onHelp: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const { me, config } = useVault();
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const [morePath, setMorePath] = useState(pathname);
  if (morePath !== pathname) {
    setMorePath(pathname);
    setMore(false);
  }
  const pick = (hrefs: string[]) => hrefs.map((h) => navItems.find((n) => n.href === h)).filter((n): n is NavItem => !!n);
  const primary = pick(PRIMARY);
  const pills = pick(PILLS);
  const short = (n: NavItem) => (n.href === "/vault" ? "Home" : n.label);
  const onPrimary = primary.some((n) => active(n.href));

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="vs-side">
        <Link href="/vault" className="flex items-center gap-2 truncate px-3 pt-1 pb-5 font-bold tracking-tight">
          <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--v-type)" }} />
          <span className="truncate">{config.name}</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {navItems.map((n) => (
            <Link key={n.href} href={n.href} title={`${n.label}  (g ${n.key})`} className={clsx("vs-nav", active(n.href) && "on")}>
              <span className="ic">{txt(n.icon)}</span>
              <span className="truncate">{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-4 flex items-center gap-2 border-t border-v-border px-2 pt-4">
          <Link href="/vault/settings" className="flex min-w-0 flex-1 items-center gap-2 text-sm text-v-muted hover:text-v-fg">
            <Avatar name={me.display_name || me.username} color={me.avatar_color} size={26} />
            <span className="truncate">{me.display_name || me.username}</span>
          </Link>
          <button title="Sign out" onClick={onSignOut} className="vs-round !h-8 !w-8 text-v-muted hover:text-v-err">
            ⏻
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="vs-main min-h-0 flex-1 overflow-y-auto px-3.5 pb-10 sm:px-6 md:pl-4">
          <header className="vs-head flex items-center gap-2.5 pt-4 pb-[18px]">
            <Link href="/vault" className="vs-pill light max-w-[45vw] shrink-0" aria-label="Dashboard">
              <b className="truncate">{config.name}</b>
              <span className="dot" />
            </Link>
            <GlobexPill />
            <nav className="vs-seg vs-top-seg" aria-label="Sections">
              {pills.map((n) => (
                <Link key={n.href} href={n.href} className={clsx(active(n.href) && "on")}>
                  {short(n)}
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex shrink-0 gap-2">
              <button className="vs-round" title="Search and commands (⌘K)" aria-label="Search" onClick={() => onPalette("")}>
                ⌕
              </button>
              <button className="vs-round vs-help" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={onHelp}>
                ?
              </button>
              <Link href="/vault/settings" className="vs-round" title="Settings" aria-label="Settings">
                {txt("⚙")}
              </Link>
            </div>
          </header>
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>

      <nav className="vs-tabbar" aria-label="Sections">
        {primary.map((n) => (
          <Link key={n.href} href={n.href} className={clsx(active(n.href) && "on")}>
            <span className="ic">{txt(n.icon)}</span>
            <span>{short(n)}</span>
          </Link>
        ))}
        <button className={clsx(!onPrimary && "on")} onClick={() => setMore(true)}>
          <span className="ic">⊞</span>
          <span>More</span>
        </button>
      </nav>

      {more && (
        <div className="vs-sheet" onClick={() => setMore(false)}>
          <div className="vs-sheetbox" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <span className="vs-kick">MORE</span>
              <button className="vs-round !h-8 !w-8" aria-label="Close" onClick={() => setMore(false)}>
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {navItems.map((n) => (
                <Link key={n.href} href={n.href} className="vs-tile">
                  <span className="w-5 text-center text-lg" style={{ color: "var(--v-accent)" }}>{txt(n.icon)}</span>
                  <b className="text-sm">{n.label}</b>
                </Link>
              ))}
              <button className="vs-tile" onClick={onSignOut}>
                <span className="w-5 text-center text-lg text-v-err">⏻</span>
                <b className="text-sm">Sign out</b>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- explorer tree ---------------- */
function TreeRow({ pathname, depth, icon, label, href, count, color, onClick, isOpen }: { pathname: string; depth: number; icon?: string; label: string; href?: string; count?: number; color?: string; onClick?: () => void; isOpen?: boolean }) {
  const inner = (
    <div
      className={clsx("flex items-center gap-1 truncate py-[2px] pr-2 hover:bg-v-bg3 cursor-pointer", href && pathname === href && "bg-v-sel text-v-fg")}
      style={{ paddingLeft: 8 + depth * 12 }}
      onClick={onClick}
    >
      {isOpen !== undefined ? <span className="w-3 text-v-muted">{isOpen ? "▾" : "▸"}</span> : <span className="w-3" />}
      {icon && <span style={{ color }}>{txt(icon)}</span>}
      <span className="truncate" style={color && !icon ? { color } : undefined}>{label}</span>
      {count !== undefined && <span className="ml-auto text-[10px] text-v-muted">{count}</span>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

function Explorer() {
  const { config, prefs, lang } = useVault();
  const pathname = usePathname();
  const { data, reload } = useFetch<{ items: Strategy[] }>("r/strategies?limit=500&sort=name&dir=asc");
  const [open, setOpen] = useState<Record<string, boolean>>({ pipeline: true });
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
      setOpen((o) => ({ ...o, ...JSON.parse(localStorage.getItem("vault-tree") ?? "{}") }));
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    const h = () => reload();
    window.addEventListener("vault:changed", h);
    return () => window.removeEventListener("vault:changed", h);
  }, [reload]);
  const toggle = (k: string) =>
    setOpen((o) => {
      const n = { ...o, [k]: !o[k] };
      localStorage.setItem("vault-tree", JSON.stringify(n));
      return n;
    });
  const strategies = data?.items ?? [];

  return (
    <div className="py-2 text-xs select-none">
      <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-v-muted">Explorer</div>
      <TreeRow pathname={pathname} depth={0} icon="⌂" label="README.md" href="/vault" />
      <TreeRow pathname={pathname} depth={0} label="pipeline/" isOpen={!!open.pipeline} onClick={() => toggle("pipeline")} count={strategies.length} />
      {open.pipeline &&
        config.stages.map((s, i) => {
          const list = strategies.filter((x) => x.stage === s.id);
          const key = `stage:${s.id}`;
          return (
            <div key={s.id}>
              <TreeRow pathname={pathname}
                depth={1}
                label={`${String(i).padStart(2, "0")}_${caseName(s.label, "snake")}/`}
                color={s.color}
                isOpen={!!open[key]}
                onClick={() => toggle(key)}
                count={list.length}
              />
              {open[key] &&
                list.map((st) => (
                  <TreeRow pathname={pathname}
                    key={st.id}
                    depth={2}
                    icon={st.pinned ? "★" : "◆"}
                    color={stageById(config, st.stage).color}
                    label={fileName(st.name, lang, prefs.naming)}
                    href={`/vault/strategies/${st.slug}`}
                  />
                ))}
            </div>
          );
        })}
      {(() => {
        const orphans = strategies.filter((x) => !config.stages.some((s) => s.id === x.stage));
        return orphans.length ? (
          <>
            <TreeRow pathname={pathname} depth={1} label="__unstaged__/" isOpen={!!open.orphans} onClick={() => toggle("orphans")} count={orphans.length} />
            {open.orphans && orphans.map((st) => <TreeRow pathname={pathname} key={st.id} depth={2} icon="◇" label={fileName(st.name, lang, prefs.naming)} href={`/vault/strategies/${st.slug}`} />)}
          </>
        ) : null;
      })()}
      <TreeRow pathname={pathname} depth={0} icon="✎" label="journal/" href="/vault/journal" />
      <TreeRow pathname={pathname} depth={0} icon="ƒ" label="methodology/" href="/vault/methodology" />
      <TreeRow pathname={pathname} depth={0} icon="⚗" label="experiments/" href="/vault/experiments" />
      <TreeRow pathname={pathname} depth={0} icon="⛁" label="datasets/" href="/vault/datasets" />
      <TreeRow pathname={pathname} depth={0} icon="∑" label="instruments.yaml" href="/vault/instruments" />
      <TreeRow pathname={pathname} depth={0} icon="⎇" label="git.log" href="/vault/activity" />
      <TreeRow pathname={pathname} depth={0} icon="☺" label="team.toml" href="/vault/team" />
      <TreeRow pathname={pathname} depth={0} icon="⚙" label="settings.json" href="/vault/settings" />
      <TreeRow pathname={pathname} depth={0} icon="?" label="docs.md" href="/vault/docs" />
      <div className="mt-4 px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-v-muted">Quick new</div>
      <div className="grid grid-cols-2 gap-1 px-3">
        {[
          ["+ strategy", "/vault/strategies/new"],
          ["+ entry", "/vault/journal/new"],
          ["+ experiment", "/vault/experiments/new"],
          ["+ dataset", "/vault/datasets/new"],
        ].map(([l, h]) => (
          <Link key={h} href={h} className="rounded-v border border-v-border px-1.5 py-0.5 text-center text-v-muted hover:border-v-accent hover:text-v-accent">
            {l}
          </Link>
        ))}
      </div>
    </div>
  );
}

/* ---------------- status bar ---------------- */
function StatusBar({ onPalette }: { onPalette: (seed: string) => void }) {
  const { config, prefs, lang, setPrefs, me } = useVault();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock starts after mount to avoid SSR hydration mismatch
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  const g = now ? globexStatus(now) : null;
  const theme = THEMES.find((t) => t.id === prefs.theme);
  const cycleLang = () => {
    const i = LANGS.findIndex((l) => l.id === lang.id);
    setPrefs({ lang: LANGS[(i + 1) % LANGS.length].id });
  };
  return (
    <div className="flex h-6 shrink-0 items-center justify-between gap-3 overflow-hidden px-2 text-[11px]" style={{ background: "var(--v-accent)", color: "var(--v-bg)" }}>
      <div className="flex items-center gap-3 truncate">
        <span>⎇ main</span>
        <span className="hidden sm:inline">◉ {config.name}</span>
        <span className="hidden md:inline">role: {me.role}</span>
      </div>
      <div className="flex items-center gap-3 truncate">
        {g && now && (
          <span title="CME Globex session (holidays not modeled)" className="hidden sm:inline">
            {g.open ? "●" : "○"} Globex {g.label} · NY {clock("America/New_York", now)} · CHI {clock("America/Chicago", now)} · UTC {clock("UTC", now)}
          </span>
        )}
        <button onClick={cycleLang} title="Language mode (click to cycle)" className="hover:underline">
          {"{ }"} {lang.label}
        </button>
        <button onClick={() => onPalette(">theme ")} title="Color theme" className="hidden hover:underline sm:inline">
          ◐ {theme?.label}
        </button>
        <span className="hidden md:inline">UTF-8</span>
        <span className="hidden md:inline">LF</span>
      </div>
    </div>
  );
}

/* ---------------- command palette ---------------- */
type Cmd = { id: string; label: string; hint?: string; run: () => void };

function Palette({ seed, onClose }: { seed: string; onClose: () => void }) {
  const { setPrefs, prefs, isAdmin, me } = useVault();
  const isOwner = me.role === "owner";
  const router = useRouter();
  const [q, setQ] = useState(seed);
  const [sel, setSel] = useState(0);
  const dq = useDebounced(q.startsWith(">") ? "" : q, 150);
  const [results, setResults] = useState<{ type: string; id: number; title: string; slug: string | null; sub: string | null }[]>([]);
  useEffect(() => {
    if (!dq.trim()) return;
    let cancelled = false;
    api<{ results: typeof results }>(`search?q=${encodeURIComponent(dq)}`)
      .then((r) => !cancelled && setResults(r.results))
      .catch(() => !cancelled && setResults([]));
    return () => {
      cancelled = true;
    };
  }, [dq]);

  const go = useCallback((href: string) => () => { router.push(href); onClose(); }, [router, onClose]);
  const commands: Cmd[] = useMemo(
    () => [
      ...NAV.filter((n) => canSee(n, isAdmin, isOwner)).map((n) => ({ id: `nav:${n.href}`, label: `Go to ${n.label}`, hint: `g ${n.key}`, run: go(n.href) })),
      { id: "new:strategy", label: "New strategy", hint: "n s", run: go("/vault/strategies/new") },
      { id: "new:entry", label: "New journal entry", hint: "n j", run: go("/vault/journal/new") },
      { id: "new:library", label: "New note or formula", hint: "n f", run: go("/vault/methodology/new") },
      { id: "new:experiment", label: "Log experiment / backtest", hint: "n e", run: go("/vault/experiments/new") },
      { id: "new:dataset", label: "Register dataset", hint: "n a", run: go("/vault/datasets/new") },
      { id: "cmp", label: "Compare experiments", run: go("/vault/experiments?compare=1") },
      ...THEMES.map((t) => ({ id: `theme:${t.id}`, label: `theme: ${t.label}`, hint: t.dark ? "dark" : "light", run: () => setPrefs({ theme: t.id, colorOverrides: {} }) })),
      ...LANGS.map((l) => ({ id: `lang:${l.id}`, label: `language mode: ${l.label}`, hint: `.${l.ext}`, run: () => setPrefs({ lang: l.id }) })),
      { id: "toggle:plain", label: `Toggle plain English labels (now ${prefs.plainMode ? "on" : "off"})`, run: () => setPrefs({ plainMode: !prefs.plainMode }) },
      { id: "toggle:rules", label: `Show rules ${prefs.rulesView === "code" ? "as written" : "as code"}`, run: () => setPrefs({ rulesView: prefs.rulesView === "code" ? "text" : "code" }) },
      { id: "toggle:sidebar", label: `Toggle sidebar`, hint: "⌘B", run: () => setPrefs({ showSidebar: !prefs.showSidebar }) },
      { id: "toggle:lines", label: `Toggle line numbers`, run: () => setPrefs({ showLineNumbers: !prefs.showLineNumbers }) },
      { id: "toggle:scan", label: `Toggle CRT scanlines`, run: () => setPrefs({ scanlines: !prefs.scanlines }) },
      { id: "toggle:glow", label: `Toggle phosphor glow`, run: () => setPrefs({ glow: !prefs.glow }) },
      { id: "toggle:tabs", label: `Toggle editor tabs`, run: () => setPrefs({ showTabs: !prefs.showTabs }) },
      { id: "toggle:status", label: `Toggle status bar`, run: () => setPrefs({ showStatusBar: !prefs.showStatusBar }) },
      { id: "density:compact", label: "density: compact", run: () => setPrefs({ density: "compact" }) },
      { id: "density:cozy", label: "density: cozy", run: () => setPrefs({ density: "cozy" }) },
      { id: "density:comfortable", label: "density: comfortable", run: () => setPrefs({ density: "comfortable" }) },
      { id: "font:+", label: "font size: increase", run: () => setPrefs({ fontSize: Math.min(20, prefs.fontSize + 1) }) },
      { id: "font:-", label: "font size: decrease", run: () => setPrefs({ fontSize: Math.max(10, prefs.fontSize - 1) }) },
      { id: "export", label: "Export vault as JSON", run: () => { window.location.assign(new URL("/api/vault/export", window.location.origin).href); onClose(); } },
      ...REFERENCE.map((c) => ({ id: `ref:${c.slug}`, label: c.title, hint: c.section === "math" ? "formula" : "methodology", run: go(`/vault/methodology/${c.slug}`) })),
    ],
    [go, isAdmin, isOwner, prefs, setPrefs, onClose]
  );

  const isCmd = q.startsWith(">");
  const needle = (isCmd ? q.slice(1) : q).trim().toLowerCase();
  const cmdMatches = commands.filter((c) => !needle || c.label.toLowerCase().includes(needle)).slice(0, isCmd ? 60 : 8);
  const HREF: Record<string, (r: (typeof results)[number]) => string> = {
    strategy: (r) => `/vault/strategies/${r.slug ?? r.id}`,
    entry: (r) => `/vault/journal/${r.id}`,
    experiment: (r) => `/vault/experiments/${r.id}`,
    dataset: (r) => `/vault/datasets/${r.id}`,
    library: (r) => `/vault/methodology/${r.id}`,
  };
  const ICON: Record<string, string> = { strategy: "λ", entry: "✎", experiment: "⚗", dataset: "⛁", library: "ƒ" };
  const items: Cmd[] = [
    ...(isCmd || !dq.trim() ? [] : results.map((r) => ({ id: `${r.type}:${r.id}`, label: `${txt(ICON[r.type])} ${r.title}`, hint: `${r.type}${r.sub ? ` · ${r.sub}` : ""}`, run: go(HREF[r.type](r)) }))),
    ...cmdMatches,
  ];
  const selected = Math.min(sel, Math.max(0, items.length - 1));

  return (
    <div className="v-overlay fixed inset-0 z-[85] flex items-start justify-center bg-black/40 pt-[12vh]" onMouseDown={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-v border border-v-border bg-v-bg2 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") { e.preventDefault(); setSel(Math.min(items.length - 1, selected + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel(Math.max(0, selected - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); if (items[selected]) { items[selected].run(); onClose(); } }
          }}
          placeholder="Search records… or type > for commands"
          className="w-full border-b border-v-border bg-v-bg px-3 py-2 text-sm text-v-fg outline-none placeholder:text-v-cmt"
        />
        <div className="max-h-[50dvh] overflow-y-auto py-1 text-xs">
          {items.length === 0 && <div className="px-3 py-3 text-v-cmt">{"// no matches"}</div>}
          {items.map((it, i) => (
            <button
              key={it.id}
              onMouseEnter={() => setSel(i)}
              onClick={() => { it.run(); onClose(); }}
              className={clsx("v-tap flex w-full items-center justify-between gap-3 px-3 py-1 text-left", i === selected ? "bg-v-sel text-v-fg" : "text-v-muted")}
            >
              <span className="truncate">{it.label}</span>
              {it.hint && <span className="shrink-0 text-[10px] text-v-cmt">{it.hint}</span>}
            </button>
          ))}
        </div>
        <div className="v-keys border-t border-v-border px-3 py-1 text-[10px] text-v-cmt">↑↓ navigate · ↵ open · esc close · prefix &gt; for commands</div>
      </div>
    </div>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ["⌘K / Ctrl+K  or  /", "command palette & search"],
    ["⌘⇧P", "commands only (themes, toggles…)"],
    ["⌘B", "toggle explorer sidebar"],
    ["g d / p / s / j / f / x / e / a / i / l / t / , / h", "go to dashboard / pipeline / strategies / journal / methodology / terminal / experiments / datasets / instruments / log / team / settings / docs"],
    ["n s / n j / n f / n e / n a", "new strategy / entry / note or formula / experiment / dataset"],
    ["⌘S (in editors)", "save"],
    ["j / k", "move between rows (enable Vim nav in settings)"],
    ["?", "this help"],
  ];
  return (
    <div className="v-overlay fixed inset-0 z-[85] flex items-center justify-center overflow-y-auto bg-black/40" onClick={onClose}>
      <div className="w-full max-w-xl rounded-v border border-v-border bg-v-bg2 p-4 text-xs shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 text-v-muted">keybindings.json</div>
        {rows.map(([k, d]) => (
          <div key={k} className="grid gap-x-2 py-0.5 sm:grid-cols-[14rem_1fr]">
            <span className="text-v-str">{k}</span>
            <span className="text-v-fg">{d}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
