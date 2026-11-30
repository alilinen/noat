<script lang="ts">
  import { tick } from 'svelte';
  import { indexDate, signedIndex, strengthStats, scaleLimit, percentTick, pulseData, pulseLabel, type IndexLine } from '#lib/domain/index-charts.ts';
  import type { IndexPeriod } from '#lib/domain/indices.ts';
  import IndexIdentity from './IndexIdentity.svelte';
  import IndexChange from './IndexChange.svelte';
  import IndexIcon from './IndexIcon.svelte';
  let { view, lines, period, palette }: { view: 'balance' | 'range' | 'pulse'; lines: IndexLine[]; period: IndexPeriod; palette: string[] } = $props();
  let inspected = $state(''), pulseCell = $state('');
  const rows = $derived.by(() => { const data = lines.map((s, i) => ({ ...strengthStats(s), color: palette[i] })); return view === 'balance' ? data.toSorted((a, b) => b.latest.value - a.latest.value) : data; });
  const bound = $derived(scaleLimit(Math.max(...rows.flatMap(s => view === 'range' ? [Math.abs(s.low.value), Math.abs(s.high.value)] : [Math.abs(s.latest.value)]))) * 1.08);
  const position = (value: number) => 50 + value / bound * 50;
  const chosen = $derived(rows.find(s => s.code === inspected) ?? rows[0]);
  const pulse = $derived(pulseData(lines, period));
  const cell = $derived(pulse.rows.flatMap(s => s.cells).find(c => c.id === pulseCell) ?? pulse.rows[0]?.cells.at(-1));
  const every = $derived(pulse.unit === 'Daily' ? 5 : pulse.unit === 'Weekly' ? 3 : pulse.unit === 'Quarterly' ? 4 : 1);
  let scroll = $state<HTMLDivElement>();
  async function inspect(id: string, focus = false) {
    pulseCell = id; await tick();
    const target = scroll?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (target && scroll) {
      if (focus) target.focus({ preventScroll: true });
      const box = target.getBoundingClientRect(), parent = scroll.getBoundingClientRect();
      if (box.right > parent.right) scroll.scrollLeft += box.right - parent.right + 4;
      else if (box.left < parent.left + 77) scroll.scrollLeft -= parent.left + 77 - box.left;
    }
  }
  function pulseKey(event: KeyboardEvent, row: number, col: number) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const r = Math.max(0, Math.min(pulse.rows.length - 1, row + (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0)));
    const c = event.key === 'Home' ? 0 : event.key === 'End' ? pulse.rows[r].cells.length - 1 : Math.max(0, Math.min(pulse.rows[r].cells.length - 1, col + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0)));
    void inspect(pulse.rows[r].cells[c].id, true);
  }
  $effect(() => { if (view === 'pulse' && cell) void inspect(cell.id); });
