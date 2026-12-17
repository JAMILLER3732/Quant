// Research Vault MCP server: lets a member's own Claude (Claude Code, Claude
// Desktop, …) read and add research with a personal API key instead of their
// password. Stateless Streamable HTTP: every POST carries one JSON-RPC message
// (or a batch) and gets a plain JSON reply.

import { sql } from "@/lib/db/client";
import { computeMetrics, parseTrades, type Trade } from "./metrics";
import { createRecord, getRecord, listRecords, ValidationError } from "./resources";
import { atLeast, errMsg, logActivity, viaSuffix, type Member } from "./session";
import { getConfig } from "./store";
import {
  autoDataset, dataSummary, findDatasetRef, queryBars, queryRecords, readRecordUpload, readUpload, storageUsage, storeBars, storeRecords,
  type DatasetRef,
} from "./bars";
import { DATA_KINDS } from "./barsparse";
import { API_DOCS } from "./apidocs";

const SERVER_INFO = { name: "research-vault", version: "1.0.0" };
const LATEST_PROTOCOL = "2025-06-18";

const INSTRUCTIONS = `Research Vault is a team's shared log of futures trading research: strategies move through a pipeline (idea → research → … → live), each with experiments (backtests, walk-forward and paper runs) and journal notes.
When the user asks you to upload or log a backtest:
1. Call list_strategies to find the strategy it belongs to (ask the user if unsure). If it doesn't exist yet and the user agrees, call create_strategy.
2. Call upload_backtest with the full per-trade P&L list (trades or trades_csv) so the vault computes Sharpe, Sortino, drawdown, profit factor and its charts itself. Include settings such as instrument, timeframe, date range, commission, slippage and the parameters used.
3. Share the link it returns.
Market data (OHLCV bars, tick trades, quotes, MBP/MBO order book…) lives in datasets shared by the whole team: any member can read and backtest on anyone's data with list_datasets / get_bars / get_records, and store data with upload_bars / upload_records. Leave dataset out and pass symbol, kind, resolution and vendor to have the vault file it under its naming convention automatically.
Call vault_guide for the full manual, including the organization rules to follow.
Everything you write is attributed to the key's owner and shown to their team, so only upload what the user asked for.`;

type Json = Record<string, unknown>;
type Ctx = { member: Member; origin: string };
type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Json;
  write?: boolean;
  run: (args: Json, ctx: Ctx) => Promise<unknown>;
};

class ToolError extends Error {}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v));
const strArr = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : typeof v === "string" && v.trim() ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);

async function findStrategy(ref: unknown): Promise<{ id: number; name: string; slug: string }> {
  const r = str(ref);
  if (!r) throw new ToolError("strategy is empty");
  const rows = await sql()`
    SELECT id, name, slug FROM vault_strategies
    WHERE id::text = ${r} OR slug = ${r} OR lower(name) = lower(${r})
    ORDER BY (id::text = ${r}) DESC, (slug = ${r}) DESC LIMIT 1`;
  if (!rows[0]) throw new ToolError(`No strategy matches “${r}”. Call list_strategies to see the options, or create_strategy to add it.`);
  return rows[0] as { id: number; name: string; slug: string };
}

async function findDataset(ref: unknown): Promise<DatasetRef> {
  const r = str(ref);
  if (!r) throw new ToolError("dataset is empty");
  const ds = await findDatasetRef(r);
  if (!ds) throw new ToolError(`No dataset matches “${r}”. Call list_datasets, or leave dataset out and give kind/resolution/vendor so the vault files it automatically.`);
  return ds;
}

/** The dataset an upload goes to: the one named, or the conventional one (created if needed). */
async function uploadTarget(a: Json, member: Member, defaultKind: string): Promise<{ ds: DatasetRef; created: boolean }> {
  if (str(a.dataset)) return { ds: await findDataset(a.dataset), created: false };
  const symbol = str(a.symbol);
  if (!symbol) throw new ToolError("Give either dataset, or symbol (plus kind/resolution/vendor) so the vault can file the data automatically.");
  return autoDataset(member.id, {
    symbol, kind: str(a.kind) || defaultKind, resolution: str(a.resolution) || undefined, vendor: str(a.vendor) || undefined,
    timezone: str(a.timezone) || undefined, session: str(a.session) || undefined,
  });
}

