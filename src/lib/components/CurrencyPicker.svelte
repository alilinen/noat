<script lang="ts">
  import { untrack } from 'svelte';
  import type { Asset } from '#lib/domain/catalog.ts';
  import type { Device } from '#lib/stores/device.svelte.ts';
  import AssetIdentity from './AssetIdentity.svelte';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  let { device, catalog, onremove, trigger, onclose }: {
    device: Device; catalog: Asset[]; onremove: (code: string) => void; trigger: HTMLElement | null; onclose: () => void
  } = $props();
  let group = $state<Asset['type']>('fiat');
  const groups = ['fiat', 'crypto'] as const;
  let query = $state('');
  const previous = untrack(() => device.codes.map(code => device.asset(code)));
  const choices = $derived([...catalog, ...previous.filter(saved => !catalog.some(asset => asset.code === saved.code))]
    .filter(asset => asset.type === group && `${asset.code} ${asset.name}`.toLowerCase().includes(query.trim().toLowerCase())));
</script>
<Dialog title="Your currencies" {trigger} {onclose} initialFocus="input[type=search]" morphFromTrigger mobileTop mobileDone>
  {#snippet children(close)}
    <div class="picker-search">
      <input class="search-field" type="search" aria-label="Search currencies" placeholder="Search" bind:value={query} />
      <div class="picker-types" role="group" aria-label="Asset type">
        {#each groups as kind}
          <button type="button" aria-label={kind === 'fiat' ? 'Fiat' : 'Crypto'} title={kind === 'fiat' ? 'Fiat currencies' : 'Cryptocurrencies'}
            aria-pressed={group === kind} onpointerdown={event => event.preventDefault()} onclick={() => group = kind}>
            <Icon name={kind} />
          </button>
        {/each}
      </div>
    </div>
    <div class="picker-results">{#each choices as asset (asset.code)}
      <button class="picker-item" aria-label={`${asset.code} ${asset.name}`} aria-pressed={device.codes.includes(asset.code)}
        onclick={() => device.codes.includes(asset.code) ? onremove(asset.code) : device.addComparison(asset.code)}>
        <AssetIdentity {asset} /><Icon name={device.codes.includes(asset.code) ? 'check' : 'plus'} />
      </button>{:else}<p class="empty-list">No matches in this group.</p>{/each}
    </div>
    <div class="dialog-bottom"><button class="main-button" onclick={close}>Done</button></div>
  {/snippet}
</Dialog>
