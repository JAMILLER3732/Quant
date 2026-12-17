# Quant Analytics Platform

A quantitative-finance portfolio analytics platform: upload Excel/CSV data, pick a
quant methodology, and get a chart + statistics calculated by a real, tested Python
engine — not fabricated numbers.

> **Status: Phase 1 + Phase 2 + Phase 3 + partial Phase 4 complete and deployed.**
> Upload → validate → map columns → select method → calculate → chart →
> stats → export, for 15 methods spanning descriptive stats,
> technical/backtesting, risk, simulation, portfolio optimization, factor
> models, and econometrics — plus an admin-authored blog/research-notes CMS.
> See [Roadmap](#roadmap) for what's next.
>
> - **Live app:** https://project-v0ezh.vercel.app
> - **Live API:** https://quant-qbh3.onrender.com (interactive docs at `/docs`)
> - **Blog:** https://project-v0ezh.vercel.app/blog · **Admin:** /admin

## Architecture

Two independently deployable services:

```
/web     Next.js 16 (App Router) + TypeScript + Tailwind — frontend, deploys to Vercel
/engine  FastAPI (Python) — quant calculation engine, deploys to Render/Railway/Fly
```

They talk over plain HTTP/JSON; `web` never runs quant math itself — it calls
`engine`, which does everything with pandas/NumPy/SciPy/Plotly and returns a
Plotly figure spec + statistics + tabular results as JSON.

### `engine/app` layout

```
data/       ingestion (CSV/Excel) -> column-role detection -> reshape (wide/long
            panels) -> data-quality validation
quant/      the QuantMethod framework (base.py), shared math (calc.py), chart
            theming, and methods/ (one file per methodology)
api/        FastAPI routes: upload, mapping, methods, requirements, calculate
store.py    in-memory dataset session store (see note below)
tests/      quantitative correctness tests (hand-calculated values) + API tests
```

Every methodology is a `QuantMethod` subclass declaring its required inputs,
parameters, assumptions, and limitations, and implementing one `calculate()`
method. The API and frontend discover everything generically — adding a new
method means writing one file and registering it in `quant/registry.py`, no
routing or UI changes required.

**Note on state:** dataset sessions live in an in-memory dict keyed by a
`dataset_id` UUID, since the engine runs as a single persistent process. This
is intentionally simple for this stage — it means state is lost on redeploy
and won't survive horizontal scaling. Revisit with Redis/a database if/when
that matters (see Roadmap).

### `web/src` layout

```
app/(site)/lab/page.tsx    the Quant Lab flow: upload -> map -> select method -> results
components/lab/            FileUpload, DataPreviewTable, QualityReportPanel,
                            ColumnMapper, MethodPicker, MethodInfoPanel,
                            ParamsForm, ResultsView, PlotlyChart
lib/api.ts                 typed API client
lib/roles.ts                column-role list (mirrors engine's ROLES)
lib/csv.ts                  client-side CSV export helper
app/vault/, api/vault/     Research Vault (invite-only research log, see below)
components/vault/, lib/vault/
```

## Implemented methods

| Method | Category | What it does |
|---|---|---|
| Returns & Descriptive Statistics | Returns & Descriptive Statistics | Simple/log returns, cumulative return, rolling volatility, distribution/skew/kurtosis |
| Rolling Z-Score & Std-Dev Bands | Returns & Descriptive Statistics | Rolling mean/stdev price bands + rolling Z-score of returns |
| EWMA Crossover Strategy | Technical / Time-Series | Fast/slow EWMA crossover signal, backtested vs. buy-and-hold, with costs |
| Performance & Risk Dashboard | Risk Analytics | Sharpe/Sortino/Calmar/MaxDD/VaR/CVaR ranking across all mapped securities |
| Monte Carlo Simulation (GBM) | Simulation | Vectorized geometric Brownian motion, percentile bands, terminal distribution |
| Efficient Frontier & Optimization | Portfolio Optimization | Random-portfolio cloud + SciPy-optimized min-vol/max-Sharpe portfolios and frontier |
| Correlation & Covariance Analysis | Correlation & Dependence | Pearson/Spearman/Kendall matrix heatmap + rolling pairwise correlation |
| Value at Risk & Expected Shortfall | Risk Analytics | Historical, parametric, and Monte Carlo VaR/CVaR compared side by side |
| Stress Testing & Scenario Analysis | Tail Risk & Stress Testing | Custom or historical-benchmark (beta-scaled) shocks, portfolio P&L breakdown |
| Mean-Reversion Z-Score Backtest | Backtesting | Rule-based long/short backtest with stop-loss/take-profit, no look-ahead |
| Factor Analysis (CAPM) | Factor Analysis | OLS market-model regression: alpha, beta, R², rolling beta/alpha |
| Pairs Trading & Cointegration | Pairs Trading / Mean Reversion | Engle-Granger test, hedge ratio, spread Z-score, half-life, backtest |
| GARCH Volatility Forecasting | Statistical / Econometric | GARCH(p,q) conditional volatility + forward forecast |
| Volatility & Trend Regime Analysis | Regime Analysis | Rolling-volatility tercile regimes + MA-based bull/bear regimes, per-regime stats |
| Hierarchical Risk Parity (HRP) | Portfolio Optimization | Correlation-clustering + recursive bisection allocation (no matrix inversion) |

All formulas live in `engine/app/quant/calc.py` (core stats/risk),
`engine/app/quant/portfolio.py` (portfolio optimization + HRP), and
`engine/app/quant/simulation.py` (Monte Carlo), unit-tested against
hand-calculated/analytical values in `engine/app/tests/`.

## Local development

### Engine (Python)

```bash
cd engine
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
# API docs: http://localhost:8000/docs
```

Run tests:

```bash
source .venv/bin/activate && python -m pytest app/tests/ -v
```

### Web (Next.js)

```bash
cd web
npm install
cp .env.local.example .env.local   # NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
npm run dev
# http://localhost:3000
```

## Deployment

This project is meant to be published at your existing Vercel project
(`project-v0ezh.vercel.app`) for the frontend, plus a separate always-on
Python host for the engine (Python quant workloads don't fit Vercel's
serverless function limits well — see below).

### 1. Push this repo to GitHub

```bash
git remote add origin <your-new-github-repo-url>
git branch -M main
git push -u origin main
```

### 2. Deploy the engine (Render, or Railway/Fly similarly)

1. In Render: **New → Web Service → connect this GitHub repo**.
2. Root directory: `engine`. Render will pick up `engine/Dockerfile` (or use
   the included `engine/render.yaml` blueprint).
3. Set the environment variable `ALLOWED_ORIGINS` to your Vercel URL(s), e.g.
   `https://project-v0ezh.vercel.app` (comma-separate multiple origins).
4. Deploy. Confirm `https://<your-engine-url>/api/health` returns `{"status":"ok"}`.

### 3. Connect the frontend in Vercel

1. In the Vercel dashboard, open the `project-v0ezh` project → **Settings →
   Git** → connect this GitHub repo.
2. Set **Root Directory** to `web`.
3. Add environment variable `NEXT_PUBLIC_API_BASE_URL` = your Render engine
   URL from step 2 (e.g. `https://quant-engine.onrender.com`).
4. Deploy. Vercel will build/redeploy automatically on every push to `main`.
5. **Check Settings → General → Framework Preset is "Next.js".** If it's
   "Other," every route will 404 in production even on a "Ready" build,
   because Vercel looks for a static `public/` folder instead of running
   `next build`. `web/vercel.json` pins this (`{"framework": "nextjs"}`) so
   it shouldn't drift, but it's worth a one-time check the first time you
   connect a repo to an existing/older Vercel project.

### Why two services instead of one Vercel deployment?

Vercel's Python serverless functions have tight execution-time and bundle-size
limits that don't fit the heavier quant workloads on the roadmap (Monte
Carlo, portfolio optimization, GARCH). Splitting frontend (Vercel) from the
Python engine (a normal long-running container host) avoids hitting that
wall later. Phase 1's methods would run fine on Vercel Python functions, but
this way nothing has to be re-architected in Phase 2.

