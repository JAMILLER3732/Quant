// Row shapes as returned by /api/vault/r/* (NUMERIC columns arrive as strings).
export type Base = {
  id: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  author: string | null;
  author_color: string | null;
  comment_count: number;
  custom: Record<string, unknown>;
  tags: string[];
};

export type Strategy = Base & {
  name: string;
  slug: string;
  summary: string;
  hypothesis: string;
  stage: string;
  status: string;
  priority: number;
  style: string;
  instruments: string[];
  timeframe: string;
  session: string;
  entry_rules: string;
  exit_rules: string;
  risk_rules: string;
  notes_md: string;
  params: Record<string, unknown>;
  checklist: Record<string, boolean>;
  repo_url: string;
  version: string;
  pinned: boolean;
  owner_id: number | null;
  owner_name: string | null;
  experiment_count: number;
  entry_count: number;
  best_sharpe: number | null;
};

export type Entry = Base & {
  title: string;
  kind: string;
  content_md: string;
  strategy_id: number | null;
  experiment_id: number | null;
  confidence: number | null;
  pinned: boolean;
  visibility: "team" | "private";
  strategy_name: string | null;
  strategy_slug: string | null;
  experiment_title: string | null;
};

/** A page in the Methodology section: methodology, study note or formula. */
export type LibraryItem = Omit<Base, "custom"> & {
  title: string;
  section: "methodology" | "note" | "math";
  topic: string;
  summary: string;
  formula: string;
  content_md: string;
  strategy_id: number | null;
  pinned: boolean;
  visibility: "team" | "private";
  strategy_name: string | null;
  strategy_slug: string | null;
};

export type Experiment = Base & {
  title: string;
  strategy_id: number | null;
  dataset_id: number | null;
  run_type: string;
  sample: string;
  status: string;
  verdict: string;
  code_ref: string;
  instrument: string;
  timeframe: string;
  period_start: string | null;
  period_end: string | null;
  params: Record<string, unknown>;
  commission: string | null;
  slippage_ticks: string | null;
  contracts: string | null;
  initial_capital: string | null;
  metrics: Record<string, number | null>;
  trades?: { t?: string; pnl: number; side?: string; sym?: string }[];
  trade_count: number;
  notes_md: string;
  strategy_name: string | null;
  strategy_slug: string | null;
  dataset_name: string | null;
};

export type Dataset = Base & {
  name: string;
  vendor: string;
  symbols: string[];
  bar_type: string;
  resolution: string;
  roll_method: string;
  adjustment: string;
  session: string;
  timezone: string;
  start_date: string | null;
  end_date: string | null;
  location: string;
  quality_notes: string;
  data_kind: string;
  experiment_count: number;
  stored_rows: number;
};

export type MemberLite = {
  id: number;
  username: string;
  display_name: string;
  role: "owner" | "admin" | "member" | "viewer";
  avatar_color: string;
  bio: string;
  disabled: boolean;
  created_at: string;
  last_seen_at: string | null;
  invited_by_name?: string | null;
  entry_count?: number;
  experiment_count?: number;
  strategy_count?: number;
};

export type Activity = {
  id: number;
  member_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  summary: string;
  created_at: string;
  username: string | null;
  author: string | null;
  avatar_color: string | null;
};