const AUTO_PROPS = {
  dataset: { type: "string", description: "Dataset name or id. Leave out to file automatically into “ROOT · kind [resolution] · Vendor” (created if missing)." },
  vendor: { type: "string", description: "Data source (Databento, Rithmic, Kinetick, TradingView, IQFeed…), used for automatic filing" },
  session: { type: "string", description: "RTH / ETH / 24h, used when a dataset is created automatically" },
};

/** Accepts [{pnl, time?, side?, symbol?}], a bare list of P&L numbers, or CSV text. */
function readTrades(args: Json): Trade[] {
  const out: Trade[] = [];
  if (Array.isArray(args.trades)) {
    args.trades.forEach((t, i) => {
      if (typeof t === "number") return out.push({ pnl: t });
      if (t && typeof t === "object") {
        const o = t as Json;
        const pnl = Number(o.pnl ?? o.profit ?? o.net_pnl);
        if (!Number.isFinite(pnl)) throw new ToolError(`trades[${i}] has no numeric pnl`);
        const tr: Trade = { pnl };
        const time = str(o.time ?? o.t ?? o.exit_time ?? o.date);
        if (time) tr.t = time;
        const side = str(o.side);
        if (side) tr.side = side;
        const sym = str(o.symbol ?? o.sym);
        if (sym) tr.sym = sym;
        return out.push(tr);
      }
      throw new ToolError(`trades[${i}] must be a number or an object with pnl`);
    });
  } else if (typeof args.trades_csv === "string" && args.trades_csv.trim()) {
    const parsed = parseTrades(args.trades_csv);
    if (!parsed.trades.length) throw new ToolError(`Couldn't read any trades from trades_csv. ${parsed.errors.slice(0, 3).join(" ")}`);
    out.push(...parsed.trades);
  }
  if (out.length > 100_000) throw new ToolError("At most 100,000 trades per upload.");
  return out;
}

