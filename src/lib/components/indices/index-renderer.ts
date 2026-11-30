import { createHistoryChart, selectionMode, setSelection, type TimeSeriesPlot } from '../history-renderer';
import { indexDate, indexNumber, pointTime, signedIndex, type IndexLine } from '#lib/domain/index-charts.ts';
import type { IndexPeriod } from '#lib/domain/indices.ts';
export { createHistoryChart, selectionMode, setSelection };

export function renderIndexChart(chart: TimeSeriesPlot, element: HTMLElement, lines: IndexLine[], palette: string[], period: IndexPeriod, zoom: { start: number; end: number }) {
  const css = getComputedStyle(element), color = (name: string) => css.getPropertyValue(name).trim();
  const values = lines.flatMap(line => line.points.map(point => point[1]));
  const min = Math.min(...values), max = Math.max(...values), padding = (max - min || 1) * .13;
  const first = pointTime(lines[0].points[0][0]), last = pointTime(lines[0].points.at(-1)![0]);
  chart.update({ domain: `indices:${period}:${first}:${last}`, x: [first, last], y: [min - padding, max + padding], zoom, reveal: true,
    margins: { left: 6, right: 48, top: 18, bottom: 28 }, ink: color('--muted'), grid: color('--line'), accent: color('--accent'),
    tooltipBackground: color('--surface'), tooltipColor: color('--ink'), yLabel: indexNumber,
    xLabel: time => period === '5Y' ? new Date(time).getUTCFullYear().toString() : indexDate(time),
    tooltip: (time, values) => `${indexDate(time, true)}\n${values.map(item => `${item.label}   ${indexNumber(item.value)}   ${signedIndex(item.value - 100)}%`).join('\n')}`,
    lines: [...lines.map((line, i) => ({ label: line.code, points: line.points.map(([date, value]): [number, number] => [pointTime(date), value]), color: palette[i], width: 2.2 })),
      { label: '', points: [[first, 100], [last, 100]], color: color('--muted'), width: 1, dash: [4, 4] }]
  });
}
