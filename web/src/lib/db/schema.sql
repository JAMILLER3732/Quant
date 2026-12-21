-- Phase 4 schema: admin-authored blog/research posts.
-- Applied once via `npm run db:migrate` (see src/lib/db/migrate.ts).

CREATE TABLE IF NOT EXISTS posts (
  id            SERIAL PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  excerpt       TEXT NOT NULL DEFAULT '',
  content_md    TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'Market Commentary',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  author        TEXT NOT NULL DEFAULT 'Quant Research Team',
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_posts_status_published_at ON posts (status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_slug ON posts (slug);

-- ---------------------------------------------------------------------------
-- Research Vault: invite-only workspace for logging futures-algo research.
-- Everything below is idempotent; re-running the migration is safe.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS vault_members (
  id             SERIAL PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  display_name   TEXT NOT NULL DEFAULT '',
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member', 'viewer')),
  avatar_color   TEXT NOT NULL DEFAULT '#7aa2f7',
  bio            TEXT NOT NULL DEFAULT '',
  prefs          JSONB NOT NULL DEFAULT '{}'::jsonb,
  disabled       BOOLEAN NOT NULL DEFAULT false,
  session_epoch  INTEGER NOT NULL DEFAULT 0,
  invited_by     INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  last_seen_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vault_invites (
  id          SERIAL PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  role        TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member', 'viewer')),
  note        TEXT NOT NULL DEFAULT '',
  max_uses    INTEGER NOT NULL DEFAULT 1,
  uses        INTEGER NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ,
  revoked     BOOLEAN NOT NULL DEFAULT false,
  created_by  INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Workspace-wide configuration (pipeline stages, entry types, custom fields,
-- instruments, tags...). One JSONB document per key.
CREATE TABLE IF NOT EXISTS vault_config (
  key         TEXT PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_by  INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Algorithm / strategy projects moving through the research pipeline.
CREATE TABLE IF NOT EXISTS vault_strategies (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  summary       TEXT NOT NULL DEFAULT '',
  hypothesis    TEXT NOT NULL DEFAULT '',
  stage         TEXT NOT NULL DEFAULT 'idea',
  status        TEXT NOT NULL DEFAULT 'active',
  priority      INTEGER NOT NULL DEFAULT 2,
  style         TEXT NOT NULL DEFAULT '',
  instruments   TEXT[] NOT NULL DEFAULT '{}',
  timeframe     TEXT NOT NULL DEFAULT '',
  session       TEXT NOT NULL DEFAULT '',
  entry_rules   TEXT NOT NULL DEFAULT '',
  exit_rules    TEXT NOT NULL DEFAULT '',
  risk_rules    TEXT NOT NULL DEFAULT '',
  notes_md      TEXT NOT NULL DEFAULT '',
  params        JSONB NOT NULL DEFAULT '{}'::jsonb,
  checklist     JSONB NOT NULL DEFAULT '{}'::jsonb,
  repo_url      TEXT NOT NULL DEFAULT '',
  version       TEXT NOT NULL DEFAULT 'v0.1.0',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  custom        JSONB NOT NULL DEFAULT '{}'::jsonb,
  pinned        BOOLEAN NOT NULL DEFAULT false,
  owner_id      INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_by    INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Research journal / lab notebook.
CREATE TABLE IF NOT EXISTS vault_entries (
  id            SERIAL PRIMARY KEY,
  title         TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'note',
  content_md    TEXT NOT NULL DEFAULT '',
  strategy_id   INTEGER REFERENCES vault_strategies(id) ON DELETE SET NULL,
  experiment_id INTEGER,
  confidence    INTEGER,
  tags          TEXT[] NOT NULL DEFAULT '{}',
  custom        JSONB NOT NULL DEFAULT '{}'::jsonb,
  pinned        BOOLEAN NOT NULL DEFAULT false,
  visibility    TEXT NOT NULL DEFAULT 'team' CHECK (visibility IN ('team', 'private')),
  created_by    INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Data sources / datasets used by backtests.
CREATE TABLE IF NOT EXISTS vault_datasets (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  vendor        TEXT NOT NULL DEFAULT '',
  symbols       TEXT[] NOT NULL DEFAULT '{}',
  bar_type      TEXT NOT NULL DEFAULT '',
  resolution    TEXT NOT NULL DEFAULT '',
  roll_method   TEXT NOT NULL DEFAULT '',
  adjustment    TEXT NOT NULL DEFAULT '',
  session       TEXT NOT NULL DEFAULT '',
  timezone      TEXT NOT NULL DEFAULT '',
  start_date    DATE,
  end_date      DATE,
  location      TEXT NOT NULL DEFAULT '',
  quality_notes TEXT NOT NULL DEFAULT '',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  custom        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by    INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Backtest / walk-forward / paper / live runs.
CREATE TABLE IF NOT EXISTS vault_experiments (
  id            SERIAL PRIMARY KEY,
  title         TEXT NOT NULL,
  strategy_id   INTEGER REFERENCES vault_strategies(id) ON DELETE SET NULL,
  dataset_id    INTEGER REFERENCES vault_datasets(id) ON DELETE SET NULL,
  run_type      TEXT NOT NULL DEFAULT 'backtest',
  sample        TEXT NOT NULL DEFAULT 'in-sample',
  status        TEXT NOT NULL DEFAULT 'complete',
  verdict       TEXT NOT NULL DEFAULT 'pending',
  code_ref      TEXT NOT NULL DEFAULT '',
  instrument    TEXT NOT NULL DEFAULT '',
  timeframe     TEXT NOT NULL DEFAULT '',
  period_start  DATE,
  period_end    DATE,
  params        JSONB NOT NULL DEFAULT '{}'::jsonb,
  commission    NUMERIC,
  slippage_ticks NUMERIC,
  contracts     NUMERIC,
  initial_capital NUMERIC,
  metrics       JSONB NOT NULL DEFAULT '{}'::jsonb,
  trades        JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes_md      TEXT NOT NULL DEFAULT '',
  tags          TEXT[] NOT NULL DEFAULT '{}',
  custom        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by    INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vault_comments (
  id           SERIAL PRIMARY KEY,
  target_type  TEXT NOT NULL,
  target_id    INTEGER NOT NULL,
  body         TEXT NOT NULL,
  created_by   INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vault_activity (
  id           SERIAL PRIMARY KEY,
  member_id    INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  action       TEXT NOT NULL,
  target_type  TEXT NOT NULL,
  target_id    INTEGER,
  summary      TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vault_entries_strategy ON vault_entries (strategy_id);
CREATE INDEX IF NOT EXISTS idx_vault_entries_created ON vault_entries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vault_experiments_strategy ON vault_experiments (strategy_id);
CREATE INDEX IF NOT EXISTS idx_vault_comments_target ON vault_comments (target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_vault_activity_created ON vault_activity (created_at DESC);

-- Personal API keys: let a member's own tools (e.g. Claude Code) add research
-- without their password. Only a SHA-256 hash of each key is stored.
CREATE TABLE IF NOT EXISTS vault_api_keys (
  id            SERIAL PRIMARY KEY,
  member_id     INTEGER NOT NULL REFERENCES vault_members(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  prefix        TEXT NOT NULL,
  key_hash      TEXT NOT NULL UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ,
  revoked_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_vault_api_keys_member ON vault_api_keys (member_id);

-- Market data: OHLCV bars stored under a dataset. One row per (dataset,
-- symbol, bar time); re-uploading the same bars overwrites them.
CREATE TABLE IF NOT EXISTS vault_bars (
  dataset_id INTEGER NOT NULL REFERENCES vault_datasets(id) ON DELETE CASCADE,
  symbol     TEXT NOT NULL,
  ts         TIMESTAMPTZ NOT NULL,
  open       DOUBLE PRECISION NOT NULL,
  high       DOUBLE PRECISION NOT NULL,
  low        DOUBLE PRECISION NOT NULL,
  close      DOUBLE PRECISION NOT NULL,
  volume     DOUBLE PRECISION,
  PRIMARY KEY (dataset_id, symbol, ts)
);

-- What kind of market data a dataset holds (ohlcv, trades, tbbo, mbp-1,
-- mbp-10, mbo, other). Added after the first release, hence ALTER.
ALTER TABLE vault_datasets ADD COLUMN IF NOT EXISTS data_kind TEXT NOT NULL DEFAULT 'ohlcv';

-- Event-level market data that is not bars: tick trades, quotes, order book
-- (MBP) and market-by-order (MBO) messages, or anything else with a timestamp.
-- Each record keeps its fields as JSON; seq orders records that share a time.
CREATE TABLE IF NOT EXISTS vault_records (
  dataset_id INTEGER NOT NULL REFERENCES vault_datasets(id) ON DELETE CASCADE,
  symbol     TEXT NOT NULL,
  ts         TIMESTAMPTZ NOT NULL,
  seq        BIGINT NOT NULL DEFAULT 0,
  data       JSONB NOT NULL,
  PRIMARY KEY (dataset_id, symbol, ts, seq)
);

-- Morphe logger (owner only): snapshots the owner's own Morphe tab sends in
-- through the browser extension in web/morphe-extension. Each row is one JSON
-- line, gzip-compressed, so a day's rows for one stream concatenate into a
-- valid .jsonl.gz file. day is the US/Eastern date the row arrived.
CREATE TABLE IF NOT EXISTS vault_morphe_log (
  id       BIGSERIAL PRIMARY KEY,
  day      DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York')::date),
  stream   TEXT NOT NULL,
  url_key  TEXT,
  src      TEXT,
  status   INTEGER,
  t        TIMESTAMPTZ NOT NULL,
  bytes    INTEGER NOT NULL,
  body     BYTEA NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vault_morphe_log_day ON vault_morphe_log (day, stream, id);

-- Running totals per day and stream, so the page and the size cap never scan the log.
CREATE TABLE IF NOT EXISTS vault_morphe_days (
  day      DATE NOT NULL,
  stream   TEXT NOT NULL,
  rows     BIGINT NOT NULL DEFAULT 0,
  bytes    BIGINT NOT NULL DEFAULT 0,
  first_t  TIMESTAMPTZ,
  last_t   TIMESTAMPTZ,
  PRIMARY KEY (day, stream)
);

-- One row: when the extension last checked in, and what it reported.
CREATE TABLE IF NOT EXISTS vault_morphe_state (
  id         INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_seen  TIMESTAMPTZ,
  info       JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- Terminal data connections: one row per linked feed. Secrets are encrypted
-- with AES-256-GCM (key derived from VAULT_SECRET) and never sent to a browser.
CREATE TABLE IF NOT EXISTS vault_terminal_feeds (
  slug         TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  label        TEXT NOT NULL DEFAULT '',
  config       JSONB NOT NULL DEFAULT '{}'::jsonb,
  secret_enc   TEXT,
  secret_hint  TEXT,
  enabled      BOOLEAN NOT NULL DEFAULT true,
  last_ok      BOOLEAN,
  last_detail  TEXT,
  last_at      TIMESTAMPTZ,
  updated_by   INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Terminal workspace items: saved signal models, portfolios, scripts, alpha
-- models, research notes and journal trades. Each belongs to the member who
-- made it; `shared` lets the rest of the desk see it.
CREATE TABLE IF NOT EXISTS vault_terminal_items (
  id          SERIAL PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES vault_members(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('signal', 'portfolio', 'script', 'alpha', 'note', 'trade', 'dataset')),
  name        TEXT NOT NULL DEFAULT '',
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  shared      BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vault_terminal_items_kind ON vault_terminal_items (kind, member_id, updated_at DESC);

-- Terminal community: messages in the desk's channels.
CREATE TABLE IF NOT EXISTS vault_terminal_messages (
  id          BIGSERIAL PRIMARY KEY,
  channel     TEXT NOT NULL,
  member_id   INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  body        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vault_terminal_messages_channel ON vault_terminal_messages (channel, id);

-- Methodology section: the desk's own methodology pages, study notes and
-- formulas. The built-in reference cards are in code (lib/vault/library.ts).
CREATE TABLE IF NOT EXISTS vault_library (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL,
  section     TEXT NOT NULL DEFAULT 'note' CHECK (section IN ('methodology', 'note', 'math')),
  topic       TEXT NOT NULL DEFAULT '',
  summary     TEXT NOT NULL DEFAULT '',
  formula     TEXT NOT NULL DEFAULT '',
  content_md  TEXT NOT NULL DEFAULT '',
  strategy_id INTEGER REFERENCES vault_strategies(id) ON DELETE SET NULL,
  tags        TEXT[] NOT NULL DEFAULT '{}',
  pinned      BOOLEAN NOT NULL DEFAULT false,
  visibility  TEXT NOT NULL DEFAULT 'team' CHECK (visibility IN ('team', 'private')),
  created_by  INTEGER REFERENCES vault_members(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vault_library_section ON vault_library (section, updated_at DESC);
