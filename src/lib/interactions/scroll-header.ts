const shortNumber = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });

export function badgeAmount(raw: string) {
  const value = Number(raw);
  if (!raw.trim() || !Number.isFinite(value)) return '—';
  const plain = String(value);
  if (plain.length <= 6) return plain;
  if (Math.abs(value) < .01) return value.toExponential(0);
  return shortNumber.format(value);
}

export function dockProgress(scrollY: number, { end, travel, canDock }: {end: number; travel: number; canDock: boolean}) {
  return canDock ? Math.max(0, Math.min(1, (scrollY - end + travel) / travel)) : 0;
}

export function bindScrollHeader(header: HTMLElement, slot: HTMLElement, stepBase: (step: number) => void) {
  const brand = header.querySelector<HTMLElement>('.header-brand')!;
  const toolbar = header.querySelector<HTMLElement>('.header-end')!;
  const seat = header.querySelector<HTMLElement>('.coin-seat')!;
  const badge = seat.querySelector<HTMLButtonElement>('button')!;
  const number = badge.querySelector<HTMLElement>('.badge-number')!;
  const editor = header.querySelector<HTMLElement>('.compact-base')!;
  const field = editor.querySelector<HTMLInputElement>('input')!;
  const arrows = editor.querySelector<HTMLElement>('.base-arrows')!;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let geometry: ReturnType<typeof measure>, needsMeasure = true, frame = 0, lastFrame = 0, progress: number | undefined;
  const controller = new AbortController();
  const signal = controller.signal;
  let lastScroll = window.scrollY;

  function expand(open: boolean) {
    if (open === !editor.inert) return;
    const restoreFocus = !open && editor.contains(document.activeElement);
    brand.inert = open;
    toolbar.inert = open;
    editor.inert = !open;
    badge.setAttribute('aria-expanded', String(open));
    if (open) {
      lastScroll = window.scrollY;
      // Resolve visibility before focus: reduced motion can otherwise leave focus on body.
      editor.getBoundingClientRect();
      field.focus({ preventScroll: true });
      field.setSelectionRange(0, field.value.length);
    } else {
      if (restoreFocus) badge.focus({ preventScroll: true });
      remeasure();
    }
  }
  badge.onclick = () => expand(true);
  badge.onblur = () => badge.classList.remove('focus-from-scroll');
  editor.querySelector<HTMLButtonElement>('.compact-close')!.onclick = () => expand(false);
  arrows.onclick = event => {
    const button = (event.target as Element).closest<HTMLElement>('[data-step]');
    if (button) stepBase(Number(button.dataset.step));
  };
  header.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !editor.inert) {
      const controls = [...editor.querySelectorAll<HTMLElement>('input, button')].filter(control => !control.closest('[hidden]'));
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const next = controls[index + (event.shiftKey ? -1 : 1)];
      // Native focus scrolling can pan the document beneath a sticky toolbar.
      if (index >= 0 && next) { event.preventDefault(); next.focus({ preventScroll: true }); }
    }
    if (event.key === 'Escape' && !editor.inert) {
      event.preventDefault();
      expand(false);
    }
  }, { signal });

  slot.addEventListener('focusout', () => slot.querySelector('.base-card')?.classList.remove('focus-from-scroll'), { signal });
  window.addEventListener('keydown', () => { badge.classList.remove('focus-from-scroll'); slot.querySelector('.base-card')?.classList.remove('focus-from-scroll'); }, { signal });
  function measure() {
    const input = slot.querySelector<HTMLInputElement>('.base-paper input')!;
    const base = slot.getBoundingClientRect();
    const source = input.getBoundingClientRect();
    const coin = seat.getBoundingClientRect();
    const height = header.offsetHeight;
    const travel = Math.min(112, Math.max(64, base.height * .7));
    const end = Math.floor(window.scrollY + base.bottom - height);
    const page = document.scrollingElement!;
    const font = parseFloat(getComputedStyle(input).fontSize);
    const digits = Math.min(source.width / 2, 4 + font * .27 * Math.min(5, input.value.length || 1));
    return {
      end,
      canDock: page.scrollHeight - page.clientHeight >= end,
      travel,
      dx: source.left + digits - (coin.left + coin.width / 2),
      dy: source.top + source.height / 2 - base.bottom + height + travel - (coin.top + coin.height / 2)
    };
  }
  function paint(time: number) {
    frame = 0;
    // Editing changes amounts and may resize the keyboard's visual viewport.
    // Keep the docked header stable until an explicit dismissal gesture.
    if (!editor.inert) return;
    const remeasure = needsMeasure;
    if (needsMeasure) { geometry = measure(); needsMeasure = false; }
    const { dx, dy } = geometry;
    const target = dockProgress(window.scrollY, geometry);
    const docked = target === 1;
    const wanted = reducedMotion.matches ? Number(docked) : target;
    if (docked && badge.inert) {
      badge.inert = false;
      if (slot.contains(document.activeElement)) {
        badge.classList.add('focus-from-scroll');
        badge.focus({ preventScroll: true });
      }
    } else if (!docked && !badge.inert) {
      expand(false);
      if (document.activeElement === badge) { const card = slot.querySelector<HTMLElement>('.base-card')!; card.classList.add('focus-from-scroll'); card.focus({ preventScroll: true }); }
      badge.inert = true;
    }
    if (!remeasure && progress === wanted) return;
    // A wheel notch can cross the entire card in one frame. Let the amount finish that journey.
    const elapsed = lastFrame ? time - lastFrame : 16;
    progress = progress === undefined || reducedMotion.matches || Math.abs(wanted - progress) < .003
      ? wanted : progress + (wanted - progress) * (1 - Math.exp(-elapsed / 42));
    const remaining = 1 - progress * progress * (3 - 2 * progress);
    badge.style.transform = `translate3d(${dx * remaining}px,${dy * remaining}px,0) scale(${1 + remaining * .55})`;
    badge.style.opacity = String(Math.min(1, progress * 3));
    seat.style.setProperty('--mark-opacity', String(Math.min(1, (1 - progress) * 3)));
    slot.style.setProperty('--figure-opacity', String(Math.max(0, 1 - progress * 3)));
    lastFrame = progress === wanted ? 0 : time;
    if (progress !== wanted) schedule();
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function remeasure() { needsMeasure = true; schedule(); }
  function closeOnScroll() {
    expand(false);
    badge.classList.toggle('focus-from-scroll', document.activeElement === badge);
  }
  window.addEventListener('scroll', () => {
    if (window.scrollY === lastScroll) return;
    if (!editor.inert) {
      window.scrollTo({ top: lastScroll, behavior: 'instant' });
      return;
    }
    lastScroll = window.scrollY;
    schedule();
  }, { passive: true, signal });
  // At the end of the list a vertical gesture can have no scroll event.
  function dismissOnPan(dx: number, dy: number) {
    if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) >= 4) closeOnScroll();
  }
  window.addEventListener('wheel', event => {
    if (!event.ctrlKey && !(event.target as Element).closest?.('dialog')) dismissOnPan(event.deltaX, event.deltaY);
  }, { passive: true, signal });
  let touch: Touch | null;
  window.addEventListener('touchstart', event => {
    const canDismiss = !editor.inert || document.activeElement === badge;
    touch = canDismiss && event.touches.length === 1 && !(event.target as Element).closest?.('dialog, input') ? event.touches[0] : null;
  }, { passive: true, signal });
  window.addEventListener('touchmove', event => {
    if (touch && event.touches.length === 1) dismissOnPan(event.touches[0].clientX - touch.clientX, event.touches[0].clientY - touch.clientY);
  }, { passive: true, signal });
  const resize = new ResizeObserver(remeasure);
  resize.observe(slot);
  resize.observe(header);
  resize.observe(header.parentElement!);
  window.addEventListener('resize', remeasure, { signal });
  document.fonts.ready.then(() => { if (!signal.aborted) remeasure(); });
  reducedMotion.addEventListener('change', remeasure, { signal });

  return {
    update(asset: {code: string; name: string}, value: string, invalid: boolean, baseCount: number) {
      field.dataset.amount = asset.code;
      field.setAttribute('aria-label', 'Compact base amount in ' + asset.name);
      badge.querySelector('.badge-code')!.textContent = asset.code;
      if (field.value !== value) field.value = value;
      field.setAttribute('aria-invalid', String(invalid));
      arrows.hidden = baseCount < 2;
      const text = invalid ? '—' : badgeAmount(value);
      number.textContent = text;
      number.style.setProperty('--chars', String(text.length));
      const label = `Edit base amount, ${asset.code}${value ? ' ' + value : ''}`;
      badge.setAttribute('aria-label', label);
      badge.title = label;
      remeasure();
    },
    destroy() {
      controller.abort(); resize.disconnect(); cancelAnimationFrame(frame);
      badge.onclick = badge.onblur = arrows.onclick = null;
      editor.querySelector<HTMLButtonElement>('.compact-close')!.onclick = null;
      slot.style.removeProperty('--figure-opacity');
    },
    focusTarget() { return badge.inert ? null : editor.inert ? badge : field; }
  };
}
