// Run: node --experimental-strip-types src/lib/terminal/quant.test.mjs
import assert from "node:assert/strict";
import * as q from "./quant.ts";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// basics
near(q.mean([1, 2, 3]), 2, 1e-12, "mean");
near(q.quantile([1, 2, 3, 4, 5], 0.5), 3, 1e-12, "median");
assert.deepEqual(q.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
const r = q.rsi([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], 14);
assert.equal(r[r.length - 1], 100);

// random walk: Hurst near .5, VR near 1, runs near 0
const g = q.rng(1);
const rw = Array.from({ length: 4000 }, () => (g() - 0.5));
near(q.hurst(rw), 0.55, 0.12, "hurst of noise");
near(q.varianceRatio(rw, 10), 1, 0.15, "variance ratio");
near(q.runsZ(rw), 0, 3, "runs z");
near(q.dfa(rw), 0.5, 0.12, "dfa");
near(q.permEntropy(rw), 1, 0.02, "perm entropy");
near(q.lempelZiv(rw), 1, 0.2, "lz");

// trend: DFA well above .5 for a cumulated series' increments of a trending walk
const tr = []; let c = 0; for (let i = 0; i < 2000; i++) { c += (g() - 0.5) + 0.2; tr.push(c); }
const k = q.kalmanTrend(tr);
near(k.slope[k.slope.length - 1], 0.2, 0.1, "kalman slope");

// OU: half-life recovered
const ou = []; let x = 0; const b = Math.exp(-Math.log(2) / 10);
for (let i = 0; i < 5000; i++) { x = b * x + (g() - 0.5); ou.push(100 + x); }
near(q.ouFit(ou).halfLife, 10, 2.5, "ou half-life");

// cycle
const cyc = Array.from({ length: 240 }, (_, i) => Math.sin((2 * Math.PI * i) / 24));
assert.equal(q.dominantCycle(cyc).period, 24);

// fractal dim of a straight line ~1
near(q.fractalDim(Array.from({ length: 200 }, (_, i) => i)), 1, 0.05, "higuchi line");

// profile
const bars = [{ t: 0, o: 10, h: 12, l: 10, c: 11, v: 30 }, { t: 1, o: 11, h: 11, l: 11, c: 11, v: 100 }];
const p = q.profile(bars, 1);
assert.equal(p.poc, 11);
assert.ok(p.val <= 11 && p.vah >= 11);

// eigen / absorption
const e = q.eigSym([[2, 1], [1, 2]]);
near(e.values[0], 3, 1e-9, "eig1"); near(e.values[1], 1, 1e-9, "eig2");
const a1 = Array.from({ length: 300 }, () => g() - 0.5);
near(q.absorptionRatio([a1, a1.map((v) => v * 2), a1.map((v) => -v)], 1), 1, 1e-6, "absorption of one factor");

// logistic + auc
const X = [], y = [];
for (let i = 0; i < 600; i++) { const f = g() * 2 - 1; X.push([f, g()]); y.push(g() < q.sigmoid(4 * f) ? 1 : 0); }
const m = q.logistic(X, y);
assert.ok(m.w[1] > 2, "logistic finds the signal");
assert.ok(q.auc(X.map((r) => m.predict(r)), y) > 0.75, "auc");
near(q.auc([0.1, 0.2, 0.8, 0.9], [0, 0, 1, 1]), 1, 1e-12, "perfect auc");
const cv = q.blockedCv(X, y, 5, 5);
assert.ok(cv.folds.every((f) => f.auc > 0.65));

// gex
const gx = q.gex([{ strike: 100, type: "call", oi: 10, gamma: 0.05, expiry: "x" }, { strike: 90, type: "put", oi: 20, gamma: 0.05, expiry: "x" }], 95);
assert.equal(gx.callWall, 100); assert.equal(gx.putWall, 90); assert.ok(gx.total < 0);

// sessions in New York time (winter: UTC-5)
const t = Date.UTC(2026, 0, 6, 23, 30); // 18:30 ET Tue -> Wednesday's trade day
assert.equal(q.tradeDay(t), "2026-01-07");
assert.equal(q.sessionOf(Date.UTC(2026, 0, 7, 15, 0)), "ny");
assert.equal(q.sessionOf(Date.UTC(2026, 0, 7, 9, 0)), "london");

// levels from synthetic bars
const sb = q.synthBars(288 * 6, 5, Date.UTC(2026, 0, 5, 23, 0));
const lv = q.dailyLevels(sb);
assert.ok(lv.some((l) => l.label === "Prior day high"));
assert.ok(lv.every((l) => Number.isFinite(l.price)));
assert.ok(q.confluence(lv, 10).length > 0);
assert.ok(q.analogs(q.closes(sb), 24, 24, 10).length === 10);
assert.ok(Number.isFinite(q.vpin(sb).now));
assert.ok(q.headlineScore("Stocks surge to record as inflation eases") > 0);
assert.ok(q.headlineScore("Nasdaq plunges on recession fears") < 0);

// waves (FRAC): a clean zigzag up 100, down 50, up 100... at 1% reversals
const zz = [];
let px = 1000, t0 = Date.UTC(2026, 0, 5, 15, 0);
const legs = [100, -50, 100, -50, 100, -50, 100];
for (const L of legs) for (let k = 0; k < 10; k++) { const o = px; px += L / 10; zz.push({ t: t0, o, h: Math.max(o, px), l: Math.min(o, px), c: px, v: 100 }); t0 += 300000; }
const wv = q.waves(zz, 100);
assert.ok(wv.turns.length >= 5, "zigzag turns");
assert.ok(wv.turns.every((x, i) => !i || x.kind !== wv.turns[i - 1].kind), "turns alternate");
assert.equal(q.waveCount(wv.turns).hh >= 2, true);
near(q.legOdds(wv.turns, "H", 1), 1, 1e-12, "every leg lasts at least a bar");
const pp = q.percentProbable(sb, 20);
assert.ok(pp.up.every((x, i) => !i || x.price >= pp.up[i - 1].price - 1e-9), "up rungs rise as odds fall");
const rs = q.regimeStrip(sb);
assert.ok(["up", "down", "flat"].includes(rs.trend) && Number.isFinite(rs.ratio));

// options: walls outside ±0.25%, net = calls − puts, flip between the walls
const rows = [];
for (let k = 90; k <= 110; k++) { rows.push({ strike: k, type: "call", oi: k > 100 ? 1000 : 100, gamma: 0.05, expiry: "x", iv: 0.2 }); rows.push({ strike: k, type: "put", oi: k < 100 ? 1000 : 100, gamma: 0.05, expiry: "x", iv: 0.2 }); }
const gx2 = q.gex(rows, 100);
assert.ok(gx2.callWall > 100.25 && gx2.putWall < 99.75, "walls outside the band");
assert.ok(gx2.flip !== null && gx2.flip > 95 && gx2.flip < 105, "flip near spot");
const one = gx2.strikes.find((s) => s.strike === 105);
near(one.net, one.call - one.put, 1e-6, "net = call − put");
near(one.call, 0.05 * 1000 * 100 * 100 * 100 * 0.01, 1e-6, "GEX = |γ|·OI·100·S²·1%");
const hf = q.hedgeFlow(rows, 100, 5 / 365, 100);
assert.equal(hf.length, 81);
near(hf[40].contracts, 0, 1e-9, "no flow at spot");
console.log("quant tests passed");
