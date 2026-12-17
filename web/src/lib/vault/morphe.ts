import { gzipSync } from "node:zlib";
import { sql } from "@/lib/db/client";
import { ValidationError } from "./resources";

// Morphe logger: the owner's browser extension sends the snapshots their own
// Morphe tab receives; each is stored as one gzip-compressed JSON line.
// Storage is bounded two ways so the log can never crowd out the rest of the
// site: days older than KEEP_DAYS are removed, and when the log passes MAX_MB
// the oldest finished day goes first. If today alone is over the cap, or the
// whole database is near its limit, new data is refused (nothing is deleted).

export const KEEP_DAYS = () => Math.max(1, Number(process.env.MORPHE_LOG_KEEP_DAYS) || 3);
export const MAX_BYTES = () => Math.max(10, Number(process.env.MORPHE_LOG_MAX_MB) || 250) * 1024 * 1024;
const DB_LIMIT_BYTES = () => (Number(process.env.VAULT_STORAGE_LIMIT_GB) || 0.5) * 1024 ** 3;
const DB_HEADROOM = 0.9; // refuse new log data once the whole database is past 90% of its limit

export type InRec = { stream: string; t: string; line: string; url_key?: string | null; src?: string | null; status?: number | null };
export type IngestResult = { stored: number; refused: number; reason?: string };

const STREAM_RE = /^[a-z0-9_]{1,80}$/;

export function readRecs(input: unknown): InRec[] {
  const recs = (input as { recs?: unknown })?.recs;
  if (!Array.isArray(recs)) throw new ValidationError("Body must be {recs: [...]}.");
  const out: InRec[] = [];
  for (const r of recs as Record<string, unknown>[]) {
    if (!r || typeof r !== "object") continue;
    const stream = String(r.stream ?? "");
    const line = r.line;
    const t = new Date(String(r.t ?? ""));
    if (!STREAM_RE.test(stream) || typeof line !== "string" || Number.isNaN(t.getTime())) continue;
    out.push({
      stream,
      t: t.toISOString(),
      line,
      url_key: typeof r.url_key === "string" ? r.url_key.slice(0, 2000) : null,
      src: typeof r.src === "string" ? r.src.slice(0, 20) : null,
      status: Number.isInteger(r.status) ? (r.status as number) : null,
    });
  }
  return out;
}

let dbSizeCache: { at: number; bytes: number } | null = null;
async function databaseBytes(): Promise<number> {
  if (dbSizeCache && Date.now() - dbSizeCache.at < 60_000) return dbSizeCache.bytes;
  const [r] = await sql()`SELECT pg_database_size(current_database())::bigint AS b`;
  dbSizeCache = { at: Date.now(), bytes: Number(r.b) };
  return dbSizeCache.bytes;
}

async function logBytes(): Promise<number> {
  const [r] = await sql()`SELECT COALESCE(sum(bytes), 0)::bigint AS b FROM vault_morphe_days`;
  return Number(r.b);
}

async function deleteDay(day: string) {
  const db = sql();
  await db`DELETE FROM vault_morphe_log WHERE day = ${day}::date`;
  await db`DELETE FROM vault_morphe_days WHERE day = ${day}::date`;
}

/** Remove days past retention, then the oldest finished days while over the cap.
 * Returns false when today alone is over the cap. */
async function makeRoom(incoming: number): Promise<boolean> {
  const db = sql();
  const old = await db`
    SELECT DISTINCT day::text AS day FROM vault_morphe_days
    WHERE day < (now() AT TIME ZONE 'America/New_York')::date - ${KEEP_DAYS()}::int + 1`;
  for (const r of old) await deleteDay(r.day as string);
  while ((await logBytes()) + incoming > MAX_BYTES()) {
    const [oldest] = await db`
      SELECT min(day)::text AS day FROM vault_morphe_days
      WHERE day < (now() AT TIME ZONE 'America/New_York')::date`;
    if (!oldest?.day) return false;
    await deleteDay(oldest.day as string);
  }
  return true;
}

export async function touchState(info: Record<string, unknown>) {
  await sql()`
    INSERT INTO vault_morphe_state (id, last_seen, info) VALUES (1, now(), ${sql().json(info as never)})
    ON CONFLICT (id) DO UPDATE SET last_seen = now(), info = EXCLUDED.info`;
}

