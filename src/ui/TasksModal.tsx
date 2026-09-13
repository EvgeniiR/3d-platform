import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DocumentEnvelope, DocumentState, SceneSyncState } from '../app/document';
import type { CatalogBackend, CatalogDetail, CatalogPublication } from '../app/catalog';
import { isMeaningfulDocument } from '../app/share';
import { downloadJson } from '../app/persist';
import { sceneDisplayTitle } from '../model/scene';
import { LIBRARY, libraryStatementText, type LibraryTask } from '../tasks/library';
import { getTaskSpec, TASK_SPECS, type TaskKind } from '../solve/types';
import { LIBRARY_FIGURES, LIBRARY_LEVELS, LIBRARY_METHODS, libraryLevelLabel, libraryMethods, libraryMethodCode, libraryMethodLabel, matchesLibraryFilters, type LibraryFigure, type LibraryLevel, type LibraryMethodFilter } from '../tasks/catalogMetadata';
import './schoolCatalog.css';
import { Button } from './atoms';
import { Modal } from './Modals';
import { catalogDate, catalogError, CopyPublicationLink, PublicationDetails, TaskDiscussion } from './Catalog';
import { documentStatement, filterSceneCollection, searchKey } from './taskCollection';

export interface TasksViewState {
  section: 'mine' | 'library' | 'publications';
  mine: 'saved' | 'recovery' | 'device';
  source: 'all' | 'builtin' | 'community';
  mineQuery: string;
  libraryQuery: string;
  publicationsQuery: string;
  taskKind: TaskKind | '';
  libraryFigure: LibraryFigure | '';
  libraryMethod: LibraryMethodFilter | '';
  libraryLevel: LibraryLevel | '';
  sort: 'newest' | 'title';
  selectedTask: string | null;
}

export function initialTasksView(hasOwnWork: boolean): TasksViewState {
  return { section: hasOwnWork ? 'mine' : 'library', mine: 'saved', source: 'all', mineQuery: '', libraryQuery: '', publicationsQuery: '', taskKind: '', libraryFigure: '', libraryMethod: '', libraryLevel: '', sort: 'newest', selectedTask: null };
}

export interface TasksModalProps {
  current: DocumentState; currentNamed: boolean; currentStatus: string;
  scenes: readonly DocumentEnvelope[]; recovery: readonly DocumentEnvelope[];
  deviceDraft: DocumentEnvelope | null; deviceScenes: readonly DocumentEnvelope[];
  hasMore?: boolean; onLoadMore?: () => void;
  loading?: boolean; loadError?: string | null; onRetry?: () => void;
  onClose: () => void; onOpen: (document: DocumentState) => void; onRestore?: (document: DocumentState) => void; onCopy: (document: DocumentState) => void;
  onSaveCurrent: () => void; onAddDevice: (envelope: DocumentEnvelope) => void;
  onDelete: (envelope: DocumentEnvelope) => void; onPickTask: (task: LibraryTask) => void;
  onImport: () => void; onExport: () => void;
  catalog?: CatalogBackend | null; signedIn?: boolean; online?: boolean; onSignIn?: () => void;
  onPublish?: (document: DocumentState) => void; onOpenPublication?: (detail: CatalogDetail) => void;
  viewState?: TasksViewState; onViewStateChange?: (state: TasksViewState) => void;
}

const syncLabels: Record<SceneSyncState, string> = {
  local: 'Только на устройстве', pending: 'Сохранено на устройстве — ждёт сеть', synced: 'Сохранено в облаке', failed: 'Не удалось отправить',
};

function Tabs<T extends string>({ label, value, items, onChange, id }: {
  label: string; value: T; items: readonly { value: T; label: string }[]; onChange: (value: T) => void; id: string;
}): ReactNode {
  return <div className="tasks-tabs" role="tablist" aria-label={label}>
    {items.map((item, index) => <button type="button" role="tab" key={item.value} id={`${id}-${item.value}`} aria-controls={`${id}-panel`} aria-selected={value === item.value} tabIndex={value === item.value ? 0 : -1} onClick={() => onChange(item.value)} onKeyDown={(event) => {
      const next = event.key === 'ArrowRight' ? (index + 1) % items.length : event.key === 'ArrowLeft' ? (index + items.length - 1) % items.length : event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : null;
      if (next === null) return;
      event.preventDefault(); onChange(items[next].value);
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
    }}>{item.label}</button>)}
  </div>;
}

