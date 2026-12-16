// Workspace configuration: everything an admin can customize for the whole
// group. Stored as one JSONB document (vault_config key 'workspace') and
// merged over these defaults, so new options appear automatically.

export type CustomFieldType =
  | "text"
  | "longtext"
  | "number"
  | "select"
  | "multiselect"
  | "bool"
  | "date"
  | "url";

export type CustomField = {
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  required?: boolean;
  help?: string;
};

export type Stage = {
  id: string;
  label: string;
  color: string;
  description: string;
  gates: string[]; // checklist items that should be satisfied before promotion
};

export type EntryKind = {
  id: string;
  label: string;
  icon: string;
  color: string;
  template: string;
};

export type Verdict = { id: string; label: string; color: string };

export type Instrument = {
  symbol: string;
  name: string;
  exchange: string;
  assetClass: string;
  tickSize: number;
  tickValue: number;
  currency: string;
  hours: string;
  margin?: number;
  micro?: string;
};

export type MetricDef = {
  key: string;
  label: string;
  format: "money" | "pct" | "ratio" | "int" | "num";
  higherIsBetter: boolean;
  builtin?: boolean;
};

export type TagDef = { name: string; color: string };

export type ResourceKey = "strategies" | "entries" | "experiments" | "datasets";

export type WorkspaceConfig = {
  name: string;
  tagline: string;
  motd: string;
  stages: Stage[];
  entryKinds: EntryKind[];
  verdicts: Verdict[];
  styles: string[];
  timeframes: string[];
  sessions: string[];
  statuses: string[];
  runTypes: string[];
  samples: string[];
  barTypes: string[];
  rollMethods: string[];
  adjustments: string[];
  vendors: string[];
  instruments: Instrument[];
  tags: TagDef[];
  metrics: MetricDef[];
  customFields: Record<ResourceKey, CustomField[]>;
};

export const DEFAULT_STAGES: Stage[] = [
  {
    id: "idea",
    label: "Idea",
    color: "#a9b1d6",
    description: "Raw observation or hypothesis. Cheap to create, cheap to kill.",
    gates: ["Hypothesis written as a falsifiable statement", "Economic rationale for the edge stated"],
  },
  {
    id: "research",
    label: "Research",
    color: "#7aa2f7",
    description: "Exploratory data analysis, literature review, feasibility.",
    gates: ["EDA notebook linked", "Prior art / literature logged", "Instrument + timeframe chosen"],
  },
  {
    id: "data",
    label: "Data",
    color: "#2ac3de",
    description: "Acquire, clean and validate data. Roll / adjustment method decided.",
    gates: ["Dataset registered", "Roll method + back-adjustment documented", "Gaps / bad ticks checked"],
  },
  {
    id: "features",
    label: "Features",
    color: "#bb9af7",
    description: "Signal / feature engineering, labeling, no look-ahead checks.",
    gates: ["Features free of look-ahead bias", "Signal IC / hit-rate measured"],
  },
  {
    id: "backtest",
    label: "Backtest",
    color: "#e0af68",
    description: "In-sample backtest with realistic costs and slippage.",
    gates: ["Commission + slippage modeled", "> 100 trades in sample", "Parameter sensitivity checked"],
  },
  {
    id: "validation",
    label: "Walk-Forward / OOS",
    color: "#ff9e64",
    description: "Out-of-sample, walk-forward, Monte Carlo and robustness tests.",
    gates: ["Walk-forward efficiency > 50%", "OOS Sharpe within 50% of IS", "Monte Carlo DD acceptable"],
  },
  {
    id: "paper",
    label: "Paper Trading",
    color: "#9ece6a",
    description: "Forward test on live data with simulated fills.",
    gates: ["≥ 30 paper trades", "Live fills vs. backtest fills reconciled"],
  },
  {
    id: "live",
    label: "Live",
    color: "#73daca",
    description: "Trading real capital. Monitor for decay.",
    gates: ["Kill-switch / max loss rules set", "Position sizing approved"],
  },
  {
    id: "retired",
    label: "Retired",
    color: "#565f89",
    description: "Killed or decayed. Keep the post-mortem — failures are data.",
    gates: ["Post-mortem written"],
  },
];

