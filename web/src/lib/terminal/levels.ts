// The levels book (LVLS), following the rules in Morphe's guide as far as
// intraday bars allow. Morphe scores 2-pt bins from a one-second tape and a
// pre-session catalogue; here the same families are built from bar volume at
// price, so "persistence" is a bin's volume against the profile's median.
// Distances are in NQ points and scale to ES by price (ES ≈ ×0.25).

import * as q from "./quant";
import type { Bar } from "./quant";

export type Family = "tape" | "multi-day" | "today" | "turn";
export type BookLevel = {
  price: number; side: "above" | "below"; dist: number; families: Family[]; score: number; reach: number; rank: number;
  grade: "A+" | "A" | "B" | "C"; state: "seated" | "spent" | "used" | "chopped" | "broken" | "near turn" | "low reach" | "out of range" | "weak";
  pers: number; stab: number; tests: number; why: string[]; prior: boolean; stop: number; target: number;
};
export type Cluster = { price: number; dist: number; pers: number; stab: number; stop: number; target: number };
export type PlanLevel = { price: number; kind: "resistance" | "support"; dist: number; reach: number; status: "waiting" | "touched" | "held" | "broke"; best: number | null };

const scaleOf = (price: number) => price / 21000;

function profileNodes(b: Bar[], step: number, smooth: number) {
  const p = q.profile(b, step);
  if (!p) return { nodes: [] as { price: number; pers: number }[], med: 0 };
  const s = p.vols.map((_, i) => q.mean(p.vols.slice(Math.max(0, i - smooth), i + smooth + 1)));
  const med = q.median(s.filter((v) => v > 0)) || 1;
  const nodes: { price: number; pers: number }[] = [];
  for (let i = 1; i < s.length - 1; i++) if (s[i] >= s[i - 1] && s[i] > s[i + 1]) nodes.push({ price: p.prices[i] + step / 2, pers: s[i] / med });
  return { nodes, med };
}

/** Multi-day walls: nodes with persistence ≥ 2.5× the median, on the 5-, 10- and 20-session horizons. */
export function multiDayWalls(days: { day: string; bars: Bar[] }[], step: number) {
  const hz = (n: number) => {
    const ds = days.slice(-n - 1, -1);
    // recency weighting for the 5-session layer: newer sessions count more
    const bars = ds.flatMap((d, k) => (n === 5 ? d.bars.map((x) => ({ ...x, v: x.v * (1 + k / ds.length) })) : d.bars));
    return profileNodes(bars, step, 1).nodes.filter((x) => x.pers >= 2.5);
  };
  return { h5: hz(5), h10: hz(10), h20: hz(20), h40: hz(40) };
}

