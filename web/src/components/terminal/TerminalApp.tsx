"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { BOARDS, CONNECTIONS, FUNCTIONS, GROUP_ORDER, findFn, type TermFn } from "@/lib/terminal/functions";
import { providerById, type FeedStatus } from "@/lib/terminal/providers";
import { macroSignals, scoreOf, type Pt } from "@/lib/terminal/signals";
import { NAMES, ORDER, current, fmtDay, fmtIn, fmtTime, type SessionKey } from "@/lib/terminal/sessions";

type Sym = "NQ" | "ES";
type PanelState = { fn: string; sym: Sym; tab: number };
type BoardState = { panels: PanelState[] };
type State = { board: number; count: 1 | 2 | 4; active: number; boards: BoardState[] };

const STORE = "terminal-v1";
const initial = (): State => ({
  board: 0,
  count: 4,
  active: 0,
  boards: BOARDS.map((b) => ({ panels: b.panels.map((fn) => ({ fn, sym: "NQ" as Sym, tab: 0 })) })),
});

function useNow(ms = 1000) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clock starts after mount to avoid SSR hydration mismatch
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/* ---------------- live data ---------------- */
type LiveRes = { ok: true; data: unknown; at: string } | { ok: false; error: string };

async function jfetch<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j as T;
}

function useLive(slugs: string[], everyMs = 120_000) {
  const key = slugs.join(",");
  const [res, setRes] = useState<Record<string, LiveRes>>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = () =>
      jfetch<{ results: Record<string, LiveRes> }>(`/api/vault/terminal/live?slugs=${key}`)
        .then((j) => alive && setRes(j.results))
        .catch((e) => alive && setRes(Object.fromEntries(key.split(",").map((k) => [k, { ok: false, error: e.message } as LiveRes]))))
        .finally(() => alive && setLoading(false));
    load();
    const t = setInterval(load, everyMs);
    return () => { alive = false; clearInterval(t); };
  }, [key, everyMs]);
  const data = <T,>(slug: string): T | null => { const r = res[slug]; return r && r.ok ? (r.data as T) : null; };
  const err = (slug: string) => { const r = res[slug]; return r && !r.ok ? r.error : null; };
  return { data, err, loading, res };
}

const lastOf = (pts?: Pt[] | null) => (pts && pts.length ? pts[pts.length - 1] : null);
const fmtN = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

