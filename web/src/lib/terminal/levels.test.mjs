// Run: node --experimental-strip-types src/lib/terminal/levels.test.mjs
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve: (spec, ctx, next) => { try { return next(spec, ctx); } catch (e) { if (spec.startsWith(".") && !spec.endsWith(".ts")) return next(spec + ".ts", ctx); throw e; } } });
const q = await import("./quant.ts");
const { levelBook } = await import("./levels.ts");

const b = q.synthBars(288 * 25, 5, Date.UTC(2026, 0, 5, 23, 0), 11);
const last = b[b.length - 1].c;
const lb = levelBook(b, "NQ");
assert.ok(lb.candidates.length > 0, "candidates found");
for (const side of ["above", "below"]) {
  const s = lb.book.filter((x) => x.side === side);
  assert.ok(s.length <= 2, "at most two seats a side");
  if (s.length === 2) assert.ok(Math.abs(s[0].price - s[1].price) >= 50 * (last / 21000) - 1e-9, "seats ≥ 50 pt apart");
}
for (const x of lb.book) {
  assert.equal(x.state, "seated");
  assert.ok(x.reach >= 0.35 && x.score >= 40, "seated levels pass reach and score");
  assert.equal(x.grade, x.score >= 75 ? "A+" : x.score >= 60 ? "A" : x.score >= 45 ? "B" : "C");
}
assert.ok(lb.side.length <= 6);
assert.ok(lb.plan.length <= 4);
console.log("levels tests passed");