function SceneCard({ item, kind, props }: { item: DocumentEnvelope; kind: 'saved' | 'recovery' | 'device' | 'draft'; props: TasksModalProps }): ReactNode {
  const [actions, setActions] = useState(false);
  const device = kind === 'device' || kind === 'draft';
  return <li className="scene-card tasks-scene-card">
    <div className="scene-card__body">
      <strong>{item.title || sceneDisplayTitle(item.payload.scene)}</strong>
      {!item.incompatible ? <p className="tasks-excerpt">{documentStatement(item.payload)}</p> : null}
      <div className="tasks-card-meta"><span>{catalogDate(item.updatedAt, kind === 'recovery')}</span>{kind !== 'recovery' ? <span className={`sync-badge sync-badge--${device ? 'local' : item.sync ?? 'local'}`}>{syncLabels[device ? 'local' : item.sync ?? 'local']}</span> : null}</div>
      {item.incompatible ? <span>Прежний формат — можно только выгрузить файлом</span> : null}
      {kind === 'draft' ? <span>Не сохранена в задачи</span> : null}
    </div>
    <div className="scene-card__actions">
      {item.incompatible ? <Button onClick={() => downloadJson(item.payload, item.title || 'scene')}>Выгрузить файл</Button> : device ? <Button variant="primary" onClick={() => props.onAddDevice(item)}>Добавить в аккаунт</Button> : <Button variant="primary" onClick={() => kind === 'recovery' ? (props.onRestore ?? props.onOpen)(item.payload) : props.onOpen(item.payload)}>{kind === 'recovery' ? 'Восстановить' : 'Открыть'}</Button>}
      {!device ? <Button ariaExpanded={actions} onClick={() => setActions(!actions)}>Действия</Button> : null}
    </div>
    {actions ? <div className="tasks-card-secondary">
      {!item.incompatible ? <Button onClick={() => props.onCopy(item.payload)}>Сохранить копию</Button> : null}
      <Button onClick={() => downloadJson(item.payload, item.title || 'scene')}>Скачать файл</Button>
      {kind === 'saved' ? <Button variant="danger" onClick={() => props.onDelete(item)}>Удалить</Button> : null}
    </div> : null}
  </li>;
}

