import { Component, type CSSProperties, type ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import { readTheme, ROOMS } from './theme';

/**
 * What a failure of the page leaves on the screen. A presentation holds no work to rescue, so this
 * is only a sentence and two ways on, in plain markup that cannot fail the way the page just did,
 * with a room of its own: the page that held the room is gone.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const theme = readTheme();
    return (
      <main className={`present present--${theme}`} style={ROOMS[theme] as CSSProperties}>
        <div className="present__notice">
          <h1 className="present__notice-title">{tr('Презентация остановилась из-за ошибки')}</h1>
          <p className="present__notice-text">
            {tr(
              'Перезагрузите страницу. Если ошибка повторится, значит, этот браузер не может показать презентацию. Рабочая область не затронута.',
            )}
          </p>
          <div className="present__notice-actions">
            <button type="button" className="present__button present__button--next" onClick={() => location.reload()}>
              {tr('Перезагрузить')}
            </button>
            {/* Leaving the route reloads the page (`src/main.tsx`). */}
            <a className="present__button" href="#">
              {tr('В рабочую область')}
            </a>
          </div>
        </div>
      </main>
    );
  }
}
