<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { HistorySeries } from '#lib/domain/history.ts';
  import type { IndexSummary } from '#lib/domain/indices.ts';
  import { indexDate } from '#lib/domain/index-charts.ts';
  import { officialPegs } from '#lib/domain/pegs.ts';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import HistorySources from './HistorySources.svelte';

  type Page = 'about' | 'sources' | 'indices';
  let { trigger, onclose, initialPage = 'about', history, indices }: {
    trigger: HTMLElement | null; onclose: () => void; initialPage?: Page; history?: HistorySeries; indices?: IndexSummary | null
  } = $props();
  let page = $state<Page>(untrack(() => initialPage));
  let content: HTMLDivElement;
  const title = $derived(page === 'sources' ? 'Data sources' : page === 'indices' ? 'What does the index mean?' : 'About Noat');
  async function navigate(next: Page) {
    const previous = page; page = next; await tick();
    const dialog = content.closest('dialog');
    dialog?.scrollTo({ top: 0 });
    (next === 'about' ? content.querySelector<HTMLElement>(`[data-page="${previous}"]`) : dialog?.querySelector<HTMLElement>('[aria-label="Back to About"]'))?.focus({ preventScroll: true });
  }
</script>

<Dialog {title} {trigger} {onclose} onback={page === 'about' ? undefined : () => { void navigate('about'); }} backLabel="Back to About">
  {#snippet children()}
    <div class="about-content" bind:this={content}>
      {#if page === 'about'}
        <p class="intro">Convert currencies and compare their strength over time.</p>
        <nav aria-label="About Noat">
          <button data-page="sources" onclick={() => navigate('sources')}><Icon name="chart" /><span><strong>Data sources</strong><small>Providers, updates and attribution.</small></span><Icon name="next" /></button>
          <button data-page="indices" onclick={() => navigate('indices')}><Icon name="info" /><span><strong>Reading the indices</strong><small>What the numbers and charts mean.</small></span><Icon name="next" /></button>
          <a class="policy-link" href="/privacy" data-sveltekit-reload><Icon name="info" /><span><strong>Privacy policy</strong><small>How your data is handled</small></span><Icon name="next" /></a>
        </nav>
      {:else if page === 'sources'}
        <section aria-labelledby="conversion-sources"><h3 id="conversion-sources">Currency conversion</h3>
          <dl class="providers">
            <div><dt><a href="https://finnhub.io/" target="_blank" rel="noreferrer">Finnhub</a></dt><dd>Live observations for supported currencies, delivered by Noat in one-minute updates.</dd></div>
            <div><dt><a href="https://openexchangerates.org/" target="_blank" rel="noreferrer">Open Exchange Rates</a></dt><dd>Hourly rates for the broader currency list and fallback coverage.</dd></div>
            <div><dt><a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Frankfurter</a></dt><dd>Daily reference rates and historical data from central banks and other official sources.</dd></div>
          </dl>
          <details><summary>Fixed exchange-rate pegs</summary><p>Where an official peg applies, Noat calculates the rate from its anchor currency using a dated rule.</p>
            <ul>{#each officialPegs as rule}<li><strong>{rule.assetCode}/{rule.anchor}</strong> · {rule.unitsPerAnchor}<br /><a href={rule.sourceUrl} target="_blank" rel="noreferrer">{rule.authority}</a></li>{/each}</ul>
          </details>
        </section>
        <section aria-labelledby="indices-sources"><h3 id="indices-sources">Currency indices</h3>
          <dl class="providers"><div><dt><a href="https://www.ecb.europa.eu/stats/balance_of_payments_and_external/eer/html/index.en.html" target="_blank" rel="noreferrer">European Central Bank (ECB)</a></dt><dd>Daily nominal effective exchange-rate indices. The published series use 1999 Q1 = 100; Noat rebases Trend to the start of the selected period and calculates the changes, ranges and Pulse views.</dd></div></dl>
          <p class="fine"><a href="https://www.ecb.europa.eu/stats/balance_of_payments_and_external/eer/html/index.en.html" target="_blank" rel="noreferrer">Methodology</a> · <a href="https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html" target="_blank" rel="noreferrer">Data terms</a></p>
          {#if indices}<dl class="dates"><dt>Observation</dt><dd>{indexDate(indices.latestDate, true)}</dd><dt>Saved</dt><dd>{indexDate(indices.fetchedAt, true)}</dd><dt>Coverage</dt><dd>{indices.currencies.length} currencies</dd></dl>{/if}
        </section>
        <section aria-labelledby="saved-data"><h3 id="saved-data">Updates &amp; saved data</h3>
          <p>Rates and history are collected and stored by Noat before reaching the app. Saved values open immediately while newer data loads. Update ages and warnings reflect the observations, not when you downloaded them.</p>
          <p>Coverage and publication times vary. Downloaded charts remain available offline. Daily history keeps gaps and changes of source separate; the 24H view connects collected observations. If intraday history is unavailable, it shows a flat line at the latest available rate.</p>
        </section>
        {#if history}<HistorySources series={history} />{/if}
      {:else}
        <p>It measures a currency against a basket of its trading partners, weighted by trade. A rise means it has strengthened against that basket.</p>
        <h3>The number in the list</h3><p>Each currency’s average in <strong>1999 Q1 is set to 100</strong>. It is a starting point, not a score out of 100.</p>
        <div class="index-examples"><div><strong>90</strong><span>10% below</span></div><div><strong>100</strong><span>The baseline</span></div><div><strong>120</strong><span>20% above</span></div></div>
        <h3>The number in Trend</h3><p>Each line starts at <strong>100 at the beginning of your selected period</strong>. Ending at 102 means a 2% rise during that period. Balance and Range show that movement directly as a percentage.</p>
        <p>Each currency has its own basket. A 120 index is not “stronger” than another currency at 90. Compare percentage changes over the same period. These nominal indices do not adjust for inflation.</p>
        <p>Pulse shows consecutive interval changes, which compound rather than add. Missing observations are not filled.</p>
      {/if}
    </div>
  {/snippet}
</Dialog>

<style>
  .about-content { font-size: 14px; line-height: 1.6; }
  p { margin: 0 0 14px; }
  .intro, dd, .fine { color: var(--muted); }
  h3 { margin: 24px 0 10px; font-size: 15px; font-weight: 600; }
  section:first-child h3 { margin-top: 4px; }
  nav { display: grid; }
  nav button, .policy-link { display: flex; align-items: center; gap: 12px; width: 100%; padding: 17px 0; border-top: 1px solid var(--line); text-align: left; }
  .policy-link { color: inherit; text-decoration: none; }
  nav button:hover strong, .policy-link:hover strong { color: var(--accent); }
  nav button span, .policy-link span { flex: 1; }
  nav strong, nav small { display: block; }
  nav strong { font-weight: 600; }
  nav small { font-size: 12px; color: var(--muted); }
  a { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
  .providers { margin: 0; }
  .providers div { margin-bottom: 16px; }
  .providers dt { font-weight: 600; margin-bottom: 3px; }
  dd { margin: 0; }
  details { font-size: 12px; }
  summary { cursor: pointer; }
  details p { margin-top: 10px; }
  ul { padding-left: 18px; }
  li { margin: 12px 0; }
  .fine, .dates { font-size: 12px; }
  .dates { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .dates dd { text-align: right; }
  .index-examples { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 12px 0; text-align: center; }
  .index-examples strong { display: block; font: 500 26px/1.2 var(--numbers); }
  .index-examples span { font-size: 11px; color: var(--muted); }
</style>
