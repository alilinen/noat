/** Freeze the page behind a picker, including when the iOS keyboard is open. */
export function lockPageScroll() {
  const root = document.documentElement;
  const body = document.body;
  const x = window.scrollX, y = window.scrollY;
  const scrollbar = window.innerWidth - root.clientWidth;
  const properties = ['position', 'top', 'left', 'width', 'overflow'] as const;
  const previous = properties.map(property => [property, body.style.getPropertyValue(property), body.style.getPropertyPriority(property)] as const);
  const rootOverflow = root.style.getPropertyValue('overflow');
  const rootPriority = root.style.getPropertyPriority('overflow');
  let locked = true;

  // overflow:hidden alone still lets iOS pan the document with a software
  // keyboard open. Fix the body at its current position without shifting it.
  Object.assign(body.style, { position: 'fixed', top: `${-y}px`, left: `${-x}px`, width: `calc(100% - ${scrollbar}px)`, overflow: 'hidden' });
  root.style.setProperty('overflow', 'hidden');

  return () => {
    if (!locked) return;
    locked = false;
    for (const [property, value, priority] of previous) {
      if (value) body.style.setProperty(property, value, priority);
      else body.style.removeProperty(property);
    }
    if (rootOverflow) root.style.setProperty('overflow', rootOverflow, rootPriority);
    else root.style.removeProperty('overflow');
    window.scrollTo({ left: x, top: y, behavior: 'instant' });
  };
}
