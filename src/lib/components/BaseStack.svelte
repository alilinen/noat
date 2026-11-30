<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Device } from '#lib/stores/device.svelte.ts';
  import AssetMark from './AssetMark.svelte';
  import AssetIdentity from './AssetIdentity.svelte';
  import AmountField from './AmountField.svelte';
  import { bindSwipes } from '#lib/interactions/swipe.ts';
  import Icon from './Icon.svelte';

  let { device, value, invalid, issue = null, previewIssue = () => null, onreset }: { device: Device; value: string; invalid: boolean; issue?: string | null; previewIssue?: (code: string) => string | null; onreset?: () => void } = $props();
  const asset = $derived(device.asset(device.home));
  const signal = $derived(device.theme === 'signal');
  const depth = $derived(Math.min(2, device.bases.length - 1));
  let layout: HTMLDivElement;
  let turn: (step: number, focus?: boolean) => void = () => {};
  onMount(() => {
    const gestures = bindSwipes(layout, {
      commit: (_surface, direction, focus) => {
        const restore = layout.contains(document.activeElement);
        const fromList = document.activeElement instanceof Element && !!document.activeElement.closest('.base-list');
        device.selectBase(device.adjacent(direction === 'left' ? 1 : -1));
        if (restore || focus) void tick().then(() => layout.querySelector<HTMLElement>(fromList ? '[aria-current="true"]' : '.base-card')?.focus({ preventScroll: true }));
      }, closeOptions: () => {}
    });
    turn = gestures.turnBase;
    return gestures.destroy;
  });
  function stepKey(event: KeyboardEvent) {
    if (event.target instanceof HTMLInputElement || !['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    turn(event.key === 'ArrowRight' ? 1 : -1, true);
  }
</script>
{#snippet selection()}
  <ul class="base-list" aria-label="Selected base currencies">
    {#each device.bases as code (code)}
      <li><button type="button" data-make-base={code} aria-label={`Use ${device.asset(code).name} as base`}
        aria-current={device.home === code ? 'true' : undefined} onclick={() => device.selectBase(code)} onkeydown={stepKey}>
        <AssetMark asset={device.asset(code)} />{code}
      </button></li>
    {/each}
  </ul>
{/snippet}
{#snippet input()}
  <AmountField {asset} {value} {invalid} {issue} issueStyle="label" edit={(code, raw) => device.edit(code, raw)} />
{/snippet}
{#snippet reset()}
  {#if onreset}<button class:reset-icon={signal} class:base-reset={!signal} aria-label="Reset all base amounts" onclick={onreset}>
    {#if signal}<Icon name="reset" />{:else}Reset{/if}
  </button>{/if}
{/snippet}
{#snippet preview(step: number)}
  {@const code = device.adjacent(step)}
  {@const next = device.asset(code)}
  {#if signal}
    <div class="figure"><AmountField asset={next} value={device.baseAmount(code)} issue={previewIssue(code)} issueStyle="label" edit={() => {}} /></div><span class="face-name">{next.name}</span>{@render reset()}
  {:else}
    <div class="base-top"><AssetIdentity asset={next} /><div class="base-arrows">
      {#each [-1, 1] as step}<button tabindex="-1"><Icon name={step < 0 ? 'previous' : 'next'} /></button>{/each}
    </div></div>
    <div class="base-amount"><AmountField asset={next} value={device.baseAmount(code)} issue={previewIssue(code)} issueStyle="label" edit={() => {}} />{@render reset()}</div>
  {/if}
{/snippet}
<div id="base-slot" class="base-layout" class:index-tabs={signal} style:--depth={depth} bind:this={layout}>
  {#if signal}{@render selection()}{/if}
  <div class="base-stage">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (the card is keyboard navigable in addition to the labelled buttons) -->
    <article class="base-card" aria-label={`Base currency ${device.home}`} data-code={device.home} data-swipe="base" data-depth={depth}
      tabindex={depth ? 0 : -1} onkeydown={stepKey}>
      <div class="base-pile">
        {#if depth}<div class="stack-refill" aria-hidden="true"></div>{/if}
        {#if depth === 2}<div class="stack-far" aria-hidden="true"></div>{/if}
        {#if depth}<div class="stack-near" aria-hidden="true" inert>{@render preview(1)}</div>{/if}
        <div class="base-paper">
          {#if signal}
            <div class="figure">{@render input()}</div><span class="face-name">{asset.name}</span>{@render reset()}
          {:else}
            <div class="base-top"><AssetIdentity {asset} />
              {#if depth}<div class="base-arrows" role="group" aria-label="Change base currency">
                {#each [-1, 1] as step}<button aria-label={step < 0 ? 'Previous base currency' : 'Next base currency'} data-step={step}
                  onclick={() => turn(step)}><Icon name={step < 0 ? 'previous' : 'next'} /></button>{/each}
              </div>{/if}
            </div>
            <div class="base-amount">{@render input()}{@render reset()}</div>
          {/if}
        </div>
        {#if depth}<div class="return-paper" aria-hidden="true" inert>{@render preview(-1)}</div>{/if}
      </div>
    </article>
  </div>
  {#if !signal && depth}{@render selection()}{/if}
</div>
