<script lang="ts">
  import LoadingIndicator from './LoadingIndicator.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import type { TimeSeriesPlot } from './time-series-plot';
  import type { Asset } from '#lib/domain/catalog.ts';
  import AssetMark from './AssetMark.svelte';
  import { historyRanges, type HistoryRange, type HistorySeries } from '#lib/domain/history.ts';
  import { compactTime, historySummary, invertHistory, scaleHistory } from '#lib/domain/history-view.ts';
  import Icon from './Icon.svelte';
  let { base, target, series, loading, error, range, onrange, onclose, trigger, baseAsset, targetAsset, currentRate, baseAmount, useAmount, onamounttoggle, onprovenance, archivePending = false }: {
    onprovenance?: (series: HistorySeries) => void; archivePending?: boolean; baseAmount: number | null; useAmount: boolean; onamounttoggle: () => void;
    base: string; target: string; baseAsset: Asset; targetAsset: Asset; currentRate: number | null; series?: HistorySeries; loading: boolean; error: string;
    range: HistoryRange; onrange: (range: HistoryRange) => void; onclose: () => void; trigger: HTMLElement | null;
  } = $props();
  let dialog: HTMLDialogElement;
  let canvas: HTMLDivElement;
  let chart = $state.raw<TimeSeriesPlot | null>(null);
  let renderer = $state<typeof import('./history-renderer') | null>(null);
  let themeRevision = $state(0);
  let chartError = $state('');
  let reversed = $state(false);
  let pointerFocus = $state(false);
  let selection = $state<[number, number] | null>(null);
  let layoutRevision = $state(0);
  let handles = $state<{ x: number; y: number; visible: boolean }[]>([]);
  let handleDrag: { edge: number; pointer: number } | null = null;
  let pinching = false;
  const shownBase = $derived(reversed ? target : base);
  const shownTarget = $derived(reversed ? base : target);
  const chartAmount = $derived(useAmount ? baseAmount : 1);
  const shownSeries = $derived(scaleHistory(reversed ? invertHistory(series) : series, chartAmount));
  const shownRate = $derived(currentRate === null || chartAmount === null ? null : (reversed ? 1 / currentRate : currentRate) * chartAmount);
  const period = $derived(historySummary(shownSeries));
  const selected = $derived(historySummary(shownSeries, selection));
  const selectionTimes = $derived(shownSeries?.detail ? shownSeries.detail.values.map(([day]) => day * 86400000) : shownSeries?.points.map(p => Date.parse(p.time)) ?? []);
  let suppressedClose = 0;
  let destroyed = false;
  const values = $derived(shownSeries?.points.flatMap(p => p.value === null ? [] : [p.value]) ?? []);
  const busy = $derived(loading || (!chart && !chartError));
  let refreshLoading = $state(false);
  let wasBusy = false;
  $effect.pre(() => {
    // Data can arrive before its cache write finishes. Keep the loader in its
    // starting position until this entire loading cycle ends.
    if (busy && !wasBusy) refreshLoading = untrack(() => values.length > 0 && !!chart);
    wasBusy = busy;
  });
  $effect(() => { if (shownSeries) untrack(() => onprovenance?.(shownSeries)); });
  const fmt = (value: number) => value >= 100 ? value.toFixed(2) : value >= 1 ? value.toFixed(4) : value >= .01 ? value.toFixed(5) : value.toPrecision(4);
  const when = (at: string | null | undefined) => compactTime(at);
  const pointWhen = (at: string | undefined) => when(range === '24H' ? at : at?.slice(0, 10));
  const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('en-GB', { maximumSignificantDigits: 4 })}`;
  const percent = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
  function moveEdge(edge: number, time: number) {
    if (!selection || !shownSeries?.points.length || !Number.isFinite(time)) return;
    const first = Date.parse(shownSeries.points[0].time), last = Date.parse(shownSeries.points.at(-1)!.time);
    const next: [number, number] = [...selection];
    next[edge] = edge === 0 ? Math.max(first, Math.min(time, next[1] - 1)) : Math.min(last, Math.max(time, next[0] + 1));
    selection = next;
  }
  function grabHandle(event: PointerEvent, edge: number) {
    if (event.button !== 0) return;
    pointerFocus = true;
    event.preventDefault(); event.stopPropagation();
    handleDrag = { edge, pointer: event.pointerId };
    event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture(event.pointerId);
  }
  function dragHandle(event: PointerEvent) {
    if (!handleDrag || event.pointerId !== handleDrag.pointer || !chart) return;
    event.preventDefault();
    const x = Math.max(9, Math.min(canvas.clientWidth - 64, event.clientX - canvas.getBoundingClientRect().left));
    moveEdge(handleDrag.edge, chart.convertFromPixel({ xAxisIndex: 0 }, x) as number);
  }
  function releaseHandle(event: PointerEvent) {
    if (handleDrag?.pointer !== event.pointerId) return;
    handleDrag = null;
    const button = event.currentTarget as HTMLElement;
    if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
  }
  function keyHandle(event: KeyboardEvent, edge: number) {
    if (!selection || !shownSeries || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const times = selectionTimes;
    const current = (edge === 0 ? times.find(t => t >= selection![edge]) : times.findLast(t => t <= selection![edge])) ?? selection[edge];
    const time = event.key === 'Home' ? times[0] : event.key === 'End' ? times.at(-1)!
      : event.key === 'ArrowRight' ? times.find(t => t > current) ?? times.at(-1)! : times.findLast(t => t < current) ?? times[0];
    moveEdge(edge, time);
  }
  function clearSelection() { selection = null; }
  function keyboardSelection(event: KeyboardEvent) {
    pointerFocus = false;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !shownSeries?.points.length) return;
    event.preventDefault();
    const times = selectionTimes;
    const first = selection ? Math.max(0, times.findIndex(t => t >= selection![0])) : 0;
    const last = selection ? Math.max(first, times.findIndex(t => t >= selection![1])) : Math.min(1, times.length - 1);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? times.length - 1 : Math.max(0, Math.min(times.length - 1, last + (event.key === 'ArrowRight' ? 1 : -1)));
    selection = [times[Math.min(first, next)], times[next]];
  }
  $effect(() => { void base; void target; reversed = false; });
  async function finished() {
    if (suppressedClose) { suppressedClose--; return; }
    const back = trigger; onclose(); await tick();
    (back?.isConnected && !back.closest('[inert]') ? back : document.querySelector<HTMLElement>(`[data-code="${target}"] .sparkline`))?.focus({ preventScroll: true });
  }
  onMount(() => {
    const mobile = matchMedia('(max-width: 790px)');
    function show() {
      if (dialog.open) { suppressedClose++; dialog.close(); }
      if (mobile.matches) dialog.showModal(); else dialog.show();
    }
    function escape(event: KeyboardEvent) {
      pointerFocus = false;
      if (event.key === 'Escape' && !mobile.matches) { event.preventDefault(); dialog.close(); }
    }
    show(); dialog.querySelector<HTMLElement>('.chart-close')?.focus({ preventScroll: true });
    mobile.addEventListener('change', show); window.addEventListener('keydown', escape);
    const resize = new ResizeObserver(() => { chart?.resize(); layoutRevision++; }); resize.observe(canvas);
    const theme = new MutationObserver(() => themeRevision++); theme.observe(document.body, { attributes: true, attributeFilter: ['data-design'] });
    // Brushing owns the gesture lock. Release it only during a two-finger
    // gesture, then restore the same selection once every finger is lifted.
    function touchStart(event: TouchEvent) {
      if (event.touches.length < 2 || pinching || !chart || !renderer) return;
      pinching = true; renderer.selectionMode(chart, false);
      renderer.setSelection(chart, selection);
    }
    function touchEnd(event: TouchEvent) {
      if (!pinching || event.touches.length) return;
      queueMicrotask(() => {
        if (destroyed || !chart || !renderer) return;
        pinching = false; renderer.selectionMode(chart, true); renderer.setSelection(chart, selection);
        layoutRevision++;
      });
    }
    canvas.addEventListener('touchstart', touchStart, { capture: true, passive: true });
    canvas.addEventListener('touchend', touchEnd, { capture: true, passive: true });
    canvas.addEventListener('touchcancel', touchEnd, { capture: true, passive: true });
    void import('./history-renderer').then(module => {
      if (destroyed) return;
      renderer = module; chart = module.createHistoryChart(canvas);
      chart.on('datazoom', () => { layoutRevision++; });
      chart.on('brushEnd', (event: unknown) => {
        if (pinching) return;
        chart?.dispatchAction({ type: 'hideTip' });
        const area = (event as { areas?: { coordRange?: number[] }[] }).areas?.[0]?.coordRange;
        selection = area?.length === 2 && area.every(Number.isFinite) ? [Math.min(...area), Math.max(...area)] : null;
      });
    }).catch(() => { if (!destroyed) chartError = 'Chart could not load. Close and reopen to retry.'; });
    return () => { destroyed = true; canvas.removeEventListener('touchstart', touchStart, true); canvas.removeEventListener('touchend', touchEnd, true); canvas.removeEventListener('touchcancel', touchEnd, true); resize.disconnect(); theme.disconnect(); mobile.removeEventListener('change', show); window.removeEventListener('keydown', escape); chart?.dispose(); chart = null; };
  });
  $effect(() => { void base; void target; void range; selection = null; });
  $effect(() => {
    void themeRevision;
    if (chart && renderer) {
      renderer.renderHistory(chart, canvas, shownSeries, shownBase, shownTarget, chartAmount);
      renderer.selectionMode(chart, true);
      untrack(() => renderer!.setSelection(chart!, selection));
    }
  });
  $effect(() => {
    void layoutRevision;
    if (!chart || !selection || !shownSeries?.points.length) { handles = []; return; }
    const x = selection.map(time => chart!.convertToPixel({ xAxisIndex: 0 }, time) as number);
    const middle = (canvas.clientHeight - 32 + 13) / 2;
    handles = x.map((position, edge) => ({ x: position, y: middle + (Math.abs(x[1] - x[0]) < 44 ? (edge ? 28 : -28) : 0), visible: Number.isFinite(position) && position >= 8 && position <= canvas.clientWidth - 63 }));
  });
  $effect(() => { if (chart && renderer) renderer.setSelection(chart, selection); });
  function fit() { clearSelection(); chart?.dispatchAction({ type: 'dataZoom', start: 0, end: 100 }); }

</script>
<dialog class="history-chart" bind:this={dialog} aria-label={`${shownBase} to ${shownTarget} history`} onclose={finished}>
  <div class="chart-head"><h2>Rate history</h2><span class="pair-tag"><span class="pair-flags"><AssetMark asset={reversed ? targetAsset : baseAsset} /><AssetMark asset={reversed ? baseAsset : targetAsset} /></span>{shownBase} / {shownTarget}</span><button class="icon-button chart-swap" aria-label={`Switch chart to ${shownTarget} / ${shownBase}`} onclick={() => reversed = !reversed}><Icon name="swap" /></button><button class="icon-button chart-amount" aria-label="Use base amount" aria-pressed={useAmount} title={useAmount ? "Use unit amount" : "Use base amount"} onclick={onamounttoggle}><Icon name="copy" /></button><button class="icon-button chart-close" aria-label="Close chart" onclick={() => dialog.close()}><Icon name="close" /></button></div>
  <p class="chart-heading">{reversed ? targetAsset.name : baseAsset.name} to {reversed ? baseAsset.name : targetAsset.name}</p>
  <div class="quote-line"><span class="quote-number">{shownRate === null || !Number.isFinite(shownRate) ? '—' : fmt(shownRate)}<small>{shownTarget}</small></span></div>
  <div class="quote-caption">For {chartAmount === null ? '—' : chartAmount.toLocaleString('en-GB', { maximumSignificantDigits: 15 })} {shownBase}<span class="chart-change" class:positive={(period.delta ?? 0) >= 0} class:negative={(period.delta ?? 0) < 0}>{#if period.delta !== null}{period.percent === null ? '—' : `${percent(period.percent)}%`} · {signed(period.delta)} {shownTarget}{:else}—{/if}<span> · {range}</span></span></div>
  <div class="chart-ranges" role="group" aria-label="History range">{#each historyRanges as option}<button aria-pressed={range === option} onclick={() => onrange(option)}>{option}</button>{/each}</div>
  <div class="chart-wrap" aria-busy={busy}>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Interactive chart application implements keyboard range selection.) -->
    <div class="chart-canvas" class:pointer-focus={pointerFocus} onpointerdown={() => pointerFocus = true} bind:this={canvas} role="application" tabindex="0" onkeydown={keyboardSelection} aria-label={`${shownBase} to ${shownTarget}, ${range} history. Drag to select a period, or use the arrow keys.`} aria-describedby="chart-description"></div>
    {#each handles as handle, edge}
      {#if handle.visible}<button class="chart-range-handle" style:left={`${handle.x}px`} style:top={`${handle.y}px`}
        aria-label={`Resize selection ${edge === 0 ? 'start' : 'end'}`} title={edge === 0 ? 'Adjust start' : 'Adjust end'}
        onpointerdown={event => grabHandle(event, edge)} onpointermove={dragHandle} onpointerup={releaseHandle} onpointercancel={releaseHandle} onlostpointercapture={() => handleDrag = null}
        onkeydown={event => keyHandle(event, edge)}><span aria-hidden="true"><svg viewBox="0 0 16 24"><path d="M6 7v10M10 7v10" /></svg></span></button>{/if}
    {/each}
    {#if busy}<div class="chart-state chart-loading" class:refreshing={refreshLoading}><LoadingIndicator label="Loading history…" size={40} /></div>{:else if chartError}<p class="chart-state" role="status">{chartError}</p>{:else if !values.length}<p class="chart-state" role="status">No observations available for this pair and range.</p>{/if}
  </div>
  <div class="chart-selection-caption"><span>{series?.latestRateFallback ? 'Latest available rate' : selection ? 'Selected' : range}{series?.latestRateFallback ? '' : ' · '}{!series?.latestRateFallback && selected.count ? `${pointWhen(selected.from)} – ${pointWhen(selected.to)}` : series?.latestRateFallback ? '' : 'No observations'}{selected.gaps ? ' · Gaps' : ''}</span>{#if selection}<button class="icon-button" aria-label="Clear chart selection" onclick={clearSelection}><Icon name="close" /></button>{/if}</div>
  <dl class="chart-stats" aria-live="polite"><div><dt>Period low</dt><dd>{selected.low === null ? '—' : fmt(selected.low)}</dd></div><div><dt>Period high</dt><dd>{selected.high === null ? '—' : fmt(selected.high)}</dd></div><div class:positive={(selected.delta ?? 0) >= 0} class:negative={(selected.delta ?? 0) < 0}><dt>Change</dt><dd>{selected.percent === null ? '—' : `${percent(selected.percent)}%`}<small>{selected.delta === null ? '' : `${signed(selected.delta)} ${shownTarget}`}</small></dd></div></dl>
  <div class="chart-foot"><p class="chart-note">{series?.latestRateFallback ? '24-hour chart data unavailable' : range === '24H' ? '15-min samples' : 'Daily samples'}</p><button class="quiet-button chart-fit" onclick={fit}>Fit</button></div>
  {#if archivePending}<p class="chart-notice" role="status">Archive incomplete.</p>{/if}
  {#if error}<p class="chart-notice" role="status">{error}</p>{/if}
  {#if !series?.latestRateFallback}<details class="chart-details"><summary>Details</summary>
  <p class="chart-description" id="chart-description">{range === '24H' ? '15-min samples' : range === '5Y' ? 'Weekly samples' : range === 'Max' ? 'Monthly samples' : 'Daily samples'} · UTC. {series?.detail ? 'Daily observations determine selected-period statistics. ' : ''}Missing periods remain visible.</p>
  <p class="chart-coverage">{pointWhen(series?.coverage.from ?? undefined)} – {pointWhen(series?.coverage.to ?? undefined)}<br />{series?.coverage.available ?? 0}/{series?.coverage.expected ?? 0} samples · {series?.points.filter(p => p.carried).length ?? 0} carried</p>

  </details>{/if}
</dialog>
