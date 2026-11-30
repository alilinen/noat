<script lang="ts">
  import LoadingIndicator from './LoadingIndicator.svelte';
  import Icon from './Icon.svelte';

  let { message, loading = false, raised = false, rateNotification = false, class: className = '' }: {
    message: string | null; loading?: boolean; raised?: boolean; rateNotification?: boolean; class?: string;
  } = $props();
</script>

<div class="status-toast {className}" class:raised role="status" aria-live="polite" aria-atomic="true">
  {#key message}
  {#if message}
    <div class="toast-content" class:rate-update-content={className === 'rate-update-notice'} data-rate-notification={rateNotification || undefined}>
      {#if loading}<LoadingIndicator size={20} decorative />{:else}<Icon name="check" />{/if}
      <span>{message}</span>
    </div>
  {/if}
  {/key}
</div>

<style>
  .status-toast { position: fixed; z-index: 9; bottom: max(20px, env(safe-area-inset-bottom)); left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100% - 28px); pointer-events: none; }
  .status-toast.raised { bottom: calc(max(20px, env(safe-area-inset-bottom)) + 80px); }
  .toast-content { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 12px; color: var(--toast-ink); background: var(--toast-bg); box-shadow: 0 3px 20px var(--card-shadow); font-size: 13px; animation: toast-in .2s ease-out; }
  .toast-content :global(.icon) { width: 18px; height: 18px; flex: none; color: inherit; }
  @keyframes toast-in { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
  @media (prefers-reduced-motion: reduce) { .toast-content { animation: none; } }
</style>
