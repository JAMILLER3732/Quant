// Built-in reference cards for the Methodology section (/vault/methodology).
// They live in code, so they never touch the database; a member who wants to
// change one saves their own copy. Formulas marked with `where` are the ones
// this site really uses: keep them in step with metrics.ts, terminal/quant.ts
// and the Quant Lab engine. Checked in library.test.mjs.

export type SectionId = "methodology" | "note" | "math";

export const SECTIONS: { id: SectionId; tab: string; one: string; icon: string; blurb: string }[] = [
  { id: "methodology", tab: "Methodology", one: "methodology", icon: "◇", blurb: "How we test ideas, step by step" },
  { id: "note", tab: "Notes", one: "note", icon: "✎", blurb: "Your own study notes and lessons" },
  { id: "math", tab: "Math", one: "formula", icon: "∑", blurb: "Formulas and concepts, explained" },
];

export function sectionById(id: string) {
  return SECTIONS.find((s) => s.id === id) ?? SECTIONS[1];
}

export type RefCard = {
  slug: string;
  section: "methodology" | "math";
  topic: string;
  title: string;
  summary: string;
  tex?: string;
  /** symbol (LaTeX) and what it stands for */
  vars?: [string, string][];
  body: string;
  where?: { label: string; href?: string };
};

const EXPERIMENTS = { label: "Experiments: worked out from your trade list", href: "/vault/experiments" };
const INSTRUMENTS = { label: "Instruments: position size calculator", href: "/vault/instruments" };
const TERMINAL = { label: "Terminal", href: "/vault/terminal" };
const LAB = { label: "Quant Lab engine" };
const r = String.raw;

export const TOPICS = ["Research process", "Testing", "Trade statistics", "Risk & sizing", "Risk-adjusted return", "Statistics", "Volatility", "Price & volume", "Mean reversion & trend", "Order flow", "Options", "Portfolio"];

