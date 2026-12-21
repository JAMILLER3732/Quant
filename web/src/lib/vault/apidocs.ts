// The Research Vault manual, written for people and for AI assistants alike.
// One source, served three ways: the /vault/docs page, GET /api/vault/docs
// (plain Markdown any AI can read) and the MCP tool vault_guide.

import { DATA_KINDS, MAX_BARS_PER_UPLOAD, MAX_RECORDS_PER_UPLOAD } from "./barsparse";

export type ToolDoc = { name: string; description: string; write: boolean };

const n = (x: number) => x.toLocaleString("en-US");

export function API_DOCS(origin: string, tools: ToolDoc[] = []): string {
  const O = origin.replace(/\/$/, "");
  const toolRows = tools.map((t) => `| \`${t.name}\` | ${t.write ? "write" : "read"} | ${t.description.replace(/\|/g, "\\|").replace(/\n/g, " ")} |`).join("\n");
  return `# Research Vault — guide & API reference

Research Vault is an invite-only workspace where a small team logs **futures trading research** for building algorithms: strategy ideas, the pipeline each strategy moves through, backtests and other test runs with full metrics, a research journal, and shared **market data** (OHLCV bars, tick trades, quotes, order-book MBP/MBO and more).

Site: ${O}/vault · This document: ${O}/api/vault/docs (plain Markdown) · Page: ${O}/vault/docs

---

## 1. Concepts

| Thing | What it is |
|---|--- |
| **Strategy** | A trading idea with a hypothesis, entry/exit/risk rules, instruments, timeframe, parameters and a pipeline **stage** (by default: idea → research → data → features → backtest → walk-forward/OOS → paper → live → retired; admins can rename or add stages, so call \`vault_overview\` or \`GET /api/vault/config\` for the current list). Identified by a \`slug\`. |
| **Experiment** | One test run of a strategy: backtest, walk-forward, Monte Carlo, optimization, sensitivity, paper or live. Holds settings (instrument, timeframe, dates, costs, parameters), the **trade list**, computed **metrics**, notes and a **verdict** (pending, promising, pass, inconclusive, fail, invalid). |
| **Journal entry** | A note: observation, hypothesis, post-mortem, decision, idea… optionally linked to a strategy and/or experiment; team-visible or private. |
| **Dataset** | A named container of market data from one source at one granularity, with metadata (vendor, data kind, resolution, session, time zone, roll method, adjustment, quality notes). Experiments can say which dataset they were tested on. |
| **Bars** | OHLCV rows stored in a dataset of kind \`ohlcv\`. |
| **Records** | Event-level rows stored in any other kind of dataset (trades, quotes, MBP, MBO, stats, other). Every field is kept. |
| **Member** | A person on the team. Roles: owner > admin > member (can write) > viewer (read only). |

Pages: /vault/strategies, /vault/pipeline, /vault/experiments, /vault/journal, /vault/datasets, /vault/team, /vault/settings, /vault/docs.

**Sharing:** everything except private journal entries and private library pages is visible to the whole team. **Any member can read, query, backtest on and download any other member's datasets.** Only the dataset's creator or an admin can delete stored data.

### Data kinds

| kind | Stored as | Typical fields |
|---|---|---|
${DATA_KINDS.map((k) => `| \`${k.id}\` | ${k.id === "ohlcv" ? "bars" : "records"} | ${k.desc} |`).join("\n")}

---

## 2. Connecting an AI assistant or script

