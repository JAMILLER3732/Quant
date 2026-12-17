// Market data storage: OHLCV bars kept under a dataset.

import { sql } from "@/lib/db/client";
import {
  type Bar, barsFromCsv, barsFromJson, conventionalDatasetName, DATA_KIND_IDS, type DataRecord, MAX_BARS_PER_UPLOAD,
  MAX_RECORDS_PER_UPLOAD, recordsFromCsv, recordsFromJson, validTimeZone,
} from "./barsparse";
import { createRecord, ValidationError } from "./resources";

export const MAX_BARS_PER_QUERY = 50_000;
const CHUNK = 5_000;

export type BarSummary = { symbol: string; bars: number; first: string; last: string };

export type DatasetRef = { id: number; name: string; created_by: number | null; timezone: string; data_kind: string };

export async function datasetExists(id: number): Promise<DatasetRef | null> {
  const rows = await sql()`SELECT id, name, created_by, timezone, data_kind FROM vault_datasets WHERE id = ${id}`;
  return (rows[0] as DatasetRef | undefined) ?? null;
}

/** Find a dataset by id or (case-insensitive) name. */
export async function findDatasetRef(ref: string): Promise<DatasetRef | null> {
  const r = ref.trim();
  if (!r) return null;
  const rows = await sql()`
    SELECT id, name, created_by, timezone, data_kind FROM vault_datasets
    WHERE id::text = ${r} OR lower(name) = lower(${r})
    ORDER BY (id::text = ${r}) DESC, id DESC LIMIT 1`;
  return (rows[0] as DatasetRef | undefined) ?? null;
}

/**
 * Auto-organize: the dataset an upload belongs in when none is named. Uses the
 * naming convention "ROOT · kind [resolution] · Vendor" (e.g. "ES · ohlcv 1m ·
 * Databento") and creates it if it doesn't exist yet.
 */
export async function autoDataset(
  memberId: number,
  o: { symbol: string; kind: string; resolution?: string; vendor?: string; timezone?: string; session?: string },
): Promise<{ ds: DatasetRef; created: boolean }> {
  if (!DATA_KIND_IDS.includes(o.kind)) throw new ValidationError(`Unknown data kind “${o.kind}”. Valid: ${DATA_KIND_IDS.join(", ")}`);
  if (o.kind === "ohlcv" && !o.resolution) throw new ValidationError("resolution is required to file OHLCV bars automatically (e.g. 1m, 5m, 1D).");
  const name = conventionalDatasetName(o.symbol, o.kind, o.resolution, o.vendor);
  const found = await findDatasetRef(name);
  if (found) return { ds: found, created: false };
  const item = (await createRecord("datasets", memberId, {
    name, data_kind: o.kind, vendor: o.vendor ?? "", resolution: o.resolution ?? "", timezone: o.timezone || "UTC",
    session: o.session ?? "", bar_type: o.kind === "ohlcv" ? "time" : "", tags: ["auto"],
  })) as unknown as { id: number };
  return { ds: (await datasetExists(item.id))!, created: true };
}

export type RecordSummary = { symbol: string; records: number; first: string; last: string; fields: string[] };

export async function recordSummary(datasetId: number): Promise<RecordSummary[]> {
  const rows = await sql()`
    SELECT symbol, count(*)::int AS records, min(ts) AS first, max(ts) AS last,
      (SELECT array_agg(k) FROM (SELECT jsonb_object_keys(r2.data) AS k FROM vault_records r2
        WHERE r2.dataset_id = ${datasetId} AND r2.symbol = r.symbol
        AND r2.ts = (SELECT max(ts) FROM vault_records r3 WHERE r3.dataset_id = ${datasetId} AND r3.symbol = r.symbol) LIMIT 50) f) AS fields
    FROM vault_records r WHERE dataset_id = ${datasetId} GROUP BY symbol ORDER BY symbol`;
  return rows.map((r) => ({
    symbol: r.symbol as string,
    records: r.records as number,
    first: new Date(r.first as string).toISOString(),
    last: new Date(r.last as string).toISOString(),
    fields: [...new Set((r.fields as string[] | null) ?? [])],
  }));
}

export async function dataSummary(datasetId: number) {
  const [bars, records] = await Promise.all([barSummary(datasetId), recordSummary(datasetId)]);
  return { bars, records };
}