export function TasksModal(props: TasksModalProps): ReactNode {
  const { current, scenes, recovery, deviceScenes, deviceDraft, catalog = null, signedIn = false, online = true, onSignIn = () => undefined } = props;
  const hasOwnWork = isMeaningfulDocument(current) || scenes.length > 0 || recovery.length > 0 || deviceScenes.length > 0 || deviceDraft !== null;
  const [localView, setLocalView] = useState(() => initialTasksView(hasOwnWork));
  const view = props.viewState ?? localView;
  const change = (patch: Partial<TasksViewState>) => {
    const next = { ...view, ...patch };
    setLocalView(next); props.onViewStateChange?.(next);
  };
  const id = useId();
  const [shown, setShown] = useState(24);
  const [publications, setPublications] = useState<CatalogPublication[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selectedPublication, setSelectedPublication] = useState<CatalogDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [listingBusy, setListingBusy] = useState(false);
  const [listingConfirm, setListingConfirm] = useState<CatalogPublication | null>(null);
  const requestEpoch = useRef(0);
  const collectionKey = useRef('');
  const previewEpoch = useRef(0);
  const previewKey = useRef<string | null>(null);
  const query = view.section === 'mine' ? view.mineQuery : view.section === 'library' ? view.libraryQuery : view.publicationsQuery;
  const queryField = view.section === 'mine' ? 'mineQuery' : view.section === 'library' ? 'libraryQuery' : 'publicationsQuery';
  useEffect(() => { setShown(24); }, [query, view.mine, view.sort, view.taskKind, view.libraryFigure, view.libraryMethod, view.libraryLevel]);
  useEffect(() => {
    const epoch = ++requestEpoch.current;
    const key = `${view.section}:${view.source}:${view.taskKind}:${query}:${signedIn}`;
    if (collectionKey.current !== key) { setPublications([]); setCursor(null); }
    collectionKey.current = key;
    setPublicError(null); setPublicLoading(false); setListingConfirm(null); setListingBusy(false);
    const needed = view.section === 'publications' || (view.section === 'library' && view.source !== 'builtin');
    if (!needed || !catalog || !online || (view.section === 'publications' && !signedIn)) return;
    setPublicLoading(true);
    const run = async () => {
      try {
        const page = await (view.section === 'publications' ? catalog.listOwnPublications({ q: query }) : catalog.listCatalog({ q: query, taskKind: view.taskKind || undefined }));
        if (epoch === requestEpoch.current) { setPublications(page.publications); setCursor(page.nextCursor); }
      } catch (failure) { if (epoch === requestEpoch.current) setPublicError(catalogError(failure)); }
      finally { if (epoch === requestEpoch.current) setPublicLoading(false); }
    };
    const timer = window.setTimeout(() => void run(), query ? 180 : 0);
    return () => { window.clearTimeout(timer); requestEpoch.current += 1; };
  }, [catalog, online, signedIn, view.section, view.source, view.taskKind, query, refresh]);
  useEffect(() => {
    const epoch = ++previewEpoch.current;
    if (previewKey.current !== view.selectedTask) setSelectedPublication(null);
    previewKey.current = view.selectedTask;
    setPreviewError(null); setPreviewLoading(false);
    if (!view.selectedTask?.startsWith('publication:') || !catalog || !online) return;
    setPreviewLoading(true);
    void catalog.getPublication(view.selectedTask.slice('publication:'.length)).then((detail) => {
      if (epoch === previewEpoch.current) setSelectedPublication(detail);
    }).catch((failure: unknown) => { if (epoch === previewEpoch.current) setPreviewError(catalogError(failure)); })
      .finally(() => { if (epoch === previewEpoch.current) setPreviewLoading(false); });
    return () => { previewEpoch.current += 1; };
  }, [view.selectedTask, catalog, online, refresh]);
  const library = useMemo(() => LIBRARY.filter((task) => matchesLibraryFilters(task, { kind: view.taskKind, figure: view.libraryFigure, method: view.libraryMethod, level: view.libraryLevel }) && (!searchKey(view.libraryQuery) || searchKey(`${task.title} ${libraryStatementText(task)} ${task.focus ?? ''}`).includes(searchKey(view.libraryQuery)))), [view.taskKind, view.libraryQuery, view.libraryFigure, view.libraryMethod, view.libraryLevel]);
  const ownItems = view.mine === 'recovery' ? recovery : view.mine === 'device' ? (deviceDraft ? [deviceDraft, ...deviceScenes] : deviceScenes) : scenes;
  const filteredOwn = useMemo(() => filterSceneCollection(ownItems, view.mineQuery, view.sort), [ownItems, view.mineQuery, view.sort]);
  const builtin = view.selectedTask?.startsWith('builtin:') ? LIBRARY.find((task) => task.id === view.selectedTask?.slice('builtin:'.length)) : null;
  const select = (selectedTask: string) => change({ selectedTask });
  const loadMore = async () => {
    if (!catalog || !cursor || publicLoading) return;
    const epoch = requestEpoch.current;
    setPublicLoading(true); setPublicError(null);
    try {
      const next = await (view.section === 'publications' ? catalog.listOwnPublications({ q: query, cursor }) : catalog.listCatalog({ q: query, taskKind: view.taskKind || undefined, cursor }));
      if (epoch === requestEpoch.current) { setPublications((old) => [...old, ...next.publications.filter((item) => !old.some((prior) => prior.publicationId === item.publicationId))]); setCursor(next.nextCursor); }
    } catch (failure) { if (epoch === requestEpoch.current) setPublicError(catalogError(failure)); }
    finally { if (epoch === requestEpoch.current) setPublicLoading(false); }
  };
  const listing = async (item: CatalogPublication, listed: boolean) => {
    if (!catalog) return;
    const epoch = requestEpoch.current;
    setListingBusy(true); setPublicError(null);
    try {
      const detail = await catalog.setListed(item.publicationId, listed);
      if (epoch !== requestEpoch.current) return;
      setPublications((old) => old.map((row) => row.publicationId === item.publicationId ? detail : row));
      setListingConfirm(null);
      if (selectedPublication?.publicationId === detail.publicationId) setSelectedPublication(detail);
    } catch (failure) { if (epoch === requestEpoch.current) setPublicError(catalogError(failure)); }
    finally { if (epoch === requestEpoch.current) setListingBusy(false); }
  };
  const publicCards = (own: boolean) => <ul className="tasks-results">
    {publications.map((item) => <li className="tasks-publication-card" key={item.publicationId}>
      <button type="button" className="tasks-result" aria-pressed={view.selectedTask === `publication:${item.publicationId}`} onClick={() => select(`publication:${item.publicationId}`)}>
        <span className="tasks-eyebrow">{getTaskSpec(item.taskKind).title} · Задача учителя</span><strong>{item.title}</strong><span className="tasks-excerpt">{item.description}</span>
        <span className="tasks-card-meta">{item.authorName ?? 'Автор не указан'} · {catalogDate(item.publishedAt)} · Просмотры: {item.views.toLocaleString('ru-RU')}</span>
        {item.status === 'withdrawn' ? <span className="tasks-status">Снята с публикации</span> : null}<span className="tasks-result__action">Посмотреть задачу →</span>
      </button>
      {own ? <div className="tasks-card-secondary"><CopyPublicationLink publicationId={item.publicationId} /><Button disabled={listingBusy || !online} onClick={() => item.status === 'withdrawn' ? void listing(item, true) : setListingConfirm(item)}>{item.status === 'withdrawn' ? 'Вернуть в задачник' : 'Убрать из задачника'}</Button></div> : null}
    </li>)}
  </ul>;
  const detail = <aside className={`tasks-detail${builtin ? ' tasks-detail--school' : ''}`} aria-label="Просмотр задачи">
    {view.selectedTask ? <Button onClick={() => change({ selectedTask: null })}>Назад к списку</Button> : null}
    {builtin ? <>
      <article className="catalog-detail school-task-preview">
        <div className="tasks-eyebrow">Готовая задача · {getTaskSpec(builtin.kind).title}</div>
        <h3>{builtin.title}</h3>
        <p className="catalog-statement">{libraryStatementText(builtin)}</p>
        <div className="school-task-details">
          <span className="school-task-level">{libraryLevelLabel(builtin)}</span>
          {builtin.focus ? <p>{builtin.focus}</p> : null}
          <p><strong>Способы решения:</strong> {libraryMethods(builtin).map((method) => libraryMethodLabel(builtin, method)).join(' · ')}.</p>
          {view.libraryMethod ? <p>На доске будет выбран способ «{libraryMethodLabel(builtin, libraryMethodCode(view.libraryMethod))}».</p> : null}
        </div>
        <TaskDiscussion key={`builtin:${builtin.id}`} target={{ source: 'builtin', id: builtin.id }} catalog={catalog} signedIn={signedIn} online={online} onSignIn={onSignIn} />
      </article>
      <div className="school-task-preview__actions">
        <Button variant="primary" onClick={() => props.onPickTask(view.libraryMethod && libraryMethods(builtin).includes(libraryMethodCode(view.libraryMethod)) ? { ...builtin, method: libraryMethodCode(view.libraryMethod) } : builtin)}>Открыть задачу</Button>
        <p className="hint">Откроется ваша независимая копия. Ответ можно раскрыть на доске.</p>
      </div>
    </>
      : selectedPublication ? <PublicationDetails publication={selectedPublication} catalog={catalog} signedIn={signedIn} online={online} onSignIn={onSignIn} onOpen={() => props.onOpenPublication?.(selectedPublication)} />
        : view.selectedTask?.startsWith('publication:') && !online ? <p className="catalog-callout">Нет сети. Подключитесь, чтобы загрузить эту задачу.</p> : previewLoading ? <p role="status">Загружаем задачу…</p> : previewError ? <div role="alert"><p>{previewError}</p><Button onClick={() => setRefresh(refresh + 1)}>Повторить</Button></div>
          : <div className="tasks-preview-empty"><span aria-hidden="true">◇</span><h3>Сначала познакомьтесь с задачей</h3><p>Выберите карточку, чтобы прочитать условие и обсуждение. Сцена на доске останется на месте.</p></div>}
  </aside>;
  return <Modal title="Библиотека" onClose={props.onClose} wide>
    <div className="tasks-workspace">
      <p className="tasks-lead">Продолжайте свои уроки, находите готовые задачи и делитесь опытом с коллегами.</p>
      <Tabs id={`${id}-main`} label="Раздел задач" value={view.section} items={[{ value: 'mine', label: 'Сохранённые сцены' }, { value: 'library', label: 'Задачник' }, { value: 'publications', label: 'Мои публикации' }]} onChange={(section) => change({ section, selectedTask: null })} />
      <section role="tabpanel" id={`${id}-main-panel`} aria-labelledby={`${id}-main-${view.section}`}>
        {view.section === 'mine' ? <>
          <section className="current-work tasks-current" aria-label="Текущая работа"><div><span className="tasks-eyebrow">Сейчас на доске · {props.currentNamed ? 'Открытая сцена' : 'Черновик'}</span><strong>{sceneDisplayTitle(current.scene)}</strong><span>{props.currentStatus}</span></div><div className="scene-card__actions"><Button onClick={props.onClose}>Продолжить работу</Button><Button variant="primary" onClick={props.onSaveCurrent}>Сохранить</Button><Button onClick={() => props.onCopy(current)}>Сохранить копию</Button></div></section>
          <Tabs id={`${id}-mine`} label="Моя работа" value={view.mine} items={[{ value: 'saved', label: `Сохранённые · ${scenes.length}` }, { value: 'recovery', label: `Восстановление · ${recovery.length}` }, ...(deviceDraft || deviceScenes.length > 0 ? [{ value: 'device' as const, label: `На устройстве · ${deviceScenes.length + (deviceDraft ? 1 : 0)}` }] : [])]} onChange={(mine) => change({ mine })} />
        </> : null}
        <div className="tasks-toolbar">
          <label className="tasks-search"><span className="sr-only">{view.section === 'mine' ? 'Поиск по сохранённым сценам' : view.section === 'library' ? 'Поиск по задачнику' : 'Поиск по публикациям'}</span><input className="text-input" aria-label={view.section === 'mine' ? 'Поиск по сохранённым сценам' : view.section === 'library' ? 'Поиск по задачнику' : 'Поиск по публикациям'} placeholder="Название, условие или автор…" value={query} onChange={(event) => change({ [queryField]: event.target.value, selectedTask: null })} /></label>
          {query || (view.section === 'library' && (view.taskKind || view.libraryFigure || view.libraryMethod || view.libraryLevel)) ? <Button onClick={() => change({ [queryField]: '', taskKind: '', libraryFigure: '', libraryMethod: '', libraryLevel: '', selectedTask: null })}>Сбросить поиск</Button> : null}
          {view.section === 'mine' ? <label className="tasks-sort"><span className="sr-only">Порядок сцен</span><select className="text-input" aria-label="Порядок сцен" value={view.sort} onChange={(event) => change({ sort: event.target.value as 'newest' | 'title' })}><option value="newest">Сначала новые</option><option value="title">По названию</option></select></label> : null}
          {view.section === 'library' ? <select className="text-input tasks-kind" aria-label="Тип задачи" value={view.taskKind} onChange={(event) => change({ taskKind: event.target.value as TaskKind | '', selectedTask: null })}><option value="">Все типы задач</option>{TASK_SPECS.map((spec) => <option key={spec.kind} value={spec.kind}>{spec.title}</option>)}</select> : null}
        </div>
        {view.section === 'mine' ? <section className={`scenes-section${view.mine === 'device' ? ' device-library' : ''}`} role="tabpanel" id={`${id}-mine-panel`} aria-labelledby={`${id}-mine-${view.mine}`}>
          {view.mine === 'recovery' ? <p className="catalog-callout">Здесь последние пять работ, которые вы заменили другой задачей. Восстановление сохранит текущую работу в этом же разделе.</p> : view.mine === 'device' ? <p className="catalog-callout">Эти задачи остались на устройстве. Добавьте нужные в аккаунт; исходники сохранятся здесь.</p> : <div className="tasks-section-heading"><h3>Список сцен</h3><span>{filteredOwn.length}{props.loading ? '+' : ''}</span></div>}
          {props.loading ? <p role="status">Загружаем все сохранённые сцены для поиска…</p> : null}
          {props.loadError ? <div role="alert"><p>{props.loadError}</p><Button onClick={props.onRetry}>Повторить загрузку</Button></div> : null}
          {filteredOwn.length ? <ul className="scene-cards">{filteredOwn.slice(0, shown).map((item, index) => <SceneCard key={`${view.mine}:${item.documentId}:${item.updatedAt}:${index}`} item={item} kind={view.mine === 'device' ? item === deviceDraft ? 'draft' : 'device' : view.mine} props={props} />)}</ul> : !props.loading && !props.loadError ? <div className="tasks-empty"><h3>{query ? 'По этому запросу ничего не найдено' : view.mine === 'recovery' ? 'Заменённых работ пока нет' : 'Сохраните сцену для следующего урока'}</h3><p>{query ? 'Попробуйте другие слова или сбросьте поиск.' : view.mine === 'recovery' ? 'Когда вы откроете другую задачу, предыдущая работа появится здесь.' : 'Нажмите «Сохранить», чтобы вернуться к этой сцене на следующем уроке, или начните с готовой задачи из задачника.'}</p>{view.mine === 'saved' && !query ? <Button onClick={() => change({ section: 'library' })}>Открыть задачник</Button> : null}</div> : null}
          {filteredOwn.length > shown ? <Button onClick={() => setShown(shown + 24)}>Показать ещё</Button> : props.hasMore ? <Button onClick={props.onLoadMore}>Искать в остальных задачах</Button> : null}
        </section> : <>
          {view.section === 'library' ? <div className="tasks-source-filters" aria-label="Источник задач">{([{ value: 'all', label: 'Все' }, { value: 'builtin', label: 'Готовые задачи' }, { value: 'community', label: 'Задачи учителей' }] as const).map((source) => <Button key={source.value} active={view.source === source.value} onClick={() => change({ source: source.value, selectedTask: null })}>{source.label}</Button>)}</div> : <div className="tasks-publications-heading"><p>Ваши задачи в общем задачнике. Ссылки, созданные через «Поделиться сценой», хранятся отдельно в аккаунте.</p>{signedIn ? <Button variant="primary" disabled={!catalog || !online} onClick={() => props.onPublish?.(current)}>Опубликовать текущую сцену</Button> : <Button disabled={!catalog} onClick={onSignIn}>Войти для публикации</Button>}</div>}
          {view.section === 'library' && view.source !== 'community' ? <fieldset className="school-catalog-filters"><legend>Подбор готовых задач</legend><label><span>Фигура</span><select className="text-input" aria-label="Фигура в задачнике" value={view.libraryFigure} onChange={(event) => change({ libraryFigure: event.target.value as LibraryFigure | '', source: 'builtin', selectedTask: null })}><option value="">Все фигуры</option>{LIBRARY_FIGURES.map((figure) => <option key={figure.id} value={figure.id}>{figure.label}</option>)}</select></label><label><span>Способ решения</span><select className="text-input" aria-label="Способ решения в задачнике" value={view.libraryMethod} onChange={(event) => change({ libraryMethod: event.target.value as LibraryMethodFilter | '', source: 'builtin', selectedTask: null })}><option value="">Все способы</option>{LIBRARY_METHODS.map((method) => <option key={method.id} value={method.id}>{method.label}</option>)}</select></label><label><span>Уровень</span><select className="text-input" aria-label="Уровень в задачнике" value={view.libraryLevel} onChange={(event) => change({ libraryLevel: event.target.value as LibraryLevel | '', source: 'builtin', selectedTask: null })}><option value="">Все уровни</option>{LIBRARY_LEVELS.map((level) => <option key={level.id} value={level.id}>{level.label}</option>)}</select></label></fieldset> : null}
          <div className={`tasks-browser${view.selectedTask ? ' has-selection' : ''}`}>
            <div className="tasks-browser__list">
              {view.section === 'library' && view.source !== 'community' ? <section aria-label="Готовые задачи"><div className="tasks-section-heading"><h3>Готовые задачи</h3><span role="status" aria-label="Найдено готовых задач">{library.length}</span></div><p className="hint">Авторские упражнения для уроков и подготовки к ЕГЭ. Открытие создаёт вашу копию; ответ остаётся скрытым.</p>{library.length ? <ul className="tasks-results library-list">{(view.source === 'all' ? library.slice(0, 2) : library.slice(0, shown)).map((task) => <li key={task.id}><button type="button" className="tasks-result library-item" aria-pressed={view.selectedTask === `builtin:${task.id}`} onClick={() => select(`builtin:${task.id}`)}><span className="tasks-eyebrow">{getTaskSpec(task.kind).title}</span><strong className="library-item__title">{task.title}</strong><span className="tasks-excerpt library-item__statement">{libraryStatementText(task)}</span><span className="school-task-meta"><span>{libraryLevelLabel(task)}</span><span>{libraryMethods(task).map((method) => libraryMethodLabel(task, method)).join(' · ')}</span></span><span className="tasks-result__action">Посмотреть задачу →</span></button></li>)}</ul> : <p className="tasks-empty">Готовых задач по этому запросу нет. Измените запрос или фильтры.</p>}{view.source === 'all' && library.length > 2 ? <Button onClick={() => change({ source: 'builtin', selectedTask: null })}>Все готовые задачи · {library.length}</Button> : view.source === 'builtin' && library.length > shown ? <Button onClick={() => setShown(shown + 24)}>Показать ещё готовые задачи</Button> : null}</section> : null}
              {(view.section === 'publications' || view.source !== 'builtin') ? <section aria-label={view.section === 'publications' ? 'Мои публикации' : 'Задачи учителей'}><h3>{view.section === 'publications' ? 'Мои публикации' : 'Задачи учителей'}</h3>{!catalog ? <p className="catalog-callout">Задачи учителей и публикация доступны на сайте с подключённым задачником. Готовые задачи работают в этой сборке.</p> : !online ? <p className="catalog-callout">Нет сети. Подключитесь, чтобы загрузить задачи учителей и свои публикации.</p> : view.section === 'publications' && !signedIn ? <p className="catalog-callout">Войдите, чтобы опубликовать свою сцену и управлять её появлением в задачнике.</p> : <>
                {publicCards(view.section === 'publications')}
                {publicLoading ? <p role="status">Загружаем задачи…</p> : !publications.length && !publicError ? <p className="tasks-empty">{query ? 'По этому запросу публикаций нет.' : view.section === 'publications' ? 'Вы ещё не публиковали задачи. Начните с текущей сцены.' : 'Задач учителей пока нет. Можно стать первым автором.'}</p> : null}
                {publicError ? <div role="alert"><p>{publicError}</p><Button onClick={() => setRefresh(refresh + 1)}>Повторить загрузку</Button></div> : null}
                {cursor ? <Button disabled={publicLoading} onClick={() => void loadMore()}>Ещё задачи</Button> : null}
                {listingConfirm ? <div className="catalog-callout" role="alert"><strong>Убрать «{listingConfirm.title}» из задачника?</strong><p>Задача исчезнет из поиска, но уже выданная ссылка продолжит работать. Вы сможете вернуть её в список.</p><Button variant="danger" disabled={listingBusy} onClick={() => void listing(listingConfirm, false)}>Убрать из общего списка</Button><Button disabled={listingBusy} onClick={() => setListingConfirm(null)}>Отмена</Button></div> : null}
              </>}</section> : null}
            </div>{detail}
          </div>
        </>}
      </section>
      <footer className="tasks-footer"><div><Button onClick={props.onImport}>Открыть файл</Button><Button onClick={props.onExport}>Скачать архив</Button></div><span>Файлы и готовые задачи доступны без аккаунта.</span></footer>
    </div>
  </Modal>;
}
