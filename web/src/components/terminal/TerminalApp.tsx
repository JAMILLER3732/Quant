"use client";

// The Terminal shell: numbered boards, 1 / 2 / 4 panels, a command line per
// panel. How many panels show at once follows the window: four on a wide
// screen, two on a laptop or tablet, one on a phone (the others stay on the
// board and are picked from the chips). Every function's view sizes itself to
// its own panel, so a panel reads the same alone on a phone or in a 2 × 2 grid.

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { BOARDS, FUNCTIONS, findFn } from "@/lib/terminal/functions";
import { ORDER, NAMES, current, fmtTime } from "@/lib/terminal/sessions";
import { DeskCtx, PanelBoundary, fmtN, jfetch, useBars, useNow, type Desk, type Sym } from "./kit";
import { PHONE } from "@/lib/vault/client";
import { FnView } from "./views";

type PanelState = { fn: string; sym: Sym; tab: number };
type BoardState = { panels: PanelState[] };
type State = { board: number; count: 1 | 2 | 4; active: number; boards: BoardState[] };

const STORE = "terminal-v1";
const SRC = "terminal-src";
const initial = (): State => ({
  board: 0,
  count: 4,
  active: 0,
  boards: BOARDS.map((b) => ({ panels: b.panels.map((fn) => ({ fn, sym: "NQ" as Sym, tab: 0 })) })),
});

/** The most panels the window can show readably; 0 until the browser has been
 * measured, so a phone never loads the three panels it will not show. */
function useFit() {
  return useSyncExternalStore(
    (cb) => { window.addEventListener("resize", cb); return () => window.removeEventListener("resize", cb); },
    (): 0 | 1 | 2 | 4 => (window.matchMedia(PHONE).matches ? 1 : window.innerWidth <= 1100 ? 2 : 4),
    () => 0 as const
  );
}

