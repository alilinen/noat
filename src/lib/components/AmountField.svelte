<script lang="ts">
  import type { Asset } from '#lib/domain/catalog.ts';
  import Icon from './Icon.svelte';
  let { asset, value, edit, invalid = false, unit = true, label, issue = null, issueStyle = 'dot' }: {
    asset: Asset; value: string; edit: (code: string, raw: string) => void; invalid?: boolean; unit?: boolean; label?: string; issue?: string | null; issueStyle?: 'dot' | 'label'
  } = $props();
</script>
<div class="amount-field" style:--fit-units={Math.max(1, value.length * .61 + asset.symbol.length * .37)}>
  {#if unit}<span class="unit" aria-hidden="true">{asset.symbol}</span>{/if}
  {#if issue && issueStyle === 'dot'}<span class="rate-dot" role="img" aria-label={issue} title={issue}></span>{/if}
  <input class="amount" data-amount={asset.code} aria-label={label ?? `${asset.code} amount`} type="text" inputmode="decimal" autocomplete="off"
    spellcheck="false" maxlength="1024" value={value} placeholder="—" aria-invalid={invalid} aria-describedby={invalid ? 'amount-error' : undefined}
    oninput={event => edit(asset.code, event.currentTarget.value)} />
</div>
{#if issue && issueStyle === 'label'}
  <span class="rate-label" role="img" aria-label={issue} title={issue}><Icon name="info" /></span>
{/if}
