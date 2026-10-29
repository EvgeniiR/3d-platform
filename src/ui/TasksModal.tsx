import { appLocale } from '../i18n/locale';
import { trRich } from './trRich';
import { tr } from '../i18n/messages';
import { type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReadDocumentEnvelope as DocumentEnvelope, DocumentState, SceneSyncState } from '../app/document';
import type { CatalogBackend, CatalogDetail, CatalogPublication, TaskbookTarget } from '../app/catalog';
import { partitionByFavorite } from '../app/favorites';
import type { FavoritesController } from '../app/useFavorites';
import { downloadJson, downloadRawJson } from '../app/persist';
import { documentDisplayTitle } from '../app/displayTitle';
import { LIBRARY, libraryStatementText, type LibraryTask } from '../tasks/library';
import { offeredTaskSpecs } from '../solve/kindActivation';
import { getTaskSpec, type TaskKind } from '../solve/types';
import {
  LIBRARY_COLLECTIONS,
  LIBRARY_FIGURES,
  LIBRARY_LEVELS,
  LIBRARY_METHODS,
  libraryCollection,
  libraryCollectionLabel,
  libraryCollectionsPresent,
  libraryLevelLabel,
  libraryMethods,
  libraryMethodCode,
  libraryMethodLabel,
  matchesLibraryFilters,
  type LibraryCollection,
  type LibraryFigure,
  type LibraryLevel,
  type LibraryMethodFilter,
} from '../tasks/catalogMetadata';
import './schoolCatalog.css';
import { Button } from './atoms';
import { Modal } from './Modals';
import { catalogDate, catalogError, CopyPublicationLink, PublicationDetails, TaskDiscussion } from './Catalog';
import { documentStatement, filterSceneCollection, collectionSearchMatches } from './taskCollection';
import { TaskFigurePreview } from './TaskFigurePreview';

/** Rows revealed at once as the list scrolls. */
const PAGE = 24;

export interface TasksViewState {
  section: 'mine' | 'library' | 'publications';
  mine: 'saved' | 'recovery' | 'device';
  source: 'builtin' | 'community';
  /** A filter beside the others: it narrows the current list instead of replacing it. */
  favoritesOnly: boolean;
  mineQuery: string;
  libraryQuery: string;
  publicationsQuery: string;
  taskKind: TaskKind | '';
  libraryFigure: LibraryFigure | '';
  libraryMethod: LibraryMethodFilter | '';
  libraryLevel: LibraryLevel | '';
  /** Which collection the rail has open; `''` is “All problems”, across every collection. */
  libraryCollection: LibraryCollection | '';
  sort: 'newest' | 'title';
  selectedTask: string | null;
}

export function initialTasksView(hasOwnWork: boolean): TasksViewState {
  return {
    section: hasOwnWork ? 'mine' : 'library',
    mine: 'saved',
    source: 'builtin',
    favoritesOnly: false,
    mineQuery: '',
    libraryQuery: '',
    publicationsQuery: '',
    taskKind: '',
    libraryFigure: '',
    libraryMethod: '',
    libraryLevel: '',
    libraryCollection: '',
    sort: 'newest',
    selectedTask: null,
  };
}

export interface TasksModalProps {
  current: DocumentState;
  currentNamed: boolean;
  currentStatus: string;
  /** Whether the board holds work (`isMeaningfulDocument`), which only the workspace can answer. */
  currentMeaningful: boolean;
  scenes: readonly DocumentEnvelope[];
  recovery: readonly DocumentEnvelope[];
  /** Drafts that the platform could not read and set aside so as not to lose them. */
  unreadable?: readonly DocumentEnvelope[];
  deviceDraft: DocumentEnvelope | null;
  deviceScenes: readonly DocumentEnvelope[];
  loading?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  onClose: () => void;
  onOpen: (document: DocumentState) => void;
  onRestore?: (document: DocumentState) => void;
  onCopy: (document: DocumentState) => void;
  onSaveCurrent: () => void;
  onAddDevice: (envelope: DocumentEnvelope) => void;
  onDelete: (envelope: DocumentEnvelope) => void;
  onPickTask: (task: LibraryTask) => void;
  onDiscardUnreadable?: (envelope: DocumentEnvelope) => void;
  onImport: () => void;
  onExport: () => void;
  catalog?: CatalogBackend | null;
  signedIn?: boolean;
  online?: boolean;
  onSignIn?: () => void;
  favorites: FavoritesController;
  onPublish?: (document: DocumentState) => void;
  onOpenPublication?: (detail: CatalogDetail) => void;
  viewState?: TasksViewState;
  onViewStateChange?: (state: TasksViewState) => void;
  /** The guided introduction repeats its current step here: the window covers its card. */
  guidance?: ReactNode;
}

const syncLabels: Record<SceneSyncState, string> = {
  local: tr('Только на устройстве'),
  pending: tr('Сохранено на устройстве — ждёт сеть'),
  synced: tr('Сохранено в облаке'),
  failed: tr('Не удалось отправить'),
};

/**
 * Reveal the next rows when the end of the list comes into view.
 *
 * Choosing an exercise is what the taskbook exists for, so its list answers scrolling
 * instead of a button: a teacher scanning for the right problem keeps moving, and
 * “Show more” stopped that movement once every screen. `reveal` changes whenever more
 * rows are rendered, which re-arms the observer — a page too short to fill the column is
 * followed by the next one without waiting for another gesture.
 */
