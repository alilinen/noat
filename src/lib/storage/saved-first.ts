// Give saved data a chance to render before starting background requests.
// Storage that is blocked, and tabs that cannot paint, must not stop online use.
export async function showSavedFirst(restore: Promise<unknown>) {
  let timeout: ReturnType<typeof setTimeout>;
  await Promise.race([restore, new Promise<void>(resolve => timeout = setTimeout(resolve, 150))])
    .finally(() => clearTimeout(timeout));
  if (document.hidden) return;
  await new Promise<void>(resolve => {
    let frame: number;
    const finish = () => { cancelAnimationFrame(frame); clearTimeout(deadline); resolve(); };
    const deadline = setTimeout(finish, 100);
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(finish); });
  });
}
