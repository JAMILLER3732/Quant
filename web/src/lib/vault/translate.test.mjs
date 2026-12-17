// Run: npm run test:vault
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// The app imports siblings without an extension ("./lang"); let Node find the .ts file.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (e) {
      if (spec.startsWith(".") && !/\.\w+$/.test(spec)) return next(spec + ".ts", ctx);
      throw e;
    }
  },
});
const { plainToCode, docBlock } = await import("./translate.ts");

const py = (s) => plainToCode(s, "python").map((l) => l.text);
const code = (s, lang = "python") => plainToCode(s, lang).filter((l) => l.kind === "code").map((l) => l.text);

// The original words are always kept as a comment.
assert.equal(py("Buy when price breaks above the opening range high")[0], "# Buy when price breaks above the opening range high");

assert.deepEqual(code("Buy when price breaks above the opening range high, stop at 10 ticks"), [
  "if crosses_above(close, opening_range_high):",
  "    enter_long()",
  "set_stop(ticks(10))",
]);
assert.deepEqual(code("- Go long if the 9 ema crosses above the 21 ema and RSI is below 70"), [
  "if crosses_above(ema(9), ema(21)) and rsi(14) < 70:",
  "    enter_long()",
]);
assert.deepEqual(code("If RSI(2) is under 10 and price is above the 200 sma, buy"), ["if rsi(2) < 10 and close > sma(200):", "    enter_long()"]);
assert.deepEqual(code("Sell short when price closes below VWAP. Target 2R."), ["if close < vwap:", "    enter_short()", "set_target(2 * risk)"]);
assert.deepEqual(code("Exit after 3:55pm"), ['if time >= "15:55":', "    exit_position()"]);
assert.deepEqual(code("Be flat by 15:55"), ['if time >= "15:55":', "    exit_position()"]);
assert.deepEqual(code("Move stop to break even after 1R"), ["if open_profit >= 1 * risk:", "    move_stop_to_breakeven()"]);
assert.deepEqual(code("Only trade between 9:30 and 11:00"), ['if not (time >= "09:30" and time < "11:00"):', "    skip_trade()"]);
assert.deepEqual(code("Risk 1% per trade, max 3 trades a day"), ["risk_per_trade = 0.01", "max_trades_per_day = 3"]);
assert.deepEqual(code("Max daily loss $1,500"), ["max_daily_loss = 1500"]);
assert.deepEqual(code("Stop loss of 2 ATR"), ["set_stop(2 * atr(14))"]);
assert.deepEqual(code("If price is above the 200 day moving average then buy 2 contracts"), ["if close > sma(200):", "    enter_long(2)"]);

// Unrecognised prose stays a comment only.
assert.deepEqual(py("The market feels choppy on Fridays"), ["# The market feels choppy on Fridays"]);

// Other language modes.
assert.deepEqual(code("Buy when price breaks above the high", "typescript"), ["if (crosses_above(close, high)) {", "    enter_long();", "}"]);
assert.deepEqual(code("Buy when price breaks above the high", "rust"), ["if crosses_above(close, high) {", "    enter_long();", "}"]);
assert.deepEqual(code("Buy when price breaks above the high", "sql"), ["WHEN crosses_above(close, high) THEN enter_long()"]);
assert.deepEqual(plainToCode("Buy when price breaks above the high", "typescript", "camel").filter((l) => l.kind === "code")[0].text, "if (crossesAbove(close, high)) {");

assert.deepEqual(docBlock("edge exists", "python").map((l) => l.text), ['"""', "edge exists", '"""']);
assert.deepEqual(docBlock("edge exists", "typescript").map((l) => l.text), ["/**", " * edge exists", " */"]);

console.log("translate: all assertions passed");
