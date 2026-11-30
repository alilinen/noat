import type { Snippet } from 'svelte';
import type { Device } from '#lib/stores/device.svelte.ts';
import type { Market } from '#lib/stores/market.svelte.ts';

export interface SetupExtensionProps {
  device: Device;
  market?: Market;
  ready: boolean;
  canOpen: boolean;
  amount: number | null;
  onbeforeopen: () => void;
  children: Snippet<[Snippet<[HTMLElement, () => void]> | undefined]>;
}
