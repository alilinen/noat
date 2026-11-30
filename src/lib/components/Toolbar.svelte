<script lang="ts">
  import RefreshCountdown from './RefreshCountdown.svelte';
  import type { Market } from '#lib/stores/market.svelte.ts';
  import { onMount, tick, type Snippet } from 'svelte';
  import type { Theme } from '#lib/domain/preferences.ts';
  import type { Device } from '#lib/stores/device.svelte.ts';
  import AssetMark from './AssetMark.svelte';
  import AmountField from './AmountField.svelte';
  import { bindScrollHeader } from '#lib/interactions/scroll-header.ts';
  import Icon from './Icon.svelte';
  import ModuleSwitcher from './ModuleSwitcher.svelte';
  import HeaderPreferences from './HeaderPreferences.svelte';
  let { market, device, value, invalid, theme, status, loading = false, warnings, hasWarnings = false, marketClosed = false, issue = null, onpreferences, oncalculator, onabout, extraMenu }: {
    market: Market; device: Device; value: string; invalid: boolean; theme: Theme; status: string; loading?: boolean; warnings?: Snippet; hasWarnings?: boolean; marketClosed?: boolean; issue?: string | null; onpreferences: (trigger: HTMLElement) => void;
    oncalculator?: (trigger: HTMLElement) => void; onabout?: (trigger: HTMLElement) => void; extraMenu?: Snippet<[HTMLElement, () => void]>;
  } = $props();
  let header: HTMLElement;
  let scrollHeader = $state<ReturnType<typeof bindScrollHeader> | null>(null);
  const asset = $derived(device.asset(device.home));
  onMount(() => {
    const slot = document.getElementById('base-slot')!;
    scrollHeader = bindScrollHeader(header, slot, step => device.selectBase(device.adjacent(step)));
    return () => scrollHeader?.destroy();
  });
  $effect(() => scrollHeader?.update(asset, value, invalid, device.bases.length));
  let open = $state(false);
  let menu = $state<HTMLButtonElement>(null!);
  let wrap: HTMLDivElement;
  async function toggle() { open = !open; if (open) { await tick(); wrap.querySelector<HTMLElement>('.main-menu button')?.focus(); } }
  function dismiss() { open = false; menu.focus(); }
  function choose(action: (trigger: HTMLElement) => void) { dismiss(); action(menu); }
</script>
<svelte:window onpointerdown={event => { if (open && !wrap.contains(event.target as Node)) open = false; }}
  onkeydown={event => { if (open && event.key === 'Escape') { event.preventDefault(); dismiss(); } }} />
<header class="app-header converter-header" bind:this={header}>
  <ModuleSwitcher current="converter" {theme} compact />
  <div class="header-end"><span class="sr-only" role="status">{status}</span>
    <RefreshCountdown style={device.countdownStyle} snapshot={market.snapshot} connection={market.stream} {hasWarnings} {marketClosed} {warnings} />
    <div class="header-tools">
      <HeaderPreferences {device} current="converter" />
      {#if oncalculator}<button class="icon-button toolbar-button" aria-label="Base calculator" onclick={event => oncalculator?.(event.currentTarget)}><Icon name="calculator" /></button>{/if}
      <div class="menu-wrap" bind:this={wrap} onfocusout={event => { if (event.relatedTarget && !wrap.contains(event.relatedTarget as Node)) open = false; }}>
        <button class="icon-button toolbar-button" bind:this={menu} aria-label="Menu" aria-expanded={open} aria-controls="main-menu" onclick={toggle}><Icon name="menu" /></button>
        {#if open}<div id="main-menu" class="main-menu">
          <button onclick={() => choose(onpreferences)}><Icon name="sliders" />Preferences</button>
          {@render extraMenu?.(menu, dismiss)}
          {#if onabout}<button onclick={() => choose(onabout!)}><Icon name="info" />About</button>{/if}
        </div>{/if}
      </div>
    </div>
  </div>
  <div class="compact-base" id="compact-base" inert>
    <span class="compact-currency"><AssetMark {asset} /><strong>{asset.code}</strong></span>
    <div class="compact-value"><AmountField {asset} {value} {invalid} {issue} label={`Compact base amount in ${asset.name}`} edit={(code, raw) => device.edit(code, raw)} /></div>
    <div class="base-arrows" role="group" aria-label="Change compact base currency">
      {#each [-1, 1] as step}<button data-step={step} aria-label={step < 0 ? 'Previous compact base' : 'Next compact base'}><Icon name={step < 0 ? 'previous' : 'next'} /></button>{/each}
    </div>
    <button class="compact-close" aria-label="Close compact editor"><Icon name="close" /></button>
  </div>
</header>
