<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Asset } from '#lib/domain/catalog.ts';
  import { calculateExpression } from '#lib/domain/calculator.ts';
  import AssetMark from './AssetMark.svelte';
  import Icon from './Icon.svelte';

  let { asset, trigger, onapply, onclose }: {
    asset: Asset; trigger: HTMLElement | null; onapply: (total: string) => void; onclose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let input: HTMLInputElement;
  let expression = $state('');
  const result = $derived(calculateExpression(expression));
  const keys = $derived([
    ['7'], ['8'], ['9'], ['÷', 'Divide'], ['4'], ['5'], ['6'], ['×', 'Multiply'],
    ['1'], ['2'], ['3'], ['−', 'Subtract'], ['sign', 'Change sign', '±'], ['0'], ['.', 'Decimal point'], ['+', 'Add'],
    ['back', 'Backspace'], ['apply', `Use total in ${asset.code}`]
  ]);
  onMount(() => { dialog.showModal(); input.focus(); });
  async function finished() {
    const back = trigger;
    onclose(); await tick();
    const target = back?.isConnected && !back.closest('[inert], [hidden]') ? back : document.querySelector<HTMLElement>('.base-card');
    target?.focus({ preventScroll: true });
  }
  function apply() {
    if (result.complete && result.total !== null) { onapply(result.total); dialog.close(); }
  }
  function keepFocus(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    if (document.activeElement !== input) input.focus({ preventScroll: true });
  }
  function press(key: string) {
    if (key === 'apply') return apply();
    let start = input.selectionStart ?? 0, end = input.selectionEnd ?? start, insert = key, caret: number | undefined;
    if (key === 'back') {
      if (start === end) start = Math.max(0, start - 1);
      insert = '';
    } else if (key === 'sign') {
      const before = input.value.slice(0, start);
      const operand = before.match(/(?:^|[+*/×÷−-])\s*([−-]?\s*[\d.]*)$/);
      if (!operand) return;
      start = before.length - operand[1].length;
      const negative = input.value[start] === '-' || input.value[start] === '−';
      end = start + (negative ? 1 : 0);
      insert = negative ? '' : '−';
      caret = Math.max(start + insert.length, (input.selectionEnd ?? 0) + (negative ? -1 : 1));
    } else if (['+', '×', '÷'].includes(key) && start === end) {
      const pending = input.value.slice(0, start).match(/([\d.]\s*)[+*/×÷−-]\s*$/);
      if (pending) start = pending.index! + pending[1].length;
    }
    if (input.value.length - (end - start) + insert.length <= input.maxLength) {
      input.setRangeText(insert, start, end, 'end');
      if (caret !== undefined) input.setSelectionRange(caret, caret);
    }
    expression = input.value;
  }
</script>
<dialog bind:this={dialog} aria-label="Calculator" onclose={finished}>
  <div class="calc-display">
    <div class="calc-summary"><label for="calc-total">Total in <strong><AssetMark {asset} />{asset.code}</strong></label>
      <button class="icon-button" aria-label="Close calculator" onclick={() => dialog.close()}><Icon name="close" /></button></div>
    <output id="calc-total" for="calc-input">{result.total ?? (result.error ? '—' : '0')}</output>
  </div>
  <div class="calc-label"><label for="calc-input">Calculation</label><button id="calc-clear" onpointerdown={keepFocus} onclick={() => expression = ''}>Clear</button></div>
  <input bind:this={input} bind:value={expression} id="calc-input" type="text" inputmode="none" maxlength="512" placeholder="12.50 + 3 × 2" autocomplete="off" spellcheck="false"
    aria-describedby="calc-error" aria-invalid={!!result.error} onkeydown={event => { if (event.key === 'Enter' || event.key === '=') { event.preventDefault(); apply(); } }} />
  <p id="calc-error" class="field-error" role="status" hidden={!result.error}>{result.error ?? ''}</p>
  <div class="calc-keys">{#each keys as [key, label, mark]}
    <button data-key={key} aria-label={label ?? key} disabled={key === 'apply' && !result.complete} onpointerdown={keepFocus} onclick={() => press(key)}>
      {#if key === 'apply'}<Icon name="check" />{:else if key === 'back'}<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h12v14H9l-7-7 7-7Zm4 4 5 6m0-6-5 6" /></svg>{:else}{mark ?? key}{/if}
    </button>
  {/each}</div>
</dialog>
<style>
  dialog { width: 400px; max-width: calc(100% - 24px); max-height: calc(100dvh - 24px); padding: clamp(16px, 3vw, 24px); }
  .calc-display { padding: 8px 15px 12px; border-radius: 9px; background: var(--bg); text-align: right; }
  .calc-summary { display: flex; align-items: center; justify-content: space-between; }
  .calc-summary .icon-button { width: 44px; height: 44px; margin: -4px -8px -4px 0; }
  .calc-display label { display: flex; align-items: center; gap: 7px; color: var(--muted); font-size: 14px; }
  .calc-display strong { display: inline-flex; align-items: center; gap: 5px; color: var(--ink); }
  .calc-display :global(.flag) { width: 17px; height: 17px; }
  #calc-total { display: block; margin-top: 2px; font: 500 38px/1.2 var(--numbers); overflow-x: auto; font-variant-numeric: tabular-nums; }
  .calc-label { display: flex; justify-content: space-between; align-items: center; margin-top: 9px; font-size: 13px; }
  #calc-clear { min-height: 32px; color: var(--accent); }
  #calc-input { width: 100%; min-height: 48px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 7px; color: var(--ink); background: var(--surface); font: 400 18px/1.3 var(--numbers); }
  #calc-input:focus-visible { outline-width: 2px; outline-offset: -2px; }
  .calc-keys { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 8px; margin-top: 12px; }
  .calc-keys button { display: grid; place-items: center; min-height: 52px; border-radius: 8px; background: var(--bg); font: 500 22px/1 var(--numbers); }
  .calc-keys button:is([data-key='+'],[data-key='−'],[data-key='×'],[data-key='÷']) { background: var(--soft); color: var(--accent); }
  .calc-keys [data-key='apply'] { grid-column: span 3; background: var(--accent); color: var(--on-accent); }
  .calc-keys button:disabled { opacity: .45; }
  .calc-keys button:hover:enabled { box-shadow: inset 0 0 0 1px var(--accent); }
  @media (max-height: 650px) { .calc-keys { gap: 6px; } .calc-keys button { min-height: 48px; } }
</style>
