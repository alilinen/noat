<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import type { Asset } from '#lib/domain/catalog.ts';
  import AssetIdentity from './AssetIdentity.svelte';
  import AmountField from './AmountField.svelte';
  import { bindSwipes } from '#lib/interactions/swipe.ts';
  import Icon from './Icon.svelte';

  let { asset, value, issue, same, invalid, edit, onmakebase, onchart, oncalculator, onremove, history }: {
    asset: Asset; value: string; issue: string | null; same: boolean; invalid: boolean;
    edit: (code: string, raw: string) => void; onmakebase: (code: string, trigger: HTMLElement) => void;
    onremove?: (code: string) => void;
    onchart?: (code: string, trigger: HTMLElement) => void; oncalculator?: (code: string, trigger: HTMLElement) => void; history?: Snippet<[Asset]>;
  } = $props();
  let open = $state(false);
  let trigger = $state<HTMLButtonElement>(null!);
  let item: HTMLElement;
  async function options() { open = true; await tick(); item.querySelector<HTMLElement>('.options-tray button')?.focus({ preventScroll: true }); }
  async function dismiss() { open = false; await tick(); trigger?.focus({ preventScroll: true }); }
  function act(action: (code: string, trigger: HTMLElement) => void, control: HTMLElement = trigger) { open = false; action(asset.code, control); }
  onMount(() => {
    const swipes = bindSwipes(item, {
      commit: (_surface, direction) => { if (direction === 'left') onremove?.(asset.code); else void options(); },
      closeOptions: () => { open = false; }
    });
    return swipes.destroy;
  });
  $effect(() => {
    if (!open) return;
    if (same) { open = false; return; }
    function outside(event: PointerEvent) { if (!item.contains(event.target as Node)) open = false; }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') { event.preventDefault(); void dismiss(); } }
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape); };
  });
</script>
<article class="currency-item" class:options-open={open && !same} bind:this={item} aria-label={asset.name} data-code={asset.code} data-swipe={same ? 'remove-only' : 'row'}>
  {#if !same}<div class="options-tray" id={`options-${asset.code}`} role="group" aria-label={`Actions for ${asset.code}`} inert={!open}>
    <button aria-label={`Make ${asset.code} the base`} onclick={() => act(onmakebase)}><Icon name="base" />Make base</button>
    {#if onchart}<button aria-label={`Show chart for ${asset.code}`} onclick={() => act(onchart!, item.querySelector<HTMLElement>('.sparkline') ?? trigger)}><Icon name="chart" />Chart</button>{/if}
    {#if oncalculator}<button aria-label={`Calculator for ${asset.code}`} onclick={() => act(oncalculator!)}><Icon name="calculator" />Calculator</button>{/if}
    <button aria-label={`Close options for ${asset.code}`} onclick={dismiss}><Icon name="close" /></button>
  </div>{/if}
  <div class="remove-tray" aria-hidden="true"><Icon name="close" />Remove {asset.code}</div>
  <div class="currency-face" inert={open && !same}>
    <AssetIdentity {asset} />
    {#if same}<span class="row-amount" aria-hidden="true">-</span><span class="row-detail">Same as base</span>
    {:else}
      <button class="more" bind:this={trigger} aria-label={`Options for ${asset.code}`} aria-expanded={open} aria-controls={open ? `options-${asset.code}` : undefined} onclick={options}><Icon name="more" /></button>
      <div class="row-amount"><AmountField {asset} {value} {edit} {invalid} {issue} unit={false} /></div>
      {@render history?.(asset)}
    {/if}
  </div>
</article>
