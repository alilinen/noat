/** Keep iOS keyboard-open swipes in the picker, even when WebKit routes them to the page. */
export function containPickerTouchScroll(dialog: HTMLDialogElement) {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const viewport = window.visualViewport;
  if (!ios || !viewport) return () => {};

  const events = new AbortController(), signal = events.signal;
  const initialHeight = viewport.height;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, suppressClickUntil = 0;
  let finger: { id: number; x: number; y: number; lastY: number; time: number;
    velocity: number; dragging: boolean; list: HTMLElement | null } | undefined;
  const keyboardOpen = () => dialog.open && viewport.scale === 1
    && Math.max(initialHeight, innerHeight) - viewport.height > 120
    && !!dialog.querySelector('input[type="search"]:focus');
  const stopMomentum = () => { cancelAnimationFrame(frame); frame = 0; };
  const moveList = (list: HTMLElement, distance: number) => {
    const before = list.scrollTop;
    list.scrollTop = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, before + distance));
    return list.scrollTop - before;
  };
  function coast(list: HTMLElement, velocity: number) {
    if (reduced.matches || Math.abs(velocity) < .05) return;
    let previous = performance.now();
    const step = (now: number) => {
      frame = 0;
      if (!keyboardOpen() || !list.isConnected) return;
      const elapsed = Math.min(now - previous, 32);
      previous = now;
      const decay = Math.exp(-elapsed / 240);
      const moved = moveList(list, velocity * 240 * (1 - decay));
      velocity *= decay;
      if (Math.abs(moved) > .1 && Math.abs(velocity) > .02) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }
  document.addEventListener('touchstart', event => {
    stopMomentum(); finger = undefined; suppressClickUntil = 0;
    if (!keyboardOpen() || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    // Let the browser handle caret movement, selection handles and pinch zoom.
    if (event.target.closest('input, textarea, [contenteditable]')) return;
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed && selection.containsNode(event.target, true)) return;
    const list = event.target.closest<HTMLElement>('.picker-results');
    const point = event.touches[0];
    finger = { id: point.identifier, x: point.clientX, y: point.clientY, lastY: point.clientY,
      time: event.timeStamp, velocity: 0, dragging: false, list: list && dialog.contains(list) ? list : null };
  }, { passive: true, capture: true, signal });
  document.addEventListener('touchmove', event => {
    if (!finger) return;
    if (event.touches.length !== 1 || !keyboardOpen()) { finger = undefined; return; }
    const point = Array.from(event.touches).find(point => point.identifier === finger!.id);
    if (!point || !event.cancelable) return;
    if (!finger.dragging && Math.hypot(point.clientX - finger.x, point.clientY - finger.y) < 5) return;
    // Fixed body + overscroll containment do not stop iOS's first-focus viewport
    // pan. Own this gesture before its native default action can move the page.
    event.preventDefault();
    const distance = finger.lastY - point.clientY;
    const elapsed = Math.max(8, event.timeStamp - finger.time);
    const moved = finger.list ? moveList(finger.list, distance) : 0;
    finger.velocity = Math.max(-3, Math.min(3, moved / elapsed));
    finger.lastY = point.clientY; finger.time = event.timeStamp; finger.dragging = true;
  }, { passive: false, capture: true, signal });
  document.addEventListener('touchend', event => {
    const ended = finger;
    finger = undefined;
    if (!ended?.dragging) return;
    suppressClickUntil = performance.now() + 400;
    if (ended.list && event.touches.length === 0 && event.timeStamp - ended.time < 80) coast(ended.list, ended.velocity);
  }, { passive: true, capture: true, signal });
  document.addEventListener('touchcancel', () => { finger = undefined; stopMomentum(); }, { passive: true, capture: true, signal });
  dialog.addEventListener('click', event => {
    if (event.detail && performance.now() < suppressClickUntil && (event.target as Element).closest('.picker-results')) {
      event.preventDefault(); event.stopImmediatePropagation(); suppressClickUntil = 0;
    }
  }, { capture: true, signal });
  for (const type of ['input', 'focusout', 'wheel', 'keydown']) dialog.addEventListener(type, stopMomentum, { passive: true, signal });
  viewport.addEventListener('resize', stopMomentum, { passive: true, signal });
  return () => { stopMomentum(); finger = undefined; events.abort(); };
}
