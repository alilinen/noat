<script lang="ts">
  import { onMount, tick, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { dialogMorph } from '#lib/interactions/dialog-morph.ts';
  import { lockPageScroll } from '#lib/interactions/lock-page-scroll.ts';
  import { containPickerTouchScroll } from '#lib/interactions/picker-touch-scroll.ts';
  let { title, onclose, trigger, children, initialFocus, onback, backLabel = 'Back to preferences', morphFromTrigger = false, mobileTop = false, mobileDone = false }: {
    title: string; onclose: () => void; trigger: HTMLElement | null; children: Snippet<[() => void]>; initialFocus?: string; onback?: () => void; backLabel?: string; morphFromTrigger?: boolean; mobileTop?: boolean; mobileDone?: boolean
  } = $props();
  let dialog: HTMLDialogElement;
  let content = $state<HTMLDivElement>();
  let surface = $state<HTMLDivElement>();
  let morph: ReturnType<typeof dialogMorph> | undefined;
  let unlockScroll: (() => void) | undefined;
  let releaseTouchScroll: (() => void) | undefined;
  onMount(() => {
    if (mobileTop) { unlockScroll = lockPageScroll(); releaseTouchScroll = containPickerTouchScroll(dialog); }
    const viewport = window.visualViewport;
    const fit = () => {
      dialog.style.setProperty('--visible-height', `${viewport?.height ?? innerHeight}px`);
      dialog.style.setProperty('--visible-top', `${viewport?.offsetTop ?? 0}px`);
    };
    if (mobileTop) { fit(); viewport?.addEventListener('resize', fit); viewport?.addEventListener('scroll', fit); }
    dialog.showModal();
    if (initialFocus) dialog.querySelector<HTMLElement>(initialFocus)?.focus({ preventScroll: true });
    if (morphFromTrigger && trigger && content && surface) morph = dialogMorph(dialog, content, surface, trigger);
    return () => { morph?.destroy(); releaseTouchScroll?.(); unlockScroll?.(); viewport?.removeEventListener('resize', fit); viewport?.removeEventListener('scroll', fit); };
  });
  function close() { if (morph) morph.close(); else dialog.close(); }
  async function finished() {
    morph?.destroy();
    releaseTouchScroll?.();
    unlockScroll?.();
    const back = trigger;
    onclose(); await tick();
    const target = back?.isConnected && !back.closest('[inert], [hidden]') ? back : document.querySelector<HTMLElement>('.base-card');
    target?.focus({ preventScroll: true });
  }
</script>
{#snippet contents()}
  <div class="dialog-head" class:has-back={!!onback}>
    {#if onback}<button type="button" class="icon-button" aria-label={backLabel} onclick={onback}><Icon name="previous" /></button>{/if}
    <h2>{title}</h2>
    <button class="icon-button dialog-close" aria-label={`Close ${title}`} onclick={close}><Icon name="close" /></button>
    {#if mobileDone}<button type="button" class="main-button dialog-mobile-done" onclick={close}>Done</button>{/if}
  </div>
  {@render children(close)}
{/snippet}
<dialog bind:this={dialog} class:morph-dialog={morphFromTrigger} class:mobile-top={mobileTop} class:mobile-done={mobileDone} aria-label={title} onclose={finished} oncancel={event => {
  if (onback) { event.preventDefault(); onback(); }
  else if (morph && event.cancelable) { event.preventDefault(); close(); }
}}>
  {#if morphFromTrigger}<div bind:this={surface} class="dialog-morph-surface" aria-hidden="true"></div><div bind:this={content} class="dialog-morph-content">{@render contents()}</div>
  {:else}{@render contents()}{/if}
</dialog>
