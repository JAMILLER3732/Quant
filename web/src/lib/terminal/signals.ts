// Macro signals, exactly as Session Bias computes them (engine/bias.py):
//   Financial stress  OFR index, 5-observation change: falling >= 0.05 eases (+1), rising (-1).
//   2-year yield      last daily change >= 5 bp: a jump tightens (-1), a drop eases (+1).
//   Policy gap        2Y minus EFFR, 5-session change <= -10 bp: more cuts priced (+1), >= +10 (-1).
export type Pt = [string, number];
export type Signal = { label: string; text: string; score: -1 | 0 | 1; ready: boolean };

export function macroSignals(fsi: Pt[] | null, y2: Pt[] | null, ff: Pt[] | null): Signal[] {
  const out: Signal[] = [];
  if (fsi && fsi.length >= 6) {
    const ch = fsi[fsi.length - 1][1] - fsi[fsi.length - 6][1];
    const s = Math.abs(ch) >= 0.05 ? (ch < 0 ? 1 : -1) : 0;
    out.push({ label: "Financial stress", ready: true, score: s as Signal["score"], text: `OFR stress ${fsi[fsi.length - 1][1].toFixed(2)}, ${ch >= 0 ? "+" : ""}${ch.toFixed(2)} over 5 readings. ${s === 0 ? "Too small to vote." : s > 0 ? "Stress is easing." : "Stress is rising."}` });
  } else out.push({ label: "Financial stress", ready: false, score: 0, text: "Waiting for the OFR stress feed." });

  if (y2 && y2.length >= 2) {
    const [d1, v1] = y2[y2.length - 1];
    const bp = Math.round((v1 - y2[y2.length - 2][1]) * 100);
    const s = Math.abs(bp) >= 5 ? (bp > 0 ? -1 : 1) : 0;
    out.push({ label: "2-year yield", ready: true, score: s as Signal["score"], text: `2-year Treasury ${v1.toFixed(2)}% (${bp >= 0 ? "+" : ""}${bp} bp on ${d1}). ${s === 0 ? "Under 5 bp: no vote." : s < 0 ? "A jump in the Fed-sensitive yield tightens conditions." : "A drop in the Fed-sensitive yield eases conditions."}` });
  } else out.push({ label: "2-year yield", ready: false, score: 0, text: "Waiting for the Treasury feed." });

  if (y2 && y2.length >= 6 && ff && ff.length) {
    const gapNow = (y2[y2.length - 1][1] - ff[ff.length - 1][1]) * 100;
    const then = y2[y2.length - 6];
    const ff5 = ff.filter((r) => r[0] <= then[0]);
    const gapThen = (then[1] - (ff5.length ? ff5[ff5.length - 1][1] : ff[0][1])) * 100;
    const ch = gapNow - gapThen;
    const s = Math.abs(ch) >= 10 ? (ch < 0 ? 1 : -1) : 0;
    out.push({ label: "Policy gap (2Y − Fed funds)", ready: true, score: s as Signal["score"], text: `${gapNow >= 0 ? "+" : ""}${gapNow.toFixed(0)} bp, ${ch >= 0 ? "+" : ""}${ch.toFixed(0)} bp over 5 sessions. ${s === 0 ? "Under 10 bp: no vote." : s > 0 ? "The market is pricing in more cuts." : "The market is pricing out cuts."}` });
  } else out.push({ label: "Policy gap (2Y − Fed funds)", ready: false, score: 0, text: "Waiting for the Treasury and fed funds feeds." });
  return out;
}

/** Score = sum / max(3, votes); conviction bands from Session Bias. */
export function scoreOf(sigs: Signal[]) {
  const votes = sigs.filter((s) => s.score !== 0);
  const sum = votes.reduce((a, s) => a + s.score, 0);
  const score = votes.length ? sum / Math.max(3, votes.length) : 0;
  const a = Math.abs(score);
  // High needs 20+ graded calls at 55%+; with no graded record here it caps at Medium.
  const conviction = a < 0.25 ? "Very low" : a < 0.45 ? "Low" : "Medium";
  return { score, lean: score > 0 ? "Bullish" : score < 0 ? "Bearish" : "Neutral", conviction, votes: votes.length };
}
