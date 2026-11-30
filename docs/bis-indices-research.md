# BIS currency indices: research proposal

Checked 27 November 2026. The user confirmed the product direction, **BIS currency strength over time**. Design and implementation details below remain proposals, not approved implementation. No app, deployment or database changes were made. Findings use official BIS sources and six live API observations; no historical dataset was downloaded.

**Follow-up requirement:** the user wants a fresh index update each day, rather than weekly publication. The ECB is now the preferred source to evaluate for that requirement; see the daily-publication findings below. The BIS findings remain useful for a separate BIS view, but the earlier source recommendation does not satisfy daily publication.

**Subsequent decision and verification, 27 November 2026:** the user selected ECB. Its live feed now verifies 40 currently populated currencies, with RUB missing and BGN discontinued. Eight five-year histories have been downloaded for three isolated interactive mockups. See [ECB feed verification](ecb-indices-feed-verification.md); this supersedes the earlier unverified ECB coverage estimate below. Production indices ingestion remains unimplemented.

## Assessment

BIS looks suitable for a separate **Indices** page that explains how a currency moves against trading partners over time. Start with broad nominal indices; add an optional monthly inflation-adjusted view. Show percentage changes and comparisons rebased to a common start date. Reuse Noat's chart controls and cached history. These are product recommendations, not BIS requirements.

## Verified data characteristics

| Property | Finding |
| --- | --- |
| Broad coverage | 64 economies, not 64 distinct currencies |
| Nominal | Trade-weighted geometric average of bilateral exchange rates; daily and monthly |
| Real | Nominal index adjusted for relative consumer prices; monthly only |
| History | Broad monthly series from 1994; daily from 1996; individual availability must be checked |
| Units | Index, 2020 = 100; not seasonally adjusted |
| Interpretation | Rising values indicate appreciation; index levels do not establish under/overvaluation |
| Euro area | Aggregate excludes intra-euro-area trade; member-country indices include it |
| Publication | Daily observations released around mid-week; monthly data around mid-month |

