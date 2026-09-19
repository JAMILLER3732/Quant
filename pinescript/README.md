# Pine Script Indicator Suite

Five standalone Pine Script v6 indicators, each usable independently on
TradingView. Full line-by-line documentation and a guide to pairing them
together for reversal-zone detection on Nasdaq (NQ) futures is provided as a
separate Word document delivered alongside this repo.

| File | Indicator | Pane |
|---|---|---|
| `volume_profile.pine` | Volume Profile (Fixed Range / Session) — POC, VAH, VAL | Overlay |
| `vwap_stdev_bands.pine` | Anchored VWAP with standard-deviation bands | Overlay |
| `bollinger_bands.pine` | Bollinger Bands (selectable MA type) | Overlay |
| `keltner_channel.pine` | Keltner Channel (ATR-based volatility bands) | Overlay |
| `zscore.pine` | Z-Score oscillator (price or returns) | Separate pane |

## Installing on TradingView

1. Open TradingView → Pine Editor (bottom panel).
2. Create a new blank script, delete the placeholder code, paste the
   contents of one `.pine` file.
3. Click **Add to Chart**. Repeat for each of the 5 files — they load as
   5 separate indicators on the same chart.
4. Recommended for NQ futures: apply all 5 to the CME `NQ1!` continuous
   futures chart, on a 1–5 minute timeframe for intraday reversals.

See the Word document for the full breakdown of every input, calculation,
and how to combine the five into confluence-based reversal levels/boxes.
