<script lang="ts">
  const paths = {
    fiat: 'M2 6h20v12H2zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M5 12h.01M19 12h.01',
    crypto: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M9 7h4a2.5 2.5 0 0 1 0 5H9m0 0h5a2.5 2.5 0 0 1 0 5H9V7m2-2v2m3-2v2m-3 10v2m3-2v2',
    copy: 'M8 8h13v13H8zM16 8V3H3v13h5',
    swap: 'M4 7h16m-4-4 4 4-4 4M20 17H4m4-4-4 4 4 4',
    info: 'M12 11v6m0-10h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    warning: 'M12 8v5m0 3h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    account: 'M20 21v-2a7 7 0 0 0-14 0v2M17 7a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
    menu: 'M4 6h16M4 12h16M4 18h16', more: 'M4 12h.1M12 12h.1M20 12h.1', close: 'm6 6 12 12M18 6 6 18',
    previous: 'm14.5 6-6 6 6 6', next: 'm9.5 6 6 6-6 6', up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6',
    sliders: 'M3 7h4m6 0h8M3 17h9m6 0h3M13 7a3 3 0 1 0-6 0 3 3 0 0 0 6 0m5 10a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
    grip: 'M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01',
    reorder: 'M6 3v18M3 6l3-3 3 3M3 18l3 3 3-3M13 5h8m-8 7h8m-8 7h8',
    base: 'M7 20V4m0 1c4-3 7 3 12 0v9c-5 3-8-3-12 0', check: 'm5 12 4 4L19 6', plus: 'M12 5v14M5 12h14',
    home: 'm3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9',
    qr: 'M3 3h6v6H3zm12 0h6v6h-6zM3 15h6v6H3zm12 0h3v3h3v3h-6v-3m6-3h-1',
    chart: 'M3 4v16h18M6 15l4-5 4 3 6-7', calculator: 'M5 3h14v18H5zM8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2',
    reset: 'M4 10a8 8 0 1 1 1 8M4 4v6h6', sun: 'M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
    moon: 'M20 15.3A8.7 8.7 0 0 1 8.7 4 8.7 8.7 0 1 0 20 15.3Z'
  };
  let { name }: { name: keyof typeof paths } = $props();
</script>
<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