function dateOnly(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

const HEADLINE = ["net_pnl", "trades", "win_rate", "profit_factor", "sharpe", "sortino", "max_drawdown", "cagr"];

const TOOLS: Tool[] = [
  {
    name: "vault_overview",
    title: "Vault overview",
    description: "Who you are signed in as, plus the workspace's pipeline stages, run types, samples, verdicts, instruments and metric names. Call this first to learn the valid values.",
    inputSchema: { type: "object", properties: {} },
    async run(_a, { member, origin }) {
      const c = await getConfig();
      const [counts] = await sql()`
        SELECT (SELECT count(*)::int FROM vault_strategies) AS strategies,
               (SELECT count(*)::int FROM vault_experiments) AS experiments`;
      return {
        signed_in_as: { username: member.username, role: member.role, key: member.via?.keyName },
        site: origin,
        counts,
        stages: c.stages.map((s) => ({ id: s.id, label: s.label })),
        run_types: c.runTypes,
        samples: c.samples,
        verdicts: c.verdicts.map((v) => ({ id: v.id, label: v.label })),
        instruments: c.instruments.map((i) => i.symbol),
        metrics: c.metrics.map((m) => ({ key: m.key, label: m.label })),
        entry_kinds: c.entryKinds.map((k) => k.id),
        data_kinds: DATA_KINDS.map((k) => ({ id: k.id, desc: k.desc })),
        storage: await storageUsage().then((u) => ({
          used_mb: Math.round(u.total_bytes / 1048576), limit_mb: Math.round(u.limit_bytes / 1048576), bar_rows: u.bar_rows, record_rows: u.record_rows,
        })),
      };
    },
  },
  {
    name: "list_strategies",
    title: "List strategies",
    description: "Search the team's strategies. Returns slug, name, stage, summary, number of experiments and best Sharpe.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to search for in names and descriptions" },
        stage: { type: "string", description: "Only this pipeline stage id (see vault_overview)" },
      },
    },
    async run(a, { member }) {
      const filters: Record<string, string> = {};
      if (str(a.stage)) filters.stage = str(a.stage);
      const items = await listRecords("strategies", member.id, { q: str(a.query) || undefined, filters, limit: 50 });
      return items.map((s: Json) => ({
        slug: s.slug, name: s.name, stage: s.stage, status: s.status, summary: s.summary,
        instruments: s.instruments, timeframe: s.timeframe, experiments: s.experiment_count, best_sharpe: s.best_sharpe,
      }));
    },
  },
  {
    name: "get_strategy",
    title: "Get strategy",
    description: "Full details of one strategy (idea, entry/exit/risk rules, parameters) and its most recent experiments with headline metrics.",
    inputSchema: {
      type: "object",
      properties: { strategy: { type: "string", description: "Slug, exact name or id" } },
      required: ["strategy"],
    },
    async run(a, { member, origin }) {
      const s = await findStrategy(a.strategy);
      const item = (await getRecord("strategies", member.id, String(s.id))) as Json;
      const exps = await listRecords("experiments", member.id, { filters: { strategy_id: String(s.id) }, limit: 20 });
      return {
        url: `${origin}/vault/strategies/${s.slug}`,
        strategy: {
          slug: item.slug, name: item.name, stage: item.stage, status: item.status, summary: item.summary,
          hypothesis: item.hypothesis, entry_rules: item.entry_rules, exit_rules: item.exit_rules, risk_rules: item.risk_rules,
          instruments: item.instruments, timeframe: item.timeframe, session: item.session, style: item.style,
          params: item.params, version: item.version, tags: item.tags,
        },
        experiments: exps.map((e: Json) => ({
          id: e.id, title: e.title, run_type: e.run_type, sample: e.sample, verdict: e.verdict,
          period: [e.period_start, e.period_end], metrics: pick(e.metrics as Json, HEADLINE),
        })),
      };
    },
  },
  {
    name: "create_strategy",
    title: "Create strategy",
    description: "Add a new strategy to the pipeline. Write rules in plain English, one per line (e.g. “Buy when price breaks above the opening range high”).",
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        summary: { type: "string", description: "One sentence" },
        hypothesis: { type: "string", description: "Why the edge should exist" },
        entry_rules: { type: "string" },
        exit_rules: { type: "string" },
        risk_rules: { type: "string" },
        instruments: { type: "array", items: { type: "string" }, description: "e.g. [\"ES\", \"MES\"]" },
        timeframe: { type: "string", description: "e.g. 5m" },
        session: { type: "string", description: "e.g. RTH" },
        style: { type: "string", description: "e.g. Breakout, Mean reversion" },
        stage: { type: "string", description: "Pipeline stage id; defaults to the first stage" },
        params: { type: "object", description: "Parameter names and values" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["name"],
    },
    async run(a, { member, origin }) {
      const c = await getConfig();
      const stage = str(a.stage) || c.stages[0]?.id;
      if (stage && !c.stages.some((s) => s.id === stage)) throw new ToolError(`Unknown stage “${stage}”. Valid: ${c.stages.map((s) => s.id).join(", ")}`);
      const body: Json = {
        name: str(a.name), summary: str(a.summary), hypothesis: str(a.hypothesis), entry_rules: str(a.entry_rules),
        exit_rules: str(a.exit_rules), risk_rules: str(a.risk_rules), instruments: strArr(a.instruments).map((x) => x.toUpperCase()),
        timeframe: str(a.timeframe), session: str(a.session), style: str(a.style), stage, tags: strArr(a.tags),
      };
      if (a.params && typeof a.params === "object" && !Array.isArray(a.params)) body.params = a.params;
      const item = (await createRecord("strategies", member.id, body)) as Json;
      await logActivity(member.id, "create", "strategy", Number(item.id), `created strategy “${item.name}”${viaSuffix(member)}`);
      return { created: true, slug: item.slug, name: item.name, url: `${origin}/vault/strategies/${item.slug}` };
    },
  },
  {
    name: "upload_backtest",
    title: "Upload backtest",
    description:
      "Log a backtest (or walk-forward, paper, Monte Carlo… run) as an experiment. Send the per-trade P&L list so the vault computes metrics, equity curve, drawdown and robustness checks. Metrics you pass override the computed ones.",
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "e.g. “ORB 30m IS 2019–2023”" },
        strategy: { type: "string", description: "Strategy slug, exact name or id (see list_strategies)" },
        dataset: { type: "string", description: "Dataset name or id the run was tested on (see list_datasets)" },
        run_type: { type: "string", description: "backtest, walk-forward, monte-carlo, optimization, paper, live, sensitivity" },
        sample: { type: "string", description: "in-sample, out-of-sample, walk-forward, full-history, live" },
        instrument: { type: "string", description: "e.g. ES" },
        timeframe: { type: "string", description: "e.g. 5m" },
        period_start: { type: "string", description: "YYYY-MM-DD; inferred from trade times if omitted" },
        period_end: { type: "string", description: "YYYY-MM-DD; inferred from trade times if omitted" },
        trades: {
          type: "array",
          description: "One item per closed trade, in order: {pnl (in dollars, after costs), time (exit time, ISO), side (long/short), symbol}. A plain list of P&L numbers also works.",
          items: {
            anyOf: [
              { type: "number" },
              {
                type: "object",
                properties: { pnl: { type: "number" }, time: { type: "string" }, side: { type: "string" }, symbol: { type: "string" } },
                required: ["pnl"],
              },
            ],
          },
        },
        trades_csv: { type: "string", description: "Alternative to trades: a CSV/TSV trade log exported from a platform (needs a P&L column)" },
        metrics: { type: "object", description: "Optional metric values, e.g. {\"sharpe\": 1.4}; overrides computed ones" },
        params: { type: "object", description: "Parameter names and values used for this run" },
        contracts: { type: "number" },
        commission: { type: "number", description: "$ per contract per side" },
        slippage_ticks: { type: "number", description: "Ticks per side" },
        initial_capital: { type: "number", description: "Starting account size in $" },
        code_ref: { type: "string", description: "Git commit, branch or file the run used" },
        verdict: { type: "string", description: "Verdict id (see vault_overview); defaults to pending" },
        notes: { type: "string", description: "What you observed, in plain English (Markdown ok)" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["title"],
    },
    async run(a, { member, origin }) {
      const c = await getConfig();
      const trades = readTrades(a);
      const metricsIn = a.metrics && typeof a.metrics === "object" && !Array.isArray(a.metrics) ? (a.metrics as Json) : {};
      if (!trades.length && !Object.keys(metricsIn).length)
        throw new ToolError("Send the trade list (trades or trades_csv) or at least some metrics.");
      const initial = Number(a.initial_capital) || null;
      const metrics: Record<string, number> = {};
      for (const [k, v] of Object.entries(trades.length ? computeMetrics(trades, initial) : {}))
        if (typeof v === "number" && Number.isFinite(v)) metrics[k] = v;
      for (const [k, v] of Object.entries(metricsIn)) {
        const n = Number(v);
        if (v !== null && v !== "" && Number.isFinite(n)) metrics[k] = n;
      }
      const verdict = str(a.verdict) || "pending";
      if (!c.verdicts.some((v) => v.id === verdict)) throw new ToolError(`Unknown verdict “${verdict}”. Valid: ${c.verdicts.map((v) => v.id).join(", ")}`);
      const times = trades.map((t) => t.t).filter(Boolean).map((t) => new Date(t as string)).filter((d) => !Number.isNaN(d.getTime()));
      times.sort((x, y) => x.getTime() - y.getTime());
      const strategy = str(a.strategy) ? await findStrategy(a.strategy) : null;
      const dataset = str(a.dataset) ? await findDataset(a.dataset) : null;
      const body: Json = {
        title: str(a.title),
        strategy_id: strategy?.id ?? null,
        dataset_id: dataset?.id ?? null,
        run_type: str(a.run_type) || "backtest",
        sample: str(a.sample) || "in-sample",
        status: "complete",
        verdict,
        instrument: str(a.instrument).toUpperCase(),
        timeframe: str(a.timeframe),
        period_start: dateOnly(str(a.period_start)) ?? (times[0] ? times[0].toISOString().slice(0, 10) : null),
        period_end: dateOnly(str(a.period_end)) ?? (times.length ? times[times.length - 1].toISOString().slice(0, 10) : null),
        params: a.params && typeof a.params === "object" && !Array.isArray(a.params) ? a.params : {},
        metrics,
        trades,
        notes_md: str(a.notes),
        code_ref: str(a.code_ref),
        tags: strArr(a.tags),
      };
      for (const k of ["contracts", "commission", "slippage_ticks", "initial_capital"]) {
        const n = Number(a[k]);
        if (a[k] !== undefined && a[k] !== null && Number.isFinite(n)) body[k] = n;
      }
      const item = (await createRecord("experiments", member.id, body)) as Json;
      await logActivity(member.id, "create", "experiment", Number(item.id), `uploaded experiment “${item.title}”${viaSuffix(member)}`);
      return {
        created: true,
        id: item.id,
        url: `${origin}/vault/experiments/${item.id}`,
        strategy: strategy?.name ?? null,
        trades: trades.length,
        metrics: pick(metrics, HEADLINE),
      };
    },
  },
  {
    name: "list_experiments",
    title: "List experiments",
    description: "Recent experiments (newest first), optionally for one strategy, with headline metrics.",
    inputSchema: {
      type: "object",
      properties: {
        strategy: { type: "string", description: "Strategy slug, exact name or id" },
        limit: { type: "number", description: "Default 20, max 100" },
      },
    },
    async run(a, { member, origin }) {
      const filters: Record<string, string> = {};
      if (str(a.strategy)) filters.strategy_id = String((await findStrategy(a.strategy)).id);
      const limit = Math.min(Math.max(Number(a.limit) || 20, 1), 100);
      const items = await listRecords("experiments", member.id, { filters, limit });
      return items.map((e: Json) => ({
        id: e.id, title: e.title, strategy: e.strategy_name, run_type: e.run_type, sample: e.sample, verdict: e.verdict,
        instrument: e.instrument, period: [e.period_start, e.period_end], trades: e.trade_count,
        metrics: pick(e.metrics as Json, HEADLINE), url: `${origin}/vault/experiments/${e.id}`,
      }));
    },
  },
  {
    name: "add_note",
    title: "Add journal note",
    description: "Write a journal entry (observation, hypothesis, post-mortem, decision…), optionally linked to a strategy or experiment.",
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        content: { type: "string", description: "Markdown" },
        kind: { type: "string", description: "Entry kind id (see vault_overview); defaults to note" },
        strategy: { type: "string", description: "Strategy slug, exact name or id" },
        experiment_id: { type: "number" },
        private: { type: "boolean", description: "Only visible to the key's owner; default false" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["title", "content"],
    },
    async run(a, { member, origin }) {
      const c = await getConfig();
      const kind = str(a.kind) || "note";
      if (!c.entryKinds.some((k) => k.id === kind)) throw new ToolError(`Unknown kind “${kind}”. Valid: ${c.entryKinds.map((k) => k.id).join(", ")}`);
      const strategy = str(a.strategy) ? await findStrategy(a.strategy) : null;
      const body: Json = {
        title: str(a.title), content_md: str(a.content), kind, strategy_id: strategy?.id ?? null,
        experiment_id: Number(a.experiment_id) || null, visibility: a.private === true ? "private" : "team", tags: strArr(a.tags),
      };
      const item = (await createRecord("entries", member.id, body)) as Json;
      if (body.visibility !== "private")
        await logActivity(member.id, "create", "entry", Number(item.id), `wrote “${item.title}”${viaSuffix(member)}`);
      return { created: true, id: item.id, url: `${origin}/vault/journal/${item.id}` };
    },
  },
  {
    name: "vault_guide",
    title: "Vault guide",
    description: "The full manual for this vault: every concept, field, tool and REST endpoint. Read it when unsure how something works.",
    inputSchema: { type: "object", properties: {} },
    async run(_a, { origin }) {
      return API_DOCS(origin, MCP_TOOL_DOCS);
    },
  },
  {
    name: "list_datasets",
    title: "List datasets",
    description: "The team's market-data datasets (shared with every member). Each shows its stored symbols, bar counts and time ranges, so you can backtest on data another member uploaded.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to search in names, vendors, notes" },
        kind: { type: "string", description: "Only this data kind (ohlcv, trades, tbbo, mbp-1, mbp-10, mbo, stats, other)" },
      },
    },
    async run(a, { member, origin }) {
      const filters: Record<string, string> = {};
      if (str(a.kind)) filters.data_kind = str(a.kind);
      const items = await listRecords("datasets", member.id, { q: str(a.query) || undefined, filters, limit: 100 });
      return Promise.all(items.map(async (d: Json) => ({
        id: d.id, name: d.name, kind: d.data_kind, vendor: d.vendor, uploaded_by: d.author, resolution: d.resolution, bar_type: d.bar_type,
        session: d.session, timezone: d.timezone, roll_method: d.roll_method, adjustment: d.adjustment,
        stored: await dataSummary(Number(d.id)), url: `${origin}/vault/datasets/${d.id}`,
      })));
    },
  },
  {
    name: "create_dataset",
    title: "Create dataset",
    description: "Register a new market-data dataset (a container for bars of one source/resolution, e.g. “ES 1m RTH back-adjusted, Databento”). Then fill it with upload_bars.",
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Follow the convention “ROOT · kind [resolution] · Vendor”, e.g. “ES · ohlcv 1m · Databento”" },
        kind: { type: "string", description: "ohlcv (default), trades, tbbo, mbp-1, mbp-10, mbo, stats or other" },
        vendor: { type: "string", description: "Data source, e.g. Databento, Kinetick, TradingView" },
        resolution: { type: "string", description: "e.g. 1m, 5m, 1D, tick" },
        bar_type: { type: "string", description: "e.g. time, tick, range, volume" },
        session: { type: "string", description: "e.g. RTH, ETH, 24h" },
        timezone: { type: "string", description: "IANA zone the raw timestamps are in, e.g. America/Chicago (default UTC)" },
        roll_method: { type: "string", description: "e.g. volume, calendar 8 days before expiry" },
        adjustment: { type: "string", description: "e.g. back-adjusted, ratio, none" },
        quality_notes: { type: "string", description: "Known gaps, bad ticks, caveats (Markdown)" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["name"],
    },
    async run(a, { member, origin }) {
      const body: Json = {};
      for (const k of ["name", "vendor", "resolution", "bar_type", "session", "timezone", "roll_method", "adjustment", "quality_notes"]) body[k] = str(a[k]);
      body.tags = strArr(a.tags);
      body.data_kind = str(a.kind) || "ohlcv";
      if (!DATA_KINDS.some((k) => k.id === body.data_kind)) throw new ToolError(`Unknown kind. Valid: ${DATA_KINDS.map((k) => k.id).join(", ")}`);
      const item = (await createRecord("datasets", member.id, body)) as Json;
      await logActivity(member.id, "create", "dataset", Number(item.id), `registered dataset “${item.name}”${viaSuffix(member)}`);
      return { created: true, id: item.id, name: item.name, url: `${origin}/vault/datasets/${item.id}` };
    },
  },
  {
    name: "upload_bars",
    title: "Upload market data",
    description: `Store OHLCV bars for one symbol in a dataset (at most 50,000 bars per call; send bigger histories in several calls, oldest first). Bars at a time that already exists are overwritten, so re-sending is safe. For large local files, the REST endpoint (see vault_guide) with curl is faster than passing bars through this tool.`,
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        ...AUTO_PROPS,
        symbol: { type: "string", description: "e.g. ES, NQ, ESZ5, CL" },
        resolution: { type: "string", description: "Bar size (1s, 1m, 5m, 1h, 1D…); needed for automatic filing" },
        timezone: { type: "string", description: "IANA zone of timestamps that have no offset; defaults to the dataset's timezone, else UTC" },
        bars: {
          type: "array",
          description: "[{t: time, o, h, l, c, v}] or [[time, o, h, l, c, v], …]. Time: ISO 8601, unix seconds/ms, or 'YYYY-MM-DD HH:MM'.",
          items: {},
        },
        csv: { type: "string", description: "Alternative to bars: CSV text with a header (time or date+time, open, high, low, close, volume)" },
      },
    },
    async run(a, { member, origin }) {
      // Parse first so a bad file doesn't leave an empty auto-created dataset behind.
      const parsed = readUpload({ symbol: a.symbol, timezone: a.timezone, bars: a.bars, csv: a.csv }, str(a.timezone) || "UTC");
      const { ds, created } = await uploadTarget({ ...a, symbol: parsed.symbol }, member, "ohlcv");
      if (ds.data_kind !== "ohlcv") throw new ToolError(`“${ds.name}” holds ${ds.data_kind} data, not bars. Use upload_records, or pick an ohlcv dataset.`);
      const { symbol, bars, errors } = str(a.timezone) ? parsed : readUpload({ symbol: parsed.symbol, bars: a.bars, csv: a.csv }, ds.timezone);
      const r = await storeBars(ds.id, symbol, bars);
      await logActivity(member.id, "update", "dataset", ds.id, `stored ${r.stored.toLocaleString("en-US")} ${symbol} bars in “${ds.name}”${viaSuffix(member)}`);
      return { stored: r.stored, dataset: ds.name, dataset_id: ds.id, dataset_created: created, symbol, first: r.first, last: r.last, skipped_rows: errors, url: `${origin}/vault/datasets/${ds.id}` };
    },
  },
  {
    name: "get_bars",
    title: "Get market data",
    description: "Read stored OHLCV bars (any member's dataset) for research or backtesting. Times are UTC ISO. If the result has `next`, call again with those from/to values to get the following page.",
    inputSchema: {
      type: "object",
      properties: {
        dataset: { type: "string", description: "Dataset name or id" },
        symbol: { type: "string", description: "Needed when the dataset holds several symbols" },
        from: { type: "string", description: "Start time/date (inclusive)" },
        to: { type: "string", description: "End time/date (inclusive)" },
        limit: { type: "number", description: "Default 2,000, max 50,000. Large pulls are better done with the REST CSV download (see vault_guide)." },
        order: { type: "string", enum: ["asc", "desc"], description: "desc = newest first" },
      },
      required: ["dataset"],
    },
    async run(a, { origin }) {
      const ds = await findDataset(a.dataset);
      const r = await queryBars(ds.id, {
        symbol: str(a.symbol) || undefined, from: str(a.from) || undefined, to: str(a.to) || undefined,
        limit: Number(a.limit) || 2000, order: a.order === "desc" ? "desc" : "asc",
      });
      return {
        dataset: ds.name, symbol: r.symbol, count: r.bars.length, next: r.next,
        columns: ["t", "o", "h", "l", "c", "v"],
        bars: r.bars.map((b) => [b.t, b.o, b.h, b.l, b.c, b.v]),
        csv_download: r.symbol ? `${origin}/api/vault/datasets/${ds.id}/bars?symbol=${encodeURIComponent(r.symbol)}&format=csv&limit=50000` : null,
      };
    },
  },
  {
    name: "upload_records",
    title: "Upload tick / order-book data",
    description: "Store event-level market data for one symbol: trades, quotes (tbbo), MBP-1/MBP-10 book updates, MBO order messages, statistics or anything else with a timestamp. Every field of each record is kept as-is (e.g. Databento columns ts_event, action, side, price, size, order_id, flags, sequence). At most 20,000 records per call; send larger files in several calls, oldest first. Records with the same time and sequence overwrite, so re-sending is safe.",
    write: true,
    inputSchema: {
      type: "object",
      properties: {
        ...AUTO_PROPS,
        kind: { type: "string", description: "trades, tbbo, mbp-1, mbp-10, mbo, stats or other; used for automatic filing (default other)" },
        symbol: { type: "string", description: "e.g. ESZ5; read from a symbol column when there is only one" },
        timezone: { type: "string", description: "IANA zone for timestamps without an offset (default: dataset's, else UTC)" },
        records: { type: "array", items: { type: "object" }, description: "One object per event; needs a time field: ts_event, timestamp, time or ts. Add sequence for exact ordering." },
        csv: { type: "string", description: "Alternative to records: CSV text with a header row" },
      },
    },
    async run(a, { member, origin }) {
      const parsed = readRecordUpload({ symbol: a.symbol, timezone: a.timezone, records: a.records, csv: a.csv }, str(a.timezone) || "UTC");
      const { ds, created } = await uploadTarget({ ...a, symbol: parsed.symbol }, member, "other");
      if (ds.data_kind === "ohlcv") throw new ToolError(`“${ds.name}” is an OHLCV dataset. Use upload_bars for bars, or file records under another dataset.`);
      const { symbol, records, errors } = str(a.timezone) ? parsed : readRecordUpload({ symbol: parsed.symbol, records: a.records, csv: a.csv }, ds.timezone);
      const r = await storeRecords(ds.id, symbol, records);
      await logActivity(member.id, "update", "dataset", ds.id, `stored ${r.stored.toLocaleString("en-US")} ${symbol} records in “${ds.name}”${viaSuffix(member)}`);
      return { stored: r.stored, dataset: ds.name, dataset_id: ds.id, dataset_created: created, symbol, first: r.first, last: r.last, skipped_rows: errors, url: `${origin}/vault/datasets/${ds.id}` };
    },
  },
  {
    name: "get_records",
    title: "Get tick / order-book data",
    description: "Read stored event records (trades, quotes, MBP, MBO…) from any member's dataset, in time order. If the result has `next`, call again with from = next.from and after_seq = next.after_seq for the following page.",
    inputSchema: {
      type: "object",
      properties: {
        dataset: { type: "string", description: "Dataset name or id" },
        symbol: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        after_seq: { type: "number", description: "Paging: from next.after_seq" },
        limit: { type: "number", description: "Default 1,000, max 50,000. Use the REST CSV download for big pulls." },
      },
      required: ["dataset"],
    },
    async run(a, { origin }) {
      const ds = await findDataset(a.dataset);
      const r = await queryRecords(ds.id, {
        symbol: str(a.symbol) || undefined, from: str(a.from) || undefined, to: str(a.to) || undefined,
        after_seq: a.after_seq === undefined || a.after_seq === null ? undefined : Number(a.after_seq), limit: Number(a.limit) || 1000,
      });
      return {
        dataset: ds.name, kind: ds.data_kind, symbol: r.symbol, count: r.records.length, next: r.next,
        records: r.records.map((x) => ({ t: x.t, seq: x.seq, ...x.data })),
        csv_download: r.symbol ? `${origin}/api/vault/datasets/${ds.id}/records?symbol=${encodeURIComponent(r.symbol)}&format=csv&limit=50000` : null,
      };
    },
  },
];

