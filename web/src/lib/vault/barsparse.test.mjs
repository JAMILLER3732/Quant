// Run: npm run test:vault
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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
const { toUtcIso, barsFromCsv, barsFromJson, recordsFromCsv, recordsFromJson, symbolRoot, conventionalDatasetName } = await import("./barsparse.ts");

// Times
assert.equal(toUtcIso("2024-03-01T14:30:00Z"), "2024-03-01T14:30:00.000Z");
assert.equal(toUtcIso("2024-03-01 08:30", "America/Chicago"), "2024-03-01T14:30:00.000Z"); // CST = UTC-6
assert.equal(toUtcIso("2024-07-01 08:30", "America/Chicago"), "2024-07-01T13:30:00.000Z"); // CDT = UTC-5
assert.equal(toUtcIso("03/01/2024 2:30 PM"), "2024-03-01T14:30:00.000Z");
assert.equal(toUtcIso("20240301 143000"), "2024-03-01T14:30:00.000Z");
assert.equal(toUtcIso(1709303400), "2024-03-01T14:30:00.000Z");
assert.equal(toUtcIso("1709303400000"), "2024-03-01T14:30:00.000Z");
assert.equal(toUtcIso("2024-03-01T09:30:00-05:00", "America/Chicago"), "2024-03-01T14:30:00.000Z"); // explicit offset wins
assert.equal(toUtcIso("nonsense"), null);
assert.equal(toUtcIso("2024-13-01"), null);

// Bars from CSV: TradingView style
let r = barsFromCsv("time,open,high,low,close,Volume\n2024-03-01T14:31:00Z,5100,5102,5099.5,5101.25,1200\n2024-03-01T14:30:00Z,5098,5101,5097,5100,900\n");
assert.equal(r.bars.length, 2);
assert.equal(r.bars[0].t, "2024-03-01T14:30:00.000Z"); // sorted
assert.deepEqual(r.bars[1], { t: "2024-03-01T14:31:00.000Z", o: 5100, h: 5102, l: 5099.5, c: 5101.25, v: 1200 });

// NinjaTrader / Sierra style: separate date + time, exchange time zone, symbol column
r = barsFromCsv("Date;Time;Open;High;Low;Last;Volume;Symbol\n2024-03-01;08:30:00;5098;5101;5097;5100;900;ESH4\n", "America/Chicago");
assert.equal(r.bars[0].t, "2024-03-01T14:30:00.000Z");
assert.equal(r.bars[0].c, 5100);
assert.deepEqual(r.symbols, ["ESH4"]);

// Duplicates keep the last copy; bad rows reported
r = barsFromCsv("time,close\n2024-01-01,1\n2024-01-01,2\nbad,3\n2024-01-02,x\n");
assert.equal(r.bars.length, 1);
assert.equal(r.bars[0].c, 2);
assert.equal(r.bars[0].o, 2); // close-only → flat bar
assert.equal(r.errors.length, 2);
assert.ok(barsFromCsv("foo,bar\n1,2").errors[0].includes("time column"));
assert.ok(barsFromCsv("high,low,close,time\n1,2,1.5,2024-01-01").errors[0].includes("high is below low"));

// Bars from JSON
r = barsFromJson([{ time: "2024-01-01T00:00:00Z", open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }, ["2024-01-01T00:01:00Z", 1.5, 2, 1, 1.8, null]]);
assert.equal(r.bars.length, 2);
assert.equal(r.bars[1].v, null);

// Records (MBO, Databento CSV columns) keep every field; sequence used when present
const mbo = "ts_recv,ts_event,rtype,publisher_id,instrument_id,action,side,price,size,channel_id,order_id,flags,ts_in_delta,sequence,symbol\n" +
  "2024-03-01T14:30:00.000123456Z,2024-03-01T14:30:00.000100000Z,160,1,5602,A,B,5100.25,3,0,6407295623,130,13654,112233,ESH4\n" +
  "2024-03-01T14:30:00.000123456Z,2024-03-01T14:30:00.000100000Z,160,1,5602,C,B,5100.25,3,0,6407295623,130,13654,112234,ESH4\n";
const m = recordsFromCsv(mbo);
assert.equal(m.records.length, 2);
assert.equal(m.records[0].seq, 112233);
assert.equal(m.records[1].data.action, "C");
assert.equal(m.records[0].data.price, 5100.25);
assert.equal(m.records[0].data.ts_event, "2024-03-01T14:30:00.000100000Z"); // original ns string kept
assert.equal(m.records[0].data.order_id, 6407295623);
assert.deepEqual(m.symbols, ["ESH4"]);

// Without sequence: position among same-time records
const t = recordsFromJson([{ time: "2024-01-01T00:00:00Z", p: 1 }, { time: "2024-01-01T00:00:00Z", p: 2 }, { p: 3 }]);
assert.deepEqual(t.records.map((x) => x.seq), [0, 1]);
assert.equal(t.errors.length, 1);

// Long integer ids stay strings so they don't lose precision
assert.equal(recordsFromCsv("ts,order_id\n2024-01-01,12345678901234567890\n").records[0].data.order_id, "12345678901234567890");

// Naming convention
assert.equal(symbolRoot("ESZ5"), "ES");
assert.equal(symbolRoot("NQH25"), "NQ");
assert.equal(symbolRoot("ES"), "ES");
assert.equal(symbolRoot("6EM4"), "6E");
assert.equal(symbolRoot("CL"), "CL");
assert.equal(conventionalDatasetName("ESZ5", "ohlcv", "1m", "Databento"), "ES · ohlcv 1m · Databento");
assert.equal(conventionalDatasetName("NQ", "mbo", "1m", "Databento"), "NQ · mbo · Databento");
assert.equal(conventionalDatasetName("CL", "trades"), "CL · trades");

console.log("barsparse: all tests passed");
