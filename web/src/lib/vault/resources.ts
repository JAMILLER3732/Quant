// Generic, declarative CRUD over the research record types. All SQL
// identifiers come from the constant definitions below — user input only
// ever reaches the database as bound parameters.
import { sql } from "@/lib/db/client";
import type { ResourceKey } from "./config";

type FieldType = "text" | "int" | "num" | "bool" | "date" | "tags" | "json" | "jsonarr";

/** Everything served by /api/vault/r/*: the records with custom fields, plus library pages. */
export type RecordKey = ResourceKey | "library";

type ResourceDef = {
  table: string;
  targetType: string; // used for comments / activity
  titleCol: string;
  fields: Record<string, FieldType>;
  required: string[];
  search: string[];
  heavy?: string[]; // omitted from list queries
  extras: string; // extra SELECT expressions (alias t)
  filters: Record<string, { col: string; type: "eq" | "int" | "any" }>;
  privateEntries?: boolean;
};

const AUTHOR = `(SELECT COALESCE(NULLIF(m.display_name, ''), m.username) FROM vault_members m WHERE m.id = t.created_by) AS author,
  (SELECT m.avatar_color FROM vault_members m WHERE m.id = t.created_by) AS author_color`;
const COMMENTS = (type: string) =>
  `(SELECT count(*)::int FROM vault_comments c WHERE c.target_type = '${type}' AND c.target_id = t.id) AS comment_count`;