function useEndlessList(
  root: RefObject<HTMLElement | null>,
  enabled: boolean,
  reveal: number,
  extend: () => void,
): (node: HTMLDivElement | null) => void {
  // The sentinel is held as state, not in a ref: moving to another section mounts a new one
  // inside a different scrolling column, and the observer has to follow both.
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  const extendRef = useRef(extend);
  extendRef.current = extend;
  useEffect(() => {
    if (!enabled || !sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) extendRef.current();
      },
      { root: root.current ?? null, rootMargin: '280px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [enabled, reveal, sentinel, root]);
  return setSentinel;
}

function Tabs<T extends string>({
  label,
  value,
  items,
  onChange,
  id,
}: {
  label: string;
  value: T;
  items: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  id: string;
}): ReactNode {
  return (
    <div className="tasks-tabs" role="tablist" aria-label={label}>
      {items.map((item, index) => (
        <button
          type="button"
          role="tab"
          key={item.value}
          id={`${id}-${item.value}`}
          aria-controls={`${id}-panel`}
          aria-selected={value === item.value}
          tabIndex={value === item.value ? 0 : -1}
          onClick={() => onChange(item.value)}
          onKeyDown={(event) => {
            const next =
              event.key === 'ArrowRight'
                ? (index + 1) % items.length
                : event.key === 'ArrowLeft'
                  ? (index + items.length - 1) % items.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? items.length - 1
                      : null;
            if (next === null) return;
            event.preventDefault();
            onChange(items[next].value);
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The taskbook's left rail: which collection is open, and the shared list of teachers'
 * tasks. It replaces the former «Готовые задачи / Задачи учителей» switch — that choice
 * now lives here too, beside the collection it used to stand apart from.
 *
 * A navigation list rather than a tablist: the items are destinations («открой мне
 * Дополнение 1»), not panels of one view swapped for another, and a heading and a
 * subtitle sit between them without a tablist's flat, single-level structure to answer
 * for. `aria-current` marks the open one, exactly as a site's own section nav would.
 *
 * Below ~1100 px of the dialog's own width, `styles.css` turns this same markup into a
 * row of tabs above the filters — the counts and the active item stay exactly what they
 * are here; only the shape changes.
 */
function CollectionsRail({
  view,
  change,
  allCount,
  counts,
  present,
}: {
  view: TasksViewState;
  change: (patch: Partial<TasksViewState>) => void;
  /** Built-in tasks matching the current search and filters, before a collection narrows it. */
  allCount: number;
  counts: ReadonlyMap<LibraryCollection, number>;
  present: readonly (typeof LIBRARY_COLLECTIONS)[number][];
}): ReactNode {
  const builtinActive = (value: LibraryCollection | '') => view.source === 'builtin' && view.libraryCollection === value;
  return (
    <nav className="tasks-rail" aria-label={tr('Разделы задачника')}>
      <div className="tasks-rail__group">
        <h3 className="tasks-rail__heading">{tr('Готовые задачи')}</h3>
        <ul className="tasks-rail__list">
          <li>
            <button
              type="button"
              className="tasks-rail__item"
              aria-current={builtinActive('') ? 'true' : undefined}
              onClick={() => change({ source: 'builtin', libraryCollection: '', selectedTask: null })}
            >
              <span className="tasks-rail__label">{tr('Все задачи')}</span>
              <span className="tasks-rail__count">{allCount}</span>
            </button>
          </li>
          {present.map((collection) => (
            <li key={collection.id}>
              <button
                type="button"
                className="tasks-rail__item"
                aria-current={builtinActive(collection.id) ? 'true' : undefined}
                onClick={() => change({ source: 'builtin', libraryCollection: collection.id, selectedTask: null })}
              >
                <span className="tasks-rail__label">
                  {collection.label}
                  {collection.isNew ? <span className="tasks-rail__badge">{tr('новое')}</span> : null}
                </span>
                <span className="tasks-rail__count">{counts.get(collection.id) ?? 0}</span>
              </button>
              {collection.subtitle ? <p className="tasks-rail__subtitle">{collection.subtitle}</p> : null}
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        className="tasks-rail__item tasks-rail__item--teachers"
        aria-current={view.source === 'community' ? 'true' : undefined}
        onClick={() => change({ source: 'community', selectedTask: null })}
      >
        {tr('Задачи учителей')}
      </button>
    </nav>
  );
}

/**
 * The mark is a control of its own, beside the card rather than inside it: the whole card
 * is already one button, and a second button within it would be invalid markup and an
 * unexpected active area. It never hides behind hover either — on an interactive board
 * there is nothing to hover with.
 */
function FavoriteButton({ target, favorites }: { target: TaskbookTarget; favorites: FavoritesController }): ReactNode {
  const marked = favorites.isFavorite(target);
  return (
    <Button active={marked} onClick={() => favorites.toggle(target)}>
      <span className="tasks-mark" aria-hidden="true">
        {marked ? '★' : '☆'}
      </span>
      {tr('Избранное')}
    </Button>
  );
}

/**
 * The mark on a list card: a star in the card's top-right corner, beside its chevron, rather
 * than a labelled button on every one of two hundred cards — the same button repeated down
 * the list outweighed the problems themselves. The button is a full target (`--target`) with
 * the star drawn small inside it; it names the problem so that a screen reader and a test can
 * tell one card's mark from another's. The preview pane keeps the labelled `FavoriteButton`
 * as the explicit action.
 */
function FavoriteStar({ target, title, favorites }: { target: TaskbookTarget; title: string; favorites: FavoritesController }): ReactNode {
  const marked = favorites.isFavorite(target);
  return (
    <button
      type="button"
      className={`favorite-star${marked ? ' is-marked' : ''}`}
      aria-pressed={marked}
      aria-label={marked ? tr('Убрать из избранного: {{0}}', [title]) : tr('Добавить в избранное: {{0}}', [title])}
      onClick={() => favorites.toggle(target)}
    >
      <span aria-hidden="true">{marked ? '★' : '☆'}</span>
    </button>
  );
}

/**
 * The title is assembled at display time: the record holds only codes and a time (D-021). And
 * a draft never has a title of its own — the teacher did not give it one.
 */
export function unreadableDraftTitle(item: DocumentEnvelope): string {
  return tr('Непрочитанный черновик от {{0}}', [catalogDate(item.updatedAt)]);
}

/**
 * The title of a card. For an unread record `payload` is someone else's bytes, not a
 * document, so it cannot be asked for a scene: `sceneDisplayTitle` reads `scene.title` at once.
 */
function cardTitle(item: DocumentEnvelope, kind: SceneCardKind): string {
  if (kind === 'unreadable') return unreadableDraftTitle(item);
  if (item.incompatible) return item.title || tr('Запись без названия');
  return item.title || documentDisplayTitle(item.payload);
}

type SceneCardKind = 'saved' | 'recovery' | 'device' | 'draft' | 'unreadable';

function SceneCard({ item, kind, props }: { item: DocumentEnvelope; kind: SceneCardKind; props: TasksModalProps }): ReactNode {
  const [actions, setActions] = useState(false);
  const device = kind === 'device' || kind === 'draft';
  const unreadable = kind === 'unreadable';
  return (
    <li className="scene-card tasks-scene-card">
      <div className="scene-card__body">
        <strong>{cardTitle(item, kind)}</strong>
        {!item.incompatible ? <p className="tasks-excerpt">{documentStatement(item.payload)}</p> : null}
        {/* For an unread one the date stands right in the title — both in the card and in the file name. */}
        {!unreadable ? (
          <div className="tasks-card-meta">
            <span>{catalogDate(item.updatedAt, kind === 'recovery')}</span>
            {kind !== 'recovery' ? (
              <span className={`sync-badge sync-badge--${device ? 'local' : (item.sync ?? 'local')}`}>
                {syncLabels[device ? 'local' : (item.sync ?? 'local')]}
              </span>
            ) : null}
          </div>
        ) : null}
        {unreadable ? (
          <span>{tr('Записан версией площадки, которая новее этой. Открыть его здесь нельзя — выгрузите файлом.')}</span>
        ) : item.incompatible ? (
          <span>{tr('Прежний формат — можно только выгрузить файлом')}</span>
        ) : null}
        {kind === 'draft' ? <span>{tr('Не сохранена в задачи')}</span> : null}
      </div>
      {/* One card among many: its open action is an ordinary button. The modal's one primary
        is the save of the current work above the list. */}
      <div className="scene-card__actions">
        {item.incompatible ? (
          <Button onClick={() => downloadRawJson(item.payload, unreadable ? unreadableDraftTitle(item) : item.title || 'scene')}>
            {tr('Выгрузить файл')}
          </Button>
        ) : device ? (
          <Button onClick={() => props.onAddDevice(item)}>{tr('Добавить в аккаунт')}</Button>
        ) : (
          <Button onClick={() => (kind === 'recovery' ? (props.onRestore ?? props.onOpen)(item.payload) : props.onOpen(item.payload))}>
            {kind === 'recovery' ? tr('Восстановить') : tr('Открыть')}
          </Button>
        )}
        {!device ? (
          <Button variant="ghost" ariaExpanded={actions} onClick={() => setActions(!actions)}>
            {tr('Действия')}
          </Button>
        ) : null}
      </div>
      {actions ? (
        <div className="tasks-card-secondary">
          {!item.incompatible ? <Button onClick={() => props.onCopy(item.payload)}>{tr('Сохранить копию')}</Button> : null}
          {!unreadable ? (
            <Button
              onClick={() =>
                item.incompatible ? downloadRawJson(item.payload, item.title || 'scene') : downloadJson(item.payload, item.title || 'scene')
              }
            >
              {tr('Скачать файл')}
            </Button>
          ) : null}
          {kind === 'saved' ? (
            <Button variant="danger" onClick={() => props.onDelete(item)}>
              {tr('Удалить')}
            </Button>
          ) : null}
          {unreadable ? (
            <Button variant="danger" onClick={() => props.onDiscardUnreadable?.(item)}>
              {tr('Удалить')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function TasksModal(props: TasksModalProps): ReactNode {
  const {
    current,
    scenes,
    recovery,
    unreadable = [],
    deviceScenes,
    deviceDraft,
    catalog = null,
    signedIn = false,
    online = true,
    onSignIn = () => undefined,
  } = props;
  const hasOwnWork =
    props.currentMeaningful ||
    scenes.length > 0 ||
    recovery.length > 0 ||
    unreadable.length > 0 ||
    deviceScenes.length > 0 ||
    deviceDraft !== null;
  const [localView, setLocalView] = useState(() => initialTasksView(hasOwnWork));
  const view = props.viewState ?? localView;
  const change = (patch: Partial<TasksViewState>) => {
    const next = { ...view, ...patch };
    setLocalView(next);
    props.onViewStateChange?.(next);
  };
  const id = useId();
  const [shown, setShown] = useState(PAGE);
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
  const [favoriteRows, setFavoriteRows] = useState<CatalogPublication[]>([]);
  const [favoriteCursor, setFavoriteCursor] = useState<string | null>(null);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [favoriteError, setFavoriteError] = useState<string | null>(null);
  const favoriteEpoch = useRef(0);
  const requestEpoch = useRef(0);
  const collectionKey = useRef('');
  const previewEpoch = useRef(0);
  const previewKey = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const query = view.section === 'mine' ? view.mineQuery : view.section === 'library' ? view.libraryQuery : view.publicationsQuery;
  const queryField = view.section === 'mine' ? 'mineQuery' : view.section === 'library' ? 'libraryQuery' : 'publicationsQuery';
  useEffect(() => {
    setShown(PAGE);
  }, [
    query,
    view.section,
    view.source,
    view.mine,
    view.sort,
    view.favoritesOnly,
    view.taskKind,
    view.libraryFigure,
    view.libraryMethod,
    view.libraryLevel,
    view.libraryCollection,
  ]);
  useEffect(() => {
    const epoch = ++requestEpoch.current;
    const key = `${view.section}:${view.source}:${view.favoritesOnly}:${view.taskKind}:${query}:${signedIn}`;
    if (collectionKey.current !== key) {
      setPublications([]);
      setCursor(null);
    }
    collectionKey.current = key;
    setPublicError(null);
    setPublicLoading(false);
    setListingConfirm(null);
    setListingBusy(false);
    const needed = view.section === 'publications' || (view.section === 'library' && view.source === 'community' && !view.favoritesOnly);
    if (!needed || !catalog || !online || (view.section === 'publications' && !signedIn)) return;
    setPublicLoading(true);
    const run = async () => {
      try {
        const page = await (view.section === 'publications'
          ? catalog.listOwnPublications({ q: query })
          : catalog.listCatalog({ q: query, taskKind: view.taskKind || undefined }));
        if (epoch === requestEpoch.current) {
          setPublications(page.publications);
          setCursor(page.nextCursor);
        }
      } catch (failure) {
        if (epoch === requestEpoch.current) setPublicError(catalogError(failure));
      } finally {
        if (epoch === requestEpoch.current) setPublicLoading(false);
      }
    };
    const timer = window.setTimeout(() => void run(), query ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      requestEpoch.current += 1;
    };
  }, [catalog, online, signedIn, view.section, view.source, view.favoritesOnly, view.taskKind, query, refresh]);
  useEffect(() => {
    const epoch = ++previewEpoch.current;
    if (previewKey.current !== view.selectedTask) setSelectedPublication(null);
    previewKey.current = view.selectedTask;
    setPreviewError(null);
    setPreviewLoading(false);
    if (!view.selectedTask?.startsWith('publication:') || !catalog || !online) return;
    setPreviewLoading(true);
    void catalog
      .getPublication(view.selectedTask.slice('publication:'.length))
      .then((detail) => {
        if (epoch === previewEpoch.current) setSelectedPublication(detail);
      })
      .catch((failure: unknown) => {
        if (epoch === previewEpoch.current) setPreviewError(catalogError(failure));
      })
      .finally(() => {
        if (epoch === previewEpoch.current) setPreviewLoading(false);
      });
    return () => {
      previewEpoch.current += 1;
    };
  }, [view.selectedTask, catalog, online, refresh]);
  // Split in two: the rail's own counts answer the search and the other filters but never
  // the collection choice itself — otherwise picking «Дополнение 1» would erase the very
  // rows that would let a teacher find their way back to «Все задачи».
  const librarySearchMatches = useMemo(
    () =>
      LIBRARY.filter(
        (task) =>
          matchesLibraryFilters(task, {
            kind: view.taskKind,
            figure: view.libraryFigure,
            method: view.libraryMethod,
            level: view.libraryLevel,
          }) &&
          collectionSearchMatches(`${tr(task.title)} ${libraryStatementText(task)} ${task.focus ? tr(task.focus) : ''}`, view.libraryQuery),
      ),
    [view.taskKind, view.libraryQuery, view.libraryFigure, view.libraryMethod, view.libraryLevel],
  );
  const library = useMemo(
    () => librarySearchMatches.filter((task) => !view.libraryCollection || libraryCollection(task) === view.libraryCollection),
    [librarySearchMatches, view.libraryCollection],
  );
  const collectionCounts = useMemo(() => {
    const counts = new Map<LibraryCollection, number>();
    for (const task of librarySearchMatches) counts.set(libraryCollection(task), (counts.get(libraryCollection(task)) ?? 0) + 1);
    return counts;
  }, [librarySearchMatches]);
  // A collection with no task in the shipped catalogue is not a destination — `supplement-1`
  // joins the rail only once its first task lands (over the whole library, not just a
  // filtered slice: an empty result for the current search must not make it vanish).
  const presentCollections = useMemo(() => libraryCollectionsPresent(LIBRARY), []);
  // Which rows lead the list is decided when the list is built, not while it is on screen:
  // a card that jumped to the top under the teacher's finger would take the row they were
  // about to read with it. The star answers the tap; the order answers the next opening.
  const liveFavorites = useRef(props.favorites.state);
  liveFavorites.current = props.favorites.state;
  const listKey = `${view.section}:${view.source}:${view.favoritesOnly}:${view.taskKind}:${view.libraryFigure}:${view.libraryMethod}:${view.libraryLevel}:${view.libraryCollection}:${query}`;
  const [order, setOrder] = useState(props.favorites.state);
  useEffect(() => {
    setOrder(liveFavorites.current);
  }, [listKey, props.favorites.remoteRevision]);
  const builtinGroups = useMemo(
    () => partitionByFavorite(library, order, (task) => ({ source: 'builtin' as const, id: task.id })),
    [library, order],
  );
  const builtinMarked = view.favoritesOnly ? 0 : builtinGroups.favorites.length;
  const builtinList = view.favoritesOnly ? builtinGroups.favorites : [...builtinGroups.favorites, ...builtinGroups.rest];
  const markedPublications = useMemo(() => order.entries.filter((entry) => entry.source === 'publication').length, [order]);
  // Unread drafts share the showcase with the shelf but not the storage: they cannot be
  // displaced by replaced works, so they come first in the list.
  const ownItems =
    view.mine === 'recovery'
      ? [...unreadable, ...recovery]
      : view.mine === 'device'
        ? deviceDraft
          ? [deviceDraft, ...deviceScenes]
          : deviceScenes
        : scenes;
  const filteredOwn = useMemo(() => filterSceneCollection(ownItems, view.mineQuery, view.sort), [ownItems, view.mineQuery, view.sort]);
  const communityList = view.section === 'library' && view.source === 'community';
  const favoritesFetched = communityList && Boolean(catalog) && online && signedIn && markedPublications > 0;
  useEffect(() => {
    const epoch = ++favoriteEpoch.current;
    setFavoriteRows([]);
    setFavoriteCursor(null);
    setFavoriteError(null);
    setFavoriteLoading(false);
    if (!favoritesFetched || !catalog) return;
    setFavoriteLoading(true);
    const run = async () => {
      try {
        const loaded = await catalog.listFavoritePublications({ q: query, taskKind: view.taskKind || undefined });
        if (epoch === favoriteEpoch.current) {
          setFavoriteRows(loaded.publications);
          setFavoriteCursor(loaded.nextCursor);
        }
      } catch (failure) {
        if (epoch === favoriteEpoch.current) setFavoriteError(catalogError(failure));
      } finally {
        if (epoch === favoriteEpoch.current) setFavoriteLoading(false);
      }
    };
    const timer = window.setTimeout(() => void run(), query ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      favoriteEpoch.current += 1;
    };
  }, [catalog, favoritesFetched, query, view.taskKind, refresh]);
  const builtin = view.selectedTask?.startsWith('builtin:')
    ? LIBRARY.find((task) => task.id === view.selectedTask?.slice('builtin:'.length))
    : null;
  const select = (selectedTask: string) => change({ selectedTask });
  const loadMore = async () => {
    if (!catalog || !cursor || publicLoading) return;
    const epoch = requestEpoch.current;
    setPublicLoading(true);
    setPublicError(null);
    try {
      const next = await (view.section === 'publications'
        ? catalog.listOwnPublications({ q: query, cursor })
        : catalog.listCatalog({ q: query, taskKind: view.taskKind || undefined, cursor }));
      if (epoch === requestEpoch.current) {
        setPublications((old) => [
          ...old,
          ...next.publications.filter((item) => !old.some((prior) => prior.publicationId === item.publicationId)),
        ]);
        setCursor(next.nextCursor);
      }
    } catch (failure) {
      if (epoch === requestEpoch.current) setPublicError(catalogError(failure));
    } finally {
      if (epoch === requestEpoch.current) setPublicLoading(false);
    }
  };
  const loadMoreFavorites = async () => {
    if (!catalog || !favoriteCursor || favoriteLoading) return;
    const epoch = favoriteEpoch.current;
    setFavoriteLoading(true);
    setFavoriteError(null);
    try {
      const next = await catalog.listFavoritePublications({ q: query, taskKind: view.taskKind || undefined, cursor: favoriteCursor });
      if (epoch === favoriteEpoch.current) {
        setFavoriteRows((old) => [
          ...old,
          ...next.publications.filter((item) => !old.some((prior) => prior.publicationId === item.publicationId)),
        ]);
        setFavoriteCursor(next.nextCursor);
      }
    } catch (failure) {
      if (epoch === favoriteEpoch.current) setFavoriteError(catalogError(failure));
    } finally {
      if (epoch === favoriteEpoch.current) setFavoriteLoading(false);
    }
  };
  const listing = async (item: CatalogPublication, listed: boolean) => {
    if (!catalog) return;
    const epoch = requestEpoch.current;
    setListingBusy(true);
    setPublicError(null);
    try {
      const detail = await catalog.setListed(item.publicationId, listed);
      if (epoch !== requestEpoch.current) return;
      setPublications((old) => old.map((row) => (row.publicationId === item.publicationId ? detail : row)));
      setListingConfirm(null);
      if (selectedPublication?.publicationId === detail.publicationId) setSelectedPublication(detail);
    } catch (failure) {
      if (epoch === requestEpoch.current) setPublicError(catalogError(failure));
    } finally {
      if (epoch === requestEpoch.current) setListingBusy(false);
    }
  };
  // Exactly one collection is on screen at a time, so a single sentinel serves them all:
  // the two local lists page through what is already in memory, the shared taskbook and
  // own publications ask the server for the next cursor.
  const favoritesPaged = communityList && view.favoritesOnly;
  const serverPaged = view.section === 'publications' || (communityList && !view.favoritesOnly);
  const localTotal =
    view.section === 'mine' ? filteredOwn.length : view.section === 'library' && view.source === 'builtin' ? builtinList.length : 0;
  const sentinel = useEndlessList(
    listRef,
    favoritesPaged ? Boolean(favoriteCursor) && !favoriteLoading : serverPaged ? Boolean(cursor) && !publicLoading : shown < localTotal,
    favoritesPaged ? favoriteRows.length : serverPaged ? publications.length : shown,
    () => {
      if (favoritesPaged) void loadMoreFavorites();
      else if (serverPaged) void loadMore();
      else setShown((value) => value + PAGE);
    },
  );
  const more = (
    <>
      <div ref={sentinel} className="tasks-sentinel" aria-hidden="true" />
      {favoritesPaged ? (
        favoriteLoading ? (
          <p className="tasks-more" role="status">
            {tr('Загружаем задачи…')}
          </p>
        ) : null
      ) : serverPaged ? (
        publicLoading ? (
          <p className="tasks-more" role="status">
            {tr('Загружаем задачи…')}
          </p>
        ) : null
      ) : shown < localTotal ? (
        <p className="tasks-more">{trRich('Показано {{0}} из {{1}}', [shown, localTotal])}</p>
      ) : null}
    </>
  );
  const searchLabel =
    view.section === 'mine'
      ? tr('Поиск по сохранённым задачам')
      : view.section === 'library'
        ? tr('Поиск по задачнику')
        : tr('Поиск по публикациям');
  const filtersUsed =
    view.section === 'library' &&
    Boolean(view.taskKind || view.libraryFigure || view.libraryMethod || view.libraryLevel || view.favoritesOnly);
  const toolbar = (
    <div className="tasks-toolbar">
      {view.section === 'library' ? (
        <Button active={view.favoritesOnly} onClick={() => change({ favoritesOnly: !view.favoritesOnly, selectedTask: null })}>
          <span className="tasks-mark" aria-hidden="true">
            {view.favoritesOnly ? '★' : '☆'}
          </span>
          {tr('Только избранные')}
        </Button>
      ) : null}
      <label className="tasks-search">
        <span className="sr-only">{searchLabel}</span>
        <input
          className="text-input"
          aria-label={searchLabel}
          placeholder={tr('Название, условие или автор…')}
          value={query}
          onChange={(event) => change({ [queryField]: event.target.value, selectedTask: null })}
        />
      </label>
      {query || filtersUsed ? (
        <Button
          onClick={() =>
            change({
              [queryField]: '',
              taskKind: '',
              libraryFigure: '',
              libraryMethod: '',
              libraryLevel: '',
              favoritesOnly: false,
              selectedTask: null,
            })
          }
        >
          {tr('Сбросить отбор')}
        </Button>
      ) : null}
      {view.section === 'mine' ? (
        <label className="tasks-sort">
          <span className="sr-only">{tr('Порядок задач')}</span>
          <select
            className="text-input"
            aria-label={tr('Порядок задач')}
            value={view.sort}
            onChange={(event) => change({ sort: event.target.value as 'newest' | 'title' })}
          >
            <option value="newest">{tr('Сначала новые')}</option>
            <option value="title">{tr('По названию')}</option>
          </select>
        </label>
      ) : null}
    </div>
  );
  const publicCards = (own: boolean, rows: readonly CatalogPublication[]) => (
    <ul className="tasks-results">
      {rows.map((item) => {
        const target = { source: 'publication' as const, id: item.publicationId };
        const marked = props.favorites.isFavorite(target);
        return (
          <li
            className={own ? 'tasks-publication-card' : 'tasks-publication-card tasks-publication-card--starred'}
            key={item.publicationId}
          >
            <button
              type="button"
              className={`tasks-result${marked ? ' is-favorite' : ''}`}
              aria-pressed={view.selectedTask === `publication:${item.publicationId}`}
              onClick={() => select(`publication:${item.publicationId}`)}
            >
              <span className="tasks-eyebrow">
                {marked ? (
                  <>
                    <span className="tasks-mark" aria-hidden="true">
                      ★
                    </span>
                    <span className="sr-only">{tr('В избранном. ')}</span>
                  </>
                ) : null}
                {trRich('{{0}} · Задача учителя', [getTaskSpec(item.taskKind).title])}
              </span>
              <strong>{item.title}</strong>
              <span className="tasks-excerpt">{item.description}</span>
              <span className="tasks-card-meta">
                {item.authorName ?? tr('Автор не указан')} ·{' '}
                {trRich('{{0}} · Просмотры: {{1}}', [catalogDate(item.publishedAt), item.views.toLocaleString(appLocale())])}
              </span>
              {item.status === 'withdrawn' ? <span className="tasks-status">{tr('Снята с публикации')}</span> : null}
            </button>
            {/* An author's own list is about publishing, not about what they teach from. */}
            {own ? (
              <div className="tasks-card-secondary">
                <CopyPublicationLink publicationId={item.publicationId} />
                <Button
                  disabled={listingBusy || !online}
                  onClick={() => (item.status === 'withdrawn' ? void listing(item, true) : setListingConfirm(item))}
                >
                  {item.status === 'withdrawn' ? tr('Вернуть в задачник') : tr('Убрать из задачника')}
                </Button>
              </div>
            ) : (
              <FavoriteStar target={target} title={item.title} favorites={props.favorites} />
            )}
          </li>
        );
      })}
    </ul>
  );
  /** An empty list has to teach the mark: nobody discovers a filter by finding nothing. */
  const favoritesEmpty = (
    <div className="tasks-empty">
      <h3>{tr('Избранных задач здесь нет')}</h3>
      <p>
        {tr(
          'Отметьте задачу звёздочкой на карточке или кнопкой «Избранное» в её описании — она встанет в начало списка и найдётся по этому отбору.',
        )}
      </p>
      <Button onClick={() => change({ favoritesOnly: false, selectedTask: null })}>{tr('Показать все задачи')}</Button>
    </div>
  );
  // The marked publications are their own page from the server, so a card left far down
  // the shared list still leads it. The pages below drop what the group already shows.
  const restPublications = favoriteRows.length
    ? publications.filter((item) => !favoriteRows.some((row) => row.publicationId === item.publicationId))
    : publications;
  /** Teacher-published tasks: the shared taskbook and the author's own list read alike. */
  const publicSection = (
    <section aria-label={view.section === 'publications' ? tr('Мои публикации') : tr('Задачи учителей')}>
      {!catalog ? (
        <p className="catalog-callout">
          {tr('Задачи учителей и публикация доступны на сайте с подключённым задачником. Готовые задачи работают в этой сборке.')}
        </p>
      ) : !online ? (
        <p className="catalog-callout">{tr('Нет сети. Подключитесь, чтобы загрузить задачи учителей и свои публикации.')}</p>
      ) : view.section === 'publications' && !signedIn ? (
        <p className="catalog-callout">{tr('Войдите, чтобы опубликовать свою задачу и управлять её появлением в задачнике.')}</p>
      ) : favoritesPaged && !signedIn ? (
        <div className="catalog-callout">
          <p>
            {tr(
              'Отмеченные задачи учителей хранятся в аккаунте. Войдите, чтобы увидеть их здесь: отметки, сделанные сейчас, останутся на устройстве, и их можно будет перенести.',
            )}
          </p>
          <Button onClick={onSignIn}>{tr('Войти в аккаунт')}</Button>
        </div>
      ) : favoritesPaged ? (
        <>
          {favoriteRows.length ? (
            <p className="tasks-count" role="status">
              {trRich('Избранных задач учителей: {{0}}', [favoriteRows.length])}
              {favoriteCursor ? tr(' и далее') : ''}
            </p>
          ) : null}
          {publicCards(false, favoriteRows)}
          {favoriteLoading && !favoriteRows.length ? (
            <p role="status">{tr('Загружаем задачи…')}</p>
          ) : !favoriteRows.length && !favoriteError && !favoriteLoading ? (
            favoritesEmpty
          ) : null}
          {favoriteError ? (
            <div role="alert">
              <p>{favoriteError}</p>
              <Button onClick={() => setRefresh(refresh + 1)}>{tr('Повторить загрузку')}</Button>
            </div>
          ) : null}
          {more}
        </>
      ) : (
        <>
          {favoriteRows.length ? (
            <>
              <h4 className="tasks-group">
                {trRich('Избранное · {{0}}', [favoriteRows.length])}
                {favoriteCursor ? tr(' и далее') : ''}
              </h4>
              {publicCards(false, favoriteRows)}
              {restPublications.length ? <h4 className="tasks-group">{tr('Остальные задачи')}</h4> : null}
            </>
          ) : null}
          {restPublications.length ? (
            <p className="tasks-count" role="status">
              {view.section === 'publications' ? tr('Ваших публикаций') : tr('Задач учителей')}: {restPublications.length}
              {cursor ? tr(' и далее') : ''}
            </p>
          ) : null}
          {publicCards(view.section === 'publications', restPublications)}
          {publicLoading && !publications.length ? (
            <p role="status">{tr('Загружаем задачи…')}</p>
          ) : !publications.length && !publicError && !publicLoading && !favoriteRows.length ? (
            <p className="tasks-empty">
              {query
                ? tr('По этому запросу публикаций нет.')
                : view.section === 'publications'
                  ? tr('Вы ещё не публиковали задачи. Начните с текущей задачи.')
                  : tr('Задач учителей пока нет. Можно стать первым автором.')}
            </p>
          ) : null}
          {publicError ? (
            <div role="alert">
              <p>{publicError}</p>
              <Button onClick={() => setRefresh(refresh + 1)}>{tr('Повторить загрузку')}</Button>
            </div>
          ) : null}
          {more}
          {listingConfirm ? (
            <div className="catalog-callout" role="alert">
              <strong>{trRich('Убрать «{{0}}» из задачника?', [listingConfirm.title])}</strong>
              <p>{tr('Задача исчезнет из поиска, но уже выданная ссылка продолжит работать. Вы сможете вернуть её в список.')}</p>
              <Button variant="danger" disabled={listingBusy} onClick={() => void listing(listingConfirm, false)}>
                {tr('Убрать из общего списка')}
              </Button>
              <Button disabled={listingBusy} onClick={() => setListingConfirm(null)}>
                {tr('Отмена')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
  const builtinCard = (task: LibraryTask) => {
    const target = { source: 'builtin' as const, id: task.id };
    const marked = props.favorites.isFavorite(target);
    return (
      <li key={task.id} className="tasks-publication-card tasks-publication-card--starred">
        <button
          type="button"
          className={`tasks-result library-item${marked ? ' is-favorite' : ''}`}
          aria-pressed={view.selectedTask === `builtin:${task.id}`}
          onClick={() => select(`builtin:${task.id}`)}
        >
          <span className="tasks-eyebrow">
            {marked ? (
              <>
                <span className="tasks-mark" aria-hidden="true">
                  ★
                </span>
                <span className="sr-only">{tr('В избранном. ')}</span>
              </>
            ) : null}
            {getTaskSpec(task.kind).title} · {libraryLevelLabel(task)}
            {libraryCollection(task) !== 'core' ? <span className="tasks-collection-chip">{libraryCollectionLabel(task)}</span> : null}
          </span>
          <strong className="library-item__title">{tr(task.title)}</strong>
          <span className="tasks-excerpt library-item__statement">{libraryStatementText(task)}</span>
          <span className="school-task-meta">
            {libraryMethods(task)
              .map((method) => libraryMethodLabel(task, method))
              .join(' · ')}
          </span>
        </button>
        <FavoriteStar target={target} title={tr(task.title)} favorites={props.favorites} />
      </li>
    );
  };
  const builtinRest = builtinList.slice(builtinMarked, shown);
  const builtinSection = (
    <section aria-label={tr('Готовые задачи')}>
      <p className="tasks-count" role="status">
        {view.favoritesOnly ? tr('Избранных готовых задач') : tr('Готовых задач')}: {builtinList.length}
      </p>
      {builtinList.length ? (
        <>
          {builtinMarked ? (
            <>
              <h4 className="tasks-group">{trRich('Избранное · {{0}}', [builtinMarked])}</h4>
              <ul className="tasks-results">{builtinList.slice(0, Math.min(shown, builtinMarked)).map(builtinCard)}</ul>
              {builtinRest.length ? <h4 className="tasks-group">{tr('Остальные задачи')}</h4> : null}
            </>
          ) : null}
          {builtinRest.length ? <ul className="tasks-results">{builtinRest.map(builtinCard)}</ul> : null}
          {more}
        </>
      ) : view.favoritesOnly ? (
        favoritesEmpty
      ) : (
        <p className="tasks-empty">{tr('Готовых задач по этому запросу нет. Измените запрос или фильтры.')}</p>
      )}
    </section>
  );
  const detail = (
    <aside className={`tasks-detail${builtin ? ' tasks-detail--school' : ''}`} aria-label={tr('Просмотр задачи')}>
      {view.selectedTask ? <Button onClick={() => change({ selectedTask: null })}>{tr('Назад к списку')}</Button> : null}
      {builtin ? (
        <>
          <article className="catalog-detail school-task-preview">
            <div className="tasks-eyebrow">{trRich('Готовая задача · {{0}}', [getTaskSpec(builtin.kind).title])}</div>
            <h3>{tr(builtin.title)}</h3>
            {/* The statement comes first — it is what a teacher reads first — and the picture
            follows it, smaller, for the figure it names. */}
            <p className="catalog-statement">{libraryStatementText(builtin)}</p>
            <TaskFigurePreview task={builtin} />
            <div className="school-task-details">
              <span className="school-task-level">{libraryLevelLabel(builtin)}</span>
              {libraryCollection(builtin) !== 'core' ? <p>{trRich('Сборник: {{0}}', [libraryCollectionLabel(builtin)])}</p> : null}
              {builtin.focus ? <p>{tr(builtin.focus)}</p> : null}
              <p>
                <strong>{tr('Способы решения:')}</strong>{' '}
                {libraryMethods(builtin)
                  .map((method) => libraryMethodLabel(builtin, method))
                  .join(' · ')}
                .
              </p>
              {view.libraryMethod ? (
                <p>
                  {tr('На доске будет выбран способ «')}
                  {libraryMethodLabel(builtin, libraryMethodCode(view.libraryMethod))}».
                </p>
              ) : null}
            </div>
            <TaskDiscussion
              key={`builtin:${builtin.id}`}
              target={{ source: 'builtin', id: builtin.id }}
              catalog={catalog}
              signedIn={signedIn}
              online={online}
              onSignIn={onSignIn}
            />
          </article>
          <div className="school-task-preview__actions">
            {/* One row, not one column: a second full-width button ate the whole statement
            above it on a 700-pixel-tall screen. */}
            <div className="school-task-preview__row">
              <Button
                variant="primary"
                onClick={() =>
                  props.onPickTask(
                    view.libraryMethod && libraryMethods(builtin).includes(libraryMethodCode(view.libraryMethod))
                      ? { ...builtin, method: libraryMethodCode(view.libraryMethod) }
                      : builtin,
                  )
                }
              >
                {tr('Открыть задачу')}
              </Button>
              <FavoriteButton target={{ source: 'builtin', id: builtin.id }} favorites={props.favorites} />
            </div>
            <p className="hint">{tr('Откроется ваша независимая копия. Ответ можно раскрыть на доске.')}</p>
          </div>
        </>
      ) : selectedPublication ? (
        <PublicationDetails
          publication={selectedPublication}
          catalog={catalog}
          signedIn={signedIn}
          online={online}
          onSignIn={onSignIn}
          onOpen={() => props.onOpenPublication?.(selectedPublication)}
          favorite={
            <FavoriteButton target={{ source: 'publication', id: selectedPublication.publicationId }} favorites={props.favorites} />
          }
        />
      ) : view.selectedTask?.startsWith('publication:') && !online ? (
        <p className="catalog-callout">{tr('Нет сети. Подключитесь, чтобы загрузить эту задачу.')}</p>
      ) : previewLoading ? (
        <p role="status">{tr('Загружаем задачу…')}</p>
      ) : previewError ? (
        <div role="alert">
          <p>{previewError}</p>
          <Button onClick={() => setRefresh(refresh + 1)}>{tr('Повторить')}</Button>
        </div>
      ) : (
        <div className="tasks-preview-empty">
          <h3>{tr('Сначала познакомьтесь с задачей')}</h3>
          <p>
            {tr(
              'Выберите карточку, чтобы прочитать условие и обсуждение. «Открыть задачу» создаёт вашу независимую копию: задача на доске останется на месте, а ответ — скрытым.',
            )}
          </p>
        </div>
      )}
    </aside>
  );
  const browser = (list: ReactNode) => (
    <div className={`tasks-browser${view.selectedTask ? ' has-selection' : ''}`}>
      <div className="tasks-browser__list" ref={listRef}>
        {list}
      </div>
      {detail}
    </div>
  );
  return (
    <Modal title={tr('Библиотека')} onClose={props.onClose} wide>
      <div className="tasks-workspace">
        {props.guidance}
        <Tabs
          id={`${id}-main`}
          label={tr('Раздел библиотеки')}
          value={view.section}
          items={[
            { value: 'library', label: tr('Задачник') },
            { value: 'mine', label: tr('Сохранённые задачи') },
            { value: 'publications', label: tr('Мои публикации') },
          ]}
          onChange={(section) => change({ section, selectedTask: null })}
        />
        <section role="tabpanel" id={`${id}-main-panel`} aria-labelledby={`${id}-main-${view.section}`}>
          {view.section === 'library' ? (
            <div className="tasks-library">
              <CollectionsRail
                view={view}
                change={change}
                allCount={librarySearchMatches.length}
                counts={collectionCounts}
                present={presentCollections}
              />
              <div className="tasks-library__main">
                {toolbar}
                <div className="tasks-filters">
                  <select
                    className="text-input tasks-kind"
                    aria-label={tr('Тип задачи')}
                    value={view.taskKind}
                    onChange={(event) => change({ taskKind: event.target.value as TaskKind | '', selectedTask: null })}
                  >
                    <option value="">{tr('Все типы задач')}</option>
                    {offeredTaskSpecs(view.taskKind || undefined).map((spec) => (
                      <option key={spec.kind} value={spec.kind}>
                        {spec.title}
                      </option>
                    ))}
                  </select>
                  {view.source === 'builtin' ? (
                    <>
                      <select
                        className="text-input"
                        aria-label={tr('Фигура в задачнике')}
                        value={view.libraryFigure}
                        onChange={(event) => change({ libraryFigure: event.target.value as LibraryFigure | '', selectedTask: null })}
                      >
                        <option value="">{tr('Все фигуры')}</option>
                        {LIBRARY_FIGURES.map((figure) => (
                          <option key={figure.id} value={figure.id}>
                            {figure.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className="text-input"
                        aria-label={tr('Способ решения в задачнике')}
                        value={view.libraryMethod}
                        onChange={(event) => change({ libraryMethod: event.target.value as LibraryMethodFilter | '', selectedTask: null })}
                      >
                        <option value="">{tr('Все способы')}</option>
                        {LIBRARY_METHODS.map((method) => (
                          <option key={method.id} value={method.id}>
                            {method.label}
                          </option>
                        ))}
                      </select>
                      <select
                        className="text-input"
                        aria-label={tr('Уровень в задачнике')}
                        value={view.libraryLevel}
                        onChange={(event) => change({ libraryLevel: event.target.value as LibraryLevel | '', selectedTask: null })}
                      >
                        <option value="">{tr('Все уровни')}</option>
                        {LIBRARY_LEVELS.map((level) => (
                          <option key={level.id} value={level.id}>
                            {level.label}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : null}
                </div>
                {props.favorites.deviceOffer.length ? (
                  <div className="catalog-callout tasks-transfer">
                    <strong>{tr('Перенести избранное с этого устройства?')}</strong>
                    <p>
                      {trRich(
                        'До входа в аккаунт здесь отмечено задач: {{0}}. Отметки останутся на устройстве; в аккаунте они появятся только после переноса.',
                        [props.favorites.deviceOffer.length],
                      )}
                    </p>
                    <Button variant="primary" onClick={props.favorites.transferDevice}>
                      {tr('Перенести в аккаунт')}
                    </Button>
                    <Button onClick={props.favorites.dismissDeviceOffer}>{tr('Не переносить')}</Button>
                  </div>
                ) : null}
                {props.favorites.error ? (
                  <p className="field-error" role="alert">
                    {props.favorites.error}
                  </p>
                ) : null}
                {browser(view.source === 'builtin' ? builtinSection : publicSection)}
              </div>
            </div>
          ) : view.section === 'publications' ? (
            <>
              <div className="tasks-publications-heading">
                <p>{tr('Ваши задачи в общем задачнике. Ссылки, созданные через «Поделиться задачей», хранятся отдельно в аккаунте.')}</p>
                {signedIn ? (
                  <Button variant="primary" disabled={!catalog || !online} onClick={() => props.onPublish?.(current)}>
                    {tr('Опубликовать текущую задачу')}
                  </Button>
                ) : (
                  <Button disabled={!catalog} onClick={onSignIn}>
                    {tr('Войти для публикации')}
                  </Button>
                )}
              </div>
              {toolbar}
              {browser(publicSection)}
            </>
          ) : (
            <>
              <section className="current-work tasks-current" aria-label={tr('Текущая работа')}>
                <div>
                  <span className="tasks-eyebrow">
                    {tr('Сейчас на доске · ')}
                    {props.currentNamed ? tr('Открытая задача') : tr('Черновик')}
                  </span>
                  <strong>{documentDisplayTitle(current)}</strong>
                  <span>{props.currentStatus}</span>
                </div>
                <div className="scene-card__actions">
                  <Button onClick={props.onClose}>{tr('Продолжить работу')}</Button>
                  <Button variant="primary" onClick={props.onSaveCurrent}>
                    {tr('Сохранить')}
                  </Button>
                  <Button onClick={() => props.onCopy(current)}>{tr('Сохранить копию')}</Button>
                </div>
              </section>
              <Tabs
                id={`${id}-mine`}
                label={tr('Моя работа')}
                value={view.mine}
                items={[
                  { value: 'saved', label: tr('Сохранённые · {{0}}', [scenes.length]) },
                  { value: 'recovery', label: tr('Восстановление · {{0}}', [recovery.length + unreadable.length]) },
                  ...(deviceDraft || deviceScenes.length > 0
                    ? [{ value: 'device' as const, label: tr('На устройстве · {{0}}', [deviceScenes.length + (deviceDraft ? 1 : 0)]) }]
                    : []),
                ]}
                onChange={(mine) => change({ mine })}
              />
              {toolbar}
              <div
                className={`scenes-section${view.mine === 'device' ? ' device-library' : ''}`}
                role="tabpanel"
                id={`${id}-mine-panel`}
                aria-labelledby={`${id}-mine-${view.mine}`}
                ref={listRef}
              >
                {view.mine === 'recovery' ? (
                  <p className="catalog-callout">
                    {tr(
                      'Здесь последние пять работ, которые вы заменили другой задачей. Каждая работа занимает одно место — сохраняется её последнее состояние. Восстановление сохранит текущую работу в этом же разделе.',
                    )}
                    {unreadable.length > 0
                      ? tr(' Здесь же лежат черновики, которые площадка не смогла открыть: их можно только выгрузить файлом.')
                      : ''}
                  </p>
                ) : view.mine === 'device' ? (
                  <p className="catalog-callout">
                    {tr('Эти задачи остались на устройстве. Добавьте нужные в аккаунт; исходники сохранятся здесь.')}
                  </p>
                ) : (
                  <p className="tasks-count" role="status">
                    {trRich('Сохранённых задач: {{0}}', [filteredOwn.length])}
                    {props.loading ? tr(' и далее') : ''}
                  </p>
                )}
                {props.loading ? <p role="status">{tr('Загружаем все сохранённые задачи для поиска…')}</p> : null}
                {props.loadError ? (
                  <div role="alert">
                    <p>{props.loadError}</p>
                    <Button onClick={props.onRetry}>{tr('Повторить загрузку')}</Button>
                  </div>
                ) : null}
                {filteredOwn.length ? (
                  <>
                    <ul className="scene-cards">
                      {filteredOwn.slice(0, shown).map((item, index) => (
                        <SceneCard
                          key={`${view.mine}:${item.documentId}:${item.updatedAt}:${index}`}
                          item={item}
                          kind={
                            view.mine === 'device'
                              ? item === deviceDraft
                                ? 'draft'
                                : 'device'
                              : view.mine === 'recovery' && unreadable.includes(item)
                                ? 'unreadable'
                                : view.mine
                          }
                          props={props}
                        />
                      ))}
                    </ul>
                    {more}
                  </>
                ) : !props.loading && !props.loadError ? (
                  <div className="tasks-empty">
                    <h3>
                      {query
                        ? tr('По этому запросу ничего не найдено')
                        : view.mine === 'recovery'
                          ? tr('Заменённых работ пока нет')
                          : tr('Сохраните задачу для следующего урока')}
                    </h3>
                    <p>
                      {query
                        ? tr('Попробуйте другие слова или сбросьте поиск.')
                        : view.mine === 'recovery'
                          ? tr('Когда вы откроете другую задачу, предыдущая работа появится здесь.')
                          : tr(
                              'Нажмите «Сохранить», чтобы вернуться к этой задаче на следующем уроке, или начните с готовой задачи из задачника.',
                            )}
                    </p>
                    {view.mine === 'saved' && !query ? (
                      <Button onClick={() => change({ section: 'library' })}>{tr('Открыть задачник')}</Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </section>
        <footer className="tasks-footer">
          <div>
            <Button onClick={props.onImport}>{tr('Открыть файл')}</Button>
            <Button onClick={props.onExport}>{tr('Скачать архив')}</Button>
          </div>
          <span>{tr('Файлы и готовые задачи доступны без аккаунта.')}</span>
        </footer>
      </div>
    </Modal>
  );
}