## Roadmap

- **Phase 1 (done):** upload → validate → map → select method → calculate →
  chart → stats → export. Returns/stats, EWMA crossover, rolling Z-score,
  performance/risk dashboard.
- **Phase 2 (done):** Monte Carlo (GBM), efficient frontier / portfolio
  optimization, correlation analysis, standalone VaR/CVaR, stress testing,
  rule-based backtesting engine.
- **Phase 3 (done):** factor analysis (CAPM), pairs trading/cointegration,
  GARCH volatility forecasting, volatility/trend regime analysis, HRP.
- **Phase 3, not yet done:** multi-factor (Fama-French) models, Brinson
  attribution (needs portfolio+benchmark holdings/weights data this platform
  doesn't yet collect), ARIMA/SARIMA/VAR forecasting, Black-Litterman.
- **Phase 4 (partial):** admin-authored blog/CMS — done (Postgres-backed
  posts, single-admin password auth via signed session cookie, tabbed
  Content/Preview/Details editor at `/admin`, public listing at `/blog`).
  Not yet done: external research-paper library (needs a decision on which
  APIs/feeds — arXiv, SSRN, etc. — and their terms), multi-admin/user
  accounts, PDF report generation for Quant Lab analyses.

See the original product spec for full detail on each phase.

## Blog / CMS (Phase 4)

- Public pages: `/blog` (published posts, newest first), `/blog/[slug]`.
- Admin: `/admin` (redirects to `/admin/login` if not authenticated).
  Single-admin auth via the `ADMIN_PASSWORD` environment variable — no
  separate user database. Session is a signed JWT (via `jose`, signing key
  derived from `ADMIN_PASSWORD`) in an httpOnly cookie, checked by
  `src/proxy.ts` (Next.js 16's Proxy, formerly Middleware) for page routes
  and by `requireAdmin()` for API routes.
- Data layer: `src/lib/db/posts.ts` against a `posts` table (see
  `src/lib/db/schema.sql`), any standard Postgres connection string via the
  `postgres` package — works with Neon, Supabase, or otherwise.
- Local setup: add `POSTGRES_URL` and `ADMIN_PASSWORD` to `web/.env.local`,
  then `npm run db:migrate` once to create the schema.

## Research Vault (`/vault`)

An invite-only workspace for a small team to log futures-algo research as it
moves through a pipeline. Styled as a code editor: explorer tree, tabs,
command palette, status bar with CME Globex session and NY/CHI/UTC clocks.

**What you can log**

- **Strategies** move through a configurable pipeline (Idea → Research → Data
  → Features → Backtest → Walk-Forward/OOS → Paper → Live → Retired), each
  stage with gate checklists. Includes a drag-and-drop kanban board, hypothesis,
  entry/exit/risk logic, params, instruments, journal, discussion and history.
- **Experiments**: backtest, walk-forward, Monte Carlo and paper runs, with
  metrics, params and a trade log (paste or import CSV). Computes Sharpe,
  Sortino, profit factor, drawdown, CAGR, Calmar and t-stat, with an
  equity/drawdown chart, monthly heatmap, long/short split, bootstrap Monte
  Carlo robustness, and side-by-side comparison.
- **Journal** entries (notes, hypotheses, post-mortems, market observations,
  …) in Markdown with templates, cross-links (`[[strategy:slug]]`,
  `[[exp:12]]`, `[[entry:7]]`, `[[data:3]]`) and private drafts.
- **Datasets** (vendor, roll method, adjustment, session, quality notes) and an
  **instruments** sheet with tick-value, position-size and break-even tools.
- **Market data** stored inside datasets and shared with the whole team: OHLCV
  bars, or event records (tick trades, quotes, MBP-1/MBP-10, MBO, statistics,
  anything time-stamped; every field kept). Upload CSV in the browser (large
  files are chunked), preview a price chart, and download any symbol as CSV.
  Tables `vault_bars` and `vault_records`; `/api/vault/storage` reports usage
  against `VAULT_STORAGE_LIMIT_GB` (default 0.5).

**Claude and other AI assistants**

Each member creates personal API keys (`vk_…`, stored hashed) under
Settings → API keys & Claude. A key acts as its member and can be revoked.
With it:

- **Claude Code** connects to the MCP server at `/api/vault/mcp` with one
  command (`claude mcp add --transport http vault <site>/api/vault/mcp --header
  "Authorization: Bearer vk_…"`). Tools: overview, guide, list/get/create
  strategies, upload backtests (metrics computed from the trades), list
  experiments, journal notes, list/create datasets, upload/read bars and
  records. Uploads without a dataset are filed automatically under the
  convention `ROOT · kind [resolution] · Vendor`.
- **REST**: the same key works on `/api/vault/r/*`, `/search`, `/config`,
  `/storage` and `/datasets/{id}/bars|records`. Deletes and key/member
  management stay website-only.
- **Docs**: `/vault/docs` (plain-English guide plus API reference) and
  `/api/vault/docs`, the same reference as public Markdown any AI can read.

**Customization**

- Per user: 15 editor themes plus per-color overrides, fonts, ligatures,
  density, the "language" the UI is written in (Python, TypeScript, Rust, C++,
  Go, Julia, Pine, C#, R, SQL), naming style, dashboard widgets, number/date
  formats, vim-style keys, and raw `settings.json`.
- Per workspace (admins): pipeline stages and gates, entry kinds and templates,
  verdicts, vocabularies, instruments, tag colors, metrics, and custom fields
  on any record type. Import/export as JSON.

**Access**

Roles are owner, admin, member and viewer. Admins issue invite codes in
`/vault/team`, each with a role, a number of uses and an expiry, and can revoke
them. Disabling a member or using "sign out everywhere" ends their sessions at
once. Passwords are hashed with bcrypt and sessions are signed JWT cookies.

**Setup**

1. Set these in `web/.env.local` (and in Vercel for production):
   - `POSTGRES_URL`: the same database as the blog.
   - `VAULT_SECRET`: a long random string that signs vault sessions
     (`openssl rand -base64 48`). Falls back to one derived from
     `ADMIN_PASSWORD` if unset.
   - `VAULT_SETUP_KEY`: the key needed to create the owner account (falls
     back to `ADMIN_PASSWORD`).
   - Optional: `POSTGRES_SSL=disable` for a local Postgres without TLS
     (localhost URLs are detected automatically).
2. Open `/vault/setup`. On first visit it creates the database tables if
   they don't exist yet (the same `schema.sql`, all `IF NOT EXISTS`), so no
   manual migration is needed. `npm run db:migrate` still works if you prefer.
3. Enter the setup key and create the owner account. Setup is refused once
   an owner exists.
4. Mint invites in `/vault/team` and send friends the join link.

Tests for the metrics code: `npm run test:vault`.
