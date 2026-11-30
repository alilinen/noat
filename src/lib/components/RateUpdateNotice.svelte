<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { RateRecovery } from '#lib/domain/rate-recovery.ts';
  import type { Market } from '#lib/stores/market.svelte.ts';
  import StatusToast from './StatusToast.svelte';

  let { market, warnings, raised = false, notice = '' }: { market: Market; warnings: boolean; raised?: boolean; notice?: string } = $props();
  const recovery = new RateRecovery();
  let message = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const updating = $derived(!market.confirmed && market.checking && market.stream !== 'offline');
  $effect(() => {
    const state = { confirmed: market.confirmed, connected: market.stream === 'connected', warnings,
      receipt: market.receipt, real: market.snapshot?.dataKind === 'market' };
    untrack(() => {
      const next = recovery.read(state, !document.hidden);
      if (!state.connected || !state.confirmed) { clearTimeout(timer); message = null; }
      if (next) { clearTimeout(timer); message = next; timer = setTimeout(() => message = null, 3500); }
    });
  });
  onMount(() => () => clearTimeout(timer));
</script>

<StatusToast class="rate-update-notice" {raised}
  message={notice || (updating ? market.snapshot ? 'Saved rates · updating' : 'Getting rates' : message)}
  loading={!notice && updating} rateNotification={!notice && !updating && !!message} />
