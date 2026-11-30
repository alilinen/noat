<script lang="ts">
  import type { Asset } from '#lib/domain/catalog.ts';
  import AssetMark from './AssetMark.svelte';
  let { asset }: { asset: Asset } = $props();
</script>
<div class="identity"><AssetMark {asset} /><div><strong>{asset.code}</strong><span class="asset-name">{asset.name}</span></div></div>