export const RESOURCES: Record<RecordKey, ResourceDef> = {
  strategies: {
    table: "vault_strategies",
    targetType: "strategy",
    titleCol: "name",
    fields: {
      name: "text", slug: "text", summary: "text", hypothesis: "text", stage: "text", status: "text",
      priority: "int", style: "text", instruments: "tags", timeframe: "text", session: "text",
      entry_rules: "text", exit_rules: "text", risk_rules: "text", notes_md: "text", params: "json",
      checklist: "json", repo_url: "text", version: "text", tags: "tags", custom: "json", pinned: "bool",
      owner_id: "int",
    },
    required: ["name"],
    search: ["name", "summary", "hypothesis", "notes_md", "style"],
    extras: `${AUTHOR},
      (SELECT COALESCE(NULLIF(m.display_name, ''), m.username) FROM vault_members m WHERE m.id = t.owner_id) AS owner_name,
      (SELECT count(*)::int FROM vault_experiments e WHERE e.strategy_id = t.id) AS experiment_count,
      (SELECT count(*)::int FROM vault_entries n WHERE n.strategy_id = t.id AND (n.visibility = 'team' OR n.created_by = $ME)) AS entry_count,
      (SELECT max((e.metrics->>'sharpe')::float) FROM vault_experiments e WHERE e.strategy_id = t.id AND e.metrics ? 'sharpe' AND jsonb_typeof(e.metrics->'sharpe') = 'number') AS best_sharpe,
      ${COMMENTS("strategy")}`,
    filters: {
      stage: { col: "stage", type: "eq" },
      status: { col: "status", type: "eq" },
      owner_id: { col: "owner_id", type: "int" },
      tag: { col: "tags", type: "any" },
      instrument: { col: "instruments", type: "any" },
      style: { col: "style", type: "eq" },
    },
  },
  entries: {
    table: "vault_entries",
    targetType: "entry",
    titleCol: "title",
    fields: {
      title: "text", kind: "text", content_md: "text", strategy_id: "int", experiment_id: "int",
      confidence: "int", tags: "tags", custom: "json", pinned: "bool", visibility: "text",
    },
    required: ["title"],
    search: ["title", "content_md"],
    extras: `${AUTHOR},
      (SELECT s.name FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_name,
      (SELECT s.slug FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_slug,
      (SELECT e.title FROM vault_experiments e WHERE e.id = t.experiment_id) AS experiment_title,
      ${COMMENTS("entry")}`,
    filters: {
      kind: { col: "kind", type: "eq" },
      strategy_id: { col: "strategy_id", type: "int" },
      experiment_id: { col: "experiment_id", type: "int" },
      created_by: { col: "created_by", type: "int" },
      tag: { col: "tags", type: "any" },
    },
    privateEntries: true,
  },
  experiments: {
    table: "vault_experiments",
    targetType: "experiment",
    titleCol: "title",
    fields: {
      title: "text", strategy_id: "int", dataset_id: "int", run_type: "text", sample: "text", status: "text",
      verdict: "text", code_ref: "text", instrument: "text", timeframe: "text", period_start: "date",
      period_end: "date", params: "json", commission: "num", slippage_ticks: "num", contracts: "num",
      initial_capital: "num", metrics: "json", trades: "jsonarr", notes_md: "text", tags: "tags", custom: "json",
    },
    required: ["title"],
    search: ["title", "notes_md", "code_ref", "instrument"],
    heavy: ["trades"],
    extras: `${AUTHOR},
      jsonb_array_length(t.trades) AS trade_count,
      (SELECT s.name FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_name,
      (SELECT s.slug FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_slug,
      (SELECT d.name FROM vault_datasets d WHERE d.id = t.dataset_id) AS dataset_name,
      ${COMMENTS("experiment")}`,
    filters: {
      strategy_id: { col: "strategy_id", type: "int" },
      dataset_id: { col: "dataset_id", type: "int" },
      verdict: { col: "verdict", type: "eq" },
      run_type: { col: "run_type", type: "eq" },
      sample: { col: "sample", type: "eq" },
      instrument: { col: "instrument", type: "eq" },
      tag: { col: "tags", type: "any" },
    },
  },
  datasets: {
    table: "vault_datasets",
    targetType: "dataset",
    titleCol: "name",
    fields: {
      name: "text", data_kind: "text", vendor: "text", symbols: "tags", bar_type: "text", resolution: "text", roll_method: "text",
      adjustment: "text", session: "text", timezone: "text", start_date: "date", end_date: "date",
      location: "text", quality_notes: "text", tags: "tags", custom: "json",
    },
    required: ["name"],
    search: ["name", "vendor", "quality_notes", "location"],
    extras: `${AUTHOR},
      (SELECT count(*)::int FROM vault_experiments e WHERE e.dataset_id = t.id) AS experiment_count,
      (SELECT count(*)::int FROM vault_bars b WHERE b.dataset_id = t.id) + (SELECT count(*)::int FROM vault_records r WHERE r.dataset_id = t.id) AS stored_rows,
      ${COMMENTS("dataset")}`,
    filters: {
      vendor: { col: "vendor", type: "eq" },
      data_kind: { col: "data_kind", type: "eq" },
      symbol: { col: "symbols", type: "any" },
      tag: { col: "tags", type: "any" },
    },
  },
  library: {
    table: "vault_library",
    targetType: "library",
    titleCol: "title",
    fields: {
      title: "text", section: "text", topic: "text", summary: "text", formula: "text", content_md: "text",
      strategy_id: "int", tags: "tags", pinned: "bool", visibility: "text",
    },
    required: ["title"],
    search: ["title", "topic", "summary", "formula", "content_md"],
    extras: `${AUTHOR},
      (SELECT s.name FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_name,
      (SELECT s.slug FROM vault_strategies s WHERE s.id = t.strategy_id) AS strategy_slug,
      ${COMMENTS("library")}`,
    filters: {
      section: { col: "section", type: "eq" },
      topic: { col: "topic", type: "eq" },
      strategy_id: { col: "strategy_id", type: "int" },
      created_by: { col: "created_by", type: "int" },
      tag: { col: "tags", type: "any" },
    },
    privateEntries: true,
  },
};

export function isResource(k: string): k is RecordKey {
  return Object.prototype.hasOwnProperty.call(RESOURCES, k);
}

const CAST: Record<FieldType, string> = {
  text: "text", int: "int", num: "numeric", bool: "boolean", date: "date", tags: "text[]", json: "jsonb", jsonarr: "jsonb",
};

export class ValidationError extends Error {}

