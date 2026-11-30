<script lang="ts">
  import { signedIndex } from '#lib/domain/index-charts.ts';
  import IndexIcon from './IndexIcon.svelte';
  let { value }: { value: number | null } = $props();
</script>
<span class="change" class:up={value !== null && value >= 0} class:down={value !== null && value < 0} class:muted={value === null}>{#if value !== null}<IndexIcon name={value >= 0 ? 'rise' : 'fall'} />{signedIndex(value)}%{:else}—{/if}</span>
