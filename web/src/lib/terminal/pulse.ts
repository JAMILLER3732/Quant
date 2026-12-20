// Pulse universe: the 40 heaviest Nasdaq-100 names with their QQQ weights
// (share of the whole index), as of the Dec 18, 2026 holdings. Update this
// table when the index rebalances. Sectors follow the Pulse board's groups.

export type Name = { s: string; name: string; w: number; sector: string };

export const PULSE_ASOF = "2026-12-18";
export const NAMES: Name[] = [
  { s: "AAPL", name: "Apple", w: 8.1, sector: "Hardware" },
  { s: "NVDA", name: "Nvidia", w: 5.6, sector: "Semiconductors" },
  { s: "MSFT", name: "Microsoft", w: 5.5, sector: "Software" },
  { s: "AMZN", name: "Amazon", w: 4.7, sector: "Consumer" },
  { s: "MU", name: "Micron", w: 4.5, sector: "Semiconductors" },
  { s: "AMD", name: "AMD", w: 3.9, sector: "Semiconductors" },
  { s: "META", name: "Meta", w: 3.5, sector: "Internet & media" },
  { s: "TSLA", name: "Tesla", w: 3.3, sector: "Consumer" },
  { s: "AVGO", name: "Broadcom", w: 3.1, sector: "Semiconductors" },
  { s: "SPCX", name: "Space Exploration Technologies", w: 3.0, sector: "Other" },
  { s: "GOOGL", name: "Alphabet A", w: 2.8, sector: "Internet & media" },
  { s: "WMT", name: "Walmart", w: 2.7, sector: "Consumer" },
  { s: "GOOG", name: "Alphabet C", w: 2.6, sector: "Internet & media" },
  { s: "CSCO", name: "Cisco", w: 2.3, sector: "Hardware" },
  { s: "PLTR", name: "Palantir", w: 2.1, sector: "Software" },
  { s: "COST", name: "Costco", w: 2.1, sector: "Consumer" },
  { s: "PANW", name: "Palo Alto", w: 1.8, sector: "Software" },
  { s: "INTC", name: "Intel", w: 1.4, sector: "Semiconductors" },
  { s: "TXN", name: "Texas Instruments", w: 1.2, sector: "Semiconductors" },
  { s: "NFLX", name: "Netflix", w: 1.2, sector: "Internet & media" },
  { s: "AMGN", name: "Amgen", w: 1.2, sector: "Health care" },
  { s: "AMAT", name: "Applied Materials", w: 1.2, sector: "Semiconductors" },
  { s: "LRCX", name: "Lam Research", w: 1.2, sector: "Semiconductors" },
  { s: "CRWD", name: "CrowdStrike", w: 1.1, sector: "Software" },
  { s: "LIN", name: "Linde", w: 1.1, sector: "Other" },
  { s: "PEP", name: "PepsiCo", w: 0.9, sector: "Consumer" },
  { s: "GILD", name: "Gilead", w: 0.9, sector: "Health care" },
  { s: "KLAC", name: "KLA", w: 0.9, sector: "Semiconductors" },
  { s: "SHOP", name: "Shopify", w: 0.9, sector: "Software" },
  { s: "TMUS", name: "T-Mobile", w: 0.8, sector: "Internet & media" },
  { s: "ADI", name: "Analog Devices", w: 0.8, sector: "Semiconductors" },
  { s: "QCOM", name: "Qualcomm", w: 0.8, sector: "Semiconductors" },
  { s: "ISRG", name: "Intuitive Surgical", w: 0.7, sector: "Health care" },
  { s: "MRVL", name: "Marvell", w: 0.7, sector: "Semiconductors" },
  { s: "STX", name: "Seagate", w: 0.7, sector: "Hardware" },
  { s: "APP", name: "AppLovin", w: 0.6, sector: "Software" },
  { s: "FTNT", name: "Fortinet", w: 0.6, sector: "Software" },
  { s: "ASML", name: "ASML", w: 0.6, sector: "Semiconductors" },
  { s: "VRTX", name: "Vertex", w: 0.6, sector: "Health care" },
  { s: "WDC", name: "Western Digital", w: 0.6, sector: "Hardware" },
];

export type Mover = Name & { move: number; sd: number | null; bp: number; pts: number; m60: number; m15: number; spark: number[] };

/** Pulse's arithmetic: contribution = weight × move; breadth broad ≥ 70%, narrow ≤ 45%, flat inside ±0.15%. */
export function pulse(rows: Mover[]) {
  const totalW = rows.reduce((s, r) => s + r.w, 0);
  const index = rows.reduce((s, r) => s + r.w * r.move, 0) / (totalW || 1);
  const eq = rows.reduce((s, r) => s + r.move, 0) / (rows.length || 1);
  const mean = eq;
  const disp = Math.sqrt(rows.reduce((s, r) => s + (r.move - mean) ** 2, 0) / Math.max(1, rows.length - 1));
  const up = rows.filter((r) => r.move > 0);
  const withIdx = rows.filter((r) => Math.sign(r.move) === Math.sign(index) && r.move !== 0).length / (rows.length || 1);
  const kind = Math.abs(index) < 0.15 ? "flat" : withIdx >= 0.7 ? "broad" : withIdx <= 0.45 ? "narrow" : "mixed";
  const dir = rows.filter((r) => Math.sign(r.bp) === Math.sign(index)).sort((a, b) => Math.abs(b.bp) - Math.abs(a.bp));
  const top3 = dir.slice(0, 3);
  const sumDir = dir.reduce((s, r) => s + Math.abs(r.bp), 0);
  const gross = rows.reduce((s, r) => s + Math.abs(r.bp), 0);
  const sectors = [...new Set(rows.map((r) => r.sector))].map((sec) => {
    const rs = rows.filter((r) => r.sector === sec);
    const w = rs.reduce((s, r) => s + r.w, 0);
    return { sector: sec, w, move: rs.reduce((s, r) => s + r.w * r.move, 0) / (w || 1), bp: rs.reduce((s, r) => s + r.bp, 0), m60: rs.reduce((s, r) => s + (r.w * r.m60) / 100, 0) * 100, up: rs.filter((r) => r.move > 0).length, n: rs.length };
  }).sort((a, b) => b.bp - a.bp);
  return {
    index, eq, disp, kind, up: up.length, n: rows.length, upW: up.reduce((s, r) => s + r.w, 0) / (totalW || 1), covered: totalW,
    carried: top3.map((r) => r.s), carriedShare: sumDir ? top3.reduce((s, r) => s + Math.abs(r.bp), 0) / sumDir : 0,
    top3Gross: gross ? rows.slice().sort((a, b) => Math.abs(b.bp) - Math.abs(a.bp)).slice(0, 3).reduce((s, r) => s + Math.abs(r.bp), 0) / gross : 0,
    bp: rows.reduce((s, r) => s + r.bp, 0), sectors,
  };
}
