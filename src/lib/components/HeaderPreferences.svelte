<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { AppModule } from '#lib/domain/preferences.ts';
  import type { Device } from '#lib/stores/device.svelte.ts';
  import Icon from './Icon.svelte';

  let { device, current }: { device: Device; current: AppModule } = $props();
  let appearanceButton: HTMLButtonElement;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let mounted = $state(false);
  onMount(() => { mounted = true; return () => clearTimeout(noticeTimer); });
  const label = $derived(current === 'converter' ? 'Converter' : 'Indices');
  const appearanceLabel = $derived(`Switch to ${device.theme === 'pocket' ? 'Signal' : 'Pocket'} appearance`);
  function appearance() { device.theme = device.theme === 'pocket' ? 'signal' : 'pocket'; device.save(); }
  async function makeDefault() {
    device.defaultModule = current;
    device.save();
    clearTimeout(noticeTimer);
    device.homeNotice = device.storageIssue || `Home screen set to ${label}`;
    noticeTimer = setTimeout(() => device.homeNotice = '', 3500);
    await tick();
    appearanceButton.focus({ preventScroll: true });
  }
</script>

{#if device.defaultModule !== current}
  <button class="icon-button toolbar-button make-default" disabled={!mounted} aria-label={`Make ${label} default`} title={`Make ${label} default`} onclick={makeDefault}><Icon name="home" /></button>
{/if}
<button class="icon-button toolbar-button" bind:this={appearanceButton} disabled={!mounted} aria-label={appearanceLabel} title={appearanceLabel} onclick={appearance}><Icon name={device.theme === 'pocket' ? 'moon' : 'sun'} /></button>
