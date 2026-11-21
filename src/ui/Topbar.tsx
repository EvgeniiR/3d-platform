import { tr } from '../i18n/messages';
import { type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import type { LocalStage, SaveView } from '../app/saveState';
import type { Theme } from '../app/theme';
import { Button, Segmented, TextInput } from './atoms';
import { useFullscreen } from './fullscreen';
import { appLocale, changeLocale, isAppLocale, type AppLocale } from '../i18n/locale';

interface TopbarProps {
  appTitle: string;
  title: string;
  placeholder: string;
  documentId: string;
  revision: number;
  stage: LocalStage;
  save: SaveView;
  emphasizeSave: boolean;
  canUndo: boolean;
  canRedo: boolean;
  auth: AuthState;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  onTitle: (title: string) => void;
  onLibrary: () => void;
  onNew: () => void;
  onOpenFile: () => void;
  /** Opens the export window, where the file is made and downloaded. */
  onSaveToFile: () => void;
  onSave: () => void;
  saveAsCopy?: boolean;
  onSaveCopy?: () => void;
  onRetryDraft?: () => void;
  onShare: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHelp: () => void;
  helpReturnRef?: RefObject<HTMLButtonElement | null>;
  onAccount: () => void;
  onRetry: () => void;
  languageEnabled?: boolean;
  onLanguageChange?: (locale: AppLocale) => void;
}

/**
 * The theme is a preference of the device, not of the lesson (`theme.ts`), so it has no code in
 * the document: the words and the values live in one place here.
 */
const THEME_OPTIONS: { value: Theme; label: string; title: string }[] = [
  { value: 'light', label: tr('Светлая'), title: tr('Светлый интерфейс и чертёж') },
  {
    value: 'dark',
    label: tr('Тёмная'),
    title: tr('Тёмный интерфейс и чертёж — меньше бликов на проекторе и интерактивной доске'),
  },
];

const COMPACT_TOOLBAR_QUERY = '(max-width: 1279px)';
const INLINE_SAVE_COPY_QUERY = '(min-width: 1600px)';

/** The guided lesson shows the same taskbook button, so its icon is shared, not copied. */
export function Icon({ kind }: { kind: 'library' | 'undo' | 'redo' }) {
  const paths = {
    library: 'M2 3h4v14H2zM8 3h4v14H8zM14 4l2-.5 3 12-2 .5z',
    undo: 'M7 5H3V1M3.5 5a7 7 0 1 1-.2 8.5',
    redo: 'M13 5h4V1M16.5 5a7 7 0 1 0 .2 8.5',
  };
  return (
    <span className="button-icon" aria-hidden="true">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={paths[kind]} />
      </svg>
    </span>
  );
}

/** What the account row says about the sign-in; the window itself opens on press. */
function accountMeta(auth: AuthState): string {
  if (auth.status === 'signed-in') return auth.user?.email ?? tr('вход выполнен');
  if (auth.status === 'loading') return tr('проверка входа…');
  return tr('вход не выполнен');
}

/** Both workspace headers own the shared navigation corner's measured height. */
export function useTopbarHeight(active = true) {
  const header = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const element = header.current;
    const app = element?.closest<HTMLElement>('.app');
    if (!element || !app) return;
    const update = () => app.style.setProperty('--topbar-height', `${element.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      app.style.removeProperty('--topbar-height');
    };
  }, [active]);
  return header;
}

export function Topbar(props: TopbarProps) {
  const [narrow, setNarrow] = useState(() => window.matchMedia(COMPACT_TOOLBAR_QUERY).matches);
  const [expanded, setExpanded] = useState(false);
  const [wideSave, setWideSave] = useState(() => window.matchMedia(INLINE_SAVE_COPY_QUERY).matches);
  const inlineSaveCopy = wideSave && !props.saveAsCopy && props.onSaveCopy !== undefined;
  const header = useTopbarHeight();
  const trigger = useRef<HTMLButtonElement>(null);
  const helpTrigger = useRef<HTMLButtonElement>(null);
  const fullscreen = useFullscreen();
  useLayoutEffect(() => {
    if (props.helpReturnRef) props.helpReturnRef.current = narrow ? trigger.current : helpTrigger.current;
  }, [narrow, props.helpReturnRef]);
  const disclosure = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const settingsId = useId();
  useEffect(() => {
    const query = window.matchMedia(COMPACT_TOOLBAR_QUERY);
    const resize = () => {
      const heldFocus = header.current?.contains(document.activeElement);
      setNarrow(query.matches);
      setExpanded(false);
      if (heldFocus)
        requestAnimationFrame(() => {
          // The responsive composition replaces controls; never leave focus in a removed node.
          (query.matches ? trigger.current : header.current?.querySelector<HTMLInputElement>('input'))?.focus();
        });
    };
    const saveCopyQuery = window.matchMedia(INLINE_SAVE_COPY_QUERY);
    const positionSaveCopy = () => setWideSave(saveCopyQuery.matches);
    query.addEventListener('change', resize);
    saveCopyQuery.addEventListener('change', positionSaveCopy);
    return () => {
      query.removeEventListener('change', resize);
      saveCopyQuery.removeEventListener('change', positionSaveCopy);
    };
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (!disclosure.current?.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [expanded]);
  const run = (action: () => void) => () => {
    if (expanded) {
      // Modal remembers its opener synchronously. Keep that opener mounted.
      trigger.current?.focus();
      setExpanded(false);
    }
    action();
  };
  const saveButton = (
    <Button key="save" variant={props.emphasizeSave ? 'primary' : 'default'} onClick={run(props.onSave)}>
      {props.saveAsCopy ? tr('Сохранить копию') : tr('Сохранить')}
    </Button>
  );
  // Responsive groups and commands keep their semantic keys: a retained compact
  // Save node must never become the wide Undo control during a pointer gesture.
  // One emphasis per region: Save is the top bar's only primary (and only while there is
  // something to save); navigation and history are quiet ghost buttons.
  const library = (
    <Button className="topbar__library" variant="ghost" onClick={run(props.onLibrary)}>
      <Icon kind="library" />
      {tr('Библиотека')}
    </Button>
  );
  const share = (
    <Button variant="ghost" onClick={run(props.onShare)}>
      {tr('Поделиться')}
    </Button>
  );
  const help = (
    <Button variant="ghost" buttonRef={helpTrigger} onClick={run(props.onHelp)}>
      {tr('Справка')}
    </Button>
  );
  const history = (
    <div key="history" className="topbar__history" role="group" aria-label={tr('История изменений')}>
      <Button
        key="undo"
        variant="ghost"
        onClick={run(props.onUndo)}
        disabled={!props.canUndo}
        title={tr('Отменить последнее изменение (Ctrl+Z)')}
      >
        <Icon kind="undo" />
        {tr('Отменить')}
      </Button>
      <Button
        key="redo"
        variant="ghost"
        onClick={run(props.onRedo)}
        disabled={!props.canRedo}
        title={tr('Вернуть отменённое (Ctrl+Shift+Z)')}
      >
        <Icon kind="redo" />
        {tr('Вернуть', [], undefined, 'history.redo')}
      </Button>
    </div>
  );
  const title = (
    <div className="topbar__scene">
      <TextInput value={props.title} onChange={props.onTitle} ariaLabel={tr('Название задачи')} placeholder={props.placeholder} />
    </div>
  );
  const status = (
    <span className="save-status" role="status" data-revision={props.revision} data-document={props.documentId} data-stage={props.stage}>
      <span className={`save-status__line save-status__line--${props.save.tone}`}>{props.save.label}</span>
      <span className="save-status__detail">{props.save.detail}</span>
    </span>
  );
  const languageLocked = props.languageEnabled === false;
  const accountShown = props.auth.status !== 'unavailable';
  // One disclosure at every width: it is the same list of rarely used commands, and on a
  // narrow bar it also carries the commands the bar has no room for. A disclosure rather than
  // an ARIA menu, because it holds a select and a segmented control next to the buttons.
  const more = (
    <div
      className="topbar__disclosure"
      ref={disclosure}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded) {
          event.preventDefault();
          event.stopPropagation();
          setExpanded(false);
          trigger.current?.focus();
        }
      }}
    >
      <Button buttonRef={trigger} variant="ghost" ariaExpanded={expanded} ariaControls={panelId} onClick={() => setExpanded(!expanded)}>
        {tr('Ещё')}
        <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
      </Button>
      <div id={panelId} className="topbar__panel" hidden={!expanded} role="group" aria-label={tr('Дополнительные команды')}>
        {narrow ? (
          <div className="topbar__panel-group topbar__panel-group--bar">
            {share}
            {history}
            {help}
          </div>
        ) : null}
        <div className="topbar__panel-group">
          {!inlineSaveCopy && props.onSaveCopy ? (
            <Button variant="ghost" className="topbar__item" onClick={run(props.onSaveCopy)}>
              {tr('Сохранить копию…')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            className="topbar__item"
            onClick={run(props.onNew)}
            title={tr('Оставить заготовку, убрать построенное и очистить условие')}
          >
            {tr('Новая задача')}
          </Button>
          <Button variant="ghost" className="topbar__item" onClick={run(props.onOpenFile)}>
            {tr('Открыть файл…')}
          </Button>
          <Button variant="ghost" className="topbar__item" onClick={run(props.onSaveToFile)}>
            {tr('Сохранить в файл…')}
          </Button>
        </div>
        {accountShown || fullscreen.available ? (
          <div className="topbar__panel-group">
            {accountShown ? (
              <Button
                variant="ghost"
                className="topbar__item"
                onClick={run(props.onAccount)}
                title={props.auth.status === 'signed-in' ? tr('Аккаунт и синхронизация') : tr('Войти в облачную библиотеку аккаунта')}
              >
                <span>{tr('Аккаунт и облако')}</span>
                <span className="topbar__item-meta" data-auth={props.auth.status}>
                  {accountMeta(props.auth)}
                </span>
              </Button>
            ) : null}
            {fullscreen.available ? (
              <Button variant="ghost" className="topbar__item" onClick={run(fullscreen.toggle)}>
                {fullscreen.active ? tr('Выйти из полноэкранного режима') : tr('Во весь экран')}
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="topbar__panel-group topbar__settings" role="group" aria-labelledby={settingsId}>
          <span id={settingsId} className="topbar__settings-title">
            {tr('Настройки этого устройства')}
          </span>
          <label className="topbar__field">
            <span>{tr('Язык')}</span>
            <select
              className="text-input language-select"
              aria-label={tr('Язык')}
              value={appLocale()}
              disabled={languageLocked}
              title={
                languageLocked
                  ? tr('Дождитесь сохранения работы. Если хранилище недоступно, сначала экспортируйте задачу.')
                  : tr('Язык интерфейса. Работа откроется на выбранном языке; пометки и показ шагов сбросятся.')
              }
              onChange={(event) => {
                const value = event.target.value;
                if (isAppLocale(value) && !languageLocked) run(() => (props.onLanguageChange ?? changeLocale)(value))();
              }}
            >
              <option value="ru" lang="ru">
                Русский
              </option>
              <option value="en" lang="en">
                English
              </option>
            </select>
          </label>
          <div className="topbar__field">
            <span>{tr('Тема')}</span>
            <Segmented value={props.theme} onChange={props.onThemeChange} ariaLabel={tr('Тема оформления')} options={THEME_OPTIONS} />
          </div>
        </div>
      </div>
    </div>
  );
  return (
    <header
      className={`topbar${narrow ? ' topbar--narrow' : ''}${expanded ? ' topbar--expanded' : ''}${props.saveAsCopy ? ' topbar--save-copy' : ''}`}
      ref={header}
    >
      <h1 className="sr-only">{props.appTitle}</h1>
      {narrow ? (
        <>
          <div key="navigation" className="topbar__navigation">
            {library}
          </div>
          <div key="document" className="topbar__document">
            {title}
            {status}
          </div>
          <div key="compact-actions" className="topbar__compact-actions">
            {saveButton}
            {more}
          </div>
        </>
      ) : (
        <>
          <div key="navigation" className="topbar__navigation">
            {library}
          </div>
          <div key="document" className="topbar__document" role="group" aria-label={tr('Текущая задача')}>
            {title}
            <div className="topbar__save">
              {saveButton}
              {inlineSaveCopy && props.onSaveCopy ? <Button onClick={run(props.onSaveCopy)}>{tr('Сохранить копию…')}</Button> : null}
              {status}
            </div>
          </div>
          {history}
          <div key="workspace" className="topbar__workspace" role="group" aria-label={tr('Поделиться и справка')}>
            {share}
            {help}
            {more}
          </div>
        </>
      )}
      {props.save.issue && (
        <div className={`topbar__issue save-status__line--${props.save.tone}`} role="status">
          <span>{props.save.issue}</span>
          {props.stage === 'unavailable' && props.onRetryDraft && (
            <Button onClick={run(props.onRetryDraft)}>{tr('Повторить сохранение')}</Button>
          )}
          {props.save.offerExport && <Button onClick={run(props.onSaveToFile)}>{tr('Экспортировать')}</Button>}
          {props.save.offerAccount && <Button onClick={run(props.onAccount)}>{tr('Открыть аккаунт')}</Button>}
          {props.save.retryable && <Button onClick={run(props.onRetry)}>{tr('Повторить отправку')}</Button>}
        </div>
      )}
    </header>
  );
}
