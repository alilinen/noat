import { compactTime } from '#lib/domain/history-view.ts';
import { historySegments, type HistorySeries } from '#lib/domain/history.ts';
import { TimeSeriesPlot } from './time-series-plot';
export { TimeSeriesPlot };
export const chartNumber = (value: number) => value >= 100 ? value.toFixed(2) : value >= 1 ? value.toFixed(4) : value >= .01 ? value.toFixed(5) : value.toPrecision(4);

export function renderHistory(chart: TimeSeriesPlot, element: HTMLElement, series: HistorySeries | undefined, base: string, target: string, amount: number | null = 1) {
  const domain = JSON.stringify([[base, target].sort(), series?.range, ...(series?.range === '24H' ? [] : [series?.points[0]?.time, series?.points.at(-1)?.time])]);
  const css = getComputedStyle(element), color = (name: string) => css.getPropertyValue(name).trim();
  const segments = historySegments(series?.points ?? [], series?.range === '24H');
  const values = segments.flatMap(segment => segment.flatMap(point => point.value === null ? [] : [point.value]));
  const min = values.length ? Math.min(...values) : 0, max = values.length ? Math.max(...values) : 1;
  const padding = (max - min) * .26 || Math.abs(min) * .001 || .001;
  const first = series?.points[0] ? Date.parse(series.points[0].time) : Date.now() - 86400000;
  const last = series?.points.at(-1) ? Date.parse(series.points.at(-1)!.time) : first + 86400000;
  const date = (time: number) => {
    if (series?.range === '24H') return new Date(time).toISOString().slice(11, 16);
    const visible = chart.getOption().dataZoom[0];
    return visible.endValue - visible.startValue > 370 * 86400000 ? new Date(time).getUTCFullYear().toString()
      : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(time);
  };
  chart.update({ domain, x: [first, Math.max(first + 1000, last)], y: [min - padding, max + padding], preserveTimes: series?.range === '24H',
    margins: { left: 9, right: 64, top: 13, bottom: 32 }, ink: color('--muted'), grid: color('--line'), accent: color('--chart'),
    tooltipBackground: color('--ink'), tooltipColor: color('--bg'), xLabel: date, yLabel: chartNumber,
    tooltip: (time, values) => series?.latestRateFallback ? `Latest available rate\n${chartNumber(values[0].value)} ${target}`
      : `${amount === null ? '—' : amount.toLocaleString('en-GB', { maximumSignificantDigits: 15 })} ${base} = ${chartNumber(values[0].value)} ${target}\n${compactTime(series?.range === '24H' ? time : new Date(time).toISOString().slice(0, 10))}`,
    lines: segments.map(segment => ({ points: segment.map(point => [Date.parse(point.time), point.value]),
      color: color('--chart'), width: 2, fill: color('--chart') + '11', endpoint: series?.range !== '24H' && !series?.latestRateFallback }))
  });
}
export function createHistoryChart(element: HTMLElement) { return new TimeSeriesPlot(element); }
export function selectionMode(chart: TimeSeriesPlot, select: boolean) { chart.selectionMode(select); }
export function setSelection(chart: TimeSeriesPlot, bounds: [number, number] | null) { chart.setSelection(bounds); }
