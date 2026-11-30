<script lang="ts">
  import type { SetupExtensionProps } from './setup-extension';
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  // Keep device reset available without an account or transfer service.
  let { device, children, onbeforeopen }: SetupExtensionProps = $props();
  let confirming = $state(false);
  let trigger = $state<HTMLElement | null>(null);
</script>

{#snippet menuItems(menu: HTMLElement, dismiss: () => void)}
  <button onclick={() => { dismiss(); onbeforeopen(); trigger = menu; confirming = true; }}><Icon name="reset" />Reset this device…</button>
{/snippet}
{@render children(menuItems)}
{#if confirming}
  <Dialog title="Reset this device?" {trigger} onclose={() => confirming = false}>
    {#snippet children(close)}
      <p>This restores this device’s starting setup, appearance and amounts. Saved rates and history are kept.</p>
      <div class="dialog-bottom">
        <button class="quiet-button" onclick={close}>Cancel</button>
        <button class="main-button" onclick={() => { device.resetDevice(); close(); }}>Reset this device</button>
      </div>
    {/snippet}
  </Dialog>
{/if}
