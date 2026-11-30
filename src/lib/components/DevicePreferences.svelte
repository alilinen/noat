<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Asset } from '#lib/domain/catalog.ts';
  import { parseAmount } from '#lib/domain/conversion.ts';
  import { defaultAmount, maxBases, type PreviewRange } from '#lib/domain/preferences.ts';
  import type { Device } from '#lib/stores/device.svelte.ts';
  import { reorderCards } from '#lib/interactions/reorder.ts';
  import Dialog from './Dialog.svelte';
  import AssetMark from './AssetMark.svelte';
  import Icon from './Icon.svelte';

  let { device, catalog, trigger, onclose }: {
    device: Device; catalog: Asset[]; trigger: HTMLElement | null; onclose: () => void
  } = $props();
  let decimals = $state(untrack(() => device.decimals));
  let previewRange = $state(untrack(() => device.previewRange));
  let countdownStyle = $state(untrack(() => device.countdownStyle));
  let bases = $state(untrack(() => [...device.bases]));
  let amounts = $state(untrack(() => ({ ...device.amounts })));
  let order = $state(untrack(() => [...device.codes]));
  let query = $state('');
  let allQuery = $state('');
  let showAll = $state(false);
  const previous = untrack(() => [...device.bases]);
  let savedScroll = 0;
  let orderOpen = $state(false);
  const allAssets = $derived([...new Set([...bases, ...previous, ...catalog.map(asset => asset.code)])].map(code => device.asset(code)));
  const allChoices = $derived(allAssets.filter(asset => `${asset.code} ${asset.name}`.toLowerCase().includes(allQuery.trim().toLowerCase())));
  let error = $state('');
  let invalidCode = $state('');
  let form = $state<HTMLFormElement>(null!);
  const matches = $derived(query.trim()
    ? [...new Set([...previous, ...catalog.map(asset => asset.code)])].map(code => device.asset(code))
      .filter(asset => `${asset.code} ${asset.name}`.toLowerCase().includes(query.trim().toLowerCase()))
    : [...new Set([...bases, ...previous])].map(code => device.asset(code)));
  const choices = $derived(matches.slice(0, 12));
  function toggle(code: string) {
    bases = bases.includes(code) ? bases.filter(item => item !== code) : [...bases, code];
    error = '';
  }
  async function openAll() {
    savedScroll = form.closest('dialog')?.scrollTop ?? 0;
    allQuery = ''; showAll = true; await tick();
    const dialog = document.querySelector<HTMLDialogElement>('dialog[aria-label="All currencies"]');
    if (dialog) { dialog.scrollTop = 0; dialog.querySelector<HTMLButtonElement>('[aria-label="Back to preferences"]')?.focus(); }
  }
  async function back() {
    showAll = false; await tick();
    const dialog = form.closest('dialog');
    if (dialog) dialog.scrollTop = savedScroll;
    form.querySelector<HTMLButtonElement>('.show-all-currencies')?.focus({ preventScroll: true });
  }
  function placeBase(code: string, before: string | null) {
    const next = bases.filter(item => item !== code), index = before ? next.indexOf(before) : next.length;
    next.splice(index < 0 ? next.length : index, 0, code); bases = next;
  }
  async function moveBase(code: string, step: number) {
    const from = bases.indexOf(code), to = from + step;
    if (from < 0 || to < 0 || to >= bases.length) return;
    [bases[from], bases[to]] = [bases[to], bases[from]];
    await tick(); form.querySelector<HTMLButtonElement>(`[data-base-handle="${code}"]`)?.focus({ preventScroll: true });
  }
  async function move(code: string, step: number) {
    const from = order.indexOf(code);
    const to = from + step;
    if (to < 0 || to >= order.length) return;
    [order[to], order[from]] = [order[from], order[to]];
    await tick();
    const row = form.querySelector(`[data-order="${code}"]`);
    row?.querySelector<HTMLButtonElement>('.order-handle')?.focus({ preventScroll: true });
  }
  async function save(event: SubmitEvent, close: () => void) {
    event.preventDefault();
    if (!bases.length) { error = 'Choose at least one base currency.'; form.querySelector<HTMLElement>('.search-field, [name="base"]')?.focus(); return; }
    invalidCode = bases.find(code => parseAmount(amounts[code] ?? defaultAmount) === null) ?? '';
    if (invalidCode) {
      error = `Enter a decimal starting amount for ${invalidCode}.`; query = ''; await tick();
      form.querySelector<HTMLElement>(`[data-default="${invalidCode}"]`)?.focus(); return;
    }
    const validAmounts = Object.fromEntries(Object.entries(amounts).filter(([, raw]) => parseAmount(raw) !== null));
    if (device.configure({ countdownStyle, decimals, previewRange, theme: device.theme, bases, amounts: validAmounts, codes: order })) close();
  }
</script>

