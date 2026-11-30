type Gesture = {
  surface: HTMLElement; source: string; base: boolean; width: number; open: boolean; reveal: number; exit: number;
  face: HTMLElement; threshold: number; travel: number; horizontal: boolean; settling: boolean;
  offset: number; pointerId?: number; x: number; y: number;
};
let wheelQuietUntil = 0;
// Native scrolling keeps the pointer until a clearly horizontal gesture wins.
export function dragAxis(dx: number, dy: number) {
  if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx)) return 'vertical';
  if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.3) return 'horizontal';
  return null;
}

export function swipeDistance(width: number, isBase: boolean) {
  return isBase ? Math.min(78, Math.max(46, width * .18))
                : Math.min(96, Math.max(58, width * .26));
}

export function bindSwipes(root: HTMLElement, { commit, closeOptions }: {
  commit: (surface: HTMLElement, direction: 'left' | 'right', focus: boolean) => void;
  closeOptions: () => void;
}) {
  let active: Gesture | null = null;
  let wheelTimer: ReturnType<typeof setTimeout> | undefined;
  let suppressClickUntil = 0;

  const controller = new AbortController();
  const signal = controller.signal;
  function start(surface: HTMLElement | null, source: string) {
    if (!surface || surface.dataset.depth === '0') return null;
    const base = surface.dataset.swipe === 'base';
    const width = surface.clientWidth;
    const open = surface.classList.contains('options-open');
    active = {
      surface, source, base, width, open, reveal: surface.querySelector<HTMLElement>('.options-tray')?.offsetWidth ?? 0, exit: width + (base ? 24 : 0),
      face: surface.querySelector<HTMLElement>(base ? '.base-paper' : '.currency-face')!,
      threshold: swipeDistance(width, base), travel: 0, horizontal: false, settling: false, offset: 0, x: 0, y: 0
    };
    return active;
  }

  function clear(g: Gesture, handoff = false) {
    clearTimeout(wheelTimer);
    wheelTimer = undefined;
    active = null;
    if (handoff) g.surface.classList.add('swipe-reset');
    g.surface.classList.remove('sliding', 'tracking', 'wheeling', 'committing', 'returning', 'toward-remove', 'toward-options', 'release-ready');
    for (const name of ['--drag', '--tilt', '--lift', '--release-time']) g.surface.style.removeProperty(name);
    if (handoff) {
      // The revealed card is already in place. Reset reused layers without a second entrance.
      g.surface.getBoundingClientRect();
      g.surface.classList.remove('swipe-reset');
    }
    if (g.pointerId !== undefined && g.surface.hasPointerCapture(g.pointerId)) g.surface.releasePointerCapture(g.pointerId);
  }

  function position(g: Gesture, offset: number) {
    g.offset = offset;
    g.surface.style.setProperty('--drag', offset + 'px');
    if (!g.base) return;
    const fraction = Math.max(-1, Math.min(1, offset / g.width));
    g.surface.style.setProperty('--tilt', (fraction * 3) + 'deg');
    g.surface.style.setProperty('--lift', String(Math.min(1, Math.abs(fraction) * 1.6)));
  }

  function track(g: Gesture, dx: number) {
    if (g.surface.dataset.swipe === 'remove-only') {
      dx = Math.min(0, dx);
      if (dx === 0 && !g.horizontal) return;
    }
    if (!g.horizontal && g.pointerId !== undefined) g.surface.setPointerCapture(g.pointerId);
    g.horizontal = true;
    g.travel = dx;
    g.surface.classList.add('sliding', 'tracking');
    g.surface.classList.toggle('wheeling', g.source === 'wheel');
    g.surface.classList.toggle('release-ready', Math.abs(dx) >= g.threshold);
    if (g.base) {
      g.surface.classList.toggle('returning', dx > 0);
      position(g, Math.max(-g.exit, Math.min(g.exit, dx)));
    } else {
      g.surface.classList.toggle('toward-remove', !g.open && dx < 0);
      g.surface.classList.toggle('toward-options', g.open || dx > 0);
      position(g, Math.max(g.open ? 0 : -g.exit, Math.min(g.reveal, (g.open ? g.reveal : 0) + dx)));
    }
  }

  async function settle(g: Gesture, cancelled = false, focus = false) {
    if (g.settling) return;
    if (!g.horizontal || !g.surface.isConnected) { clear(g); return; }
    g.settling = true;
    clearTimeout(wheelTimer);
    const left = g.travel < 0;
    const accepted = !cancelled && Math.abs(g.travel) >= g.threshold && (!g.open || left);
    const fullSlide = accepted && !g.open && (g.base || left);
    if (g.source === 'wheel') wheelQuietUntil = performance.now() + 240;

    // Resolve the last tracked position before starting the release transition.
    const face = g.surface.classList.contains('returning') ? g.surface.querySelector<HTMLElement>('.return-paper')! : g.face;
    face.getBoundingClientRect();
    g.surface.classList.remove('tracking', 'wheeling');
    g.surface.classList.toggle('committing', fullSlide);
    let end = g.open ? g.reveal : 0;
    if (fullSlide) {
      end = left ? -g.exit : g.exit;
      const remaining = Math.min(1, Math.abs(end - g.offset) / g.exit);
      g.surface.style.setProperty('--release-time', Math.round(250 * remaining) + 'ms');
    } else if (accepted) end = g.open ? 0 : g.reveal;
    position(g, end);
    await Promise.allSettled(face.getAnimations().map(animation => animation.finished));
    if (active !== g) return;
    if (g.surface.isConnected && accepted) {
      if (g.open) closeOptions();
      else commit(g.surface, left ? 'left' : 'right', focus);
    }
    clear(g, accepted && g.base);
  }

  root.addEventListener('noat-reorder', () => { if (active) clear(active); }, { signal });

  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClickUntil = 0;
    if (active && !active.surface.isConnected) clear(active);
    if (active) return;
    const surface = (event.target as Element).closest<HTMLElement>('[data-swipe]');
    const open = root.querySelector('.options-open');
    if (open && open !== surface) closeOptions();
    if (!surface || (event.target as Element).closest('a, select') || ((event.target as Element).matches('input') && document.activeElement === event.target)) return;
    const g = start(surface, 'pointer');
    if (g) Object.assign(g, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
  }, { signal });

  root.addEventListener('pointermove', event => {
    const g = active;
    if (!g || g.pointerId !== event.pointerId || g.settling) return;
    const dx = event.clientX - g.x;
    if (!g.horizontal) {
      const axis = dragAxis(dx, event.clientY - g.y);
      if (axis === 'vertical') { clear(g); return; }
      if (!axis) return;
    }
    track(g, dx);
  }, { signal });
  window.addEventListener('pointerup', event => {
    const g = active;
    if (!g || g.pointerId !== event.pointerId || g.settling) return;
    if (g.horizontal) {
      track(g, event.clientX - g.x);
      suppressClickUntil = performance.now() + 340;
    }
    settle(g);
  }, { signal });
  root.addEventListener('pointercancel', event => {
    if (active?.pointerId === event.pointerId) settle(active, true);
  }, { signal });
  root.addEventListener('lostpointercapture', event => {
    // A touch can transfer implicit capture from a child to its card.
    if (active?.pointerId === event.pointerId && event.target === active.surface) settle(active, true);
  }, { signal });
  window.addEventListener('blur', () => { if (active) clear(active); }, { signal });
  root.addEventListener('click', event => {
    if (event.detail > 0 && performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true, signal });

  root.addEventListener('wheel', event => {
    if (event.ctrlKey || !event.deltaX || Math.abs(event.deltaX) <= Math.abs(event.deltaY) * 1.4) return;
    if (active && !active.surface.isConnected) clear(active);
    if (active && active.source !== 'wheel') return;
    const surface = active?.surface ?? (event.target as Element).closest<HTMLElement>('[data-swipe]');
    if (!surface || surface.dataset.depth === '0') return;
    event.preventDefault();
    if (performance.now() < wheelQuietUntil || active?.settling) {
      wheelQuietUntil = performance.now() + 240;
      return;
    }
    if (!active && !surface.classList.contains('options-open')) closeOptions();
    const g = active ?? start(surface, 'wheel')!;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? g.width : 1;
    const delta = -event.deltaX * unit;
    const previousOffset = g.offset;
    track(g, g.travel + delta);
    // A mouse can keep sending momentum long after the card has stopped travelling.
    const tail = Math.abs(g.travel) >= g.threshold && Math.sign(delta) === Math.sign(g.travel)
      && (Math.abs(delta) <= 3 || g.offset === previousOffset);
    if (!wheelTimer || !tail) {
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => settle(g), 80);
    }
  }, { passive: false, signal });

  function turnBase(step: number, focus = false) {
    if (active) return;
    const g = start(root.querySelector<HTMLElement>('[data-swipe="base"]'), 'button');
    if (!g) return;
    track(g, -step * 2);
    g.travel = -step * g.threshold;
    void settle(g, false, focus);
  }
  return { turnBase, destroy() { controller.abort(); clearTimeout(wheelTimer); if (active) clear(active); } };
}
