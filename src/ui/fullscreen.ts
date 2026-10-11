import { useCallback, useEffect, useState } from 'react';

export interface FullscreenControl {
  /** False where the browser has no Fullscreen API (or the page is not allowed to use it). */
  available: boolean;
  active: boolean;
  toggle: () => void;
}

/**
 * The browser's full screen for the whole page, for showing a drawing without the browser's
 * own chrome. The page element is the target, not the canvas, so that the columns, the
 * menus and the dialogs stay on screen. A refused request (a headless browser, a policy of
 * the embedding page) is swallowed on purpose: the teacher simply stays where they were, and
 * the control reflects `fullscreenElement`, not the request.
 */
export function useFullscreen(): FullscreenControl {
  const available = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [active, setActive] = useState(() => available && document.fullscreenElement != null);
  useEffect(() => {
    if (!available) return;
    const sync = () => setActive(document.fullscreenElement != null);
    sync();
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [available]);
  const toggle = useCallback(() => {
    if (!available) return;
    const result = document.fullscreenElement != null
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    // A rejected promise is a refusal of the browser, not an error of the application.
    void Promise.resolve(result).catch(() => undefined);
  }, [available]);
  return { available, active, toggle };
}
