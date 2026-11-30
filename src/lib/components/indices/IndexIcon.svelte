<script lang="ts">
  const paths = {
    rise: 'M5 16 17 4m-9 0h9v9', fall: 'm5 8 12 12m-9 0h9v-9',
    balance: 'M12 3v18M12 6h8v4h-8M12 14H4v4h8',
    range: 'M3 8h18M3 5v6m18-6v6M6 17h12M6 14v6m12-6v6M11 6v4M14 15v4',
    pulse: 'M3 4h4v6H3zm7 0h4v6h-4zm7 0h4v6h-4zM3 14h4v6H3zm7 0h4v6h-4zm7 0h4v6h-4z',
    search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M16 16l4.5 4.5'
  };
  let { name }: { name: keyof typeof paths } = $props();
</script>
<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
