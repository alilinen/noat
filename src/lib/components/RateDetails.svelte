<script lang="ts">
  import type { Asset } from '#lib/domain/catalog.ts';
  import { observationTime, type MarketQuote } from '#lib/domain/rates.ts';
  import { compactAge } from '#lib/domain/rate-display.ts';
  import AssetMark from './AssetMark.svelte';

  let { entries, now }: { entries: { asset: Asset; issue: string; quote?: MarketQuote }[]; now: number } = $props();
</script>

{#if entries.length}
  <ul>{#each entries as entry (entry.asset.code)}
    <li data-warning-code={entry.asset.code} title={entry.issue}>
      <div class="rate-warning-name"><AssetMark asset={entry.asset} /><strong>{entry.asset.code}</strong></div>
      {#if entry.quote}<time datetime={observationTime(entry.quote)} title={observationTime(entry.quote)}>{compactAge(entry.quote, now)}</time>
      {:else}<span class="rate-warning-missing" title={entry.issue} aria-label={entry.issue}>—</span>{/if}
    </li>
  {/each}</ul>
{/if}
