import { tick } from 'svelte';

/** Long-hold sorting shares the surface with quick horizontal swipe actions. */
export function reorderCards(root: HTMLElement, options: { move: (code: string, before: string | null) => void; save: () => void; itemSelector?: string; handle?: string }) {
  const abort = new AbortController(), signal = abort.signal;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let source: HTMLElement | null = null, ghost: HTMLElement | null = null;
  let x = 0, y = 0, dx = 0, dy = 0, pointer = -1, active = false, settling = false, changing = false;
  let quietUntil = 0, frame = 0, startLeft = 0, ghostWidth = 0;
  let originalOrder: string[] = [];
  const cards = () => [...root.querySelectorAll<HTMLElement>(options.itemSelector ?? '.currency-item')];
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function cancelPending() { clearTimeout(pending); pending = undefined; }
  function cleanup() {
    cancelPending(); cancelAnimationFrame(frame);
    source?.classList.remove('reorder-source'); ghost?.remove();
    root.classList.remove('reordering'); document.body.classList.remove('card-dragging');
    source = ghost = null; active = settling = false;
  }
  function begin() {
    if (!source || source.classList.contains('sliding')) { cleanup(); return; }
    source.dispatchEvent(new Event('noat-reorder'));
    const box = source.getBoundingClientRect();
    originalOrder = cards().map(card => card.dataset.code!);
    ghost = source.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('id'); ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
    ghost.classList.add('reorder-ghost');
    Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', width: `${box.width}px`, height: `${box.height}px`, margin: '0' });
    (root.closest('dialog') ?? document.body).appendChild(ghost);
    startLeft = box.left; ghostWidth = box.width;
    dx = x - box.left; dy = y - box.top;
    source.classList.add('reorder-source'); root.classList.add('reordering'); document.body.classList.add('card-dragging');
    active = true;
    try { root.setPointerCapture(pointer); } catch { /* Touch events also drive sorting. */ }
    render();
  }
  function render() {
    if (!active || settling || !ghost) return;
    const left = options.handle || document.body.dataset.design === 'signal' ? startLeft : Math.max(8, Math.min(innerWidth - ghostWidth - 8, x - dx));
    ghost.style.transform = `translate3d(${left}px, ${y - dy}px, 0) scale(1.025)`;
    const scroll = root.closest('dialog');
    const bounds = scroll?.getBoundingClientRect();
    const speed = y < (bounds?.top ?? 0) + 70 ? -10 : y > (bounds?.bottom ?? innerHeight) - 70 ? 10 : 0;
    if (speed) { if (scroll) scroll.scrollTop += speed; else window.scrollBy(0, speed); }
    void shift();
    frame = requestAnimationFrame(render);
  }
  async function shift() {
    if (changing || !source) return;
    const all = cards(), target = all.find(card => { const r = card.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
    if (!target || target === source) return;
    changing = true;
    const from = all.indexOf(source), to = all.indexOf(target);
    const before = to > from ? all[to + 1]?.dataset.code ?? null : target.dataset.code!;
    const positions = new Map(all.map(card => [card, card.getBoundingClientRect()]));
    options.move(source.dataset.code!, before);
    await tick();
    if (!reduced()) for (const card of all) {
      if (card === source) continue;
      const old = positions.get(card)!, next = card.getBoundingClientRect();
      card.getAnimations().forEach(animation => animation.cancel());
      card.animate([{ transform: `translate(${old.left - next.left}px, ${old.top - next.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.16,1,.3,1)' });
    }
    // Avoid oscillation while surrounding cards move into the new slots.
    setTimeout(() => changing = false, 180);
  }
  async function finish(cancel = false) {
    cancelPending();
    if (!active || settling) { if (!active) source = null; return; }
    settling = true; cancelAnimationFrame(frame); quietUntil = performance.now() + 400;
    if (cancel) {
      for (let i = originalOrder.length - 1; i >= 0; i--) options.move(originalOrder[i], originalOrder[i + 1] ?? null);
      await tick();
    }
    const box = source?.getBoundingClientRect();
    if (ghost && box && !reduced()) {
      await ghost.animate([{ transform: ghost.style.transform }, { transform: `translate3d(${box.left}px, ${box.top}px, 0) scale(1)` }], { duration: 180, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    }
    options.save(); cleanup();
  }
  root.addEventListener('pointerdown', event => {
    if (settling || active || event.button !== 0 || !event.isPrimary) return;
    const target = event.target as Element;
    if (options.handle ? !target.closest(options.handle) : target.closest('input, button, a, .options-open')) return;
    source = target.closest<HTMLElement>(options.itemSelector ?? '.currency-item');
    if (!source) return;
    x = event.clientX; y = event.clientY; pointer = event.pointerId;
    if (options.handle) { event.preventDefault(); begin(); }
    else pending = setTimeout(begin, 420);
  }, { capture: true, signal });
  root.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer) return;
    if (active) { x = event.clientX; y = event.clientY; event.preventDefault(); event.stopImmediatePropagation(); }
    else if (Math.hypot(event.clientX - x, event.clientY - y) > 8) cancelPending();
  }, { capture: true, signal });
  window.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer) return;
    if (active) { event.preventDefault(); event.stopImmediatePropagation(); }
    void finish();
  }, { capture: true, signal });
  root.addEventListener('pointercancel', () => { cancelPending(); /* A long-held touch continues through touchmove below. */ }, { signal });
  root.addEventListener('touchmove', event => {
    if (!active) return;
    if (event.touches.length !== 1) { void finish(true); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    x = event.touches[0].clientX; y = event.touches[0].clientY;
  }, { capture: true, passive: false, signal });
  root.addEventListener('touchend', () => { void finish(); }, { signal });
  root.addEventListener('touchcancel', () => { void finish(true); }, { signal });
  root.addEventListener('click', event => { if (active || performance.now() < quietUntil) { event.preventDefault(); event.stopImmediatePropagation(); } }, { capture: true, signal });
  root.addEventListener('contextmenu', event => { if (source || active) event.preventDefault(); }, { signal });
  window.addEventListener('keydown', event => { if (active && event.key === 'Escape') { event.preventDefault(); void finish(true); } }, { signal });
  window.addEventListener('blur', () => { void finish(true); }, { signal });
  return { update(next: typeof options) { options = next; }, destroy() { abort.abort(); cleanup(); } };
}