export const REFERENCE: RefCard[] = [
  /* ---------------- methodology ---------------- */
  {
    slug: "idea-to-live",
    section: "methodology",
    topic: "Research process",
    title: "From idea to live, one gate at a time",
    summary: "Each stage exists to stop a bad idea cheaply before it costs real money.",
    body: `1. **Idea.** Write it so it can be proven wrong: "NQ fades the first 15-minute high when overnight range is already wide."
2. **Reason.** Say who is on the other side and why they would keep losing to you. No reason, no test.
3. **Data.** Pick the dataset, how contracts are rolled, and check for gaps and bad ticks.
4. **Rules.** Fix the entry, exit and size before looking at any result.
5. **Backtest** with real costs on part of the data.
6. **Fresh data.** Run it once on data you have not touched.
7. **Paper**, then **live at the smallest size**, and compare fills with the backtest.

Going backwards is normal. Skipping a step is how a lucky backtest reaches your account.`,
    where: { label: "Pipeline board", href: "/vault/pipeline" },
  },
  {
    slug: "in-sample-out-of-sample",
    section: "methodology",
    topic: "Testing",
    title: "In-sample and out-of-sample",
    summary: "Build on one part of the data, judge on a part you have never looked at.",
    body: `- **In-sample** is where you try things and adjust rules.
- **Out-of-sample** is locked away until the rules are final.

You only get one honest look. If you change a rule after seeing the out-of-sample result, that data has become in-sample, and you need new data.

A common split is the oldest 70% to build and the newest 30% to judge. Expect the second number to be worse. What matters is whether it is still worth trading after costs.`,
    where: { label: "Set “Data window” on an experiment", href: "/vault/experiments/new" },
  },
  {
    slug: "walk-forward",
    section: "methodology",
    topic: "Testing",
    title: "Walk-forward testing",
    summary: "Re-fit on the past, trade the next stretch, roll forward, and join the results.",
    body: `1. Fit the settings on a window, for example 12 months.
2. Trade the next 3 months with those settings, unchanged.
3. Move both windows forward 3 months and repeat to the end.
4. Judge only the joined-up trading stretches.

This copies what you would really have done, since each trade uses only what was known then. If the best settings jump around from window to window, the strategy is probably fitting noise.`,
    where: { label: "Set “Kind of test” to walk-forward", href: "/vault/experiments/new" },
  },
  {
    slug: "look-ahead-bias",
    section: "methodology",
    topic: "Testing",
    title: "Look-ahead bias checklist",
    summary: "Most backtests that look too good are using something they could not have known yet.",
    body: `- Is the signal read at the bar's **close** but filled at that same close or earlier? Fill on the next bar.
- Does a daily high, low, VWAP or volume profile include prices from **after** the entry?
- Do limit orders fill just because price **touched** them? Require a trade through the price.
- When the stop and the target are both inside one bar, do you assume the **stop** came first?
- Were averages or scaling worked out over the **whole** history?
- Are economic numbers used at their release time, or as they were revised later?`,
  },
  {
    slug: "costs-and-fills",
    section: "methodology",
    topic: "Testing",
    title: "Costs and fills",
    summary: "Put commission and slippage in from the first test, not at the end.",
    body: `Short-term futures edges are often only a few ticks, so costs decide whether they exist.

- Use your real all-in commission, including exchange fees.
- Assume at least one tick of slippage on market and stop orders, and more around news and overnight.
- Run it again with **double** the slippage. If the edge disappears, it was never comfortable.

See [round-turn cost](/vault/methodology/round-turn-cost) for the formula.`,
  },
  {
    slug: "avoid-overfitting",
    section: "methodology",
    topic: "Testing",
    title: "Avoiding overfitting",
    summary: "The more versions you try, the better the best one looks by luck alone.",
    body: `- **Count every version you try**, including the ones you threw away.
- Prefer few rules and round numbers. A stop that only works at 17 ticks does not work.
- Look for a **plateau**: nearby settings should give similar results.
- Check it on a related market. An NQ idea should not be a disaster on ES.
- Remove the best five trades. If the profit goes with them, there is no strategy yet.

The size of the luck effect is in [best of many tries](/vault/methodology/best-of-many).`,
  },
  {
    slug: "regime-split",
    section: "methodology",
    topic: "Testing",
    title: "Split results by market conditions",
    summary: "An average can hide a strategy that only works in one kind of market.",
    body: `Break the trades into groups and read each one separately:

- calm, normal and violent volatility (thirds of past volatility)
- trending and rotating days
- Asia, London and New York sessions
- news days and quiet days

Choose the groups **before** looking. Keep an eye on how many trades each group holds, because twenty trades prove very little.`,
    where: TERMINAL,
  },
  {
    slug: "terminal-estimates",
    section: "methodology",
    topic: "Research process",
    title: "What the Terminal estimates",
    summary: "The Terminal reads price bars, so order-flow numbers are approximations.",
    body: `- **Buy and sell volume** is not read from the tape. Each bar's volume is split by how far price moved in that bar compared with normal.
- Delta, order-flow imbalance, VPIN and Kyle's lambda are all built on that split.
- **Dealer gamma** assumes dealers are long every call and short every put. Real positions are not public.

Use these to describe conditions. Before trading one on its own, test it like any other idea.`,
    where: TERMINAL,
  },

  /* ---------------- trade statistics ---------------- */
  {
    slug: "expectancy",
    section: "math",
    topic: "Trade statistics",
    title: "Expectancy",
    summary: "What one trade is worth on average.",
    tex: r`E = p \cdot \overline{W} - (1 - p) \cdot \overline{L}`,
    vars: [["p", "win rate"], [r`\overline{W}`, "average winning trade"], [r`\overline{L}`, "average losing trade, as a positive number"]],
    body: `Above zero you make money over many trades, below zero you lose it. Divide by the average loss to get expectancy in **R**.

**Example:** 45% winners averaging $300 and losers averaging $200 gives 0.45 × 300 − 0.55 × 200 = **$25 a trade**, or 0.125R.`,
    where: EXPERIMENTS,
  },
  {
    slug: "break-even-win-rate",
    section: "math",
    topic: "Trade statistics",
    title: "Break-even win rate",
    summary: "The win rate you need just to stand still.",
    tex: r`p^{*} = \frac{1}{1 + R}`,
    vars: [["R", "reward divided by risk (target ÷ stop)"]],
    body: `**Example:** a 1.5R target needs 1 ÷ 2.5 = **40%** winners before costs. Costs push it higher, and hurt most when the stop is tight.`,
    where: INSTRUMENTS,
  },
  {
    slug: "profit-factor",
    section: "math",
    topic: "Trade statistics",
    title: "Profit factor",
    summary: "Dollars won for each dollar lost.",
    tex: r`PF = \frac{\sum \text{winning trades}}{\left|\sum \text{losing trades}\right|}`,
    body: `Below 1 loses money. It can be carried by a few big winners, so read it next to the number of trades.

**Example:** $12,000 won and $8,000 lost is **1.5**.`,
    where: EXPERIMENTS,
  },
  {
    slug: "t-statistic",
    section: "math",
    topic: "Trade statistics",
    title: "t-statistic of the average trade",
    summary: "How far the average trade is from zero, measured in its own uncertainty.",
    tex: r`t = \frac{\bar{x}}{s / \sqrt{n}}`,
    vars: [[r`\bar{x}`, "average trade"], ["s", "standard deviation of the trades"], ["n", "number of trades"]],
    body: `Around 2 is unlikely to be luck **if you tested only one idea**. After many tries you need more. It assumes trades don't overlap or depend on each other.

**Example:** $25 average, $260 standard deviation, 200 trades: 25 ÷ (260 ÷ √200) = **1.36**. Not enough yet.`,
    where: EXPERIMENTS,
  },
  {
    slug: "how-many-trades",
    section: "math",
    topic: "Trade statistics",
    title: "How many trades are enough",
    summary: "Trades needed before the average means something.",
    tex: r`n \approx \left(\frac{t \cdot s}{\bar{x}}\right)^{2}`,
    vars: [["t", "the t-statistic you want, often 2"], ["s", "standard deviation of the trades"], [r`\bar{x}`, "average trade"]],
    body: `**Example:** a $40 average with a $400 standard deviation needs (2 × 400 ÷ 40)² = **400 trades**. Halve the edge and you need four times as many.`,
  },
  {
    slug: "best-of-many",
    section: "math",
    topic: "Trade statistics",
    title: "Best of many tries",
    summary: "The score you should expect from the best of N useless strategies.",
    tex: r`E[\max t] \approx (1 - \gamma)\,\Phi^{-1}\!\left(1 - \tfrac{1}{N}\right) + \gamma\,\Phi^{-1}\!\left(1 - \tfrac{1}{N e}\right)`,
    vars: [["N", "how many independent versions you tried"], [r`\gamma`, "0.5772 (Euler–Mascheroni constant)"], [r`\Phi^{-1}`, "inverse of the normal curve"]],
    body: `Try 100 strategies with no edge at all and the best still shows a t-statistic of about **2.5**. Your winner has to clearly beat this, not zero. Versions that resemble each other count as fewer tries. From Bailey and López de Prado's work on the deflated Sharpe ratio.`,
  },
  {
    slug: "losing-streak",
    section: "math",
    topic: "Trade statistics",
    title: "Longest losing streak to expect",
    summary: "Roughly how many losses in a row are normal.",
    tex: r`S \approx \frac{\ln\!\left(n \cdot p\right)}{-\ln\left(1 - p\right)}`,
    vars: [["n", "number of trades"], ["p", "win rate"]],
    body: `**Example:** a 45% win rate over 200 trades gives ln(90) ÷ 0.598 ≈ **7 or 8 losses in a row**, with nothing broken. Assumes each trade is independent, and real losses tend to cluster, so plan for worse.`,
  },

  /* ---------------- risk & sizing ---------------- */
  {
    slug: "position-size",
    section: "math",
    topic: "Risk & sizing",
    title: "Position size",
    summary: "Contracts you can hold so that a full stop costs what you planned.",
    tex: r`\text{contracts} = \left\lfloor \frac{\text{account} \times \text{risk \%}}{\text{stop in ticks} \times \text{tick value}} \right\rfloor`,
    body: `Always round **down**.

**Example:** $50,000 account, 0.5% risk = $250. A 40-point stop on MNQ is 160 ticks × $0.50 = $80 a contract, so 250 ÷ 80 = 3.1, which means **3 contracts**.`,
    where: INSTRUMENTS,
  },
  {
    slug: "round-turn-cost",
    section: "math",
    topic: "Risk & sizing",
    title: "Round-turn cost",
    summary: "What it costs to get in and out once.",
    tex: r`C = 2 \times \left(\text{commission} + \text{slippage ticks} \times \text{tick value}\right)`,
    vars: [[r`\text{commission}`, "per contract, per side"]],
    body: `**Example:** ES at $2.25 a side with one tick ($12.50) of slippage: 2 × 14.75 = **$29.50**. A strategy averaging $30 a trade before costs is really making nothing.`,
  },
  {
    slug: "kelly",
    section: "math",
    topic: "Risk & sizing",
    title: "Kelly fraction",
    summary: "The bet size that grows an account fastest if your numbers are exactly right.",
    tex: r`f^{*} = p - \frac{1 - p}{b}`,
    vars: [["p", "win rate"], ["b", "average win ÷ average loss"]],
    body: `**Example:** 45% winners at 1.5 to 1 gives 0.45 − 0.55 ÷ 1.5 = **8.3%**.

Your win rate is only an estimate and betting too big is punished hard, so treat this as a ceiling. Many traders use a quarter of it or less.`,
  },
  {
    slug: "max-drawdown",
    section: "math",
    topic: "Risk & sizing",
    title: "Maximum drawdown",
    summary: "The deepest fall from a high point in the account.",
    tex: r`MDD = \min_{t}\left(E_t - \max_{s \le t} E_s\right)`,
    vars: [["E_t", "account value after trade t"]],
    body: `The vault measures it between closed trades, so losses that were open during a trade don't show. The next one is usually worse than the worst so far, which is why experiments also show a Monte Carlo range.`,
    where: EXPERIMENTS,
  },
  {
    slug: "drawdown-recovery",
    section: "math",
    topic: "Risk & sizing",
    title: "Gain needed to recover",
    summary: "Losses are harder to win back than they were to make.",
    tex: r`g = \frac{d}{1 - d}`,
    vars: [["d", "drawdown as a fraction"], ["g", "gain needed to get back to the high"]],
    body: `| Down | Need |
|---|---|
| 10% | 11% |
| 20% | 25% |
| 33% | 49% |
| 50% | 100% |`,
  },
  {
    slug: "monte-carlo",
    section: "math",
    topic: "Risk & sizing",
    title: "Monte Carlo on your trades",
    summary: "Redraw your own trades thousands of times to see how bad luck could look.",
    tex: r`\text{DD}_{95} = \text{5th percentile of } \left\{ MDD^{(1)}, \dots, MDD^{(M)} \right\}`,
    vars: [["M", "number of redraws (the vault uses 2,000)"], [r`MDD^{(m)}`, "worst drawdown in redraw m, a negative number"]],
    body: `Each redraw picks the same number of trades at random from your list, and the same trade can be picked more than once. If you could not sit through the 95% drawdown, the size is too big.

It can only reshuffle what already happened. It cannot invent a crash your data never saw.`,
    where: EXPERIMENTS,
  },
  {
    slug: "value-at-risk",
    section: "math",
    topic: "Risk & sizing",
    title: "Value at Risk and expected shortfall",
    summary: "A bad day's loss, and the average of the days worse than that.",
    tex: r`\begin{gathered} \text{VaR}_{95} = -\left(\mu - 1.645\,\sigma\right) \\[4pt] \text{ES}_{95} = -E\left[\,r \mid r \le -\text{VaR}_{95}\,\right] \end{gathered}`,
    vars: [[r`\mu`, "average daily result"], [r`\sigma`, "daily standard deviation"]],
    body: `**Example:** $50 average and $600 standard deviation gives a 95% VaR of 1.645 × 600 − 50 = **$937**: about one day in twenty should be worse.

The formula assumes a normal curve, and markets have fatter tails. Expected shortfall says how bad those days are, which matters more.`,
    where: LAB,
  },

  /* ---------------- risk-adjusted return ---------------- */
  {
    slug: "sharpe",
    section: "math",
    topic: "Risk-adjusted return",
    title: "Sharpe ratio",
    summary: "Return for each unit of up-and-down, scaled to a year.",
    tex: r`\text{Sharpe} = \frac{\bar{r}}{s_r} \cdot \sqrt{252}`,
    vars: [[r`\bar{r}`, "average daily result"], ["s_r", "standard deviation of daily results"], ["252", "trading days in a year"]],
    body: `The vault adds trades up by day and counts weekdays with no trades as zero, so sitting out does not flatter the number. If your trades have no dates, it shows a **per-trade** Sharpe that isn't scaled to a year, and the two can't be compared.

**Example:** $60 average day, $600 standard deviation: 0.1 × 15.87 = **1.59**.`,
    where: EXPERIMENTS,
  },
  {
    slug: "sharpe-error",
    section: "math",
    topic: "Risk-adjusted return",
    title: "How uncertain a Sharpe is",
    summary: "A Sharpe from a short test comes with a very wide margin.",
    tex: r`SE \approx \sqrt{\frac{1 + \tfrac{1}{2} SR^{2}}{n}}`,
    vars: [["SR", "daily Sharpe (not scaled to a year)"], ["n", "number of days"]],
    body: `Multiply by √252 to compare it with the yearly number.

**Example:** one year of data gives a margin of about **±1.0** on the yearly Sharpe. A 1.0 from one year can't be told apart from zero. Four years halves the margin. From Lo (2002), assuming days are independent.`,
  },
  {
    slug: "sortino",
    section: "math",
    topic: "Risk-adjusted return",
    title: "Sortino ratio",
    summary: "Like Sharpe, but only losing days count as risk.",
    tex: r`\text{Sortino} = \frac{\bar{r}}{\sqrt{\frac{1}{n - 1}\sum \min(0,\, r_t)^{2}}} \cdot \sqrt{252}`,
    vars: [["r_t", "result on day t"], ["n", "number of days, winners included"]],
    body: `Useful when big winners make the Sharpe look worse than the strategy feels. With few losing days it can come out very high by accident.`,
    where: EXPERIMENTS,
  },
  {
    slug: "cagr-calmar",
    section: "math",
    topic: "Risk-adjusted return",
    title: "Yearly growth and Calmar",
    summary: "Growth per year, and that growth against the worst drawdown.",
    tex: r`\text{CAGR} = \left(\frac{V_{end}}{V_{start}}\right)^{1/\text{years}} - 1 \qquad \text{Calmar} = \frac{\text{CAGR}}{\left|MDD\%\right|}`,
    body: `**Example:** $50,000 to $65,000 in two years is √1.3 − 1 = **14% a year**. With a 10% worst drawdown, Calmar is **1.4**. The vault needs a starting account size to work these out.`,
    where: EXPERIMENTS,
  },

  /* ---------------- statistics ---------------- */
  {
    slug: "returns",
    section: "math",
    topic: "Statistics",
    title: "Simple and log returns",
    summary: "Two ways to measure a price change.",
    tex: r`R_t = \frac{P_t}{P_{t-1}} - 1 \qquad r_t = \ln\frac{P_t}{P_{t-1}}`,
    body: `Log returns add up over time, which is why most models use them. Simple returns are what your account feels. For small moves they are almost the same: +1% is 0.995% in log terms.

On back-adjusted futures use **points or dollars**, because the adjusted price level isn't real and percentages come out wrong.`,
    where: LAB,
  },
  {
    slug: "z-score",
    section: "math",
    topic: "Statistics",
    title: "Z-score",
    summary: "How unusual a value is compared with its recent past.",
    tex: r`z = \frac{x - \mu}{\sigma}`,
    vars: [["x", "value now"], [r`\mu`, "average over the window"], [r`\sigma`, "standard deviation over the window"]],
    body: `**Example:** price 21,080, average 21,000, standard deviation 40: z = **2**. On a normal curve that happens about 5% of the time counting both sides. In a trend, price can stay stretched for hours, so a high z is not a sell signal by itself.`,
    where: LAB,
  },
  {
    slug: "correlation",
    section: "math",
    topic: "Statistics",
    title: "Correlation",
    summary: "Whether two things move together, from −1 to +1.",
    tex: r`\rho = \frac{\sum (x_i - \bar{x})(y_i - \bar{y})}{\sqrt{\sum (x_i - \bar{x})^{2} \, \sum (y_i - \bar{y})^{2}}}`,
    body: `Use returns, not prices. Two rising prices look related even when they aren't. Correlations between markets usually jump toward 1 in a sell-off, which is when you wanted them apart.`,
    where: TERMINAL,
  },
  {
    slug: "beta-alpha",
    section: "math",
    topic: "Statistics",
    title: "Beta and alpha",
    summary: "How much of a result came from the market, and what is left.",
    tex: r`r_i - r_f = \alpha + \beta\,(r_m - r_f) + \varepsilon \qquad \beta = \frac{\text{Cov}(r_i, r_m)}{\text{Var}(r_m)}`,
    vars: [["r_i", "your return"], ["r_m", "market return"], ["r_f", "risk-free rate"], [r`\alpha`, "return not explained by the market"]],
    body: `A long-only NQ system in a bull market mostly earns beta. Check whether alpha is still there before calling it an edge.`,
    where: LAB,
  },

  /* ---------------- volatility ---------------- */
  {
    slug: "atr",
    section: "math",
    topic: "Volatility",
    title: "Average true range",
    summary: "The typical size of a bar, gaps included.",
    tex: r`\begin{gathered} TR_t = \max\left(H_t - L_t,\; |H_t - C_{t-1}|,\; |L_t - C_{t-1}|\right) \\[4pt] ATR = \frac{1}{n}\sum_{i=0}^{n-1} TR_{t-i} \end{gathered}`,
    vars: [["H, L, C", "high, low and close"], ["n", "number of bars, usually 14"]],
    body: `Useful for stops and targets that adapt to the day. The Terminal uses a plain average. Many charting platforms use Wilder's smoothing, so values can differ slightly.`,
    where: TERMINAL,
  },
  {
    slug: "scaling-volatility",
    section: "math",
    topic: "Volatility",
    title: "Scaling volatility over time",
    summary: "Uncertainty grows with the square root of time, not with time.",
    tex: r`\sigma_{T} = \sigma_{1} \cdot \sqrt{T}`,
    vars: [[r`\sigma_1`, "volatility over one period"], ["T", "number of periods"]],
    body: `Four times as long means twice the typical move. To turn daily into yearly, multiply by √252 ≈ 15.87.

**Example:** NQ at 21,000 with 18% yearly volatility has a typical day of 21,000 × 0.18 ÷ 15.87 ≈ **238 points**. Trends make the real figure bigger, mean reversion makes it smaller.`,
  },
  {
    slug: "realized-volatility",
    section: "math",
    topic: "Volatility",
    title: "Realized variance and jumps",
    summary: "Splits a day's movement into steady trading and sudden jumps.",
    tex: r`RV = \sum r_t^{2} \qquad BV = \frac{\pi}{2}\sum |r_t|\,|r_{t-1}| \qquad \text{jump share} = \max\left(0, \frac{RV - BV}{RV}\right)`,
    vars: [["r_t", "return of bar t"]],
    body: `One huge bar lifts RV a lot but BV only a little, because BV multiplies neighbours. A high jump share usually means news.`,
    where: TERMINAL,
  },
  {
    slug: "har",
    section: "math",
    topic: "Volatility",
    title: "HAR volatility forecast",
    summary: "Tomorrow's movement from the last day, week and month.",
    tex: r`\widehat{RV}_{t+1} = \beta_0 + \beta_d\,RV_t + \beta_w\,\overline{RV}_{5} + \beta_m\,\overline{RV}_{22}`,
    vars: [["RV_t", "today's realized variance"], [r`\overline{RV}_{5}`, "average of the last 5 days"], [r`\overline{RV}_{22}`, "average of the last 22 days"]],
    body: `Simple and hard to beat. It works because busy days follow busy days. It forecasts **size**, never direction. From Corsi (2009).`,
    where: TERMINAL,
  },
  {
    slug: "garch",
    section: "math",
    topic: "Volatility",
    title: "GARCH(1,1)",
    summary: "Volatility that jumps after a shock and then fades.",
    tex: r`\sigma_t^{2} = \omega + \alpha\,\varepsilon_{t-1}^{2} + \beta\,\sigma_{t-1}^{2} \qquad \sigma_{\infty}^{2} = \frac{\omega}{1 - \alpha - \beta}`,
    vars: [[r`\varepsilon_{t-1}`, "yesterday's surprise move"], [r`\alpha`, "how strongly a shock hits"], [r`\beta`, "how slowly it fades"], [r`\sigma_\infty`, "the level it returns to"]],
    body: `When α + β is close to 1, a shock lasts for weeks. Needs a few years of daily data to fit well.`,
    where: LAB,
  },

  /* ---------------- price & volume ---------------- */
  {
    slug: "vwap",
    section: "math",
    topic: "Price & volume",
    title: "VWAP and its bands",
    summary: "The average price paid today, weighted by volume.",
    tex: r`VWAP = \frac{\sum TP_i\,V_i}{\sum V_i} \qquad \sigma = \sqrt{\frac{\sum TP_i^{2}\,V_i}{\sum V_i} - VWAP^{2}}`,
    vars: [["TP", "typical price: (high + low + close) ÷ 3"], ["V", "volume of the bar"]],
    body: `Above VWAP, the average buyer of the session is in profit. Bands sit at VWAP ± 1σ and ± 2σ. The start time matters: a VWAP from 18:00 and one from 09:30 are different lines.`,
    where: TERMINAL,
  },
  {
    slug: "volume-profile",
    section: "math",
    topic: "Price & volume",
    title: "Volume profile and value area",
    summary: "Where the trading happened, by price instead of by time.",
    tex: r`POC = \arg\max_{p} V(p) \qquad \sum_{p = VAL}^{VAH} V(p) \ge 0.70 \cdot V_{total}`,
    vars: [["V(p)", "volume traded at price p"], ["POC", "point of control, the busiest price"], ["VAL, VAH", "bottom and top of the value area"]],
    body: `The value area starts at the busiest price and grows toward whichever side has more volume until it holds 70%. The Terminal spreads each bar's volume evenly across the bar's range, so it is close to a tick-built profile but not identical.`,
    where: TERMINAL,
  },
  {
    slug: "moving-averages",
    section: "math",
    topic: "Price & volume",
    title: "Exponential moving average",
    summary: "An average that cares more about recent prices.",
    tex: r`EMA_t = k\,P_t + (1 - k)\,EMA_{t-1} \qquad k = \frac{2}{n + 1}`,
    vars: [["n", "length of the average"], ["k", "weight on the newest price"]],
    body: `**Example:** a 20-period EMA puts 2 ÷ 21 = 9.5% on the newest price. Shorter reacts faster and gets fooled more often. No length avoids both.`,
    where: TERMINAL,
  },
  {
    slug: "rsi",
    section: "math",
    topic: "Price & volume",
    title: "RSI",
    summary: "Recent gains against recent losses, from 0 to 100.",
    tex: r`RSI = 100 - \frac{100}{1 + \frac{\text{average gain}}{\text{average loss}}}`,
    body: `Uses Wilder's smoothing, normally over 14 bars. 50 means gains and losses are equal. In strong trends it can sit above 70 for a long time, so test the 70 and 30 lines instead of trusting them.`,
    where: TERMINAL,
  },

  /* ---------------- mean reversion & trend ---------------- */
  {
    slug: "half-life",
    section: "math",
    topic: "Mean reversion & trend",
    title: "Mean-reversion half-life",
    summary: "How long a stretched price takes to come halfway back.",
    tex: r`x_t = a + b\,x_{t-1} + \varepsilon_t \qquad \mu = \frac{a}{1 - b} \qquad \text{half-life} = \frac{\ln 2}{-\ln b}`,
    vars: [["b", "how much of today carries into tomorrow; reversion needs 0 < b < 1"], [r`\mu`, "the level it returns to"]],
    body: `**Example:** b = 0.97 gives 0.693 ÷ 0.0305 ≈ **23 bars**. If that is longer than you can hold, the idea won't work even if the maths is right. Short samples make b look smaller than it is, so reversion looks faster than it is.`,
    where: TERMINAL,
  },
  {
    slug: "hurst",
    section: "math",
    topic: "Mean reversion & trend",
    title: "Hurst exponent",
    summary: "Whether moves tend to continue or reverse.",
    tex: r`\frac{R(n)}{S(n)} \sim c \cdot n^{H}`,
    vars: [["R(n)", "range of the running total over n bars"], ["S(n)", "standard deviation over n bars"], ["H", "slope on a log-log chart"]],
    body: `- **H above 0.5:** moves tend to continue
- **H near 0.5:** random walk
- **H below 0.5:** moves tend to reverse

This estimate runs a little above 0.5 even on random data when the sample is short. Treat anything between about 0.45 and 0.55 as "can't tell".`,
    where: TERMINAL,
  },
  {
    slug: "variance-ratio",
    section: "math",
    topic: "Mean reversion & trend",
    title: "Variance ratio",
    summary: "Compares long moves with what short moves predict.",
    tex: r`VR(q) = \frac{\text{Var}\left(r_t + r_{t-1} + \dots + r_{t-q+1}\right)}{q \cdot \text{Var}(r_t)}`,
    vars: [["q", "how many bars are joined together"]],
    body: `1 is a random walk, above 1 is trending, below 1 is reverting. On very short bars it often dips below 1 only because price bounces between bid and ask. From Lo and MacKinlay (1988).`,
    where: TERMINAL,
  },
  {
    slug: "first-passage",
    section: "math",
    topic: "Mean reversion & trend",
    title: "Chance of reaching a level",
    summary: "The odds price touches a level within a set time if it has no direction.",
    tex: r`P(\text{touch}) = 2\left[1 - \Phi\!\left(\frac{d}{\sigma\sqrt{n}}\right)\right]`,
    vars: [["d", "distance to the level"], [r`\sigma`, "typical move per bar"], ["n", "bars left"], [r`\Phi`, "normal curve, share below a value"]],
    body: `**Example:** 60 points away, 5 points a bar, 78 five-minute bars left: 60 ÷ 44.2 = 1.36, so about **17%**. Touching is twice as likely as finishing beyond it. Use it as the baseline a real signal must beat.`,
    where: TERMINAL,
  },

  /* ---------------- order flow ---------------- */
  {
    slug: "bulk-volume",
    section: "math",
    topic: "Order flow",
    title: "Estimated buy and sell volume",
    summary: "Splits a bar's volume using how far price moved.",
    tex: r`V^{buy} = V \cdot \Phi\!\left(\frac{\Delta P}{\sigma_{\Delta P}}\right) \qquad \delta = V^{buy} - V^{sell} \qquad CVD_t = \sum_{i \le t} \delta_i`,
    vars: [["V", "volume of the bar"], [r`\Delta P`, "change in close from the bar before"], [r`\sigma_{\Delta P}`, "typical change"], [r`\delta`, "delta"]],
    body: `An unchanged bar counts as half buying and half selling. Because it is worked out from price, it can't show real absorption, where heavy buying fails to move price.`,
    where: TERMINAL,
  },
  {
    slug: "vpin",
    section: "math",
    topic: "Order flow",
    title: "VPIN",
    summary: "How one-sided trading has been, measured in volume instead of time.",
    tex: r`VPIN = \frac{1}{N}\sum_{i=1}^{N} \frac{\left|V_i^{buy} - V_i^{sell}\right|}{V_i^{buy} + V_i^{sell}}`,
    vars: [["N", "number of equal-volume buckets, 50 here"]],
    body: `0 is balanced and 1 is all one way. It says flow is one-sided, not which way. Researchers disagree about how well it predicts trouble, so test it before using it.`,
    where: TERMINAL,
  },
  {
    slug: "kyle-lambda",
    section: "math",
    topic: "Order flow",
    title: "Kyle's lambda",
    summary: "How far price moves for a given amount of net buying.",
    tex: r`\Delta P_t = \lambda \cdot Q_t + \varepsilon_t`,
    vars: [["Q_t", "net signed volume in the bar, in thousands of contracts"], [r`\lambda`, "points of movement per 1,000 contracts"]],
    body: `High lambda means a thin market, where the same order moves price further. Expect more slippage. Here Q itself is estimated from price, which pushes lambda up, so compare it with its own past instead of reading the number alone.`,
    where: TERMINAL,
  },

  /* ---------------- options ---------------- */
  {
    slug: "black-scholes-delta",
    section: "math",
    topic: "Options",
    title: "Option delta",
    summary: "How much an option moves for a one-point move in the market.",
    tex: r`d_1 = \frac{\ln(S / K) + \tfrac{1}{2}\sigma^{2} T}{\sigma\sqrt{T}} \qquad \Delta_{call} = \Phi(d_1) \qquad \Delta_{put} = \Phi(d_1) - 1`,
    vars: [["S", "price now"], ["K", "strike"], [r`\sigma`, "implied volatility"], ["T", "time left, in years"]],
    body: `Black–Scholes with interest and dividends set to zero, which is fine for options expiring today or this week.`,
    where: TERMINAL,
  },
  {
    slug: "gamma-exposure",
    section: "math",
    topic: "Options",
    title: "Gamma exposure (GEX)",
    summary: "Estimated dollars dealers must trade for each 1% move.",
    tex: r`GEX_K = |\Gamma_K| \cdot w_K \cdot 100 \cdot S^{2} \cdot 0.01 \qquad \text{Net} = \sum GEX^{call} - \sum GEX^{put}`,
    vars: [[r`\Gamma_K`, "gamma at strike K"], ["w_K", "open interest or today's volume"], ["S", "price now"], ["100", "shares per option"]],
    body: `- **Positive:** dealers sell rallies and buy dips, which tends to calm price
- **Negative:** dealers chase price, which tends to stretch moves
- **Flip:** the price where it changes sign

**Example:** gamma 0.01, 10,000 contracts, price 500: **$25 million** per 1%. It assumes dealers are long calls and short puts, which is a guess.`,
    where: TERMINAL,
  },

  /* ---------------- portfolio ---------------- */
  {
    slug: "portfolio-variance",
    section: "math",
    topic: "Portfolio",
    title: "Risk of two strategies together",
    summary: "Why two average strategies can beat one good one.",
    tex: r`\sigma_p^{2} = w_1^{2}\sigma_1^{2} + w_2^{2}\sigma_2^{2} + 2\,w_1 w_2\,\rho\,\sigma_1\sigma_2`,
    vars: [["w", "share in each strategy"], [r`\sigma`, "volatility of each"], [r`\rho`, "correlation between them"]],
    body: `**Example:** two equal strategies with the same Sharpe and zero correlation, split half and half, have √2 = **1.41 times** the Sharpe of either one. At a correlation of 1 there is no benefit.`,
    where: LAB,
  },
  {
    slug: "absorption-turbulence",
    section: "math",
    topic: "Portfolio",
    title: "Absorption ratio and turbulence",
    summary: "How tightly markets are moving together, and how strange today is.",
    tex: r`AR = \frac{\sum_{i=1}^{k} \lambda_i}{\sum_{i=1}^{N} \lambda_i} \qquad d_t = \frac{1}{N}(r_t - \mu)^{\top}\,\Sigma^{-1}(r_t - \mu)`,
    vars: [[r`\lambda_i`, "strength of each shared driver, largest first (eigenvalues)"], ["r_t", "today's returns"], [r`\mu, \Sigma`, "their normal average and covariance"]],
    body: `High absorption means a few drivers explain everything, so a shock spreads quickly. High turbulence means today's mix of moves is unusual, even if each move is small. From Kritzman and co-authors.`,
    where: TERMINAL,
  },
];

export function refBySlug(slug: string): RefCard | undefined {
  return REFERENCE.find((c) => c.slug === slug);
}

/** Words of the query must all appear somewhere in the card. */
export function matchRef(c: RefCard, q: string): boolean {
  const hay = `${c.title} ${c.summary} ${c.topic} ${c.body} ${(c.vars ?? []).map((v) => v[1]).join(" ")}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** Starting text for a new page in each section. */
export const STARTERS: Record<SectionId, string> = {
  methodology: `## What it is for

## Steps

1.

## What would prove it wrong

## Mistakes to avoid

`,
  note: "",
  math: `## What it tells me

## Worked example

## When it misleads

`,
};