export const DEFAULT_ENTRY_KINDS: EntryKind[] = [
  { id: "note", label: "Note", icon: "📝", color: "#a9b1d6", template: "" },
  {
    id: "hypothesis",
    label: "Hypothesis",
    icon: "💡",
    color: "#e0af68",
    template:
      "## Hypothesis\n\nIf ___, then ___, because ___.\n\n## Why would this edge exist?\n\n- \n\n## How to falsify\n\n- [ ] \n",
  },
  {
    id: "experiment",
    label: "Experiment Log",
    icon: "🧪",
    color: "#7aa2f7",
    template:
      "## Objective\n\n\n## Setup\n\n| Param | Value |\n|---|---|\n| Instrument | |\n| Timeframe | |\n| Period | |\n\n## Results\n\n\n## Takeaways\n\n- \n\n## Next steps\n\n- [ ] \n",
  },
  {
    id: "observation",
    label: "Market Observation",
    icon: "👁",
    color: "#2ac3de",
    template: "## What I saw\n\n\n## Context (session, news, vol regime)\n\n\n## Is it tradeable?\n\n",
  },
  {
    id: "bug",
    label: "Bug / Issue",
    icon: "🐛",
    color: "#f7768e",
    template:
      "## Symptom\n\n\n## Repro\n\n```python\n\n```\n\n## Root cause\n\n\n## Fix\n\n\n## Did it change any past results?\n\n",
  },
  {
    id: "decision",
    label: "Decision Record",
    icon: "⚖️",
    color: "#bb9af7",
    template: "## Context\n\n\n## Decision\n\n\n## Alternatives considered\n\n- \n\n## Consequences\n\n",
  },
  {
    id: "literature",
    label: "Paper / Literature",
    icon: "📚",
    color: "#9ece6a",
    template: "**Source:** \n**Authors:** \n**Year:** \n\n## Key claim\n\n\n## Method\n\n\n## Relevance to our pipeline\n\n",
  },
  {
    id: "postmortem",
    label: "Post-mortem",
    icon: "🪦",
    color: "#565f89",
    template:
      "## What happened\n\n\n## Timeline\n\n- \n\n## Why the edge failed / decayed\n\n\n## Lessons\n\n- \n",
  },
  {
    id: "trade-review",
    label: "Trade Review",
    icon: "📈",
    color: "#73daca",
    template:
      "| Field | Value |\n|---|---|\n| Instrument | |\n| Side | |\n| Entry | |\n| Exit | |\n| P&L | |\n\n## Did the system behave as designed?\n\n\n## Execution notes (slippage, fills)\n\n",
  },
];