export default function TerminalApp({ user }: { user: string }) {
  const [st, setSt] = useState<State>(initial);
  const [expanded, setExpanded] = useState<number | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw) as State;
        if (Array.isArray(s.boards) && s.boards.length === BOARDS.length)
          // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
          setSt({ ...initial(), ...s });
      }
    } catch {
      /* ignore */
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(STORE, JSON.stringify(st));
  }, [st]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(null);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const board = st.boards[st.board];
  const setPanel = (i: number, p: Partial<PanelState>) =>
    setSt((s) => {
      const boards = s.boards.map((b, bi) =>
        bi !== s.board ? b : { panels: b.panels.map((x, pi) => (pi === i ? { ...x, ...p } : x)) }
      );
      return { ...s, boards, active: i };
    });
  const setAllSym = (sym: Sym) =>
    setSt((s) => ({ ...s, boards: s.boards.map((b) => ({ panels: b.panels.map((p) => ({ ...p, sym })) })) }));
  const sym = board.panels[st.active]?.sym ?? "NQ";
  const shown = expanded !== null ? [expanded] : Array.from({ length: st.count }, (_, i) => i);
  const now = useNow();

  return (
    <div className="site-body fixed inset-0 flex flex-col text-slate-100">
      {/* top bar */}
      <header className="t-head flex flex-wrap items-center gap-2.5 px-4 pt-3 pb-3">
        <Link href="/vault/terminal" className="s-pill light" aria-label="Terminal">
          <b>TERMINAL</b>
          <span className="dot" />
        </Link>
        <div className="s-seg" role="group" aria-label="Instrument">
          {(["NQ", "ES"] as Sym[]).map((x) => (
            <button key={x} className={clsx("t-segbtn", sym === x && "on")} onClick={() => setAllSym(x)}>
              {x}
            </button>
          ))}
        </div>
        <Quote sym={sym} />
        <nav className="s-seg t-boards" aria-label="Boards">
          {BOARDS.map((b, i) => (
            <button
              key={b.id}
              className={clsx("t-segbtn", st.board === i && "on")}
              onClick={() => { setExpanded(null); setSt((s) => ({ ...s, board: i, active: 0 })); }}
            >
              <span className="text-slate-500">{i + 1})</span> {b.label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="s-seg t-count" role="group" aria-label="Panels">
            {([1, 2, 4] as const).map((n) => (
              <button key={n} className={clsx("t-segbtn", st.count === n && "on")} onClick={() => { setExpanded(null); setSt((s) => ({ ...s, count: n })); }} title={`${n} panel${n > 1 ? "s" : ""}`}>
                {n}
              </button>
            ))}
          </div>
          <button className="s-round" title="Data connections (DATA)" aria-label="Data connections" onClick={() => setPanel(st.active, { fn: "DATA", tab: 0 })}>
            ⛓
          </button>
          <Link href="/vault" className="s-round" title="Back to the vault" aria-label="Back to the vault">
            ⌂
          </Link>
        </div>
      </header>

      {/* phone: pick which of the board's panels to show */}
      <div className="t-phonepick flex gap-2 overflow-x-auto px-4 pb-3">
        {board.panels.map((p, i) => (
          <button key={i} className={clsx("s-chip shrink-0", st.active === i ? "text-slate-100" : "text-slate-500")} onClick={() => setSt((s) => ({ ...s, active: i }))}>
            {i + 1} · {p.fn}
          </button>
        ))}
      </div>

      {/* panels */}
      <main className={clsx("t-grid min-h-0 flex-1 px-4", `t-n${shown.length}`)}>
        {shown.map((i) => (
          <Panel
            key={`${st.board}-${i}`}
            idx={i}
            state={board.panels[i]}
            active={st.active === i}
            expanded={expanded === i}
            onFocus={() => setSt((s) => ({ ...s, active: i }))}
            onChange={(p) => setPanel(i, p)}
            onExpand={() => setExpanded((e) => (e === i ? null : i))}
            now={now}
          />
        ))}
      </main>

      {/* status bar */}
      <footer className="t-status flex items-center gap-4 px-4 py-2 font-mono text-[11.5px] text-slate-500">
        <span>{sym} · {BOARDS[st.board].label.toUpperCase()} · panel {st.active + 1} · {board.panels[st.active]?.fn}</span>
        <StatusSessions now={now} />
        <span className="ml-auto hidden sm:inline">{user}</span>
        <span className="text-slate-300">{now ? `${fmtTime(now)} ET` : ""}</span>
      </footer>

      {/* phone tab bar: boards + menu */}
      <nav className="s-tabbar" aria-label="Boards">
        {BOARDS.map((b, i) => (
          <a key={b.id} href="#" className={clsx(st.board === i && "on")} onClick={(e) => { e.preventDefault(); setExpanded(null); setSt((s) => ({ ...s, board: i, active: 0 })); }}>
            <span className="ic">{["◎", "≋", "◍", "△"][i]}</span>
            <span>{b.label}</span>
          </a>
        ))}
        <a href="#" onClick={(e) => { e.preventDefault(); setPanel(st.active, { fn: "MENU", tab: 0 }); }}>
          <span className="ic">⊞</span>
          <span>Menu</span>
        </a>
      </nav>
    </div>
  );
}

function Quote({ sym }: { sym: Sym }) {
  const live = useLive(["yahoo"], 60_000);
  const q = live.data<{ quotes: Record<string, { last: number; prev: number }> }>("yahoo")?.quotes?.[sym];
  if (!q) return null;
  const ch = q.last - q.prev;
  return (
    <span className="s-pill" title="Delayed futures quote">
      <b className="tabular-nums text-[#f4b740]">{fmtN(q.last)}</b>
      <span className={clsx("tabular-nums", ch >= 0 ? "text-[#4fe3f0]" : "text-[#ff5fa8]")}>{ch >= 0 ? "+" : ""}{fmtN(ch)}</span>
    </span>
  );
}

function StatusSessions({ now }: { now: Date | null }) {
  if (!now) return null;
  return (
    <span className="hidden gap-3 md:flex">
      {ORDER.map((k) => {
        const c = current(k, now);
        return (
          <span key={k}>
            {NAMES[k]} <b className={c.state === "open" ? "text-[#41d17d]" : "text-slate-400"}>{c.state}</b>
          </span>
        );
      })}
    </span>
  );
}

/* ---------------- panel ---------------- */
function Panel({
  idx,
  state,
  active,
  expanded,
  onFocus,
  onChange,
  onExpand,
  now,
}: {
  idx: number;
  state: PanelState;
  active: boolean;
  expanded: boolean;
  onFocus: () => void;
  onChange: (p: Partial<PanelState>) => void;
  onExpand: () => void;
  now: Date | null;
}) {
  const fn = findFn(state.fn) ?? FUNCTIONS.find((f) => f.code === "MENU")!;
  const [cmd, setCmd] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const go = (q: string) => {
    const s = q.trim().toUpperCase();
    if (s === "95") return onExpand();
    if (s === "97") { setCmd(""); onChange({ fn: "MENU", tab: 0 }); return; }
    if (s === "NQ" || s === "ES") { onChange({ sym: s }); setCmd(""); return; }
    const f = findFn(s);
    if (!f) { setErr(`Unknown function "${q.trim()}". Type MENU or 97 for the list.`); return; }
    setErr(null);
    setCmd("");
    onChange({ fn: f.code, tab: 0 });
  };
  const open = (code: string) => onChange({ fn: code, tab: 0 });

  return (
    <section className={clsx("t-panel", active && "on")} onMouseDown={onFocus} aria-label={`Panel ${idx + 1}`}>
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-2">
        <button className="t-icon" title="Main menu (97)" onClick={() => open("MENU")} aria-label="Main menu">≡</button>
        <select className="t-select" value={state.sym} onChange={(e) => onChange({ sym: e.target.value as Sym })} aria-label="Instrument">
          <option value="NQ">NQ Index</option>
          <option value="ES">ES Index</option>
        </select>
        <span className="t-code">{fn.code}</span>
        <span className="ml-auto font-mono text-[11px] text-slate-500">{idx + 1}</span>
        <button className="t-icon" title={expanded ? "Restore (Esc)" : "Expand (95)"} onClick={onExpand} aria-label="Expand or restore">
          {expanded ? "⤡" : "⤢"}
        </button>
      </div>
      <form className="mx-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); go(cmd); }}>
        <input
          className="t-cmd"
          value={cmd}
          onChange={(e) => { setCmd(e.target.value); setErr(null); }}
          placeholder="Enter a function, or a number"
          aria-label="Function command"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
        />
        <button type="submit" className="t-go">&lt;GO&gt;</button>
      </form>
      {err && <div className="mx-3 mt-1.5 text-xs text-[#ff5fa8]">{err}</div>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pt-2.5 text-[12.5px]">
        <span className="font-semibold text-[#4fe3f0]">{state.sym} Index</span>
        <button className="text-slate-400 hover:text-slate-100" onClick={onExpand}>95) {expanded ? "Restore" : "Expand"}</button>
        <button className="text-slate-400 hover:text-slate-100" onClick={() => open("MENU")}>97) Menu</button>
        <span className="ml-auto font-semibold">{fn.name}</span>
      </div>
      {fn.tabs && (
        <div className="t-tabs mt-2 flex gap-1 overflow-x-auto px-3">
          {fn.tabs.map((t, i) => (
            <button key={t} className={clsx("t-tab", state.tab === i && "on")} onClick={() => onChange({ tab: i })}>
              <span className="text-slate-500">{i + 1})</span> {t}
            </button>
          ))}
        </div>
      )}
      <div className="t-body min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-4">
        <FnView fn={fn} state={state} open={open} now={now} />
      </div>
    </section>
  );
}

