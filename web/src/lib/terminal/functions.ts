// Function directory for the Terminal. Each function has a mnemonic you can
// type in a panel's command line (or its number). `ready` functions work
// today; the rest show what they will do and which data connection they need,
// so they can be implemented one by one.

export type FnGroup = "Trade" | "Tape" | "Options" | "Bias" | "Studies" | "Market" | "Desk";

export type TermFn = {
  n: number;
  code: string;
  name: string;
  group: FnGroup;
  desc: string;
  needs?: string[]; // data connections (ids in CONNECTIONS) this function reads
  ready?: boolean;
  tabs?: string[]; // numbered sub-views shown under the function bar
};

export const GROUP_ORDER: FnGroup[] = ["Trade", "Tape", "Options", "Bias", "Studies", "Market", "Desk"];

export const FUNCTIONS: TermFn[] = [
  // Trade
  { n: 1, code: "CHRT", name: "Chart", group: "Trade", desc: "Candles with session profile, footprint, TPO and every level, wall and study as a layer.", needs: ["prices"], tabs: ["Chart", "Profiles", "Footprint", "TPO", "Record"] },
  { n: 2, code: "LVLS", name: "Daily levels", group: "Trade", desc: "The prices to work today, and why each one is there.", needs: ["prices", "options"] },
  { n: 3, code: "BRF", name: "Desk brief (AI)", group: "Trade", desc: "The desk read in plain sentences, with a question box over the same snapshot.", needs: ["ai"] },
  { n: 4, code: "JRNL", name: "Journal", group: "Trade", desc: "Your latest journal entries from the vault, shown right here.", ready: true },
  { n: 5, code: "SGNL", name: "Signals", group: "Trade", desc: "Your own models built from components: topology, fields, stochastic processes.", needs: ["prices"] },
  { n: 6, code: "PORT", name: "Portfolio", group: "Trade", desc: "Several models, each for its own kind of day; only the ones that fit today vote.", needs: ["prices"] },
  { n: 7, code: "SOCL", name: "Community", group: "Trade", desc: "People on the desk: messages, groups and shared reads." },
  // Tape
  { n: 8, code: "OFLW", name: "Orderflow", group: "Tape", desc: "Candles with profiles, footprint, TPO and the tape.", needs: ["prices", "tape"] },
  { n: 9, code: "FLOW", name: "Tape physics", group: "Tape", desc: "Hawkes intensity, CVD, Kyle λ, VPIN and the liquidity map.", needs: ["tape"] },
  { n: 10, code: "INST", name: "Institutional", group: "Tape", desc: "Execution algorithms, change points and jumps, market impact.", needs: ["tape"] },
  { n: 11, code: "AGNT", name: "Execution agents", group: "Tape", desc: "Nowcast, order detection, child orders, sweeps and blocks.", needs: ["tape"] },
  // Options
  { n: 12, code: "OPT", name: "Options", group: "Options", desc: "Where dealers are positioned, mapped onto the futures.", needs: ["options"] },
  { n: 13, code: "GEX", name: "GEX & strikes", group: "Options", desc: "Gamma exposure by strike, call / put walls and the flip, from QQQ / SPX chains.", needs: ["options"], tabs: ["GEX", "Strike chart", "Walls"] },
  { n: 14, code: "EM", name: "Expected move", group: "Options", desc: "The options-implied range for the session, and the typical move by VIX band.", needs: ["options", "fred"] },
  // Bias (Session Bias)
  { n: 15, code: "BIAS", name: "Session bias", group: "Bias", desc: "Bullish / bearish calls for NQ and ES in Asia, London and New York, frozen at each lock and graded on the window's move.", ready: true, needs: ["prices", "treasury", "effr", "ofr", "options"], tabs: ["Today", "Signals", "Why"] },
  { n: 16, code: "CLK", name: "Session clock", group: "Bias", desc: "Each session's lock, open and close, with live countdowns.", ready: true },
  { n: 17, code: "CAL", name: "Calendar", group: "Bias", desc: "High and medium impact USD releases for this week and next.", needs: ["calendar"], ready: true },
  { n: 18, code: "RED", name: "Red folder", group: "Bias", desc: "CPI, PPI, jobs and Fed events that cap a call's conviction.", needs: ["calendar"], ready: true },
  { n: 19, code: "REC", name: "Record", group: "Bias", desc: "Every graded call, with hit rate by market and session.", needs: ["prices"] },
  { n: 20, code: "MDL", name: "ML model", group: "Bias", desc: "Walk-forward logistic model per market and session; votes only once it beats the base rate.", needs: ["prices"] },
  { n: 21, code: "GAP", name: "Sunday gap", group: "Bias", desc: "The weekend gap at the Globex reopen, and how often it filled.", needs: ["prices"] },
  // Studies
  { n: 22, code: "PRSM", name: "Prism studies", group: "Studies", desc: "The intraday model library: topology, microstructure, realized volatility, regimes.", needs: ["prices"] },
  { n: 23, code: "SWNG", name: "Swing studies", group: "Studies", desc: "The multi-day library: trend and regime, structure, range, breadth.", needs: ["prices"] },
  { n: 24, code: "FRAC", name: "Fractals", group: "Studies", desc: "What the closest look-alikes of the last hours did next.", needs: ["prices"], tabs: ["Chart", "Clusters", "Statistics", "Waves", "Vector", "Spread", "Classic"] },
  { n: 25, code: "GRAV", name: "Gravity", group: "Studies", desc: "Support and resistance from the raw tape: where contracts were absorbed.", needs: ["tape"] },
  { n: 26, code: "VISN", name: "Vision", group: "Studies", desc: "The three most-stacked levels of the whole desk, drawn as bands on the chart.", needs: ["prices"] },
  { n: 27, code: "SCRP", name: "Scripts", group: "Studies", desc: "Write indicators, run them on the chart, publish or share them." },
  { n: 28, code: "RSCH", name: "Research", group: "Studies", desc: "Your vault datasets; heatmaps, 3-D surfaces and conditional stats come next.", ready: true },
  { n: 29, code: "ALPH", name: "Alpha studio", group: "Studies", desc: "Build a model on the engine's features and test it out of sample.", needs: ["prices"] },
  // Market
  { n: 30, code: "PULS", name: "Pulse", group: "Market", desc: "Who moves the index: the sector map, earnings and positioning.", needs: ["prices"] },
  { n: 31, code: "SPEC", name: "Spectrum", group: "Market", desc: "How tightly the market is wound.", needs: ["fred", "options"] },
  { n: 32, code: "MACR", name: "Macro", group: "Market", desc: "Today against history: the cross-asset tape, releases and analog days.", needs: ["treasury", "effr", "ofr", "fred"], ready: true },
  { n: 33, code: "OUTL", name: "Outlook", group: "Market", desc: "The week's pull and structure, the day type and the session regime.", needs: ["prices"] },
  { n: 34, code: "ECON", name: "Economic", group: "Market", desc: "The Treasury par curve against fed funds.", needs: ["treasury", "effr"], ready: true },
  { n: 35, code: "NEWS", name: "News wire", group: "Market", desc: "Market headlines from Finnhub, or GDELT when Finnhub isn't linked.", needs: ["news"], ready: true },
  // Desk
  { n: 36, code: "DATA", name: "Data connections", group: "Desk", desc: "Link the feeds every function reads: prices, rates, options, calendar, news and AI.", ready: true },
  { n: 37, code: "FEED", name: "Custom feeds", group: "Desk", desc: "The live response of every custom API you linked in DATA.", ready: true },
  { n: 38, code: "GUID", name: "Guide", group: "Desk", desc: "How to use the boards, panels and every function.", ready: true },
  { n: 39, code: "MENU", name: "Main menu", group: "Desk", desc: "Every function, by number and mnemonic.", ready: true },
];

