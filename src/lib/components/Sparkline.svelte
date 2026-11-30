<script lang="ts">
  import { historySummary } from '#lib/domain/history-view.ts';
  import { historySegments, type HistorySeries, type HistoryRange } from '#lib/domain/history.ts';
  let { series, code, open, range = '7D', cadence }: {
    series?: HistorySeries; range?: HistoryRange; code: string;
    cadence?: { label: string; title: string } | null;
    open: (code: string, trigger: HTMLElement) => void;
  } = $props();
  const values = $derived(series?.points.flatMap(p => p.value === null ? [] : [p.value]) ?? []);
  const change = $derived(series?.range === '24H' ? series.change : historySummary(series).percent);
  const changeRange = $derived(series?.range ?? range);
  const changeLabel = $derived(change == null ? '—' : `${change < 0 ? '−' : change > 0 ? '+' : ''}${Math.abs(change).toFixed(2)}%`);
  const low = $derived(values.length ? Math.min(...values) : 0);
  const span = $derived(values.length ? Math.max(...values) - low : 0);
  const paths = $derived(historySegments(series?.points ?? [], series?.range === '24H').map(segment => segment.map(p => {
    const index = series!.points.indexOf(p);
    return [4 + index / Math.max(1, series!.points.length - 1) * 84, span ? 27 - (p.value! - low) / span * 22 : 16];
  })));
</script>
<div class="row-detail rate-summary">
  <span class="row-change" class:positive={change != null && change > 0} class:negative={change != null && change < 0}
    title={`${changeRange} change${change == null ? ' unavailable' : ''}`}>
    {changeLabel}<span class="sr-only">{change == null ? ` ${changeRange} change unavailable` : ` over ${changeRange}`}</span>
  </span>
  {#if cadence}<span class="rate-cadence" title={cadence.title}><span aria-hidden="true">·&nbsp;</span>{cadence.label}</span>{/if}
</div>
<button class="sparkline" aria-label={`Chart for ${code}`} title={`${series?.range ?? range} history`} data-range={series?.range ?? range} onclick={event => open(code, event.currentTarget)}>
  <svg viewBox="0 0 92 32" aria-hidden="true">{#if values.length}{#each paths as path}{#if path.length === 1}<circle cx={path[0][0]} cy={path[0][1]} r="1.5" fill="currentColor" />{:else}<polyline points={path.map(p => p.join(',')).join(' ')} fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />{/if}{/each}{:else}<path d="M4 16h84" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />{/if}</svg>
</button>