export default function TerminalApp({ user }: { user: string }) {
  const [st, setSt] = useState<State>(initial);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [src, setSrcState] = useState("yahoo");
  const [canEdit, setCanEdit] = useState(false);
  const loaded = useRef(false);
  const fit = useFit();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw) as State;
        if (Array.isArray(s.boards) && s.boards.length === BOARDS.length) {
          // keep saved layouts, but drop functions that no longer exist
          s.boards = s.boards.map((b, bi) => ({ panels: b.panels.map((p, pi) => (findFn(p.fn) ? p : { ...p, fn: BOARDS[bi].panels[pi], tab: 0 })) }));
          // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
          setSt({ ...initial(), ...s });
        }
      }
      const s2 = localStorage.getItem(SRC);
      if (s2) setSrcState(s2);
    } catch {
      /* ignore */
    }
    loaded.current = true;
    jfetch<{ canEdit: boolean }>("/api/vault/terminal/feeds").then((j) => setCanEdit(j.canEdit)).catch(() => {});
  }, []);
  useEffect(() => {
    if (loaded.current) localStorage.setItem(STORE, JSON.stringify(st));
  }, [st]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(null);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  // A save or delete that fails inside a view says so instead of doing nothing.
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const h = (e: PromiseRejectionEvent) => {
      if (!(e.reason instanceof Error)) return;
      setProblem(e.reason.message);
      clearTimeout(t);
      t = setTimeout(() => setProblem(null), 6000);
    };
    window.addEventListener("unhandledrejection", h);
    return () => { clearTimeout(t); window.removeEventListener("unhandledrejection", h); };
  }, []);

  const board = st.boards[st.board];
  const setPanel = (i: number, p: Partial<PanelState>) =>
    setSt((s) => {
      const boards = s.boards.map((b, bi) => (bi !== s.board ? b : { panels: b.panels.map((x, pi) => (pi === i ? { ...x, ...p } : x)) }));
      return { ...s, boards, active: i };
    });
  const setAllSym = (sym: Sym) => setSt((s) => ({ ...s, boards: s.boards.map((b) => ({ panels: b.panels.map((p) => ({ ...p, sym })) })) }));
  const sym = board.panels[st.active]?.sym ?? "NQ";
  // Clocks here show minutes: ticking every second would redraw every chart for nothing.
  const now = useNow(10_000);

  // what fits: the chosen count, capped by the window
  const eff = Math.min(st.count, fit) as 0 | 1 | 2 | 4;
  const shown = useMemo(() => {
    if (eff === 0) return [];
    if (expanded !== null) return [expanded];
    if (eff === 1) return [st.active];
    if (eff === 2) return st.count === 4 ? (st.active < 2 ? [0, 1] : [2, 3]) : [0, 1];
    return [0, 1, 2, 3];
  }, [expanded, eff, st.active, st.count]);
  const hidden = fit !== 0 && expanded === null && shown.length < Math.min(st.count === 1 ? 1 : 4, board.panels.length) || fit === 1;

  const desk: Desk = useMemo(
    () => ({
      src,
      setSrc: (s: string) => { setSrcState(s); localStorage.setItem(SRC, s); },
      canEdit,
      user,
      open: (code: string) => setPanel(st.active, { fn: code, tab: 0 }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setPanel is recreated each render but only reads setSt
    [src, canEdit, user, st.active, st.board]
  );
  const goBoard = (i: number) => { setExpanded(null); setSt((s) => ({ ...s, board: i, active: 0 })); };

  return (
    <DeskCtx.Provider value={desk}>
      <div className="site-body fixed inset-0 flex flex-col text-slate-100">
        {/* top bar: one row, scrolls sideways on narrow screens rather than wrapping.
            On a phone held sideways the panel chips share this row. */}
        <div className="t-top">
        <header className="t-head flex items-center gap-2 overflow-x-auto px-3 pt-2.5 pb-2.5">
          <Link href="/vault" className="s-round t-phone shrink-0" title="Back to the vault" aria-label="Back to the vault">⌂</Link>
          <Link href="/vault/terminal" className="s-pill light t-desktop shrink-0" aria-label="Terminal">
            <b>TERMINAL</b>
            <span className="dot" />
          </Link>
          <div className="s-seg shrink-0" role="group" aria-label="Instrument">
            {(["NQ", "ES"] as Sym[]).map((x) => (
              <button key={x} className={clsx("t-segbtn", sym === x && "on")} onClick={() => setAllSym(x)}>{x}</button>
            ))}
          </div>
          <Quote sym={sym} />
          <nav className="s-seg t-boards shrink-0" aria-label="Boards">
            {BOARDS.map((b, i) => (
              <button key={b.id} className={clsx("t-segbtn", st.board === i && "on")} onClick={() => goBoard(i)}>
                <span className="text-slate-500">{i + 1})</span> {b.label}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div className="s-seg t-count" role="group" aria-label="Panels">
              {([1, 2, 4] as const).map((n) => (
                <button key={n} className={clsx("t-segbtn", n === 4 && "t-count4", st.count === n && "on")} onClick={() => { setExpanded(null); setSt((s) => ({ ...s, count: n })); }} title={`${n} panel${n > 1 ? "s" : ""}`}>
                  {n}
                </button>
              ))}
            </div>
            <button className="s-round" title="Data connections (DATA)" aria-label="Data connections" onClick={() => setPanel(st.active, { fn: "DATA", tab: 0 })}>{"⛓\uFE0E"}</button>
            <Link href="/vault" className="s-round t-desktop" title="Back to the vault" aria-label="Back to the vault">⌂</Link>
          </div>
        </header>

        {/* when the window holds fewer panels than the board has, pick which one shows */}
        {hidden && (
          <div className="t-phonepick px-3 pb-2">
            {board.panels.map((p, i) => (
              <button key={i} className={clsx("s-chip shrink-0 !py-1 text-[12.5px]", st.active === i ? "text-slate-100" : "text-slate-500")} onClick={() => { setExpanded(null); setSt((s) => ({ ...s, active: i })); }}>
                {i + 1} · {p.fn}
              </button>
            ))}
          </div>
        )}
        </div>
        {problem && <div role="alert" className="mx-3 mb-2 rounded-xl border border-[#ff5fa8]/50 bg-[#ff5fa8]/10 px-3 py-2 text-[13px] text-[#ff5fa8]">{problem}</div>}

        <main className={clsx("t-grid min-h-0 flex-1 px-3", `t-n${shown.length}`)}>
          {shown.map((i) => (
            <Panel
              key={`${st.board}-${i}`}
              idx={i}
              state={board.panels[i]}
              active={st.active === i}
              expanded={expanded === i}
              onFocus={() => st.active !== i && setSt((s) => ({ ...s, active: i }))}
              onChange={(p) => setPanel(i, p)}
              onExpand={() => setExpanded((e) => (e === i ? null : i))}
              now={now}
            />
          ))}
        </main>

        <footer className="t-status flex items-center gap-4 px-4 py-1.5 font-mono text-[11px] text-slate-500">
          <span>{sym} · {BOARDS[st.board].label.toUpperCase()} · panel {st.active + 1} · {board.panels[st.active]?.fn}</span>
          {now && (
            <span className="hidden gap-3 lg:flex">
              {ORDER.map((k) => {
                const c = current(k, now);
                return <span key={k}>{NAMES[k]} <b className={c.state === "open" ? "text-[#41d17d]" : "text-slate-400"}>{c.state}</b></span>;
              })}
            </span>
          )}
          <span className="hidden md:inline">bars: {src === "yahoo" ? "market feed (LSE or Yahoo)" : "vault dataset"}</span>
          <span className="ml-auto hidden sm:inline">{user}</span>
          <span className="text-slate-300">{now ? `${fmtTime(now)} ET` : ""}</span>
        </footer>

        {/* phone tab bar: boards and the menu */}
        <nav className="s-tabbar t-tabbar" aria-label="Boards">
          {BOARDS.map((b, i) => (
            <a key={b.id} href="#" className={clsx(st.board === i && "on")} onClick={(e) => { e.preventDefault(); goBoard(i); }}>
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
    </DeskCtx.Provider>
  );
}

function Quote({ sym }: { sym: Sym }) {
  const q = useBars(sym, "5m", "5d");
  const m = q.data?.meta;
  if (!m || !Number.isFinite(m.last)) return null;
  const ch = m.last - m.prev;
  return (
    <span className="s-pill t-quote" title={`${q.data?.source ?? ""}`}>
      <b className="tabular-nums text-[#f4b740]">{fmtN(m.last)}</b>
      {Number.isFinite(ch) && <span className={clsx("tabular-nums", ch >= 0 ? "text-[#4fe3f0]" : "text-[#ff5fa8]")}>{ch >= 0 ? "+" : ""}{fmtN(ch)}</span>}
    </span>
  );
}

/* ---------------- panel ---------------- */
function Panel({ idx, state, active, expanded, onFocus, onChange, onExpand, now }: {
  idx: number; state: PanelState; active: boolean; expanded: boolean;
  onFocus: () => void; onChange: (p: Partial<PanelState>) => void; onExpand: () => void; now: Date | null;
}) {
  const fn = findFn(state.fn) ?? FUNCTIONS.find((f) => f.code === "MENU")!;
  const [cmd, setCmd] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const go = (q: string) => {
    const s = q.trim().toUpperCase();
    if (!s) return;
    if (s === "95") { setCmd(""); return onExpand(); }
    if (s === "97") { setCmd(""); onChange({ fn: "MENU", tab: 0 }); return; }
    if (s === "NQ" || s === "ES") { onChange({ sym: s }); setCmd(""); return; }
    const f = findFn(s);
    if (!f) { setErr(`Unknown function "${q.trim()}". Type MENU or 97 for the list.`); return; }
    setErr(null);
    setCmd("");
    onChange({ fn: f.code, tab: 0 });
  };

  return (
    <section className={clsx("t-panel", active && "on")} onMouseDown={onFocus} onFocusCapture={onFocus} aria-label={`Panel ${idx + 1}: ${fn.name}`}>
      <form className="t-phead" onSubmit={(e) => { e.preventDefault(); go(cmd); }}>
        <button type="button" className="t-icon" title="Main menu (97)" onClick={() => onChange({ fn: "MENU", tab: 0 })} aria-label="Main menu">≡</button>
        <select className="t-select" value={state.sym} onChange={(e) => onChange({ sym: e.target.value as Sym })} aria-label="Instrument">
          <option value="NQ">NQ</option>
          <option value="ES">ES</option>
        </select>
        <span className="t-code" title={`${fn.n}) ${fn.name}`}>{fn.code}</span>
        <input
          className="t-cmd"
          value={cmd}
          onChange={(e) => { setCmd(e.target.value); setErr(null); }}
          placeholder={fn.name}
          aria-label="Function command"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
        />
        <button type="submit" className="t-go">GO</button>
        <button type="button" className="t-icon" title={expanded ? "Restore (Esc)" : "Expand (95)"} onClick={onExpand} aria-label="Expand or restore">{expanded ? "⤡" : "⤢"}</button>
      </form>
      {err && <div className="mx-2.5 mb-1.5 text-xs text-[#ff5fa8]">{err}</div>}
      {fn.tabs && (
        <div className="t-tabs" role="tablist">
          {fn.tabs.map((t, i) => (
            <button key={t} role="tab" aria-selected={state.tab === i} className={clsx("t-tab", state.tab === i && "on")} onClick={() => onChange({ tab: i })}>
              <span className="text-slate-500">{i + 1})</span> {t}
            </button>
          ))}
        </div>
      )}
      <div className="t-body">
        <PanelBoundary resetKey={`${fn.code}-${state.tab}-${state.sym}`}>
          <FnView code={fn.code} vp={{ sym: state.sym, tab: Math.min(state.tab, (fn.tabs?.length ?? 1) - 1), now, setTab: (t) => onChange({ tab: t }) }} />
        </PanelBoundary>
      </div>
    </section>
  );
}
