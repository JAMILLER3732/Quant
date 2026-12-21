"use client";

// Desk functions carried over from the first Terminal: the menu, session
// clock, session bias, data connections, calendars, news, custom feeds, vault
// records and the guide. Their logic is unchanged; only the shell around them moved.

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { FUNCTIONS, GROUP_ORDER } from "@/lib/terminal/functions";
import { providerById, type FeedStatus } from "@/lib/terminal/providers";
import { macroSignals, scoreOf, type Pt } from "@/lib/terminal/signals";
import { NAMES, ORDER, current, fmtDay, fmtIn, fmtTime, type SessionKey } from "@/lib/terminal/sessions";
import { jfetch, useLive, type Sym } from "../kit";

const lastOf = (pts?: Pt[] | null) => (pts && pts.length ? pts[pts.length - 1] : null);
const fmtN = (n: number, d = 2) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const NEED_NAME: Record<string, string> = { ofr: "OFR stress", treasury: "Treasury yields", effr: "fed funds (EFFR)", prices: "bars", options: "options (Tradier or LSE)" };

export function MenuView({ open }: { open: (code: string) => void }) {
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
                <span className="ml-auto hidden truncate pl-2 text-[11px] text-slate-500 sm:inline">{f.tabs ? `${f.tabs.length} tabs` : ""}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const STATE_LABEL = { upcoming: "Upcoming", open: "Open", closed: "Closed" } as const;

export function ClockView({ now }: { now: Date | null }) {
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

export function BiasView({ sym, tab, now, open }: { sym: Sym; tab: number; now: Date | null; open: (code: string) => void }) {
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
              <span className="shrink-0 text-xs text-slate-500">needs {NEED_NAME[need]}</span>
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

export function DataView() {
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

export function FeedMissing({ text, open }: { text: string; open?: (code: string) => void }) {
  return (
    <div className="s-tile flex-col !gap-2">
      <span className="text-[13px] text-slate-400">{text}</span>
      {open && <button className="s-btn self-start !h-9 !text-[13px]" onClick={() => open("DATA")}>Data connections</button>}
    </div>
  );
}

export function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bull" | "bear" }) {
  return (
    <div className="s-tile flex-col !gap-0.5 !min-h-0">
      <span className="s-kick">{label}</span>
      <span className={clsx("text-[24px] font-bold tracking-[-0.02em] tabular-nums", tone === "bull" && "text-[#4fe3f0]", tone === "bear" && "text-[#ff5fa8]")}>{value}</span>
      {sub && <span className="text-[12px] text-slate-400">{sub}</span>}
    </div>
  );
}

export function bpCh(pts: Pt[] | null | undefined, n = 1) {
  if (!pts || pts.length <= n) return null;
  return Math.round((pts[pts.length - 1][1] - pts[pts.length - 1 - n][1]) * 100);
}

export function MacroView() {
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
        {y ? <Tile label="2-year" value={`${y[1].toFixed(2)}%`} sub={`${d1 !== null ? `${d1 >= 0 ? "+" : ""}${d1} bp · ` : ""}${y[0]}`} tone={d1 !== null && d1 <= -5 ? "bull" : d1 !== null && d1 >= 5 ? "bear" : undefined} /> : <FeedMissing text={`2-year: ${live.err("treasury") ?? "no data"}`} />}
        {f ? <Tile label="Fed funds (EFFR)" value={`${f[1].toFixed(2)}%`} sub={f[0]} /> : <FeedMissing text={`EFFR: ${live.err("effr") ?? "no data"}`} />}
        {y && f ? <Tile label="Policy gap" value={`${((y[1] - f[1]) * 100).toFixed(0)} bp`} sub="2-year minus fed funds" /> : null}
        {s ? <Tile label="OFR stress" value={s[1].toFixed(2)} sub={`${fsiCh !== null ? `${fsiCh >= 0 ? "+" : ""}${fsiCh.toFixed(2)} over 5 · ` : ""}${s[0]}`} tone={fsiCh !== null && fsiCh <= -0.05 ? "bull" : fsiCh !== null && fsiCh >= 0.05 ? "bear" : undefined} /> : <FeedMissing text={`Stress: ${live.err("ofr") ?? "no data"}`} />}
      </div>
      {fr ? (
        <div className="grid grid-cols-2 gap-2.5">
          {Object.entries(fr).map(([id, x]) => { const p = lastOf(x.pts); return p ? <Tile key={id} label={x.label} value={fmtN(p[1])} sub={p[0]} /> : null; })}
        </div>
      ) : (
        <FeedMissing text="Link FRED for VIX, the 10-year, 2s10s, the dollar index and credit spreads." />
      )}
    </div>
  );
}

export function EconView() {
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

export const RED_RX = /(CPI|PPI|Non-Farm|Nonfarm|NFP|Employment|FOMC|Federal Funds|Fed Chair|Powell|PCE|GDP|Retail Sales)/i;

export function CalendarView({ red }: { red: boolean }) {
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

export function NewsView() {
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

export function CustomFeedsView({ open }: { open: (code: string) => void }) {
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

export function RecordsView({ kind }: { kind: "entries" | "datasets" }) {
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

export function GuideView({ open }: { open: (code: string) => void }) {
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

