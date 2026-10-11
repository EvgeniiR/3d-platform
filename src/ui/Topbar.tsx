import { tr } from '../i18n/messages';
import { type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import type { LocalStage, SaveView } from '../app/saveState';
import { AccountButton } from './Account';
import { Button, TextInput } from './atoms';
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
  onTitle: (title: string) => void;
  onLibrary: () => void;
  onNew: () => void;
  onSave: () => void;
  onShare: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPresentation: () => void;
  onHelp: () => void;
  helpReturnRef?: RefObject<HTMLButtonElement | null>;
  onAccount: () => void;
  onExport: () => void;
  onRetry: () => void;
  languageEnabled?: boolean;
  onLanguageChange?: (locale: AppLocale) => void;
}

const COMPACT_TOOLBAR_QUERY = '(max-width: 600px), (max-width: 1000px) and (pointer: coarse)';

/** The guided lesson shows the same taskbook button, so its icon is shared, not copied. */
export function Icon({ kind }: { kind: 'library' | 'presentation' | 'undo' | 'redo' }) {
  const paths = { library: 'M2 3h4v14H2zM8 3h4v14H8zM14 4l2-.5 3 12-2 .5z',
    presentation: 'M2 3h16v10H2zM10 13v4M6 18l4-1 4 1',
    undo: 'M7 5H3V1M3.5 5a7 7 0 1 1-.2 8.5',
    redo: 'M13 5h4V1M16.5 5a7 7 0 1 0 .2 8.5' };
  return <span className="button-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[kind]} /></svg></span>;
}

