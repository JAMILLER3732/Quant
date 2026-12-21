// The plain-English user guide shown on /vault/docs. The technical manual
// (for AI assistants and code) is generated in apidocs.ts.

export const GUIDE_MD = `# Welcome to the Research Vault

This is our private lab notebook for building futures trading algorithms. It looks like a code editor, but **you never need to write code** — type normally and it shows your words as code for the look (turn that off in *Settings → language & editor*).

## The flow

1. **Have an idea → make a Strategy.** *Strategies → + new.* Describe the idea, why it should work, and the rules in plain English ("Buy when price breaks above the opening range high, stop 10 ticks below"). Pick the instruments and timeframe.
2. **Move it through the Pipeline.** Drag the card from *idea* to *research*, *backtest*, *validation*, *paper*, *live* — or *retired* when it dies. Admins can rename stages in *Workspace*.
3. **Test it → log an Experiment.** Each backtest, walk-forward, Monte Carlo or paper run is an experiment. Paste or upload your trade list (CSV from NinjaTrader, TradingView, Sierra, Python…) and the vault calculates Sharpe, Sortino, drawdown, win rate, profit factor and draws the equity curve. Give it a verdict when you've decided.
4. **Write down what you learn → Journal.** Observations, hypotheses, post-mortems, decisions. Link them to the strategy or experiment. Mark private if it's just for you.
5. **Share data → Datasets.** Register where market data comes from and upload it (bars, ticks, order book). Everyone on the team can use and download everyone's data.

Link anything inside text with \`[[strategy:orb-30]]\`, \`[[exp:12]]\`, \`[[entry:7]]\`, \`[[data:3]]\` or \`[[math:sharpe]]\`.

## Methodology, notes and math

**Methodology** in the menu has three tabs: how we test ideas, your own study notes, and formulas explained in plain words with worked examples. Press **+ new** to add your own page.

Type formulas the way you would in a spreadsheet, such as \`win rate * average win\`, and the page draws them properly. Inside a note, put them between double dollar signs: \`$$average win / average loss$$\`. To change a built-in page, open it and choose **make my own copy**.

## Market data

Each dataset holds one kind of data from one source — e.g. *ES · ohlcv 1m · Databento* or *NQ · mbo · Databento*.

| Kind | What it is |
|---|---|
| **OHLCV bars** | Open, high, low, close, volume per bar (1m, 5m, 1D…) |
| **Trades** | Every trade printed |
| **Quotes / TBBO** | Best bid and ask |
| **MBP-1 / MBP-10** | Order book by price level (top / 10 levels) |
| **MBO** | Every single order message (add, cancel, modify, fill) |
| **Statistics / Other** | Settlements, open interest, economic events, anything with a time |

Open a dataset to **upload a CSV**, see what's stored, preview a chart, and **download** any symbol as CSV — including data other members uploaded. Only the person who created a dataset (or an admin) can delete its data.

**Space:** the database is shared and limited (the Datasets page shows how full it is). Bars are small — millions fit easily. Order-book (MBO/MBP) data is huge, so upload the days you're studying and keep full histories with your data vendor.

## Using Claude (or any AI)

Your own Claude can read and add to the vault for you — upload backtests, find strategies, store or pull market data — without sharing your password or Claude account.

1. Go to **Settings → API keys & Claude** and create a key.
2. If you use **Claude Code**, paste the one-line command it shows into a terminal. Done.
3. Ask things like:
   - "Upload this backtest to the vault under the ORB strategy."
   - "Store these ES 1-minute bars in the vault." (Claude files them in the right dataset automatically.)
   - "Pull NQ 5m bars from the vault for 2024 and backtest my idea."
   - "What strategies are in the backtest stage and how did their last runs do?"

For other AIs or code, give them the **API reference** tab or the link from *copy AI-readable link* — it explains everything they need.

## Handy keys

\`Ctrl/⌘ K\` command palette · \`g\` then a letter to jump (\`g s\` strategies, \`g e\` experiments, \`g a\` datasets, \`g h\` these docs) · \`?\` all shortcuts.

## Roles

**Owner/Admin** — invite people, change workspace settings, delete anything. **Member** — add and edit research. **Viewer** — read only (their API keys are read-only too).
`;
