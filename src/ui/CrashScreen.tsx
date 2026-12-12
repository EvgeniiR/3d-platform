import { describeError, DEVELOPER_ADDRESS, developerMailto } from '../app/crashMessage';
import { tr } from '../i18n/messages';
import { trRich } from './trRich';
import { Component, type ReactNode, useState } from 'react';
import { crashRepeats, recordCrash, requestCleanStart, sessionStore } from '../app/crashRecovery';
import { shownWork, type ShownWork } from '../app/lastGoodWork';
import { downloadJson } from '../app/persist';
import './crashScreen.css';

/**
 * What the crash screen is shown with, taken once, at the moment of the crash.
 *
 * The boundary reads the last shown work while the failed tree is still standing: tearing
 * it down runs the workspace's own cleanup, which withdraws that work. A cleanup that
 * throws on the way down reaches this boundary as a second error; the first one is the
 * one the teacher met, so it is the one kept — hence a module-level capture rather than
 * boundary state, which a second `getDerivedStateFromError` would overwrite.
 */
interface Crash {
  error: string;
  work: ShownWork | null;
  repeated: boolean;
}

let caught: Crash | null = null;

function capture(error: unknown): Crash {
  caught ??= {
    error: describeError(error),
    work: shownWork(),
    repeated: crashRepeats(sessionStore(), Date.now()),
  };
  return caught;
}

/**
 * The page's last line of defence: a render that throws replaces the page with the crash
 * screen instead of a blank one. Errors in event handlers and promises never unmount the
 * page, so they do not come here. Nothing reloads by itself — the teacher decides.
 */
export class CrashBoundary extends Component<{ children: ReactNode; board: () => boolean }, { crash: Crash | null }> {
  state: { crash: Crash | null } = { crash: null };

  static getDerivedStateFromError(error: unknown): { crash: Crash } {
    return { crash: capture(error) };
  }

  componentDidCatch(): void {
    recordCrash(sessionStore(), Date.now());
  }

  render(): ReactNode {
    const { crash } = this.state;
    return crash ? <CrashScreen crash={crash} board={this.props.board} /> : this.props.children;
  }
}

type Action = 'reload' | 'download' | 'clean' | 'write';

function onBoard(board: () => boolean): boolean {
  try {
    return board();
  } catch {
    return true;
  }
}

/**
 * Deliberately plain: no store, no shared controls, nothing that could fail the way the
 * page just did. Every action catches its own failure and answers in place.
 */
function CrashScreen({ crash, board }: { crash: Crash; board: () => boolean }): ReactNode {
  const [canClean] = useState(() => onBoard(board));
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [cleanFailed, setCleanFailed] = useState(false);
  const work = crash.work;
  // Work that may be missing from the draft is taken out first: a reload or a clean board
  // would both leave it behind. Otherwise a failure that came back after a reload points at
  // the draft itself, and reloading it again would only repeat it.
  const primary: Action = work && !work.stored ? 'download' : crash.repeated && canClean ? 'clean' : 'reload';

  const reload = (): void => {
    try {
      location.reload();
    } catch {
      // Nothing left to try from here; the browser's own reload still works.
    }
  };
  const download = (): void => {
    try {
      if (!work) return;
      const file = work.file();
      downloadJson(file.document, file.title);
      setDownloadFailed(false);
    } catch {
      setDownloadFailed(true);
    }
  };
  const startClean = (): void => {
    if (!requestCleanStart(sessionStore())) {
      setCleanFailed(true);
      return;
    }
    try {
      // A link in the address would put the same document back on the clean board.
      history.replaceState(null, '', `${location.pathname}${location.search}`);
    } catch {
      // The reload below still asks for a clean board; only an incoming link survives it.
    }
    reload();
  };

  let mail = '';
  try {
    mail = developerMailto(crash.error, import.meta.env.VITE_BUILD_ID);
  } catch {
    mail = '';
  }

  const button = (action: Action, label: string, onClick: () => void): ReactNode => (
    <button
      type="button"
      className={`btn crash__button${primary === action ? ' btn--primary' : ''}`}
      onClick={onClick}
      autoFocus={primary === action}
    >
      {label}
    </button>
  );

  const actions: Record<Action, ReactNode> = {
    reload: (
      <div key="reload" className="crash__action">
        {button('reload', tr('Перезагрузить страницу'), reload)}
      </div>
    ),
    download: work ? (
      <div key="download" className="crash__action">
        {button('download', tr('Скачать работу файлом'), download)}
        {downloadFailed ? (
          <p className="crash__hint crash__hint--problem" role="alert">
            {tr('Файл собрать не удалось.')}
          </p>
        ) : null}
      </div>
    ) : null,
    clean: canClean ? (
      <div key="clean" className="crash__action">
        {button('clean', tr('Начать с чистой доски'), startClean)}
        {cleanFailed ? (
          <p className="crash__hint crash__hint--problem" role="alert">
            {tr('Браузер не дал подготовить чистую доску: запись для этой страницы запрещена.')}
          </p>
        ) : (
          <p className="crash__hint">
            {tr('Текущая работа переместится в «Библиотека» → «Мои задачи» → «Недавние замены», оттуда её можно открыть.')}
          </p>
        )}
      </div>
    ) : null,
    write: mail ? (
      <div key="write" className="crash__action">
        <a className="btn crash__button" href={mail}>
          {tr('Написать разработчику')}
        </a>
        {/* Many school computers have no mail program, and there the link does nothing. */}
        <p className="crash__hint">
          {trRich(
            'Откроется письмо только с текстом ошибки и номером версии площадки. Если почтовая программа не настроена, напишите на {{0}} и приложите текст из «Подробностей».',
            [<span className="crash__address">{DEVELOPER_ADDRESS}</span>],
          )}
        </p>
      </div>
    ) : null,
  };
  const order: Action[] = [primary, ...(['reload', 'download', 'clean', 'write'] as const).filter((action) => action !== primary)];

  return (
    <main className="crash" aria-labelledby="crash-title">
      <div className="crash__card">
        <h1 id="crash-title" className="crash__title">
          {tr('Площадка столкнулась с ошибкой')}
        </h1>
        <p className="crash__lead">
          {!crash.repeated
            ? primary === 'reload'
              ? tr('Страница перестала отвечать. Перезагрузите её, чтобы продолжить.')
              : // The work line below asks for the file first; the lead must not say otherwise.
                tr('Страница перестала отвечать.')
            : canClean
              ? tr('Ошибка повторилась после перезагрузки. Похоже, её вызывает сама работа на доске — начните с чистой доски.')
              : tr('Ошибка повторилась после перезагрузки.')}
        </p>
        {work ? (
          work.stored ? (
            <p className="crash__work crash__work--stored">{tr('Работа, которая была на экране, сохранена на этом устройстве.')}</p>
          ) : (
            <p className="crash__work crash__work--unsaved">
              {tr('Последние изменения могли не сохраниться. Сначала скачайте работу файлом.')}
            </p>
          )
        ) : (
          <p className="crash__work">{tr('Работу, сохранённую на этом устройстве раньше, эта ошибка не изменила.')}</p>
        )}
        <div className="crash__actions">{order.map((action) => actions[action])}</div>
        <details className="crash__details">
          <summary>{tr('Подробности')}</summary>
          <dl>
            <dt>{tr('Ошибка')}</dt>
            <dd>{crash.error}</dd>
            <dt>{tr('Версия площадки')}</dt>
            <dd>{import.meta.env.VITE_BUILD_ID}</dd>
          </dl>
        </details>
      </div>
    </main>
  );
}
