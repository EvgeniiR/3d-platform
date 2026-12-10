import { appLocale } from '../i18n/locale';
import { trRich } from './trRich';
import { tr } from '../i18n/messages';
import { PracticeExitButton } from './help/PracticeExitButton';
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReadDocumentEnvelope as DocumentEnvelope, DocumentState, SceneSyncState } from '../app/document';
import type { CatalogBackend, CatalogDetail, CatalogPublication, TaskbookTarget } from '../app/catalog';
import { partitionByFavorite } from '../app/favorites';
import type { FavoritesController } from '../app/useFavorites';
import { downloadJson, downloadRawJson, parseDocument } from '../app/persist';
import { jsonIdentity } from '../app/jsonIdentity';
import { documentDisplayTitle } from '../app/displayTitle';
import { LIBRARY, libraryStatementText, type LibraryTask } from '../tasks/library';
import { PRESENTATIONS } from '../tasks/presentations';
import { offeredTaskSpecs } from '../solve/kindActivation';
import { getTaskSpec, type TaskKind } from '../solve/types';
import {
  LIBRARY_FIGURES,
  LIBRARY_LEVELS,
  LIBRARY_METHODS,
  libraryCollection,
  libraryCollectionLabel,
  libraryFigure,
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
import './tasks.css';
import { Button } from './atoms';
import { Modal } from './Modals';
import { catalogDate, catalogError, CopyPublicationLink, PublicationDetails, TaskDiscussion } from './Catalog';
import { documentStatement, filterSceneCollection, collectionSearchMatches } from './taskCollection';
import { TaskFigurePreview } from './TaskFigurePreview';

/** Rows revealed at once as the list scrolls. */
const PAGE = 24;

export interface TasksViewState {
  section: 'mine' | 'library' | 'publications' | 'presentations';
  mine: 'saved' | 'recovery' | 'unreadable' | 'device';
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
  /** Which collection the filter selects; `''` is “All problems”, across every collection. */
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
  onExitPractice?: () => void;
  onOpen: (document: DocumentState, saved?: DocumentEnvelope) => void;
  onRestore?: (document: DocumentState) => void;
  onCopy: (document: DocumentState) => void;
  onSaveCurrent: () => void;
  saveAsCopy?: boolean;
  onRename?: (envelope: DocumentEnvelope) => void;
  onAddDevice: (envelope: DocumentEnvelope) => void;
  onDelete: (envelope: DocumentEnvelope) => void;
  onPickTask: (task: LibraryTask) => void;
  onDiscardUnreadable?: (envelope: DocumentEnvelope) => void;
  onNew?: () => void;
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
  return tr('Нечитаемый черновик от {{0}}', [catalogDate(item.updatedAt)]);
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
  const readFailure = useMemo(() => {
    if (!item.incompatible && !unreadable) return '';
    const parsed = parseDocument(item.payload);
    return parsed.ok
      ? ''
      : parsed.errors
          .slice(0, 3)
          .map((issue) => issue.message)
          .join(' · ');
  }, [item, unreadable]);
  const openNow =
    kind === 'saved' &&
    item.documentId === props.current.documentId &&
    item.revision === props.current.revision &&
    jsonIdentity(item.payload) === jsonIdentity(props.current);
  return (
    <li className="scene-card tasks-scene-card">
      <div className="scene-card__body">
        <strong>{cardTitle(item, kind)}</strong>
        {!item.incompatible && !unreadable ? <p className="tasks-excerpt">{documentStatement(item.payload)}</p> : null}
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
          <span>{tr('Не удалось прочитать документ этой версией площадки. Скачайте оригинал для восстановления.')}</span>
        ) : item.incompatible ? (
          <span>{tr('Документ недоступен в этой версии. Скачайте оригинал для восстановления.')}</span>
        ) : null}
        {readFailure ? <p className="tasks-read-failure">{readFailure}</p> : null}
        {kind === 'draft' ? <span>{tr('Не сохранена в задачи')}</span> : null}
      </div>
      {/* One card among many: its open action is an ordinary button. The modal's one primary
        is the save of the current work above the list. */}
      <div className="scene-card__actions">
        {item.incompatible || unreadable ? (
          <Button onClick={() => downloadRawJson(item.payload, unreadable ? unreadableDraftTitle(item) : item.title || 'scene')}>
            {tr('Выгрузить файл')}
          </Button>
        ) : device ? (
          <Button onClick={() => props.onAddDevice(item)}>{tr('Добавить в аккаунт')}</Button>
        ) : (
          <Button
            onClick={() =>
              openNow
                ? props.onClose()
                : kind === 'recovery'
                  ? (props.onRestore ?? props.onOpen)(item.payload)
                  : props.onOpen(item.payload, item)
            }
          >
            {openNow ? tr('Открыта сейчас') : kind === 'recovery' ? tr('Восстановить копию') : tr('Открыть')}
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
          {!item.incompatible && !unreadable ? <Button onClick={() => props.onCopy(item.payload)}>{tr('Сохранить копию')}</Button> : null}
          {!unreadable ? (
            <Button
              onClick={() =>
                item.incompatible ? downloadRawJson(item.payload, item.title || 'scene') : downloadJson(item.payload, item.title || 'scene')
              }
            >
              {tr('Скачать файл')}
            </Button>
          ) : null}
          {kind === 'saved' && !item.incompatible && props.onRename ? (
            <Button onClick={() => props.onRename?.(item)}>{tr('Переименовать…')}</Button>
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
  const [selectionNotice, setSelectionNotice] = useState(false);
  const change = (patch: Partial<TasksViewState>) => {
    const next = { ...view, ...patch };
    // A filter change keeps a matching preview; a different result set cannot retain
    // an unrelated task. Explicit Close preview is navigation, not a filter change.
    const filtering = Object.keys(patch).some((key) => !['selectedTask', 'mine'].includes(key));
    if (view.selectedTask && filtering) {
      const task = view.selectedTask.startsWith('builtin:') ? LIBRARY.find((item) => `builtin:${item.id}` === view.selectedTask) : null;
      const matches =
        task &&
        next.section === 'library' &&
        next.source === 'builtin' &&
        matchesLibraryFilters(task, {
          kind: next.taskKind,
          figure: next.libraryFigure,
          method: next.libraryMethod,
          level: next.libraryLevel,
        }) &&
        (!next.libraryCollection || libraryCollection(task) === next.libraryCollection) &&
        (!next.favoritesOnly || props.favorites.isFavorite({ source: 'builtin', id: task.id })) &&
        collectionSearchMatches(`${tr(task.title)} ${libraryStatementText(task)} ${task.focus ? tr(task.focus) : ''}`, next.libraryQuery);
      next.selectedTask = matches ? view.selectedTask : null;
      setSelectionNotice(!matches && next.section === view.section);
    } else setSelectionNotice(false);
    setLocalView(next);
    props.onViewStateChange?.(next);
  };
  const id = useId();
  const [moreFilters, setMoreFilters] = useState(false);
  const [discussionOpen, setDiscussionOpen] = useState(false);
  useEffect(() => setDiscussionOpen(false), [view.selectedTask]);
  const [shown, setShown] = useState(PAGE);
  const [publications, setPublications] = useState<CatalogPublication[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selectedPublication, setSelectedPublication] = useState<CatalogDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewRefresh, setPreviewRefresh] = useState(0);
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
  const detailRef = useRef<HTMLElement | null>(null);
  const returnCard = useRef<HTMLButtonElement | null>(null);
  const listScroll = useRef(0);
  const surfaceScroll = useRef<{ element: HTMLElement; top: number }[]>([]);
  const restoreResultsFocus = useRef(false);
  const previousSelection = useRef(view.selectedTask);
  useLayoutEffect(() => {
    if (view.selectedTask) {
      surfaceScroll.current.forEach(({ element }) => {
        element.scrollTop = 0;
      });
      detailRef.current?.focus();
    } else if (previousSelection.current && restoreResultsFocus.current) {
      if (listRef.current) listRef.current.scrollTop = listScroll.current;
      surfaceScroll.current.forEach(({ element, top }) => {
        element.scrollTop = top;
      });
      if (returnCard.current?.isConnected) {
        const card = returnCard.current;
        card.focus({ preventScroll: true });
        const bounds = card.getBoundingClientRect();
        const listBounds = listRef.current?.getBoundingClientRect();
        const surface = card.closest('[role="tabpanel"]')?.getBoundingClientRect();
        const top = Math.max(listBounds?.top ?? 0, surface?.top ?? 0);
        const bottom = Math.min(listBounds?.bottom ?? window.innerHeight, surface?.bottom ?? window.innerHeight);
        // Closing a split preview widens the grid. Keep the chosen row reachable if
        // that reflow moves it beyond the restored scroll position.
        if (bounds.top < top || bounds.bottom > bottom) card.scrollIntoView?.({ block: 'nearest' });
      }
    }
    restoreResultsFocus.current = false;
    previousSelection.current = view.selectedTask;
  }, [view.selectedTask]);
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
  }, [view.selectedTask, catalog, online, previewRefresh]);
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
    view.mine === 'unreadable'
      ? unreadable
      : view.mine === 'recovery'
        ? recovery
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
  const closePreview = () => {
    restoreResultsFocus.current = true;
    change({ selectedTask: null });
  };
  const select = (selectedTask: string, card: HTMLButtonElement) => {
    listScroll.current = listRef.current?.scrollTop ?? 0;
    surfaceScroll.current = [];
    let ancestor = listRef.current?.parentElement;
    while (ancestor && !ancestor.classList.contains('modal')) {
      surfaceScroll.current.push({ element: ancestor, top: ancestor.scrollTop });
      ancestor = ancestor.parentElement;
    }
    returnCard.current = card;
    change({ selectedTask });
  };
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
      setSelectedPublication((currentDetail) => (currentDetail?.publicationId === detail.publicationId ? detail : currentDetail));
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
    Boolean(
      view.taskKind ||
      view.libraryCollection ||
      view.favoritesOnly ||
      (view.source === 'builtin' && (view.libraryFigure || view.libraryMethod || view.libraryLevel)),
    );
  const additionalFilterCount =
    Number(Boolean(view.libraryMethod)) + Number(Boolean(view.libraryLevel)) + Number(Boolean(view.libraryCollection));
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
              libraryCollection: '',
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
              data-task-key={`publication:${item.publicationId}`}
              onClick={(event) => select(`publication:${item.publicationId}`, event.currentTarget)}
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
                {trRich('{{0}} · Открытия: {{1}}', [catalogDate(item.publishedAt), item.views.toLocaleString(appLocale())])}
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
          data-task-key={`builtin:${task.id}`}
          onClick={(event) => select(`builtin:${task.id}`, event.currentTarget)}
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
          <span className="school-task-meta">{LIBRARY_FIGURES.find((figure) => figure.id === libraryFigure(task))?.label}</span>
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
    <aside
      ref={detailRef}
      tabIndex={-1}
      className={`tasks-detail${builtin ? ' tasks-detail--school' : ''}`}
      aria-label={tr('Просмотр задачи')}
    >
      <Button onClick={closePreview}>
        <span className="tasks-preview-back">{tr('Назад к результатам')}</span>
        <span className="tasks-preview-close">{tr('Закрыть просмотр')}</span>
      </Button>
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
                <p>{tr('На доске будет выбран способ «{{0}}».', [libraryMethodLabel(builtin, libraryMethodCode(view.libraryMethod))])}</p>
              ) : null}
            </div>
            <Button ariaExpanded={discussionOpen} onClick={() => setDiscussionOpen(!discussionOpen)}>
              {tr('Оценки и обсуждение')}
            </Button>
            {discussionOpen ? (
              <TaskDiscussion
                key={`builtin:${builtin.id}`}
                target={{ source: 'builtin', id: builtin.id }}
                catalog={catalog}
                signedIn={signedIn}
                online={online}
                onSignIn={onSignIn}
              />
            ) : null}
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
                {tr('Открыть копию')}
              </Button>
              <FavoriteButton target={{ source: 'builtin', id: builtin.id }} favorites={props.favorites} />
            </div>
            <p className="hint">{tr('Откроется ваша независимая копия. Ответ можно раскрыть на доске.')}</p>
          </div>
        </>
      ) : selectedPublication && `publication:${selectedPublication.publicationId}` === view.selectedTask ? (
        <PublicationDetails
          key={selectedPublication.publicationId}
          discussionOnDemand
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
          <Button onClick={() => setPreviewRefresh((value) => value + 1)}>{tr('Повторить')}</Button>
        </div>
      ) : (
        <p role="status">{tr('Выбранная задача недоступна. Вернитесь к результатам и выберите другую.')}</p>
      )}
    </aside>
  );
  const browser = (list: ReactNode) => (
    <div className={`tasks-browser${view.selectedTask ? ' has-selection' : ''}`}>
      <div className="tasks-browser__list" ref={listRef}>
        {list}
      </div>
      {view.selectedTask ? detail : null}
    </div>
  );
  return (
    <Modal
      title={tr('Библиотека')}
      onClose={props.onClose}
      closeText={tr('К чертежу')}
      headerActions={
        props.onExitPractice ? (
          <PracticeExitButton onExit={props.onExitPractice} />
        ) : (
          <>
            {props.onNew ? <Button onClick={props.onNew}>{tr('Новая задача')}</Button> : null}
            <Button onClick={props.onImport}>{tr('Открыть файл')}</Button>
          </>
        )
      }
      wide
    >
      <div className="tasks-workspace">
        {props.guidance}
        <Tabs
          id={`${id}-main`}
          label={tr('Раздел библиотеки')}
          value={view.section}
          items={[
            { value: 'library', label: tr('Задачник') },
            { value: 'mine', label: tr('Мои задачи') },
            { value: 'publications', label: tr('Мои публикации') },
            { value: 'presentations', label: tr('Презентации') },
          ]}
          onChange={(section) => change({ section, selectedTask: null })}
        />
        <section role="tabpanel" id={`${id}-main-panel`} aria-labelledby={`${id}-main-${view.section}`}>
          {view.section === 'library' ? (
            <div className="tasks-library">
              <div className="tasks-library__main">
                <div className="tasks-source" role="group" aria-label={tr('Источник задач')}>
                  <Button active={view.source === 'builtin'} onClick={() => change({ source: 'builtin', selectedTask: null })}>
                    {tr('Готовые задачи')}
                  </Button>
                  <Button active={view.source === 'community'} onClick={() => change({ source: 'community', selectedTask: null })}>
                    {tr('Задачи учителей')}
                  </Button>
                </div>
                {toolbar}
                {selectionNotice ? (
                  <p className="tasks-selection-notice" role="status">
                    {tr('Выбранная задача вне результатов. Измените отбор или выберите другую.')}
                  </p>
                ) : null}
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
                      <Button
                        ariaExpanded={moreFilters}
                        ariaControls={moreFilters ? `${id}-more-filters` : undefined}
                        onClick={() => setMoreFilters(!moreFilters)}
                      >
                        {tr('Ещё фильтры')}
                        {additionalFilterCount ? ` · ${additionalFilterCount}` : ''}
                      </Button>
                    </>
                  ) : null}
                </div>
                {view.source === 'builtin' && moreFilters ? (
                  <div className="tasks-filters tasks-filters--more" id={`${id}-more-filters`}>
                    <select
                      className="text-input"
                      aria-label={tr('Сборник в задачнике')}
                      value={view.libraryCollection}
                      onChange={(event) => change({ libraryCollection: event.target.value as LibraryCollection | '', selectedTask: null })}
                    >
                      <option value="">{tr('Все сборники')}</option>
                      {presentCollections.map((collection) => (
                        <option key={collection.id} value={collection.id}>
                          {collection.label}
                          {collection.subtitle ? ` · ${collection.subtitle}` : ''}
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
                  </div>
                ) : null}
                {view.source === 'builtin' && additionalFilterCount > 0 ? (
                  <div className="tasks-active-filters" aria-label={tr('Выбранные фильтры')}>
                    {view.libraryCollection ? (
                      <Button variant="ghost" onClick={() => change({ libraryCollection: '', selectedTask: null })}>
                        {tr('Сборник: {{0}}', [presentCollections.find((item) => item.id === view.libraryCollection)?.label ?? ''])} ·{' '}
                        {tr('Убрать')}
                      </Button>
                    ) : null}
                    {view.libraryMethod ? (
                      <Button variant="ghost" onClick={() => change({ libraryMethod: '', selectedTask: null })}>
                        {tr('Способ решения: {{0}}', [LIBRARY_METHODS.find((method) => method.id === view.libraryMethod)?.label ?? ''])} ·{' '}
                        {tr('Убрать')}
                      </Button>
                    ) : null}
                    {view.libraryLevel ? (
                      <Button variant="ghost" onClick={() => change({ libraryLevel: '', selectedTask: null })}>
                        {tr('Уровень: {{0}}', [LIBRARY_LEVELS.find((level) => level.id === view.libraryLevel)?.label ?? ''])} ·{' '}
                        {tr('Убрать')}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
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
          ) : view.section === 'presentations' ? (
            <>
              <p className="tasks-presentations-note">{tr('Презентация откроется в новой вкладке, а ваша работа останется здесь.')}</p>
              <ul className="scene-cards">
                {PRESENTATIONS.map((item) => (
                  <li key={item.id} className="scene-card tasks-scene-card">
                    <div className="scene-card__body">
                      <strong>{tr(item.title)}</strong>
                      <span>{tr(item.summary)}</span>
                    </div>
                    {/* A link, so that the new tab is the browser's own and the board here stays as it is. */}
                    <a className="btn hit-target btn--primary btn--md" href={`#presentation=${item.id}`} target="_blank" rel="noopener">
                      {tr('Открыть в новой вкладке')}
                    </a>
                  </li>
                ))}
              </ul>
            </>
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
                    {props.saveAsCopy ? tr('Сохранить копию') : tr('Сохранить')}
                  </Button>
                  <Button onClick={() => props.onCopy(current)}>{tr('Сохранить копию…')}</Button>
                </div>
              </section>
              <Tabs
                id={`${id}-mine`}
                label={tr('Моя работа')}
                value={view.mine}
                items={[
                  { value: 'saved', label: tr('Сохранённые · {{0}}', [scenes.length]) },
                  { value: 'recovery', label: tr('Недавние замены · {{0}}', [recovery.length]) },
                  { value: 'unreadable', label: tr('Файлы для восстановления · {{0}}', [unreadable.length]) },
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
                {view.mine === 'unreadable' ? (
                  <p className="catalog-callout">
                    {tr(
                      'Эти файлы не удалось прочитать. Скачайте оригинал, чтобы открыть его подходящей версией площадки. Удаление требует подтверждения.',
                    )}
                  </p>
                ) : view.mine === 'recovery' ? (
                  <p className="catalog-callout">
                    {tr(
                      'Здесь последние пять работ, которые вы заменили другой задачей. Каждая работа занимает одно место — сохраняется её последнее состояние. Восстановление сохранит текущую работу в этом же разделе.',
                    )}
                  </p>
                ) : view.mine === 'device' ? (
                  <p className="catalog-callout">
                    {tr('Эти задачи остались на устройстве. Добавьте нужные в аккаунт; оригиналы сохранятся здесь.')}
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
                              : view.mine === 'unreadable'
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
                        : view.mine === 'unreadable'
                          ? tr('Файлов для восстановления нет')
                          : view.mine === 'recovery'
                            ? tr('Заменённых работ пока нет')
                            : tr('Сохраните задачу для следующего урока')}
                    </h3>
                    <p>
                      {query
                        ? tr('Попробуйте другие слова или сбросьте поиск.')
                        : view.mine === 'unreadable'
                          ? tr('Все сохранённые файлы доступны для работы.')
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
            <Button onClick={props.onExport}>{tr('Скачать архив')}</Button>
          </div>
          <span>{tr('Автосохранение защищает текущую работу. «Сохранить» добавляет задачу в ваши сохранённые задачи.')}</span>
        </footer>
      </div>
    </Modal>
  );
}