{#snippet baseChoice(asset: Asset, sortable = false)}
          <div class="base-setting" class:base-order-row={sortable} class:base-sortable={sortable && bases.includes(asset.code)} data-code={asset.code}><span class="base-choice-identity" title={asset.name}>
            <AssetMark {asset} /><strong>{asset.code}</strong></span>
            <input class="default-input" inputmode="decimal" maxlength="32" data-default={asset.code} aria-label={`Starting amount for ${asset.code}`}
              disabled={!bases.includes(asset.code)} aria-invalid={invalidCode === asset.code} value={amounts[asset.code] ?? defaultAmount}
              oninput={event => { amounts[asset.code] = event.currentTarget.value; invalidCode = ''; error = ''; }} />
            <button type="button" class="icon-button base-choice-action" aria-label={`${bases.includes(asset.code) ? 'Remove' : 'Add'} ${asset.code} ${bases.includes(asset.code) ? 'from' : 'to'} base currencies`}
              title={bases.includes(asset.code) ? 'Remove base currency' : 'Add base currency'} disabled={!bases.includes(asset.code) && bases.length === maxBases} onclick={() => toggle(asset.code)}>
              <Icon name={bases.includes(asset.code) ? 'close' : 'plus'} />
            </button>
            {#if sortable && bases.includes(asset.code)}<button type="button" class="icon-button order-handle base-order-handle" data-base-handle={asset.code}
              aria-label={`Reorder base ${asset.code}`} aria-describedby="base-order-help"
              onkeydown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); void moveBase(asset.code, event.key === 'ArrowUp' ? -1 : 1); } }}><Icon name="grip" /></button>{:else if sortable}<span class="base-handle-space" aria-hidden="true"></span>{/if}
          </div>
{/snippet}
<Dialog title={showAll ? "All currencies" : "Preferences"} onback={showAll ? () => { void back(); } : undefined} {trigger} {onclose}>
  {#snippet children(close)}
    {#if !showAll}<form bind:this={form} onsubmit={event => save(event, close)}>
      <fieldset class="display-settings"><legend>Countdown animation</legend>
        <div class="display-setting"><label for="countdown-style">Style</label><select id="countdown-style" aria-label="Countdown animation" bind:value={countdownStyle}><option value="rail">Top rail</option><option value="dots">Dots & tick</option></select></div>
      </fieldset>
      <fieldset class="display-settings"><legend>Currency display</legend>
        <div class="display-setting"><label for="decimal-places">Decimal places</label><select id="decimal-places" aria-label="Decimal places" bind:value={decimals}>{#each [2, 3, 4] as places}<option value={places}>{places}</option>{/each}</select></div>
        <div class="display-setting"><label for="preview-chart">Preview chart</label><select id="preview-chart" aria-label="Preview chart" bind:value={previewRange}>{#each ['24H', '7D', '1M', '5Y'] as period}<option value={period}>{period}</option>{/each}</select></div>
        <p class="helper">24H shows the latest rate when intraday data is unavailable.</p>
      </fieldset>
      <fieldset><legend>Base currencies</legend>
        <p class="helper" role="status">{bases.length} of {maxBases} selected. {bases.length === maxBases ? 'Remove one to choose another.' : 'Each opens at its starting amount.'}</p>
        <input class="search-field" type="search" aria-label="Search base currencies" placeholder="Find a base currency" bind:value={query} />
        <p class="sr-only" id="base-order-help">Drag to change the stack order, or focus a handle and use the up and down arrow keys.</p>
        <div class="default-head" class:base-list-head={!query.trim()}><span>Currency</span><span>Starting amount</span></div>
        <div class="base-choices base-order-list" use:reorderCards={{ itemSelector: '.base-sortable', handle: '.base-order-handle', move: placeBase, save: () => {} }}>{#each choices as asset (asset.code)}
          {@render baseChoice(asset, !query.trim())}
        {/each}{#if !choices.length}<p class="empty-list">{query.trim() ? 'No matching currencies.' : 'Find a currency above to add a base.'}</p>{/if}</div>
        {#if matches.length > choices.length}<p class="helper">Showing {choices.length} of {matches.length}. Refine your search.</p>{/if}
        <button type="button" class="quiet-button show-all-currencies" onclick={() => { void openAll(); }}>Show all currencies</button>
      </fieldset>
      {#if error}<p class="field-error" role="alert">{error}</p>{/if}
      <details class="order-settings" bind:open={orderOpen}><summary>Currency order</summary>
        <p class="sr-only" id="order-help">Drag to reorder, or focus a handle and use the up and down arrow keys.</p>
        <div class="order-list" use:reorderCards={{ itemSelector: '.order-row', handle: '.order-handle', move: (code, before) => {
          const next = order.filter(item => item !== code); const index = before ? next.indexOf(before) : next.length;
          next.splice(index < 0 ? next.length : index, 0, code); order = next;
        }, save: () => {} }}>
        {#each order as code (code)}<div class="order-row" data-order={code} data-code={code}>
          <span><AssetMark asset={device.asset(code)} />{code}</span>
          <button type="button" class="icon-button order-handle" aria-label={`Reorder ${code}`} aria-describedby="order-help"
            onkeydown={event => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); void move(code, event.key === 'ArrowUp' ? -1 : 1); } }}><Icon name="grip" /></button>
        </div>{:else}<p class="empty-list">Your comparison list is empty.</p>{/each}
        </div>
      </details>
      <div class="dialog-bottom sticky"><button type="button" class="quiet-button" onclick={close}>Cancel</button><button class="main-button" type="submit">Save preferences</button></div>
    </form>
    {:else}
        <p class="helper" role="status">{bases.length} of {maxBases} selected. {bases.length === maxBases ? 'Remove one to choose another.' : 'Choose your base currencies.'}</p>
        <input class="search-field" type="search" aria-label="Search all base currencies" placeholder="Find a base currency" bind:value={allQuery} />
        <div class="default-head"><span>Currency</span><span>Starting amount</span></div>
        <div class="all-base-choices">{#each allChoices as asset (asset.code)}{@render baseChoice(asset)}{:else}<p class="empty-list">No matching currencies.</p>{/each}</div>
        <div class="dialog-bottom sticky"><button type="button" class="main-button" onclick={() => { void back(); }}>Back to preferences</button></div>
    {/if}
  {/snippet}
</Dialog>