function clean(type: FieldType, v: unknown, key: string): unknown {
  switch (type) {
    case "text":
      return v === null || v === undefined ? "" : String(v).slice(0, 200_000);
    case "int": {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n)) throw new ValidationError(`${key} must be a number.`);
      return Math.round(n);
    }
    case "num": {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n)) throw new ValidationError(`${key} must be a number.`);
      return n;
    }
    case "bool":
      return v === true || v === "true" || v === 1 || v === "1";
    case "date": {
      if (v === null || v === undefined || v === "") return null;
      const s = String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw new ValidationError(`${key} must be a date (YYYY-MM-DD).`);
      return s;
    }
    case "tags": {
      const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
      return [...new Set(arr.map((x) => String(x).trim()).filter(Boolean))].slice(0, 50);
    }
    case "json": {
      let o = v;
      if (typeof o === "string") {
        try { o = JSON.parse(o); } catch { throw new ValidationError(`${key} must be valid JSON.`); }
      }
      if (o === null || o === undefined) return {};
      if (typeof o !== "object" || Array.isArray(o)) throw new ValidationError(`${key} must be a JSON object.`);
      return o;
    }
    case "jsonarr": {
      let a = v;
      if (typeof a === "string") {
        try { a = JSON.parse(a); } catch { throw new ValidationError(`${key} must be a JSON array.`); }
      }
      if (a === null || a === undefined) return [];
      if (!Array.isArray(a)) throw new ValidationError(`${key} must be an array.`);
      if (a.length > 50_000) throw new ValidationError(`${key}: at most 50,000 rows.`);
      return a;
    }
  }
}

/** Keep only known fields of the body, coerced to their column types. */
export function sanitize(res: RecordKey, body: Record<string, unknown>, partial: boolean): Record<string, unknown> {
  const def = RESOURCES[res];
  const out: Record<string, unknown> = {};
  for (const [k, type] of Object.entries(def.fields)) {
    if (k in body) out[k] = clean(type, body[k], k);
  }
  if (!partial) {
    for (const r of def.required) {
      if (!out[r] || String(out[r]).trim() === "") throw new ValidationError(`${r} is required.`);
    }
  } else {
    for (const r of def.required) {
      if (r in out && String(out[r]).trim() === "") throw new ValidationError(`${r} cannot be empty.`);
    }
  }
  if (res === "library") {
    if ("section" in out && !["methodology", "note", "math"].includes(String(out.section))) throw new ValidationError("section must be methodology, note or math.");
    if ("visibility" in out && !["team", "private"].includes(String(out.visibility))) throw new ValidationError("visibility must be team or private.");
  }
  return out;
}

function selectCols(res: RecordKey, includeHeavy: boolean): string {
  const def = RESOURCES[res];
  const cols = ["id", ...Object.keys(def.fields), "created_by", "created_at", "updated_at"]
    .filter((c) => includeHeavy || !def.heavy?.includes(c))
    .map((c) => (def.fields[c] === "date" ? `t.${c}::text AS ${c}` : `t.${c}`));
  return cols.join(", ");
}

export type ListOptions = {
  q?: string;
  filters?: Record<string, string>;
  sort?: string;
  dir?: "asc" | "desc";
  limit?: number;
  offset?: number;
  full?: boolean;
  ids?: number[];
};

