<script lang="ts">
  import { onMount } from 'svelte';
  let { label = 'Loading', size = 24, decorative = false }: { label?: string; size?: number; decorative?: boolean } = $props();
  let element: HTMLSpanElement;
  let paused = $state(false);
  onMount(() => {
    let visible = true;
    const update = () => paused = document.hidden || !visible;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    observer.observe(element);
    document.addEventListener('visibilitychange', update); update();
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  });
</script>

<span class="noat-loading" bind:this={element} style:width={`${size}px`} style:height={`${size}px`}
  role={decorative ? undefined : 'status'} aria-hidden={decorative ? 'true' : undefined}>
  <!-- Exact Coin edge artwork and 2s clockwise Roll from the approved loading study. -->
  <svg class:paused viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <path d="M43 16A34 34 0 1 0 43 84C24.8 74.2 24.8 25.8 43 16Z" />
    <ellipse cx="62" cy="50" rx="24.5" ry="34" />
  </svg>
  {#if !decorative}<span class="loading-label">{label}</span>{/if}
</span>

<style>
  .noat-loading { display: inline-flex; flex: none; vertical-align: middle; color: inherit; }
  svg { display: block; width: 100%; height: 100%; overflow: visible; fill: currentColor; transform-origin: center; animation: noat-coin-roll 2s linear infinite; }
  svg.paused { animation-play-state: paused; }
  .loading-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @keyframes noat-coin-roll { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { svg { animation: none; } }
</style>
