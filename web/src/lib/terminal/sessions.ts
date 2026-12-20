// Session windows for the Terminal, mirroring Session Bias (engine/sessions.py).
// Every window is defined in its own city's clock, so daylight saving in
// London and New York is handled by the browser's time-zone data.
//   Asia      Tokyo 09:00-15:00.   Call locks 17:50 New York the evening before.
//   London    London 08:00-16:30.  Call locks 10 min before the open.
//   New York  New York 09:30-16:00. Call locks 10 min before the open (09:20).

export type SessionKey = "asia" | "london" | "ny";
export const ORDER: SessionKey[] = ["asia", "london", "ny"];
export const NAMES: Record<SessionKey, string> = { asia: "Asia", london: "London", ny: "New York" };
const TZ: Record<SessionKey, string> = { asia: "Asia/Tokyo", london: "Europe/London", ny: "America/New_York" };
const HOURS: Record<SessionKey, [[number, number], [number, number]]> = {
  asia: [[9, 0], [15, 0]],
  london: [[8, 0], [16, 30]],
  ny: [[9, 30], [16, 0]],
};
export const ET = "America/New_York";
// CME equity-index full-day closures (no session called). Extend yearly.
const HOLIDAYS = new Set(["2025-01-01", "2025-04-18", "2025-12-25", "2026-01-01", "2026-04-03", "2026-12-25", "2027-01-01", "2027-03-26", "2027-12-24"]);

type YMD = { y: number; m: number; d: number };

function parts(at: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(at)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour, mi: o.minute, s: o.second };
}

/** The instant when the wall clock in `tz` reads y-m-d h:mi. */
export function zoned(ymd: YMD, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(ymd.y, ymd.m - 1, ymd.d, h, mi);
  let t = guess;
  for (let i = 0; i < 3; i++) {
    const p = parts(new Date(t), tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    t = t + (guess - asUtc);
  }
  return new Date(t);
}

const iso = (x: YMD) => `${x.y}-${String(x.m).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;
const addDays = (x: YMD, n: number): YMD => {
  const t = new Date(Date.UTC(x.y, x.m - 1, x.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
};
const weekday = (x: YMD) => new Date(Date.UTC(x.y, x.m - 1, x.d)).getUTCDay();
const tradingDay = (x: YMD) => weekday(x) !== 0 && weekday(x) !== 6 && !HOLIDAYS.has(iso(x));

export type Window = { key: SessionKey; name: string; date: string; start: Date; end: Date; lock: Date };

export function windowFor(key: SessionKey, day: YMD): Window {
  const [[ah, am], [bh, bm]] = HOURS[key];
  const start = zoned(day, ah, am, TZ[key]);
  const end = zoned(day, bh, bm, TZ[key]);
  let lock: Date;
  if (key === "asia") {
    const p = parts(new Date(start.getTime() - 12 * 3600_000), ET);
    lock = zoned({ y: p.y, m: p.m, d: p.d }, 17, 50, ET);
  } else lock = new Date(start.getTime() - 10 * 60_000);
  return { key, name: NAMES[key], date: iso(day), start, end, lock };
}

export type Current = Window & { state: "upcoming" | "open" | "closed"; next: Window };

/** The window whose call is showing now: from its lock until the next one's lock. */
export function current(key: SessionKey, now: Date): Current {
  const p = parts(now, TZ[key]);
  let d = addDays({ y: p.y, m: p.m, d: p.d }, 2);
  let w: Window | null = null;
  for (let i = 0; i < 14 && !w; i++) {
    if (tradingDay(d)) {
      const c = windowFor(key, d);
      if (c.lock <= now) w = c;
    }
    d = addDays(d, -1);
  }
  if (!w) w = windowFor(key, d);
  const [y, m, dd] = w.date.split("-").map(Number);
  let n = addDays({ y, m, d: dd }, 1);
  while (!tradingDay(n)) n = addDays(n, 1);
  const state = now < w.start ? "upcoming" : now < w.end ? "open" : "closed";
  return { ...w, state, next: windowFor(key, n) };
}

export const fmtTime = (t: Date, tz = ET) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(t);
export const fmtDay = (t: Date, tz = ET) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(t);
export function fmtIn(ms: number) {
  if (ms <= 0) return "now";
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h`;
  if (h > 0) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${m}m ${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}s`;
}
