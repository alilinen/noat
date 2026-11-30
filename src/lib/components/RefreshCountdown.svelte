<script lang="ts">
  import { onMount, untrack, type Snippet } from 'svelte';
  import type { CountdownStyle } from '#lib/domain/preferences.ts';
  import type { Snapshot } from '#lib/domain/rates.ts';
  import { RefreshClock, type CountdownConnection } from '#lib/domain/refresh-countdown.ts';
  let { style, snapshot, connection, hasWarnings = false, marketClosed = false, warnings }: {
    style: CountdownStyle; snapshot: Snapshot | null; connection: CountdownConnection;
    hasWarnings?: boolean; marketClosed?: boolean; warnings?: Snippet;
  } = $props();
  const clock = new RefreshClock();
  let view = $state(clock.read(0));
  let mounted = $state(false), visible = $state(true), reduced = $state(false), open = $state(false);
  let button: HTMLButtonElement, popover: HTMLDivElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const quiet = $derived(marketClosed && connection === 'connected' && !hasWarnings);
  const displayState = $derived(quiet ? 'closed' : view.state);
  const label = $derived(quiet ? 'Weekend rates · markets closed' : view.state === 'offline' ? 'Offline · saved rates' : view.state === 'retrying' ? 'Reconnecting'
    : view.state === 'connecting' ? snapshot ? 'Saved rates · updating' : 'Connecting' : view.state === 'waiting' ? 'Waiting for update' : `Next update ~${view.seconds}s`);
  function draw() { view = clock.read(Date.now()); }
  function schedule() {
    clearTimeout(timer);
    if (!mounted || !visible || quiet || connection !== 'connected' || (view.state !== 'counting' && view.finish === null)) return;
    timer = setTimeout(() => { draw(); schedule(); }, style === 'dots' && view.finish !== null && !reduced ? 1000 / 30 : 250);
  }
  $effect(() => {
    const publication = snapshot, mode = connection, shown = visible;
    style; reduced; quiet;
    if (!mounted) return;
    untrack(() => { clock.sync(publication, mode, Date.now(), shown); draw(); schedule(); });
  });
  onMount(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => { reduced = motion.matches; };
    const visibility = () => { visible = !document.hidden; if (!visible) { clock.hide(); clearTimeout(timer); } };
    preference(); visibility(); mounted = true;
    motion.addEventListener('change', preference);
    document.addEventListener('visibilitychange', visibility);
    const close = (event: Event) => {
      if (event.target instanceof Node && popover.contains(event.target)) return;
      if (popover.matches(':popover-open')) popover.hidePopover();
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      clearTimeout(timer); motion.removeEventListener('change', preference); document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close);
    };
  });
  function position() {
    const rect = button.getBoundingClientRect();
    const header = button.closest('.app-header')?.getBoundingClientRect() ?? rect;
    const width = Math.min(220, window.innerWidth - 24);
    const right = style === 'rail' ? header.right : rect.right;
    popover.style.left = `${Math.max(12, Math.min(right - width, window.innerWidth - width - 12))}px`;
    popover.style.top = `${header.bottom + 8}px`;
    popover.style.maxHeight = `${Math.max(80, window.innerHeight - header.bottom - 20)}px`;
  }
</script>
<div class="refresh-countdown" class:rail={style === 'rail'} data-style={style} data-state={displayState} data-warning={hasWarnings} data-finishing={!quiet && view.finish !== null}>
  <button bind:this={button} class="refresh-trigger" aria-label="Rate status" aria-expanded={open} aria-controls="rate-status" popovertarget="rate-status" title={hasWarnings ? `${label} · Rate warnings` : label} onclick={position}>
    {#if style === 'rail'}
      <span class="rail-track" aria-hidden="true"><span class="rail-fill" style:transform={`scaleX(${quiet || reduced || view.state !== 'counting' ? 1 : 1 - view.progress})`}></span></span>
    {:else if quiet}
      <span class="still-dot" aria-hidden="true"></span>
    {:else}
      {#await import('./DotRefresh.svelte')}
        <span class="still-dot" aria-hidden="true"></span>
      {:then module}
        <module.default progress={view.dotProgress} finish={view.finish} {reduced} />
      {:catch}
        <span class="still-dot" aria-hidden="true"></span>
      {/await}
    {/if}
  </button>
  <div class="rate-popover" id="rate-status" bind:this={popover} popover="auto" role="region" aria-labelledby="rate-status-title" ontoggle={event => open = event.newState === 'open'}>
    <h2 id="rate-status-title">Rate status</h2>
    <p class="rate-connection">{label}</p>
    {@render warnings?.()}
  </div>
</div>
<style>
  .refresh-countdown { flex: none; color: var(--accent); }
  .refresh-trigger { position: relative; display: grid; place-content: center; width: var(--toolbar-width, 44px); height: var(--toolbar-width, 44px); border-radius: 9px; color: inherit; }
  .rail { display: contents; }
  .rail .refresh-trigger { position: absolute; z-index: 6; left: calc(-1 * var(--gutter)); right: calc(-1 * var(--gutter)); top: 0; width: auto; height: 20px; display: block; border-radius: 0; }
  .rail-track { position: absolute; inset: 0 0 auto; height: 3px; background: var(--line); overflow: hidden; }
  .rail-fill { display: block; height: 100%; background: currentColor; transform-origin: left; transition: transform .25s linear; }
  [data-state='offline'], [data-state='connecting'] { color: var(--muted); }
  [data-warning='true'], [data-state='waiting'], [data-state='retrying'] { color: #9b7628; }
  :global([data-design='signal']) :is([data-warning='true'], [data-state='waiting'], [data-state='retrying']) { color: #baa76a; }
  [data-state='closed'] { color: #3455da; }
  :global([data-design='signal']) [data-state='closed'] { color: #91aaff; }
  [data-state='closed'] .rail-fill { transition: none; }
  .rate-connection { margin: -7px 0 14px; color: var(--muted); }
  .rate-connection:last-child { margin-bottom: 0; }
  .still-dot { width: 16px; height: 16px; border-radius: 50%; background: currentColor; }
  @media (prefers-reduced-motion: reduce) { .rail-fill { transition: none; } }
</style>
