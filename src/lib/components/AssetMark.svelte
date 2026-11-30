<script lang="ts">
  import type { Asset } from '#lib/domain/catalog.ts';
  import { assetIdentities } from '#lib/domain/asset-identities.ts';
  let { asset }: { asset: Asset } = $props();
</script>
{#if assetIdentities.has(asset.code)}
  <img class="flag" src={`/flags/${asset.code}.svg`} alt="" draggable="false" loading="lazy" width="32" height="32" />
{:else}
  <span class="asset-mark" aria-hidden="true">{asset.symbol}</span>
{/if}
