<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Theme } from '#lib/domain/preferences.ts';
  import Icon from './Icon.svelte';
  let { current, theme, compact = false }: { current: 'converter' | 'indices'; theme: Theme; compact?: boolean } = $props();
  let open = $state(false);
  let mounted = $state(false);
  onMount(() => { mounted = true; });
  let indicesAvailable = $state(true);
  let wrap: HTMLDivElement;
  let trigger: HTMLButtonElement;
  function dismiss(focus = false) { open = false; if (focus) trigger.focus({ preventScroll: true }); }
  async function toggle() {
    open = !open;
    if (open) {
      if (!navigator.onLine && current !== 'indices') {
        indicesAvailable = false;
        void import('#lib/storage/offline-modules.ts').then(module => module.isModuleAvailableOffline('indices')).then(available => indicesAvailable = available).catch(() => {});
      } else indicesAvailable = true;
      await tick(); wrap.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
    }
  }
  function keys(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const items = [...wrap.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]')];
      const position = items.indexOf(document.activeElement as HTMLAnchorElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (position + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  }
</script>
<svelte:window onpointerdown={event => { if (open && !wrap.contains(event.target as Node)) dismiss(); }} onkeydown={keys} />
<div class="header-brand module-brand" bind:this={wrap} onfocusout={event => { if (event.relatedTarget && !wrap.contains(event.relatedTarget as Node)) dismiss(); }}>
  <button class="module-trigger" bind:this={trigger} disabled={!mounted} aria-label={`Choose module, current: ${current === 'converter' ? 'Converter' : 'Indices'}`} aria-haspopup="menu" aria-expanded={open} aria-controls="module-menu" onclick={toggle}></button>
  <span class="coin-seat">
    {#if compact}<button class="base-badge" inert aria-expanded="false" aria-controls="compact-base"><span class="badge-code"></span><span class="badge-number"></span></button>{/if}
  </span>
  <span class="brand-word" aria-hidden="true"><img class="wordmark" src={theme === 'signal' ? '/noat-logo-white.svg' : '/noat-logo.svg'} alt="" width="111" height="30" /></span>
  <span class="module-chevron" class:expanded={open} aria-hidden="true"><Icon name="down" /></span>
  {#if open}
    <div id="module-menu" class="module-menu" role="menu" aria-label="Noat modules">
      {#each [{ key: 'converter', label: 'Converter', description: 'Convert between currencies', href: '/?module=converter', icon: 'swap' }, { key: 'indices', label: 'Indices', description: 'Track currency strength', href: '/indices', icon: 'chart' }] as module}
        <a role="menuitem" href={module.href} aria-label={module.label} aria-describedby={`module-description-${module.key}`} data-sveltekit-preload-data="false" data-sveltekit-preload-code="false" aria-current={current === module.key ? 'page' : undefined} aria-disabled={module.key === 'indices' && !indicesAvailable || undefined} onclick={event => { if (module.key === 'indices' && !indicesAvailable) event.preventDefault(); else dismiss(); }}>
          <Icon name={module.icon as 'swap' | 'chart'} /><span>{module.label}<small id={`module-description-${module.key}`}>{module.description}{#if module.key === 'indices' && !indicesAvailable}<span class="offline-hint">Open online first</span>{/if}</small></span>{#if current === module.key}<Icon name="check" />{/if}
        </a>
      {/each}
    </div>
  {/if}
</div>
<style>
  .module-brand { flex: none; }
  .module-trigger { position: absolute; inset: 0 -4px 0 0; z-index: 1; border-radius: 8px; }
  .module-trigger:hover, .module-trigger[aria-expanded='true'] { background: var(--soft); }
  .coin-seat, .brand-word, .module-chevron { pointer-events: none; }
  .coin-seat { z-index: 2; }
  .base-badge:not([inert]) { pointer-events: auto; }
  .module-chevron { position: relative; top: 3px; z-index: 2; display: grid; place-items: center; width: 18px; margin-left: 5px; color: var(--ink); }
  .module-chevron :global(.icon) { width: 18px; height: 18px; stroke-width: 3.5; transition: transform .2s cubic-bezier(.16,1,.3,1); }
  .module-chevron.expanded :global(.icon) { transform: rotate(180deg); }
  @media (prefers-reduced-motion: reduce) { .module-chevron :global(.icon) { transition: none; } }
  .module-menu { position: absolute; top: calc(100% + 7px); left: 0; z-index: 6; padding: 5px; width: 272px; max-width: calc(100vw - 36px); border-radius: 12px; background: var(--surface); box-shadow: 0 6px 24px var(--card-shadow); }
  .module-menu a { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 9px 12px; color: var(--ink); text-decoration: none; font-size: 14px; border-radius: 8px; }
  .module-menu a span { flex: 1; }
  .module-menu a small { display: block; margin-top: 3px; color: var(--muted); font-size: 12px; font-weight: 400; line-height: 1.4; }
  .offline-hint { display: block; margin-top: 2px; }
  .module-menu a[aria-disabled='true'] { cursor: default; color: var(--muted); }
  .module-menu a:hover, .module-menu a:focus-visible { background: var(--soft); }
  .module-menu a[aria-current] { font-weight: 600; color: var(--accent); }
  .module-menu a:focus-visible { outline-offset: -2px; }
</style>
