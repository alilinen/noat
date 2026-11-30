<script lang="ts">
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import LoadingIndicator from './LoadingIndicator.svelte';
  let { active }: { active: boolean } = $props();
  let reduced = $state(false);
  onMount(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => reduced = preference.matches;
    update(); preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  });
</script>

{#if active}
  <div class="startup-screen" role="status" aria-label="Loading Noat" out:fade={{ duration: reduced ? 0 : 160 }}>
    <LoadingIndicator size={64} decorative />
  </div>
{/if}

<style>
  .startup-screen { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: var(--bg); color: var(--ink); touch-action: none; }
  :global(body:has(.startup-screen)) { overflow: hidden; }
</style>
