<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { TimeSeriesPlot } from '../time-series-plot';
  import { pointTime, nearestIndex, snapIndexSelection, type IndexLine } from '#lib/domain/index-charts.ts';
  import type { IndexPeriod } from '#lib/domain/indices.ts';
  import LoadingIndicator from '../LoadingIndicator.svelte';
  let { lines, palette, period, theme, selection, zoom, onselection, onzoom }: {
    lines: IndexLine[]; palette: string[]; period: IndexPeriod; theme: string;
    selection: [number, number] | null; zoom: { start: number; end: number };
    onselection: (bounds: [number, number] | null) => void; onzoom: (zoom: { start: number; end: number }) => void;
  } = $props();
  let canvas: HTMLDivElement;
  let chart = $state.raw<TimeSeriesPlot | null>(null);
  let renderer = $state<typeof import('./index-renderer') | null>(null);
  let plotted = $state(false);
  let error = $state(''), pointerFocus = $state(false), pinching = $state(false), layout = $state(0);
  let preview = $state<[number, number] | null | undefined>(undefined);
  const times = $derived(lines[0]?.points.map(([date]) => pointTime(date)) ?? []);
  const handles = $derived.by(() => {
    layout;
    const bounds = preview === undefined ? selection : preview;
    if (!chart || !plotted || !bounds || pinching) return [];
    const positions = bounds.map(time => chart!.convertToPixel({ xAxisIndex: 0 }, time) as number);
    return positions.map((x, edge) => ({ x, y: (chart!.getHeight() + 18 - 28) / 2 + (Math.abs(positions[1] - positions[0]) < 44 ? (edge ? 28 : -28) : 0), visible: Number.isFinite(x) && x >= 5 && x <= chart!.getWidth() - 47 }));
  });
  function set(bounds: [number, number] | null) { preview = undefined; onselection(snapIndexSelection(bounds, times)); chart?.dispatchAction({ type: 'hideTip' }); }
  function edgeTo(edge: number, time: number) {
    if (!selection || !Number.isFinite(time)) return;
    const next = [...selection] as [number, number], opposite = nearestIndex(times, next[1 - edge]);
    const i = nearestIndex(times, time);
    next[edge] = times[edge === 0 ? Math.max(0, Math.min(i, opposite - 1)) : Math.min(times.length - 1, Math.max(i, opposite + 1))];
    set(next);
  }
  function key(event: KeyboardEvent, edge?: number) {
    if (event.key === 'Escape' && selection) { event.preventDefault(); set(null); canvas.focus({ preventScroll: true }); return; }
    if (!chart || !plotted || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || times.length < 2) return;
    event.preventDefault(); event.stopPropagation(); pointerFocus = false;
    if (edge !== undefined && selection) {
      const i = nearestIndex(times, selection[edge]);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? times.length - 1 : Math.max(0, Math.min(times.length - 1, i + (event.key === 'ArrowRight' ? 1 : -1)));
      edgeTo(edge, times[next]); return;
    }
    const visible = times.filter(time => { const x = chart!.convertToPixel({ xAxisIndex: 0 }, time) as number; return x >= 6 && x <= chart!.getWidth() - 48; });
    const first = selection ? nearestIndex(times, selection[0]) : Math.max(0, times.indexOf(visible[0]));
    const last = selection ? nearestIndex(times, selection[1]) : Math.min(first + 1, times.length - 1);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? times.length - 1 : Math.max(0, Math.min(times.length - 1, last + (event.key === 'ArrowRight' ? 1 : -1)));
    set([times[Math.min(first, next)], times[Math.max(first, next)]]);
  }
  let drag: { id: number; edge: number } | null = null;
  function start(event: PointerEvent, edge: number) {
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); drag = { id: event.pointerId, edge };
    (event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId || !chart) return;
    event.preventDefault();
    edgeTo(drag.edge, chart.convertFromPixel({ xAxisIndex: 0 }, event.clientX - canvas.getBoundingClientRect().left) as number);
  }
  $effect(() => {
    const ready = chart, module = renderer;
    const data = lines, colors = palette, range = period;
    theme;
    if (!ready || !module || !data.length) return;
    let cancelled = false;
    // Theme styles are applied by the page during this update. Read the resolved
    // canvas colours after that DOM update, and discard superseded renders.
    void tick().then(() => {
      if (cancelled) return;
      module.renderIndexChart(ready, canvas, data, colors, range, zoom);
      plotted = true;
      module.selectionMode(ready, true);
      const snapped = snapIndexSelection(selection, times);
      if (JSON.stringify(snapped) !== JSON.stringify(selection)) onselection(snapped);
      module.setSelection(ready, snapped); layout++;
    });
    return () => { cancelled = true; };
  });
  $effect(() => { if (chart && renderer && plotted) { renderer.setSelection(chart, selection); untrack(() => layout++); } });
  $effect(() => {
    if (!chart || !plotted) return;
    const current = (chart.getOption().dataZoom as { start: number; end: number }[])?.[0];
    if (current && (Math.abs(current.start - zoom.start) > .001 || Math.abs(current.end - zoom.end) > .001)) chart.dispatchAction({ type: 'dataZoom', ...zoom });
  });
  onMount(() => {
    let destroyed = false;
    const observer = new ResizeObserver(() => { chart?.resize(); layout++; }); observer.observe(canvas);
    const touchStart = (event: TouchEvent) => { if (event.touches.length > 1 && chart && renderer) { pinching = true; renderer.selectionMode(chart, false); preview = undefined; renderer.setSelection(chart, selection); } };
    const touchEnd = (event: TouchEvent) => { if (pinching && !event.touches.length) queueMicrotask(() => { if (!destroyed && chart && renderer) { pinching = false; renderer.selectionMode(chart, true); renderer.setSelection(chart, selection); } }); };
    canvas.addEventListener('touchstart', touchStart, { capture: true, passive: true });
    canvas.addEventListener('touchend', touchEnd, { capture: true, passive: true }); canvas.addEventListener('touchcancel', touchEnd, { capture: true, passive: true });
    void import('./index-renderer').then(module => {
      if (destroyed) return;
      renderer = module; chart = module.createHistoryChart(canvas);
      chart.on('datazoom', () => { const current = (chart!.getOption().dataZoom as { start: number; end: number }[])[0]; onzoom({ start: current.start, end: current.end }); layout++; });
      chart.on('brushEnd', (event: unknown) => { if (!pinching) set((event as { areas?: { coordRange: [number, number] }[] }).areas?.[0]?.coordRange ?? null); });
      chart.on('brush', (event: unknown) => { if (!pinching) preview = (event as { areas?: { coordRange: [number, number] }[] }).areas?.[0]?.coordRange ?? null; });
    }).catch(() => { if (!destroyed) error = 'Chart unavailable. Reopen online to load it.'; });
    return () => { destroyed = true; observer.disconnect(); canvas.removeEventListener('touchstart', touchStart, true); canvas.removeEventListener('touchend', touchEnd, true); canvas.removeEventListener('touchcancel', touchEnd, true); chart?.dispose(); };
  });
