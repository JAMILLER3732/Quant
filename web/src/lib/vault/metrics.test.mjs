// Run: node --experimental-strip-types src/lib/vault/metrics.test.mjs
import assert from "node:assert/strict";
import { computeMetrics, maxDrawdown, parseTrades, monteCarlo } from "./metrics.ts";

const pnls = [100, -50, 200, -150, -100, 300];
const m = computeMetrics(pnls.map((pnl) => ({ pnl })));
assert.equal(m.net_pnl, 300);
assert.equal(m.trades, 6);
assert.equal(m.win_rate, 0.5);
assert.equal(m.profit_factor, 600 / 300);
assert.equal(m.avg_win, 200);
assert.equal(m.avg_loss, -100);
assert.equal(m.payoff_ratio, 2);
assert.equal(m.max_consec_losses, 2);
assert.equal(m.largest_loss, -150);
// equity: 100,50,250,100,0,300 -> peak 250, trough 0 => DD -250
assert.equal(m.max_drawdown, -250);
assert.equal(m.recovery_factor, 300 / 250);

const dd = maxDrawdown([100, -50, 200, -150, -100, 300], 1000);
assert.equal(dd.abs, -250);
assert.ok(Math.abs(dd.pct - -250 / 1250) < 1e-12);

const p1 = parseTrades("Date,Symbol,Side,Net Profit\n2024-01-02,ES,Long,\"$1,250.00\"\n2024-01-03,ES,Short,(300)\n");
assert.deepEqual(p1.trades.map((t) => t.pnl), [1250, -300]);
assert.equal(p1.trades[0].sym, "ES");
assert.equal(p1.trades[1].t, "2024-01-03");

const p2 = parseTrades("12.5\n-3\n7");
assert.deepEqual(p2.trades.map((t) => t.pnl), [12.5, -3, 7]);

const p3 = parseTrades("10000\n10100\n10050", true);
assert.deepEqual(p3.trades.map((t) => t.pnl), [100, -50]);

const dated = computeMetrics(
  [
    { t: "2024-01-02", pnl: 100 },
    { t: "2024-01-03", pnl: -50 },
    { t: "2024-01-05", pnl: 80 },
  ],
  10000
);
assert.ok(dated.sharpe !== null && Number.isFinite(dated.sharpe));
assert.ok(dated.cagr !== null && dated.cagr > 0);

const mc = monteCarlo(pnls, 500, 1);
assert.equal(mc.runs, 500);
assert.ok(mc.ddPercentiles[2].value <= mc.ddPercentiles[0].value);
console.log("metrics: all assertions passed");
