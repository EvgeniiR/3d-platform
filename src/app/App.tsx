/** Сборка площадки: три колонки, общее состояние, автосохранение. */

import { type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { formatNumber, radIsSimpleRational, radToPlain, rootSumValue, rootValue, vecToPlain } from '../math/format';
import { dimensionalPlain, hasLabel, type MeasureScale } from '../math/dimension';
import { tryParseExact } from '../math/parse';
import { radDiv, radIsZero, radToNumber } from '../math/rad';
import { rat } from '../math/rational';
import { vApprox, vDot, vLen, vLenSq, vSub, type V3 } from '../math/vec3';
import { projectedCircle } from '../geometry/circle';
import { unfoldSolid, type NetMeasure, type NetSolid, type SolidNet } from '../geometry/solidNet';
import type { Pt2 } from '../geometry/vec';
import { footOnPlane } from '../geometry/section';
import { unfoldFigure } from '../geometry/unfold';
import {
  baseExists,
  defaultBase,
  project,
  projectVisibilitySpans,
  spaceToFlat,
  type ProjectionBase,
} from '../geometry/project';
import { type DragConstraint, dragConstraintFor } from '../model/drag';
import {
  capabilityError,
  computeFigure,
  faceBoundaryEdges,
  slotsToPoints,
  toSolvePoints,
  topologyEdgeKeys,
} from '../model/figure';
import { resolveBodies, type BodyGeometry } from '../model/bodies';
import { bodyClickToPointDef } from '../model/bodySurface';
import { measuresOfSolid } from '../model/solidMeasures';
import { resolveCircles } from '../model/circles';
import { collectCrossings } from '../model/crossings';
import { decimalString, faceClickToPlacement, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { projectionLabels, projectionPlaneOf } from '../model/projection';
import {
  definitionRefs,
  canonicalEdgeKey,
  describeBody,
  describeDefinition,
  edgeName,
  faceEdges,
  pointName,
  resolveScene,
} from '../model/scene';
import type { PointDef, Scene } from '../model/types';
import { cssColor, PALETTE, segmentColor } from '../scene/palette';
import type { ViewportFlags } from '../scene/view';
import type { FacePickHit, FacePreview, RenderFigure, RenderSolid } from '../scene/viewport';
import { solve } from '../solve/solvers';
import { reconcileProgress } from '../solve/steps';
import { FIGURE_TARGET, getTaskSpec, type Cue, type SolveOutcome } from '../solve/types';
import { FigurePanel } from '../ui/FigurePanel';
import {
  DeleteSceneModal,
  ExportModal,
  HelpModal,
  IncomingShareStatusModal,
  ReplaceDocumentModal,
  SaveSceneModal,
  ScenesModal,
} from '../ui/Modals';
import { NetPanel } from '../ui/NetPanel';
import { ProjectionPanel, type ProjectionOverlay } from '../ui/ProjectionPanel';
import { flatStyles } from '../ui/flat';
import { ScenePanel, type SceneController, type SceneReport } from '../ui/ScenePanel';
import { TaskPanel } from '../ui/TaskPanel';
import { ToolRail } from '../ui/ToolRail';
import { Button, Popover, Segmented, Switch, TextInput } from '../ui/atoms';
import {
  describeIssues,
  downloadJson,
  DocumentImportError,
  readDocumentFile,
  type DocumentArchive,
} from './persist';
import {
  assessEmbeddedLink,
  canPublishOnline,
  consumeShareHash,
  initialIncomingShareState,
  isMeaningfulDocument,
  readShare,
  shareRecord,
  shareUrlById,
  shareUrlEmbedded,
  stateFromShareApplyFailure,
  stateFromShareFetch,
  type IncomingShareState,
  type ShareKind,
} from './share';
import { canRedo, canUndo, createInitialState, reducer, toDocumentState, type CenterView } from './store';
import { useCloud } from './useCloud';
import { describeSaveState, type LocalStage } from './saveState';
import { AccountButton, AccountModal } from '../ui/Account';
import { ShareModal, type ShareOutcome } from '../ui/Modals';
import { LONG_LINK_LIMIT } from './share';
import { sceneDisplayTitle } from '../model/scene';
import { copyDocument, type DocumentEnvelope, type DocumentState } from './document';
import type { StatementReference } from './document';
import {
  accountPersistenceScope,
  cleanSceneTitle,
  copyEnvelopeToAccount,
  createSceneRepository,
  RevisionConflictError,
  SceneTitleConflictError,
  type PersistenceScope,
  type DocumentDurability,
  type DurableKind,
  type SceneRepository,
  type SceneOverwriteToken,
} from './repository';
import { resolveStatementReference } from '../tasks/statement';
import { useAuth, type AuthState } from '../auth/useAuth';

/**
 * Стоит ли ровно эта запись в очереди отправки.
 *
 * `documentDurability` называет `queued` и запись, ждущую отправки, и запись, которую
 * облако не подтверждало и уже не подтвердит: после расхождения местная правка остаётся
 * на устройстве, подтверждённой для строки становится облачная ветка, а очередь пуста.
 * Верхняя строка обязана различать эти два состояния, поэтому спрашивает очередь прямо.
 */
async function isQueuedRevision(
  repository: SceneRepository,
  kind: DurableKind,
  documentId: string,
  revision: number,
): Promise<boolean> {
  const wanted = kind === 'draft' ? 'put-draft' : 'put';
  const operations = await repository.pendingOperations(Number.MAX_SAFE_INTEGER);
  return operations.some((operation) => {
    // Удаление не несёт ревизии, поэтому отсеивается раньше сравнения вида операции:
    // после сужения по `wanted` его в союзе уже нет.
    if (operation.operation === 'delete') return false;
    return operation.operation === wanted
      && operation.documentId === documentId
      && operation.envelope.revision === revision;
  });
}

/**
 * Координаты, записанные не рациональным числом: √3, (1+√5)/2 и подобные.
 * Их перетаскивание затирает, поэтому о них предупреждаем отдельно.
 */
function exactAxes(def: Extract<PointDef, { kind: 'coords' }>): string[] {
  return (['x', 'y', 'z'] as const)
    .filter((axis) => {
      const parsed = tryParseExact(def[axis]);
      return parsed.ok && !radIsSimpleRational(parsed.value);
    })
    .map((axis) => def[axis]);
}

/** База выносного чертежа в строке для списка выбора и обратно. */
function parseBaseKey(value: string): ProjectionBase | null {
  if (value.startsWith('v:')) return { kind: 'vertex', id: value.slice(2) };
  if (value.startsWith('f:')) return { kind: 'face', ids: value.slice(2).split(',') };
  if (value.startsWith('ba:')) return { kind: 'body-axis', id: value.slice(3) };
  if (value.startsWith('bs:')) return { kind: 'body-side', id: value.slice(3) };
  return null;
}

/** The same exact body converted to the numeric geometry used for net layout. */
function netSolidOf(body: BodyGeometry): NetSolid {
  const radius = Math.sqrt(Math.max(0, radToNumber(body.radiusSq)));
  if (body.kind === 'sphere') return { kind: 'sphere', radius };
  const far = body.kind === 'cylinder' ? body.top : body.apex;
  const height = Math.sqrt(radToNumber(vLenSq(vSub(far, body.base))));
  return { kind: body.kind, radius, height };
}

function piPlain(factor: string): string {
  return factor === '1' ? 'π' : `${factor}π`;
}

/** Exact values beside the conventional symbols on a round-solid net. */
function solidNetMeasureLabels(
  body: BodyGeometry,
  scale: MeasureScale,
): Partial<Record<NetMeasure['key'], string>> {
  const measures = measuresOfSolid(body);
  const circumferenceFactor = rootSumValue([{ coefficient: rat(2n), radicand: measures.radiusSq }]);
  const circumference = dimensionalPlain(piPlain(circumferenceFactor.plain), 1, scale);
  const labels: Partial<Record<NetMeasure['key'], string>> = {
    circumference: `2πr = ${circumference}`,
  };
  if (measures.heightSq) {
    labels.height = `h = ${dimensionalPlain(rootValue(measures.heightSq).plain, 1, scale)}`;
  }
  if (measures.slantSq) {
    labels.slant = `l = ${dimensionalPlain(rootValue(measures.slantSq).plain, 1, scale)}`;
    const ratio = radDiv(measures.radiusSq, measures.slantSq);
    if (ratio) {
      const angleFactor = rootSumValue([{ coefficient: rat(2n), radicand: ratio }]);
      labels.angle = `α = ${piPlain(angleFactor.plain)}`;
    }
  }
  return labels;
}

function solidProjectionLabels(body: BodyGeometry, scale: MeasureScale): { radius: string; height?: string } {
  const measures = measuresOfSolid(body);
  const radius = dimensionalPlain(rootValue(measures.radiusSq).plain, 1, scale);
  return {
    radius: `r = ${radius}`,
    ...(measures.heightSq
      ? { height: `h = ${dimensionalPlain(rootValue(measures.heightSq).plain, 1, scale)}` }
      : {}),
  };
}

/** Та же развёртка, сдвинутая по листу вправо. */
function shiftNet(net: SolidNet, dx: number): SolidNet {
  const move = (at: readonly [number, number]): [number, number] => [at[0] + dx, at[1]];
  return {
    rects: net.rects.map((rect) => ({ ...rect, at: move(rect.at) })),
    sectors: net.sectors.map((sector) => ({ ...sector, center: move(sector.center) })),
    circles: net.circles.map((circle) => ({ ...circle, center: move(circle.center) })),
    measures: net.measures.map((measure) => ({ ...measure, at: move(measure.at) })),
    bounds: { min: move(net.bounds.min), max: move(net.bounds.max) },
  };
}

/** Тот же ключ в обратную сторону — им список видов помечает выбранный. */
function baseKeyOf(base: ProjectionBase): string {
  switch (base.kind) {
    case 'vertex': return `v:${base.id}`;
    case 'body-axis': return `ba:${base.id}`;
    case 'body-side': return `bs:${base.id}`;
    default: return `f:${base.ids.join(',')}`;
  }
}

/**
 * Короткая подпись призрака: что появится по щелчку. Название грани не пишем —
 * она и так под курсором, а длинная подпись перекрывала бы чертёж.
 */
function previewLabel(scene: Scene, edges: ReadonlySet<string>, spot: FaceSpot): string {
  if (spot.kind === 'existing') return pointName(scene, spot.id);
  const def = spot.def;
  if (def.kind === 'on-face') {
    const { along, across } = faceEdges(scene, def.refs);
    return `${def.u} по ${along}, ${def.v} по ${across}`;
  }
  if (def.kind === 'ratio') return `${edgeName(scene, def.a, def.b)}, ${def.m} : ${def.n}`;
  return describeDefinition(scene, edges, def);
}

function sceneStatus(
  mode: string | null,
  content: ReactNode,
  kind: 'default' | 'action' | 'warning' | 'error' = 'default',
): ReactNode {
  return (
    <span className={`status${kind === 'default' ? '' : ` status--${kind}`}`}>
      {mode ? <span className="status__mode">{mode}</span> : null}
      <span className="status__message">{content}</span>
    </span>
  );
}

function nextPointPrompt(label: string, chosenIds: readonly string[], total: number, nameOf: (id: string) => string): string {
  const ordinal = ['первую', 'вторую', 'третью'][chosenIds.length] ?? 'следующую';
  const chosen = chosenIds.map(nameOf);
  return chosen.length === 0
    ? `${label} — выберите ${ordinal} точку`
    : `${label} — уже выбрано: ${chosen.join(', ')}; укажите ${ordinal} точку из ${total}`;
}

/** Тот же порог, что и в стилях: ниже него сцена получает ширину, а панели — створки. */
function isCompactShell(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 1400px)').matches;
}

/**
 * Значки вкладок центра. Подписи они не заменяют, а поддерживают: у доски всплывающих
 * подсказок нет, зато класс с задних парт различает фигуру, развёртку и выносной вид
 * по силуэту раньше, чем прочитает слово. Линия по currentColor — как в рельсе.
 */
const CENTER_VIEW_ICONS: Record<CenterView, ReactNode> = {
  figure: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M12 3l8 4.6v8.8L12 21l-8-4.6V7.6z" />
      <path d="M12 12l8-4.4M12 12v9M12 12L4 7.6" />
    </svg>
  ),
  net: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />
      <path d="M9 9h6v6H9z" />
    </svg>
  ),
  projection: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {/* Сам выносной чертёж: контур грани и невидимые рёбра пунктиром — так
          проекция и выглядит на экране. Стрелка «взгляда» читалась бы как
          «скачать» или «внешняя ссылка». */}
      <path d="M4 5h16v14H4z" />
      <path d="M4 19L20 5" strokeDasharray="2.6 2.6" />
    </svg>
  ),
};

