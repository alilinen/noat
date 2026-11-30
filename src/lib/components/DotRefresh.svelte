<script lang="ts">
  import { referenceFrames } from '#lib/motion/refresh-dot-frames.ts';
  import { referenceTicks } from '#lib/motion/refresh-dot-tick.ts';
  let { progress, finish, reduced }: { progress: number; finish: number | null; reduced: boolean } = $props();
  const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
  const completedAt = 190 / 30;
  const shrinkAt = completedAt + 1;
  const after = $derived((finish ?? 0) / 1000);
  const frame = $derived(finish === null || reduced ? 0 : Math.min(190, Math.round(after * 30)));
  const tickFrame = $derived(Math.min(referenceTicks.length - 1, Math.round(Math.min(after, completedAt) * 30)));
  const endSize = $derived(1 + .125 * smooth((after - 5.83) / (completedAt - 5.83)));
  const size = $derived(reduced ? 1 : finish === null ? .25 + .75 * progress : endSize - (endSize - .25) * smooth((after - shrinkAt) / .32));
  const tick = $derived(finish === null ? '' : reduced ? referenceTicks[190] : referenceTicks[tickFrame]);
  const opacity = $derived(finish === null ? 0 : reduced ? 1 : 1 - smooth((after - shrinkAt - .16) / .16));
</script>
<svg viewBox="-50 -50 200 200" aria-hidden="true" class="dot-animation">
  <g transform={`translate(50 50) scale(${size}) translate(-50 -50)`}>
    <path d={referenceFrames[frame]} />
    <path class="tick" d={tick} {opacity} />
  </g>
</svg>
<style>
  .dot-animation { display: block; width: 47.05882px; height: 47.05882px; fill: currentColor; pointer-events: none; }
  .tick { fill: var(--on-accent); stroke: var(--on-accent); stroke-width: 1.5; stroke-linejoin: round; transform: translate(50px,50px) scale(1.65) translate(-50px,-50px); }
</style>
