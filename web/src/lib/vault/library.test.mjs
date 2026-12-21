import assert from "node:assert/strict";
import katex from "katex";
import { matchRef, REFERENCE, refBySlug, TOPICS } from "./library.ts";
import { computeMetrics } from "./metrics.ts";
import * as q from "../terminal/quant.ts";

// every card is complete, unique and its LaTeX renders
assert.equal(new Set(REFERENCE.map((c) => c.slug)).size, REFERENCE.length);
for (const c of REFERENCE) {
  assert.ok(TOPICS.includes(c.topic), c.slug);
  assert.ok(!/^\d+$/.test(c.slug), "a numeric slug would clash with record ids");
  for (const t of [c.tex, ...(c.vars ?? []).map((v) => v[0])]) if (t) katex.renderToString(t, { throwOnError: true, strict: "error", displayMode: true });
  for (const m of c.body.matchAll(/\/vault\/methodology\/([\w-]+)/g)) assert.ok(refBySlug(m[1]), m[1]);
  if (c.section === "math") assert.ok(c.tex, c.slug);
}
assert.ok(matchRef(refBySlug("sharpe"), "sharpe year"));
assert.ok(!matchRef(refBySlug("sharpe"), "sharpe gamma"));

// the worked examples agree with the site's own calculations
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const trades = [...Array(9).fill({ pnl: 300 }), ...Array(11).fill({ pnl: -200 })];
const m = computeMetrics(trades);
near(m.avg_trade, 25, 1e-9);
near(m.expectancy_r, 0.125, 1e-9);
near(0.45 - 0.55 / 1.5, 0.083, 0.001);
near(25 / (260 / Math.sqrt(200)), 1.36, 0.005);
near(Math.log(90) / -Math.log(0.55), 7.5, 0.05);
near(q.firstPassage(60, 5, 78), 0.17, 0.006);
near(Math.log(2) / -Math.log(0.97), 23, 0.3);
near((21000 * 0.18) / Math.sqrt(252), 238, 0.5);
near(Math.sqrt(1.3) - 1, 0.14, 0.001);
near(0.1 * Math.sqrt(252), 1.59, 0.005);
near(0.33 / 0.67, 0.49, 0.005);
near(Math.sqrt((1 + 0.5 * (1 / 252)) / 252) * Math.sqrt(252), 1, 0.01);
near(q.gex([{ strike: 510, type: "call", oi: 10000, gamma: 0.01, expiry: "" }], 500).total, 25e6, 1);
// best of 100: bisect the inverse normal
const inv = (p) => { let a = -8, b = 8; for (let i = 0; i < 80; i++) { const x = (a + b) / 2; if (q.normCdf(x) < p) a = x; else b = x; } return a; };
near((1 - 0.5772) * inv(0.99) + 0.5772 * inv(1 - 1 / (100 * Math.E)), 2.5, 0.05);
console.log(`library: ok (${REFERENCE.length} cards)`);