/** Виды камеры для панели вкладок: подпись и что она делает. */
const STANDARD_VIEWS = [
  { value: 'iso', label: 'изометрия', title: 'Изометрия' },
  { value: 'top', label: 'сверху', title: 'Вид сверху, вдоль Oz' },
  { value: 'front', label: 'спереди', title: 'Вид спереди, вдоль Oy' },
  { value: 'side', label: 'сбоку', title: 'Вид сбоку, вдоль Ox' },
] as const;

const DISPLAY_PRESETS: {
  id: string;
  label: string;
  title: string;
  flags: ViewportFlags;
}[] = [
  {
    id: 'default',
    label: 'По умолчанию',
    title: 'Исходный вид: подписи, грани, невидимые линии, оси и сетка',
    flags: { labels: true, coords: false, dashed: true, faces: true, axes: true, grid: true },
  },
  {
    id: 'clean',
    label: 'Чистый чертёж',
    title: 'Фигура с подписями и невидимыми линиями, без координатной сетки',
    flags: { labels: true, coords: false, dashed: true, faces: true, axes: false, grid: false },
  },
  {
    id: 'coordinates',
    label: 'Координатный',
    title: 'Показать координаты точек, оси и сетку',
    flags: { labels: true, coords: true, dashed: true, faces: true, axes: true, grid: true },
  },
  {
    id: 'wireframe',
    label: 'Каркас',
    title: 'Убрать грани и координатную сетку; грани перестанут выбираться',
    flags: { labels: true, coords: false, dashed: true, faces: false, axes: false, grid: false },
  },
];

type SaveRequest = {
  document: DocumentState;
  sourceDocumentId: string;
  /**
   * Ревизия на экране в тот момент, когда сохранение взяло свою версию. У копии своя
   * нумерация с единицы, поэтому спросить об этом сам сохраняемый документ нельзя.
   */
  sourceRevision: number;
  copy: boolean;
  initialTitle: string;
  returnToScenes: boolean;
};

type PendingDocument = {
  document: DocumentState;
  named: boolean;
  fromShare?: boolean;
  incomingTitle?: string;
  currentTitle?: string;
};

type PersistenceModal =
  | { kind: 'scenes' }
  | { kind: 'save'; request: SaveRequest }
  | { kind: 'delete'; scene: DocumentEnvelope }
  | { kind: 'export' }
  | { kind: 'share' }
  | { kind: 'account' }
  | null;

async function listAllScenes(repository: SceneRepository | null): Promise<DocumentEnvelope[]> {
  if (!repository) return [];
  const items: DocumentEnvelope[] = [];
  let cursor: string | null = null;
  do {
    const page = await repository.listScenes(cursor, 50);
    items.push(...page.items);
    cursor = page.cursor;
  } while (cursor);
  return items;
}

export function App(): ReactNode {
  const auth = useAuth();
  if (auth.status === 'loading') {
    return <div className="app"><p role="status">Открываем ваши задачи…</p></div>;
  }
  const scope = auth.status === 'signed-in' && auth.user
    ? accountPersistenceScope(auth.user.uid)
    : 'device';
  // Remount по ключу синхронно переключает всю документную сессию вместе с Auth:
  // reducer прежнего аккаунта не остаётся на экране, пока грузится новый кэш.
  return <ScopedApp key={scope} auth={auth} scope={scope} />;
}

