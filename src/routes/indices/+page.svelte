<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { dev } from '$app/env';
  import { Device } from '#lib/stores/device.svelte.ts';
  import { Indices } from '#lib/stores/indices.svelte.ts';
  import { assetIdentities } from '#lib/domain/asset-identities.ts';
  import { INDEX_PERIODS, isIndexPeriod, type IndexPeriod } from '#lib/domain/indices.ts';
  import { INDEX_VIEWS, commonIndexLines, selectedIndexStats, indexDate, indexNumber, pulseData, type IndexView } from '#lib/domain/index-charts.ts';
  import { scheduleOfflineInstall } from '#lib/storage/offline-install.ts';
  import { cacheModuleForOffline } from '#lib/storage/offline-modules.ts';
  import ModuleSwitcher from '#lib/components/ModuleSwitcher.svelte';
  import SetupExtension from '#lib/components/SetupExtension.svelte';
  import HeaderPreferences from '#lib/components/HeaderPreferences.svelte';
  import StatusToast from '#lib/components/StatusToast.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import LoadingIndicator from '#lib/components/LoadingIndicator.svelte';
  import Dialog from '#lib/components/Dialog.svelte';
  import IndexIcon from '#lib/components/indices/IndexIcon.svelte';
  import IndexIdentity from '#lib/components/indices/IndexIdentity.svelte';
  import IndexChange from '#lib/components/indices/IndexChange.svelte';
  import IndexTrend from '#lib/components/indices/IndexTrend.svelte';
  import StrengthViews from '#lib/components/indices/StrengthViews.svelte';
  import '../pocket.css';
  import './indices.css';

  const device = new Device(() => []), market = new Indices();
  let mounted = $state(false), period = $state<IndexPeriod>('1M'), view = $state<IndexView>('trend');
  const codes = $derived(device.indexCodes);
  let slots = $state<Record<string, number>>({ GBP: 0, EUR: 1, USD: 2 });
  let selection = $state<[number, number] | null>(null), zoom = $state({ start: 0, end: 100 });
  let query = $state(''), list = $state<'all' | 'selected'>('all'), sorted = $state(false);
  let search: HTMLInputElement, panel: HTMLElement;
  let flow = $state(false), open = $state(false), menu = $state<HTMLButtonElement>(null!), wrap: HTMLDivElement;
  let dialog = $state<'info' | 'preferences' | 'about' | null>(null), trigger = $state<HTMLElement | null>(null);
  let futureSetup = false, historyKey = '', offlineQueued = false;
  let installer: ReturnType<typeof scheduleOfflineInstall> | undefined;
  const palette = $derived(device.theme === 'signal' ? ['#c6e7a5', '#efb38b', '#83c9dd', '#d7a7d3', '#d8d28a', '#9aaff0', '#e79ebc', '#79c5b1'] : ['#3455da', '#b56232', '#28746c', '#9b5597', '#89691b', '#5d70a8', '#a34d63', '#316f8b']);
  const lineColors = $derived(codes.map(code => palette[slots[code] ?? 0]));
  const lines = $derived(commonIndexLines(market.history?.period === period ? market.history : null, codes));
  const selectedStats = $derived(selectedIndexStats(lines, selection));
  const available = $derived.by(() => {
    const filtered = (market.summary?.currencies ?? []).filter(currency => (list === 'all' || codes.includes(currency.code)) && `${currency.code} ${currency.name}`.toLowerCase().includes(query.toLowerCase()));
    return sorted ? filtered.toSorted((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity)) : filtered;
  });
  const title = $derived({ trend: 'Strength over time', balance: 'Gains & losses', range: 'The range, and where it ended', pulse: 'The rhythm of change' }[view]);
  const subtitle = $derived(view === 'trend' ? 'Start = 100' : view === 'balance' ? 'Change over the period' : view === 'range' ? 'Change from the period’s start' : `${pulseData(lines, period).unit} changes`);
  function setPeriod(value: IndexPeriod) { period = value; selection = null; zoom = { start: 0, end: 100 }; }
  function compare(code: string) {
    if (codes.includes(code)) { if (codes.length > 1) device.setIndexCodes(codes.filter(item => item !== code)); }
    else if (codes.length < 8) device.setIndexCodes([...codes, code]);
  }
  function fit() { selection = null; zoom = { start: 0, end: 100 }; }
  function reset() { device.setIndexCodes(['GBP', 'EUR', 'USD']); slots = { GBP: 0, EUR: 1, USD: 2 }; fit(); }
  async function browse() { list = 'all'; query = ''; await tick(); search.focus({ preventScroll: true }); search.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); }
  function show(next: 'info' | 'preferences' | 'about', control: HTMLElement) { open = false; trigger = control; dialog = next; }
  async function menuToggle() { open = !open; if (open) { await tick(); wrap.querySelector<HTMLElement>('.main-menu button')?.focus(); } }
  function refresh() { if (mounted) void market.loadSummary(period); }
  function retry() { historyKey = ''; void market.loadSummary(period, true); }
  $effect(() => { document.body.dataset.design = device.theme; });
  $effect(() => {
    const selected = [...codes];
    // Retain colors on this device when an account changes its selection elsewhere.
    untrack(() => {
      const next = Object.fromEntries(Object.entries(slots).filter(([code]) => selected.includes(code)));
      const used = new Set(Object.values(next));
      for (const code of selected) if (!(code in next)) {
        const slot = [0, 1, 2, 3, 4, 5, 6, 7].find(value => !used.has(value))!;
        next[code] = slot; used.add(slot);
      }
      slots = next;
    });
  });
  $effect(() => { if (mounted) { const value = period; untrack(() => void market.loadSummary(value)); } });
  $effect(() => {
    // Warm the requested chart while its data loads, without adding it to the
    // converter's startup or making the lightweight views wait for the chart renderer.
    if (mounted && view === 'trend') void import('#lib/components/indices/index-renderer.ts').catch(() => {});
  });
  $effect(() => {
    const summary = market.summary;
    if (!mounted || !summary || summary.period !== period) return;
    const known = new Set(summary.currencies.map(currency => currency.code));
    // Temporary feed gaps must not remove saved account selections.
    const selected = codes.filter(code => known.has(code));
    if (!selected.length) return;
    const key = [period, selected.join(','), summary.latestDate, summary.fetchedAt].join('|');
    if (key !== historyKey) { historyKey = key; untrack(() => void market.loadHistory(summary.period, selected, summary.latestDate, summary.fetchedAt)); }
  });
  $effect(() => {
    if (mounted && !futureSetup) {
      const setup = JSON.stringify({ v: 1, codes, period, view, slots });
      try { localStorage.setItem('noat-indices-view', setup); } catch { /* A blocked device store must not block the page. */ }
    }
  });
  $effect(() => {
    if (mounted && !market.loading && !market.historyLoading && !offlineQueued) {
      offlineQueued = true; installer?.ready();
      if (!dev) void cacheModuleForOffline('indices');
    }
  });
  onMount(() => {
    device.load();
    try {
      const text = localStorage.getItem('noat-indices-view');
      const saved = text && text.length < 8192 ? JSON.parse(text) : null;
      futureSetup = saved?.v > 1;
      if (saved?.v === 1) {
        if (isIndexPeriod(saved.period)) period = saved.period;
        if (INDEX_VIEWS.includes(saved.view)) view = saved.view;
        const occupied = new Set<number>();
        slots = Object.fromEntries(codes.map(code => { const proposed = saved.slots?.[code]; const slot = Number.isInteger(proposed) && proposed >= 0 && proposed < 8 && !occupied.has(proposed) ? proposed : [0, 1, 2, 3, 4, 5, 6, 7].find(n => !occupied.has(n))!; occupied.add(slot); return [code, slot]; }));
      }
    } catch { /* Validated defaults remain usable when preferences are unavailable. */ }
    const params = new URLSearchParams(location.search);
    if (isIndexPeriod(params.get('period'))) period = params.get('period') as IndexPeriod;
    if (INDEX_VIEWS.includes(params.get('chart') as IndexView)) view = params.get('chart') as IndexView;
    if (!dev && 'serviceWorker' in navigator) installer = scheduleOfflineInstall(() => {});
    mounted = true;
    const observer = new ResizeObserver(() => flow = panel.offsetHeight > innerHeight - 115); observer.observe(panel);
    const onResize = () => flow = panel.offsetHeight > innerHeight - 115;
    window.addEventListener('resize', onResize);
    const visibility = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', visibility);
    return () => { market.stop(); installer?.stop(); observer.disconnect(); window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', visibility); };
  });
</script>
<svelte:head><title>Currency strength · Noat</title><meta name="description" content="Compare currency strength against trading partners with daily indices. Explore trends, changes, ranges and saved history." /><meta name="theme-color" content={device.theme === 'signal' ? '#151c1a' : '#eef1f8'} /><link rel="manifest" href="/manifest.webmanifest" /><link rel="icon" href="/favicon.svg" type="image/svg+xml" /></svelte:head>
<svelte:window onfocus={refresh} ononline={() => { market.offline = false; historyKey = ''; void market.loadSummary(period, true); }} onoffline={() => market.offline = true} onpointerdown={event => { if (open && !wrap.contains(event.target as Node)) open = false; }} onkeydown={event => { if (open && event.key === 'Escape') { event.preventDefault(); open = false; menu.focus(); } }} />
<StatusToast message={device.homeNotice} />
<div class="app-frame indices-frame">
  <SetupExtension {device} ready={mounted} canOpen={dialog === null} amount={null} onbeforeopen={() => dialog = null}>
    {#snippet children(extraMenu)}
  <header class="app-header">
    <ModuleSwitcher current="indices" theme={device.theme} />
    <div class="header-tools"><HeaderPreferences {device} current="indices" />
      <div class="menu-wrap" bind:this={wrap} onfocusout={event => { if (event.relatedTarget && !wrap.contains(event.relatedTarget as Node)) open = false; }}>
        <button bind:this={menu} class="icon-button toolbar-button" aria-label="Menu" disabled={!mounted} aria-expanded={open} aria-controls="indices-menu" onclick={menuToggle}><Icon name="menu" /></button>
        {#if open}<div class="main-menu" id="indices-menu"><button onclick={() => show('preferences', menu)}><Icon name="sliders" />Preferences</button>{#if extraMenu}{@render extraMenu(menu, () => open = false)}{/if}<button onclick={() => show('about', menu)}><Icon name="info" />About</button></div>{/if}
      </div>
    </div>
  </header>
    {/snippet}
  </SetupExtension>
<main id="indices-page" class="indices-shell" data-indices-ready={!!market.summary} data-indices-history-ready={lines.length > 0}>
  <div class="page-head"><div><h1>Currency strength</h1><p>Against each currency’s trading partners.</p></div><div class="page-meta"><span class="stamp">{#if market.loading || market.historyLoading}<LoadingIndicator label="Checking indices" size={16} />{/if}{market.offline || market.saved ? 'Saved' : 'Daily'}{market.summary ? ` · ${indexDate(market.summary.latestDate)}` : ''}</span><button class="icon-button subtle" aria-label="About currency indices" onclick={event => show('info', event.currentTarget)}><Icon name="info" /></button></div></div>
  {#if market.error || market.storageIssue || lines.length && market.historyError}<div class="index-notice" role="status">{market.error || market.storageIssue || market.historyError}{#if !market.offline}<button onclick={retry}>Retry</button>{/if}</div>{/if}
  <div class="hybrid-layout">
    <section class="hybrid-chart-panel" class:flow-with-page={flow} aria-label="Currency comparison" bind:this={panel}>
      <div class="hybrid-chart-tools"><div class="ranges" role="group" aria-label="Chart period">{#each INDEX_PERIODS as range}<button class:active={range === period} aria-pressed={range === period} onclick={() => setPeriod(range)}>{range}</button>{/each}</div><button class="icon-button subtle" aria-label="Reset comparison" title="Reset comparison" onclick={reset}><Icon name="reset" /></button></div>
      <div class="hybrid-tab-row"><div class="hybrid-index-tabs" role="group" aria-label="Currencies on the chart">{#each codes as code (code)}<button class="hybrid-index-tab" style:--series={palette[slots[code] ?? 0]} aria-label={`Remove ${code} from chart`} disabled={codes.length === 1} onclick={() => compare(code)}><span class="series-mark"></span><img class="flag" src={`/flags/${code}.svg`} alt="" width="20" height="20" /><strong>{code}</strong><Icon name="close" /></button>{/each}</div><button class="hybrid-add" aria-label="Add currencies" title="Add currencies" onclick={browse}><Icon name="plus" /></button></div>
      <div class="view-picker" role="group" aria-label="Strength visualisation">{#each INDEX_VIEWS as option}<button aria-pressed={view === option} onclick={() => view = option}>{#if option === 'trend'}<Icon name="chart" />{:else}<IndexIcon name={option} />{/if}{option[0].toUpperCase() + option.slice(1)}</button>{/each}</div>
      <div class="strength-heading"><h2>{title}</h2><p>{subtitle}</p></div>
      {#if !lines.length}
        <div class="index-chart-placeholder">{#if !mounted || market.historyLoading || market.loading}<LoadingIndicator label="Loading index history" size={40} />{:else}<p role="status">{market.historyError || (market.summary ? 'No shared observations for these currencies.' : 'Indices are unavailable.')}</p>{#if !market.offline}<button class="quiet-action" onclick={retry}>Try again</button>{/if}{/if}</div>
      {:else if view === 'trend'}
        <IndexTrend {lines} palette={lineColors} {period} theme={device.theme} {selection} {zoom} onselection={next => selection = next} onzoom={next => zoom = next} />
        <div class="chart-caption trend-selection-caption"><span>{selection ? 'Selected · ' : ''}{indexDate(selection?.[0] ?? lines[0].points[0][0], period === '5Y')} – {indexDate(selection?.[1] ?? lines[0].points.at(-1)![0], period === '5Y')}</span><div><button onclick={fit}>Fit</button>{#if selection}<button class="icon-button subtle" aria-label="Clear chart selection" onclick={() => { selection = null; document.querySelector<HTMLElement>('#combined-chart')?.focus({ preventScroll: true }); }}><Icon name="close" /></button>{/if}</div></div>
        <div aria-live="polite">{#if selection}<div class="trend-selection-table" role="table" aria-label="Selected period statistics"><div class="trend-stat-head" role="row"><span role="columnheader">Currency</span><span role="columnheader">Change</span><span role="columnheader">Low</span><span role="columnheader">High</span></div>{#each selectedStats as stat (stat.code)}<div class="trend-stat-row" role="row"><span role="rowheader"><IndexIdentity code={stat.code} /></span><span role="cell"><IndexChange value={stat.change} /></span><span class="number" role="cell">{indexNumber(stat.low)}</span><span class="number" role="cell">{indexNumber(stat.high)}</span></div>{/each}</div><p class="trend-stat-note">Low / high · chart index</p>{:else}<div class="hybrid-change-strip" aria-label="Full period changes">{#each lines as line}<span style:--series={palette[slots[line.code] ?? 0]}><i class="series-mark"></i><strong>{line.code}</strong><IndexChange value={line.points.at(-1)![1] - 100} /></span>{/each}</div>{/if}</div>
      {:else}<StrengthViews {view} {lines} {period} palette={lineColors} />{/if}
      {#if lines.length}<p class="hybrid-chart-note">{view === 'trend' ? 'Rebased' : 'Period'} · {indexDate(lines[0].points[0][0], true)}{view === 'trend' ? ' = 100' : ` – ${indexDate(lines[0].points.at(-1)![0], true)}`}</p>{/if}
    </section>
    <section class="hybrid-ledger" aria-label="Choose currencies to compare">
      <div class="hybrid-list-top"><h2>Compare</h2><span class="selection-count" aria-live="polite">{codes.length} / 8 selected</span></div>
      <div class="hybrid-list-controls"><div class="list-filter" role="group" aria-label="Currency list filter"><button aria-pressed={list === 'all'} onclick={() => list = 'all'}>All{market.summary ? ` ${market.summary.currencies.length}` : ''}</button><button aria-pressed={list === 'selected'} onclick={() => list = 'selected'}>Selected {codes.length}</button></div><label class="search"><IndexIcon name="search" /><input bind:this={search} bind:value={query} type="search" placeholder="Find a currency" aria-label="Find a currency" autocomplete="off" /></label></div>
      <p class="hybrid-list-hint" aria-live="polite">{codes.length >= 8 ? 'Remove one to add another.' : 'Select a row to compare.'}</p>
      <div class="hybrid-column-head"><span>Currency</span><button aria-label="What does the index mean?" onclick={event => show('info', event.currentTarget)}>Index <Icon name="info" /></button><button aria-label={`Sort by ${period} change`} aria-pressed={sorted} onclick={() => sorted = !sorted}>{period}<Icon name="down" /></button><span></span></div>
      <div class="hybrid-rows">{#each available as currency (currency.code)}{@const selected = codes.includes(currency.code)}<button class="hybrid-row" class:selected style:--series={selected ? palette[slots[currency.code] ?? 0] : 'var(--muted)'} aria-pressed={selected} disabled={!selected && codes.length >= 8 || selected && codes.length === 1} aria-label={`${selected ? 'Remove' : 'Add'} ${currency.code}, ${currency.name}, ${selected ? 'from' : 'to'} chart`} onclick={() => compare(currency.code)}><IndexIdentity code={currency.code} name={currency.name} /><span class="number">{indexNumber(currency.value)}</span><IndexChange value={currency.change} /><span class="row-check"><Icon name={selected ? 'check' : 'plus'} /></span></button>{:else}{#if !mounted || market.loading}<div class="index-list-loading"><LoadingIndicator label="Loading currencies" /></div>{:else}<p class="empty">{market.summary ? 'No matching currencies.' : 'Connect to load indices.'}</p>{/if}{/each}</div>
    </section>
  </div>

</main>
</div>
{#if dialog === 'info' || dialog === 'about'}
  {#await import('#lib/components/AboutPanel.svelte')}
    <Dialog title="Loading" {trigger} onclose={() => dialog = null}>{#snippet children()}<LoadingIndicator label="Loading About" />{/snippet}</Dialog>
  {:then { default: AboutPanel }}
    <AboutPanel initialPage={dialog === 'info' ? 'indices' : 'about'} indices={market.summary} {trigger} onclose={() => dialog = null} />
  {:catch}
    <Dialog title="About unavailable" {trigger} onclose={() => dialog = null}>{#snippet children()}<p>Reconnect and try again.</p>{/snippet}</Dialog>
  {/await}
{:else if dialog === 'preferences'}
  {#await import('#lib/components/panels.ts')}
    <Dialog title="Loading" {trigger} onclose={() => dialog = null}>{#snippet children()}<LoadingIndicator label="Loading preferences" />{/snippet}</Dialog>
  {:then { DevicePreferences }}<DevicePreferences {device} catalog={[...assetIdentities.values()]} {trigger} onclose={() => dialog = null} />
  {:catch}<Dialog title="Preferences unavailable" {trigger} onclose={() => dialog = null}>{#snippet children()}<p>Reconnect and try again.</p>{/snippet}</Dialog>{/await}
{/if}
