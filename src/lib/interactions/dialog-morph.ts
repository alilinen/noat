/** Morph an empty surface; the native dialog and its text never change scale. */
export function dialogMorph(dialog: HTMLDialogElement, content: HTMLElement, surface: HTMLElement, trigger: HTMLElement) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const resting = getComputedStyle(dialog);
  const panel = { backgroundColor: resting.backgroundColor, boxShadow: resting.boxShadow };
  const radius = parseFloat(resting.borderTopLeftRadius);
  let origin: DOMRect;
  let shape: Animation | undefined, contents: Animation | undefined;
  let run = 0, resizeFrame = 0, disposed = false, closing = false;

  function rebase() {
    origin = dialog.getBoundingClientRect();
    Object.assign(surface.style, {
      left: `${origin.left}px`, top: `${origin.top}px`, width: `${origin.width}px`, height: `${origin.height}px`
    });
  }
  function rectangle(rect: DOMRect, round: number, paint: { backgroundColor: string; boxShadow: string }): Keyframe {
    return {
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      borderRadius: `${round}px`, ...paint
    };
  }
  function panelShape() { return rectangle(dialog.getBoundingClientRect(), radius, panel); }
  function buttonShape(): Keyframe | null {
    if (!trigger.isConnected) return null;
    const face = trigger.querySelector<HTMLElement>('.add-button-face') ?? trigger;
    const rect = face.getBoundingClientRect(), paint = getComputedStyle(face);
    if (!rect.width || !rect.height || rect.bottom < 0 || rect.top > innerHeight) return null;
    return rectangle(rect, rect.width / 2, { backgroundColor: paint.backgroundColor, boxShadow: paint.boxShadow });
  }
  function currentShape(): Keyframe {
    const current = getComputedStyle(surface);
    return { left: current.left, top: current.top, width: current.width, height: current.height,
      borderRadius: current.borderRadius, backgroundColor: current.backgroundColor, boxShadow: current.boxShadow };
  }
  function stop() {
    run++;
    cancelAnimationFrame(resizeFrame); resizeFrame = 0;
    shape?.cancel(); contents?.cancel();
    shape = contents = undefined;
    dialog.classList.remove('morphing');
  }
  function finishClose() {
    stop();
    trigger.removeAttribute('data-morphing');
    if (dialog.open) dialog.close();
  }
  function animateShape(from: Keyframe, to: Keyframe, duration: number, retarget = false) {
    const sequence = ++run;
    shape?.cancel();
    dialog.classList.add('morphing');
    shape = surface.animate([from, to], {
      duration, easing: retarget ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.4,0,.2,1)', fill: 'both'
    });
    // Keep the surface in place until the independent text fade has also finished.
    void Promise.all([shape.finished, contents?.finished]).then(() => {
      if (disposed || sequence !== run) return;
      if (closing) finishClose(); else stop();
    }).catch(() => { /* Interruption, resize and unmount intentionally cancel animations. */ });
  }
  function close() {
    if (closing || disposed) return;
    closing = true;
    const opacity = getComputedStyle(content).opacity;
    // Reuse the moving surface on interruption; otherwise begin at the current,
    // possibly filtered, dialog size. Never reset it to its original list height.
    if (!shape) rebase();
    const from = shape ? currentShape() : panelShape();
    stop();
    const destination = buttonShape();
    if (motion.matches || !destination) { finishClose(); return; }
    trigger.setAttribute('data-morphing', '');
    dialog.classList.add('morph-closing');
    contents = content.animate([{ opacity }, { opacity: 0 }], { duration: 80, easing: 'ease-out', fill: 'both' });
    animateShape(from, destination, 300);
  }
  function resize() {
    if (!shape || resizeFrame || disposed) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      if (!shape || disposed) return;
      if (motion.matches) { if (closing) finishClose(); else stop(); return; }
      const from = currentShape(), destination = closing ? buttonShape() : panelShape();
      if (!destination) { finishClose(); return; }
      // The fixed surface stays at its last on-screen position while the native
      // dialog reflows, then smoothly catches up to the new destination.
      animateShape(from, destination, 180, true);
    });
  }
  let bounds = dialog.getBoundingClientRect();
  const observer = new ResizeObserver(() => {
    const next = dialog.getBoundingClientRect();
    if (next.width !== bounds.width || next.height !== bounds.height || next.left !== bounds.left || next.top !== bounds.top) resize();
    bounds = next;
  });
  observer.observe(dialog);
  window.addEventListener('resize', resize, { signal: events.signal });
  window.visualViewport?.addEventListener('resize', resize, { signal: events.signal });
  motion.addEventListener('change', resize, { signal: events.signal });

  rebase();
  const source = buttonShape();
  if (!motion.matches && source) {
    trigger.setAttribute('data-morphing', '');
    contents = content.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 160, delay: 230, easing: 'ease-out', fill: 'both'
    });
    animateShape(source, panelShape(), 400);
  }
  return {
    close,
    destroy() {
      disposed = true;
      stop(); observer.disconnect(); events.abort();
      trigger.removeAttribute('data-morphing');
    }
  };
}
