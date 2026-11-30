<script lang="ts">
  import { flushSync, onMount, untrack } from 'svelte';
  import { dev } from '$app/env';
  import { convert, formatAmount, parseAmount, type Conversion } from '#lib/domain/conversion.ts';
  import { compactAge, conversionCadence, delayedRate, usdDatasetObservation } from '#lib/domain/rate-display.ts';
  import { observationTime } from '#lib/domain/rates.ts';
  import { fxWeekendClose } from '#lib/domain/stream.ts';
  import { Device } from '#lib/stores/device.svelte.ts';
  import { History } from '#lib/stores/history.svelte.ts';
  import { intradayDisplay } from '#lib/domain/history-view.ts';
  import { intradaySeries, withLatestIntraday, type HistoryRange, type HistorySeries } from '#lib/domain/history.ts';
  import HistoryChart from '#lib/components/HistoryChart.svelte';
  import Sparkline from '#lib/components/Sparkline.svelte';
  import { Market } from '#lib/stores/market.svelte.ts';
  import LoadingIndicator from '#lib/components/LoadingIndicator.svelte';
  import StartupScreen from '#lib/components/StartupScreen.svelte';
  import RateUpdateNotice from '#lib/components/RateUpdateNotice.svelte';
  import { scheduleOfflineInstall } from '#lib/storage/offline-install.ts';
  import SetupExtension from '#lib/components/SetupExtension.svelte';
  import Toolbar from '#lib/components/Toolbar.svelte';
  import BaseStack from '#lib/components/BaseStack.svelte';
  import { reorderCards } from '#lib/interactions/reorder.ts';
  import { floatingAdd } from '#lib/interactions/floating-add.ts';
  import CurrencyRow from '#lib/components/CurrencyRow.svelte';
  import CurrencyPicker from '#lib/components/CurrencyPicker.svelte';
  import Dialog from '#lib/components/Dialog.svelte';
  import AssetIdentity from '#lib/components/AssetIdentity.svelte';
  import RateDetails from '#lib/components/RateDetails.svelte';
  import Icon from '#lib/components/Icon.svelte';
  import './pocket.css';

  const market = new Market();
  const histories = new History();
  let chartTarget = $state<string | null>(null);
  let historyProvenance = $state.raw<HistorySeries>();
  let chartTrigger = $state<HTMLElement | null>(null);
  let chartRange = $state<HistoryRange>('7D');
  function chart(code: string, control: HTMLElement) { chartTarget = code; chartTrigger = control; chartRange = (previewSeries(code)?.range as HistoryRange | undefined) ?? device.previewRange; }
  const device = new Device(() => market.catalog);
  function previewSeries(code: string) {
    if (device.previewRange !== '24H') return histories.previewsBase === device.home && histories.previewsRange === device.previewRange ? histories.previews[code]?.series : undefined;
    return daySeries(code);
  }
  function daySeries(code: string) {
    return intradayDisplay(withLatestIntraday(histories.batch?.base === device.home ? intradaySeries(histories.batch, code, '24H') : undefined, market.snapshot, device.home, code, Date.now()),
      device.home, code, convert('1', device.home, code, market.catalog, market.snapshot).value, now);
  }
  const chartUsesPreviews = $derived(chartRange === (device.previewRange === '24H' ? '7D' : device.previewRange));
  const chartReference = $derived(chartUsesPreviews && histories.previewsBase === device.home && chartTarget ? histories.previews[chartTarget] : histories.reference);
  const chartSeries = $derived(chartTarget && chartRange === '24H' ? daySeries(chartTarget) : chartReference?.series.base === device.home && chartReference.series.target === chartTarget && chartReference.series.range === chartRange ? chartReference.series : undefined);
  let now = $state(Date.now());
  let hydrated = $state(false);
  let starting = $state(true);
  let offlineInstall = $state<ReturnType<typeof scheduleOfflineInstall>>();
  let panel = $state<'preferences' | 'replace' | 'picker' | 'calculator' | 'about' | null>(null);
  let trigger = $state<HTMLElement | null>(null);
  function openPicker(control: HTMLElement) {
    if (panel === 'picker') return;
    // Mount and focus inside the tap, before iOS's keyboard activation expires.
    flushSync(() => open('picker', control));
  }
  let calculatorCode = $state('GBP');
  function calculator(code: string, control: HTMLElement) { calculatorCode = code; open('calculator', control); }
  let replacement = $state('');
  let undo = $state<(() => void) | null>(null);
  let removed = $state('');
  let undoTimer: ReturnType<typeof setTimeout>;
  function remove(code: string) {
    const restore = device.removeComparison(code, home.result.value);
    if (!restore) return;
    clearTimeout(undoTimer); undo = restore; removed = code;
    undoTimer = setTimeout(() => undo = null, 10_000);
  }
  const invalid = $derived(device.raw.length > 0 && parseAmount(device.raw) === null);
  function row(code: string) {
    const asset = device.asset(code);
    const result = convert(device.raw, device.edited, code, market.catalog, market.snapshot);
    return { asset, result, value: code === device.edited ? device.raw : formatAmount(result.value, asset, code === device.home ? undefined : device.decimals) };
  }
  function rateIssue(result: Conversion): string | null {
    if (parseAmount(device.raw) === null) return null;
    if (result.value === null) return market.status === 'loading' ? null : 'Rate unavailable';
    if (!result.legs.length) return null;
    if (market.stream === 'offline') return 'Offline · saved rate';
    if (market.status === 'unavailable') return 'Update unavailable';
    return result.legs.some(leg => delayedRate(leg, now, market.catalog)) ? 'Rate delayed' : null;
  }
  const home = $derived(row(device.home));
  const canReset = $derived(device.needsReset(device.edited === device.home ? device.raw : home.result.value));
  const rows = $derived(device.codes.map(row));
  const usdObservation = $derived(usdDatasetObservation(market.snapshot, market.catalog));
  function cadence(code: string) {
    return conversionCadence(convert('1', device.home, code, market.catalog, market.snapshot), market.catalog, now,
      market.stream === 'offline' ? 'offline' : market.status === 'unavailable' ? 'unavailable' : 'online');
  }
  function rateWarning(code: string, from = device.edited) {
    if (code === 'USD') {
      const issue = rateIssue({ value: usdObservation ? 1 : null, legs: usdObservation ? [usdObservation] : [] });
      if (!issue) return null;
      const description = issue === 'Rate delayed' ? 'Exchange-rate data delayed' : issue;
      return { asset: device.asset(code), issue: usdObservation ? `${description} · ${compactAge(usdObservation, now)}` : description, quote: usdObservation };
    }
    // Fixed comparisons do not need market observations. Otherwise indicators
    // describe this currency's own quote, never the age of the other currency.
    if (code !== device.home && code !== from) {
      const comparison = convert('1', from, code, market.catalog, market.snapshot);
      if (comparison.value !== null && !comparison.legs.length) return null;
    }
    const result = convert('1', 'USD', code, market.catalog, market.snapshot);
    const issue = rateIssue(result);
    const detail = issue === 'Rate delayed'
      ? `Uses delayed ${result.legs.filter(leg => delayedRate(leg, now, market.catalog)).map(leg => leg.assetCode).join(' / ')} rate`
      : issue;
    return detail ? { asset: device.asset(code), issue: detail, quote: result.legs[0] } : null;
  }
  const rateWarnings = $derived([device.home, ...device.codes.filter(code => code !== device.home)].flatMap(code => {
    const warning = rateWarning(code);
    return warning ? [warning] : [];
  }));
  function displayedIssue(code: string) { return rateWarnings.find(entry => entry.asset.code === code)?.issue ?? null; }
  const marketClosed = $derived(market.confirmed && !!market.snapshot && fxWeekendClose(now) !== null
    && [device.home, ...device.codes].every(code => device.asset(code).type === 'fiat'));
  const stale = $derived([home, ...rows].some(({ result }) => result.legs.length > 0
    && now - Date.parse(observationTime(result.legs[0])) > 7 * 86_400_000));
  const status = $derived(market.stream === 'offline' ? 'Offline' : market.status === 'loading' ? 'Checking rates' : market.status === 'unavailable' ? 'Update unavailable'
    : market.stream === 'connected' ? 'Updates connected' : market.stream === 'retrying' ? 'Reconnecting' : 'Rates loaded');
  function open(next: typeof panel, control: HTMLElement) { trigger = control; panel = next; }
  function makeBase(code: string, control: HTMLElement) {
    if (!device.selectBase(code)) { replacement = code; open('replace', control); }
    else document.querySelector<HTMLElement>('.base-card')?.focus({ preventScroll: true });
  }
  $effect(() => { document.body.dataset.design = device.theme; });
  $effect(() => { if (hydrated && (market.backgroundReady || chartTarget)) void histories.loadPreviews(device.home, device.codes, now, market.catalog, device.previewRange === '24H' ? '7D' : device.previewRange); });
  $effect(() => { if (hydrated && (market.backgroundReady || chartTarget)) void histories.load(device.home, device.codes, now, market.catalog); });
  $effect(() => { if (hydrated && chartTarget && chartRange !== '24H' && !chartUsesPreviews) void histories.loadReference(device.home, chartTarget, chartRange, now); });
  $effect(() => { if (chartTarget === device.home || chartTarget && !device.codes.includes(chartTarget)) chartTarget = null; });
  $effect(() => {
    if (hydrated && market.backgroundReady && market.status !== 'loading' && !histories.loading && !histories.previewsLoading) offlineInstall?.ready();
  });
  $effect(() => {
    // Only restore the device/cache before revealing. Fonts, quotes and charts
    // finish independently while users type, scroll or change their currencies.
    if (starting && hydrated && (market.cacheReady || market.snapshot)) starting = false;
  });
  $effect(() => { market.receipt; untrack(() => now = Date.now()); });
  $effect(() => {
    const currency = market.initialCurrency;
    if (hydrated && currency !== undefined) untrack(() => device.applyInitialCurrency(currency));
  });
  onMount(() => {
    // Even blocked browser storage must not hold the interface closed.
    const startupDeadline = setTimeout(() => starting = false, 150);
    if (!dev && 'serviceWorker' in navigator) {
      offlineInstall = scheduleOfflineInstall(() => { market.storageIssue = 'Offline app installation failed. This visit can still convert.'; });
    }
    device.load();
    hydrated = true; const stopMarket = market.start();
    const timer = setInterval(() => { if (!document.hidden) now = Date.now(); }, 60_000);
    return () => { clearInterval(timer); clearTimeout(undoTimer); clearTimeout(startupDeadline); offlineInstall?.stop(); stopMarket(); };
  });