export async function storeRecs(recs: InRec[]): Promise<IngestResult> {
  if (!recs.length) return { stored: 0, refused: 0 };
  const rows = recs.map((r) => {
    const body = gzipSync(Buffer.from(r.line.endsWith("\n") ? r.line : r.line + "\n", "utf-8"));
    return { stream: r.stream, url_key: r.url_key ?? null, src: r.src ?? null, status: r.status ?? null, t: r.t, bytes: body.length, body };
  });
  const incoming = rows.reduce((s, r) => s + r.bytes, 0);
  if ((await databaseBytes()) > DB_LIMIT_BYTES() * DB_HEADROOM)
    return { stored: 0, refused: rows.length, reason: "The database is over 90% of its storage limit, so the logger paused to protect the rest of the site." };
  if (!(await makeRoom(incoming)))
    return { stored: 0, refused: rows.length, reason: "Today's log reached the size cap (MORPHE_LOG_MAX_MB). Logging resumes tomorrow, or raise the cap." };
  const db = sql();
  await db`
    WITH ins AS (
      INSERT INTO vault_morphe_log (stream, url_key, src, status, t, bytes, body)
      SELECT x.stream, x.url_key, x.src, x.status, x.t, x.bytes, decode(x.body, 'base64')
      FROM unnest(
        ${rows.map((r) => r.stream)}::text[], ${rows.map((r) => r.url_key)}::text[], ${rows.map((r) => r.src)}::text[],
        ${rows.map((r) => r.status)}::int[], ${rows.map((r) => r.t)}::timestamptz[], ${rows.map((r) => r.bytes)}::int[],
        ${rows.map((r) => r.body.toString("base64"))}::text[]
      ) AS x(stream, url_key, src, status, t, bytes, body)
      RETURNING day, stream, bytes, t
    )
    INSERT INTO vault_morphe_days AS d (day, stream, rows, bytes, first_t, last_t)
    SELECT day, stream, count(*), sum(bytes), min(t), max(t) FROM ins GROUP BY day, stream
    ON CONFLICT (day, stream) DO UPDATE SET
      rows = d.rows + EXCLUDED.rows,
      bytes = d.bytes + EXCLUDED.bytes,
      first_t = LEAST(d.first_t, EXCLUDED.first_t),
      last_t = GREATEST(d.last_t, EXCLUDED.last_t)`;
  return { stored: rows.length, refused: 0 };
}

export type DaySummary = { day: string; rows: number; bytes: number; first_t: string | null; last_t: string | null; streams: { stream: string; rows: number; bytes: number; last_t: string | null }[] };

export async function summary() {
  const db = sql();
  const rows = await db`SELECT day::text AS day, stream, rows::bigint AS rows, bytes::bigint AS bytes, first_t, last_t FROM vault_morphe_days ORDER BY day DESC, bytes DESC`;
  const days = new Map<string, DaySummary>();
  for (const r of rows) {
    const day = r.day as string;
    let d = days.get(day);
    if (!d) days.set(day, (d = { day, rows: 0, bytes: 0, first_t: null, last_t: null, streams: [] }));
    const first = r.first_t ? new Date(r.first_t as string).toISOString() : null;
    const last = r.last_t ? new Date(r.last_t as string).toISOString() : null;
    d.rows += Number(r.rows);
    d.bytes += Number(r.bytes);
    if (first && (!d.first_t || first < d.first_t)) d.first_t = first;
    if (last && (!d.last_t || last > d.last_t)) d.last_t = last;
    d.streams.push({ stream: r.stream as string, rows: Number(r.rows), bytes: Number(r.bytes), last_t: last });
  }
  const [state] = await db`SELECT last_seen, info FROM vault_morphe_state WHERE id = 1`;
  return {
    days: [...days.values()],
    last_seen: state?.last_seen ? new Date(state.last_seen as string).toISOString() : null,
    info: (state?.info ?? {}) as Record<string, unknown>,
    keep_days: KEEP_DAYS(),
    max_bytes: MAX_BYTES(),
    log_bytes: await logBytes(),
    // a Vercel preview is usually behind Vercel's login, which stops the extension unless the bypass secret exists
    preview: process.env.VERCEL_ENV === "preview",
    bypass_ready: !!process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
  };
}

export async function deleteLogDay(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ValidationError("day must be YYYY-MM-DD.");
  const [r] = await sql()`SELECT COALESCE(sum(rows), 0)::bigint AS n FROM vault_morphe_days WHERE day = ${day}::date`;
  await deleteDay(day);
  return Number(r.n);
}

/** Every stored gzip member of one stream on one day, oldest first, up to maxId. */
export async function* streamBodies(day: string, stream: string, maxId: number): AsyncGenerator<Buffer> {
  let after = 0;
  for (;;) {
    const rows = await sql()`
      SELECT id, body FROM vault_morphe_log
      WHERE day = ${day}::date AND stream = ${stream} AND id > ${after} AND id <= ${maxId}
      ORDER BY id LIMIT 200`;
    if (!rows.length) return;
    for (const r of rows) yield r.body as Buffer;
    after = Number(rows[rows.length - 1].id);
  }
}

export async function dayFiles(day: string, only?: string) {
  const db = sql();
  const rows = await db`
    SELECT stream, sum(bytes)::bigint AS bytes, max(id)::bigint AS max_id FROM vault_morphe_log
    WHERE day = ${day}::date ${only ? db`AND stream = ${only}` : db``}
    GROUP BY stream ORDER BY stream`;
  return rows.map((r) => ({ stream: r.stream as string, bytes: Number(r.bytes), maxId: Number(r.max_id) }));
}

/* ---------- tiny tar writer (ustar), so a whole day downloads as one file ---------- */
export function tarHeader(name: string, size: number, mtime: number): Buffer {
  const h = Buffer.alloc(512, 0);
  const put = (s: string, off: number, len: number) => h.write(s.slice(0, len), off, len, "ascii");
  const oct = (n: number, len: number) => n.toString(8).padStart(len - 1, "0") + "\0";
  put(name, 0, 100);
  put(oct(0o644, 8), 100, 8);
  put(oct(0, 8), 108, 8);
  put(oct(0, 8), 116, 8);
  put(oct(size, 12), 124, 12);
  put(oct(Math.floor(mtime / 1000), 12), 136, 12);
  h.fill(0x20, 148, 156); // checksum field counts as spaces while summing
  put("0", 156, 1);
  put("ustar\0", 257, 6);
  put("00", 263, 2);
  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}
