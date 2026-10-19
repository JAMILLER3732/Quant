# VP Reversal Model (TradingView indicator)

`vp_reversal_model.pine` draws four anchored volume profiles at once on an intraday futures chart:
3-Day, 5-Day, 7-Day and Monthly. It marks the top HVNs of each profile, plots your option levels,
and highlights **reversal zones** where several of them line up.

## Install
1. TradingView → Pine Editor → New → paste the whole file → **Add to chart**.
2. Use an intraday chart (1m–60m) on a CME futures symbol (NQ1!, ES1!, …).
   Load enough history for the 7-Day / Monthly window. The table shows ⚠ if a profile is missing data.

## Anchoring (from the anchoring chart)
Each session opens at **6 PM ET** the evening before its trading day. An N-day profile is
**the N sessions before today plus today's developing session**, anchored at the 6 PM open N sessions back:

| Today | 7-Day anchor (6 PM) | 5-Day anchor (6 PM) | 3-Day anchor (6 PM) |
|-------|---------------------|---------------------|---------------------|
| Mon   | Wed                 | Sun                 | Tue                 |
| Tue   | Thu                 | Mon                 | Wed                 |
| Wed   | Sun                 | Tue                 | Thu                 |
| Thu   | Mon                 | Wed                 | Sun (this week)     |
| Fri   | Tue                 | Thu                 | Mon (this week)     |

After 6 PM the next day's session is "today". For example, at 7 PM Thursday the indicator already uses the Friday anchors.
Monthly covers every session whose trading date is in the current month (or the previous month, set in the inputs).

**Day counting** input:
- *Weekdays (matches chart)*: anchors fall on exactly the weekday listed in the chart, even in a holiday week.
- *Actual sessions*: counts real sessions in the data, so a holiday is skipped and the window still holds N full sessions.

## Reversal model workflow
1. **Option levels**: paste the day's levels into *Option levels*, one per line (`25000 Call Wall`).
   TradingView can't fetch options data, so you have to enter them.
2. **Profiles**: 3D / 5D / 7D / Monthly, each with its own visibility toggle and color.
3. **Top 3 HVNs** per profile: local volume peaks ranked by volume, kept a minimum number of rows apart.
   Each one is drawn as a zone (its price row) from the profile anchor to the right edge.
4. **Reversal zones**: overlapping HVN zones from different profiles are merged and scored.
   3D carries the most weight because it's the closest to current price. Defaults are 3D 4 · 5D 3 · 7D 2 · Monthly 1, plus Option 3
   when an option level sits in the zone. Zones scoring at or above *Min score* (default 5) are marked.
   The table lists the nearest zones above and below price. You can set an alert with
   *Any alert() function call* to be notified when a bar closes inside a reversal zone.

## Matching your own TradingView VP
Set *Number of rows* to the row count you use on TradingView's Volume Profile (default 24).
Turn on *Use intrabar data* (e.g. 1m on a 5m chart) to build the profiles from lower-timeframe bars,
as TradingView's built-in VP does.