</script>
<svelte:head>
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="manifest" href="/manifest.webmanifest" />
  <title>Noat · {device.theme === 'signal' ? 'Signal' : 'Pocket'}</title>
  <meta name="theme-color" content={device.theme === 'signal' ? '#151c1a' : '#eef1f8'} />
  <meta name="description" content="Convert between currencies with Noat. Enter an amount in any currency and see when its rates were observed." />
</svelte:head>
<StartupScreen active={starting} />
<svelte:window onpointerdown={() => device.keepInitialSetup()} onkeydown={() => device.keepInitialSetup()} />
<div class="app-frame converter-frame" data-design={device.theme} inert={starting}>
  <SetupExtension {device} {market} ready={hydrated && !starting} canOpen={panel === null} amount={home.result.value} onbeforeopen={() => panel = null}>
    {#snippet children(extraMenu)}
  <Toolbar {extraMenu} {market} {marketClosed} hasWarnings={rateWarnings.length > 0 || !!market.snapshot && !market.confirmed} loading={market.status === 'loading'} {device} value={home.value} invalid={invalid && device.edited === device.home} theme={device.theme} {status} issue={displayedIssue(device.home)} onabout={control => open('about', control)} onpreferences={control => open('preferences', control)} oncalculator={control => calculator(device.home, control)}>
    {#snippet warnings()}<RateDetails entries={rateWarnings} {now} />{/snippet}
  </Toolbar>
    {/snippet}
  </SetupExtension>
<main class="shell" inert={starting} aria-hidden={starting} aria-busy={starting}>
  <h1 class="sr-only">Currency converter</h1>
  <div class="workspace"><section class="converter" aria-label="Currency converter">
    <BaseStack {device} value={home.value} issue={displayedIssue(device.home)} previewIssue={code => rateWarning(code, 'USD')?.issue ?? null} invalid={invalid && device.edited === device.home} onreset={canReset ? () => device.reset() : undefined} />
    {#if invalid}<p id="amount-error" class="notice" role="status">Enter a decimal amount.</p>{/if}
    {#if histories.storageIssue}<p class="notice" role="status">{histories.storageIssue}</p>{/if}
    {#if market.storageIssue}<p class="notice" role="status">{market.storageIssue}</p>{/if}
    {#if device.storageIssue}<p class="notice" role="status">{device.storageIssue}</p>{/if}
    {#if market.status === 'unavailable'}
      <div class="notice"><span role="status">{market.snapshot ? 'Update unavailable. Showing saved rates.' : 'Rates are unavailable.'}</span>
        <button onclick={() => market.refresh()}>Retry</button></div>
    {/if}
    {#if stale}<p class="notice stale" role="status">Some rates are over seven days old. Tap the refresh indicator for ages.</p>{/if}
    <button use:floatingAdd class="icon-button add-button" type="button" aria-label="Add currency" title="Add currency" aria-haspopup="dialog" aria-expanded={panel === 'picker'} onclick={event => openPicker(event.currentTarget)}><span class="add-button-face"><Icon name="plus" /></span></button>
    <div use:reorderCards={{ move: (code, before) => { const order = device.codes.filter(item => item !== code); const index = before ? order.indexOf(before) : order.length; order.splice(index < 0 ? order.length : index, 0, code); device.codes = order; }, save: () => device.save() }} id="watchlist" class="watchlist" role="region" aria-label="Currencies">
      {#each rows as { asset, value, result } (asset.code)}
        <CurrencyRow {asset} {value} issue={displayedIssue(asset.code)} same={asset.code === device.home}
          invalid={invalid && device.edited === asset.code}
          edit={(code, raw) => device.edit(code, raw)} onmakebase={makeBase} onremove={remove} oncalculator={calculator} onchart={chart}>
          {#snippet history(asset)}<Sparkline range={device.previewRange} code={asset.code} series={previewSeries(asset.code)} cadence={cadence(asset.code)} open={chart} />{/snippet}
        </CurrencyRow>
      {:else}<p class="empty-list">Add a currency to compare with your base.</p>{/each}
    </div>
  </section>
  {#if chartTarget}<HistoryChart onprovenance={series => historyProvenance = series} archivePending={chartRange !== '24H' && chartReference?.archive?.complete === false} baseAmount={parseAmount(home.value)} useAmount={device.chartUseAmount} onamounttoggle={() => { device.chartUseAmount = !device.chartUseAmount; device.save(); }} base={device.home} target={chartTarget} baseAsset={device.asset(device.home)} targetAsset={device.asset(chartTarget)} currentRate={convert('1', device.home, chartTarget, market.catalog, market.snapshot).value} series={chartSeries} loading={chartRange === '24H' ? histories.loading : chartUsesPreviews ? histories.previewsLoading : histories.referenceLoading}
    error={chartRange === '24H' ? histories.error : chartUsesPreviews ? histories.previewsError : histories.referenceError} range={chartRange} onrange={range => chartRange = range} onclose={() => chartTarget = null} trigger={chartTrigger} />{/if}
  </div>
  {#if market.snapshot?.dataKind === 'fixture'}<footer><span>Development fixture</span></footer>{/if}
</main>
</div>
{#if !starting}<RateUpdateNotice {market} warnings={rateWarnings.length > 0} raised={!!undo} notice={device.homeNotice} />{/if}
{#snippet panelStatus(failed = false)}
  <Dialog title={failed ? 'Unable to open' : 'Loading'} {trigger} onclose={() => panel = null}>
    {#snippet children()}
      {#if failed}<p class="helper">Reconnect and try opening this panel again.</p>
      {:else}<LoadingIndicator label="Loading panel" />{/if}
    {/snippet}
  </Dialog>
{/snippet}
{#if !starting}
{#if panel === 'about'}
  {#await import('#lib/components/AboutPanel.svelte')}
    {@render panelStatus()}
  {:then { default: AboutPanel }}
    <AboutPanel history={historyProvenance} {trigger} onclose={() => panel = null} />
  {:catch}
    {@render panelStatus(true)}
  {/await}
{:else if panel === 'calculator'}
  {#await import('#lib/components/panels.ts')}
    {@render panelStatus()}
  {:then { Calculator } }
  <Calculator asset={device.asset(calculatorCode)} {trigger} onapply={total => device.applyCalculation(calculatorCode, total)} onclose={() => panel = null} />
  {:catch}
    {@render panelStatus(true)}
  {/await}
{:else if panel === 'preferences'}
  {#await import('#lib/components/panels.ts')}
    {@render panelStatus()}
  {:then { DevicePreferences } }
  <DevicePreferences {device} catalog={market.catalog} {trigger} onclose={() => panel = null} />
  {:catch}
    {@render panelStatus(true)}
  {/await}
{:else if panel === 'picker'}
  <CurrencyPicker {device} catalog={market.catalog} {trigger} onremove={remove} onclose={() => panel = null} />
{:else if panel === 'replace'}
  <Dialog title="Replace a base currency" {trigger} onclose={() => panel = null}>
    {#snippet children(close)}
      <p class="helper">Your stack has five bases. Choose the one {replacement} will replace.</p>
      <div class="picker-results">{#each device.bases as code (code)}
        <button class="picker-item" aria-label={`Replace ${code} with ${replacement}`} onclick={() => { device.selectBase(replacement, code); close(); }}><AssetIdentity asset={device.asset(code)} /></button>
      {/each}</div>
      <div class="dialog-bottom"><button class="quiet-button" onclick={close}>Cancel</button></div>
    {/snippet}
  </Dialog>
{/if}

{/if}
{#if undo}<div class="undo-toast" role="status"><span>Removed {removed}</span><button aria-label="Undo removal" onclick={() => { undo?.(); undo = null; clearTimeout(undoTimer); }}>Undo</button></div>{/if}