export const DEFAULT_INSTRUMENTS: Instrument[] = [
  { symbol: "ES", name: "E-mini S&P 500", exchange: "CME", assetClass: "Equity Index", tickSize: 0.25, tickValue: 12.5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "MES" },
  { symbol: "NQ", name: "E-mini Nasdaq-100", exchange: "CME", assetClass: "Equity Index", tickSize: 0.25, tickValue: 5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "MNQ" },
  { symbol: "YM", name: "E-mini Dow ($5)", exchange: "CBOT", assetClass: "Equity Index", tickSize: 1, tickValue: 5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "MYM" },
  { symbol: "RTY", name: "E-mini Russell 2000", exchange: "CME", assetClass: "Equity Index", tickSize: 0.1, tickValue: 5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "M2K" },
  { symbol: "MES", name: "Micro E-mini S&P 500", exchange: "CME", assetClass: "Equity Index", tickSize: 0.25, tickValue: 1.25, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "MNQ", name: "Micro E-mini Nasdaq-100", exchange: "CME", assetClass: "Equity Index", tickSize: 0.25, tickValue: 0.5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "CL", name: "Crude Oil (WTI)", exchange: "NYMEX", assetClass: "Energy", tickSize: 0.01, tickValue: 10, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "MCL" },
  { symbol: "NG", name: "Henry Hub Natural Gas", exchange: "NYMEX", assetClass: "Energy", tickSize: 0.001, tickValue: 10, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "GC", name: "Gold", exchange: "COMEX", assetClass: "Metals", tickSize: 0.1, tickValue: 10, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "MGC" },
  { symbol: "SI", name: "Silver", exchange: "COMEX", assetClass: "Metals", tickSize: 0.005, tickValue: 25, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "HG", name: "Copper", exchange: "COMEX", assetClass: "Metals", tickSize: 0.0005, tickValue: 12.5, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "ZN", name: "10-Year T-Note", exchange: "CBOT", assetClass: "Rates", tickSize: 0.015625, tickValue: 15.625, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "ZB", name: "30-Year T-Bond", exchange: "CBOT", assetClass: "Rates", tickSize: 0.03125, tickValue: 31.25, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "ZF", name: "5-Year T-Note", exchange: "CBOT", assetClass: "Rates", tickSize: 0.0078125, tickValue: 7.8125, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "6E", name: "Euro FX", exchange: "CME", assetClass: "FX", tickSize: 0.00005, tickValue: 6.25, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET", micro: "M6E" },
  { symbol: "6J", name: "Japanese Yen", exchange: "CME", assetClass: "FX", tickSize: 0.0000005, tickValue: 6.25, currency: "USD", hours: "Sun–Fri 18:00–17:00 ET" },
  { symbol: "ZC", name: "Corn", exchange: "CBOT", assetClass: "Grains", tickSize: 0.25, tickValue: 12.5, currency: "USD", hours: "Sun–Fri 19:00–07:45, 08:30–13:20 CT" },
  { symbol: "ZS", name: "Soybeans", exchange: "CBOT", assetClass: "Grains", tickSize: 0.25, tickValue: 12.5, currency: "USD", hours: "Sun–Fri 19:00–07:45, 08:30–13:20 CT" },
];

export const BUILTIN_METRICS: MetricDef[] = [
  { key: "net_pnl", label: "Net P&L", format: "money", higherIsBetter: true, builtin: true },
  { key: "trades", label: "Trades", format: "int", higherIsBetter: true, builtin: true },
  { key: "win_rate", label: "Win rate", format: "pct", higherIsBetter: true, builtin: true },
  { key: "profit_factor", label: "Profit factor", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "avg_trade", label: "Avg trade", format: "money", higherIsBetter: true, builtin: true },
  { key: "avg_win", label: "Avg win", format: "money", higherIsBetter: true, builtin: true },
  { key: "avg_loss", label: "Avg loss", format: "money", higherIsBetter: true, builtin: true },
  { key: "payoff_ratio", label: "Payoff ratio", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "expectancy_r", label: "Expectancy (R)", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "max_drawdown", label: "Max drawdown", format: "money", higherIsBetter: true, builtin: true },
  { key: "max_dd_pct", label: "Max DD %", format: "pct", higherIsBetter: true, builtin: true },
  { key: "sharpe", label: "Sharpe (ann.)", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "sortino", label: "Sortino (ann.)", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "cagr", label: "CAGR", format: "pct", higherIsBetter: true, builtin: true },
  { key: "calmar", label: "Calmar", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "recovery_factor", label: "Recovery factor", format: "ratio", higherIsBetter: true, builtin: true },
  { key: "max_consec_losses", label: "Max consec. losses", format: "int", higherIsBetter: false, builtin: true },
  { key: "largest_loss", label: "Largest loss", format: "money", higherIsBetter: true, builtin: true },
  { key: "t_stat", label: "t-stat (mean trade)", format: "ratio", higherIsBetter: true, builtin: true },
];

export const DEFAULT_CONFIG: WorkspaceConfig = {
  name: "research-vault",
  tagline: "futures algo research pipeline",
  motd: "",
  stages: DEFAULT_STAGES,
  entryKinds: DEFAULT_ENTRY_KINDS,
  verdicts: [
    { id: "pending", label: "Pending", color: "#a9b1d6" },
    { id: "promising", label: "Promising", color: "#9ece6a" },
    { id: "pass", label: "Pass", color: "#73daca" },
    { id: "inconclusive", label: "Inconclusive", color: "#e0af68" },
    { id: "fail", label: "Fail", color: "#f7768e" },
    { id: "invalid", label: "Invalid (bug)", color: "#565f89" },
  ],
  styles: [
    "Trend following",
    "Mean reversion",
    "Breakout",
    "Momentum",
    "Statistical arbitrage",
    "Spread / calendar",
    "Carry / term structure",
    "Seasonality",
    "Order flow / microstructure",
    "Volatility",
    "Machine learning",
    "Market making",
  ],
  timeframes: ["tick", "1s", "1m", "3m", "5m", "15m", "30m", "1h", "4h", "1D", "1W"],
  sessions: ["RTH", "ETH / Globex", "24h", "Asia", "London", "NY open", "Custom"],
  statuses: ["active", "on-hold", "blocked", "archived"],
  runTypes: ["backtest", "walk-forward", "monte-carlo", "optimization", "paper", "live", "sensitivity"],
  samples: ["in-sample", "out-of-sample", "walk-forward", "full-history", "live"],
  barTypes: ["Time", "Tick", "Volume", "Range", "Renko", "Dollar", "Heikin-Ashi", "Order book (L2)", "Trades (L1)"],
  rollMethods: ["Volume-based", "Open-interest-based", "Fixed days before expiry", "Calendar (front month)", "No roll (single contract)"],
  adjustments: ["Back-adjusted (difference / Panama)", "Ratio-adjusted", "Unadjusted (spliced)", "Perpetual / weighted"],
  vendors: ["Databento", "CQG", "Rithmic", "IQFeed", "Norgate", "Kinetick", "TradeStation", "Interactive Brokers", "Polygon", "CME DataMine", "Custom / in-house"],
  instruments: DEFAULT_INSTRUMENTS,
  tags: [
    { name: "promising", color: "#9ece6a" },
    { name: "needs-review", color: "#e0af68" },
    { name: "overfit-risk", color: "#f7768e" },
    { name: "regime-dependent", color: "#bb9af7" },
    { name: "low-capacity", color: "#ff9e64" },
  ],
  metrics: BUILTIN_METRICS,
  customFields: { strategies: [], entries: [], experiments: [], datasets: [] },
};

/** Merge a stored (possibly partial / older) config over the defaults. */
export function mergeConfig(stored: Partial<WorkspaceConfig> | null | undefined): WorkspaceConfig {
  const s = stored ?? {};
  const out = { ...DEFAULT_CONFIG, ...s } as WorkspaceConfig;
  out.customFields = { ...DEFAULT_CONFIG.customFields, ...(s.customFields ?? {}) };
  // Builtin metrics always exist; stored copies may toggle labels/order.
  const metrics = Array.isArray(s.metrics) ? [...s.metrics] : [...BUILTIN_METRICS];
  for (const b of BUILTIN_METRICS) if (!metrics.some((m) => m.key === b.key)) metrics.push(b);
  out.metrics = metrics;
  return out;
}

export function stageById(cfg: WorkspaceConfig, id: string): Stage {
  return cfg.stages.find((s) => s.id === id) ?? { id, label: id, color: "#888", description: "", gates: [] };
}

export function kindById(cfg: WorkspaceConfig, id: string): EntryKind {
  return cfg.entryKinds.find((k) => k.id === id) ?? { id, label: id, icon: "📝", color: "#888", template: "" };
}

export function verdictById(cfg: WorkspaceConfig, id: string): Verdict {
  return cfg.verdicts.find((v) => v.id === id) ?? { id, label: id, color: "#888" };
}

export function tagColor(cfg: WorkspaceConfig, name: string): string | undefined {
  return cfg.tags.find((t) => t.name.toLowerCase() === name.toLowerCase())?.color;
}