/** Database size and how much of it each kind of data uses. */
export async function storageUsage() {
  const [row] = await sql()`
    SELECT pg_database_size(current_database())::bigint AS total,
      pg_total_relation_size('vault_bars')::bigint AS bars,
      pg_total_relation_size('vault_records')::bigint AS records,
      pg_total_relation_size('vault_experiments')::bigint AS experiments,
      (SELECT count(*)::bigint FROM vault_bars) AS bar_rows,
      (SELECT count(*)::bigint FROM vault_records) AS record_rows`;
  const limitGb = Number(process.env.VAULT_STORAGE_LIMIT_GB) || 0.5;
  const n = (v: unknown) => Number(v);
  return {
    total_bytes: n(row.total), bars_bytes: n(row.bars), records_bytes: n(row.records), experiments_bytes: n(row.experiments),
    bar_rows: n(row.bar_rows), record_rows: n(row.record_rows), limit_bytes: Math.round(limitGb * 1024 ** 3),
  };
}

export async function barSummary(datasetId: number): Promise<BarSummary[]> {
  const rows = await sql()`
    SELECT symbol, count(*)::int AS bars, min(ts) AS first, max(ts) AS last
    FROM vault_bars WHERE dataset_id = ${datasetId} GROUP BY symbol ORDER BY symbol`;
  return rows.map((r) => ({
    symbol: r.symbol as string,
    bars: r.bars as number,
    first: new Date(r.first as string).toISOString(),
    last: new Date(r.last as string).toISOString(),
  }));
}

/**
 * Read an upload into bars. `input` is the parsed request: either
 * {symbol, timezone?, bars: [...]} / {symbol, timezone?, csv: "..."} or raw CSV text.
 */
export function readUpload(
  input: { symbol?: unknown; timezone?: unknown; bars?: unknown; csv?: unknown },
  fallbackTz: string,
): { symbol: string; bars: Bar[]; errors: string[] } {
  const tzIn = typeof input.timezone === "string" && input.timezone.trim() ? input.timezone.trim() : fallbackTz || "UTC";
  if (!validTimeZone(tzIn)) throw new ValidationError(`Unknown time zone “${tzIn}”. Use an IANA name like America/New_York or America/Chicago.`);
  let parsed;
  if (Array.isArray(input.bars)) parsed = barsFromJson(input.bars, tzIn);
  else if (typeof input.csv === "string") parsed = barsFromCsv(input.csv, tzIn);
  else throw new ValidationError("Send bars (a JSON array) or csv (text).");
  let symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
  if (!symbol && parsed.symbols.length === 1) symbol = parsed.symbols[0];
  if (!symbol) throw new ValidationError(parsed.symbols.length > 1 ? `The file has several symbols (${parsed.symbols.slice(0, 5).join(", ")}). Upload one symbol at a time.` : "symbol is required (e.g. ES, NQ, ESZ5).");
  if (!/^[A-Z0-9._:/!-]{1,32}$/.test(symbol)) throw new ValidationError("symbol may only use letters, digits and . _ : / ! -");
  if (parsed.bars.length > MAX_BARS_PER_UPLOAD) throw new ValidationError(parsed.errors[0]);
  if (!parsed.bars.length) throw new ValidationError(`No bars could be read. ${parsed.errors.slice(0, 3).join(" ")}`.trim());
  return { symbol, bars: parsed.bars, errors: parsed.errors };
}

/** Insert or overwrite bars, then widen the dataset's symbols and date range. */
export async function storeBars(datasetId: number, symbol: string, bars: Bar[]): Promise<{ stored: number; first: string; last: string }> {
  await sql().begin(async (tx) => {
    for (let i = 0; i < bars.length; i += CHUNK) {
      const part = bars.slice(i, i + CHUNK);
      await tx`
        INSERT INTO vault_bars (dataset_id, symbol, ts, open, high, low, close, volume)
        SELECT ${datasetId}, ${symbol}, x.ts, x.o, x.h, x.l, x.c, x.v
        FROM unnest(
          ${part.map((b) => b.t)}::timestamptz[], ${part.map((b) => b.o)}::float8[], ${part.map((b) => b.h)}::float8[],
          ${part.map((b) => b.l)}::float8[], ${part.map((b) => b.c)}::float8[], ${part.map((b) => b.v)}::float8[]
        ) AS x(ts, o, h, l, c, v)
        ON CONFLICT (dataset_id, symbol, ts) DO UPDATE
          SET open = EXCLUDED.open, high = EXCLUDED.high, low = EXCLUDED.low, close = EXCLUDED.close, volume = EXCLUDED.volume`;
    }
    const first = bars[0].t.slice(0, 10);
    const last = bars[bars.length - 1].t.slice(0, 10);
    await tx`
      UPDATE vault_datasets SET
        symbols = CASE WHEN ${symbol} = ANY(symbols) THEN symbols ELSE array_append(symbols, ${symbol}) END,
        start_date = LEAST(coalesce(start_date, ${first}::date), ${first}::date),
        end_date = GREATEST(coalesce(end_date, ${last}::date), ${last}::date),
        updated_at = now()
      WHERE id = ${datasetId}`;
  });
  return { stored: bars.length, first: bars[0].t, last: bars[bars.length - 1].t };
}

