// Run: node --experimental-strip-types src/lib/terminal/lseparse.test.mjs
import assert from "node:assert/strict";
import { parseLseCsv, parseTime } from "./lseparse.ts";

const csv = `"time","open","high","low","close","volume","trades","date"
"2026-10-02 04:00:00",331.14,334.54,330.17,333.53,15026716,228816,"2026-10-02"
"2026-10-01 04:02:00",334.18,334.83,325.82,330.79,15666143,265910,"2026-10-01"
"bad",1,2,3,4,5,6,"x"
`;
const b = parseLseCsv(csv);
assert.equal(b.length, 2, "skips bad rows");
assert.equal(b[0].t, Date.UTC(2026, 9, 1, 4, 2), "UTC times, sorted");
assert.equal(b[1].c, 333.53);
assert.equal(b[1].v, 15026716);
assert.equal(parseTime("2026-10-21 13:34:17.213383276"), Date.UTC(2026, 9, 21, 13, 34, 17, 213), "nanoseconds trimmed");
assert.equal(parseTime("2026-10-21T13:34:17Z"), Date.UTC(2026, 9, 21, 13, 34, 17));
assert.deepEqual(parseLseCsv(""), []);
assert.throws(() => parseLseCsv("a,b\n1,2"), /unexpected/);
console.log("lseparse: ok");