function pick(o: Json | null | undefined, keys: string[]) {
  const out: Json = {};
  for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) out[k] = o[k];
  return out;
}

type RpcMsg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json };

async function handleOne(msg: RpcMsg, ctx: Ctx): Promise<Json | null> {
  const isRequest = msg && typeof msg === "object" && "id" in msg && msg.id !== undefined;
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return isRequest ? rpcError(msg.id ?? null, -32600, "Invalid request") : null;
  if (!isRequest) return null; // notifications (e.g. notifications/initialized) need no reply
  const id = msg.id ?? null;
  switch (msg.method) {
    case "initialize": {
      const requested = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : LATEST_PROTOCOL;
      return rpcResult(id, {
        protocolVersion: requested,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, {
        tools: TOOLS.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { readOnlyHint: !t.write, destructiveHint: false, openWorldHint: false },
        })),
      });
    case "tools/call": {
      const name = str(msg.params?.name);
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${name}`);
      if (tool.write && !atLeast(ctx.member.role, "member"))
        return rpcResult(id, toolText(`Your vault role (${ctx.member.role}) is read-only.`, true));
      const args = (msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {}) as Json;
      try {
        const out = await tool.run(args, ctx);
        return rpcResult(id, toolText(typeof out === "string" ? out : JSON.stringify(out, null, 2), false));
      } catch (e) {
        const expected = e instanceof ToolError || e instanceof ValidationError;
        return rpcResult(id, toolText(expected ? errMsg(e) : `Vault error: ${errMsg(e)}`, true));
      }
    }
    default:
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

function toolText(text: string, isError: boolean) {
  return { content: [{ type: "text", text }], isError };
}
function rpcResult(id: RpcMsg["id"], result: unknown) {
  return { jsonrpc: "2.0", id, result };
}
function rpcError(id: RpcMsg["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/** Handle a POSTed JSON-RPC body (single message or batch). Null = no reply (202). */
export async function handleMcpBody(body: unknown, ctx: Ctx): Promise<unknown | null> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleOne(m as RpcMsg, ctx)))).filter(Boolean);
    return out.length ? out : null;
  }
  return handleOne(body as RpcMsg, ctx);
}

export const MCP_TOOL_DOCS = TOOLS.map((t) => ({ name: t.name, description: t.description, write: !!t.write }));