export type BarQuery = { symbol?: string; from?: string; to?: string; limit?: number; order?: "asc" | "desc" };

export async function queryBars(datasetId: number, q: BarQuery) {
  const limit = Math.min(Math.max(Math.floor(q.limit ?? 5000), 1), MAX_BARS_PER_QUERY);
  let symbol = q.symbol?.trim().toUpperCase();
  if (!symbol) {
    const syms = await barSummary(datasetId);
    if (syms.length === 1) symbol = syms[0].symbol;
    else if (!syms.length) return { symbol: null, bars: [] as Bar[], truncated: false, next: null };
    else throw new ValidationError(`This dataset has several symbols (${syms.map((s) => s.symbol).join(", ")}). Pass symbol.`);
  }
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw new ValidationError("from/to must be dates or ISO times.");
  const desc = q.order === "desc";
  const rows = await sql()`
    SELECT ts, open, high, low, close, volume FROM vault_bars
    WHERE dataset_id = ${datasetId} AND symbol = ${symbol}
      AND (${from}::timestamptz IS NULL OR ts >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR ts <= ${to}::timestamptz)
    ORDER BY ts ${desc ? sql()`DESC` : sql()`ASC`}
    LIMIT ${limit + 1}`;
  const truncated = rows.length > limit;
  const bars: Bar[] = rows.slice(0, limit).map((r) => ({
    t: new Date(r.ts as string).toISOString(),
    o: r.open as number, h: r.high as number, l: r.low as number, c: r.close as number,
    v: (r.volume as number | null) ?? null,
  }));
  // Where the next page starts when the limit cut the result short.
  const lastT = bars.length ? new Date(bars[bars.length - 1].t).getTime() : 0;
  const next = truncated ? new Date(desc ? lastT - 1 : lastT + 1).toISOString() : null;
  return { symbol, bars, truncated, next: next ? ((desc ? { to: next } : { from: next }) as Record<string, string>) : null };
}

export async function deleteBars(datasetId: number, q: { symbol?: string; from?: string; to?: string }): Promise<number> {
  const symbol = q.symbol?.trim().toUpperCase() || null;
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  const rows = await sql()`
    DELETE FROM vault_bars WHERE dataset_id = ${datasetId}
      AND (${symbol}::text IS NULL OR symbol = ${symbol})
      AND (${from}::timestamptz IS NULL OR ts >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR ts <= ${to}::timestamptz)
    RETURNING 1`;
  return rows.length;
}

export function barsToCsv(bars: Bar[]): string {
  return "time,open,high,low,close,volume\n" + bars.map((b) => `${b.t},${b.o},${b.h},${b.l},${b.c},${b.v ?? ""}`).join("\n") + "\n";
}

// ---------- event records (trades, quotes, MBP, MBO, other) ----------

export function readRecordUpload(
  input: { symbol?: unknown; timezone?: unknown; records?: unknown; csv?: unknown },
  fallbackTz: string,
): { symbol: string; records: DataRecord[]; errors: string[] } {
  const tz = typeof input.timezone === "string" && input.timezone.trim() ? input.timezone.trim() : fallbackTz || "UTC";
  if (!validTimeZone(tz)) throw new ValidationError(`Unknown time zone “${tz}”. Use an IANA name like America/Chicago.`);
  let parsed;
  if (Array.isArray(input.records)) parsed = recordsFromJson(input.records, tz);
  else if (typeof input.csv === "string") parsed = recordsFromCsv(input.csv, tz);
  else throw new ValidationError("Send records (a JSON array of objects) or csv (text).");
  let symbol = typeof input.symbol === "string" ? input.symbol.trim().toUpperCase() : "";
  if (!symbol && parsed.symbols.length === 1) symbol = parsed.symbols[0];
  if (!symbol) throw new ValidationError(parsed.symbols.length > 1 ? `The data has several symbols (${parsed.symbols.slice(0, 5).join(", ")}). Upload one symbol at a time.` : "symbol is required.");
  if (!/^[A-Z0-9._:/!-]{1,32}$/.test(symbol)) throw new ValidationError("symbol may only use letters, digits and . _ : / ! -");
  if (parsed.records.length > MAX_RECORDS_PER_UPLOAD) throw new ValidationError(parsed.errors[0]);
  if (!parsed.records.length) throw new ValidationError(`No records could be read. ${parsed.errors.slice(0, 3).join(" ")}`.trim());
  return { symbol, records: parsed.records, errors: parsed.errors };
}

