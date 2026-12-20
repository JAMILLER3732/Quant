// Run: node --experimental-strip-types src/lib/terminal/script.test.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
// Let extensionless relative imports (as the app writes them) resolve to .ts files.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith(".") && !/\.[a-z]+$/.test(spec)) { try { return next(spec + ".ts", ctx); } catch { /* fall through */ } }
    return next(spec, ctx);
  },
});
const { runScript, EXAMPLES } = await import("./script.ts");
const { synthBars } = await import("./quant.ts");

const bars = synthBars(500, 5, Date.UTC(2026, 0, 5, 23, 0));
for (const ex of EXAMPLES) {
  const r = runScript(ex.code, bars);
  assert.equal(r.error, undefined, `${ex.name}: ${r.error}`);
  assert.ok(r.plots.length >= 1, ex.name);
  assert.equal(r.plots[0].values.length, bars.length);
}
const r = runScript("x = 1 + 2 * 3\nplot(close * 0 + x, \"seven\")", bars);
assert.equal(r.plots[0].values[0], 7);
assert.match(runScript("plot(nope(close))", bars).error, /Unknown function/);
assert.match(runScript("close = 1", bars).error, /built in/);
assert.match(runScript("plot(sma(close, 0))", bars).error, /length/);
assert.match(runScript("plot(constructor)", bars).error, /Unknown name/);
assert.match(runScript("constructor.constructor(\"x\")", bars).error, /Unexpected|Unknown/);
const a = runScript("alert(crossover(close, sma(close, 10)), \"x\")", bars);
assert.ok(a.alerts[0].at.length > 0);
console.log("script tests passed");
