<script lang="ts">
  import type { HistorySeries } from '#lib/domain/history.ts';
  import { compactTime } from '#lib/domain/history-view.ts';
  import { observationTime, type Quote } from '#lib/domain/rates.ts';
  let { series }: { series: HistorySeries } = $props();
  const transitions = $derived(series.points.filter((point, i, points) => point.value !== null && (i === 0 || point.sourceKey !== points[i - 1].sourceKey)));
  const latest = $derived(series.points.findLast(point => point.value !== null));
  const source = (quote: Quote) => quote.source === 'official-peg' ? 'Fixed peg' : quote.source === 'identity' ? 'USD reference base'
    : `${quote.source === 'finnhub' ? 'Finnhub' : quote.source === 'oxr' ? 'Open Exchange Rates' : 'Frankfurter'} · ${compactTime(observationTime(quote))}`;
</script>

{#if latest && !series.latestRateFallback}
  <details class="history-provenance">
    <summary>Last viewed history · {series.base}/{series.target} · {series.range}</summary>
    {#each transitions as point}<p>From {compactTime(point.time)}<br />{#if point.reference}{point.reference.policy === 'frankfurter-usd-cross' ? 'Frankfurter · USD cross' : point.reference.policy === 'frankfurter-blended' ? 'Frankfurter' : point.reference.policy === 'official-peg' ? 'Fixed peg' : 'Same pair'} · {point.reference.base}/{point.reference.quote} · {compactTime(point.reference.observedOn)}{#each point.reference.pegRules ?? [] as rule}<br />Peg · {rule.version} · {rule.unitsPerAnchor} {rule.assetCode} per {rule.anchor}{/each}{:else}{point.baseQuote ? source(point.baseQuote) : 'Unavailable'} / {point.targetQuote ? source(point.targetQuote) : 'Unavailable'}{/if}</p>{/each}
    <p>{latest.reference?.policy === 'frankfurter-usd-cross' ? 'Archived' : latest.reference ? 'Fetched' : 'Captured'} {compactTime(latest.capturedAt)}</p>
    {#if latest.reference}
      {#each latest.reference.pegRules ?? [] as rule}<p><a href={rule.sourceUrl} target="_blank" rel="noreferrer">{rule.authority}</a> · {rule.version} · {rule.unitsPerAnchor} {rule.assetCode} per {rule.anchor}</p>{/each}
      {#each latest.reference.providers ?? [] as provider}<p>{provider.key} · {compactTime(provider.date)}{provider.excluded ? ' · excluded' : ''}</p>{/each}
    {/if}
    {#each [latest.baseQuote, latest.targetQuote] as quote}{#if quote}<p>{quote.assetCode}: {source(quote)}</p>
      {#if quote.source === 'official-peg'}{#each quote.peg.rules as rule}<p><a href={rule.sourceUrl} target="_blank" rel="noreferrer">{rule.authority}</a> · {rule.version}</p>{/each}{#if quote.peg.market}<p>Anchor: {source(quote.peg.market)}</p>{/if}{/if}
    {/if}{/each}
  </details>
{/if}

<style>
  details { margin-top: 22px; border-top: 1px solid var(--line); padding-top: 16px; font-size: 12px; line-height: 1.6; color: var(--muted); }
  summary { color: var(--ink); cursor: pointer; }
  p { margin: 12px 0; overflow-wrap: anywhere; }
  a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
</style>