Source: [BIS EER overview and FAQs](https://data.bis.org/topics/EER).

Use the euro-area aggregate for an EUR-labelled view, with the economy visible. A member-country index is not interchangeable with it. Keep an explicit currency-to-economy mapping and verify supported series through metadata. Do not rank raw index levels as cross-currency strength. These are implementation implications of the definitions above.

The overview listed the last release as **26 November** and the next as **3 December 2026**. The [release calendar](https://data.bis.org/release-calendar?filter=categoryId%3DEER) distinguishes publication dates from reference periods; releases can arrive before the specified date. [BIS tools help](https://data.bis.org/help/tools) documents calendar exports and an RSS feed. Show both “observations through” and “last fetched”; avoid a live-market presentation.

## API and bulk access

The official [v2 API documentation](https://stats.bis.org/api-doc/v2/) links a downloadable [OpenAPI specification](https://stats.bis.org/api-doc/v2/bis-stats-api-latest.yaml). Data requests use `/api/v2/data/dataflow/BIS/WS_EER/1.0/{key}`. The tested keys have frequency, type, basket and reference-area dimensions. `D.N.B.US` means daily nominal broad United States; `D.N.B.XM` is the euro-area counterpart. `M.R.B` requests monthly real broad data.

Small unauthenticated requests succeeded on the research date:

| Query | Latest returned observation |
| --- | --- |
| [Daily US and euro area, last two each](https://stats.bis.org/api/v2/data/dataflow/BIS/WS_EER/1.0/D.N.B.US+XM?lastNObservations=2&format=csv) | 2026-11-24: US 105.44; euro area 106.43 |
| [Monthly real US and euro area, last one each](https://stats.bis.org/api/v2/data/dataflow/BIS/WS_EER/1.0/M.R.B.US+XM?lastNObservations=1&format=csv) | 2026-10: US 108.89; euro area 101.82 |

Responses included `TITLE_TS`, `UNIT_MEASURE`, `TIME_PERIOD`, `OBS_VALUE`, `OBS_STATUS`, `OBS_CONF` and `OBS_PRE_BREAK`. No API key or account was sent. This verifies public access now, not a guarantee of perpetual access.

The specification documents `lastNObservations`/`firstNObservations`, time filtering such as `c[TIME_PERIOD]=ge:2026-01+le:2026-10`, and `updatedAfter` for updates/revisions. Time filtering and revision behavior were not exercised. No authentication scheme or numeric request limit was found in that specification. Do not assume unlimited throughput.

[Bulk downloads](https://data.bis.org/bulkdownload) offer the entire EER topic as zipped CSV, flat CSV and SDMX files. Prefer bounded series queries for normal updates; a selective initial import can avoid fetching unrelated economies. Bulk availability was inspected without downloading a bulk file.

## Revisions and stored history

No explicit EER-specific revision window or guarantee of immutable observations was found. `updatedAfter` is documented API functionality, but its completeness for this dataset remains unverified. BIS describes periodically updated trade weights and changing coverage in its [EER methodology overview](https://data.bis.org/topics/EER).

Proposed handling: upsert by provider/series/date; preserve observation flags, units and fetch timestamps; re-fetch overlapping recent periods; schedule occasional full reconciliation of the selected series. Keep the last successful history available if BIS is unavailable. Recheck/rebuild history if the index base changes, rather than joining different bases. These are engineering recommendations; the reconciliation interval still needs a decision and does not follow a published BIS revision SLA.

## Reuse and open-source distribution

The [permitted-use terms](https://data.bis.org/help/legal) allow statistics reuse subject to conditions: cite BIS in the product, avoid implying endorsement, identify translations as unofficial, and impose no additional charge for including the statistics. BIS disclaims accuracy/fitness and investment advice. Terms may change. API access can be limited or suspended; support and continuing availability are not promised. API terms also restrict redistribution or modification of the APIs themselves.

Practical reading, not a legal opinion: free hosted use and self-hosted local history appear compatible with these conditions. Keep independently written app code under MIT while describing BIS data separately under BIS terms; MIT does not grant downstream users unrestricted rights to the dataset. Preserve source attribution and the terms link in the UI, exports and any distributed data snapshot. Downloading data is explicitly supported by [BIS export help](https://data.bis.org/help/export); no separate retention prohibition was found in the reviewed terms. A paid data add-on would require a fresh assessment of the additional-charge condition.

Suggested UI credit: **Source: [BIS](https://data.bis.org/topics/EER). [Data terms](https://data.bis.org/help/legal).** Label rebased charts or derived percentage changes as Noat calculations. Suggested repository notice: “Application code is MIT licensed. BIS statistics are subject to BIS terms of permitted use.” These notices are proposed wording, not official BIS boilerplate.

## Remaining checks before implementation

- Discover series metadata for Noat's chosen currencies; verify actual first/last dates and the economy mapping.
- Test bounded time filters, status/missing values and `updatedAfter` behavior; establish a reconciliation policy.
- Set conservative polling, retries and an availability/freshness label; numeric rate limits and service uptime commitments remain unknown.
- Keep attribution and third-party data terms distinct from the repository's MIT license. Recheck current terms when implementing.

## Follow-up: fresh daily publication

The user clarified that one daily update is sufficient; hourly data is unnecessary. Daily observation frequency alone is insufficient if the publisher releases those observations weekly.

The ECB publishes nominal effective exchange rates for the euro **and non-euro currencies** in its trading-partner groups. Its [methodology, section 2.6 and Table 3](https://www.ecb.europa.eu/pub/pdf/scpsps/ecb.sps49~655da0a6cb.en.pdf) explicitly states dissemination every working day at 16:30. The document's historical basket sizes differ from the current [EER overview](https://www.ecb.europa.eu/stats/balance_of_payments_and_external/eer/html/index.en.html), which describes the broad EER-40 group and weights updated on 1 January 2026. Use live metadata when integrating rather than hard-coding the paper's older group counts.

Official portal series were located for [USD](https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.E03.USD.EN00.A), [JPY](https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.E03.JPY.EN00.A), [CAD](https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.E03.CAD.EN00.A), [CHF](https://data.ecb.europa.eu/data/datasets/EXR/EXR.D.E03.CHF.EN00.A), GBP, AUD and other currencies. This establishes a promising single-provider daily source; the complete currently populated currency list has not yet been verified.

A bounded live API request for the last two observations of each broad daily nominal series timed out after 25 seconds on 27 November 2026: `https://data-api.ecb.europa.eu/service/data/EXR/D.E03..EN00.A?format=csvdata&lastNObservations=2`. Current values and connectivity are therefore not verified. The timeout is not evidence that the series are missing or permission-restricted.

The [ECB copyright terms](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) permit free use subject to accurate reproduction and ECB attribution; modifications such as calculated growth rates must be disclosed. Further conditions apply to information sold in documents. Preserve data terms separately from MIT code.

Proposed approach: use ECB nominal series as the primary daily index source, retrieve once per working day after publication with bounded retries, store histories on the server, and serve cached/offline views. Keep ECB and BIS series identities and histories distinct because their methods, baskets and reference periods differ. A failed refresh retains the last successful observation and its date. This is a recommendation, not an implemented or approved source change.

Other verified daily sources include the [Bank of England's sterling ERI](https://www.bankofengland.co.uk/statistics/faqs), published the following working morning at 09:30; the [RBA's AUD TWI](https://www.rba.gov.au/statistics/frequency/exchange-rates.html), published daily except relevant holidays; and the [Bank of Canada's CAD CEER](https://www.bankofcanada.ca/rates/exchange/canadian-effective-exchange-rates/). Combining them adds separate methodologies and reuse reviews. The [Federal Reserve H.10 release](https://www.federalreserve.gov/releases/h10/) publishes the previous business week's daily USD indices on Mondays, so it does not solve fresh daily publication.

## Distinct currency coverage comparison

On 27 November 2026, a [BIS query for the latest broad daily nominal observation per economy](https://stats.bis.org/api/v2/data/dataflow/BIS/WS_EER/1.0/D.N.B.?lastNObservations=1&format=csv) returned 64 series, all through 24 November. This includes the euro-area aggregate plus separate indices for all 21 current euro-area countries. For a currency picker that uses only the aggregate for EUR, that gives **43 distinct current currencies** (64 minus the 21 individual country indices). [Bulgaria became the 21st euro-area member on 1 January 2026](https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.pr260101~c830245e42.en.html).

The ECB's current published basket list has 40 non-euro trading partners; together with EUR, its documented currency coverage is **41**. Section 2.6 of the methodology establishes that indices are published for each partner currency as well as the euro. This is a documentation-derived count, not a successful live API census; current populated observations still need verification.

Comparing those lists, BIS additionally has Bosnia and Herzegovina (BAM), North Macedonia (MKD) and Serbia (RSD). The ECB list additionally has Ukraine (UAH). Thus BIS has two more currencies overall, but neither list is a complete superset of the other. Do not compare BIS's 64-economy headline directly with the ECB's 40-partner headline as though both counted distinct currencies.
