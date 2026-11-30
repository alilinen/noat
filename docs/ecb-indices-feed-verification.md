# ECB daily currency indices: feed verification

Verified **27 November 2026**. The initial eight-currency snapshot was fetched at **11:54:07 UTC** and expanded to all **40** current currencies by **12:22:46 UTC**; the expansion details below supersede the original bundle counts. The public ECB feed supplies daily nominal effective exchange rate indices, with numeric observations through **26 November 2026** in this snapshot. Both checks took place before that day's documented publication time. The prototype dataset is [`design-demos/indices-prototype/ecb-data.json`](../design-demos/indices-prototype/ecb-data.json). No production database or deployment was changed.

## Meaning and publication

These are nominal effective exchange rate indices: trade-weighted geometric averages of bilateral exchange rates. They describe a currency's movement against its trading partners. The ECB publishes indices for the euro **and the other currencies** in its partner groups. The methodology specifies daily nominal dissemination every working day at **16:30**, and a **1999 Q1 = 100** base. Its broad group has history from **4 January 1993**. The paper uses the older EER-41 group name; use current metadata for today's composition. [ECB methodology, sections 2.1 and 2.6, Table 3](https://www.ecb.europa.eu/pub/pdf/scpsps/ecb.sps49~655da0a6cb.en.pdf).

The current overview specifies **40 trading partners**, with weights covering successive three-year periods through **2022–2024**. A rise in the euro index indicates appreciation against its basket. [ECB EER overview](https://www.ecb.europa.eu/stats/balance_of_payments_and_external/eer/html/index.en.html).

The live USD response and its [official series page](https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.E03.USD.EN00.A) identify `EXR.D.E03.USD.EN00.A` as the US dollar's broad nominal effective exchange rate, not a bilateral USD/EUR rate:

| Component | Meaning |
| --- | --- |
| `EXR` | Exchange Rates dataflow |
| `D` | Daily |
| `E03` | Broad EER group of trading partners, fixed composition |
| `USD` | Currency denominator: the indexed currency |
| `EN00` | Nominal effective exchange rate |
| `A` | Average |

The CSV metadata reports `UNIT_INDEX_BASE=99Q1=100`, `UNIT=POINTS`, and four decimals. [Live USD request](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.USD.EN00.A?format=csvdata&lastNObservations=2).

## Live coverage, including exceptions

The [latest-observation census](https://data-api.ecb.europa.eu/service/data/EXR/D.E03..EN00.A?format=csvdata&lastNObservations=2) returned **42 discoverable series**, not 42 currently populated currencies:

- **40** have numeric observations dated 26 November 2026.
- **RUB** has blank current values with `OBS_STATUS=M`. A [separate historical request](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.RUB.EN00.A?format=csvdata&startPeriod=2021-11-26) finds its last numeric value on **1 March 2022**, **26.9947**. Do not present the current blank as zero or silently reuse the old value.
- **BGN** remains discoverable but ends on **30 December 2025**, **154.407**. Bulgaria adopted the euro on 1 January 2026. [ECB announcement](https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.pr260101~c830245e42.en.html).

The 40 currently populated currencies are:

```text
AED ARS AUD BRL CAD CHF CLP CNY COP CZK DKK DZD EUR GBP HKD HUF IDR ILS
INR ISK JPY KRW MAD MXN MYR NOK NZD PEN PHP PLN RON SAR SEK SGD THB TRY
TWD UAH USD ZAR
```

Thus the documented current composition gives **41 currencies including EUR**, while the live usable snapshot has **40** because RUB is missing. BGN is an additional historical key. These distinctions supersede a simple documentation-derived coverage count.

The [first-observation census](https://data-api.ecb.europa.eu/service/data/EXR/D.E03..EN00.A?format=csvdata&firstNObservations=1) returns **4 January 1993** for all 42 keys. This establishes their first available dates; it does not prove gap-free history.

## Bundled prototype data

The [eight-currency history request](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.GBP+EUR+USD+JPY+CHF+CAD+AUD+SEK.EN00.A?format=csvdata&startPeriod=2021-11-26) returned five years, **26 November 2021–26 November 2026**. Each series contains **1,281 numeric observations** with status `A`. Each raw CSV series also contains **546 blank calendar observations** marked `M`; these are omitted from the JSON. There is no interpolation, forward filling, synthetic history, or change to the ECB's index base.

| Currency | Latest native index | Numeric history points |
| --- | ---: | ---: |
| GBP | 90.1029 | 1,281 |
| EUR | 125.9732 | 1,281 |
| USD | 117.6690 | 1,281 |
| JPY | 76.3389 | 1,281 |
| CHF | 191.4279 | 1,281 |
| CAD | 114.6281 | 1,281 |
| AUD | 109.7085 | 1,281 |
| SEK | 89.4107 | 1,281 |

`ecb-data.json` contains:

- `series`: the eight complete five-year histories, each with `code`, `name`, `flag`, `key`, and `[date, value]` points.
- `coverage`: the 40 codes with a numeric value on `latestDate`.
- `latest`: all 42 discovered series, with the latest two observations and their dates. Missing values are `null`; BGN retains its actual old observation date. RUB also records its last numeric observation separately.
- `historyCoverage` and `discoveredCoverage`: explicit lists distinguishing downloaded chart history from available keys.
- Source URLs, verification/fetch timestamps, base, and source notes.

The file contains **10,248 history points** and is approximately **246 KiB**. Validation checked finite positive numbers, unique ordered dates, the expected endpoints, and equality between the eight history endpoints and the independent latest-observation census. Currency display names and flag-country codes are presentation metadata.

For comparison charts, calculate `100 × value / firstVisibleValue`; calculate percentage change as `100 × (last / first − 1)`. Label these as Noat calculations. A shared starting value compares movement over the selected period; native index levels should not be ranked as absolute currency strength. These are prototype design recommendations, not additional ECB data.

## API access and reliability observed

All successful requests were unauthenticated HTTPS GETs. The all-series last-two request completed with HTTP 200 in **25.89 seconds**; the first-observation census in **21.23 seconds**; the eight-currency five-year request in **6.32 seconds**; and the RUB check in **2.66 seconds**. The earlier 25-second timeout was therefore too short for the successful wildcard census observed here. These measurements demonstrate access during this check, not an uptime guarantee.

ECB documents wildcard dimensions, `+` for multiple values, `startPeriod`/`endPeriod`, observation limits, and `format=csvdata`. `updatedAfter` includes added, revised and deleted observations. Conditional requests using `If-Modified-Since` are also documented. [ECB API data documentation](https://data.ecb.europa.eu/help/api/data). The official examples warn that large unfiltered requests can take significant time. [ECB API examples](https://data.ecb.europa.eu/help/api/data-examples).

Recommended integration: fetch selected series after daily publication, allow a bounded timeout longer than the observed 26-second census, retry conservatively, and retain the last successful cache. Store observation dates independently from fetch timestamps. Support revisions and missing observations. No production scheduler, persistence, refresh policy, revision test, or service-level guarantee was implemented or established by this prototype check.

Context7 was attempted first for API documentation, but returned a monthly-quota error. Primary ECB documentation and live ECB responses were used instead. The initial sandbox request failed DNS resolution; the successful bounded requests used approved network access.

## Attribution and reproducibility

Display **Source: European Central Bank** and identify rebasing or calculated changes as Noat calculations. ECB permits free use subject to accurate reproduction and attribution; modifications must be disclosed. Additional conditions apply when information is incorporated in documents sold to users. Keep the statistics' terms distinct from the application's code licence. [ECB copyright terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html).

The source CSVs were downloaded temporarily, parsed with Python's CSV reader, and reduced to the documented JSON fields. Raw CSV SHA-256 fingerprints for this check:

```text
history: d0dea89cc9f23ed85366c7273ed0f87706785e96ea85d1fedb707f3709433680
latest:  10f2edf5dd340b8cb96baf576f4107cab737c0648f6927db87227c9e010f1052
first:   07b4937d685032be048cc2d0426846c0052569d41c999413d19640edb67d62cd
```

Those URLs remain the reproduction instructions; the provider can revise historical observations after this snapshot.

## Expansion to all 40 current currencies

The prototype history was expanded on **27 November 2026**, fetched by **12:22:46 UTC** and verified at **12:24:02 UTC**, using four bounded ten-currency requests with explicit `startPeriod=2021-11-26` and `endPeriod=2026-11-26`. This supersedes the eight-currency bundled-history count above. The observation snapshot remains **26 November 2026**; `coverage`, `latest`, and `discoveredCoverage` are unchanged.

All **40** currencies now have **1,281 numeric observations** (`OBS_STATUS=A`) from **26 November 2021 through 26 November 2026**, totaling **51,240 points** (1,208,061 bytes, about 1180 KiB). Their numeric date grids and first numeric dates are identical. Each raw series contains the same **546 blank `M` observations**, omitted without filling; no additional currency-specific gaps were found in this requested window. The eight existing histories match the original snapshot exactly, and all 40 latest and previous numeric values match the independent latest-observation census. Validation also checked positive finite values, unique ordered dates, exact series keys, units, base, and expected endpoints.

`historyCoverage` now contains all 40 downloaded currencies; each `series` entry keeps the same `code`, `name`, `flag`, `key`, and `points` schema. Existing names and flags were retained from the verified latest-census presentation metadata. The history source URL now reproduces the full currency set and fixed date range; the actual downloads were [batch 1](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.AED+ARS+AUD+BRL+CAD+CHF+CLP+CNY+COP+CZK.EN00.A?format=csvdata&startPeriod=2021-11-26&endPeriod=2026-11-26), [batch 2](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.DKK+DZD+EUR+GBP+HKD+HUF+IDR+ILS+INR+ISK.EN00.A?format=csvdata&startPeriod=2021-11-26&endPeriod=2026-11-26), [batch 3](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.JPY+KRW+MAD+MXN+MYR+NOK+NZD+PEN+PHP+PLN.EN00.A?format=csvdata&startPeriod=2021-11-26&endPeriod=2026-11-26), and [batch 4](https://data-api.ecb.europa.eu/service/data/EXR/D.E03.RON+SAR+SEK+SGD+THB+TRY+TWD+UAH+USD+ZAR.EN00.A?format=csvdata&startPeriod=2021-11-26&endPeriod=2026-11-26). All returned HTTP 200 in 9.10, 10.17, 5.90, and 10.17 seconds respectively.

Raw expansion CSV SHA-256 fingerprints, in batch order:

```text
1: 2afa9c2cda20351fa8daf75be8c800a84dc75a06f49daa5ba59cf1e3c155cc3a
2: 4a7526ffba86d5184eaed772b5b24ce2bff820385d69357b6d12dbf39128e1d3
3: e8964d3150257d9ab06b30a6970d49d9f8e966f3ccafb4ae4630517e13924c76
4: c3b6f4148437e16f56e04e9122aa460c018d60a537aea8da45516fda8d0df4fd
```

Context7 again returned a monthly-quota error; the data verification used the public ECB CSV responses directly. Downloads remained local. No production data or deployment was changed.