Every member creates their own **API key** under **Settings → API keys & Claude** (${O}/vault/settings). Keys start with \`vk_\`, are shown once, act as that member (same role and permissions), and can be revoked at any time. Anything written with a key is attributed to its owner and marked "(via *key name*)" in the activity feed.

### Claude Code (one line, once)

\`\`\`bash
claude mcp add --transport http vault ${O}/api/vault/mcp --header "Authorization: Bearer vk_YOUR_KEY"
\`\`\`

Then ask Claude things like *"upload this backtest to the vault under the ORB strategy"*, *"store these ES 1-minute bars in the vault"* or *"pull NQ 5m bars from the vault for 2024 and backtest my idea on them"*.

### Claude Desktop / other MCP clients

Server URL \`${O}/api/vault/mcp\`, transport *Streamable HTTP*, header \`Authorization: Bearer vk_…\`. The server is stateless JSON-RPC 2.0 (methods: initialize, tools/list, tools/call, ping).

### Any language (REST)

Send the same header to the REST endpoints in section 5:

\`\`\`bash
curl -H "Authorization: Bearer vk_YOUR_KEY" "${O}/api/vault/r/strategies?q=orb"
\`\`\`

---

## 3. How an AI should organize things (house rules)

Follow these so the vault stays tidy without anyone sorting it by hand:

1. **Look before you write.** Call \`list_strategies\` / \`list_datasets\` first and reuse what exists. Match by meaning, not only exact name; ask the user when two candidates fit.
2. **Strategies:** one strategy per distinct idea. A new parameter set or a re-test is an **experiment**, not a new strategy. A materially different rule set is a new strategy (mention the parent in its summary).
3. **Experiments:** title them \`<strategy short name> <what changed> <sample> <years>\`, e.g. \`ORB 30m IS 2019–2023\` or \`ORB 30m stop=8t OOS 2024\`. Always send the full per-trade P&L list so the vault computes the metrics itself. Put the parameters in \`params\`, the costs in \`commission\` / \`slippage_ticks\`, the code version in \`code_ref\`, link the \`dataset\` used, and set \`sample\` correctly (in-sample vs out-of-sample matters). Leave the \`verdict\` as \`pending\` unless the user says otherwise.
4. **Datasets — naming convention:** \`ROOT · kind [resolution] · Vendor\`, e.g. \`ES · ohlcv 1m · Databento\`, \`NQ · mbo · Databento\`, \`CL · trades · Rithmic\`. One dataset per root symbol + kind + resolution + vendor; individual contracts (ESH5, ESM5…) or a continuous series (ES) are **symbols inside** it. Upload tools file data under this name automatically (and create the dataset, tagged \`auto\`) when you leave \`dataset\` out and pass \`symbol\`, \`kind\`, \`resolution\` and \`vendor\`.
5. **Market data hygiene:** give the time zone of timestamps that have no offset (most platform exports are exchange time: \`America/Chicago\` for CME). Send big histories in chunks, oldest first. Write gaps, bad ticks, roll details and adjustment in the dataset's quality notes.
6. **Notes:** write findings, surprises and decisions as journal entries (\`add_note\`) linked to the strategy/experiment, in plain English.
7. **Only upload what the user asked for**; everything is shared with the team.

---

## 4. MCP tools

${toolRows ? `| Tool | Access | What it does |\n|---|---|---|\n${toolRows}` : "Call `tools/list` on the MCP endpoint for the current list."}

Write tools need the **member** role or higher.

---

## 5. REST API

Base: \`${O}/api/vault\`. JSON in and out unless noted. Auth: \`Authorization: Bearer vk_…\` (or the browser session). Errors return \`{"error": "…"}\` with status 400/401/403/404/422/500.

### Research records — \`/r/{resource}\`

\`resource\` is one of \`strategies\`, \`experiments\`, \`entries\` (journal), \`datasets\`, \`library\` (methodology pages, study notes and formulas).

| Method & path | Key? | Purpose |
|---|---|---|
| \`GET /r/{resource}\` | yes | List. Query: \`q\` (search), \`sort\`, \`dir=asc\\|desc\`, \`limit\`, \`offset\`, \`full=1\` (include heavy fields such as trades), plus filters below. |
| \`GET /r/{resource}/{id}\` | yes | One record (strategies also by slug). |
| \`POST /r/{resource}\` | yes | Create. Body = fields below. Returns \`{item}\`. |
| \`PATCH /r/{resource}/{id}\` | yes | Update only the fields sent. |
| \`DELETE /r/{resource}/{id}\` | website only | Delete. |

**Filters:** strategies \`stage, status, owner_id, tag, instrument, style\` · experiments \`strategy_id, dataset_id, verdict, run_type, sample, instrument, tag\` · entries \`kind, strategy_id, experiment_id, created_by, tag\` · datasets \`vendor, data_kind, symbol, tag\` · library \`section, topic, strategy_id, created_by, tag\`.

**Fields**

- **strategies:** \`name\`*, \`slug\`, \`summary\`, \`hypothesis\`, \`stage\`, \`status\`, \`priority\` (int), \`style\`, \`instruments\` (string[]), \`timeframe\`, \`session\`, \`entry_rules\`, \`exit_rules\`, \`risk_rules\`, \`notes_md\`, \`params\` (object), \`checklist\`, \`repo_url\`, \`version\`, \`tags\` (string[]), \`custom\` (object), \`pinned\`.
- **experiments:** \`title\`*, \`strategy_id\`, \`dataset_id\`, \`run_type\`, \`sample\`, \`status\`, \`verdict\`, \`code_ref\`, \`instrument\`, \`timeframe\`, \`period_start\`, \`period_end\` (YYYY-MM-DD), \`params\` (object), \`commission\`, \`slippage_ticks\`, \`contracts\`, \`initial_capital\`, \`metrics\` (object of numbers; keys as in section 7), \`trades\` (array of \`{pnl, t?, side?, sym?}\`), \`notes_md\`, \`tags\`, \`custom\`. *Through REST the metrics are stored as sent; the MCP tool \`upload_backtest\` computes them from the trades for you.*
- **entries:** \`title\`*, \`kind\`, \`content_md\`, \`strategy_id\`, \`experiment_id\`, \`confidence\` (1–5), \`visibility\` (\`team\`\\|\`private\`), \`tags\`, \`custom\`, \`pinned\`.
- **datasets:** \`name\`*, \`data_kind\`, \`vendor\`, \`symbols\`, \`bar_type\`, \`resolution\`, \`roll_method\`, \`adjustment\`, \`session\`, \`timezone\`, \`start_date\`, \`end_date\`, \`location\`, \`quality_notes\`, \`tags\`, \`custom\`. Lists also return \`stored_rows\` and \`experiment_count\`.
- **library:** \`title\`*, \`section\` (\`methodology\`\\|\`note\`\\|\`math\`), \`topic\`, \`summary\`, \`formula\` (LaTeX, or plain typing such as \`mean(r) / stdev(r)\`), \`content_md\` (formulas between \`$$\` signs), \`strategy_id\`, \`visibility\` (\`team\`\\|\`private\`), \`tags\`, \`pinned\`.

(* required)

### Market data

| Method & path | Key? | Purpose |
|---|---|---|
| \`GET /datasets/{id}/bars?summary=1\` | yes | Symbols, row counts and time ranges stored in the dataset (bars and records). |
| \`GET /datasets/{id}/bars\` | yes | Bars. Query: \`symbol\`, \`from\`, \`to\` (date or ISO time, inclusive), \`limit\` (default 5,000, max 50,000), \`order=asc\\|desc\`, \`format=json\\|csv\`. JSON: \`{symbol, bars:[{t,o,h,l,c,v}], truncated, next}\`. |
| \`POST /datasets/{id}/bars\` | yes | Store bars (≤ ${n(MAX_BARS_PER_UPLOAD)} per request). JSON \`{symbol, timezone?, bars:[…]}\` or \`{symbol, timezone?, csv:"…"}\`, or a raw CSV body with \`?symbol=ES&timezone=America/Chicago\`. Same-time bars are overwritten. |
| \`DELETE /datasets/{id}/bars?symbol=&from=&to=\` | website only | Delete bars (dataset creator or admin). |
| \`GET /datasets/{id}/records?summary=1\` | yes | Symbols, counts, time range and field names of stored records. |
| \`GET /datasets/{id}/records\` | yes | Records in time order. Query: \`symbol\`, \`from\`, \`to\`, \`after_seq\`, \`limit\`, \`format=json\\|csv\`. JSON: \`{symbol, records:[{t, seq, data}], next}\`. |
| \`POST /datasets/{id}/records\` | yes | Store records (≤ ${n(MAX_RECORDS_PER_UPLOAD)} per request). JSON \`{symbol, timezone?, records:[{ts_event, …}]}\` or \`{symbol, csv}\`, or a raw CSV body. |
| \`DELETE /datasets/{id}/records?symbol=&from=&to=\` | website only | Delete records (dataset creator or admin). |
| \`GET /storage\` | yes | Database size used and the plan limit, in bytes. |

**Bars format.** JSON items may be \`{t, o, h, l, c, v}\`, \`{time, open, high, low, close, volume}\` or \`[t, o, h, l, c, v]\`. CSV needs a header; recognised columns: \`time\` / \`datetime\` / \`timestamp\` / \`ts_event\` (or separate \`date\` + \`time\`), \`open\`, \`high\`, \`low\`, \`close\` (or \`last\`/\`price\`), \`volume\`, optional \`symbol\`. Exports from TradingView, NinjaTrader, Sierra Chart, Databento and Polygon work as-is.

**Records format.** Each record needs a time field (\`ts_event\`, \`ts\`, \`timestamp\`, \`time\` or \`ts_recv\`); every other field is stored untouched, so Databento-style MBO columns (\`action, side, price, size, order_id, flags, sequence, channel_id\`) and MBP depth columns (\`bid_px_00, ask_px_00, bid_sz_00…\`) all survive. Include \`sequence\` when the source has one: records are keyed by (symbol, time, sequence), so re-uploads overwrite instead of duplicating. Without it, the position among records with the same timestamp is used.

**Times.** Accepted: ISO 8601 with \`Z\` or an offset, unix seconds or milliseconds, \`YYYY-MM-DD HH:MM[:SS]\`, \`MM/DD/YYYY HH:MM [AM/PM]\`, \`YYYYMMDD HHMMSS\`. Times without an offset are read in \`timezone\` (default: the dataset's time zone, else UTC). Everything is stored and returned in **UTC**. Precision is microseconds; for nanosecond feeds keep the original value in another field (e.g. \`ts_event_ns\`).

**Paging.** When a response is cut by \`limit\`, JSON has \`next\` (CSV has header \`X-Next\`); repeat the request with those query values to get the next page. Example download loop:

\`\`\`bash
URL="${O}/api/vault/datasets/3/bars?symbol=ES&format=csv&limit=50000"
curl -sD h.txt -H "Authorization: Bearer $VAULT_KEY" "$URL" > es_part1.csv
grep -i '^x-next:' h.txt   # e.g. x-next: from=2021-06-01T14%3A31%3A00.001Z → append "&from=…" for part 2
\`\`\`

**Uploading a big file** in chunks (header kept on every chunk):

\`\`\`bash
tail -n +2 ES_1m.csv | split -l 50000 - part_
for f in part_*; do
  (head -1 ES_1m.csv; cat "$f") | curl -s -X POST -H "Authorization: Bearer $VAULT_KEY" -H "Content-Type: text/csv" \\
    --data-binary @- "${O}/api/vault/datasets/3/bars?symbol=ES&timezone=America/Chicago"; echo
done
\`\`\`

**Python**

\`\`\`python
import os, requests, pandas as pd
V = "${O}/api/vault"; H = {"Authorization": f"Bearer {os.environ['VAULT_KEY']}"}
# read any member's bars
r = requests.get(f"{V}/datasets/3/bars", params={"symbol": "ES", "from": "2024-01-01", "limit": 50000}, headers=H).json()
df = pd.DataFrame(r["bars"]).rename(columns={"t": "time", "o": "open", "h": "high", "l": "low", "c": "close", "v": "volume"})
# log a backtest
requests.post(f"{V}/r/experiments", headers=H, json={
  "title": "ORB 30m IS 2019–2023", "strategy_id": 1, "dataset_id": 3, "run_type": "backtest", "sample": "in-sample",
  "instrument": "ES", "timeframe": "5m", "trades": [{"pnl": 212.5, "t": "2019-01-02T15:10:00Z"}],
  "metrics": {"sharpe": 1.4}, "params": {"or_minutes": 30}})
\`\`\`

### Other endpoints

| Method & path | Key? | Purpose |
|---|---|---|
| \`GET /config\` | yes | Workspace settings: pipeline stages, run types, samples, verdicts, instruments, metric names, journal kinds. |
| \`GET /search?q=\` | yes | Search across strategies, experiments, journal and datasets. |
| \`POST /mcp\` | key only | MCP server (section 2). |
| \`GET /docs\` | public | This document as Markdown. |
| \`GET /keys\`, \`POST /keys\`, \`DELETE /keys/{id}\` | website only | Manage your API keys. |

---

## 6. Storage

Everything lives in one Postgres database. Rough sizes: an OHLCV bar ≈ 100 bytes with its index (≈ 10 million bars per GB); an MBO/MBP record ≈ 250–500 bytes depending on its fields (≈ 2–4 million records per GB). One active futures contract produces several hundred thousand to several million MBO messages per session, so keep **full MBO/MBP histories with the vendor** (record their location in the dataset's \`location\` field) and upload the days or windows you research. \`GET /storage\` and the Datasets page show the space used.

---

## 7. Metrics computed from trades

\`net_pnl, trades, win_rate, profit_factor, avg_trade, avg_win, avg_loss, payoff_ratio, expectancy_r, max_drawdown, max_dd_pct, recovery_factor, max_consec_losses, largest_loss, t_stat, sharpe, sortino, cagr, calmar\`, plus the equity curve, drawdown, monthly returns, P&L histogram and a shuffled-order Monte Carlo on the experiment page. Sharpe, Sortino, CAGR and Calmar are annualised from daily P&L and need trade times (they are empty without them); CAGR and percentage drawdown also need \`initial_capital\`.
`;
}