</script>
{#if view === 'pulse' && cell}
  <div class="pulse-viz">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users can focus the horizontal scroll region; individual cells have roving focus.) -->
    <div class="pulse-scroll" bind:this={scroll} tabindex="0" role="region" aria-label={`${pulse.unit} changes. Scroll horizontally for all dates.`}>
      <div class="pulse-grid" style:--cells={pulse.rows[0].cells.length}>
        <div class="pulse-dates"><span class="pulse-row-name">{pulse.unit}</span>{#each pulse.rows[0].cells as c, i}<span>{i % every === 0 ? pulseLabel(c.to, pulse.unit) : ''}{c.partial && i % every === 0 ? '*' : ''}</span>{/each}</div>
        {#each pulse.rows as row, r}<div class="pulse-row"><span class="pulse-row-name"><IndexIdentity code={row.code} /></span>{#each row.cells as c, col}
          <button class="pulse-cell" style:--tone={`var(--${c.value >= 0 ? 'positive' : 'negative'})`} style:--intensity={`${Math.abs(c.value) / pulse.bound * 36}%`} tabindex={c.id === cell.id ? 0 : -1} aria-pressed={c.id === cell.id} aria-label={`${c.code}, ${signedIndex(c.value)}%, ${indexDate(c.from, true)} to ${indexDate(c.to, true)}${c.partial ? ', partial interval' : ''}`} onclick={() => inspect(c.id)} onkeydown={event => pulseKey(event, r, col)}>{#if c.value === 0}<span>0</span>{:else}<IndexIcon name={c.value > 0 ? 'rise' : 'fall'} />{/if}</button>
        {/each}</div>{/each}
      </div>
    </div>
    <div class="pulse-scale"><span>{percentTick(-pulse.bound)}</span><div aria-hidden="true">{#each [-1, -.5, 0, .5, 1] as value}<i style:--tone={`var(--${value >= 0 ? 'positive' : 'negative'})`} style:--intensity={`${Math.abs(value) * 36}%`}></i>{/each}</div><span>{percentTick(pulse.bound)}</span><small>0 at centre</small></div>
    <div class="pulse-detail" aria-live="polite"><div class="pulse-detail-main"><IndexIdentity code={cell.code} /><IndexChange value={cell.value} /></div><span>{indexDate(cell.from, true)} → {indexDate(cell.to, true)}{cell.partial ? ' · Partial interval' : ''}</span></div>
    <p class="pulse-footnote">Change during each interval. Tap a cell for its dates.{pulse.unit !== 'Daily' ? ' * Partial intervals.' : ''}</p>
  </div>
{:else if chosen}
  <div class="strength-viz" aria-label={view === 'range' ? 'Observed range and latest change' : 'Ranked period changes'}>
    <div class="strength-axis" aria-hidden="true"><span></span><div><span>{percentTick(-bound)}</span><span>0</span><span>{percentTick(bound)}</span></div><span>Latest</span></div>
    <div class="strength-rows">{#each rows as row (row.code)}
      <button class="strength-row" style:--series={row.color} aria-pressed={row.code === chosen.code} aria-label={`Inspect ${row.code}: ${signedIndex(row.latest.value)}%, low ${signedIndex(row.low.value)}%, high ${signedIndex(row.high.value)}% over ${period}`} onclick={() => inspected = row.code}>
        <IndexIdentity code={row.code} /><span class="strength-track" aria-hidden="true">{#if view === 'range'}
          <span class="range-band" style:left={`${position(row.low.value)}%`} style:width={`${(row.high.value - row.low.value) / bound * 50}%`}></span><span class="range-cap" style:left={`${position(row.low.value)}%`}></span><span class="range-cap" style:left={`${position(row.high.value)}%`}></span><span class="range-dot" style:left={`${position(row.latest.value)}%`}></span>
        {:else}<span class="balance-bar" class:gain={row.latest.value >= 0} class:loss={row.latest.value < 0} style:left={`${Math.min(50, position(row.latest.value))}%`} style:width={`${Math.abs(row.latest.value) / bound * 50}%`}></span>{/if}</span><IndexChange value={row.latest.value} />
      </button>
    {/each}</div>
    <div class="strength-legend">{#if view === 'range'}<span><i class="legend-range"></i>Low to high</span><span><i class="legend-dot"></i>Latest</span>{:else}<span>Weakened ← 0 → Strengthened</span>{/if}<span>Same scale for every currency</span></div>
    <div class="strength-detail" aria-live="polite"><div class="strength-detail-name"><IndexIdentity code={chosen.code} /><span>From the period’s start</span></div><dl class="strength-detail-values">{#each [{ label: 'Low', point: chosen.low }, { label: 'Latest', point: chosen.latest }, { label: 'High', point: chosen.high }] as {label, point}}<div><dt>{label}</dt><dd class:up={point.value >= 0} class:down={point.value < 0}>{signedIndex(point.value)}%</dd><small>{indexDate(point.date, period === '5Y')}</small></div>{/each}</dl></div>
  </div>
{/if}