export function Topbar(props: TopbarProps) {
  const [narrow, setNarrow] = useState(() => window.matchMedia(COMPACT_TOOLBAR_QUERY).matches);
  const [expanded, setExpanded] = useState(false);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const helpTrigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (props.helpReturnRef) props.helpReturnRef.current = narrow ? trigger.current : helpTrigger.current;
  }, [narrow, props.helpReturnRef]);
  const disclosure = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useLayoutEffect(() => {
    const element = header.current;
    const app = element?.closest<HTMLElement>('.app');
    if (!element || !app) return;
    const update = () => app.style.setProperty('--topbar-height', `${element.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { observer.disconnect(); app.style.removeProperty('--topbar-height'); };
  }, []);
  useEffect(() => {
    const query = window.matchMedia(COMPACT_TOOLBAR_QUERY);
    const resize = () => {
      const heldFocus = header.current?.contains(document.activeElement);
      setNarrow(query.matches);
      setExpanded(false);
      if (heldFocus) requestAnimationFrame(() => {
        // The responsive composition replaces controls; never leave focus in a removed node.
        (query.matches ? trigger.current : header.current?.querySelector<HTMLInputElement>('input'))?.focus();
      });
    };
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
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
    if (narrow && expanded) {
      // Modal remembers its opener synchronously. Keep that opener mounted.
      trigger.current?.focus();
      setExpanded(false);
    }
    action();
  };
  const saveButton = <Button variant={props.emphasizeSave ? 'primary' : 'default'} onClick={run(props.onSave)}>{tr("Сохранить")}</Button>;
  // One emphasis per region: Save is the top bar's only primary (and only while there is
  // something to save); navigation and history are quiet ghost buttons, and the show mode
  // is the one outlined, ordinary button.
  const newButton = <Button variant="ghost" onClick={run(props.onNew)} title={tr("Оставить заготовку, убрать построенное и очистить условие")}>{tr("Новая задача")}</Button>;
  const library = <Button variant="ghost" onClick={run(props.onLibrary)}><Icon kind="library" />{tr("Библиотека")}</Button>;
  const share = <Button variant="ghost" onClick={run(props.onShare)}>{tr("Поделиться")}</Button>;
  const presentation = <Button onClick={run(props.onPresentation)}><Icon kind="presentation" />{tr("Режим показа")}</Button>;
  const history = <div className="topbar__history" role="group" aria-label={tr("История изменений")}>
    <Button variant="ghost" onClick={run(props.onUndo)} disabled={!props.canUndo} title={tr("Отменить последнее изменение (Ctrl+Z)")}><Icon kind="undo" />{tr("Отменить")}</Button>
    <Button variant="ghost" onClick={run(props.onRedo)} disabled={!props.canRedo} title={tr("Вернуть отменённое (Ctrl+Shift+Z)")}><Icon kind="redo" />{tr("Вернуть", [], undefined, 'history.redo')}</Button>
  </div>;
  const services = <><Button variant="ghost" buttonRef={helpTrigger} onClick={run(props.onHelp)}>{tr("Справка")}</Button><AccountButton auth={props.auth} onOpen={run(props.onAccount)} />
    <select className="text-input language-select" aria-label={tr('Язык')} value={appLocale()}
      disabled={props.languageEnabled === false}
      title={props.languageEnabled === false
        ? tr('Дождитесь сохранения работы. Если хранилище недоступно, сначала экспортируйте задачу.')
        : tr('Язык интерфейса. Работа откроется на выбранном языке; пометки и показ шагов сбросятся.')}
      onChange={event => { if (isAppLocale(event.target.value) && props.languageEnabled !== false) (props.onLanguageChange ?? changeLocale)(event.target.value); }}>
      <option value="ru" lang="ru">Русский</option><option value="en" lang="en">English</option>
    </select>
  </>;
  const title = <div className="topbar__scene"><TextInput value={props.title} onChange={props.onTitle} ariaLabel={tr("Название задачи")} placeholder={props.placeholder} /></div>;
  const status = <span className="save-status" role="status" data-revision={props.revision} data-document={props.documentId} data-stage={props.stage}>
    <span className={`save-status__line save-status__line--${props.save.tone}`}>{props.save.label}</span>
    <span className="save-status__detail">{props.save.detail}</span>
  </span>;
  return <header className={`topbar${narrow ? ' topbar--narrow' : ''}`} ref={header}>
    <h1 className="sr-only">{props.appTitle}</h1>
    {narrow ? <>
      <div className="topbar__document">{title}{status}</div>
      <div className="topbar__compact-actions">{library}{presentation}
        <div className="topbar__disclosure" ref={disclosure} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false);
        }} onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) {
            event.preventDefault(); event.stopPropagation(); setExpanded(false); trigger.current?.focus();
          }
        }}>
          <Button buttonRef={trigger} ariaExpanded={expanded} ariaControls={panelId} onClick={() => setExpanded(!expanded)}>{tr("Действия ")}<span aria-hidden="true">{expanded ? '▴' : '▾'}</span></Button>
          <div id={panelId} className="topbar__panel" hidden={!expanded} role="group" aria-label={tr("Действия с задачей")}>
            {newButton}{saveButton}{share}{history}{services}
          </div>
        </div>
      </div>
    </> : <>
      <div className="topbar__navigation" role="group" aria-label={tr("Создание и открытие")}>{library}{newButton}</div>
      <div className="topbar__document" role="group" aria-label={tr("Текущая задача")}>{title}<div className="topbar__save">{saveButton}{status}</div></div>
      {history}
      <div className="topbar__share">{share}</div>
      <div className="topbar__workspace" role="group" aria-label={tr("Показ и помощь")}>{presentation}{services}</div>
    </>}
    {props.save.issue && <div className={`topbar__issue save-status__line--${props.save.tone}`} role="status">
      <span>{props.save.issue}</span>
      {props.save.offerExport && <Button onClick={run(props.onExport)}>{tr("Экспортировать")}</Button>}
      {props.save.offerAccount && <Button onClick={run(props.onAccount)}>{tr("Открыть аккаунт")}</Button>}
      {props.save.offerSave && narrow && saveButton}
      {props.save.retryable && <Button onClick={run(props.onRetry)}>{tr("Повторить отправку")}</Button>}
    </div>}
  </header>;
}