export function findFn(q: string): TermFn | undefined {
  const s = q.trim().toUpperCase().replace(/<GO>$/, "").trim();
  if (!s) return undefined;
  if (/^\d+$/.test(s)) return FUNCTIONS.find((f) => f.n === Number(s));
  return FUNCTIONS.find((f) => f.code === s) ?? FUNCTIONS.find((f) => f.name.toUpperCase() === s);
}

export type Connection = { id: string; name: string; source: string; unlocks: string; kind: "free" | "key" | "account" };

// What each function needs, mirroring the Session Bias data table.
export const CONNECTIONS: Connection[] = [
  { id: "prices", name: "NQ / ES minute prices", source: "Your futures feed (LSE WebSocket, or Yahoo quotes as a delayed fallback)", unlocks: "Chart, levels, bias, record, studies", kind: "key" },
  { id: "tape", name: "Tick tape & book", source: "A tick-level futures feed with trades and depth", unlocks: "Orderflow, tape physics, gravity", kind: "account" },
  { id: "options", name: "Options chains (QQQ, SPX)", source: "Tradier (free with a brokerage account), Polygon.io, or your own chain URL", unlocks: "GEX, strikes, expected move, charm signal", kind: "key" },
  { id: "treasury", name: "2-year Treasury", source: "U.S. Treasury daily par yield CSV", unlocks: "Bias yield signal, macro, economic", kind: "free" },
  { id: "effr", name: "Effective fed funds", source: "NY Fed markets API", unlocks: "Policy-gap signal, economic", kind: "free" },
  { id: "ofr", name: "Financial stress index", source: "OFR Financial Stress Index", unlocks: "Bias stress signal, macro", kind: "free" },
  { id: "fred", name: "FRED", source: "FRED API key: VIX, 3-month VIX, 10-year, 2s10s, dollar, credit spreads", unlocks: "Vol read, typical move, spectrum", kind: "key" },
  { id: "calendar", name: "Economic calendar", source: "Weekly economic-calendar JSON (USD, high / medium)", unlocks: "Calendar, red folder, conviction caps", kind: "free" },
  { id: "news", name: "News", source: "Finnhub key (5-minute refresh), GDELT as the fallback", unlocks: "News wire", kind: "key" },
  { id: "ai", name: "AI brief", source: "Claude (Anthropic API key) or Gemini (Google AI Studio key)", unlocks: "Desk brief and Ask", kind: "key" },
];

export type Board = { id: string; label: string; panels: string[] };

// Numbered boards across the top; each opens with its own functions.
export const BOARDS: Board[] = [
  { id: "desk", label: "Desk", panels: ["BIAS", "CLK", "CAL", "NEWS"] },
  { id: "tape", label: "Tape", panels: ["OFLW", "FLOW", "INST", "AGNT"] },
  { id: "market", label: "Market", panels: ["MACR", "ECON", "RED", "DATA"] },
  { id: "study", label: "Study", panels: ["FRAC", "PRSM", "RSCH", "SWNG"] },
];
