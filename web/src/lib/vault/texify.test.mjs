import assert from "node:assert/strict";
import katex from "katex";
import { texifyMarkdown, toTex } from "./texify.ts";

const cases = [
  ["2 * x", "2 \\cdot x"],
  ["a / b", "\\frac{a}{b}"],
  ["(a + b) / (c - d)", "\\frac{a + b}{c - d}"],
  ["(a + b) * c", "\\left(a + b\\right) \\cdot c"],
  ["a - (b - c)", "a - \\left(b - c\\right)"],
  ["(1 + r)^(1 / n) - 1", "\\left(1 + r\\right)^{\\frac{1}{n}} - 1"],
  ["e^-x", "e^{-x}"],
  ["x^2^3", "x^{2^{3}}"],
  ["(-x)^2", "\\left(-x\\right)^{2}"],
  ["-x^2", "-x^{2}"],
  ["a / b * c", "\\frac{a}{b} \\cdot c"],
  ["sqrt(252)", "\\sqrt{252}"],
  ["x_t - x_(t-1)", "x_{t} - x_{t - 1}"],
  ["sum(x_i, i = 1, n)", "\\sum_{i = 1}^{n} x_{i}"],
  ["sum(x - mu)", "\\sum \\left(x - \\mu\\right)"],
  ["average win * win rate", "\\text{average win} \\cdot \\text{win rate}"],
  ["sigma >= 1,000", "\\sigma \\ge 1{,}000"],
  ["50% * $20", "50\\% \\cdot \\$20"],
  ["\\frac{1}{2}", "\\frac{1}{2}"],
];
for (const [src, want] of cases) assert.equal(toTex(src).tex, want, src);

// everything readable must also be valid for the renderer
const real = [
  "sharpe = mean(r) / stdev(r) * sqrt(252)",
  "expectancy = win rate * average win - loss rate * average loss",
  "f* = p - q / b".replace("*", ""),
  "contracts = (account * risk%) / (stop ticks * tick value)",
  "|x| + abs(y)", "z = (price - mu) / sigma\nz > 2", "max(0, a - b)", "d1 = ln(S / K) / (sigma * sqrt(T))", "avg_win_loss", "a' + b!",
];
for (const src of real) {
  const { tex, ok } = toTex(src);
  assert.ok(ok, src);
  katex.renderToString(tex, { throwOnError: true, displayMode: true });
}

// unfinished typing never throws and is reported
for (const bad of ["(a +", "a / ", "* 3", "sum(", "a ? b", "#", ")"]) assert.equal(toTex(bad).ok, false, bad);
assert.deepEqual(toTex("  "), { tex: "", ok: true });

// notes: only $$ parts change; dollar amounts and code stay
assert.equal(texifyMarkdown("risk $500 or $1,000"), "risk $500 or $1,000");
assert.equal(texifyMarkdown("so $$a / b$$ here"), "so $$\\frac{a}{b}$$ here");
assert.equal(texifyMarkdown("`$$a / b$$`"), "`$$a / b$$`");
assert.equal(texifyMarkdown("```\n$$a / b$$\n```"), "```\n$$a / b$$\n```");
assert.equal(texifyMarkdown("$$\na / b\n$$"), "$$\n\\frac{a}{b}\n$$");
console.log("texify: ok");