export async function listRecords(res: RecordKey, me: number, opts: ListOptions = {}) {
  const def = RESOURCES[res];
  const params: unknown[] = [];
  const where: string[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  // The viewer id is bound only if the query references it (Postgres can't
  // infer the type of an unused parameter).
  let meRef: string | null = null;
  const meP = () => (meRef ??= p(me));
  const extras = def.extras.includes("$ME") ? def.extras.replaceAll("$ME", `${meP()}::int`) : def.extras;
  if (def.privateEntries) where.push(`(t.visibility = 'team' OR t.created_by = ${meP()}::int)`);
  if (opts.q && opts.q.trim()) {
    const ph = p(`%${opts.q.trim()}%`);
    where.push(`(${def.search.map((c) => `t.${c} ILIKE ${ph}`).join(" OR ")} OR array_to_string(t.tags, ' ') ILIKE ${ph})`);
  }
  for (const [k, v] of Object.entries(opts.filters ?? {})) {
    const f = def.filters[k];
    if (!f || v === undefined || v === "") continue;
    if (f.type === "eq") where.push(`t.${f.col} = ${p(v)}`);
    else if (f.type === "int") {
      if (v === "none") where.push(`t.${f.col} IS NULL`);
      else if (Number.isFinite(Number(v))) where.push(`t.${f.col} = ${p(Number(v))}`);
    } else if (f.type === "any") where.push(`${p(v)} = ANY(t.${f.col})`);
  }
  if (opts.ids?.length) where.push(`t.id = ANY(${p(opts.ids)}::int[])`);
  const sortable = new Set(["id", "created_at", "updated_at", ...Object.keys(def.fields)]);
  const sort = opts.sort && sortable.has(opts.sort) ? opts.sort : "updated_at";
  const dir = opts.dir === "asc" ? "ASC" : "DESC";
  const pinned = "pinned" in def.fields ? "t.pinned DESC, " : "";
  const limit = Math.min(Math.max(Number(opts.limit) || 200, 1), 1000);
  const offset = Math.max(Number(opts.offset) || 0, 0);
  const query = `
    SELECT ${selectCols(res, !!opts.full)}, ${extras}
    FROM ${def.table} t
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${pinned}t.${sort} ${dir} NULLS LAST, t.id DESC
    LIMIT ${limit} OFFSET ${offset}`;
  return sql().unsafe(query, params as never[]);
}

export async function getRecord(res: RecordKey, me: number, idOrSlug: string) {
  const def = RESOURCES[res];
  const isId = /^\d+$/.test(idOrSlug);
  if (!isId && res !== "strategies") return null;
  const usesMe = def.privateEntries || def.extras.includes("$ME");
  const params: unknown[] = usesMe ? [isId ? Number(idOrSlug) : idOrSlug, me] : [isId ? Number(idOrSlug) : idOrSlug];
  const where = isId ? "t.id = $1" : "t.slug = $1";
  const priv = def.privateEntries ? ` AND (t.visibility = 'team' OR t.created_by = $2::int)` : "";
  const rows = await sql().unsafe(
    `SELECT ${selectCols(res, true)}, ${def.extras.replaceAll("$ME", "$2::int")} FROM ${def.table} t WHERE ${where}${priv} LIMIT 1`,
    params as never[]
  );
  return rows[0] ?? null;
}

async function uniqueSlug(base: string, excludeId?: number): Promise<string> {
  const root = base || "strategy";
  for (let i = 0; i < 100; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const rows = await sql()`SELECT id FROM vault_strategies WHERE slug = ${candidate} LIMIT 1`;
    if (!rows.length || rows[0].id === excludeId) return candidate;
  }
  return `${root}-${Date.now()}`;
}

export function slugifyName(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 80);
}

export async function createRecord(res: RecordKey, me: number, body: Record<string, unknown>) {
  const def = RESOURCES[res];
  const data = sanitize(res, body, false);
  if (res === "strategies") data.slug = await uniqueSlug(slugifyName(String(data.slug || data.name)));
  if (res === "strategies" && !("owner_id" in data)) data.owner_id = me;
  data.created_by = me;
  const cols = Object.keys(data);
  const vals = cols.map((c, i) => `$${i + 1}::${c === "created_by" ? "int" : CAST[def.fields[c]]}`);
  const rows = await sql().unsafe(
    `INSERT INTO ${def.table} (${cols.join(", ")}) VALUES (${vals.join(", ")}) RETURNING id`,
    cols.map((c) => data[c]) as never[]
  );
  return getRecord(res, me, String(rows[0].id));
}

export async function updateRecord(res: RecordKey, me: number, id: number, body: Record<string, unknown>) {
  const def = RESOURCES[res];
  const data = sanitize(res, body, true);
  if (res === "strategies" && "slug" in data) data.slug = await uniqueSlug(slugifyName(String(data.slug)), id);
  const cols = Object.keys(data);
  if (!cols.length) return getRecord(res, me, String(id));
  const sets = cols.map((c, i) => `${c} = $${i + 2}::${CAST[def.fields[c]]}`);
  await sql().unsafe(
    `UPDATE ${def.table} SET ${sets.join(", ")}, updated_at = now() WHERE id = $1`,
    [id, ...cols.map((c) => data[c])] as never[]
  );
  return getRecord(res, me, String(id));
}

export async function deleteRecord(res: RecordKey, id: number) {
  const def = RESOURCES[res];
  await sql().unsafe(`DELETE FROM ${def.table} WHERE id = $1`, [id]);
  await sql()`DELETE FROM vault_comments WHERE target_type = ${def.targetType} AND target_id = ${id}`;
}

export async function recordOwner(res: RecordKey, id: number): Promise<{ created_by: number | null; title: string; visibility?: string } | null> {
  const def = RESOURCES[res];
  const vis = def.privateEntries ? ", visibility" : "";
  const rows = await sql().unsafe(`SELECT created_by, ${def.titleCol} AS title${vis} FROM ${def.table} WHERE id = $1`, [id]);
  return (rows[0] as never) ?? null;
}