function ScopedApp({ auth, scope }: { auth: AuthState; scope: PersistenceScope }): ReactNode {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const repository = useMemo(() => createSceneRepository(scope), [scope]);
  const deviceRepository = useMemo(() => scope === 'device' ? null : createSceneRepository('device'), [scope]);
  const [persistenceModal, setPersistenceModal] = useState<PersistenceModal>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<LocalStage>('saving');
  const [quotaWarning, setQuotaWarning] = useState(false);
  /**
   * Счётчик поводов переписать черновик, у которых нет своей ревизии.
   *
   * Черновик пишет одно место — автосохранение ниже, — и пишет оно то, что на экране
   * сейчас. Сохранение задачи под именем не пишет черновик само: иначе оно записывало бы
   * версию, взятую до своих ожиданий, поверх того, что учитель набрал за это время.
   */
  const [draftToken, setDraftToken] = useState(0);
  /**
   * Сколько записей уже закончилось.
   *
   * Про сохранность строка состояния спрашивает хранилище, и спросить надо заново после
   * каждой записи. Одного `saveStatus` для этого мало: он и до записи, и после неё
   * бывает одним и тем же значением, а повторно поставленное значение React считает
   * отсутствием изменения — вопрос не задаётся, и на экране остаётся прежний ответ
   * «не знаю», то есть «Сохраняем на устройстве…» над уже записанной работой.
   */
  const [storedToken, setStoredToken] = useState(0);
  const [namedRevision, setNamedRevision] = useState<number | null>(null);
  const [durability, setDurability] = useState<DocumentDurability | null>(null);
  const [queuedRevision, setQueuedRevision] = useState(false);
  const [scenes, setScenes] = useState<DocumentEnvelope[]>([]);
  const [recovery, setRecovery] = useState<DocumentEnvelope[]>([]);
  const [deviceDraft, setDeviceDraft] = useState<DocumentEnvelope | null>(null);
  const [deviceScenes, setDeviceScenes] = useState<DocumentEnvelope[]>([]);
  const [sceneCursor, setSceneCursor] = useState<string | null>(null);
  const [pendingDocument, setPendingDocument] = useState<PendingDocument | null>(null);
  // На компактном рабочем месте колонки — взаимоисключающие створки поверх сцены.
  // Открытыми им стартовать незачем: первым учитель должен увидеть чертёж.
  const [compactShell, setCompactShell] = useState(isCompactShell);
  const [leftOpen, setLeftOpen] = useState(() => !isCompactShell());
  const [rightOpen, setRightOpen] = useState(() => !isCompactShell());
  const [presentationMode, setPresentationMode] = useState(false);
  const [statementReference, setStatementReference] = useState<StatementReference | null>(null);
  const [statementPickActive, setStatementPickActive] = useState(false);
  const [pickedStatementReference, setPickedStatementReference] = useState<StatementReference | null>(null);
  const [sceneHoverPointId, setSceneHoverPointId] = useState<string | null>(null);
  // Что о себе рассказывает сцена: раскрытие и замерший перенос. Строка состояния
  // одна на оба чертежа и живёт снаружи сцены, поэтому знать об этом должна она.
  const [sceneReport, setSceneReport] = useState<SceneReport>({ unfolded: false, folded: false, freeze: null });
  const sceneController = useRef<SceneController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Снимок hash читается до любых async-операций с IndexedDB: локальное восстановление
  // не должно успеть затереть намерение открыть входящую ссылку.
  const incomingShare = useRef(readShare(location.hash));
  const [incomingShareState, setIncomingShareState] = useState<IncomingShareState>(() =>
    initialIncomingShareState(incomingShare.current),
  );
  const acceptingShare = useRef(false);
  const [incompatibleDraft, setIncompatibleDraft] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1400px)');
    const onChange = (event: MediaQueryListEvent) => {
      setCompactShell(event.matches);
      // При сужении обе широкие колонки не должны внезапно накрыть чертёж.
      if (event.matches) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [page, recent, localDeviceScenes, localDeviceDraft] = await Promise.all([
      repository.listScenes(null, 50),
      repository.listRecovery(5),
      listAllScenes(deviceRepository),
      deviceRepository?.getDraft() ?? Promise.resolve(null),
    ]);
    const durableScenes = await Promise.all(page.items.map(async (item) => {
      const value = await repository.documentDurability('scene', item.documentId, item.revision);
      const sync = value?.location === 'device' ? 'local'
        : value?.location === 'synced' ? 'synced'
          : value?.location === 'failed' ? 'failed' : 'pending';
      return { ...item, sync } as DocumentEnvelope;
    }));
    setScenes(durableScenes);
    setSceneCursor(page.cursor);
    setRecovery(recent);
    setDeviceScenes(localDeviceScenes);
    // Сохранение именованной сцены обновляет и черновик того же документа, поэтому
    // «На этом устройстве» показывало одну работу двумя неотличимыми карточками — с двумя
    // кнопками «Добавить в аккаунт», то есть предлагало перенести её дважды и получить
    // «Название (2)». Отдельной строкой черновик остаётся только когда несёт то, чего в
    // именованной сцене ещё нет: правку поверх сохранённой или работу без имени вовсе.
    const coveredByNamed = localDeviceDraft !== null
      && localDeviceScenes.some((item) => item.documentId === localDeviceDraft.documentId
        && item.revision >= localDeviceDraft.revision);
    setDeviceDraft(coveredByNamed ? null : localDeviceDraft);
  }, [deviceRepository, repository]);

  const cloud = useCloud(repository, auth, () => { void refreshLibrary(); });

  const listRejectedOperations = useCallback(
    () => repository.listRejectedOperations(),
    [repository],
  );
  /**
   * «Отправить заново» ставит в очередь текущую местную копию — и сразу запускает обмен:
   * учитель нажал кнопку ради отправки, а не ради записи в очередь.
   */
  const retryRejectedOperation = useCallback(async (id: number): Promise<void> => {
    await repository.retryRejectedOperation(id);
    await refreshLibrary();
    cloud.refresh();
  }, [cloud.refresh, refreshLibrary, repository]);

  // Верхняя строка спрашивает repository о конкретной записи открытой ревизии.
  // Глобальный CloudStatus сюда не подмешивается: чужая сцена в очереди не меняет
  // судьбу текущей задачи.
  useEffect(() => {
    let active = true;
    if (saveStatus !== 'saved') {
      setDurability(null);
      return () => { active = false; };
    }
    const kind = namedRevision === state.revision ? 'scene' : 'draft';
    void (async () => {
      const value = await repository.documentDurability(kind, state.documentId, state.revision);
      // Очередь спрашиваем только там, где ответ что-то меняет: `queued` — единственное
      // состояние, у которого «ждёт сеть» и «уже не уедет» выглядят одинаково.
      const queued = value?.location === 'queued'
        ? await isQueuedRevision(repository, kind, state.documentId, state.revision)
        : false;
      if (!active) return;
      setDurability(value);
      setQueuedRevision(queued);
    })().catch(() => {
      if (active) {
        setDurability(null);
        setQueuedRevision(false);
      }
    });
    return () => { active = false; };
  }, [cloud.status, namedRevision, repository, saveStatus, state.documentId, state.revision, storedToken]);

  // Локальный черновик имеет приоритет над hash. Hash остаётся immutable import snapshot.
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        // Для account-namespace сначала принимаем облачный кэш и лишь затем выбираем
        // документ. Auth уже гидратирован снаружи, поэтому device или чужой uid не могут
        // выиграть эту стартовую гонку.
        if (cloud.sync) await cloud.sync.run({ replaceRemoteDraft: true });
        if (!active) return;
        const draft = await repository.getDraft();
        if (!active) return;
        if (draft?.incompatible) {
          // Черновик прежнего формата не применяем и не стираем: он остаётся в хранилище
          // и доступен для выгрузки, а работа начинается с чистого документа.
          setIncompatibleDraft(true);
        } else if (draft) {
          const named = await repository.getScene(draft.documentId);
          if (!active) return;
          dispatch({ type: 'apply-document', document: draft.payload });
          setNamedRevision(named?.revision ?? null);
          setSaveStatus('saved');
        }
        await refreshLibrary();
      } catch {
        if (active) setSaveStatus('unavailable');
      } finally {
        if (active) setHydrated(true);
      }
    })();
    return () => { active = false; };
  }, [cloud.sync, refreshLibrary, repository]);

  /**
   * Пришла ссылка.
   *
   * Получатель всегда получает **независимую копию**: новый documentId и происхождение
   * «share». Иначе его сцена оказалась бы тем же документом, что и у автора, и при
   * сохранении спорила бы с ней за одно место в хранилище.
   *
   * Открытые окна закрываются: сейчас будет предложено заменить работу, и оставленный
   * поверх «Поделиться» перекрыл бы этот вопрос.
   */
  const fetchShare = cloud.fetchShare;
  const openSharedById = useCallback(async (shareId: string) => {
    if (!cloud.available) {
      setIncomingShareState({ kind: 'unavailable-client', shareId });
      return;
    }
    if (!cloud.online) {
      setIncomingShareState({ kind: 'offline', shareId });
      return;
    }
    setIncomingShareState({ kind: 'loading', shareId });
    try {
      const outcome = await fetchShare(shareId);
      setIncomingShareState(stateFromShareFetch(shareId, outcome));
    } catch {
      setIncomingShareState({ kind: navigator.onLine === false ? 'offline' : 'temporary-error', shareId });
    }
  }, [cloud.available, cloud.online, fetchShare]);

  useEffect(() => {
    if (!hydrated) return;
    const shared = incomingShare.current;
    if (shared?.kind === 'id') void openSharedById(shared.shareId);
  }, [hydrated, openSharedById]);

  // Переход на ссылку в уже открытой вкладке меняет только hash и не перезагружает SPA.
  // Такой снимок обрабатываем тем же подтверждаемым импортом, что и входящий URL при старте.
  useEffect(() => {
    const onHashChange = () => {
      const shared = readShare(location.hash);
      incomingShare.current = shared;
      acceptingShare.current = false;
      setPendingDocument((current) => current?.fromShare ? null : current);
      if (!shared) {
        setIncomingShareState({ kind: 'idle' });
        return;
      }
      if (shared.kind === 'broken') {
        setIncomingShareState({ kind: 'invalid', errors: shared.errors });
        return;
      }
      if (shared.kind === 'embedded') setIncomingShareState(initialIncomingShareState(shared));
      else void openSharedById(shared.shareId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [openSharedById]);

  // Отмена с клавиатуры. В полях ввода не перехватываем: там нужен родной откат браузера.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStatementPickActive(false);
        setPickedStatementReference(null);
        dispatch({ type: 'cancel-segment' });
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resolved = useMemo(() => resolveScene(state.scene), [state.scene]);
  const geometry = useMemo(() => computeFigure(state.scene, resolved), [state.scene, resolved]);
  // Рёбра многогранника: и подписи, и построения спрашивают об одном и том же наборе.
  const topologyEdges = useMemo(() => topologyEdgeKeys(geometry.faces), [geometry.faces]);
  const points = useMemo(() => toSolvePoints(geometry), [geometry]);
  const circles = useMemo(() => resolveCircles(state.scene, resolved), [state.scene, resolved]);
  const bodies = useMemo(() => resolveBodies(state.scene, resolved), [state.scene, resolved]);
  /** Тела для задачи: подпись из условия, геометрия — для решателя сечения. */
  const solveBodies = useMemo(
    () => bodies.flatMap((body) => (body.geometry
      ? [{
          id: body.id,
          kind: body.kind,
          label: resolveStatementReference(state, { kind: 'body', bodyId: body.id }).text,
          geometry: body.geometry,
        }]
      : [])),
    [bodies, state],
  );
  const sectionBlocked = capabilityError(geometry.analysis, 'sections');
  /**
   * Что сечёт задача сейчас. Запрет на сечение принадлежит многограннику, и к телу он
   * отношения не имеет: у сцены с одним цилиндром многогранника нет вовсе, а цилиндр
   * при этом секётся прекрасно.
   */
  const sectionTarget = (state.slots.target ?? [])[0] ?? FIGURE_TARGET;

  // Авточерновик не обновляет именованную сцену.
  useEffect(() => {
    // Готовая входящая ссылка решается первой. Иначе таймер чистой стартовой сцены,
    // поставленный в тот же commit, мог перезаписать только что принятую копию.
    if (!hydrated || saveStatus === 'unavailable' || incomingShareState.kind === 'ready') return undefined;
    setSaveStatus('saving');
    const timer = setTimeout(() => {
      void repository.saveDraft(toDocumentState(state)).then(async () => {
        setSaveStatus('saved');
        setStoredToken((token) => token + 1);
        const usage = await repository.storageUsage();
        setQuotaWarning(usage?.warning ?? false);
        if (cloud.sync) cloud.refresh();
      }).catch(() => setSaveStatus('unavailable'));
    }, 300);
    return () => clearTimeout(timer);
  }, [cloud.refresh, cloud.sync, draftToken, hydrated, incomingShareState.kind, repository, state.revision]);

  useEffect(() => {
    if (saveStatus !== 'unavailable') return undefined;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [saveStatus]);

  useEffect(() => {
    if (!state.message) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'set-message', message: null }), 4000);
    return () => clearTimeout(timer);
  }, [state.message]);

  const figure = useMemo<RenderFigure>(() => {
    const validIds = new Set(geometry.points.map((p) => p.id));
    const positionById = new Map(geometry.points.map((p) => [p.id, vApprox(p.position)]));
    const at = (id: string) => positionById.get(id) as [number, number, number];

    // Единственное место, где имя цвета превращается в число: и сцена, и оба плоских
    // чертежа получают готовое оформление и о палитре не знают.
    const topologyEdges = faceBoundaryEdges(geometry.faces);
    const topologyKeys = new Set(topologyEdges.map(([a, b]) => canonicalEdgeKey(a, b)));
    const segments = state.scene.segments
      .filter((s) => validIds.has(s.a) && validIds.has(s.b) && !topologyKeys.has(canonicalEdgeKey(s.a, s.b)))
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        aId: s.a,
        bId: s.b,
        a: at(s.a),
        b: at(s.b),
        extend: s.extend,
        color: segmentColor(s.kind, s.color),
        bold: s.bold,
        arrow: s.arrow,
      }));

    // Топологические рёбра всегда производятся из единственного проверенного набора граней.
    if (geometry.analysis.capabilities.faces) {
      const styles = new Map(state.scene.edgeStyles.map((style) => [style.key, style]));
      for (const [a, b] of topologyEdges) {
        const key = canonicalEdgeKey(a, b);
        const style = styles.get(key);
        segments.push({
          id: `topology-${key}`,
          kind: 'edge' as const,
          aId: a,
          bId: b,
          a: at(a),
          b: at(b),
          extend: undefined,
          color: segmentColor('edge', style?.color),
          bold: style?.bold,
          arrow: undefined,
        });
      }
    }

    return {
      points: geometry.points.map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        xyz: at(p.id),
        coords: hasLabel(state.scale)
          ? `(${[p.position.x, p.position.y, p.position.z]
              .map((coordinate) => dimensionalPlain(radToPlain(coordinate), 1, state.scale))
              .join('; ')})`
          : vecToPlain(p.position),
      })),
      segments,
      faces: geometry.faces.map((face) => ({
        ids: face.ids,
        corners: face.positions.map((position) => vApprox(position)),
      })),
      circles: circles.flatMap((circle) => {
        if (!circle.geometry) return [];
        const radius = Math.sqrt(Math.max(0, radToNumber(circle.geometry.radiusSq)));
        return radius <= 0 ? [] : [{
          id: circle.id,
          faceIds: circle.refs,
          center: vApprox(circle.geometry.center),
          normal: vApprox(circle.geometry.normal),
          radius,
          color: segmentColor('drawn', circle.color),
          bold: circle.bold,
        }];
      }),
      bodies: bodies.flatMap((body) => {
        if (!body.geometry) return [];
        const radius = Math.sqrt(Math.max(0, radToNumber(body.geometry.radiusSq)));
        if (radius <= 0) return [];
        const shape = body.geometry;
        const solid: RenderSolid =
          shape.kind === 'sphere'
            ? { kind: 'sphere', center: vApprox(shape.center), radius }
            : shape.kind === 'cylinder'
              ? { kind: 'cylinder', base: vApprox(shape.base), top: vApprox(shape.top), radius }
              : { kind: 'cone', base: vApprox(shape.base), apex: vApprox(shape.apex), radius };
        return [{ id: body.id, solid, color: segmentColor('drawn', body.color), bold: body.bold }];
      }),
    };
  }, [bodies, circles, geometry, state.scene.edgeStyles, state.scene.segments, state.scale]);

  // Развёртка: считается от граней фигуры и только при их изменении. Изометрия граней
  // математически точна, но экранная раскладка численная: нормали и двугранные углы
  // не всегда выражаются в Σcᵢ√rᵢ. Определение поставленной точки остаётся точным.
  const unfolding = useMemo(() => {
    const built = unfoldFigure(
        geometry.faces.map((face) => ({
          ids: [...face.ids],
          corners: face.positions.map((position) => vApprox(position) as Vec),
        })),
      );
    // Сцена без многогранника, но с круглым телом — не «недоступная операция»:
    // разворачивать нечего только тогда, когда нет и тел.
    // Предупреждение «нет граней» здесь неуместно: разворачивается тело, а не они.
    if (geometry.faces.length === 0 && state.scene.bodies.length > 0) {
      return { ...built, warning: null };
    }
    const blocked = capabilityError(geometry.analysis, 'unfolding');
    return blocked ? { ...built, warning: blocked } : built;
  }, [geometry.faces, geometry.analysis, state.scene.bodies]);

  /**
   * Развёртки круглых тел. Они кладутся справа от развёртки многогранника: лист один,
   * и «развернуть цилиндр, вписанный в призму» — это две выкройки рядом, а не выбор
   * между ними.
   */
  const solidNetSheet = useMemo(() => {
    const nets: {
      id: string;
      net: SolidNet;
      solid: NetSolid;
      color: number;
      bold: boolean;
      labels: Partial<Record<NetMeasure['key'], string>>;
    }[] = [];
    const warnings: string[] = [];
    let right = geometry.faces.length > 0 ? unfolding.bounds.max[0] : null;
    for (const body of bodies) {
      if (!body.geometry) continue;
      const solid = netSolidOf(body.geometry);
      const outcome = unfoldSolid(solid);
      if (!outcome.ok) {
        const source = state.scene.bodies.find((candidate) => candidate.id === body.id);
        const label = source ? describeBody(state.scene, source) : body.kind;
        warnings.push(`${label}: ${outcome.reason}`);
        continue;
      }
      const gap = Math.max(solid.radius, 1) * 0.6;
      const offset = right === null ? 0 : right + gap - outcome.net.bounds.min[0];
      const net = offset === 0 ? outcome.net : shiftNet(outcome.net, offset);
      nets.push({
        id: body.id,
        net,
        solid,
        color: segmentColor('drawn', body.color),
        bold: body.bold,
        labels: solidNetMeasureLabels(body.geometry, state.scale),
      });
      right = net.bounds.max[0];
    }
    return { nets, warnings };
  }, [bodies, geometry.faces.length, state.scale, state.scene, unfolding]);

  const projectionBodyLabels = useMemo(
    () => new Map(bodies.flatMap((body) => body.geometry
      ? [[body.id, solidProjectionLabels(body.geometry, state.scale)] as const]
      : [])),
    [bodies, state.scale],
  );

  const netBodyPoints = useMemo(() => state.scene.points.flatMap((point) => {
    if (point.def.kind !== 'on-body' || point.def.surface === 'sphere') return [];
    const parsed = [point.def.u, point.def.v, point.def.t ?? '0'].map(tryParseExact);
    if (parsed.some((value) => !value.ok)) return [];
    const [u, v, t] = parsed.map((value) => value.ok ? radToNumber(value.value) : 0);
    return [{
      id: point.id,
      name: point.name,
      role: point.role,
      bodyId: point.def.bodyId,
      position: {
        surface: point.def.surface,
        chart: point.def.chart,
        u,
        v,
        ...(point.def.t === undefined ? {} : { t }),
      },
    }];
  }), [state.scene.points]);

  /** Вершины грани по их идентификаторам — этого ждёт действие `pick-face`. */
  const cornersOf = useCallback(
    (ids: readonly string[]): [number, number, number][] | null => {
      const corners: [number, number, number][] = [];
      for (const id of ids) {
        const position = resolved.byId.get(id)?.position;
        if (!position) return null;
        corners.push(vApprox(position));
      }
      return corners;
    },
    [resolved],
  );

  /** Длина ребра для подписи на развёртке: точная, а где корень не выражается — с «≈». */
  const lengthOf = useCallback(
    (a: string, b: string): string | null => {
      const from = resolved.byId.get(a)?.position;
      const to = resolved.byId.get(b)?.position;
      if (!from || !to) return null;
      const leg = vSub(to, from);
      const exact = vLen(leg);
      if (exact) {
        const text = radToPlain(exact);
        return dimensionalPlain(text, 1, state.scale);
      }
      const [dx, dy, dz] = vApprox(leg);
      const text = `≈ ${formatNumber(Math.hypot(dx, dy, dz))}`;
      return dimensionalPlain(text, 1, state.scale);
    },
    [resolved, state.scale],
  );

  /**
   * Выносной чертёж. База переживает правку фигуры, пока в ней есть то, относительно
   * чего чертёж построен; исчезла — берём первую грань, чтобы панель не опустела.
   */
  const projectionBase = useMemo<ProjectionBase | null>(() => {
    const chosen = state.projectionBase;
    if (chosen && baseExists(figure, chosen)) return chosen;
    return defaultBase(figure);
  }, [figure, state.projectionBase]);

  const projection = useMemo(() => {
    const built = project(figure, projectionBase ?? { kind: 'face', ids: [] });
    // То же, что и у развёртки: у сцены с одним круглым телом причина другая, и
    // `project` называет её сам.
    if (geometry.faces.length === 0 && figure.bodies.length > 0) return built;
    const blocked = capabilityError(geometry.analysis, 'projection');
    return blocked ? { ...built, warning: blocked } : built;
  }, [figure, projectionBase, geometry.analysis, geometry.faces.length]);

  // Что на чертеже можно подписать, решает точная арифметика: проекция сокращает
  // длины и углы, и подписать сокращённое настоящим значением значило бы соврать.
  const projectionText = useMemo(() => {
    const labels = projectionBase ? projectionLabels(geometry, projectionBase) : null;
    if (!labels || !hasLabel(state.scale)) return labels;
    return {
      ...labels,
      heightOf(id: string) {
        const value = labels.heightOf(id);
        return value === null ? null : dimensionalPlain(value, 1, state.scale);
      },
    };
  }, [geometry, projectionBase, state.scale]);

  const baseOptions = useMemo(() => {
    const nameOf = (id: string) => resolved.byId.get(id)?.name ?? '?';
    return [
      ...figure.faces.map((face) => ({
        value: `f:${face.ids.join(',')}`,
        label: face.ids.map(nameOf).join(''),
        group: 'Грани',
      })),
      ...figure.points
        .filter((point) => point.role === 'vertex')
        .map((point) => ({ value: `v:${point.id}`, label: point.name, group: 'Вершины' })),
      ...solveBodies.flatMap((body) => body.kind === 'sphere'
        ? [{ value: `bs:${body.id}`, label: `${body.label}: вид шара`, group: 'Круглые тела' }]
        : [
            { value: `bs:${body.id}`, label: `${body.label}: поперёк оси`, group: 'Круглые тела' },
            { value: `ba:${body.id}`, label: `${body.label}: вдоль оси`, group: 'Круглые тела' },
          ]),
    ];
  }, [figure, resolved, solveBodies]);

  const baseKey = projectionBase ? baseKeyOf(projectionBase) : '';

  // Что можно двигать мышью: карта готовых ограничений для сцены.
  const draggable = useMemo<ReadonlyMap<string, DragConstraint>>(() => {
    const map = new Map<string, DragConstraint>();
    if (state.mode !== 'move') return map;
    const positionOf = (id: string): Vec | null => {
      const position = resolved.byId.get(id)?.position;
      return position ? vApprox(position) : null;
    };
    for (const point of state.scene.points) {
      const self = positionOf(point.id);
      if (!self) continue;
      const refs: Vec[] = [];
      for (const refId of definitionRefs(point.def)) {
        const at = positionOf(refId);
        if (!at) break;
        refs.push(at);
      }
      const constraint = dragConstraintFor(point.def, self, refs);
      if (constraint) map.set(point.id, constraint);
    }
    return map;
  }, [state.mode, state.scene.points, resolved]);

  // Точки пересечения, к которым притягивается щелчок. Считаются точно и потому только
  // там, где по фигуре щёлкают: в режиме переноса и в выборе объектов они не нужны.
  const crossings = useMemo<ReadonlyMap<string, SegmentCrossing[]>>(() => {
    if (state.mode !== 'points' && state.mode !== 'draw') return new Map();
    return collectCrossings(state.scene, resolved, geometry.faces);
  }, [state.mode, state.scene, resolved, geometry.faces]);

  /** Отрезок сцены по паре концов — нужен и щелчку, и подсветке. */
  const segmentBetween = useCallback(
    (ids: readonly string[]) =>
      state.scene.segments.find(
        (s) => (s.a === ids[0] && s.b === ids[1]) || (s.a === ids[1] && s.b === ids[0]),
      ),
    [state.scene.segments],
  );

  // Где окажется точка при щелчке по грани. Отвечаем сразу, не через состояние:
  // подсветка идёт за курсором, и гонять на каждое движение мыши перерисовку страницы
  // незачем. Место считает та же функция, что и сам щелчок, — разойтись они не могут.
  const previewFace = useCallback(
    (ids: string[], hit: FacePickHit): FacePreview | null => {
      const placement = faceClickToPlacement(
        { ids, corners: hit.corners, at: hit.at },
        { snap: state.faceSnap },
      );
      if (!placement) return null;
      return { at: [...placement.at], label: previewLabel(state.scene, topologyEdges, placement.spot) };
    },
    [state.faceSnap, state.scene, topologyEdges],
  );

  const previewSegment = useCallback(
    (ids: string[], at: [number, number, number]): FacePreview | null => {
      const from = resolved.byId.get(ids[0])?.position;
      const to = resolved.byId.get(ids[1])?.position;
      if (!from || !to) return null;
      const segment = segmentBetween(ids);
      const placement = segmentClickToPlacement(
        {
          a: ids[0],
          b: ids[1],
          from: vApprox(from),
          to: vApprox(to),
          at,
          crossings: segment ? crossings.get(segment.id) : undefined,
        },
        { snap: state.faceSnap },
      );
      if (!placement) return null;
      return { at: [...placement.at], label: previewLabel(state.scene, topologyEdges, placement.spot) };
    },
    [crossings, resolved, segmentBetween, state.faceSnap, state.scene, topologyEdges],
  );

  // Кадры перетаскивания приходят чаще, чем нужно перерисовывать: копим последний и
  // отдаём его один раз за кадр.
  const pendingDrag = useRef<{ id: string; at: [number, number, number] } | null>(null);
  const dragFrame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(dragFrame.current), []);

  const handleDragMove = useCallback((id: string, at: [number, number, number]) => {
    pendingDrag.current = { id, at };
    if (dragFrame.current) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = 0;
      const pending = pendingDrag.current;
      pendingDrag.current = null;
      if (pending) dispatch({ type: 'drag-move', id: pending.id, at: pending.at });
    });
  }, []);

  // Жест оборван. Накопленный кадр обязан умереть вместе с ним: иначе он приедет
  // уже после отмены и вернёт точку туда, откуда её только что забрали.
  const handleDragCancel = useCallback(() => {
    pendingDrag.current = null;
    if (dragFrame.current) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
    }
    dispatch({ type: 'drag-cancel' });
  }, []);

  // Про затирание точных координат предупреждаем один раз за сеанс: дальше человек знает.
  const warnedAboutExact = useRef(false);
  const handleDragStart = (id: string) => {
    dispatch({ type: 'drag-start', id });
    const point = state.scene.points.find((p) => p.id === id);
    if (warnedAboutExact.current || !point || point.def.kind !== 'coords') return;
    const exact = exactAxes(point.def);
    if (exact.length === 0) return;
    warnedAboutExact.current = true;
    dispatch({
      type: 'set-message',
      message: `Координаты точки ${point.name} были точными (${exact.join(', ')}) — перетаскивание заменит их числами сетки`,
    });
  };

  // Пока точку тащат, решение не пересчитываем: решатели тяжёлые, а подсказки
  // всё равно относятся к прежнему положению.
  const lastOutcome = useRef<SolveOutcome | null>(null);
  const outcome = useMemo<SolveOutcome | null>(() => {
    if (!state.solved) return null;
    if (state.dragging) return lastOutcome.current;
    const { slots } = slotsToPoints(state.slots, points);
    const targets: Record<string, string> = {};
    for (const slot of getTaskSpec(state.taskKind).slots) {
      if (slot.target) targets[state.taskKind] = (state.slots[slot.key] ?? [])[0] ?? FIGURE_TARGET;
    }
    return solve(state.taskKind, {
      slots,
      targets,
      bodies: solveBodies,
      faces: geometry.faces.map((face) => face.positions),
      surfaceError: sectionBlocked,
      allPoints: points,
      scale: state.scale,
    });
  }, [state.solved, state.dragging, state.slots, state.taskKind, state.scale, points, geometry, sectionBlocked, solveBodies]);
  lastOutcome.current = outcome;

  const solution = outcome?.ok ? outcome.solution : null;

  const cues = useMemo<readonly Cue[]>(() => {
    if (!solution) return [];
    if (state.revealed === 0) return [];
    if (state.activeStepId === null) return solution.cues;
    return solution.steps.find((step) => step.id === state.activeStepId)?.cues ?? solution.cues;
  }, [solution, state.activeStepId, state.revealed]);

  /**
   * Решение пересчитали — переносим раскрытые шаги на новый список по их именам.
   * Иначе включение единицы длины сворачивало бы всё, что учитель уже показал классу.
   */
  const shownStepIds = useRef<readonly string[]>([]);
  useEffect(() => {
    const nextIds = solution?.steps.map((step) => step.id) ?? [];
    const previousIds = shownStepIds.current;
    shownStepIds.current = nextIds;
    if (previousIds.length === 0 || nextIds.length === 0) return;

    const next = reconcileProgress(previousIds, nextIds, {
      revealed: state.revealed,
      activeStepId: state.activeStepId,
    });
    dispatch({ type: 'sync-step-progress', revealed: next.revealed, activeStepId: next.activeStepId });
    if (next.dropped) {
      dispatch({ type: 'set-message', message: 'Решение пересчитано: часть шагов изменилась' });
    }
    // Реагируем на смену самого решения; прогресс читается на этот момент.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solution]);

  const statementReferenceResolved = useMemo(
    () =>
      statementReference
        ? resolveStatementReference(state, statementReference, geometry.faces.map((face) => face.ids))
        : null,
    [geometry.faces, state, statementReference],
  );

  /** Тап или наведение на переменную показывают тот же объект непосредственно на фигуре. */
  const statementCues = useMemo<Cue[]>(() => {
    if (!statementReferenceResolved?.valid || !statementReference) return [];
    const bodyId = statementReference.kind === 'body'
      ? statementReference.bodyId
      : statementReference.kind === 'taskField'
        ? (state.slots[statementReference.key] ?? []).find((value) => state.scene.bodies.some((body) => body.id === value))
        : undefined;
    if (bodyId) return [{ kind: 'body', id: bodyId, color: 'focus' }];
    const positions = statementReferenceResolved.pointIds
      .map((id) => geometry.points.find((point) => point.id === id)?.position)
      .filter((position): position is V3 => position !== undefined);
    if (positions.length === 2 && (statementReference.kind === 'line' || statementReference.kind === 'taskField')) {
      return [{ kind: 'segment', from: positions[0], to: positions[1], color: 'focus' }];
    }
    if (positions.length >= 3 && (statementReference.kind === 'face' || statementReference.kind === 'taskField')) {
      return [{ kind: 'polygon', points: positions, color: 'focus', filled: true }];
    }
    return [];
  }, [geometry.points, state.scene.bodies, state.slots, statementReference, statementReferenceResolved]);

  /** Решение видно и на чертеже: сечение, векторы и отмеченные точки падают на него. */
  const projectionOverlay = useMemo<ProjectionOverlay[]>(() => {
    const flat = (points: readonly V3[]) => points.map((at) => spaceToFlat(projection, vApprox(at)));
    const shapes: ProjectionOverlay[] = [];

    for (const [index, cue] of cues.entries()) {
      const id = `cue-${index}`;
      const color = cssColor(PALETTE.cue[cue.color]);
      if (cue.kind === 'circle') {
        // Круг решения на плоском чертеже — эллипс, как и всякая окружность.
        const radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        const ellipse = projectedCircle(
          vApprox(cue.center),
          vApprox(cue.normal),
          radius,
          (at) => spaceToFlat(projection, at),
        );
        if (ellipse) {
          const steps = 96;
          const points: Pt2[] = [];
          for (let step = 0; step < steps; step += 1) {
            const t = (2 * Math.PI * step) / steps;
            const x = ellipse.rx * Math.cos(t);
            const y = ellipse.ry * Math.sin(t);
            const cos = Math.cos(ellipse.angle);
            const sin = Math.sin(ellipse.angle);
            points.push([ellipse.center[0] + x * cos - y * sin, ellipse.center[1] + x * sin + y * cos]);
          }
          shapes.push({ id, kind: 'polygon', at: points, color });
        }
      } else if (cue.kind === 'point') {
        shapes.push({ id, kind: 'point', at: flat([cue.at]), color });
      } else if (cue.kind === 'vector') {
        shapes.push({ id, kind: 'segment', at: flat([cue.from, cue.to]), color });
      } else if (cue.kind === 'segment') {
        shapes.push({ id, kind: 'segment', at: flat([cue.from, cue.to]), color, dashed: cue.dashed });
      } else if (cue.kind === 'polygon') {
        shapes.push({ id, kind: 'polygon', at: flat(cue.points), color, filled: cue.filled });
        for (let side = 0; side < cue.points.length; side += 1) {
          const from = vApprox(cue.points[side]);
          const to = vApprox(cue.points[(side + 1) % cue.points.length]);
          for (const [piece, span] of projectVisibilitySpans(projection, from, to).entries()) {
            shapes.push({
              id: `${id}-side-${side}-${piece}`,
              kind: 'segment',
              at: [span.a, span.b],
              color,
              hidden: span.hidden,
            });
          }
        }
      }
    }
    return shapes;
  }, [cues, projection]);

  /**
   * Лучи проецирования показываются в сцене, а не на чертеже: при ортогональной
   * проекции луч идёт вдоль взгляда и на плоском чертеже сходится в точку. Зато
   * в сцене видно главное — где стоит плоскость чертежа и куда падает фигура.
   */
  const projectionCues = useMemo<Cue[]>(() => {
    // Подсказки идут в сцену — считать их, когда сцены рядом с чертежом нет, незачем.
    const shown = state.centerView === 'projection' && state.withFigure;
    const plane = shown && projectionBase ? projectionPlaneOf(geometry, projectionBase) : null;
    if (!plane) return [];

    const outline =
      projection.baseFace === null ? undefined : geometry.faces[projection.baseFace]?.positions;
    const marks: Cue[] = [{ kind: 'plane', plane, outline, color: 'aux' }];

    for (const point of geometry.points) {
      if (radIsZero(vDot(plane.normal, vSub(point.position, plane.point)))) continue;
      const foot = footOnPlane(point.position, plane);
      if (!foot) continue;
      marks.push({ kind: 'segment', from: point.position, to: foot, color: 'aux', dashed: true });
      marks.push({ kind: 'point', at: foot, color: 'aux' });
    }
    return marks;
  }, [geometry, projection, projectionBase, state.centerView, state.withFigure]);

  /** Плоскость чертежа и лучи идут в сцену вместе с подсветкой шага решения. */
  const sceneCues = useMemo<readonly Cue[]>(
    () => [...cues, ...projectionCues, ...statementCues],
    [cues, projectionCues, statementCues],
  );

  /** Какой плоский чертёж на экране и стоит ли рядом с ним сцена — два разных вопроса. */
  const flatPanel = state.centerView === 'figure' ? null : state.centerView;
  const withFigure = state.centerView === 'figure' || state.withFigure;
  const layout = flatPanel && withFigure ? 'both' : state.centerView;

  const selection = useMemo(() => {
    const ids = Object.values(state.slots).flat();
    if (state.pendingSegmentStart) ids.push(state.pendingSegmentStart);
    if (statementReferenceResolved) ids.push(...statementReferenceResolved.pointIds);
    return [...new Set(ids)];
  }, [state.slots, state.pendingSegmentStart, statementReferenceResolved]);

  const spec = getTaskSpec(state.taskKind);
  const activeSlotSpec = spec.slots.find((slot) => slot.key === state.activeSlot);
  const bodyTargetPickActive = Boolean(activeSlotSpec?.target);
  const allSlotsFilled = spec.slots.every(
    (slot) => slot.target === 'figure-or-body'
      || (state.slots[slot.key]?.length ?? 0) >= slot.count,
  );
  const nameOf = (id: string) => points.find((p) => p.id === id)?.name ?? '?';

  /**
   * Разбор фигуры стоит в полосе выше подсказки режима.
   *
   * Предупреждение о вершине рождается ровно в тот момент, когда её двигают, и
   * относится к тому, что происходит на чертеже прямо сейчас; подсказка режима
   * повторяется постоянно и никуда не денется. Раньше такое предупреждение жило
   * только в левой панели ниже таблицы координат — то есть за сгибом, и учитель
   * узнавал о нём, лишь пролистав панель.
   */
  const figureWarning = geometry.analysis.issues.find((issue) => issue.severity === 'warning') ?? null;
  const figureBroken = resolved.errors.length > 0 || geometry.analysis.status === 'invalid';

  const status: ReactNode = (() => {
    if (resolved.errors.length > 0) {
      return sceneStatus(
        'Ошибка',
        <>Координаты точки {resolved.errors[0].name}: {resolved.errors[0].message}</>,
        'error',
      );
    }
    if (geometry.analysis.status === 'invalid') {
      return sceneStatus('Ошибка', geometry.analysis.issues[0]?.message, 'error');
    }
    if (statementPickActive) {
      return sceneStatus('Условие', 'Выберите на чертеже точку, линию, грань или круглое тело для вставки', 'action');
    }
    if (bodyTargetPickActive) {
      return sceneStatus('Тело', 'Выберите круглое тело на любом видимом чертеже', 'action');
    }
    if (figureWarning) {
      return sceneStatus('Фигура', figureWarning.message, 'warning');
    }
    if (state.mode === 'points') {
      return sceneStatus(
        'Точка',
        <>
          {state.flags.faces
            ? 'Щёлкните по грани или линии'
            : 'Каркас: ставьте точки на рёбра и отрезки; грани не выбираются'}
          {state.faceSnap ? '' : ' · привязка выключена'}
        </>,
      );
    }
    if (state.mode === 'move' && !withFigure) {
      return sceneStatus(
        'Перенос',
        'Недоступно без фигуры рядом — включите «фигура рядом» или переключитесь на «Фигура»',
        'warning',
      );
    }
    if (state.mode === 'move') {
      return sceneStatus(
        'Перенос',
        <>
          Перетащите точку в кружке
          {state.dragAxis === 'vertical' ? ' вверх или вниз' : ' по горизонтали'}
          {state.faceSnap ? '' : ' · привязка выключена'}
        </>,
      );
    }
    if (state.mode === 'draw') {
      return state.pendingSegmentStart ? (
        sceneStatus(
          'Отрезок',
          <>Начало — точка {nameOf(state.pendingSegmentStart)}; укажите второй конец щелчком или координатами</>,
          'action',
        )
      ) : (
        sceneStatus(
          'Отрезок',
          state.flags.faces
            ? 'Щёлкните по двум точкам, линиям или грани'
            : 'Каркас: выбирайте точки, рёбра и отрезки; грани не выбираются',
        )
      );
    }
    if (activeSlotSpec) {
      const chosen = state.slots[state.activeSlot ?? ''] ?? [];
      if (chosen.length < activeSlotSpec.count) {
        return sceneStatus(
          'Выбор',
          nextPointPrompt(activeSlotSpec.label, chosen, activeSlotSpec.count, nameOf),
          'action',
        );
      }
    }
    if (allSlotsFilled) {
      return sceneStatus(null, 'Условие заполнено — нажмите «Решить» в правой колонке');
    }
    return sceneStatus(null, 'Выберите, что хотите построить или найти — фигуру слева или задачу справа');
  })();

  const replaceDocument = async (
    document: DocumentState,
    named: boolean,
    preserveCurrent = true,
  ): Promise<boolean> => {
    try {
      if (preserveCurrent) {
        // Meaningful работа сначала доводится до draft, затем атомарно уходит в recovery.
        await repository.saveDraft(toDocumentState(state));
        await repository.replaceDraft(document);
      } else {
        // Чистый стартовый autosave не является работой и не засоряет recovery.
        await repository.saveDraft(document);
      }
      dispatch({ type: 'apply-document', document });
      setNamedRevision(named ? document.revision : null);
      setSaveStatus('saved');
      setStoredToken((token) => token + 1);
      await refreshLibrary();
      return true;
    } catch (error) {
      setSaveStatus('unavailable');
      dispatch({
        type: 'set-message',
        message: error instanceof Error ? error.message : 'Не удалось заменить текущую работу',
      });
      return false;
    }
  };

  const requestDocument = (document: DocumentState, named = false): void => {
    if (isMeaningfulDocument(toDocumentState(state))) setPendingDocument({ document, named });
    else void replaceDocument(document, named, false);
  };

  const finishIncomingShare = (): void => {
    consumeShareHash();
    incomingShare.current = null;
    acceptingShare.current = false;
    setIncomingShareState({ kind: 'idle' });
    setPendingDocument((current) => current?.fromShare ? null : current);
  };

  const acceptIncomingShare = async (
    document: DocumentState,
    title: string,
    preserveCurrent: boolean,
  ): Promise<void> => {
    const copy = copyDocument(document, 'share');
    if (await replaceDocument(copy, false, preserveCurrent)) finishIncomingShare();
    else {
      acceptingShare.current = false;
      setPendingDocument((current) => current?.fromShare ? null : current);
      setIncomingShareState(stateFromShareApplyFailure(document, title));
    }
  };

  useEffect(() => {
    if (!hydrated || incomingShareState.kind !== 'ready' || acceptingShare.current) return;
    const current = toDocumentState(state);
    const incomingTitle = incomingShareState.title || sceneDisplayTitle(incomingShareState.document.scene);
    if (isMeaningfulDocument(current)) {
      acceptingShare.current = true;
      setPersistenceModal(null);
      setPendingDocument({
        document: incomingShareState.document,
        named: false,
        fromShare: true,
        incomingTitle,
        currentTitle: sceneDisplayTitle(current.scene),
      });
      return;
    }
    acceptingShare.current = true;
    void acceptIncomingShare(incomingShareState.document, incomingTitle, false);
  }, [hydrated, incomingShareState]);

  const openFile = async (file: File) => {
    try {
      const imported = await readDocumentFile(file);
      // Замечания не мешают открыть файл, но и молчать о них нельзя: это ровно те места,
      // где написанное руками разошлось с тем, что площадка умеет.
      if (imported.warnings.length > 0) {
        dispatch({ type: 'set-message', message: `Файл открыт с замечаниями — ${describeIssues(imported.warnings)}` });
      }
      if (imported.kind === 'document') {
        setPersistenceModal(null);
        requestDocument(imported.document);
        return;
      }
      let renamed = 0;
      for (const item of imported.archive.scenes) {
        const conflict = await repository.getScene(item.documentId);
        let document = conflict
          ? copyDocument(item.payload, 'import')
          : { ...item.payload, provenance: { ...item.payload.provenance, source: 'import' as const } };
        const desiredTitle = cleanSceneTitle(document.scene.title) || 'Без названия';
        const uniqueTitle = await repository.suggestUniqueSceneTitle(desiredTitle);
        if (uniqueTitle !== desiredTitle || desiredTitle !== document.scene.title) {
          renamed += 1;
          document = {
            ...document,
            revision: document.revision + 1,
            scene: { ...document.scene, title: uniqueTitle },
          };
        }
        await repository.saveScene(document, null);
      }
      await refreshLibrary();
      if (imported.archive.draft) {
        setPersistenceModal(null);
        requestDocument(copyDocument(imported.archive.draft.payload, 'import'));
      }
      dispatch({
        type: 'set-message',
        message: `Импортировано сцен: ${imported.archive.scenes.length}${renamed > 0 ? `; переименовано: ${renamed}` : ''}`,
      });
    } catch (error) {
      const message = error instanceof DocumentImportError
        ? `Файл не открыт. ${describeIssues(error.issues)}`
        : error instanceof Error ? error.message : 'Не удалось импортировать файл';
      dispatch({ type: 'set-message', message });
    }
  };

  /** Выбранный пользователем тип определяет действие; callback ничего не подменяет. */
  const createShareLink = async (kind: ShareKind): Promise<ShareOutcome> => {
    const document = toDocumentState(state);
    if (kind === 'embedded') {
      const url = shareUrlEmbedded(document);
      const assessment = assessEmbeddedLink(url, LONG_LINK_LIMIT);
      if (assessment.kind === 'too-long') return { ok: false, ...assessment };
      return { ok: true, link: { kind: 'embedded', url } };
    }
    if (!cloud.publishShare || !cloud.online) {
      return { ok: false, kind: 'error', message: 'Онлайн-публикация сейчас недоступна. Проверьте вход и сеть.' };
    }
    try {
      const record = shareRecord(document, sceneDisplayTitle(document.scene));
      await cloud.publishShare(record);
      return { ok: true, link: { kind: 'id', url: shareUrlById(record.shareId) } };
    } catch (error) {
      return {
        ok: false,
        kind: 'error',
        message: error instanceof Error
          ? `Не удалось опубликовать снимок: ${error.message}`
          : 'Не удалось опубликовать снимок',
      };
    }
  };

  const openSaveDialog = async (
    document: DocumentState,
    copy: boolean,
    returnToScenes = false,
  ): Promise<void> => {
    try {
      const savingDocument = copy
        ? copyDocument(document, 'user')
        : { ...document, provenance: { ...document.provenance, source: 'user' as const } };
      // Пустое название — не название, а «пока не введено»: диалогу предлагаем то же,
      // что человек видит в заголовке, иначе он получит «Без названия».
      const suggested = sceneDisplayTitle(savingDocument.scene);
      const initialTitle = copy
        ? await repository.suggestUniqueSceneTitle(suggested, undefined, true)
        : cleanSceneTitle(suggested);
      setPersistenceModal({
        kind: 'save',
        request: {
          document: savingDocument,
          sourceDocumentId: document.documentId,
          sourceRevision: document.revision,
          copy,
          initialTitle,
          returnToScenes,
        },
      });
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : 'Не удалось открыть сохранение' });
    }
  };

  const findTitleConflict = useCallback(
    (title: string) => repository.findSceneByTitle(title),
    [repository],
  );

  const saveFromDialog = async (
    request: SaveRequest,
    title: string,
    overwrite?: SceneOverwriteToken,
  ) => {
    const cleanedTitle = cleanSceneTitle(title);
    if (!cleanedTitle) return { kind: 'error' as const, message: 'Введите название сцены' };
    const titleChanged = cleanedTitle !== request.document.scene.title;
    const document: DocumentState = {
      ...request.document,
      revision: request.document.revision + (titleChanged ? 1 : 0),
      scene: { ...request.document.scene, title: cleanedTitle },
    };

    try {
      let saved: DocumentEnvelope;
      let revisionConflictCopy = false;
      try {
        saved = await repository.saveScene(document, request.copy ? null : namedRevision, overwrite);
      } catch (error) {
        if (!(error instanceof RevisionConflictError)) throw error;
        const conflictTitle = await repository.suggestUniqueSceneTitle(cleanedTitle, undefined, true);
        const conflictCopy = copyDocument({ ...document, scene: { ...document.scene, title: conflictTitle } }, 'user');
        saved = await repository.saveScene(conflictCopy, null);
        revisionConflictCopy = true;
      }
      if (navigator.storage?.persist) void navigator.storage.persist();
      await refreshLibrary();
      cloud.refresh();
      setPersistenceModal(null);
      if (request.sourceDocumentId === state.documentId) {
        // Экран сохранение не забирает: `apply-saved` заменит его сохранённой версией,
        // только если с начала записи там ничего не набрали. Черновик дописывает
        // автосохранение — тем, что на экране в итоге осталось, и статус зеленеет
        // после этой записи, а не до неё.
        dispatch({ type: 'apply-saved', document: saved.payload, base: request.sourceRevision });
        setNamedRevision(saved.revision);
        setDraftToken((token) => token + 1);
      } else {
        requestDocument(saved.payload, true);
      }
      dispatch({
        type: 'set-message',
        message: revisionConflictCopy
          ? 'Обнаружен конфликт изменений — сохранена отдельная копия'
          : request.copy ? 'Копия сохранена' : 'Сцена сохранена',
      });
      return { kind: 'saved' as const };
    } catch (error) {
      if (error instanceof SceneTitleConflictError) return { kind: 'conflict' as const, scene: error.scene };
      return {
        kind: 'error' as const,
        message: error instanceof Error ? error.message : 'Не удалось сохранить сцену',
      };
    }
  };

  /** Основное сохранение: первый раз просит имя, открытая именованная задача обновляется сразу. */
  const saveCurrent = async (): Promise<void> => {
    const document = toDocumentState(state);
    if (namedRevision === null || !cleanSceneTitle(document.scene.title)) {
      await openSaveDialog(document, false);
      return;
    }
    const request: SaveRequest = {
      document: { ...document, provenance: { ...document.provenance, source: 'user' } },
      sourceDocumentId: document.documentId,
      sourceRevision: document.revision,
      copy: false,
      initialTitle: cleanSceneTitle(document.scene.title),
      returnToScenes: false,
    };
    const result = await saveFromDialog(request, request.initialTitle);
    if (result.kind === 'conflict') {
      // Обычное обновление остаётся одношаговым; вопрос появляется только при попытке
      // занять имя другой задачи, потому что молча удалить её нельзя.
      setPersistenceModal({ kind: 'save', request });
    } else if (result.kind === 'error') {
      dispatch({ type: 'set-message', message: result.message });
    }
  };

  const saveShortcut = useRef<{ run: () => Promise<void>; modalOpen: boolean }>({
    run: saveCurrent,
    modalOpen: persistenceModal !== null,
  });
  saveShortcut.current = { run: saveCurrent, modalOpen: persistenceModal !== null };

  useEffect(() => {
    const onSaveShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (!saveShortcut.current.modalOpen) void saveShortcut.current.run();
    };
    window.addEventListener('keydown', onSaveShortcut);
    return () => window.removeEventListener('keydown', onSaveShortcut);
  }, []);

  const addDeviceToAccount = async (source: DocumentEnvelope): Promise<void> => {
    try {
      const saved = await copyEnvelopeToAccount(source, repository, sceneDisplayTitle(source.payload.scene));
      await refreshLibrary();
      cloud.refresh();
      dispatch({ type: 'set-message', message: `Задача «${saved.title}» добавлена в аккаунт; оригинал остался на устройстве` });
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : 'Не удалось добавить задачу в аккаунт' });
    }
  };

  const loadMore = async (): Promise<void> => {
    if (!sceneCursor) return;
    const page = await repository.listScenes(sceneCursor, 50);
    const items = await Promise.all(page.items.map(async (item) => {
      const value = await repository.documentDurability('scene', item.documentId, item.revision);
      const sync = value?.location === 'device' ? 'local'
        : value?.location === 'synced' ? 'synced'
          : value?.location === 'failed' ? 'failed' : 'pending';
      return { ...item, sync } as DocumentEnvelope;
    }));
    setScenes((current) => [...current, ...items]);
    setSceneCursor(page.cursor);
  };

  const exportArchive = async (): Promise<void> => {
    const all: DocumentEnvelope[] = [];
    let cursor: string | null = null;
    do {
      const page = await repository.listScenes(cursor, 50);
      all.push(...page.items);
      cursor = page.cursor;
    } while (cursor);
    const draft = await repository.getDraft();
    const archive: DocumentArchive = { format: 'stereometry-archive', version: 1, exportedAt: new Date().toISOString(), draft, scenes: all };
    downloadJson(archive, 'сцены');
  };

  /**
   * «Новая задача» — заготовка остаётся, всё построенное на ней уходит. Спрашиваем,
   * только если есть что терять: на чистой сцене нажатие проходит молча.
   */
  const startNewTask = (): void => {
    const fresh = reducer(state, { type: 'reset-figure' });
    requestDocument(toDocumentState(fresh));
  };

  const isolatedPanels = compactShell || presentationMode;
  const toggleLeftPanel = (): void => {
    const next = !leftOpen;
    setLeftOpen(next);
    if (next && isolatedPanels) {
      setRightOpen(false);
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  const toggleRightPanel = (): void => {
    const next = !rightOpen;
    setRightOpen(next);
    if (next && isolatedPanels) setLeftOpen(false);
    if (!next) {
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  const enterPresentation = (): void => {
    setPresentationMode(true);
    setLeftOpen(false);
    setRightOpen(false);
    setStatementPickActive(false);
    setPickedStatementReference(null);
  };
  const leavePresentation = (): void => {
    setPresentationMode(false);
    if (!compactShell) {
      setLeftOpen(true);
      setRightOpen(true);
    }
  };
  const applyDisplayPreset = (flags: ViewportFlags): void => {
    dispatch({ type: 'set-flags', flags });
  };
  if (!hydrated) {
    return <div className="app"><p role="status">Открываем ваши задачи…</p></div>;
  }
  // Две независимые вещи: что сохранено и докуда доехало. Решение — в чистой функции.
  const saveView = describeSaveState({ local: saveStatus, durability, queued: queuedRevision });
  const onlineShareAvailable = canPublishOnline(cloud.publishShare !== null, cloud.online);
  const onlineShareUnavailableReason = onlineShareAvailable
    ? null
    : !cloud.available
      ? 'в этой сборке нет облака; нужна веб-версия с входом в аккаунт'
      : auth.status !== 'signed-in'
        ? 'войдите в аккаунт'
        : !cloud.online
          ? 'нет сети'
          : 'публикация снимков сейчас недоступна';
  const shareStatus = incomingShareState.kind === 'idle' || incomingShareState.kind === 'ready'
    ? null
    : incomingShareState;

  return (
    <div className={`app${presentationMode ? ' app--presentation' : ''}`}>
      {shareStatus ? (
        <IncomingShareStatusModal
          state={shareStatus}
          onRetry={() => {
            if (shareStatus.kind === 'apply-error') {
              acceptingShare.current = true;
              void acceptIncomingShare(
                shareStatus.document,
                shareStatus.title,
                isMeaningfulDocument(toDocumentState(state)),
              );
            } else if ('shareId' in shareStatus && shareStatus.shareId) {
              void openSharedById(shareStatus.shareId);
            }
          }}
          onClear={finishIncomingShare}
        />
      ) : null}
      {pendingDocument ? (
        <ReplaceDocumentModal
          fromShare={pendingDocument.fromShare}
          incomingTitle={pendingDocument.incomingTitle}
          currentTitle={pendingDocument.currentTitle}
          onConfirm={() => {
            if (pendingDocument.fromShare) {
              void acceptIncomingShare(
                pendingDocument.document,
                pendingDocument.incomingTitle ?? sceneDisplayTitle(pendingDocument.document.scene),
                true,
              );
            }
            else void replaceDocument(pendingDocument.document, pendingDocument.named);
          }}
          onClose={() => {
            if (pendingDocument.fromShare) finishIncomingShare();
            else setPendingDocument(null);
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'delete' ? (
        <DeleteSceneModal
          title={persistenceModal.scene.title}
          onConfirm={() => {
            const deleting = persistenceModal.scene;
            void repository.deleteScene(deleting.documentId).then(async () => {
              if (deleting.documentId === state.documentId) setNamedRevision(null);
              await refreshLibrary();
              cloud.refresh();
            }).catch((error: unknown) => {
              dispatch({ type: 'set-message', message: error instanceof Error ? error.message : 'Не удалось удалить сцену' });
            });
          }}
          onClose={() => setPersistenceModal({ kind: 'scenes' })}
        />
      ) : null}
      {persistenceModal?.kind === 'save' ? (
        <SaveSceneModal
          initialTitle={persistenceModal.request.initialTitle}
          documentId={persistenceModal.request.document.documentId}
          copy={persistenceModal.request.copy}
          onFindConflict={findTitleConflict}
          onSave={(title, overwrite) => saveFromDialog(persistenceModal.request, title, overwrite)}
          onClose={() => setPersistenceModal(persistenceModal.request.returnToScenes ? { kind: 'scenes' } : null)}
        />
      ) : null}
      {persistenceModal?.kind === 'export' ? (
        <ExportModal
          onCurrent={() => downloadJson(toDocumentState(state), sceneDisplayTitle(state.scene))}
          onAll={() => void exportArchive()}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {persistenceModal?.kind === 'share' ? (
        <ShareModal
          title={sceneDisplayTitle(state.scene)}
          onlineAvailable={onlineShareAvailable}
          onlineUnavailableReason={onlineShareUnavailableReason}
          onCreate={createShareLink}
          onExport={() => downloadJson(toDocumentState(state), sceneDisplayTitle(state.scene))}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {persistenceModal?.kind === 'account' ? (
        <AccountModal
          auth={cloud.auth}
          cloudStatus={cloud.status}
          online={cloud.online}
          onSync={cloud.refresh}
          listPublishedShares={cloud.listPublishedShares}
          listRejectedOperations={listRejectedOperations}
          retryRejectedOperation={retryRejectedOperation}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}

      <header className="topbar">
        <div className="topbar__document">
          <div className="topbar__brand">
            <h1 className="sr-only">Координатно-векторный метод — стереометрия, 10–11 класс</h1>
            <span className="topbar__title topbar__title--full" aria-hidden="true">Координатно-векторный метод</span>
            <span className="topbar__title topbar__title--compact" aria-hidden="true">Стереометрия</span>
            <span className="topbar__subtitle" aria-hidden="true">стереометрия, 10–11 класс</span>
          </div>

          <div className="topbar__scene">
            <TextInput
              value={state.scene.title}
              onChange={(title) => dispatch({ type: 'set-scene-title', title })}
              ariaLabel="Название задачи"
              placeholder={sceneDisplayTitle(state.scene)}
            />
          </div>
          {/* История относится к открытому документу, поэтому стоит рядом с его
              названием, но остаётся вне обвязки конкретного чертежа. */}
          <div className="topbar__history">
            <Button
              size="sm"
              onClick={() => dispatch({ type: 'undo' })}
              disabled={!canUndo(state)}
              title="Отменить последнее изменение (Ctrl+Z)"
            >
              <span className="button-icon" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 5H3v-4" />
                  <path d="M3.5 5a7 7 0 1 1-.2 8.5" />
                </svg>
              </span>
              Отменить
            </Button>
            <Button
              size="sm"
              onClick={() => dispatch({ type: 'redo' })}
              disabled={!canRedo(state)}
              title="Вернуть отменённое (Ctrl+Shift+Z)"
            >
              <span className="button-icon" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13 5h4v-4" />
                  <path d="M16.5 5a7 7 0 1 0 .2 8.5" />
                </svg>
              </span>
              Вернуть
            </Button>
          </div>
        </div>

        <div className="topbar__actions">
          <div className="topbar__save">
            <Button variant="primary" onClick={() => void saveCurrent()}>
              {namedRevision === null ? 'Добавить в мои задачи' : 'Сохранить изменения'}
            </Button>
            <Button onClick={() => setPersistenceModal({ kind: 'share' })} title="Отдать копию сцены ссылкой">
              Поделиться
            </Button>
            {/* Какая версия сейчас на экране и в каком она состоянии. «Сохраняем на
                устройстве…» говорится о двух разных вещах — идущей записи и версии,
                которой нет в записанном черновике, — и по одному тексту их не различить
                ни в отчёте упавшей проверки, ни в чужом CI. */}
            <span
              className="save-status"
              role="status"
              data-revision={state.revision}
              data-document={state.documentId}
              data-stage={saveStatus}
            >
              {saveView.retryable ? (
                <button type="button" className={`save-status__line save-status__retry save-status__line--${saveView.tone}`} onClick={cloud.refresh}>
                  {saveView.label}
                </button>
              ) : <span className={`save-status__line save-status__line--${saveView.tone}`}>{saveView.label}</span>}
              <span className="save-status__detail">{saveView.detail}</span>
            </span>
          </div>
          <div className="topbar__library">
            <Button onClick={() => setPersistenceModal({ kind: 'scenes' })}>Задачи</Button>
            <Button onClick={startNewTask} title="Оставить заготовку, убрать построенное и очистить условие">
              Новая задача
            </Button>
            {saveView.offerExport ? <Button onClick={() => setPersistenceModal({ kind: 'export' })}>Экспортировать</Button> : null}
            {/* Показ убирает всю обвязку целиком, а не что-то в чертеже, поэтому стоит
                рядом с остальными действиями над окном, а не в полосе над холстом:
                там он отнимал у неё ширину и ломал ленту на две строки. Выход из
                показа остаётся в самом показе — на ленте панелей. */}
            {presentationMode ? null : (
              <Button onClick={enterPresentation} title="Оставить максимум места для чертежа">
                Режим показа
              </Button>
            )}
            <AccountButton auth={cloud.auth} onOpen={() => setPersistenceModal({ kind: 'account' })} />
            <Button variant="ghost" onClick={() => setHelpOpen(true)}>
              Справка
            </Button>
          </div>
        </div>
      </header>

      {state.message ? (
        <div className="toast" role="status" aria-live="polite">
          {state.message}
        </div>
      ) : null}
      {incompatibleDraft ? (
        <div className="storage-warning" role="status" aria-live="polite">
          Локальный черновик записан в прежнем формате и не открыт. Он сохранён — выгрузить его можно
          в разделе «Мои задачи».
        </div>
      ) : null}
      {quotaWarning ? (
        <div className="storage-warning" role="status" aria-live="polite">
          Хранилище заполнено примерно на 80%. Экспортируйте важные сцены.
        </div>
      ) : null}

      <main
        className={[
          'workspace',
          leftOpen ? 'workspace--panel-left' : 'workspace--left-closed',
          rightOpen ? 'workspace--panel-right' : 'workspace--right-closed',
          presentationMode ? 'workspace--presentation' : '',
        ].join(' ')}
      >
        {/* На узком экране колонки становятся выдвижными, и открывает их эта лента.
            На широком её нет: там колонки стоят рядом, а сворачивает их «‹». */}
        <div className="workspace__tabs">
          <span className="workspace__tabs-label">Панели</span>
          <Button active={leftOpen} onClick={toggleLeftPanel} ariaExpanded={leftOpen} ariaControls="column-figure">
            Фигура
          </Button>
          <Button active={rightOpen} onClick={toggleRightPanel} ariaExpanded={rightOpen} ariaControls="column-task">
            Задача и решение
          </Button>
          {presentationMode ? (
            <span className="workspace__presentation-exit">
              <Button onClick={leavePresentation}>Завершить показ</Button>
            </span>
          ) : null}
        </div>

        {/* Колонка остаётся в дереве и на узком экране только уезжает за край: так
            переживают её прокрутка, фокус и смонтированное содержимое. */}
        <aside className="column column--left" id="column-figure">
          <div className="column__head">
            <span>Фигура</span>
            <button type="button" className="column__collapse hit-target" onClick={() => setLeftOpen(false)} aria-label="Скрыть колонку «Фигура»">
              <span aria-hidden="true">‹</span>
              <span className="column__collapse-label">Скрыть</span>
            </button>
          </div>
          <div className="column__scroll">
            <FigurePanel
              state={state}
              resolved={resolved}
              circles={circles}
              bodies={bodies}
              figureAnalysis={geometry.analysis}
              faces={geometry.faces}
              edges={topologyEdges}
              dispatch={dispatch}
            />
          </div>
        </aside>
        <button
          type="button"
          className="column-stub column-stub--left hit-target"
          onClick={() => setLeftOpen(true)}
          title="Показать колонку «Фигура»"
        >
          Фигура ›
        </button>

        <section className="column column--center">
          {/*
            Одна полоса на два вопроса о показе: что за чертёж перед нами и с какой
            стороны на него смотреть. Оба относятся к центру целиком, поэтому стоят
            вместе, а не расползаются по колонке и по верхней панели.
          */}
          {/* Выбранная вкладка сливается с тем, что нарисовано прямо под ней, а под
              полосой стоит либо объёмная сцена, либо белый плоский чертёж — отсюда
              и модификатор. Первой в центре всегда идёт сцена, если она вообще
              на экране, поэтому условие — ровно `withFigure`. */}
          <div className={`center-tabs${withFigure ? ' center-tabs--over-scene' : ''}`}>
            <div className="center-tabs__views">
              <Segmented
                value={state.centerView}
                onChange={(view) => dispatch({ type: 'set-center-view', view })}
                ariaLabel="Какой чертёж показывать"
                options={[
                  {
                    value: 'figure',
                    label: 'Фигура',
                    title: 'Только объёмный чертёж',
                    icon: CENTER_VIEW_ICONS.figure,
                  },
                  {
                    value: 'net',
                    label: 'Развёртка',
                    title: 'Плоская развёртка многогранника',
                    icon: CENTER_VIEW_ICONS.net,
                  },
                  {
                    value: 'projection',
                    label: 'Проекция',
                    title: 'Выносной чертёж: вид на выбранную грань или из выбранной вершины',
                    icon: CENTER_VIEW_ICONS.projection,
                  },
                ]}
              />
            </div>

            {/* Рядом с самой фигурой ставить нечего — при ней переключателя нет. */}
            {state.centerView === 'figure' ? null : (
              <Switch
                checked={state.withFigure}
                onChange={(value) => dispatch({ type: 'set-with-figure', value })}
                label="фигура рядом"
                title="Показывать объёмную фигуру рядом с плоским чертежом"
              />
            )}

            {/* Виды камеры — только когда объёмная сцена на экране: плоский чертёж
                поворачивать не с чего. Подписи «Вид камеры» над ними нет: четыре
                ракурса, собранные в одну обведённую группу у правого края, читаются
                как группа и без заголовка, а имя для скринридера даёт aria-label. */}
            {withFigure ? (
              <div className="center-tabs__camera" role="group" aria-label="Вид камеры">
                {STANDARD_VIEWS.map((view) => (
                  <Button
                    key={view.value}
                    size="sm"
                    variant="ghost"
                    onClick={() => sceneController.current?.setStandardView(view.value)}
                    title={view.title}
                  >
                    {view.label}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="center-body">
            {/* Инструмент один на оба чертежа: на развёртке точки ставят теми же
                режимами, что и на фигуре. */}
            <ToolRail
              mode={state.mode}
              onModeChange={(mode) => dispatch({ type: 'set-mode', mode })}
              folded={sceneReport.folded}
              onToggleFold={() => sceneController.current?.toggleFold()}
              foldAvailable={withFigure && unfolding.faces.length > 0}
              moveDisabled={!withFigure}
            />

            <div className="center-stage">
          <div className={`center-views center-views--${layout}`}>
            {/* Виден только когда центру не хватает ширины на два чертежа сразу. */}
            <p className="center-views__note">Фигура рядом не помещается — она вернётся на широком экране.</p>
            {withFigure ? (
              <ScenePanel
                controller={sceneController}
                onReport={setSceneReport}
                figure={figure}
                unfolding={unfolding}
                cues={sceneCues}
                selection={selection}
                selectedSegmentId={state.selectedSegmentId}
                flags={state.flags}
                refitToken={state.refitToken}
                mode={state.mode}
                referencePickActive={statementPickActive}
                bodyPickActive={bodyTargetPickActive}
                draggable={draggable}
                dragAxis={state.dragAxis}
                onDragAxisChange={(axis) => dispatch({ type: 'set-drag-axis', axis })}
                awaitingSegmentEnd={state.mode === 'draw' && state.pendingSegmentStart !== null}
                faceSnap={state.faceSnap}
                onFaceSnapChange={(value) => dispatch({ type: 'set-face-snap', value })}
                dashedAvailable={geometry.analysis.capabilities.visibility}
                scale={state.scale}
                onPickPoint={(id) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'point', pointId: id });
                    setStatementPickActive(false);
                  } else dispatch({ type: 'pick-point', id });
                }}
                onHoverPoint={setSceneHoverPointId}
                onPickSegment={(ids, at) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'line', a: ids[0], b: ids[1] });
                    setStatementPickActive(false);
                    return;
                  }
                  const segment = segmentBetween(ids);
                  dispatch({ type: 'pick-segment', ids, at, crossings: segment ? crossings.get(segment.id) : undefined });
                }}
                onPickFace={(ids, hit) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'face', refs: [...ids] });
                    setStatementPickActive(false);
                  } else dispatch({ type: 'pick-face', ids, hit });
                }}
                onPickBody={(id, hit) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'body', bodyId: id });
                    setStatementPickActive(false);
                    return;
                  }
                  if (bodyTargetPickActive && activeSlotSpec) {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: id });
                    return;
                  }
                  if (state.mode === 'points' || state.mode === 'draw') {
                    const geometry = bodies.find((body) => body.id === id)?.geometry;
                    const def = geometry ? bodyClickToPointDef(id, geometry, hit.at) : null;
                    if (def) dispatch({ type: 'pick-body-surface', def });
                    else dispatch({ type: 'set-message', message: 'Точку на этой поверхности нельзя задать точно' });
                  }
                }}
                segmentStart={state.mode === 'draw' ? state.pendingSegmentStart : null}
                onPreviewFace={previewFace}
                onPreviewSegment={previewSegment}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={() => dispatch({ type: 'drag-end' })}
                onDragCancel={handleDragCancel}
                onFinishSegmentAt={(x, y, z) => dispatch({ type: 'finish-segment-at', x, y, z })}
                onCancelSegment={() => dispatch({ type: 'cancel-segment' })}
                onFlagChange={(key, value) => dispatch({ type: 'set-flag', key, value })}
              />
            ) : null}

            {flatPanel === 'net' ? (
              <NetPanel
                unfolding={unfolding}
                solidNets={solidNetSheet.nets}
                bodyPoints={netBodyPoints}
                solidWarnings={solidNetSheet.warnings}
                figure={figure}
                mode={state.mode}
                referencePickActive={statementPickActive || bodyTargetPickActive}
                onPickReference={(reference) => {
                  if (statementPickActive) {
                    setPickedStatementReference(reference);
                    setStatementPickActive(false);
                  } else if (bodyTargetPickActive && activeSlotSpec && reference.kind === 'body') {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: reference.bodyId });
                  }
                }}
                showLabels={state.flags.labels}
                showLengths={state.netLengths}
                lengthOf={lengthOf}
                onPickFace={(ids, at) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'face', refs: [...ids] });
                    setStatementPickActive(false);
                    return;
                  }
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPickBody={(id, position) => dispatch({
                  type: 'pick-body-surface',
                  def: {
                    kind: 'on-body',
                    bodyId: id,
                    surface: position.surface,
                    chart: position.chart,
                    u: decimalString(position.u),
                    v: decimalString(position.v),
                    ...(position.t === undefined ? {} : { t: decimalString(position.t) }),
                  },
                })}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
                onLengthsChange={(value) => dispatch({ type: 'set-net-lengths', value })}
              />
            ) : null}

            {flatPanel === 'projection' ? (
              <ProjectionPanel
                projection={projection}
                baseKey={baseKey}
                baseOptions={baseOptions}
                onBaseChange={(value) =>
                  dispatch({ type: 'set-projection-base', base: parseBaseKey(value) })
                }
                labels={projectionText}
                styles={flatStyles(figure.segments, [...figure.circles, ...figure.bodies])}
                bodyLabels={projectionBodyLabels}
                overlay={projectionOverlay}
                mode={state.mode}
                referencePickActive={statementPickActive || bodyTargetPickActive}
                onPickReference={(reference) => {
                  if (statementPickActive) {
                    setPickedStatementReference(reference);
                    setStatementPickActive(false);
                  } else if (bodyTargetPickActive && activeSlotSpec && reference.kind === 'body') {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: reference.bodyId });
                  }
                }}
                showLabels={state.flags.labels}
                showLengths={state.projectionLengths}
                showHeights={state.projectionHeights}
                dashed={state.flags.dashed}
                lengthOf={lengthOf}
                onLengthsChange={(value) => dispatch({ type: 'set-projection-lengths', value })}
                onHeightsChange={(value) => dispatch({ type: 'set-projection-heights', value })}
                onPickFace={(ids, at) => {
                  if (statementPickActive) {
                    setPickedStatementReference({ kind: 'face', refs: [...ids] });
                    setStatementPickActive(false);
                    return;
                  }
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPickBody={(id, at) => {
                  if (state.mode !== 'points' && state.mode !== 'draw') return;
                  const geometry = bodies.find((body) => body.id === id)?.geometry;
                  const def = geometry ? bodyClickToPointDef(id, geometry, [...at]) : null;
                  if (def) dispatch({ type: 'pick-body-surface', def });
                }}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
              />
            ) : null}
          </div>

              {/*
                Единственная полоса, которой досталось постоянное место под чертежом:
                она отвечает на вопрос «что от меня сейчас хотят» и меняется поминутно.
                Высота у неё фиксированная — иначе длинное предупреждение, пришедшее
                посреди перетаскивания, сдвинуло бы холст, и точка уехала бы из-под пальца.
              */}
              <div className="center-status">
                <span className="center-status__text">
                {sceneReport.unfolded ? (
                  sceneStatus('Развёртка', 'Точки не ставятся; любой режим работы сложит фигуру обратно', 'action')
                ) : sceneReport.freeze === 'discontinuous' ? (
                  <span data-testid="drag-status">
                    {sceneStatus('Перенос', 'Приостановлен: ведите медленнее или поверните сцену', 'warning')}
                  </span>
                ) : sceneReport.freeze === 'grazing' ? (
                  <span data-testid="drag-status">
                    {sceneStatus('Перенос', 'Поверните сцену или смените направление: луч скользит вдоль поверхности', 'warning')}
                  </span>
                ) : (
                  status
                )}
                </span>

                {/* Путь назад стоит рядом с причиной, а не за сгибом левой панели:
                    сломать фигуру можно одним движением мыши, и ответ на вопрос
                    «как вернуть» должен быть виден там же, где сказано, что случилось. */}
                {(figureBroken || figureWarning) && !sceneReport.unfolded && !sceneReport.freeze && canUndo(state) ? (
                  <span className="center-status__action">
                    <Button
                      size="sm"
                      onClick={() => dispatch({ type: 'undo' })}
                      title="Отменить последнее изменение (Ctrl+Z)"
                    >
                      Вернуть как было
                    </Button>
                  </span>
                ) : null}

                {/* Что рисовать на чертеже, настраивают раз в урок. Постоянной полосы
                    это не заслуживает — кнопка со списком стоит здесь же, в подсказке.
                    Без объёмной фигуры на экране («фигура рядом» выключена) часть флагов
                    не имеет к чему относиться — их скрываем, а не показываем всплывающими
                    впустую: подписи, координаты и пунктир плоские чертежи используют
                    независимо от того, стоит ли рядом сцена. */}
                <Popover label="Оформление ▾" title="Оформление чертежа">
                  <div className="display-settings">
                    {withFigure ? (
                      <div className="display-settings__group">
                        <span className="display-settings__title">Быстрый вид</span>
                        <div className="display-settings__presets">
                          {DISPLAY_PRESETS.map((preset) => {
                            const active = Object.entries(preset.flags).every(
                              ([key, value]) => state.flags[key as keyof ViewportFlags] === value,
                            );
                            return (
                              <Button
                                key={preset.id}
                                size="sm"
                                active={active}
                                onClick={() => applyDisplayPreset(preset.flags)}
                                title={preset.title}
                              >
                                {preset.label}
                              </Button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    <div className="display-settings__group">
                      <span className="display-settings__title">Подписи</span>
                      <Switch
                        checked={state.flags.labels}
                        onChange={(value) => dispatch({ type: 'set-flag', key: 'labels', value })}
                        label="Названия вершин"
                      />
                      <Switch
                        checked={state.flags.coords}
                        onChange={(value) => dispatch({ type: 'set-flag', key: 'coords', value })}
                        label="Координаты"
                        disabled={!state.flags.labels}
                        title="Показывать координаты рядом с каждой точкой"
                      />
                    </div>

                    <div className="display-settings__group">
                      <span className="display-settings__title">Геометрия</span>
                      <Switch
                        checked={state.flags.dashed}
                        onChange={(value) => dispatch({ type: 'set-flag', key: 'dashed', value })}
                        label="Невидимые — пунктиром"
                        disabled={!geometry.analysis.capabilities.visibility}
                        title={
                          geometry.analysis.capabilities.visibility
                            ? 'Невидимые рёбра и отрезки — штриховой линией, как на чертеже'
                            : 'Пунктир доступен только для проверенной выпуклой фигуры'
                        }
                      />
                      {withFigure ? (
                        <>
                          <Switch
                            checked={state.flags.faces}
                            onChange={(value) => dispatch({ type: 'set-flag', key: 'faces', value })}
                            label="Грани: заливка и выбор"
                            title="Выключите грани, чтобы выбирать каркас насквозь: точки ставятся только на рёбра и отрезки"
                          />
                          <p className="hint hint--tight">
                            Выключенные грани — каркас: точки ставятся только на рёбра, а дальние вершины и
                            рёбра выбираются сквозь фигуру.
                          </p>
                        </>
                      ) : null}
                    </div>

                    {withFigure ? (
                      <div className="display-settings__group">
                        <span className="display-settings__title">Координатная система</span>
                        <Switch
                          checked={state.flags.axes}
                          onChange={(value) => dispatch({ type: 'set-flag', key: 'axes', value })}
                          label="Оси"
                        />
                        <Switch
                          checked={state.flags.grid}
                          onChange={(value) => dispatch({ type: 'set-flag', key: 'grid', value })}
                          label="Сетка"
                        />
                      </div>
                    ) : null}
                  </div>
                </Popover>
              </div>
            </div>
          </div>
        </section>

        <aside className="column column--right" id="column-task">
            <div className="column__head">
              <span>Задача и решение</span>
              <button type="button" className="column__collapse hit-target" onClick={() => {
                setRightOpen(false);
                setStatementPickActive(false);
                setPickedStatementReference(null);
              }} aria-label="Скрыть колонку «Задача и решение»">
                <span className="column__collapse-label">Скрыть</span>
                <span aria-hidden="true">›</span>
              </button>
            </div>
            <div className="column__scroll">
              <TaskPanel
                state={state}
                points={points}
                outcome={outcome}
                solveBlocked={state.taskKind === 'section' && sectionTarget === FIGURE_TARGET ? sectionBlocked : null}
                faces={geometry.faces}
                bodies={solveBodies}
                sceneHoverPointId={sceneHoverPointId}
                onStatementReferenceFocus={setStatementReference}
                statementPickActive={statementPickActive}
                pickedStatementReference={pickedStatementReference}
                onStartStatementPick={() => {
                  setPickedStatementReference(null);
                  setStatementPickActive(true);
                }}
                onCancelStatementPick={() => {
                  setStatementPickActive(false);
                  setPickedStatementReference(null);
                }}
                dispatch={dispatch}
              />
            </div>
        </aside>
        <button
          type="button"
          className="column-stub column-stub--right hit-target"
          onClick={() => setRightOpen(true)}
          title="Показать колонку «Задача»"
        >
          ‹ Задача
        </button>
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openFile(file);
          event.target.value = '';
        }}
      />

      {persistenceModal?.kind === 'scenes' ? (
        <ScenesModal
          current={toDocumentState(state)}
          currentNamed={namedRevision !== null}
          currentStatus={saveView.label}
          scenes={scenes}
          recovery={recovery}
          deviceDraft={deviceDraft}
          deviceScenes={deviceScenes}
          hasMore={sceneCursor !== null}
          onLoadMore={() => void loadMore()}
          onClose={() => setPersistenceModal(null)}
          onOpen={(document) => { setPersistenceModal(null); requestDocument(document, true); }}
          onCopy={(document) => void openSaveDialog(document, true, true)}
          onSaveCurrent={() => { setPersistenceModal(null); void saveCurrent(); }}
          onAddDevice={(envelope) => void addDeviceToAccount(envelope)}
          onDelete={(scene) => setPersistenceModal({ kind: 'delete', scene })}
          onPickTask={(task) => {
            const next = reducer(state, { type: 'load-library-task', task });
            requestDocument(toDocumentState(next));
            setPersistenceModal(null);
          }}
          onImport={() => fileInputRef.current?.click()}
          onExport={() => setPersistenceModal({ kind: 'export' })}
        />
      ) : null}
      {helpOpen ? <HelpModal onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