export async function storeRecords(datasetId: number, symbol: string, records: DataRecord[]) {
  await sql().begin(async (tx) => {
    for (let i = 0; i < records.length; i += 2_000) {
      const part = records.slice(i, i + 2_000);
      await tx`
        INSERT INTO vault_records (dataset_id, symbol, ts, seq, data)
        SELECT ${datasetId}, ${symbol}, x.ts, x.seq, x.data::jsonb
        FROM unnest(${part.map((r) => r.t)}::timestamptz[], ${part.map((r) => r.seq)}::bigint[], ${part.map((r) => JSON.stringify(r.data))}::text[])
          AS x(ts, seq, data)
        ON CONFLICT (dataset_id, symbol, ts, seq) DO UPDATE SET data = EXCLUDED.data`;
    }
    const first = records[0].t.slice(0, 10);
    const last = records[records.length - 1].t.slice(0, 10);
    await tx`
      UPDATE vault_datasets SET
        symbols = CASE WHEN ${symbol} = ANY(symbols) THEN symbols ELSE array_append(symbols, ${symbol}) END,
        start_date = LEAST(coalesce(start_date, ${first}::date), ${first}::date),
        end_date = GREATEST(coalesce(end_date, ${last}::date), ${last}::date),
        updated_at = now()
      WHERE id = ${datasetId}`;
  });
  return { stored: records.length, first: records[0].t, last: records[records.length - 1].t };
}

export async function queryRecords(datasetId: number, q: BarQuery & { after_seq?: number }) {
  const limit = Math.min(Math.max(Math.floor(q.limit ?? 5000), 1), MAX_BARS_PER_QUERY);
  let symbol = q.symbol?.trim().toUpperCase();
  if (!symbol) {
    const syms = await recordSummary(datasetId);
    if (syms.length === 1) symbol = syms[0].symbol;
    else if (!syms.length) return { symbol: null, records: [] as DataRecord[], next: null };
    else throw new ValidationError(`This dataset has several symbols (${syms.map((s) => s.symbol).join(", ")}). Pass symbol.`);
  }
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw new ValidationError("from/to must be dates or ISO times.");
  const afterSeq = Number.isFinite(q.after_seq) ? (q.after_seq as number) : null;
  // Paging cursor: (from, after_seq) = start strictly after that record.
  const rows = await sql()`
    SELECT ts, seq, data FROM vault_records
    WHERE dataset_id = ${datasetId} AND symbol = ${symbol}
      AND (${from}::timestamptz IS NULL OR (${afterSeq}::bigint IS NULL AND ts >= ${from}::timestamptz)
           OR (${afterSeq}::bigint IS NOT NULL AND (ts, seq) > (${from}::timestamptz, ${afterSeq}::bigint)))
      AND (${to}::timestamptz IS NULL OR ts <= ${to}::timestamptz)
    ORDER BY ts, seq
    LIMIT ${limit + 1}`;
  const records: DataRecord[] = rows.slice(0, limit).map((r) => ({ t: new Date(r.ts as string).toISOString(), seq: Number(r.seq), data: r.data as Record<string, unknown> }));
  const last = records[records.length - 1];
  const next = rows.length > limit && last ? { from: last.t, after_seq: String(last.seq) } : null;
  return { symbol, records, next };
}

export async function deleteRecords(datasetId: number, q: { symbol?: string; from?: string; to?: string }): Promise<number> {
  const symbol = q.symbol?.trim().toUpperCase() || null;
  const from = q.from ? new Date(q.from) : null;
  const to = q.to ? new Date(q.to) : null;
  const rows = await sql()`
    DELETE FROM vault_records WHERE dataset_id = ${datasetId}
      AND (${symbol}::text IS NULL OR symbol = ${symbol})
      AND (${from}::timestamptz IS NULL OR ts >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR ts <= ${to}::timestamptz)
    RETURNING 1`;
  return rows.length;
}

export function recordsToCsv(records: DataRecord[]): string {
  const cols: string[] = [];
  const seen = new Set<string>();
  for (const r of records) for (const k of Object.keys(r.data)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return ["time", "seq", ...cols].join(",") + "\n" + records.map((r) => [r.t, r.seq, ...cols.map((c) => r.data[c])].map(esc).join(",")).join("\n") + "\n";
}