</script>
<svelte:window onkeydown={() => pointerFocus = false} />
<div class="trend-chart-wrap" aria-busy={!plotted && !error} data-chart-ready={plotted && !error}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Interactive plot implements keyboard range selection and focus explicitly.) -->
  <div bind:this={canvas} id="combined-chart" class="chart" class:pointer-focus={pointerFocus} role="application" tabindex="0" aria-label={`${lines.map(s => s.code).join(', ')} compared over ${period}. Drag to select a period, or use the arrow keys.`} aria-describedby="trend-chart-help" onkeydown={event => key(event)} onpointerdown={event => { pointerFocus = true; if (event.button === 0) canvas.focus({ preventScroll: true }); }}></div>
  {#if !plotted && !error}<div class="index-chart-loading"><LoadingIndicator label="Loading chart" size={40} /></div>{:else if error}<p class="index-chart-loading" role="status">{error}</p>{/if}
  {#each handles as handle, edge}
    <button class="trend-range-handle" hidden={!handle.visible} style:left={`${handle.x}px`} style:top={`${handle.y}px`} aria-label={`Resize selection ${edge === 0 ? 'start' : 'end'}`} onkeydown={event => key(event, edge)} onpointerdown={event => start(event, edge)} onpointermove={move} onpointerup={() => drag = null} onpointercancel={() => drag = null} onlostpointercapture={() => drag = null}><span aria-hidden="true"><svg viewBox="0 0 16 24"><path d="M6 7v10M10 7v10" /></svg></span></button>
  {/each}
</div>
<p id="trend-chart-help" class="sr-only">Drag horizontally to select dates. Scroll or pinch to zoom. Use arrow keys on the chart to select a period, or on either handle to adjust it. Escape clears the selection. Low and high use the chart’s rebased index.</p>