export function levelBook(bars: Bar[], sym: string, now = bars[bars.length - 1]?.t ?? Date.now()) {
  const days = q.byDay(bars);
  const empty = { book: [] as BookLevel[], primary: null as BookLevel | null, clusters: [] as Cluster[], plan: [] as PlanLevel[], side: [] as { price: number; dist: number; pers: number; side: string }[], anchors: [] as q.Level[], candidates: [] as BookLevel[] };
  if (days.length < 3) return empty;
  const last = bars[bars.length - 1].c;
  const k = scaleOf(last);
  const step = Math.max(0.25, Math.round(2 * k * 4) / 4); // 2-pt bins on NQ
  const tol = 6 * k, born = [15 * k, 520 * k];
  const today = days[days.length - 1].bars;
  const prior = days.slice(0, -1);
  const r = q.logret(q.closes(bars.slice(-240)));
  const sigma = q.stdev(r) * last; // points per bar
  const barMin = Math.max(1, Math.round((bars[bars.length - 1].t - bars[bars.length - 2].t) / 60000));
  const etNow = q.et(now);
  const minsLeft = Math.max(30, (etNow.min < 960 ? 960 : 960 + 1440) - etNow.min);

  // evidence families
  type Ev = { price: number; fam: Family; s: number; pers: number; prior: boolean };
  const ev: Ev[] = [];
  const tape = profileNodes(today, step, 0).nodes.filter((x) => x.pers >= 1.5);
  for (const n of tape) ev.push({ price: n.price, fam: "tape", s: Math.min(40, 10 * n.pers), pers: n.pers, prior: false });
  const walls = multiDayWalls(prior, step);
  const agree = <A extends { price: number }>(a: A[], b: { price: number }[]) => a.filter((x) => b.some((y) => Math.abs(y.price - x.price) <= tol));
  for (const n of walls.h5) ev.push({ price: n.price, fam: "multi-day", s: Math.min(45, 12 * n.pers), pers: n.pers, prior: true });
  for (const n of agree(walls.h10, walls.h20)) ev.push({ price: n.price, fam: "multi-day", s: 20, pers: n.pers, prior: true });
  for (const n of walls.h40.filter((x) => ![...walls.h5, ...walls.h10, ...walls.h20].some((y) => Math.abs(y.price - x.price) <= tol))) ev.push({ price: n.price, fam: "multi-day", s: 12, pers: n.pers, prior: true });
  // today's structure: nodes that hold at all three smoothing scales
  const sc = [0, 2, 5].map((s) => profileNodes(today, step, s).nodes);
  for (const n of sc[0].filter((x) => sc[1].some((y) => Math.abs(y.price - x.price) <= tol) && sc[2].some((y) => Math.abs(y.price - x.price) <= tol))) ev.push({ price: n.price, fam: "today", s: 18, pers: n.pers, prior: false });
  // turn prints: today's confirmed turns at Wave 10
  for (const t of q.waves(today, 10).turns) ev.push({ price: t.price, fam: "turn", s: 12, pers: 1, prior: false });
  const anchors = q.dailyLevels(bars).filter((l) => ["prior", "overnight", "open"].includes(l.kind));

  // merge evidence within 6 pt to one level at its weighted centre
  const sorted = ev.filter((e) => Number.isFinite(e.price)).sort((a, b) => a.price - b.price);
  const groups: Ev[][] = [];
  for (const e of sorted) {
    const g = groups[groups.length - 1];
    if (g && e.price - g[g.length - 1].price <= tol) g.push(e); else groups.push([e]);
  }
  const cands: BookLevel[] = groups.map((g) => {
    const w = q.sum(g.map((e) => e.s));
    const price = Math.round((q.sum(g.map((e) => e.price * e.s)) / w) / step) * step;
    const fams = [...new Set(g.map((e) => e.fam))];
    const mult = fams.length >= 3 ? 1.8 : fams.length === 2 ? 1.4 : 1;
    const anchorHit = anchors.filter((a) => Math.abs(a.price - price) <= tol);
    const score = Math.min(100, w * mult + anchorHit.length * 4);
    const dist = price - last;
    const reach = q.firstPassage(Math.abs(dist), sigma, minsLeft / barMin);
    const pers = Math.max(...g.map((e) => e.pers));
    // what price did at it today
    let tests = 0, flips = 0, side0: number | null = null, used = false, broken = false, beyondSince: number | null = null;
    for (let i = 0; i < today.length; i++) {
      const x = today[i];
      const touch = x.l <= price + 1e-9 && x.h >= price - 1e-9;
      if (touch) { tests += x.h - price > 10 * k && price - x.l > 10 * k ? 2 : 1; }
      const s = Math.sign(x.c - price);
      if (side0 !== null && s && s !== side0) flips++;
      if (s) side0 = s;
      if (touch && i + 1 < today.length) {
        const after = today.slice(i + 1, i + 13);
        const from = x.o >= price ? 1 : -1;
        if (after.some((y) => (from > 0 ? y.h - price >= 15 * k : price - y.l >= 15 * k)) && !after.some((y) => (from > 0 ? price - y.l > 6 * k : y.h - price > 6 * k))) used = true;
      }
      const through = dist > 0 ? x.c - price : price - x.c; // past the level from where price was when it was set
      if (through > 20 * k) { beyondSince ??= x.t; if (x.t - beyondSince >= 300_000) broken = true; } else if (through <= 6 * k) beyondSince = null;
    }
    const turns = q.waves(today, 10).turns;
    const nearTurn = turns.length > 0 && Math.abs(turns[turns.length - 1].price - price) <= 4 * k && today.length - turns[turns.length - 1].i < 12;
    const onlyToday = g.every((e) => !e.prior);
    let state: BookLevel["state"] = "seated";
    if (Math.abs(dist) < born[0] || Math.abs(dist) > born[1]) state = "out of range";
    else if (broken) state = "broken";
    else if (tests >= 3) state = "spent";
    else if (used) state = "used";
    else if (flips >= 2) state = "chopped";
    else if (nearTurn) state = "near turn";
    else if (reach < 0.35) state = "low reach";
    else if (score < (onlyToday ? 50 : 40)) state = "weak";
    const rank = score * reach * (Math.abs(dist) <= 40 * k ? 0.82 : 1) * (0.5 + score / 100);
    const why = [
      ...fams.map((f) => ({ tape: "tape node (persistent traded size)", "multi-day": "multi-day wall", today: "today's structure at all three scales", turn: "a turn printed here today" })[f]),
      ...anchorHit.map((a) => `coincides with ${a.label.toLowerCase()}`),
    ];
    const above = dist > 0;
    return {
      price, side: above ? "above" : "below", dist, families: fams, score, reach, rank, pers, stab: Math.min(1, sc.filter((s) => s.some((y) => Math.abs(y.price - price) <= tol)).length / 3), tests, why, prior: g.some((e) => e.prior),
      grade: score >= 75 ? "A+" : score >= 60 ? "A" : score >= 45 ? "B" : "C", state,
      stop: above ? price + 15 * k : price - 15 * k, target: above ? price - 20 * k : price + 20 * k,
    } as BookLevel;
  });

  // two seats a side, at least 50 pt apart
  const book: BookLevel[] = [];
  for (const side of ["above", "below"] as const) {
    const pool = cands.filter((c) => c.side === side && c.state === "seated").sort((a, b) => b.rank - a.rank);
    for (const c of pool) {
      if (book.filter((x) => x.side === side).length >= 2) break;
      if (book.every((x) => x.side !== side || Math.abs(x.price - c.price) >= 50 * k)) book.push(c);
    }
  }
  book.sort((a, b) => b.price - a.price);
  const primary = book.filter((b) => b.score >= 50 && b.prior && b.reach >= 0.5).sort((a, b) => b.rank - a.rank)[0] ?? null;

  // clusters: walls seen on all three horizons, up to six, nearest first
  const clusters: Cluster[] = walls.h5
    .filter((x) => walls.h10.some((y) => Math.abs(y.price - x.price) <= tol) && walls.h20.some((y) => Math.abs(y.price - x.price) <= tol))
    .map((x) => ({ price: x.price, dist: x.price - last, pers: x.pers, stab: 1, stop: x.price > last ? x.price + 15 * k : x.price - 15 * k, target: x.price > last ? x.price - 20 * k : x.price + 20 * k }))
    .sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist)).slice(0, 6);

  // New York plan, written at 09:25 ET: up to four multi-day walls ≥ 15 pt from price, untraded since 18:00, ≥ 10 pt apart
  const at925 = today.filter((x) => q.et(x.t).min <= 565 || q.et(x.t).min >= 18 * 60);
  const plan: PlanLevel[] = [];
  if (at925.length && (q.et(now).min >= 565 && q.et(now).min < 18 * 60)) {
    const p0 = at925[at925.length - 1].c;
    const hiOn = Math.max(...at925.map((x) => x.h)), loOn = Math.min(...at925.map((x) => x.l));
    const pool = [...walls.h5, ...agree(walls.h10, walls.h20)]
      .filter((w) => Math.abs(w.price - p0) >= 15 * k && (w.price > hiOn || w.price < loOn))
      .sort((a, b) => Math.abs(a.price - p0) - Math.abs(b.price - p0));
    for (const side of [1, -1]) {
      for (const w of pool.filter((x) => Math.sign(x.price - p0) === side)) {
        if (plan.length >= 4 || plan.filter((x) => Math.sign(x.price - p0) === side).length >= 2) break;
        if (plan.some((x) => Math.abs(x.price - w.price) < 10 * k)) continue;
        plan.push({ price: w.price, kind: side > 0 ? "resistance" : "support", dist: w.price - last, reach: q.firstPassage(Math.abs(w.price - p0), sigma, 390 / barMin), status: "waiting", best: null });
      }
    }
    const ny = today.filter((x) => q.et(x.t).min >= 565 && q.et(x.t).min < 18 * 60);
    for (const pl of plan) {
      const i = ny.findIndex((x) => x.l <= pl.price && x.h >= pl.price);
      if (i < 0) continue;
      pl.status = "touched";
      const after = ny.slice(i + 1);
      const fav = (y: Bar) => (pl.kind === "resistance" ? pl.price - y.l : y.h - pl.price);
      const adv = (y: Bar) => (pl.kind === "resistance" ? y.h - pl.price : pl.price - y.l);
      for (const y of after) { if (adv(y) >= 15 * k) { pl.status = "broke"; break; } if (fav(y) >= 20 * k) { pl.status = "held"; break; } }
      const win = after.filter((y) => y.t - ny[i].t <= 30 * 60000);
      pl.best = win.length ? Math.max(...win.map(fav)) : null;
    }
  }

  // side list: up to three nodes a side from today's profile, 15–150 pt away, that do not hold at every scale
  const side = sc[0]
    .filter((n) => Math.abs(n.price - last) >= 15 * k && Math.abs(n.price - last) <= 150 * k && !(sc[1].some((y) => Math.abs(y.price - n.price) <= tol) && sc[2].some((y) => Math.abs(y.price - n.price) <= tol)))
    .map((n) => ({ price: n.price, dist: n.price - last, pers: n.pers, side: n.price > last ? "above" : "below" }))
    .sort((a, b) => b.pers - a.pers);
  const sideList = [...side.filter((s) => s.side === "above").slice(0, 3), ...side.filter((s) => s.side === "below").slice(0, 3)].sort((a, b) => b.price - a.price);

  return { book, primary, clusters, plan, side: sideList, anchors, candidates: cands.sort((a, b) => b.rank - a.rank) };
}
