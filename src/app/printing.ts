/**
 * Whether the page is being printed right now, for any print — the class-variants sheets, the
 * browser's own menu, a PDF export.
 *
 * While printing, the page is laid out at the paper's width (about 800 px). A layout reaction to the
 * viewport size (`matchMedia('(max-width: 1400px)')` and the like) then sees a narrow window that is not
 * there: it would close the columns and keep them closed after the dialog is gone. Such a reaction
 * asks `isPrinting()` and leaves the state alone; `watchPrinting` tells the end so it can look at the
 * real window again.
 *
 * Two witnesses are read together because browsers differ in what they say and in what order:
 * `beforeprint`/`afterprint` (not every engine's PDF export sends them) and `matchMedia('print')`
 * (not every engine flips it before the width queries are re-evaluated).
 */

let announced = false;
let watchers = 0;

/** True between `beforeprint` and `afterprint`, and while the page matches the print medium. */
export function isPrinting(): boolean {
  if (announced) return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('print').matches;
}

/**
 * Calls `onEnd` after every print. The listeners live only while somebody watches, and `announced`
 * is reset when the last watcher leaves, so a print interrupted by an unmount cannot stick.
 */
export function watchPrinting(onEnd: () => void): () => void {
  const before = () => {
    announced = true;
  };
  const after = () => {
    announced = false;
    onEnd();
  };
  const medium = window.matchMedia('print');
  // The medium leaving print also ends it, for engines that never send `afterprint`.
  const mediumChanged = (event: MediaQueryListEvent) => {
    if (!event.matches && !announced) onEnd();
  };
  window.addEventListener('beforeprint', before);
  window.addEventListener('afterprint', after);
  medium.addEventListener('change', mediumChanged);
  watchers += 1;
  return () => {
    window.removeEventListener('beforeprint', before);
    window.removeEventListener('afterprint', after);
    medium.removeEventListener('change', mediumChanged);
    watchers -= 1;
    if (watchers === 0) announced = false;
  };
}
