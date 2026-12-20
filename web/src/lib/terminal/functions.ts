// Function directory for the Terminal. Numbers 1–27 follow the Morphe desk's
// main menu, so the same mnemonic or number opens the same function; 28 and
// up are this desk's own (Session Bias, data connections). Type a mnemonic or
// its number in a panel's command line, then <GO>.

export type FnGroup = "Trade" | "Tape" | "Options" | "Studies" | "Market" | "Bias" | "Desk";

export type TermFn = {
  n: number;
  code: string;
  name: string;
  group: FnGroup;
  desc: string;
  tabs?: string[]; // numbered sub-views under the function bar
  needs?: string; // the data it reads, in words
};

export const GROUP_ORDER: FnGroup[] = ["Trade", "Tape", "Options", "Studies", "Market", "Bias", "Desk"];

export const FUNCTIONS: TermFn[] = [
  // Trade
  { n: 1, code: "CHRT", name: "Chart", group: "Trade", desc: "Candles with every level, the session profile, VWAP and your scripts as layers you switch on.", tabs: ["Chart", "Profiles", "TPO", "Record"], needs: "Bars" },
  { n: 2, code: "LVLS", name: "Daily levels", group: "Trade", desc: "The prices to work today, why each one is there, and what price did at each.", tabs: ["Book", "Today"], needs: "Bars" },
  { n: 3, code: "BRF", name: "Desk brief (AI)", group: "Trade", desc: "The desk read in sentences, with a question box over the same snapshot.", needs: "Bars; Claude or Gemini for questions" },
  { n: 4, code: "JRNL", name: "Journal", group: "Trade", desc: "Your trades, each saved with what the desk read at entry; statistics from your own results.", tabs: ["Trades", "Statistics", "Vault entries"] },
  { n: 5, code: "SGNL", name: "Signals", group: "Trade", desc: "Your own models from components: a regime filter, a level and a trigger, evaluated live with alerts.", tabs: ["Builder", "Live", "Backtest"], needs: "Bars" },
  { n: 6, code: "PORT", name: "Portfolio", group: "Trade", desc: "Several signal models, each for its own kind of day; only the ones that fit today's regime vote.", needs: "Bars" },
  { n: 7, code: "SOCL", name: "Community", group: "Trade", desc: "People on the desk: channels, messages and who is here.", tabs: ["Channels", "People"] },
  // Tape
  { n: 8, code: "OFLW", name: "Orderflow", group: "Tape", desc: "Candles with every session's volume profile, estimated delta and CVD, TPO and the tape's speed.", tabs: ["Profiles", "Delta", "TPO", "Tape"], needs: "Bars" },
  { n: 9, code: "FLOW", name: "Tape physics", group: "Tape", desc: "Self-excitation, CVD, Kyle λ, VPIN and the liquidity map (time × price).", tabs: ["Tape physics", "Liquidity map"], needs: "Bars" },
  { n: 10, code: "INST", name: "Institutional", group: "Tape", desc: "Execution schedules, change points and jumps, reflexivity, impact, intrinsic time, path models and lead-lag.", tabs: ["Chart", "Execution", "Change points & jumps", "Reflexivity", "Impact & liquidity", "Intrinsic time", "Path models", "Lead-lag"], needs: "Bars" },
  { n: 11, code: "AGNT", name: "Execution agents", group: "Tape", desc: "Volatility and volume nowcast, block and sweep detection, liquidity by hour and the shadow schedule.", tabs: ["Nowcast", "Blocks & sweeps", "Liquidity", "Shadow schedule"], needs: "Bars" },
  // Options
  { n: 12, code: "OPT", name: "Options", group: "Options", desc: "Where dealers are positioned, mapped onto the futures: gamma by strike, walls and the flip, greeks, the ladder, term and skew.", tabs: ["Positioning", "Greeks", "Strike ladder", "Term & skew"], needs: "Tradier options chains" },
  // Studies
  { n: 13, code: "PRSM", name: "Prism studies", group: "Studies", desc: "The intraday model library: topology, regimes, stochastic processes, volatility, information, spectral and microstructure.", needs: "Bars" },
  { n: 14, code: "SWNG", name: "Swing studies", group: "Studies", desc: "The multi-day library: trend and regime, structure, range and risk, breadth and rotation, calendar and analogs.", tabs: ["Trend & regime", "Structure", "Range & risk", "Breadth & rotation", "Calendar"], needs: "Daily bars" },
  { n: 15, code: "FRAC", name: "Fractals", group: "Studies", desc: "What the closest look-alikes of the last hours did next: the cone, strong zones and the fair value of strikes.", tabs: ["Chart", "Statistics", "Spread"], needs: "Bars" },
  { n: 16, code: "GRAV", name: "Gravity", group: "Studies", desc: "Support and resistance from the tape: prices where volume was absorbed and moves stopped, and how much still stands.", needs: "Bars" },
  { n: 17, code: "VISN", name: "Vision", group: "Studies", desc: "The three most stacked levels of the whole desk, drawn as bands on the chart and watched.", needs: "Bars (options walls when linked)" },
  { n: 18, code: "SCRP", name: "Scripts", group: "Studies", desc: "Write indicators in Terminal Script, run them on the chart, save and share them.", tabs: ["Editor", "Mine", "Library", "Reference"], needs: "Bars" },
  { n: 19, code: "RSCH", name: "Research", group: "Studies", desc: "Bring any dataset in and take it apart: distributions, correlations, conditions by hour and day.", tabs: ["Datasets", "Workbench", "Notes"] },
  { n: 20, code: "ALPH", name: "Alpha Studio", group: "Studies", desc: "Build a model on the desk's features, grade it out of sample against a random control, then run it as a copilot.", tabs: ["Build", "Copilot"], needs: "Bars" },
  // Market
  { n: 21, code: "PULS", name: "Pulse", group: "Market", desc: "Who moves the index: contribution by name, the sector map, earnings and positioning.", tabs: ["Movers", "Map", "Earnings", "Positioning"], needs: "Quotes; Finnhub for earnings" },
  { n: 22, code: "SPEC", name: "Spectrum", group: "Market", desc: "How tightly the market is wound: absorption ratio, turbulence, the eigen-spectrum and the correlation network.", tabs: ["Fragility", "Turbulence", "Eigen-spectrum", "Network"], needs: "Daily sector ETF closes" },
  { n: 23, code: "MACR", name: "Macro", group: "Market", desc: "Today against history: the cross-asset tape, releases, rates and stress, and days like today.", tabs: ["Cross-asset", "Releases", "Rates & stress", "Days like today"] },
  { n: 24, code: "OUTL", name: "Outlook", group: "Market", desc: "The week's pull, the day's structure and each session's regime, each with its lean.", tabs: ["Weekly", "Daily", "Session", "All"], needs: "Bars" },
  { n: 25, code: "ECON", name: "Economic", group: "Market", desc: "The implied policy path from the bill curve, the Treasury curve against fed funds, and the week's releases.", tabs: ["Implied path", "Rates", "Releases"] },
  { n: 26, code: "NEWS", name: "News wire", group: "Market", desc: "Headlines scored for tone and tied to the index's names.", needs: "Finnhub, or GDELT" },
  // Desk
  { n: 27, code: "GUID", name: "Guide", group: "Desk", desc: "How to use every board, panel and function." },
  // Bias (this desk)
  { n: 28, code: "BIAS", name: "Session bias", group: "Bias", desc: "Bullish / bearish reads for NQ and ES in Asia, London and New York from macro and price signals.", tabs: ["Today", "Signals", "Why"] },
  { n: 29, code: "CLK", name: "Session clock", group: "Bias", desc: "Each session's lock, open and close, with live countdowns." },
  { n: 30, code: "CAL", name: "Calendar", group: "Bias", desc: "High and medium impact USD releases this week and next." },
  { n: 31, code: "RED", name: "Red folder", group: "Bias", desc: "CPI, PPI, jobs and Fed events that cap a call's conviction." },
  { n: 32, code: "GAP", name: "Sunday gap", group: "Bias", desc: "The weekend gap at the Globex reopen, and how often gaps like it filled.", needs: "Bars" },
  { n: 33, code: "DATA", name: "Data connections", group: "Desk", desc: "Link the feeds every function reads, pick the bars source, and add any API." },
  { n: 34, code: "FEED", name: "Custom feeds", group: "Desk", desc: "The live response of every custom API you linked in DATA." },
  { n: 97, code: "MENU", name: "Main menu", group: "Desk", desc: "Every function, by number and mnemonic." },
];

export function findFn(q: string): TermFn | undefined {
  const s = q.trim().toUpperCase().replace(/<GO>$/, "").trim();
  if (!s) return undefined;
  if (/^\d+$/.test(s)) return FUNCTIONS.find((f) => f.n === Number(s));
  return FUNCTIONS.find((f) => f.code === s) ?? FUNCTIONS.find((f) => f.name.toUpperCase() === s);
}

export type Board = { id: string; label: string; panels: string[] };

// Numbered boards across the top; each opens with its own four functions.
export const BOARDS: Board[] = [
  { id: "desk", label: "Desk", panels: ["CHRT", "LVLS", "BIAS", "NEWS"] },
  { id: "tape", label: "Tape", panels: ["OFLW", "FLOW", "INST", "AGNT"] },
  { id: "market", label: "Market", panels: ["MACR", "PULS", "OUTL", "ECON"] },
  { id: "study", label: "Study", panels: ["FRAC", "PRSM", "SWNG", "SPEC"] },
];
