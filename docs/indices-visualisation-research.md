# Noat currency strength: index meaning and chart alternatives

Researched 27 November 2026 against primary sources. These are design recommendations for the local prototype, using its existing frozen ECB snapshot; no new provider download or production change was made. Snapshot provenance and coverage are in [the feed verification](ecb-indices-feed-verification.md).

## What the index means

The ECB nominal effective exchange rate measures a currency against a trade-weighted basket of other currencies. It combines bilateral exchange rates geometrically, links successive weighting periods, and sets **1999 Q1 = 100**. Each economy has its own trade weights. An upward movement indicates appreciation against that basket. [ECB methodology, sections 2.1, 2.4 and 2.6](https://www.ecb.europa.eu/pub/pdf/scpsps/ecb.sps49~655da0a6cb.en.pdf); [ECB overview](https://www.ecb.europa.eu/stats/balance_of_payments_and_external/eer/html/index.en.html).

Two numbers must remain visibly distinct:

- **ECB index:** 110 means 10% above the historical base; 90 means 10% below it. This is an index level, not a score out of 100.
- **Noat comparison index:** each selected currency starts at 100 on the same selected start date. A later 105 means +5% since that date; 95 means −5%. This rebasing is a Noat calculation and does not change the source data.

Index levels do not establish whether a currency is overvalued or undervalued. Nominal indices do not adjust for inflation; real indices add price adjustments. Consequently, avoid presenting this nominal index as a purchasing-power measure or a fair-value score. [BIS effective-exchange-rate FAQ](https://data.bis.org/faq?stats-faqs=4).

Comparing selected-period percentage changes answers which currency appreciated more **against its own basket**. It does not establish which currency is most valuable in absolute terms, and subtracting two changes does not produce their bilateral exchange-rate change. This follows from the separate baskets and index definitions above.

Concrete example from the bundled snapshot: GBP goes from **85.7810** on 26 November 2021 to **90.1029** on 26 November 2026. That is **+5.04%** over five years, so the comparison line runs from **100 to 105.04**, despite the native index remaining below 100. [Local data](../design-demos/indices-prototype/ecb-data.json).

Suggested concise explanation: “Each currency is measured against its trading partners. In this comparison, 100 is the start of your selected period. 105 means it has risen 5%; 95 means it has fallen 5%.” Label native values separately as “ECB index · 1999 Q1 = 100”.

## Chart directions

| View | Question it answers | Noat treatment and limitation |
| --- | --- | --- |
| **Line** | How did the change develop? | Keep the existing rebased timeline for path, reversals and exact dates. Lines remain useful when time and trajectory matter. [Datawrapper chart guide](https://www.datawrapper.de/blog/chart-types-guide). |
| **Balance** | Which selected currencies gained or lost most over this period? | Ranked horizontal bars extend from zero to each percentage change. Flag-led rows and signed labels fit Ledger. Every bar needs the same zero and scale. It summarises endpoints and hides the intervening path. [Datawrapper on zero baselines](https://www.datawrapper.de/docs/why-our-column-and-bar-charts-start-at-zero). |
| **Range** | Where is the currency now within the movement seen during this period? | A band joins the observed minimum and maximum cumulative changes; a dot marks the latest change, with zero as the period start. This adapts the range-plot form with an additional current marker. It shows neither the order nor duration of extremes. [Datawrapper range plots](https://www.datawrapper.de/docs/how-to-create-a-range-plot). |
| **Pulse** | When did gains and losses occur? | Currency rows cross consecutive daily, weekly, monthly or quarterly intervals. Colour encodes interval change around zero; tapping reveals dates and numbers. The compact pattern suits Signal, but exact differences need labels/tooltips. [Datawrapper heatmaps](https://www.datawrapper.de/docs/how-to-create-a-heatmap); [diverging colour scales](https://www.datawrapper.de/blog/which-color-scale-to-use-in-data-vis). |

These are established chart forms adapted to Noat, not claims of newly invented charts. **Balance** is the clearest alternative for a quick comparison; **Range** adds context to the endpoint; **Pulse** provides the most distinctive overview of timing.

## Calculation contract

For a positive source index `I(t)`, common selected start `s`, and latest date `e`:

```text
comparison(t) = 100 × I(t) / I(s)
change(t)     = 100 × (I(t) / I(s) − 1)
Balance       = change(e)
Range         = [min(change(t)), max(change(t))], current = change(e)
Pulse(k)      = 100 × (I(t_k) / I(t_(k−1)) − 1)
```

These are Noat's algebraic transformations. For Pulse, `t_0 = s`, then use consecutive actual period-end observations, finishing at `e`. Using first-to-last within each bucket would omit changes across bucket boundaries. Period changes compound: `100 × (product(1 + Pulse(k)/100) − 1)` equals the full-period change; the cells must not be summed or averaged to obtain it.

Suggested granularity: daily for 1M, weekly for 3M, monthly for 6M/1Y, quarterly for 5Y. State the unit visibly and show actual interval dates on inspection. Mark partial first/last intervals; the initial observation is an anchor, not a fabricated zero-return cell. Use actual observation dates, with missing observations remaining missing. The current 40-currency snapshot has an identical numeric date grid, so no interpolation is needed. [Feed verification](ecb-indices-feed-verification.md).

## Important design limits

- **Range is observed history.** It is not a forecast, uncertainty interval, statistical volatility measure or tradable intraday range. Use “Low”, “High”, “Latest” and explicit dates. The band includes zero because the first observation is included.
- **Preserve shared scales.** Balance and Range need a common percentage axis; independently stretching rows would exaggerate small moves. In the snapshot, five-year changes include ARS **−93.44%** and TRY **−74.76%**. These legitimately compress other rows. Offer selection and exact labels; do not silently clip or normalise them. These figures were calculated from the [bundled data](../design-demos/indices-prototype/ecb-data.json).
- **Make Pulse comparable within its view.** Use one symmetric diverging scale centred on zero for all visible cells, a numeric legend and distinct missing-data styling. If the domain changes on selection or period change, update the legend. Do not equate a monthly colour with a daily colour; their durations differ. These are applications of [Datawrapper's colour-scale guidance](https://www.datawrapper.de/blog/which-color-scale-to-use-in-data-vis).
- **Preserve Noat's identity and access.** Keep Pocket/Signal surfaces, circular flags, typography and restrained accents. Use position, signed numbers and labels alongside colour. All essential inspection must work through keyboard and tap as well as hover. These are local product recommendations.

Two further directions worth testing later: **small multiples**, with one comparable timeline per selected currency to reduce overlapping lines; and a **trail inside each range**, adding faint quarterly dots to show how the current position was reached. Small multiples are established, but require explicit shared scales for comparison. The trail is a proposed Noat variation and needs readability testing. [Datawrapper small multiples](https://www.datawrapper.de/blog/small-multiple-line-charts).
