import { tr } from '../i18n/messages';
import type { ReactNode } from 'react';

/**
 * The one surface the application shows while it is not ready to show a board: waiting for the
 * first answer about the account (`useAuth`) and for the stored work to be read (`ScopedApp`).
 *
 * It is the application's own background at full size, so the page does not change colour
 * when the board replaces it, and the sentence appears only if the wait is long (the delay is in
 * the stylesheet). A normal start lasts a fraction of a second, and a line of text that
 * flashes for a few frames is worse than none; a slow one, on a poor network, is the case
 * where a person needs to be told that something is happening. The text is there for assistive
 * technology from the first moment — only its colour is withheld.
 */
export function OpeningGate(): ReactNode {
  return (
    <div className="app opening">
      <p role="status" className="opening__status">
        {tr('Открываем ваши задачи…')}
      </p>
    </div>
  );
}