/* ---------------- function views ---------------- */
function FnView({ fn, state, open, now }: { fn: TermFn; state: PanelState; open: (code: string) => void; now: Date | null }) {
  switch (fn.code) {
    case "MENU":
      return <MenuView open={open} />;
    case "CLK":
      return <ClockView now={now} />;
    case "BIAS":
      return <BiasView sym={state.sym} tab={state.tab} now={now} open={open} />;
    case "DATA":
      return <DataView />;
    case "MACR":
      return <MacroView />;
    case "ECON":
      return <EconView />;
    case "CAL":
      return <CalendarView red={false} />;
    case "RED":
      return <CalendarView red />;
    case "NEWS":
      return <NewsView />;
    case "FEED":
      return <CustomFeedsView open={open} />;
    case "GUID":
      return <GuideView open={open} />;
    case "JRNL":
      return <RecordsView kind="entries" />;
    case "RSCH":
      return <RecordsView kind="datasets" />;
    default:
      return <Pending fn={fn} open={open} />;
  }
}

function MenuView({ open }: { open: (code: string) => void }) {
  return (
    <div>
      <p className="mb-3 text-[12.5px] text-slate-400">Type a mnemonic or a number, then &lt;GO&gt;. Or tap a function.</p>
      <div className="t-menu">
        {GROUP_ORDER.map((g) => (
          <div key={g} className="mb-4 break-inside-avoid">
            <div className="s-sect mb-1.5">{g}</div>
            {FUNCTIONS.filter((f) => f.group === g).map((f) => (
              <button key={f.code} onClick={() => open(f.code)} className="t-menurow">
                <span className="w-7 text-right font-mono text-slate-500">{f.n})</span>
                <span className="w-12 font-mono font-bold text-[#f4b740]">{f.code}</span>
                <span className="truncate">{f.name}</span>
                {f.ready && <span className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[#41d17d]" title="Works today" />}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const STATE_LABEL = { upcoming: "Upcoming", open: "Open", closed: "Closed" } as const;

function ClockView({ now }: { now: Date | null }) {
  if (!now) return null;
  return (
    <div className="grid gap-2.5">
      {ORDER.map((k) => {
        const c = current(k, now);
        const target = c.state === "upcoming" ? c.start : c.state === "open" ? c.end : c.next.lock;
        const what = c.state === "upcoming" ? "opens in" : c.state === "open" ? "closes in" : "next call locks in";
        return (
          <div key={k} className="s-tile flex-col !gap-1">
            <div className="flex w-full items-center justify-between">
              <span className="s-kick"><b>{String(ORDER.indexOf(k) + 1).padStart(2, "0")}</b>{NAMES[k].toUpperCase()}</span>
              <span className={clsx("text-xs font-semibold", c.state === "open" ? "text-[#41d17d]" : "text-slate-400")}>{STATE_LABEL[c.state]}</span>
            </div>
            <div className="text-[30px] leading-tight font-bold tracking-[-0.03em] tabular-nums">
              {fmtIn(target.getTime() - now.getTime())}
              <span className="ml-2 text-sm font-semibold tracking-normal text-slate-400">{what}</span>
            </div>
            <div className="text-[12.5px] text-slate-400">
              {fmtDay(c.start)} · locks {fmtTime(c.lock)} · {fmtTime(c.start)} – {fmtTime(c.end)} ET
            </div>
          </div>
        );
      })}
      <p className="text-[11.5px] text-slate-500">Times in New York. Asia locks 5:50 PM ET the evening before; London and New York lock 10 minutes before the open. CME holidays skip a session.</p>
    </div>
  );
}

const SIGNALS = [
  ["Financial stress", "OFR stress index, 5-observation change", "ofr"],
  ["2-year yield", "A move of 5 bp or more on the day", "treasury"],
  ["Policy gap", "2Y minus effective fed funds, 10 bp over 5 sessions", "effr"],
  ["Overnight drift", "London / New York only: at least 0.25 × RTH ATR", "prices"],
  ["Charm into close", "Dealer charm from the chain, at least $0.25B", "options"],
  ["Long-run drift", "Fallback when other signals are flat", "prices"],
] as const;

function BiasView({ sym, tab, now, open }: { sym: Sym; tab: number; now: Date | null; open: (code: string) => void }) {
  const [sk, setSk] = useState<SessionKey>("ny");
  const c = useMemo(() => (now ? current(sk, now) : null), [sk, now]);
  const live = useLive(["treasury", "effr", "ofr"]);
  const sigs = macroSignals(live.data<{ fsi: Pt[] }>("ofr")?.fsi ?? null, live.data<{ y2: Pt[] }>("treasury")?.y2 ?? null, live.data<{ effr: Pt[] }>("effr")?.effr ?? null);
  const sc = scoreOf(sigs);
  const anyReady = sigs.some((x) => x.ready);
  return (
    <div className="grid gap-2.5">
      <div className="s-seg self-start">
        {ORDER.map((k) => (
          <button key={k} className={clsx("t-segbtn", sk === k && "on")} onClick={() => setSk(k)}>{NAMES[k]}</button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <div className="s-tile flex-col !gap-0">
            <div className="s-kick">
              <b>{sym}</b>{NAMES[sk].toUpperCase()} CALL{c ? ` · LOCKS ${fmtTime(c.state === "closed" ? c.next.lock : c.lock).toUpperCase()} ET` : ""}
            </div>
            <div className="mt-3 text-[clamp(34px,5vw,52px)] leading-[1.02] font-bold tracking-[-0.035em]">
              {anyReady ? (
                <span className={sc.score > 0 ? "text-[#4fe3f0]" : sc.score < 0 ? "text-[#ff5fa8]" : "text-slate-400"}>{sc.lean}</span>
              ) : (
                <span className="text-slate-500">{live.loading ? "Reading…" : "No read yet"}</span>
              )}
              <span className="mt-2 block text-base font-medium tracking-normal text-slate-500">
                {anyReady
                  ? `Macro read now: ${sc.conviction.toLowerCase()} conviction, score ${sc.score >= 0 ? "+" : ""}${sc.score.toFixed(2)} from ${sc.votes} vote${sc.votes === 1 ? "" : "s"}. Not a frozen call: drift and charm votes join once prices and options are linked.`
                  : "The macro read starts once the Treasury, fed funds and stress feeds answer."}
              </span>
            </div>
            <div className="gauge mt-4 mb-1"><i style={{ left: `${50 + sc.score * 50}%` }} /></div>
            <div className="flex justify-between text-[11px] text-slate-500"><span>Bearish</span><span>Bullish</span></div>
          </div>
          <div className="s-tile flex-col !gap-0">
            {sigs.map((x) => (
              <div key={x.label} className="flex w-full items-start justify-between gap-3 border-b border-slate-800 py-2.5 last:border-0">
                <div><b className="block text-sm">{x.label}</b><span className="text-[12.5px] text-slate-400">{x.text}</span></div>
                <span className={clsx("shrink-0 text-sm font-bold", x.score > 0 ? "text-[#4fe3f0]" : x.score < 0 ? "text-[#ff5fa8]" : "text-slate-500")}>{x.score > 0 ? "+1" : x.score < 0 ? "−1" : "0"}</span>
              </div>
            ))}
          </div>
          <button className="s-btn self-start" onClick={() => open("DATA")}>Data connections →</button>
        </>
      )}
      {tab === 1 && (
        <div className="s-tile flex-col !gap-0">
          {SIGNALS.map(([name, rule, need]) => (
            <div key={name} className="flex w-full items-start justify-between gap-3 border-b border-slate-800 py-2.5 last:border-0">
              <div>
                <b className="block text-sm">{name}</b>
                <span className="text-[12.5px] text-slate-400">{rule}</span>
              </div>
              <span className="shrink-0 text-xs text-slate-500">needs {CONNECTIONS.find((x) => x.id === need)?.name}</span>
            </div>
          ))}
        </div>
      )}
      {tab === 2 && (
        <div className="s-tile flex-col !gap-2 text-[13px] leading-relaxed text-slate-300">
          <p>Each signal votes ±1. Score = sum ÷ max(3, n), blended 75 / 25 with the other index.</p>
          <p>Conviction: under .25 very low, under .45 low, under .70 medium, else high. High needs at least 20 graded calls at 55% or better for that market and session. A CPI, jobs or Fed release inside the window caps it at low.</p>
          <p>Calls are made at the lock from data published before then, frozen, and graded on the window&apos;s open-to-close move.</p>
        </div>
      )}
    </div>
  );
}

function DataView() {
  const [feeds, setFeeds] = useState<FeedStatus[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // slug or "new-custom"
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Record<string, { ok: boolean; text: string }>>({});
  useEffect(() => {
    jfetch<{ feeds: FeedStatus[]; canEdit: boolean }>("/api/vault/terminal/feeds")
      .then((j) => { setFeeds(j.feeds); setCanEdit(j.canEdit); })
      .catch((e) => setErr(e.message));
  }, []);
  const test = async (slug: string) => {
    setBusy(slug);
    try {
      const j = await jfetch<{ ok: boolean; detail: string; feeds: FeedStatus[] }>("/api/vault/terminal/feeds/test", { method: "POST", body: JSON.stringify({ slug }) });
      setFeeds(j.feeds);
      setMsg((m) => ({ ...m, [slug]: { ok: j.ok, text: j.detail } }));
    } catch (e) {
      setMsg((m) => ({ ...m, [slug]: { ok: false, text: (e as Error).message } }));
    } finally {
      setBusy(null);
    }
  };
  const remove = async (slug: string) => {
    setBusy(slug);
    try {
      const j = await jfetch<{ feeds: FeedStatus[] }>(`/api/vault/terminal/feeds?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
      setFeeds(j.feeds);
      setMsg((m) => ({ ...m, [slug]: { ok: true, text: "Removed." } }));
    } catch (e) {
      setMsg((m) => ({ ...m, [slug]: { ok: false, text: (e as Error).message } }));
    } finally {
      setBusy(null);
    }
  };
  if (err) return <p className="text-sm text-[#ff5fa8]">{err}</p>;
  if (!feeds) return <p className="text-sm text-slate-500">Loading connections…</p>;
  const groups: [string, (f: FeedStatus) => boolean][] = [
    ["Free feeds (no key needed)", (f) => !!providerById(f.provider)?.free],
    ["Keyed providers", (f) => !providerById(f.provider)?.free && f.provider !== "custom"],
    ["Custom APIs", (f) => f.provider === "custom"],
  ];
  return (
    <div className="grid gap-3">
      <p className="text-[12.5px] text-slate-400">
        Link the feeds the functions read. Keys are encrypted on the server, sent only to their own provider, and never shown again.
        {canEdit ? "" : " Only owners and admins can change connections."}
      </p>
      {groups.map(([title, pick]) => (
        <div key={title} className="grid gap-2">
          <div className="s-sect">{title}</div>
          {feeds.filter(pick).map((f) => {
            const p = providerById(f.provider)!;
            const state = !f.enabled ? "Off" : f.last_ok === true ? "Connected" : f.last_ok === false ? "Error" : p.free ? "Available" : f.has_secret ? "Saved, not tested" : "Not connected";
            const dot = state === "Connected" ? "on" : "";
            const m = msg[f.slug];
            return (
              <div key={f.slug} className="s-tile flex-col !gap-1.5">
                <div className="flex w-full items-center justify-between gap-2">
                  <b className="text-sm">{f.provider === "custom" ? f.label : p.name}</b>
                  <span className={clsx("flex shrink-0 items-center gap-1.5 text-xs", state === "Error" ? "text-[#ff5fa8]" : state === "Connected" ? "text-[#41d17d]" : "text-slate-500")}>
                    <span className={clsx("s-pulse", dot)} /> {state}
                  </span>
                </div>
                <span className="text-[12.5px] text-slate-400">{p.powers}</span>
                {f.provider === "custom" && f.config.url && <span className="truncate font-mono text-[11.5px] text-slate-500">{f.config.url}</span>}
                {f.has_secret && <span className="font-mono text-[11.5px] text-slate-500">key {f.secret_hint}</span>}
                {f.last_detail && !m && <span className={clsx("text-[12px]", f.last_ok ? "text-slate-400" : "text-[#ff5fa8]")}>{f.last_detail}</span>}
                {m && <span className={clsx("text-[12px]", m.ok ? "text-[#41d17d]" : "text-[#ff5fa8]")}>{m.text}</span>}
                {canEdit && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(p.free || f.has_secret || f.provider === "custom") && (
                      <button className="s-btn !h-9 !text-[13px]" disabled={busy === f.slug} onClick={() => test(f.slug)}>{busy === f.slug ? "Testing…" : "Test"}</button>
                    )}
                    {!p.free && <button className="s-btn pri !h-9 !text-[13px]" onClick={() => setEditing(editing === f.slug ? null : f.slug)}>{f.has_secret || f.provider === "custom" ? "Edit" : "Connect"}</button>}
                    {f.saved && !p.free && <button className="s-btn !h-9 !text-[13px] text-[#ff5fa8]" disabled={busy === f.slug} onClick={() => remove(f.slug)}>Remove</button>}
                    {p.signup && <a className="s-btn !h-9 !text-[13px] text-slate-400" href={p.signup} target="_blank" rel="noreferrer">Get a key ↗</a>}
                  </div>
                )}
                {editing === f.slug && <FeedForm feed={f} onSaved={(fs, slug) => { setFeeds(fs); setEditing(null); test(slug); }} onCancel={() => setEditing(null)} />}
              </div>
            );
          })}
          {title === "Custom APIs" && canEdit && (
            editing === "new-custom" ? (
              <div className="s-tile flex-col">
                <FeedForm feed={null} onSaved={(fs, slug) => { setFeeds(fs); setEditing(null); test(slug); }} onCancel={() => setEditing(null)} />
              </div>
            ) : (
              <button className="s-btn self-start" onClick={() => setEditing("new-custom")}>+ Add a custom API</button>
            )
          )}
        </div>
      ))}
    </div>
  );
}

function FeedForm({ feed, onSaved, onCancel }: { feed: FeedStatus | null; onSaved: (feeds: FeedStatus[], slug: string) => void; onCancel: () => void }) {
  const p = providerById(feed?.provider ?? "custom")!;
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const f of p.fields) if (!f.secret) v[f.k] = feed?.config[f.k] ?? f.options?.[0] ?? "";
    return v;
  });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const j = await jfetch<{ slug: string; feeds: FeedStatus[] }>("/api/vault/terminal/feeds", { method: "PUT", body: JSON.stringify({ provider: p.id, slug: feed?.slug, values: vals }) });
      onSaved(j.feeds, j.slug);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="mt-1 grid w-full gap-2" onSubmit={save}>
      {p.fields.map((f) => (
        <label key={f.k} className="grid gap-1 text-[12.5px] text-slate-400">
          {f.label}
          {f.options ? (
            <select className="t-select !h-10" value={vals[f.k] ?? ""} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })}>
              {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <input
              className="t-cmd !normal-case"
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              placeholder={f.secret && feed?.has_secret ? `Saved (${feed.secret_hint}); leave empty to keep` : f.placeholder ?? ""}
              value={vals[f.k] ?? ""}
              onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })}
            />
          )}
        </label>
      ))}
      {err && <span className="text-[12px] text-[#ff5fa8]">{err}</span>}
      <div className="flex gap-2">
        <button type="submit" className="s-btn pri !h-9 !text-[13px]" disabled={saving}>{saving ? "Saving…" : "Save and test"}</button>
        <button type="button" className="s-btn !h-9 !text-[13px]" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function FeedMissing({ text, open }: { text: string; open?: (code: string) => void }) {
  return (
    <div className="s-tile flex-col !gap-2">
      <span className="text-[13px] text-slate-400">{text}</span>
      {open && <button className="s-btn self-start !h-9 !text-[13px]" onClick={() => open("DATA")}>Data connections</button>}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bull" | "bear" }) {
  return (
    <div className="s-tile flex-col !gap-0.5 !min-h-0">
      <span className="s-kick">{label}</span>
      <span className={clsx("text-[24px] font-bold tracking-[-0.02em] tabular-nums", tone === "bull" && "text-[#4fe3f0]", tone === "bear" && "text-[#ff5fa8]")}>{value}</span>
      {sub && <span className="text-[12px] text-slate-400">{sub}</span>}
    </div>
  );
}

function bpCh(pts: Pt[] | null | undefined, n = 1) {
  if (!pts || pts.length <= n) return null;
  return Math.round((pts[pts.length - 1][1] - pts[pts.length - 1 - n][1]) * 100);
}

function MacroView() {
  const live = useLive(["treasury", "effr", "ofr", "fred"]);
  const y2 = live.data<{ y2: Pt[] }>("treasury")?.y2;
  const ff = live.data<{ effr: Pt[] }>("effr")?.effr;
  const fsi = live.data<{ fsi: Pt[] }>("ofr")?.fsi;
  const fr = live.data<{ series: Record<string, { label: string; pts: Pt[] }> }>("fred")?.series;
  if (live.loading && !y2 && !ff && !fsi) return <p className="text-sm text-slate-500">Loading macro feeds…</p>;
  const y = lastOf(y2), f = lastOf(ff), s = lastOf(fsi);
  const d1 = bpCh(y2);
  const fsiCh = fsi && fsi.length >= 6 ? fsi[fsi.length - 1][1] - fsi[fsi.length - 6][1] : null;
  return (
    <div className="grid gap-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        {y ? <Stat label="2-year" value={`${y[1].toFixed(2)}%`} sub={`${d1 !== null ? `${d1 >= 0 ? "+" : ""}${d1} bp · ` : ""}${y[0]}`} tone={d1 !== null && d1 <= -5 ? "bull" : d1 !== null && d1 >= 5 ? "bear" : undefined} /> : <FeedMissing text={`2-year: ${live.err("treasury") ?? "no data"}`} />}
        {f ? <Stat label="Fed funds (EFFR)" value={`${f[1].toFixed(2)}%`} sub={f[0]} /> : <FeedMissing text={`EFFR: ${live.err("effr") ?? "no data"}`} />}
        {y && f ? <Stat label="Policy gap" value={`${((y[1] - f[1]) * 100).toFixed(0)} bp`} sub="2-year minus fed funds" /> : null}
        {s ? <Stat label="OFR stress" value={s[1].toFixed(2)} sub={`${fsiCh !== null ? `${fsiCh >= 0 ? "+" : ""}${fsiCh.toFixed(2)} over 5 · ` : ""}${s[0]}`} tone={fsiCh !== null && fsiCh <= -0.05 ? "bull" : fsiCh !== null && fsiCh >= 0.05 ? "bear" : undefined} /> : <FeedMissing text={`Stress: ${live.err("ofr") ?? "no data"}`} />}
      </div>
      {fr ? (
        <div className="grid grid-cols-2 gap-2.5">
          {Object.entries(fr).map(([id, x]) => { const p = lastOf(x.pts); return p ? <Stat key={id} label={x.label} value={fmtN(p[1])} sub={p[0]} /> : null; })}
        </div>
      ) : (
        <FeedMissing text="Link FRED for VIX, the 10-year, 2s10s, the dollar index and credit spreads." />
      )}
    </div>
  );
}

function EconView() {
  const live = useLive(["treasury", "effr"]);
  const t = live.data<{ curve: { tenor: string; y: number }[]; date: string; y2: Pt[] }>("treasury");
  const ff = lastOf(live.data<{ effr: Pt[] }>("effr")?.effr);
  if (live.loading && !t) return <p className="text-sm text-slate-500">Loading the curve…</p>;
  if (!t) return <FeedMissing text={`Treasury curve: ${live.err("treasury") ?? "no data"}`} />;
  const max = Math.max(...t.curve.map((c) => c.y), ff?.[1] ?? 0, 0.01);
  return (
    <div className="grid gap-2.5">
      <div className="s-tile flex-col !gap-1">
        <span className="s-kick">TREASURY PAR CURVE · {t.date}</span>
        <div className="mt-2 grid gap-1.5">
          {ff && (
            <div className="flex items-center gap-2 text-[12.5px]">
              <span className="w-14 text-slate-400">EFFR</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#1a1a1e]"><i className="block h-full rounded-full bg-[#f4b740]" style={{ width: `${(ff[1] / max) * 100}%` }} /></span>
              <span className="w-12 text-right tabular-nums">{ff[1].toFixed(2)}</span>
            </div>
          )}
          {t.curve.map((c) => (
            <div key={c.tenor} className="flex items-center gap-2 text-[12.5px]">
              <span className="w-14 text-slate-400">{c.tenor}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#1a1a1e]"><i className="block h-full rounded-full bg-[#7aa2ff]" style={{ width: `${(c.y / max) * 100}%` }} /></span>
              <span className="w-12 text-right tabular-nums">{c.y.toFixed(2)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const RED_RX = /(CPI|PPI|Non-Farm|Nonfarm|NFP|Employment|FOMC|Federal Funds|Fed Chair|Powell|PCE|GDP|Retail Sales)/i;

function CalendarView({ red }: { red: boolean }) {
  const live = useLive(["calendar"], 15 * 60_000);
  const ev = live.data<{ events: { ts: string; title: string; impact: string; forecast: string; previous: string }[] }>("calendar")?.events;
  if (live.loading && !ev) return <p className="text-sm text-slate-500">Loading the calendar…</p>;
  if (!ev) return <FeedMissing text={`Calendar: ${live.err("calendar") ?? "no data"}`} />;
  const list = red ? ev.filter((e) => e.impact === "High" && RED_RX.test(e.title)) : ev;
  if (!list.length) return <p className="text-sm text-slate-500">{red ? "No red-folder releases this week or next." : "No USD events listed."}</p>;
  return (
    <div className="grid gap-0">
      {red && <p className="mb-2 text-[12.5px] text-slate-400">A CPI, jobs or Fed release inside a session window caps that session&apos;s conviction at low.</p>}
      {list.map((e) => {
        const d = new Date(e.ts);
        const allDay = fmtTime(d) === "12:00 AM";
        return (
          <div key={e.ts + e.title} className="flex items-start gap-3 border-b border-slate-800 py-2.5 last:border-0">
            <span className="w-24 shrink-0 text-[12px] text-slate-400">{fmtDay(d)}<br />{allDay ? "All day" : `${fmtTime(d)} ET`}</span>
            <span className="min-w-0 flex-1">
              <b className={clsx("block text-sm", e.impact === "High" && "text-[#ff5fa8]")}>{e.title}</b>
              <span className="text-[12px] text-slate-500">{e.forecast ? `Forecast ${e.forecast}` : ""}{e.forecast && e.previous ? " · " : ""}{e.previous ? `Previous ${e.previous}` : ""}</span>
            </span>
            <span className={clsx("shrink-0 text-[11px] font-semibold", e.impact === "High" ? "text-[#ff5fa8]" : "text-[#f4b740]")}>{e.impact}</span>
          </div>
        );
      })}
    </div>
  );
}

function NewsView() {
  const live = useLive(["finnhub", "gdelt"], 5 * 60_000);
  const fin = live.data<{ items: { t: string; title: string; source: string; url: string }[] }>("finnhub");
  const gd = live.data<{ items: { t: string; title: string; source: string; url: string }[] }>("gdelt");
  const src = fin ?? gd;
  if (live.loading && !src) return <p className="text-sm text-slate-500">Loading headlines…</p>;
  if (!src) return <FeedMissing text={`News: ${live.err("finnhub") ?? ""} ${live.err("gdelt") ?? ""}`.trim() || "No headlines."} />;
  return (
    <div>
      <p className="mb-2 text-[12px] text-slate-500">Source: {fin ? "Finnhub" : "GDELT (link Finnhub for faster headlines)"}</p>
      {src.items.slice(0, 40).map((n) => (
        <a key={n.url + n.t} href={n.url} target="_blank" rel="noreferrer" className="block border-b border-slate-800 py-2.5 last:border-0 hover:text-white">
          <b className="block text-sm leading-snug">{n.title}</b>
          <span className="text-[12px] text-slate-500">{n.source} · {fmtDay(new Date(n.t))} {fmtTime(new Date(n.t))} ET</span>
        </a>
      ))}
    </div>
  );
}

function CustomFeedsView({ open }: { open: (code: string) => void }) {
  const [feeds, setFeeds] = useState<FeedStatus[] | null>(null);
  useEffect(() => {
    jfetch<{ feeds: FeedStatus[] }>("/api/vault/terminal/feeds").then((j) => setFeeds(j.feeds.filter((f) => f.provider === "custom"))).catch(() => setFeeds([]));
  }, []);
  const [sel, setSel] = useState<string | null>(null);
  const slug = sel ?? feeds?.[0]?.slug ?? "";
  const live = useLive(slug ? [slug] : [], 60_000);
  if (!feeds) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!feeds.length) return <FeedMissing text="No custom APIs yet. Add one in DATA → Custom APIs and its live response shows here." open={open} />;
  const d = live.data<{ json: unknown; text: string | null; url: string; bytes: number }>(slug);
  return (
    <div className="grid gap-2.5">
      <div className="flex flex-wrap gap-2">
        {feeds.map((f) => <button key={f.slug} className={clsx("s-chip", f.slug === slug ? "text-slate-100" : "text-slate-500")} onClick={() => setSel(f.slug)}>{f.label}</button>)}
      </div>
      {live.err(slug) && <span className="text-[12.5px] text-[#ff5fa8]">{live.err(slug)}</span>}
      {d && (
        <pre className="max-h-[60vh] overflow-auto rounded-2xl border border-slate-800 bg-[#101013] p-3 font-mono text-[12px] leading-relaxed text-slate-300">
          {d.json !== null ? JSON.stringify(d.json, null, 2).slice(0, 20000) : (d.text ?? "").slice(0, 20000)}
        </pre>
      )}
    </div>
  );
}

type Rec = { id: number; title?: string; name?: string; kind?: string; created_at: string; symbol?: string; timeframe?: string };

function RecordsView({ kind }: { kind: "entries" | "datasets" }) {
  const [items, setItems] = useState<Rec[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    jfetch<{ items: Rec[] }>(`/api/vault/r/${kind}?limit=25`).then((j) => setItems(j.items)).catch((e) => setErr(e.message));
  }, [kind]);
  if (err) return <p className="text-sm text-[#ff5fa8]">{err}</p>;
  if (!items) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!items.length) return <p className="text-sm text-slate-500">{kind === "entries" ? "No journal entries yet." : "No datasets yet."}</p>;
  return (
    <div>
      <p className="mb-2 text-[12px] text-slate-500">{kind === "entries" ? "Latest journal entries from your vault." : "Datasets registered in your vault."}</p>
      {items.map((r) => (
        <div key={r.id} className="flex items-baseline justify-between gap-3 border-b border-slate-800 py-2.5 last:border-0">
          <span className="min-w-0">
            <b className="block truncate text-sm">{r.title ?? r.name ?? `#${r.id}`}</b>
            <span className="text-[12px] text-slate-500">{[r.kind, r.symbol, r.timeframe].filter(Boolean).join(" · ")}</span>
          </span>
          <span className="shrink-0 text-[12px] text-slate-500">{fmtDay(new Date(r.created_at))}</span>
        </div>
      ))}
    </div>
  );
}

function GuideView({ open }: { open: (code: string) => void }) {
  const rows: [string, string][] = [
    ["Boards", "1) Desk, 2) Tape, 3) Market and 4) Study across the top each open with their own four functions."],
    ["Panels", "Show 1, 2 or 4 panels side by side. On a phone, pick the panel with the chips under the top bar."],
    ["Functions", "Type a mnemonic (BIAS, CLK, GEX…) or its number in a panel's command line and press <GO> or Enter."],
    ["95 / 97", "95 expands the panel to the whole screen (Esc restores). 97 or MENU lists every function."],
    ["DATA", "Link live feeds: free ones (Treasury, fed funds, stress, calendar, news, delayed quotes) work at once; add keys for FRED, Finnhub, Tradier, Polygon, Claude or Gemini, or any custom HTTPS API."],
    ["NQ / ES", "Switch every panel at the top, or one panel with its own selector. Typing NQ or ES works too."],
    ["Your layout", "Each board remembers its panels and instruments on this device."],
  ];
  return (
    <div className="grid gap-2">
      {rows.map(([k, v]) => (
        <div key={k} className="s-tile flex-col !gap-0.5">
          <b className="text-sm">{k}</b>
          <span className="text-[12.5px] text-slate-400">{v}</span>
        </div>
      ))}
      <button className="s-btn self-start" onClick={() => open("MENU")}>Open the menu</button>
    </div>
  );
}

function Pending({ fn, open }: { fn: TermFn; open: (code: string) => void }) {
  const needs = (fn.needs ?? []).map((id) => CONNECTIONS.find((c) => c.id === id)?.name).filter(Boolean);
  return (
    <div className="s-tile flex-col !gap-2">
      <div className="s-kick flex w-full justify-between"><span><b>{fn.n})</b>{fn.code}</span><span className="text-[#7aa2ff]">COMING SOON</span></div>
      <div className="text-2xl font-bold tracking-[-0.02em]">{fn.name}</div>
      <p className="text-[13px] leading-relaxed text-slate-400">{fn.desc}</p>
      {needs.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {needs.map((n) => <span key={n} className="s-chip !py-1 text-xs text-slate-400">needs {n}</span>)}
        </div>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {needs.length > 0 && <button className="s-btn pri" onClick={() => open("DATA")}>Data connections</button>}
        <button className="s-btn" onClick={() => open("MENU")}>Menu</button>
      </div>
    </div>
  );
}
