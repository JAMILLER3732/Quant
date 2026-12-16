// CME Globex session clock (equity index / energy / metals / rates share the
// same weekly schedule): Sun 18:00 ET open → Fri 17:00 ET close, with a daily
// 17:00–18:00 ET maintenance halt Mon–Thu. Holidays are not modeled.

function etParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { dow, h: Number(parts.hour) % 24, m: Number(parts.minute) };
}

export function globexStatus(d = new Date()): { open: boolean; label: string; rth: boolean } {
  const { dow, h, m } = etParts(d);
  const mins = h * 60 + m;
  let open: boolean;
  if (dow === 6) open = false;
  else if (dow === 0) open = mins >= 18 * 60;
  else if (dow === 5) open = mins < 17 * 60;
  else open = !(mins >= 17 * 60 && mins < 18 * 60);
  const rth = open && dow >= 1 && dow <= 5 && mins >= 9 * 60 + 30 && mins < 16 * 60;
  return { open, rth, label: open ? (rth ? "RTH" : "ETH") : dow === 6 || (dow === 0 && mins < 18 * 60) || (dow === 5 && mins >= 17 * 60) ? "weekend" : "halt" };
}

export function clock(tz: string, d = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}
