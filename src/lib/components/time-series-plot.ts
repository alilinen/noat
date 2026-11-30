import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import './time-series-plot.css';

export type PlotLine = { label?: string; points: [number, number | null][]; color: string; width?: number; fill?: string; dash?: number[]; endpoint?: boolean };
export type PlotModel = {
  domain: string; x: [number, number]; y: [number, number]; lines: PlotLine[];
  margins: { left: number; right: number; top: number; bottom: number };
  ink: string; grid: string; accent: string; tooltipBackground: string; tooltipColor: string;
  xLabel: (time: number) => string; yLabel: (value: number) => string;
  tooltip: (time: number, values: { label: string; value: number }[]) => string;
  zoom?: { start: number; end: number }; preserveTimes?: boolean; reveal?: boolean;
};
type PlotEvent = 'datazoom' | 'brush' | 'brushEnd';
type Zoom = { start: number; end: number; startValue: number; endValue: number };
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** uPlot adapter for the accessible chart panels. Boundary times
 * are milliseconds; uPlot's aligned data uses seconds internally. */
export class TimeSeriesPlot {
  private plot?: uPlot;
  private model?: PlotModel;
  private signature = '';
  private listeners = new Map<PlotEvent, ((event: unknown) => void)[]>();
  private selection: [number, number] | null = null;
  private selecting = true;
  private pointers = new Map<number, number>();
  private dragStart: number | null = null;
  private pinched = false;
  private pinch?: { distance: number; anchor: number; span: number };
  private tooltip: HTMLDivElement;
  private teardown?: () => void;
  constructor(private element: HTMLElement) {
    this.tooltip = document.createElement('div'); this.tooltip.className = 'noat-plot-tooltip';
    this.tooltip.hidden = true; this.tooltip.setAttribute('aria-hidden', 'true');
  }
  on(event: PlotEvent, listener: (event: unknown) => void) { this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]); }
  private emit(event: PlotEvent, value: unknown = {}) { this.listeners.get(event)?.forEach(listener => listener(value)); }
  getWidth() { return this.element.clientWidth; }
  getHeight() { return this.element.clientHeight; }
  private get box() {
    const b = this.plot?.bbox, ratio = window.devicePixelRatio || 1;
    return b ? { left: b.left / ratio, top: b.top / ratio, width: b.width / ratio, height: b.height / ratio }
      : { left: 0, top: 0, width: this.getWidth(), height: this.getHeight() };
  }
  convertToPixel(_axis: unknown, time: number) { return (this.plot?.valToPos(time / 1000, 'x') ?? NaN) + this.box.left; }
  convertFromPixel(_axis: unknown, x: number) { return (this.plot?.posToVal(x - this.box.left, 'x') ?? NaN) * 1000; }
  getOption(): { dataZoom: Zoom[] } {
    const domain = this.model?.x ?? [0, 1], span = domain[1] - domain[0] || 1;
    const min = (this.plot?.scales.x.min ?? domain[0] / 1000) * 1000, max = (this.plot?.scales.x.max ?? domain[1] / 1000) * 1000;
    return { dataZoom: [{ start: (min - domain[0]) / span * 100, end: (max - domain[0]) / span * 100, startValue: min, endValue: max }] };
  }
  dispatchAction(action: { type: string; start?: number; end?: number }) {
    if (action.type === 'hideTip') this.hideTooltip();
    if (action.type === 'dataZoom' && this.model) {
      const [min, max] = this.model.x;
      this.zoomTo(min + (max - min) * (action.start ?? 0) / 100, min + (max - min) * (action.end ?? 100) / 100);
    }
  }
  selectionMode(enabled: boolean) { this.selecting = enabled; }
  setSelection(bounds: [number, number] | null) { this.selection = bounds; this.drawSelection(); }
  private drawSelection() {
    if (!this.plot) return;
    const box = this.box;
    const left = this.selection ? clamp(this.convertToPixel(null, this.selection[0]) - box.left, 0, box.width) : 0;
    const right = this.selection ? clamp(this.convertToPixel(null, this.selection[1]) - box.left, 0, box.width) : 0;
    this.plot.setSelect({ left, top: 0, width: Math.max(0, right - left), height: box.height }, false);
    const rectangle = this.plot.root.querySelector<HTMLElement>('.u-select');
    if (rectangle) rectangle.style.display = this.selection && right > left ? '' : 'none';
  }
  private zoomTo(min: number, max: number) {
    if (!this.model || !this.plot) return;
    const [first, last] = this.model.x, fullSpan = last - first;
    const span = clamp(max - min, fullSpan / 1000, fullSpan); min = clamp(min, first, last - span);
    this.plot.setScale('x', { min: min / 1000, max: (min + span) / 1000 });
    // Emit after uPlot's batched scale/layout commit, so handle positions agree.
    queueMicrotask(() => { if (this.plot) { this.drawSelection(); this.emit('datazoom'); } });
    this.hideTooltip();
  }
  update(model: PlotModel) {
    const previous = this.model, old = this.getOption().dataZoom[0], sameDomain = previous?.domain === model.domain;
    this.model = model;
    const [first, last] = model.x, zoom = model.zoom ?? (sameDomain ? old : { start: 0, end: 100 });
    let min = first + (last - first) * zoom.start / 100, max = first + (last - first) * zoom.end / 100;
    if (sameDomain && model.preserveTimes && (old.start > 0 || old.end < 100)) { min = old.startValue; max = old.endValue; }
    min = clamp(min, first, last); max = clamp(max, min + Math.max(1, (last - first) / 1000), last);
    if (!(max > min)) { min = first; max = last; }
    const times = [...new Set(model.lines.flatMap(line => line.points.map(point => point[0] / 1000)))].sort((a, b) => a - b);
    if (!times.length) times.push(first / 1000, last / 1000);
    const data: uPlot.AlignedData = [times, ...model.lines.map(line => {
      const values = new Map(line.points.map(([time, value]) => [time / 1000, value]));
      return times.map(time => values.get(time) ?? null);
    })];
    const signature = JSON.stringify([model.domain, model.margins, model.ink, model.grid, model.accent,
      model.lines.map(line => [line.label, line.color, line.width, line.fill, line.dash, line.endpoint])]);
    if (!this.plot || signature !== this.signature) {
      this.teardown?.(); this.plot?.destroy(); this.plot = undefined;
      const m = model.margins;
      const options: uPlot.Options = {
        width: Math.max(1, this.getWidth()), height: Math.max(1, this.getHeight()), class: 'noat-time-series',
        tzDate: timestamp => uPlot.tzDate(new Date(timestamp * 1000), 'UTC'),
        padding: [m.top, 0, 0, m.left], legend: { show: false },
        scales: { x: { time: true, auto: false, min: min / 1000, max: max / 1000 }, y: { auto: false, min: model.y[0], max: model.y[1] } },
        cursor: { x: true, y: false, drag: { x: false, y: false, setScale: false }, points: { show: false } },
        axes: [
          { size: m.bottom, gap: 12, space: (_u, _axis, _min, _max, size) => Math.max(65, size / 4), stroke: model.ink,
            font: '10px "DM Sans", sans-serif', ticks: { show: false }, border: { show: false }, grid: { show: false },
            values: (u, splits) => splits.map(value => {
              const label = this.model!.xLabel(value * 1000), x = u.valToPos(value, 'x') + m.left;
              u.ctx.save(); u.ctx.font = '10px "DM Sans", sans-serif';
              const half = u.ctx.measureText(label).width / 2; u.ctx.restore();
              return x - half < 1 || x + half > u.width - 1 ? '' : label;
            }) },
          { side: 1, size: m.right, gap: 10, space: (_u, _axis, _min, _max, size) => Math.max(35, size / 4), stroke: model.ink,
            font: '10px "DM Sans", sans-serif', ticks: { show: false }, border: { show: false }, grid: { stroke: model.grid, width: 1 },
            splits: (u, _axis, min, max, increment) => {
              // Keep the scale bounds visible, as in the original chart. Replace
              // nearby interior ticks so the boundary labels cannot overlap.
              const gap = (max - min) * 18 / Math.max(1, u.height - m.top - m.bottom);
              const ticks = [min], first = Math.ceil(min / increment) * increment;
              const count = Math.min(100, Math.ceil((max - first) / increment));
              for (let i = 0; i < count; i++) {
                const value = Number((first + i * increment).toPrecision(14));
                if (value - min > gap && max - value > gap) ticks.push(value);
              }
              return [...ticks, max];
            },
            values: (_u, splits) => splits.map(value => this.model!.yLabel(value)) }
        ],
        series: [{}, ...model.lines.map((line, index): uPlot.Series => ({
          label: line.label ?? '', stroke: line.color, width: line.width ?? 2, fill: line.fill, fillTo: () => this.model!.y[0],
          dash: line.dash, spanGaps: line.label === '', pxAlign: false,
          points: { show: !!line.endpoint, size: 6, width: 0, fill: line.color, filter: () => {
            if (!line.endpoint) return null;
            const column = this.plot?.data[index + 1] ?? data[index + 1];
            const last = column.findLastIndex(value => value !== null && value !== undefined);
            return last < 0 ? [] : [last];
          } }
        }))], hooks: { setCursor: [plot => this.showTooltip(plot)] }
      };
      this.plot = new uPlot(options, data, this.element); this.plot.root.appendChild(this.tooltip);
      this.plot.root.style.setProperty('--plot-accent', model.accent);
      this.tooltip.style.background = model.tooltipBackground; this.tooltip.style.color = model.tooltipColor;
      this.bindInteractions(this.plot); this.signature = signature;
      if (model.reveal && !matchMedia('(prefers-reduced-motion: reduce)').matches && previous?.domain !== model.domain) {
        this.plot.root.querySelector('canvas')?.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 380, easing: 'cubic-bezier(.22,.61,.36,1)' });
      }
    } else {
      this.plot.batch(() => {
        this.plot!.setData(data, false); this.plot!.setScale('x', { min: min / 1000, max: max / 1000 });
        this.plot!.setScale('y', { min: model.y[0], max: model.y[1] });
      });
    }
    this.drawSelection(); this.hideTooltip();
  }
  private hideTooltip() { this.tooltip.hidden = true; this.plot?.setCursor({ left: -10, top: -10 }, false); }
  private showTooltip(plot: uPlot) {
    const index = plot.cursor.idx;
    if (index == null || this.pointers.size || plot.cursor.left! < 0 || !this.model) { this.tooltip.hidden = true; return; }
    const values = this.model.lines.flatMap((line, i) => {
      const value = plot.data[i + 1]?.[index];
      return value == null || line.label === '' ? [] : [{ label: line.label ?? '', value }];
    });
    const content = values.length ? this.model.tooltip(plot.data[0][index] * 1000, values) : '';
    this.tooltip.textContent = content; this.tooltip.hidden = !content;
    const box = this.box, width = this.tooltip.offsetWidth, height = this.tooltip.offsetHeight;
    this.tooltip.style.left = `${clamp(box.left + (plot.cursor.left ?? 0) + 12, 0, this.getWidth() - width)}px`;
    this.tooltip.style.top = `${clamp(box.top + (plot.cursor.top ?? 0) - height - 12, 0, this.getHeight() - height)}px`;
  }
  private bindInteractions(plot: uPlot) {
    // Preserve the canvas hit target and the existing accessible wrapper/handles.
    const target = plot.root.querySelector('canvas')!;
    const position = (event: PointerEvent | WheelEvent) => event.clientX - this.element.getBoundingClientRect().left;
    const time = (x: number) => clamp(this.convertFromPixel(null, x), this.model!.x[0], this.model!.x[1]);
    const brush = (bounds: [number, number] | null, commit: boolean) => {
      this.setSelection(bounds); this.emit(commit ? 'brushEnd' : 'brush', { areas: bounds ? [{ coordRange: bounds }] : [] });
    };
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !this.model) return;
      const x = position(event), b = this.box;
      if (x < b.left || x > b.left + b.width) return;
      event.preventDefault(); target.setPointerCapture(event.pointerId); this.pointers.set(event.pointerId, x); this.hideTooltip();
      if (this.pointers.size === 1) { this.dragStart = x; this.pinched = false; }
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()], current = this.getOption().dataZoom[0];
        this.pinched = true;
        this.pinch = { distance: Math.max(1, Math.abs(b - a)), anchor: time((a + b) / 2), span: current.endValue - current.startValue };
      }
    };
    const move = (event: PointerEvent) => {
      const x = position(event), box = this.box;
      if (this.pointers.has(event.pointerId)) {
        this.pointers.set(event.pointerId, x); event.preventDefault();
        if (this.pointers.size > 1 && this.pinch) {
          const [a, b] = [...this.pointers.values()];
          const span = this.pinch.span * Math.sqrt(this.pinch.distance / Math.max(1, Math.abs(b - a)));
          const fraction = clamp(((a + b) / 2 - box.left) / box.width, 0, 1);
          this.zoomTo(this.pinch.anchor - span * fraction, this.pinch.anchor + span * (1 - fraction));
        } else if (this.selecting && !this.pinched && this.dragStart !== null && Math.abs(x - this.dragStart) > 3) {
          brush([time(this.dragStart), time(x)].sort((a, b) => a - b) as [number, number], false);
        }
      } else if (event.pointerType !== 'touch') {
        plot.setCursor({ left: x - box.left, top: event.clientY - this.element.getBoundingClientRect().top - box.top });
      }
    };
    const end = (event: PointerEvent) => {
      if (!this.pointers.has(event.pointerId)) return;
      this.pointers.delete(event.pointerId);
      if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
      if (!this.pointers.size) {
        if (event.type === 'pointerup' && this.selecting && !this.pinched && this.dragStart !== null) {
          const x = position(event);
          brush(Math.abs(x - this.dragStart) > 3 ? [time(this.dragStart), time(x)].sort((a, b) => a - b) as [number, number] : null, true);
        }
        this.dragStart = null; this.pinch = undefined; this.pinched = false; this.hideTooltip();
      }
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const current = this.getOption().dataZoom[0], span = current.endValue - current.startValue;
      const anchor = time(position(event)), fraction = (anchor - current.startValue) / span;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.getHeight() : 1);
      const next = span * Math.exp(clamp(delta, -600, 600) * .0015);
      this.zoomTo(anchor - next * fraction, anchor + next * (1 - fraction));
    };
    const leave = () => { if (!this.pointers.size) this.hideTooltip(); };
    target.addEventListener('pointerdown', down); target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
    target.addEventListener('lostpointercapture', end); target.addEventListener('pointerleave', leave); target.addEventListener('wheel', wheel, { passive: false });
    this.teardown = () => {
      target.removeEventListener('pointerdown', down); target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end); target.removeEventListener('pointercancel', end);
      target.removeEventListener('lostpointercapture', end); target.removeEventListener('pointerleave', leave); target.removeEventListener('wheel', wheel);
      this.pointers.clear(); this.dragStart = null; this.pinch = undefined; this.pinched = false;
    };
  }
  resize() { this.plot?.setSize({ width: Math.max(1, this.getWidth()), height: Math.max(1, this.getHeight()) }); this.drawSelection(); }
  dispose() { this.teardown?.(); this.plot?.destroy(); this.plot = undefined; this.tooltip.remove(); this.listeners.clear(); }
}
