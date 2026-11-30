/** Quiet the visible face during a scroll without moving or shrinking its tap target. */
export function floatingAdd(button: HTMLButtonElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  let settle: ReturnType<typeof setTimeout> | undefined;
  function rest() {
    clearTimeout(settle);
    button.classList.remove('scrolling');
  }
  function scroll() {
    if (motion.matches || button.hasAttribute('data-morphing') || button.matches(':hover, :focus-visible')) return;
    button.classList.add('scrolling');
    clearTimeout(settle);
    settle = setTimeout(rest, 180);
  }
  window.addEventListener('scroll', scroll, { passive: true, signal: events.signal });
  for (const event of ['pointerenter', 'pointerdown', 'focus']) button.addEventListener(event, rest, { signal: events.signal });
  motion.addEventListener('change', rest, { signal: events.signal });
  return { destroy() { rest(); events.abort(); } };
}
