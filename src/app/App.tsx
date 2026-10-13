import { changeLocale, type AppLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/** Assembly of the platform: three columns, shared state, autosave. */

import { createPortal } from 'react-dom';
import { practiceAllows, practiceListChoice, practicePickAllowed, practiceStep, practiceTargetKey, practiceWait, PRACTICE_CLEAN, PRACTICE_SOLVE, PRACTICE_TASKBOOK } from './practice';
import { PracticeGuide, type PracticeControls } from '../ui/help/PracticeGuide';
import { guidanceMiss } from '../ui/help/practiceGuidance';
import { PracticeWindowNote } from '../ui/help/ContextualGuidance';
import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { displayName, radIsSimpleRational, radToLabel, rootSumValue, rootValue, vecToLabel } from '../math/format';
import { dimensionalPlain, hasLabel, type MeasureScale } from '../math/dimension';
import { tryParseExact } from '../math/parse';
import { radDiv, radIsZero, radToNumber } from '../math/rad';
import { rat } from '../math/rational';
import { vApprox, vDot, vLenSq, vSub, type V3 } from '../math/vec3';
import { solidNetSegment, unfoldSolid, type NetMeasure, type NetSolid, type NetSurfacePosition, type SolidNet } from '../geometry/solidNet';
import { mergeConeFoldMarks, type FoldPlan } from '../geometry/foldPlan';
import { footOnPlane } from '../geometry/section';
import { surfaceCircles, surfaceMarks, surfaceSegments, unfoldFigure } from '../geometry/unfold';
import {
  baseExists,
  defaultBase,
  project,
  sameProjectionBase,
  type DrawingBase,
  type ProjectionBase,
} from '../geometry/project';
import { type DragConstraint, dragConstraintFor } from '../model/drag';
import {
  capabilityError,
  computeFigure,
  faceBoundaryEdges,
  toSolvePoints,
  topologyEdgeKeys,
} from '../model/figure';
import { resolveBodies, solidOfBody, type BodyGeometry } from '../model/bodies';
import { bodyClickToPointDef, bodyDefChart, bodyNetToPointDef, isBodySurfaceDef } from '../model/bodySurface';
import { measuresOfSolid } from '../model/solidMeasures';
import { segmentLength } from '../model/measures';
import { resolveCircles } from '../model/circles';
import { resolveSections } from '../model/sections';
import { polyhedronEdges, resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { pointsProgress } from './polyhedronConstructions';
import { sectionOwnSides } from './sectionConstructions';
import { sectionCue, statementFocus } from './statementFocus';
import { circlePointFrame } from '../model/onCircle';
import { collectCrossings } from '../model/crossings';
import { faceClickToPlacement, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { projectionLabels, projectionPlaneOf } from '../model/projection';
import {
  definitionRefs,
  canonicalEdgeKey,
  canonicalFaceKey,
  describeBody,
  describeDefinition,
  faceEdges,
  faceRefsForDisplay,
  isSceneEmpty,
  lineNameForDisplay,
  pointName,
  resolveScene,
} from '../model/scene';
import type { PointDef, Scene } from '../model/types';
import { applyTheme, readStoredTheme, storeTheme, type Theme } from './theme';
import { bodyColor, segmentColor } from '../scene/palette';
import type { ViewportFlags } from '../scene/view';
import type { BodyPreview, FacePickHit, FacePreview, RenderFigure, ScenePickHit } from '../scene/viewport';
import { solve, type SolveInput } from '../solve/solvers';
import { getMethodOptions } from '../solve/methods';
import { stepPlaneLabel } from '../solve/stepViews';
import { reconcileProgress } from '../solve/steps';
import { FIGURE_TARGET, getTaskSpec, isSectionTask, slotFilled, slotIds, slotTakes, targetTakes, type Cue, type Solution, type SolutionStep, type StepView } from '../solve/types';
import { HelpWelcome, useHelpWelcome } from '../ui/HelpWelcome';
import { OpeningGate } from '../ui/OpeningGate';
import { PanelResizeHandle, usePanelWidth } from '../ui/PanelResizeHandle';
import { useHelpSession } from '../ui/help/useHelpSession';
import { FigurePanel, type FigureRoute } from '../ui/FigurePanel';
import {
  ConfirmModal,
  DelayedBusyModal,
  DeleteSceneModal,
  ExportModal,
  HelpModal,
  Modal,
  IncomingShareStatusModal,
  ReplaceDocumentModal,
  SaveSceneModal,
  type ReplaceDocumentKind,
} from '../ui/Modals';
import { NetPanel } from '../ui/NetPanel';
import { ProjectionPanel, type ProjectionOverlay } from '../ui/ProjectionPanel';
import { projectCues } from '../ui/projectionCues';
import { SketchPanel } from '../ui/SketchPanel';
import { SketchInspector } from '../ui/SketchInspector';
import { flatStyles } from '../ui/flat';
import { ScenePanel, type SceneController, type SceneReport } from '../ui/ScenePanel';
import { NotesButton, NotesIcon, NotesToolbar, type NotesController } from '../ui/SceneInk';
import { ViewMenu } from '../ui/ViewMenu';
import { EMPTY_INK_SESSION, type InkSession } from '../ui/sceneInk';
import { TaskPanel } from '../ui/TaskPanel';
import { StepCaption, StepRemote, WalkthroughCard } from '../ui/Walkthrough';
import { stepStatusText } from '../ui/stepProgress';
import { ToolRail, toolOrderFor } from '../ui/ToolRail';
import { Button, Formula, Segmented, Switch } from '../ui/atoms';
import { placeMenu, type MenuPlacement } from '../ui/menuPlacement';
import {
  describeIssues,
  downloadJson,
  DocumentImportError,
  readDocumentFile,
} from './persist';
import { createDocumentArchive } from './exportArchive';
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
import {
  canRedo,
  canUndo,
  createInitialState,
  draftSnapshot,
  emptyDraftHistoryRecord,
  reducer,
  restoreDraftHistory,
  restoredPristineRevision,
  toDocumentState,
  toDraftHistoryRecord,
  type CenterView,
} from './store';
import { useCloud } from './useCloud';
import { reportTelemetry } from './telemetry';
import { consumeCleanStart, sessionStore } from './crashRecovery';
import { mayShowWelcome } from './welcomeEntry';
import { publishShownWork } from './lastGoodWork';
import { DraftSession, awaitScopeDeparture, departScope, departureBackup } from './sessionHandoff';
import { CloudConflictError } from './cloud';
import { useCatalogBackend } from './useCatalog';
import { useFavorites } from './useFavorites';
import { isPublicationId, type CatalogDetail } from './catalog';
import { recordAcceptedPublication } from './catalogViews';
import { rememberTaskbookReturn, consumeTaskbookReturn } from './taskbookNavigation';
import { PublicationPreviewModal, PublishCatalogModal } from '../ui/Catalog';
import { TasksModal, initialTasksView, unreadableDraftTitle, type TasksViewState } from '../ui/TasksModal';
import { describeSaveState, workKey, type LocalStage } from './saveState';
import { Icon, Topbar } from '../ui/Topbar';
import { SiteUpdateNotice } from '../ui/SiteUpdateNotice';
import {
  AccountModal,
  PasswordResetModal,
  RegistrationConfirmModal,
  readAuthOutcome,
  readConfirmToken,
  readResetToken,
} from '../ui/Account';
import { ShareModal, type ShareOutcome } from '../ui/Modals';
import { ClassVariantsModal } from '../ui/ClassVariantsModal';
import { useClassVariantsTask } from '../ui/useClassVariantsTask';
import { LONG_LINK_LIMIT } from './share';
import { documentDisplayTitle } from './displayTitle';
import { isPrinting, watchPrinting } from './printing';
import { copyDocument, type DocumentEnvelope, type DocumentState } from './document';
import type { ClassVariantsSet, StatementReference } from './document';
import {
  accountPersistenceScope,
  cleanSceneTitle,
  copyEnvelopeToAccount,
  createSceneRepository,
  MemorySceneRepository,
  RevisionConflictError,
  SceneTitleConflictError,
  type PersistenceScope,
  type DocumentDurability,
  type DurableKind,
  type SceneRepository,
  type SceneOverwriteToken,
} from './repository';
import { useAuth, type AuthState } from '../auth/useAuth';
import {
  liveSelections,
  sameSelection,
  type OperandKind,
  selectionMeasure,
  updateSelections,
  type SceneObjectSelection,
  type SceneObjectSelections,
} from './selection';
import {
  liveSketchSelections,
  selectSketchObject,
  type SketchRelationPick,
  type SketchSelection,
  type SketchSelections,
} from './sketchSelection';
import {
  acceptsOperand,
  describeSelection,
  objectActions,
  objectMenuActions,
  runObjectAction,
  sceneMenuActions,
  sceneMenuTitle,
  type ObjectAction,
  type ObjectActionContext,
} from './objectActions';
import { collectingAction, multiObjectActions } from './multiObjectActions';
import { selectionContextStatus } from './contextStatus';
import { hiddenObjects, hideableRef } from './visibility';
import { bodySurfacePlacement } from './bodySurfacePlacement';
import { circlePlacement } from './circlePlacement';
import { circleFaceAttachments } from './circleAttachments';
import { questionScene } from './questionScene';
import { buildSolveInput, solveBodiesOf } from './solveInput';
import { taskIsReady } from './taskReadiness';
import { describeLessonChanges, lessonChangesInline, type LessonChanges } from './lessonChanges';
import { useFullscreen } from '../ui/fullscreen';
import { solutionPointLabels } from '../solve/solutionLabels';
import { createTaskComputationCache } from './taskComputation';
import { finishExactDragActions, type PendingExactDrag } from './exactDragFrame';

/**
 * Whether exactly this record is in the send queue.
 *
 * `documentDurability` reports `queued` both for a record waiting to be sent and for one that
 * the cloud has not confirmed and no longer will: after a divergence the local edit stays on the
 * device, the cloud branch becomes the confirmed one for the row, and the queue is empty.
 * The top status line must tell these two states apart, so it asks the queue directly.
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
    // A deletion carries no revision, so it is filtered out before the operation kind is
    // compared: after narrowing by `wanted` it is no longer in the union.
    if (operation.operation === 'delete') return false;
    return operation.operation === wanted
      && operation.documentId === documentId
      && operation.envelope.revision === revision;
  });
}

/**
 * Coordinates written as something other than a rational number: √3, (1+√5)/2 and the like.
 * Dragging overwrites them, so they are warned about separately.
 */
function exactAxes(def: Extract<PointDef, { kind: 'coords' }>): string[] {
  return (['x', 'y', 'z'] as const)
    .filter((axis) => {
      const parsed = tryParseExact(def[axis]);
      return parsed.ok && !radIsSimpleRational(parsed.value);
    })
    .map((axis) => def[axis]);
}

/**
 * The key of a step's plane in the list of bases. It is never parsed back into a base: the
 * entry is the one already standing, and choosing it changes nothing.
 */
const STEP_PLANE_KEY = 'step:';

/** The base of the offset drawing as a string for the choice list and back. */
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

/** The same net, shifted to the right along the sheet. */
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

/**
 * A short caption of the ghost: what will appear on click. The name of the face is not written —
 * it is already under the cursor, and a long caption would cover the drawing.
 */
function previewLabel(scene: Scene, edges: ReadonlySet<string>, spot: FaceSpot): string {
  if (spot.kind === 'existing') return pointName(scene, spot.id);
  const def = spot.def;
  if (def.kind === 'on-face') {
    const { along, across } = faceEdges(scene, def.refs);
    return tr("{{0}} по {{1}}, {{2}} по {{3}}", [def.u, along, def.v, across]);
  }
  // The ghost says the same sentence the catalogue row will say a click later, minus the
  // word «на ребре»: the line under the cursor named as the figure names it, and the end the
  // ratio is counted from spelled out, because the name no longer carries that end.
  if (def.kind === 'ratio') {
    return tr("{{0}}, {{1}} : {{2}} от {{3}}", [lineNameForDisplay(scene, def.a, def.b), def.m, def.n, pointName(scene, def.a)]);
  }
  return describeDefinition(scene, edges, def);
}

function pointCoordinateLabel(position: V3, scale: MeasureScale): string {
  return hasLabel(scale)
    ? `(${[position.x, position.y, position.z]
        .map((coordinate) => dimensionalPlain(radToLabel(coordinate), 1, scale))
        .join('; ')})`
    : vecToLabel(position);
}

/**
 * The key belongs to whoever is typing.
 *
 * A text field is not only `input` and `textarea`: the statement bound to the figure is
 * edited in a contenteditable surface, and Delete there takes a letter away, not the
 * selected vertex. One question for every key of the workspace, so that no key grows an
 * answer of its own and they cannot drift apart.
 */
function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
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

/**
 * What to do next in a point field. `label` is null where the field's name already stands beside
 * the message (the capture bar's title): saying it again read «Секущая плоскость — Секущая
 * плоскость — выберите первую точку».
 */
function nextPointPrompt(label: string | null, chosenIds: readonly string[], total: number, nameOf: (id: string) => string): string {
  const ordinal = [tr("первую"), tr("вторую"), tr("третью")][chosenIds.length] ?? tr("следующую");
  const chosen = chosenIds.map(nameOf);
  if (label === null) {
    return chosen.length === 0
      ? tr("Выберите {{0}} точку", [ordinal])
      : tr("Уже выбрано: {{0}}; укажите {{1}} точку из {{2}}", [chosen.join(', '), ordinal, total]);
  }
  return chosen.length === 0
    ? tr("{{0}} — выберите {{1}} точку", [label, ordinal])
    : tr("{{0}} — уже выбрано: {{1}}; укажите {{2}} точку из {{3}}", [label, chosen.join(', '), ordinal, total]);
}

/*
 * What the platform calls itself.
 *
 * It used to be “Coordinate-vector method” (the coordinate-vector method): the method is the
 * core of the solver, but not all that is done here. Sections, the net and the offset drawing
 * live by their own geometry, and a lesson starts from the drawing long before coordinates. So
 * the name speaks of the work — drawing and solution — while the method remains what it was:
 * a way to get the answer.
 */
const APP_NAME = tr("Стереометрия: чертёж и решение");
/** Who the platform is for. Only the page's accessible `h1` carries it (see `AppBrand`). */
const APP_TAGLINE = tr("профильная математика, 10–11 класс");

/**
 * The platform's name in the overview of the left column.
 *
 * In the top bar the name was expensive: it took width from the task title and the
 * actions, while it needs reading once. The page heading (`h1`) stays in the header,
 * visually hidden — it is addressed to the outline and the screen reader, not the eye.
 * The visible name goes without the audience line: the teacher at the board already
 * knows which grades they teach, and on the first screen it was one more line to read
 * past before the figure.
 */
function AppBrand(): ReactNode {
  return <div className="app-brand">{APP_NAME}</div>;
}

/** The same threshold as in the styles: below it the scene gets the width and the panels
 * become flaps. */
function isCompactShell(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(max-width: 1400px)').matches;
}

/** Moves focus that a column is closing over to the control that opens it again. */
function focusOpenerOfClosedColumn(column: HTMLElement | null, opener: HTMLElement | null): void {
  const focused = document.activeElement;
  if (!column || !opener || !(focused instanceof HTMLElement) || !column.contains(focused)) return;
  opener.focus({ preventScroll: true });
}

/**
 * Moves focus from the stub a wide column has just replaced to the column's own “Hide”.
 * The stub is `display: none` once the column stands, and focus left on it would drop to
 * the page; pressing “Hide” brings the stub back and focus with it, so the two ends meet.
 */
function focusCollapseOfOpenedColumn(column: HTMLElement | null, stub: HTMLElement | null): void {
  if (!column || !stub || document.activeElement !== stub) return;
  column.querySelector<HTMLElement>('.column__collapse')?.focus({ preventScroll: true });
}

/**
 * Icons of the centre tabs. They do not replace the captions but support them: a board has no
 * tooltips, yet a class in the back rows tells the figure, the net and the offset view apart by
 * silhouette before reading the word. A line by currentColor — as in the rail.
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
      {/* The offset drawing itself: the contour of a face and the invisible edges dashed — that
          is how a projection looks on screen. A «look» arrow would read as «download» or
          «external link». */}
      <path d="M4 5h16v14H4z" />
      <path d="M4 19L20 5" strokeDasharray="2.6 2.6" />
    </svg>
  ),
  sketch: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {/* A schematic hand drawing: points, a line between them and a cloud of a plane — a
          silhouette that cannot be confused with the faceted figure of the neighboring tabs. */}
      <path d="M5 18c-1.6-.3-2-2.2-.6-3 -.5-1.7 1.3-3.1 2.9-2.2 1-1.5 3.4-1.1 3.9.6 1.8-.1 2.7 2 1.5 3.2.9 1.3-.3 3.1-1.9 2.8-.7 1.3-2.6 1.5-3.5.3-1.5.7-3.1-.4-2.3-1.7z" />
      <circle cx="18" cy="6" r="1.15" fill="currentColor" stroke="none" />
      <path d="M15.5 9.5L17.3 7" strokeDasharray="1.8 1.8" />
    </svg>
  ),
};

type SaveRequest = {
  document: DocumentState;
  sourceDocumentId: string;
  /**
   * The revision on screen at the moment the save took its version. A copy has its own
   * numbering from one, so the saved document itself cannot be asked about this.
   */
  sourceRevision: number;
  copy: boolean;
  initialTitle: string;
  returnToScenes: boolean;
};

type PendingDocument = {
  document: DocumentState;
  named: boolean;
  /** What caused the replacement: the dialog names the action to the teacher with this same word. */
  kind: ReplaceDocumentKind;
  incomingTitle?: string;
  currentTitle?: string;
  publication?: CatalogDetail;
};

type PersistenceModal =
  | { kind: 'scenes' }
  | { kind: 'save'; request: SaveRequest }
  | { kind: 'delete'; scene: DocumentEnvelope; unreadable?: boolean }
  | { kind: 'export' }
  | { kind: 'share' }
  | { kind: 'publish'; document: DocumentState }
  | { kind: 'account' }
  | null;

async function listAllScenes(repository: SceneRepository | null): Promise<DocumentEnvelope[]> {
  return repository ? repository.listAllScenes() : [];
}

export function App(): ReactNode {
  const auth = useAuth();
  const scope = auth.status === 'loading' ? null : auth.status === 'signed-in' && auth.user
    ? accountPersistenceScope(auth.user.uid)
    : 'device';
  const previousScope = useRef<PersistenceScope | null>(null);
  const [departureFailed, setDepartureFailed] = useState(false);
  useLayoutEffect(() => {
    const previous = previousScope.current;
    previousScope.current = scope;
    if (previous && previous !== scope) {
      void departScope(previous).then((saved) => setDepartureFailed(!saved));
    }
  }, [scope]);
  if (scope === null) return <OpeningGate />;
  // A remount by key switches the whole document session together with Auth synchronously:
  // the reducer of the previous account does not stay on screen while the new cache loads.
  return <WorkspaceSessions key={scope} auth={auth} scope={scope} departureFailed={departureFailed} />;
}

const PRACTICE_AUTH: AuthState = { status: 'unavailable', user: null };

/** A finished lesson handed to the ordinary session, and whether it displaces work there. */
interface AdoptedDocument { document: DocumentState; replacing: boolean }

/** Detached portal hosts retain work and pending persistence without a second active UI. */
function WorkspaceSessions({ auth, scope, departureFailed }: { auth: AuthState; scope: PersistenceScope; departureFailed: boolean }): ReactNode {
  // A personal preference of the device, not of a single lesson (`theme.ts`), so it stands
  // here, above both simultaneously mounted `ScopedApp`s — the ordinary and the practice one —
  // and not inside one of them: the `PALETTE` it paints is shared by both, and a desync
  // between their local states would repaint now one scene, now the other, in turn.
  const [theme, setThemeState] = useState<Theme>(() => {
    const initial = readStoredTheme();
    applyTheme(initial);
    return initial;
  });
  const onThemeChange = (next: Theme) => {
    storeTheme(next);
    setThemeState(next);
  };
  const [active, setActive] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [origin, setOrigin] = useState<{ title: string; meaningful: boolean } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [adopted, setAdopted] = useState<AdoptedDocument | null>(null);
  const [ordinaryHost] = useState(() => document.createElement('div'));
  const [practiceHost] = useState(() => document.createElement('div'));
  const mount = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ordinaryHost.className = practiceHost.className = 'workspace-session';
    mount.current?.replaceChildren(active ? practiceHost : ordinaryHost);
  }, [active, ordinaryHost, practiceHost]);
  useEffect(() => {
    const returnForLink = () => setActive(false);
    window.addEventListener('hashchange', returnForLink);
    return () => window.removeEventListener('hashchange', returnForLink);
  }, []);
  const returnToWork = () => {
    setActive(false);
  };
  return <div ref={mount} className="workspace-session">
    {createPortal(<ScopedApp auth={auth} scope={scope} departureFailed={departureFailed} active={!active} theme={theme} onThemeChange={onThemeChange}
      hasPractice={origin !== null} onUnavailable={setUnavailable} adopted={adopted}
      onStartPractice={(title, meaningful) => { setOrigin({ title, meaningful }); setActive(true); }} />, ordinaryHost)}
    {origin ? createPortal(<ScopedApp key={generation} auth={PRACTICE_AUTH} scope="device" active={active} theme={theme} onThemeChange={onThemeChange}
      practice={{ originalTitle: origin.title, originalMeaningful: origin.meaningful, originalUnavailable: unavailable,
        onReturn: returnToWork, onRestart: () => setGeneration((value) => value + 1),
        /**
         * The finished example becomes the teacher's work. On a clean board it simply takes
         * the board. Over work of their own it goes through the platform's own question, so
         * the previous lesson lands in “Recovery” like any other replacement — and the
         * practice is kept until that question is answered: a teacher who steps back from the
         * dialog must still have the exercise they chose.
         */
        onAdopt: (state, replacing = false) => {
          setAdopted({ document: toDocumentState(state), replacing });
          if (!replacing) setOrigin(null);
          setActive(false);
        } }} />, practiceHost) : null}
  </div>;
}

function ScopedApp({ auth, scope, departureFailed = false, active = true, practice, onStartPractice, hasPractice = false, onUnavailable, adopted, theme, onThemeChange }: {
  auth: AuthState; scope: PersistenceScope; departureFailed?: boolean; active?: boolean; practice?: PracticeControls;
  onStartPractice?: (title: string, meaningful: boolean) => void; hasPractice?: boolean;
  onUnavailable?: (value: boolean) => void; adopted?: AdoptedDocument | null;
  theme: Theme; onThemeChange: (theme: Theme) => void;
}): ReactNode {
  const activeRef = useRef(active);
  activeRef.current = active;
  const appRoot = useRef<HTMLDivElement>(null);
  const [state, rawDispatch] = useReducer(reducer, undefined, () => {
    const initial = createInitialState();
    return practice ? { ...initial, flags: PRACTICE_CLEAN, netLengths: false, projectionLengths: false, projectionHeights: false } : initial;
  });
  useEffect(() => {
    if (!practice || !active) return;
    const guard = (event: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      if (event.key === 'F10' || event.key === 'Delete' || ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase()))
        || (!event.ctrlKey && !event.metaKey && /^[1-9]$/.test(event.key) && !(event.target instanceof HTMLSelectElement))) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  }, [Boolean(practice), active]);
  const repository = useMemo(() => practice ? new MemorySceneRepository() : createSceneRepository(scope), [scope, Boolean(practice)]);
  const draftSession = useMemo(() => new DraftSession(scope, repository), [scope, repository]);
  useLayoutEffect(() => practice ? undefined : draftSession.attach(), [draftSession, Boolean(practice)]);
  const catalog = useCatalogBackend(auth.user?.uid ?? null);
  const [publicationPreview, setPublicationPreview] = useState<
    { id: string; detail?: CatalogDetail; error?: string; loading: boolean } | null
  >(null);
  const publicationRequest = useRef(0);
  const publicationApplying = useRef(false);
  const documentReplacing = useRef(false);
  const [replacementBusy, setReplacementBusy] = useState(false);
  const deferredHashChange = useRef(false);
  const [publicationSource, setPublicationSource] = useState<{ documentId: string; detail: CatalogDetail } | null>(null);
  useEffect(() => () => { publicationRequest.current++; }, []);
  const deviceRepository = useMemo(() => scope === 'device' ? null : createSceneRepository('device'), [scope]);
  const [taskbookReturn] = useState(() => auth.status === 'signed-in' ? consumeTaskbookReturn() : null);
  const [persistenceModal, setPersistenceModal] = useState<PersistenceModal>(() => taskbookReturn ? { kind: 'scenes' } : null);
  // What the scene reports about itself: expansion and a frozen transfer. The status line
  // is one for both drawings and lives outside the scene, so it is the one that must know.
  const [sceneReport, setSceneReport] = useState<SceneReport>({
    unfolded: false,
    folded: false,
    freeze: null,
    dragging: false,
  });
  const [practiceObserved, setPracticeObserved] = useState(0);
  const [practiceHint, setPracticeHint] = useState<string | null>(null);
  const lessonStep = practiceStep(state, practiceObserved, {
    taskbook: persistenceModal?.kind === 'scenes',
    folded: sceneReport.folded,
  });
  // The closing chapter starts in the “Problem” column, so the column comes back for it and
  // the card steps down into the row above the workspace, where a narrow screen keeps it. The
  // column stays after the lesson: the solution the teacher has just opened is still on
  // screen, and the closing strip fits that same row.
  const lessonTaskColumn = Boolean(practice) && lessonStep >= PRACTICE_SOLVE;
  // Which field the lesson is teaching a value in right now, if any: the field marks it.
  const taughtChoice = practice ? practiceListChoice(state, lessonStep) : null;
  useEffect(() => { if (practice) setPracticeObserved(lessonStep); setPracticeHint(null); }, [Boolean(practice), lessonStep, state.pendingSegmentStart]);
  const dispatch: typeof rawDispatch = (action) => {
    if (!practice || practiceAllows(state, lessonStep, action)) rawDispatch(action);
  };
  const liveWorkspace = useRef({ documentId: state.documentId, revision: state.revision, persistenceModal });
  liveWorkspace.current = { documentId: state.documentId, revision: state.revision, persistenceModal };
  const [helpOpen, setHelpOpen] = useState(false);
  const helpSession = useHelpSession();
  const helpReturnRef = useRef<HTMLButtonElement>(null);
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && !practice) {
      requestAnimationFrame(() => helpReturnRef.current?.focus());
    }
    wasActive.current = active;
  }, [active, Boolean(practice)]);
  const [welcomeEligible, setWelcomeEligible] = useState(false);
  const [welcomeDismissed, dismissWelcome] = useHelpWelcome();
  // A link or account-return visit has its own purpose, even after its URL is consumed.
  const [welcomeEntryAllowed] = useState(() => mayShowWelcome(location.hash, location.search));
  const shareAttempt = useRef<ReturnType<typeof shareRecord> | null>(null);
  useEffect(() => { if (persistenceModal?.kind !== 'share') shareAttempt.current = null; }, [persistenceModal?.kind]);
  const [tasksView, setTasksView] = useState<TasksViewState | undefined>(() => taskbookReturn
    ? { ...initialTasksView(false), section: taskbookReturn === 'publications' ? 'publications' : 'library',
      // A teacher who signed in from a published task returns to the collection it lives in.
      source: taskbookReturn.startsWith('publication:') ? 'community' : 'builtin',
      selectedTask: taskbookReturn === 'publications' ? null : taskbookReturn } : undefined);
  const [hydrated, setHydrated] = useState(false);
  /**
   * A clean board asked for on the crash screen, taken from the tab once, at mount.
   *
   * The draft it replaces is moved aside by hydration below; the ref marks the request as
   * spent only when a hydration pass actually acts on it, so a pass abandoned mid-read
   * leaves it to the pass that replaces it. The practice workspace never takes it.
   */
  const [cleanStartRequested] = useState(() => !practice && consumeCleanStart(sessionStore()));
  const cleanStartPending = useRef(cleanStartRequested);
  // The clean board the previous work made room for; the notice lasts while it is on screen.
  const [cleanStartBoard, setCleanStartBoard] = useState<string | null>(null);
  const telemetryRevision = useRef<number | null>(null);
  useEffect(() => {
    if (practice) return;
    // A board kept open for days, shown and turned but not edited, is still used each day.
    // The reporter sends once per day, so the extra calls cost a date comparison.
    const opened = () => { if (document.visibilityState === 'visible') reportTelemetry('application-opened'); };
    opened();
    document.addEventListener('visibilitychange', opened);
    document.addEventListener('pointerdown', opened, { capture: true, passive: true });
    document.addEventListener('keydown', opened, { capture: true, passive: true });
    return () => {
      document.removeEventListener('visibilitychange', opened);
      document.removeEventListener('pointerdown', opened, { capture: true });
      document.removeEventListener('keydown', opened, { capture: true });
    };
  }, [Boolean(practice)]);
  useEffect(() => {
    if (!hydrated || practice) return;
    if (telemetryRevision.current === null) {
      telemetryRevision.current = state.revision;
      return;
    }
    if (telemetryRevision.current !== state.revision) reportTelemetry('scene-edited');
    telemetryRevision.current = state.revision;
  }, [hydrated, Boolean(practice), state.revision]);
  useEffect(() => { if (!practice && state.solved) reportTelemetry('solution-prepared'); }, [Boolean(practice), state.solved]);
  const [saveStatus, setSaveStatus] = useState<LocalStage>('saving');
  const [quotaWarning, setQuotaWarning] = useState(false);
  useEffect(() => { onUnavailable?.(saveStatus === 'unavailable'); }, [onUnavailable, saveStatus]);
  useLayoutEffect(() => {
    if (!adopted) return;
    // Displacing the teacher's own work is their decision, asked and answered by the ordinary
    // replacement route, which also preserves what leaves the board.
    if (adopted.replacing) { requestDocument(adopted.document); return; }
    setSceneNotes(EMPTY_INK_SESSION);
    dispatch({ type: 'apply-document', document: adopted.document });
    dispatch({ type: 'set-message', message: tr("Задача из знакомства теперь ваша работа. Нажмите «Сохранить», чтобы вернуться к ней на следующем уроке.") });
    setNamedRevision(null);
    // An adopted document carries its own revision, and a freshly opened exercise starts
    // from the first one — the same number this workspace is already showing. The draft is
    // rewritten because the document changed, not because its revision grew.
    setDraftToken((token) => token + 1);
  }, [adopted]);
  /**
   * A counter of reasons to rewrite the draft that have no revision of their own.
   *
   * The draft is written by one place — the autosave below — and it writes what is on screen
   * right now. Saving a task under a name does not write the draft itself: otherwise it would
   * write a version taken before its waits, over what the teacher typed in the meantime.
   */
  const [draftToken, setDraftToken] = useState(0);
  /**
   * How many writes have already finished.
   *
   * The status line asks the storage about durability, and has to ask again after every write.
   * `saveStatus` alone is not enough for that: it holds the same value both before and after a
   * write, and React treats a value set again as no change — the question is not asked, and the
   * screen keeps the former answer «don't know», that is “Saving on this device…” (saving on
   * the device…) above work that has already been written.
   */
  const [storedToken, setStoredToken] = useState(0);
  // An older in-flight write can report 'saved'; reload needs the current draft's identity.
  const [storedDraftKey, setStoredDraftKey] = useState<string | null>(null);
  const [namedRevision, setNamedRevision] = useState<number | null>(null);
  const [durability, setDurability] = useState<DocumentDurability | null>(null);
  const [queuedRevision, setQueuedRevision] = useState(false);
  const [scenes, setScenes] = useState<DocumentEnvelope[]>([]);
  const [recovery, setRecovery] = useState<DocumentEnvelope[]>([]);
  const [unreadableDrafts, setUnreadableDrafts] = useState<DocumentEnvelope[]>([]);
  const [deviceDraft, setDeviceDraft] = useState<DocumentEnvelope | null>(null);
  const [deviceScenes, setDeviceScenes] = useState<DocumentEnvelope[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const libraryRequest = useRef(0);
  useEffect(() => () => { libraryRequest.current++; }, []);
  const [pendingDocument, setPendingDocument] = useState<PendingDocument | null>(null);
  // On a compact workspace the columns are mutually exclusive flaps over the scene.
  // There is no reason for them to start open: the teacher should see the drawing first.
  const [compactShell, setCompactShell] = useState(isCompactShell);
  const [leftOpen, setLeftOpen] = useState(() => !isCompactShell());
  const [rightOpen, setRightOpen] = useState(() => !isCompactShell());
  /*
   * A drawer a press on the drawing opened (a selection, a new object) must not move the
   * camera: the next press — Ctrl-click on a second edge — is aimed at where the figure
   * stood, and a refit under the hand made it miss. A drawer the teacher asked for with its
   * tab or button still refits an untouched automatic frame.
   */
  const [drawerOpenedByPress, setDrawerOpenedByPress] = useState(false);
  /*
   * «Варианты задачи» is drawn here, above the columns, not inside the task column: that column is
   * folded away (and inert) on a narrow window and by its own «Скрыть» button, and a dialog kept in it
   * disappeared with it and came back, unasked, when the column was opened again.
   */
  const classVariantsTask = useClassVariantsTask(state);
  const [classVariantsOpen, setClassVariantsOpen] = useState(false);
  const storeClassVariants = useCallback(
    (set: ClassVariantsSet | null, options?: { settings?: true }) => dispatch({ type: 'set-class-variants', set, ...(options?.settings ? { settings: true as const } : {}) }),
    [dispatch],
  );
  // Temporary live notes belong to this workspace, above the conditionally mounted scene.
  const [pendingLanguage, setPendingLanguage] = useState<AppLocale | null>(null);
  const [sceneNotes, setSceneNotes] = useState<InkSession>(EMPTY_INK_SESSION);
  const sceneNotesController = useRef<NotesController | null>(null);
  /** «К фигуре»: ends note editing; without a mounted editor the session is simply closed. */
  const closeSceneNotes = () => {
    const closed = sceneNotesController.current?.run({ kind: 'close' });
    if (closed === undefined) setSceneNotes((current) => ({ ...current, editing: false }));
  };
  const sceneNotesLive = useRef(sceneNotes);
  sceneNotesLive.current = sceneNotes;
  const [statementReference, setStatementReference] = useState<StatementReference | null>(null);
  const [statementPickActive, setStatementPickActive] = useState(false);
  const [pickedStatementReference, setPickedStatementReference] = useState<StatementReference | null>(null);
  const cancelStatementScenePick = useCallback(() => {
    setStatementPickActive(false);
    setPickedStatementReference(null);
  }, []);
  const pickStatementReference = useCallback((reference: StatementReference): boolean => {
    // The exact line's auto-created first endpoint belongs to a private transaction and
    // disappears on cancel. Keep every canvas variant aligned with the filtered list:
    // a stale point/line/face hit leaves capture active instead of closing the picker and
    // offering a durable statement dependency that the reducer must reject.
    const pending = new Set(state.pendingSegmentPointIds);
    const namesPendingPoint = reference.kind === 'point'
      ? pending.has(reference.pointId)
      : reference.kind === 'line'
        ? pending.has(reference.a) || pending.has(reference.b)
        : reference.kind === 'face'
          ? reference.refs.some((id) => pending.has(id))
          : false;
    if (namesPendingPoint) return false;
    setPickedStatementReference(reference);
    setStatementPickActive(false);
    return true;
  }, [state.pendingSegmentPointIds]);
  const [sceneHoverPointId, setSceneHoverPointId] = useState<string | null>(null);
  const [selectedObjects, setSelectedObjects] = useState<SceneObjectSelections>([]);
  // A solved task answers the strip: an object picked before the press is no longer what the
  // teacher is working with, and “Edge … is selected” under a finished solution read as stale.
  useEffect(() => {
    if (state.solved) setSelectedObjects((current) => (current.length === 0 ? current : []));
  }, [state.solved]);
  const selectedObject = selectedObjects[0] ?? null;
  const secondarySelectedObject = selectedObjects[1] ?? null;
  /**
   * The action over several objects that is waiting for the rest of them.
   *
   * Only the action's id is kept. What the request bar says, what a click may fill it
   * with and whether the set is complete are all recomputed from that id and the objects
   * currently chosen (`collectingAction`), so a deletion or an undo underneath a
   * half-finished request cannot leave a stale sentence on the screen. The objects
   * themselves are the ordinary selection and not a second copy of it (D-082).
   */
  const [collectingActionId, setCollectingActionId] = useState<string | null>(null);
  // Hover in the object list: not a choice but the question «which one is this on the drawing».
  const [hoveredObject, setHoveredObject] = useState<SceneObjectSelection | null>(null);
  /**
   * What the fixed lesson is waiting for right now.
   *
   * Which press comes next inside a step depends on the tool, on what is chosen and on
   * whether a request over several objects is collecting — the last two are this
   * workspace's own state, so the lesson is asked with them and answers once for
   * everybody: the card words the answer, the panel lights the button it names, the
   * drawing rings the object, and the same answer decides which press the drawing takes.
   */
  const lessonWait = practice
    ? practiceWait(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId })
    : null;
  // An answer to a wrong press belongs to the press, and to nothing after it: the moment
  // the lesson wants something else, the card goes back to saying what that is.
  const lessonTarget = practiceTargetKey(lessonWait);
  useEffect(() => { setPracticeHint(null); }, [lessonTarget]);
  /**
   * Selection on the “Sketch” page — its own state, deliberately apart from
   * `selectedObjects`: see the doc comment on `SketchSelection` for why the two must
   * never merge into one type.
   */
  const [sketchSelections, setSketchSelections] = useState<SketchSelections>([]);
  const [sketchRelationPick, setSketchRelationPick] = useState<SketchRelationPick | null>(null);
  /**
   * A relation picker temporarily needs the drawing's full width on the drawer layout.
   * Keep the exact UI state that led into it: Done/Cancel/Escape can then return both
   * the drawer and keyboard focus instead of stranding the user on a removed checkbox.
   */
  const sketchRelationUi = useRef<{
    restoreLeftOpen: boolean | null;
    trigger: HTMLElement | null;
    focusAfterClose: 'trigger' | 'canvas' | 'none';
  } | null>(null);
  const sketchSelection = sketchSelections[0] ?? null;
  const focusSketchCanvas = (): void => {
    requestAnimationFrame(() => appRoot.current?.querySelector<SVGSVGElement>('[data-testid="sketch"]')?.focus());
  };
  const chooseSketchObject = (selection: SketchSelection | null, additive = false): void => {
    setSketchSelections((current) => selectSketchObject(current, selection, additive));
  };
  const pickSketchRelationBlob = (blobId: string): void => {
    setSketchRelationPick((current) => {
      if (!current) return null;
      if (current.kind === 'perpendicular') return { ...current, blobId };
      return current.blobIds.includes(blobId)
        ? { ...current, blobIds: current.blobIds.filter((id) => id !== blobId) }
        : { ...current, blobIds: [...current.blobIds, blobId] };
    });
  };
  const startSketchRelationPick = (pick: SketchRelationPick): void => {
    sketchRelationUi.current = {
      restoreLeftOpen: compactShell ? leftOpen : null,
      trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      focusAfterClose: 'trigger',
    };
    dispatch({ type: 'set-mode', mode: 'select' });
    if (compactShell) setLeftOpen(false);
    setSketchRelationPick(pick);
  };
  const cancelSketchRelationPick = (focusAfterClose: 'trigger' | 'canvas' | 'none' = 'trigger'): void => {
    if (!sketchRelationPick) return;
    if (sketchRelationUi.current) sketchRelationUi.current.focusAfterClose = focusAfterClose;
    setSketchRelationPick(null);
  };
  const finishSketchRelationPick = (): void => {
    if (!sketchRelationPick) return;
    if (sketchRelationPick.kind === 'occlusion') {
      dispatch({ type: 'set-sketch-line-occluded-by-list', id: sketchRelationPick.lineId, blobIds: sketchRelationPick.blobIds });
    } else {
      if (!sketchRelationPick.blobId) return;
      dispatch({
        type: 'set-sketch-line-perpendicular-to',
        id: sketchRelationPick.lineId,
        value: { blobId: sketchRelationPick.blobId, at: sketchRelationPick.at },
      });
    }
    cancelSketchRelationPick('trigger');
  };
  useEffect(() => {
    if (sketchRelationPick || !sketchRelationUi.current) return undefined;
    const ui = sketchRelationUi.current;
    // The trigger lives in the left drawer, which is inert while closed: reopen it first
    // and hand focus back on the commit that has it open, not on a frame that may come
    // before that commit.
    if (ui.restoreLeftOpen && !leftOpen) {
      setLeftOpen(true);
      return undefined;
    }
    sketchRelationUi.current = null;
    if (ui.restoreLeftOpen === false) setLeftOpen(false);
    const frame = requestAnimationFrame(() => {
      if (ui.focusAfterClose === 'none') return;
      const trigger = ui.trigger;
      if (ui.focusAfterClose === 'trigger' && trigger?.isConnected && !trigger.closest('[inert]')) trigger.focus();
      else appRoot.current?.querySelector<SVGSVGElement>('[data-testid="sketch"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [sketchRelationPick, leftOpen]);
  const [figureRoute, setFigureRoute] = useState<FigureRoute>('overview');
  const [contextMenu, setContextMenu] = useState<{
    selection: SceneObjectSelection | null;
    /** The click location: without it the «here» items do not exist. */
    hit: ScenePickHit | null;
    source: 'scene' | 'net' | 'projection';
    fitView?: () => void;
    x: number;
    y: number;
  } | null>(null);
  const [actionConfirm, setActionConfirm] = useState<ObjectAction | null>(null);
  /**
   * Where the menu ended up standing. The click point is only its anchor: whether the menu
   * opens below or above it, right or left of it (`placeMenu`), is known only once it has
   * been measured with its real entries.
   */
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement | null>(null);
  const sceneController = useRef<SceneController | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  // Whether the left column was open when the walkthrough began: leaving it puts the column back.
  const leftOpenBeforeWalkthrough = useRef<boolean | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The hash snapshot is read before any async IndexedDB operations: local recovery must not
  // get the chance to overwrite the intent to open an incoming link.
  const incomingShare = useRef(practice ? null : readShare(location.hash));
  // Read once at startup, like the incoming publication link: afterwards the address is
  // changed by us, and a repeated read would pick up an already erased token.
  const [resetToken, setResetToken] = useState<string | null>(() => practice ? null : readResetToken(location.hash));
  // The same for the registration letter's link; in practice mode neither window opens.
  const [confirmToken, setConfirmToken] = useState<string | null>(() => practice ? null : readConfirmToken(location.hash));
  // How the return from the provider ended. Read once and erased from the address at once: the
  // mark describes a transition that took place, not a page, and has no place in a bookmark.
  const [authOutcome, setAuthOutcome] = useState<string | null>(() => practice ? null : readAuthOutcome(location.search));

  // A failed sign-in must be visible: the return from the provider by itself looks like
  // «nothing happened», and the teacher presses the same button again with the same outcome.
  useEffect(() => {
    if (!authOutcome) return;
    setPersistenceModal({ kind: 'account' });
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }, [authOutcome]);
  const [incomingShareState, setIncomingShareState] = useState<IncomingShareState>(() =>
    initialIncomingShareState(incomingShare.current),
  );
  const acceptingShare = useRef(false);
  const [incompatibleDraft, setIncompatibleDraft] = useState<DocumentEnvelope | null>(null);

  /**
   * The menu is measured before it is painted and placed beside its anchor, inside the
   * window (`placeMenu`). Counting entries would not do: «Убрать диаметрально
   * противоположную (M)» («Remove the diametrically opposite one (M)») wraps onto two lines, and
   * near the bottom edge the menu would fall off screen by exactly that line.
   */
  useLayoutEffect(() => {
    if (!contextMenu) {
      setMenuPlacement(null);
      return;
    }
    const node = contextMenuRef.current;
    if (!node) return;
    const { width, height } = node.getBoundingClientRect();
    setMenuPlacement(placeMenu(
      { x: contextMenu.x, y: contextMenu.y },
      { width, height },
      { width: window.innerWidth, height: window.innerHeight },
    ));
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const focusFrame = requestAnimationFrame(() => {
      contextMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    });
    // Escape closes the menu too, but not here: it is one ladder of exit, and the menu stands
    // on its first rung. A separate listener would go through the rung and at the same time
    // reset the tool.
    const close = () => setContextMenu(null);
    window.addEventListener('pointerdown', close);
    return () => {
      cancelAnimationFrame(focusFrame);
      window.removeEventListener('pointerdown', close);
    };
  }, [contextMenu]);

  const compactShellNow = useRef(compactShell);
  compactShellNow.current = compactShell;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1400px)');
    const narrowTo = (compact: boolean) => {
      setCompactShell(compact);
      // On narrowing, the two wide columns must not suddenly cover the drawing.
      if (compact && !compactShellNow.current) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    const onChange = () => {
      // The paper is about 800 px wide: a print lays the page out narrower than the window is, and the
      // columns would stay closed after it. Nothing is read from a width that belongs to the paper.
      // The query is read live, not from the event: an event that reaches us after the print has
      // ended must not bring the paper's width back.
      if (isPrinting()) return;
      narrowTo(query.matches);
    };
    query.addEventListener('change', onChange);
    // After a print the real window is looked at once more, in case it was resized during it.
    const stopWatching = watchPrinting(() => narrowTo(query.matches));
    return () => { query.removeEventListener('change', onChange); stopWatching(); };
  }, []);

  const refreshLibrary = useCallback(async () => {
    const request = ++libraryRequest.current;
    setLibraryLoading(true);
    setLibraryError(null);
    try {
    await awaitScopeDeparture();
    const [all, recent, unread, localDeviceScenes, localDeviceDraft] = await Promise.all([
      repository.listAllScenes(),
      repository.listRecovery(5),
      repository.listUnreadableDrafts(),
      listAllScenes(deviceRepository),
      deviceRepository?.getDraft() ?? Promise.resolve(null),
    ]);
    const durableScenes = await Promise.all(all.map(async (item) => {
      const value = await repository.documentDurability('scene', item.documentId, item.revision);
      const sync = value?.location === 'device' ? 'local'
        : value?.location === 'synced' ? 'synced'
          : value?.location === 'failed' ? 'failed' : 'pending';
      return { ...item, sync } as DocumentEnvelope;
    }));
    if (request !== libraryRequest.current) return;
    setScenes(durableScenes);
    setRecovery(recent);
    setUnreadableDrafts(unread);
    setDeviceScenes(localDeviceScenes);
    // Saving a named scene also updates the draft of the same document, so
    // «На этом устройстве» («On this device») showed one work as two indistinguishable cards —
    // with two «Добавить в аккаунт» (Add to the account) buttons, i.e. it offered to move it
    // twice and get «Название (2)» (Title (2)). A draft stays as a separate row only when it
    // carries what the named scene does not have yet: an edit over a saved one, or work with no
    // name at all.
    const coveredByNamed = localDeviceDraft !== null
      && localDeviceScenes.some((item) => item.documentId === localDeviceDraft.documentId
        && item.revision >= localDeviceDraft.revision);
    setDeviceDraft(coveredByNamed ? null : localDeviceDraft);
    } catch (error) {
      if (request === libraryRequest.current) setLibraryError(error instanceof Error ? error.message : tr("Не удалось прочитать ваши задачи."));
    } finally {
      if (request === libraryRequest.current) setLibraryLoading(false);
    }
  }, [deviceRepository, repository]);

  /**
   * Another device's draft that the exchange set aside into recovery instead of replacing the
   * open work (D-078). The newest one wins the notice; the scope's remount (sign-out) drops it
   * with the rest of this component's state. `offerCopyId` names the copy made when the teacher
   * pressed «Открыть другую версию»: the notice goes away only when that copy really replaces
   * the board, not when the replace confirmation is cancelled.
   */
  const [cloudDraftOffer, setCloudDraftOffer] = useState<DocumentEnvelope | null>(null);
  const offerCopyId = useRef<string | null>(null);
  const cloud = useCloud(repository, auth, () => { void refreshLibrary(); }, setCloudDraftOffer);
  // The taskbook window is what reads the marks, so it is what turns their account
  // exchange on: a lesson that never opens the library asks the account for nothing.
  const favorites = useFavorites(scope, catalog, auth.status === 'signed-in', cloud.online, persistenceModal?.kind === 'scenes');

  const openPublicationPreview = useCallback(async (id: string) => {
    if (documentReplacing.current) { deferredHashChange.current = true; return; }
    const request = ++publicationRequest.current;
    setPendingDocument((pending) => pending?.publication ? null : pending);
    setPersistenceModal(null);
    setPublicationPreview({ id, loading: true });
    if (!catalog || !cloud.online || !isPublicationId(id)) {
      setPublicationPreview({ id, loading: false, error: !catalog
        ? tr("Общий задачник доступен в веб-версии площадки. В этой сборке можно открыть встроенные задачи или файл.")
        : !isPublicationId(id) ? tr("Адрес публикации повреждён.") : tr("Нет сети. Подключитесь и повторите попытку.") });
      return;
    }
    try {
      const detail = await catalog.getPublication(id);
      if (request === publicationRequest.current) setPublicationPreview({ id, detail, loading: false });
    } catch (error) {
      if (request === publicationRequest.current) setPublicationPreview({ id, loading: false,
        error: error instanceof Error ? error.message : tr("Не удалось открыть публикацию.") });
    }
  }, [catalog, cloud.online]);

  useEffect(() => {
    if (!hydrated || practice) return;
    const read = () => {
      if (documentReplacing.current) { deferredHashChange.current = true; return; }
      setPendingDocument((pending) => pending?.publication ? null : pending);
      const match = /^#p=(.*)$/.exec(location.hash);
      if (match) void openPublicationPreview(match[1]);
      else { publicationRequest.current++; setPublicationPreview(null); }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [hydrated, openPublicationPreview]);

  const closePublicationPreview = () => {
    publicationRequest.current++;
    setPublicationPreview(null);
    if (location.hash.startsWith('#p=')) consumeShareHash();
  };


  const listRejectedOperations = useCallback(
    () => repository.listRejectedOperations(),
    [repository],
  );
  /**
   * «Отправить заново» (Send again) puts the current local copy into the queue — and starts a
   * sync at once: the teacher pressed the button in order to send, not to write to the queue.
   */
  const retryRejectedOperation = useCallback(async (id: number): Promise<void> => {
    await repository.retryRejectedOperation(id);
    await refreshLibrary();
    cloud.refresh();
  }, [cloud.refresh, refreshLibrary, repository]);

  // The top line asks the repository about a specific record of the open revision.
  // The global CloudStatus is not mixed in here: someone else's scene in the queue does not
  // change the fate of the current task.
  useEffect(() => {
    let active = true;
    if (saveStatus !== 'saved') {
      setDurability(null);
      return () => { active = false; };
    }
    const kind = namedRevision === state.revision ? 'scene' : 'draft';
    void (async () => {
      const value = await repository.documentDurability(kind, state.documentId, state.revision);
      // Queue membership distinguishes a pending upload from a branch outside the
      // queue, and a retryable error from a rejected operation in account recovery.
      const queued = value?.location === 'queued' || value?.location === 'failed'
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

  // A local draft has priority over the hash. The hash remains an immutable import snapshot.
  useEffect(() => {
    let active = true;
    // An unavailable draft store must not hide guidance on an otherwise fresh board.
    let eligibleForWelcome = true;
    void (async () => {
      try {
        await awaitScopeDeparture();
        if (!active) return;
        const backup = practice ? null : departureBackup(scope);
        if (backup) {
          try { await draftSession.recover(backup); } catch {
            // A failed write must still reopen this namespace's retained work for export.
            if (!active) return;
            dispatch({ type: 'apply-document', document: backup.document,
              history: restoreDraftHistory(backup.document, backup.history),
              pristineRevision: restoredPristineRevision(backup.document, backup.history) });
            eligibleForWelcome = false;
            setSaveStatus('unavailable');
            return;
          }
        }
        // For an account namespace the cloud cache is accepted first and only then is the
        // document chosen. Auth has already been hydrated outside, so a device or someone
        // else's uid cannot win this startup race.
        // The wait is bounded: on a network that hangs, the cached library opens and the exchange
        // finishes behind it (`CloudSync.runAtStart`, D-098).
        if (cloud.sync) {
          const start = await cloud.sync.runAtStart();
          if (!start.inTime) {
            void start.done.then((status) => {
              if (active && status.state !== 'error') void refreshLibrary().catch(() => {});
            });
          }
        }
        if (!active) return;
        const draft = await repository.getDraft();
        if (!active) return;
        const readable = draft && !draft.incompatible ? draft : null;
        // Retain known draft eligibility even if a later history or library read fails:
        // without its local companion a draft past its first revision counts as work.
        eligibleForWelcome = !draft || (readable !== null && !isMeaningfulDocument(readable.payload, null));
        // The companion is the one witness that a fresh board past its first revision was
        // only looked at — the drawing on show, its switches — and never changed.
        const companion = readable ? await repository.getDraftHistory() : null;
        if (!active) return;
        const pristineRevision = readable ? restoredPristineRevision(readable.payload, companion) : null;
        const meaningfulDraft = readable !== null && isMeaningfulDocument(readable.payload, pristineRevision);
        eligibleForWelcome = !draft || (readable !== null && !meaningfulDraft);
        const cleanStart = cleanStartPending.current;
        cleanStartPending.current = false;
        if (draft?.incompatible) {
          // A draft that the parser did not accept has already been set aside under its own key
          // at read time: the `current` row is about to go to the autosave of a clean document.
          // The strip shows exactly this record, so that the file can be taken without a trip
          // to the library.
          setIncompatibleDraft(draft);
        } else if (draft && cleanStart) {
          // The clean board is the one already on screen. Work on the stored draft leaves
          // through the ordinary replacement, in one transaction, and so lands in
          // «Восстановление» like any displaced lesson; a failed write keeps the draft where
          // it was and stops autosave through the catch below. A draft that is not work
          // needs no shelf — the autosave of the clean board simply writes over it.
          if (meaningfulDraft) {
            const clean = toDocumentState(state);
            await draftSession.replace({ document: clean, history: emptyDraftHistoryRecord(clean) },
              { document: draft.payload, history: companion ?? emptyDraftHistoryRecord(draft.payload) });
            setCleanStartBoard(clean.documentId);
            if (!active) return;
            setSaveStatus('saved');
            setStoredDraftKey(`${workKey(clean)}:${draftToken}`);
          }
        } else if (draft) {
          const localHistory = restoreDraftHistory(draft.payload, companion);
          const named = await repository.getScene(draft.documentId);
          if (!active) return;
          setSceneNotes(EMPTY_INK_SESSION);
          dispatch({ type: 'apply-document', document: draft.payload, history: localHistory, pristineRevision });
          setNamedRevision(named?.revision ?? null);
          setSaveStatus('saved');
          // What was just read is what the first commit shows: the draft holds it from that
          // commit on, before the autosave that follows writes it once more.
          setStoredDraftKey(`${workKey(draft.payload)}:${draftToken}`);
        }
        await refreshLibrary();
      } catch {
        if (active) setSaveStatus('unavailable');
      } finally {
        if (active) {
          setWelcomeEligible(eligibleForWelcome);
          setHydrated(true);
        }
      }
    })();
    return () => { active = false; };
  }, [cloud.sync, draftSession, refreshLibrary, repository]);

  /**
   * A link has arrived.
   *
   * The recipient always gets an **independent copy**: a new documentId and the provenance
   * «share». Otherwise their scene would be the same document as the author's and on saving
   * would compete with it for one place in the storage.
   *
   * Open windows are closed: the user is about to be asked to replace their work, and a
   * «Поделиться» (Share) window left on top would cover that question.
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

  // Following a link in an already open tab changes only the hash and does not reload the SPA.
  // Such a snapshot is handled by the same confirmed import as the incoming URL at startup.
  useEffect(() => {
    if (practice) return;
    const onHashChange = () => {
      if (documentReplacing.current) { deferredHashChange.current = true; return; }
      const shared = readShare(location.hash);
      incomingShare.current = shared;
      acceptingShare.current = false;
      setPendingDocument((current) => current?.kind === 'share' ? null : current);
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

  // Fields keep native undo, and an open dialog never edits the lesson behind it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      if (isTyping(event.target) || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const resolved = useMemo(() => resolveScene(state.scene), [state.scene]);
  const geometry = useMemo(() => computeFigure(state.scene, resolved), [state.scene, resolved]);

  // A selected object is workspace state, but it must not outlive the model object it
  // points to after deletion, a template rebuild, or undo.
  useEffect(() => {
    setSelectedObjects((current) => liveSelections(current, state.scene, geometry.faces));
    setHoveredObject((current) => liveSelections(current ? [current] : [], state.scene, geometry.faces)[0] ?? null);
  }, [geometry.faces, state.scene]);

  // Same rule for the sketch's own selection, against its own model.
  useEffect(() => {
    setSketchSelections((current) => liveSketchSelections(current, state.scene.sketch));
    setSketchRelationPick((current) => {
      if (!current || !state.scene.sketch.lines.some((line) => line.id === current.lineId)) return null;
      const liveBlobs = new Set(state.scene.sketch.blobs.map((blob) => blob.id));
      // A picker with no possible choice is not a usable mode. Closing through the same
      // state path restores its drawer and trigger focus (or the canvas when that trigger
      // disappeared with Undo) instead of leaving an empty fieldset over the drawing.
      if (liveBlobs.size === 0) return null;
      return current.kind === 'occlusion'
        ? { ...current, blobIds: current.blobIds.filter((id) => liveBlobs.has(id)) }
        : { ...current, blobId: current.blobId && liveBlobs.has(current.blobId) ? current.blobId : null };
    });
  }, [state.scene.sketch]);

  useEffect(() => {
    if (state.centerView !== 'sketch') cancelSketchRelationPick('none');
  }, [state.centerView]);

  useEffect(() => {
    if (selectedObjects.length === 0) setCollectingActionId(null);
  }, [selectedObjects.length]);

  /**
   * A finished construction hands the drawing over to what it built.
   *
   * Until it did, a teacher who named three vertices went on looking at those three
   * vertices: the section stood on the drawing unselected, its own actions — «Построить
   * вершины и стороны», «Найти площадь этого сечения», its colour — were nowhere on
   * screen, and the list recomputed for the operands answered the finished press with
   * «Такое сечение уже построено», the words of a refusal at the moment of success
   * (D-093).
   *
   * The reducer names the object (`AppState.created`) and the choice is made here, where
   * selection lives (D-082). A fresh marker per construction means this fires once and
   * never fights the teacher for the selection afterwards.
   */
  useEffect(() => {
    if (!state.created) return;
    /*
     * Except where the teacher is standing in a form.
     *
     * A selection covers the column whatever route it is on, so handing one over inside
     * «+ Добавить» would close the form after every press — and a form for building
     * objects by name is the place a teacher builds several in a row. The form answers for
     * itself in place («Такое сечение уже построено»), which is the thing the handover
     * exists to replace for a request started on the drawing.
     */
    if (figureRoute === 'add' || figureRoute === 'editor') return;
    const live = liveSelections([state.created], state.scene, geometry.faces);
    if (live.length === 0) return;
    setSelectedObjects(live);
    setCollectingActionId(null);
    // In the fixed introduction the column belongs to the chapter: a step answered by a
    // button in the object's properties pulls the drawer out and the next step puts it
    // back. Opening it here as well made it slide twice after every construction.
    if (!practice) {
      if (!leftOpen) setDrawerOpenedByPress(true);
      setLeftOpen(true);
      // Where the two drawers cannot stand side by side the new object's column takes the
      // screen, as it does when the object is picked on the drawing (`selectObject`): both
      // open at once left the drawing a strip of about four hundred pixels at 1366.
      if (isolatedPanels) {
        setRightOpen(false);
        setStatementPickActive(false);
        setPickedStatementReference(null);
      }
    }
  }, [state.created]);
  /**
   * The size of the selected object on the drawing itself: length of a line, area of a face.
   *
   * The number comes from the same call as the first line of the inspector, so the label
   * at the line and the row in the column are one text: the exact notation, the unit of
   * length and the scale `a` all arrive from there.
   *
   * Nothing is written until the switch is on: selecting an object in front of the class
   * asks about it and must not publish the answer of the task on the board.
   */
  const sceneMeasure = useMemo(
    () => (state.sceneMeasures
      ? selectionMeasure(
          selectedObject,
          geometry.faces,
          (id) => resolved.byId.get(id)?.position ?? null,
          state.scale,
        )?.value ?? null
      : null),
    [geometry.faces, resolved, selectedObject, state.scale, state.sceneMeasures],
  );
  // Polyhedron edges: both the labels and the constructions ask about the same set.
  const topologyEdges = useMemo(() => topologyEdgeKeys(geometry.faces), [geometry.faces]);
  const points = useMemo(() => toSolvePoints(geometry), [geometry]);
  const circles = useMemo(() => resolveCircles(state.scene, resolved), [state.scene, resolved]);
  const bodies = useMemo(() => resolveBodies(state.scene, resolved), [state.scene, resolved]);
  /**
   * The scene's sections: the plane is stored, the polygon is recomputed from the current faces
   * (D-092). So the recomputation hangs on the figure, not only on the scene: move a vertex —
   * and the section runs along other edges without changing in the document.
   */
  /** Polyhedra on points: faces from the current coordinates, the error is in the object itself
   * (D-030). */
  const polyhedra = useMemo(() => resolvePolyhedra(state.scene, resolved), [state.scene, resolved]);
  const sections = useMemo(
    () => resolveSections(state.scene, resolved, geometry.faces),
    [state.scene, resolved, geometry.faces],
  );
  /** Bodies for the task: the caption from the statement, the geometry for the section solver. */
  const solveBodies = useMemo(() => solveBodiesOf(state, bodies), [bodies, state]);
  const solvePolyhedra = useMemo(() => polyhedronSolveInputs(state.scene, polyhedra), [state.scene, polyhedra]);
  const sectionBlocked = capabilityError(geometry.analysis, 'sections');
  /**
   * What the task cuts now. A ban on a section belongs to the polyhedron and has nothing to do
   * with a body: a scene with a single cylinder has no polyhedron at all, and the cylinder is
   * cut perfectly well.
   */
  const sectionTarget = slotIds(state.slots.target)[0] ?? FIGURE_TARGET;

  // Which work the draft is written for: the document, not only its revision — see `workKey`.
  const openWorkKey = workKey(state);
  /**
   * The draft holds exactly the work on screen: hydration has just read it, or both writes
   * for this work key and draft token have completed. A reload for an update waits for it,
   * and the crash screen tells the teacher by it whether the work they saw is kept.
   */
  const workStored = hydrated && saveStatus === 'saved' && storedDraftKey === `${openWorkKey}:${draftToken}`
    && incomingShareState.kind !== 'ready';

  // The auto-draft does not update a named scene.
  useEffect(() => {
    // A ready incoming link is settled first. Otherwise the timer of a clean starting scene,
    // set in the same commit, could overwrite the copy that has just been accepted.
    if (practice || !hydrated || saveStatus === 'unavailable' || incomingShareState.kind === 'ready') return undefined;
    setSaveStatus('saving');
    const save = draftSession.autosave(() => ({ document: toDocumentState(state), history: toDraftHistoryRecord(state) }));
    let active = true;
    const timer = setTimeout(() => {
      void save().then(async (saved) => {
        if (!active || !saved) return;
        setStoredDraftKey(`${openWorkKey}:${draftToken}`);
        setSaveStatus('saved');
        setStoredToken((token) => token + 1);
        const usage = await repository.storageUsage();
        if (!active) return;
        setQuotaWarning(usage?.warning ?? false);
        if (cloud.sync) cloud.refresh();
      }).catch(() => { if (active) setSaveStatus('unavailable'); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [cloud.refresh, cloud.sync, draftSession, draftToken, hydrated, incomingShareState.kind, openWorkKey, repository]);

  useLayoutEffect(() => {
    if (practice || !hydrated || documentReplacing.current || incomingShareState.kind === 'ready') return undefined;
    draftSession.publish(() => ({ document: toDocumentState(state), history: toDraftHistoryRecord(state) }), `${openWorkKey}:${draftToken}`);
  });

  /**
   * What the crash screen may hand over (`lastGoodWork.ts`), reported after every commit.
   *
   * A render that throws never commits, so what stands here is the last state the teacher
   * saw. The same failure unmounts this session, and the cleanup of the autosave above
   * cancels its pending write, so the failing state never becomes the draft either. Until
   * hydration the board shows a placeholder document, not the teacher's work, and the
   * practice workspace is never the work.
   */
  useLayoutEffect(() => {
    if (practice || !hydrated) return undefined;
    return publishShownWork({
      file: () => ({ document: toDocumentState(state), title: documentDisplayTitle(state) }),
      stored: workStored,
    });
  });

  useEffect(() => {
    if (saveStatus !== 'unavailable') return undefined;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [saveStatus]);

  useEffect(() => {
    if (!state.message || state.message.lasting) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'set-message', message: null }), 4000);
    return () => clearTimeout(timer);
  }, [state.message]);

  /**
   * What is not drawn now. One answer for all three drawings and for the ray hit: a hidden
   * object leaves the drawing entirely — with its label, hover halo and mark — and so stops
   * being an active area. The hiding rules live in `visibility.ts`.
   */
  const hidden = useMemo(() => hiddenObjects(state), [state]);

  const figure = useMemo<RenderFigure>(() => {
    const validIds = new Set(geometry.points.map((p) => p.id));
    const positionById = new Map(geometry.points.map((p) => [p.id, vApprox(p.position)]));
    const at = (id: string) => positionById.get(id) as [number, number, number];
    const faceIdsForPoint = circleFaceAttachments(state.scene, new Map(geometry.points.map((point) => [point.id, point.position])));

    // The only place where a colour name turns into a number: the scene and both flat
    // drawings get the ready styling and know nothing about the palette.
    const topologyEdges = faceBoundaryEdges(geometry.faces);
    const topologyKeys = new Set(topologyEdges.map(([a, b]) => canonicalEdgeKey(a, b)));
    const faceColors = new Map(state.scene.faceStyles.map((style) => [style.key, style.color]));
    const segments = state.scene.segments
      .filter((s) => validIds.has(s.a) && validIds.has(s.b)
        && !topologyKeys.has(canonicalEdgeKey(s.a, s.b))
        && !hidden.segments.has(s.id))
      .map((s) => ({
        id: s.id,
        kind: s.kind,
        aId: s.a,
        bId: s.b,
        a: at(s.a),
        b: at(s.b),
        faceIds: faceIdsForPoint(s.a, s.b),
        extend: s.extend,
        color: segmentColor(s.kind, s.color),
        bold: s.bold,
        arrow: s.arrow,
      }));

    // Topological edges are always produced from the single verified set of faces.
    if (geometry.analysis.capabilities.faces) {
      const styles = new Map(state.scene.edgeStyles.map((style) => [style.key, style]));
      for (const [a, b] of topologyEdges) {
        const key = canonicalEdgeKey(a, b);
        const style = styles.get(key);
        // The continuation and the arrow are the same kind of edge styling as colour and
        // thickness: the line itself still comes from the faces of the shell (D-030). The arrow
        // is drawn at the `b` end but stored by the end it stands on — the key is sorted by id
        // and knows nothing of direction, so here the ends are put in the order of the arrow.
        const arrowTo = style?.arrowTo === a || style?.arrowTo === b ? style.arrowTo : undefined;
        const [from, to] = arrowTo === a ? [b, a] : [a, b];
        segments.push({
          id: `topology-${key}`,
          kind: 'edge' as const,
          aId: from,
          bId: to,
          a: at(from),
          b: at(to),
          faceIds: undefined,
          extend: style?.extend,
          color: segmentColor('edge', style?.color),
          bold: style?.bold,
          arrow: arrowTo !== undefined,
        });
      }
    }

    /*
     * The edges of a polyhedron on chosen points join the same list as every other line, so
     * the drawing, both flat drawings and the hit test need nothing of their own. They are
     * derived on every pass (D-030) and never stored: an edge the figure already has, or a
     * segment already drawn between the same points, is left to that line — two coincident
     * strokes read as one thicker, unexplained line.
     */
    const occupied = segments.map((segment) => canonicalEdgeKey(segment.aId, segment.bId));
    for (const side of polyhedronEdges(state.scene, polyhedra, hidden.polyhedra, occupied)) {
      segments.push({
        id: side.id,
        kind: 'drawn' as const,
        aId: side.a,
        bId: side.b,
        a: at(side.a),
        b: at(side.b),
        faceIds: undefined,
        extend: undefined,
        color: segmentColor('drawn', side.polyhedron.color),
        bold: side.polyhedron.bold,
        arrow: undefined,
      });
    }

    return {
      points: geometry.points.filter((p) => !hidden.points.has(p.id)).map((p) => ({
        id: p.id,
        // The one place a name reaches a drawing: the 3D labels, the net marks and the
        // orthographic marks are all built from this list, so the index is written once.
        name: displayName(p.name),
        role: p.role,
        xyz: at(p.id),
        faceIds: faceIdsForPoint(p.id),
        // A caption, not a derivation: an unreadable exact fraction gives way to an approximation.
        coords: pointCoordinateLabel(p.position, state.scale),
      })),
      segments,
      faces: geometry.faces.map((face) => {
        // A stale entry — a face the hull no longer has — simply colours nothing, exactly
        // as a stale `edgeStyles` entry draws nothing (D-030).
        const painted = faceColors.get(canonicalFaceKey(face.ids));
        return {
          ids: face.ids,
          corners: face.positions.map((position) => vApprox(position)),
          ...(painted === undefined ? {} : { color: segmentColor('drawn', painted) }),
        };
      }),
      /**
       * Sections: the polygon is recomputed from the current figure (D-092) and arrives here
       * already computed. A section without geometry is not drawn as a polygon: a zero area is
       * not a section (D-069). A plane that only touches the figure has its
       * touched vertex or edge marked instead (`contactCues`); one that misses it draws
       * nothing, and the reason stands in the catalogue and the inspector.
       */
      sections: sections.flatMap((section) => {
        if (!section.geometry || hidden.sections.has(section.id)) return [];
        const color = segmentColor('drawn', section.color);
        /*
         * A circular section goes to the drawing as a centre, a normal and a radius — like the
         * circle of a face. The polyline is built by the drawing code, not by this assembly: in
         * each of the three drawings it is its own, while the object is one. The body's own copy
         * travels with it: the circle lies on the surface of that body, and the body itself
         * covers half of it — even when the body is taken off the drawing and the section is
         * left (hiding does not propagate, D-055).
         */
        if (section.geometry.kind === 'circle') {
          const radius = Math.sqrt(Math.max(0, radToNumber(section.geometry.radiusSq)));
          const body = bodies.find((candidate) => candidate.id === section.target);
          if (radius <= 0 || !body?.geometry) return [];
          return [{
            id: section.id,
            corners: [],
            sides: [],
            color,
            bold: section.bold,
            circle: {
              bodyId: body.id,
              center: vApprox(section.geometry.center),
              normal: vApprox(section.geometry.normal),
              radius,
              solid: solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq)),
            },
          }];
        }
        const polygon = section.geometry.polygon;
        if (polygon.length < 3) return [];
        const stored = state.scene.sections.find((candidate) => candidate.id === section.id);
        // The one place the rule lives: a side already joined by a drawn segment, or
        // running along an edge of the figure, is left to that line — two coincident
        // strokes read as one thicker, unexplained line. The fill is unaffected, and all
        // three drawings read this same record, so they cannot decide it differently.
        const geometry = section.geometry;
        const own = stored
          ? sectionOwnSides(state.scene, stored, geometry, resolved, topologyKeys, hidden.segments)
          : polygon.map((_, index) => index);
        const corners = polygon.map((corner) => vApprox(corner));
        return [{
          id: section.id,
          corners,
          sides: own.map((index) => ({ a: corners[index], b: corners[(index + 1) % corners.length] })),
          color,
          bold: section.bold,
        }];
      }),
      circles: circles.flatMap((circle) => {
        if (!circle.geometry || hidden.circles.has(circle.id)) return [];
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
        if (!body.geometry || hidden.bodies.has(body.id)) return [];
        const radiusSq = radToNumber(body.geometry.radiusSq);
        if (radiusSq <= 0) return [];
        const solid = solidOfBody(body.geometry, radiusSq);
        return [{ id: body.id, solid, color: bodyColor(body.color), bold: body.bold }];
      }),
    };
    // `theme` changes nothing here by itself; it only forces this one place, where a colour
    // name already turns into a number, to run again once `setPaletteTheme` has repainted
    // `PALETTE` — so the scene and both flat drawings pick up the new theme through the same
    // figure every other recolouring already goes through.
  }, [bodies, circles, polyhedra, sections, geometry, hidden, state.scene, state.scale, theme]);

  // The net: computed from the faces of the figure and only when they change. The isometry of
  // the faces is mathematically exact, but the on-screen layout is numerical: normals and
  // dihedral angles are not always expressible in Σcᵢ√rᵢ. The definition of a placed point
  // stays exact.
  const unfolding = useMemo(() => {
    const built = unfoldFigure(
        geometry.faces.map((face) => ({
          ids: [...face.ids],
          corners: face.positions.map((position) => vApprox(position) as Vec),
        })),
      );
    // A scene without a polyhedron but with a round body is not an «unavailable operation»:
    // there is nothing to unfold only when there are no bodies either.
    // A «no faces» warning is out of place here: it is the body that is unfolded, not faces.
    if (geometry.faces.length === 0 && state.scene.bodies.length > 0) {
      return { ...built, warning: null };
    }
    const blocked = capabilityError(geometry.analysis, 'unfolding');
    return blocked ? { ...built, warning: blocked } : built;
  }, [geometry.faces, geometry.analysis, state.scene.bodies]);

  /**
   * Nets of round bodies. They are laid to the right of the polyhedron's net: the sheet is one,
   * and «unfold a cylinder inscribed in a prism» is two patterns side by side, not a choice
   * between them.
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
      // A hidden body gives neither a pattern nor a complaint about it: it is not on the drawing.
      if (!body.geometry || hidden.bodies.has(body.id)) continue;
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
        color: bodyColor(body.color),
        bold: body.bold,
        labels: solidNetMeasureLabels(body.geometry, state.scale),
      });
      right = net.bounds.max[0];
    }
    return { nets, warnings };
  }, [bodies, geometry.faces.length, hidden, state.scale, state.scene, unfolding]);

  const projectionBodyLabels = useMemo(
    () => new Map(bodies.flatMap((body) => body.geometry
      ? [[body.id, solidProjectionLabels(body.geometry, state.scale)] as const]
      : [])),
    [bodies, state.scale],
  );

  const netBodyPoints = useMemo(() => state.scene.points.flatMap((point) => {
    if (!isBodySurfaceDef(point.def) || hidden.bodies.has(point.def.bodyId)) return [];
    const position = bodyDefChart(point.def);
    if (!position) return [];
    return [{
      id: point.id,
      name: displayName(point.name),
      role: point.role,
      bodyId: point.def.bodyId,
      // Hiding a marker does not hide a segment that depends on it (D-055). The net still
      // needs this exact surface relation to place that segment, but renders no point mark.
      visible: !hidden.points.has(point.id),
      position,
    }];
  }), [hidden, state.scene.points]);

  /**
   * One moving sheet for rigid polyhedron faces and every visible developable cone.
   * The key deliberately contains geometry and topology only: selection, names and
   * styling can change without throwing away a classroom demonstration in progress.
   */
  const foldPlan = useMemo<FoldPlan>(() => {
    const pointsById = new Map(netBodyPoints.map((point) => [point.id, point]));
    const cones = solidNetSheet.nets.flatMap((sheet) => {
      if (sheet.solid.kind !== 'cone') return [];
      const body = figure.bodies.find((candidate) => candidate.id === sheet.id);
      if (!body || body.solid.kind !== 'cone') return [];
      const source = state.scene.bodies.find((candidate) => candidate.id === sheet.id);
      const anchorPositions: { id: string; position: NetSurfacePosition }[] = source?.kind === 'cone'
        ? [
            { id: source.apex, position: { surface: 'side', chart: 'positive', u: 0, v: 0, t: 1 } },
            { id: source.base, position: { surface: 'base', u: 0, v: 0 } },
          ]
        : [];
      const anchorMarks = anchorPositions.flatMap(({ id, position }) => {
        const point = figure.points.find((candidate) => candidate.id === id);
        return point ? [{ id, name: point.name, role: point.role, position }] : [];
      });
      const surfaceMarks = netBodyPoints.flatMap((point) =>
        point.bodyId === sheet.id && point.visible
          ? [{ id: point.id, name: point.name, role: point.role, position: point.position }]
          : []);
      const marks = mergeConeFoldMarks(anchorMarks, surfaceMarks);
      const segments = figure.segments.flatMap((segment) => {
        if (segment.kind !== 'drawn') return [];
        const first = pointsById.get(segment.aId);
        const second = pointsById.get(segment.bId);
        if (!first || !second || first.bodyId !== sheet.id || second.bodyId !== sheet.id) return [];
        return solidNetSegment(sheet.net, sheet.solid, first.position, second.position)
          ? [{ id: segment.id, first: first.position, second: second.position }]
          : [];
      });
      return [{
        id: sheet.id,
        apex: body.solid.apex,
        base: body.solid.base,
        radius: body.solid.radius,
        net: sheet.net,
        color: body.color,
        marks,
        segments,
      }];
    });

    const polyhedron = {
      marks: surfaceMarks(
        unfolding,
        figure.points.map((point) => ({
          id: point.id,
          name: point.name,
          role: point.role,
          at: point.xyz as Vec,
          faceIds: point.faceIds,
        })),
      ),
      segments: surfaceSegments(
        unfolding,
        figure.segments
          .filter((segment) => segment.kind === 'drawn')
          .map((segment) => ({ id: segment.id, a: segment.a as Vec, b: segment.b as Vec, faceIds: segment.faceIds })),
      ),
      circles: surfaceCircles(
        unfolding,
        figure.circles.map((circle) => ({
          id: circle.id,
          faceIds: circle.faceIds,
          center: circle.center as Vec,
          radius: circle.radius,
        })),
      ),
    };
    const key = JSON.stringify({
      faces: unfolding.faces.map((face) => ({ ids: face.ids, flat: face.flat, frame: face.frame })),
      cones: cones.map((cone) => ({
        id: cone.id,
        apex: cone.apex,
        base: cone.base,
        radius: cone.radius,
        sector: cone.net.sectors[0],
        circle: cone.net.circles[0],
      })),
    });
    return { key, unfolding, polyhedron, cones };
  }, [figure, netBodyPoints, solidNetSheet.nets, state.scene.bodies, unfolding]);

  /** The vertices of a face by their identifiers — which is what the `pick-face` action expects. */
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

  /**
   * The length written beside an edge of the net and of the orthographic drawing.
   *
   * It is the very same `segmentLength` the inspector and the scene label ask, so one
   * edge cannot be written «4√2 см» on one sheet and «4√2 см ≈ 5,6569 см» on another by
   * accident. The short form is chosen here on purpose: these two drawings label every
   * edge at once, and an approximation repeated at each of them would drown the drawing.
   */
  const lengthOf = useCallback(
    (a: string, b: string): string | null => {
      const from = resolved.byId.get(a)?.position;
      const to = resolved.byId.get(b)?.position;
      if (!from || !to) return null;
      return segmentLength(from, to, state.scale, 'exact');
    },
    [resolved, state.scale],
  );


  // What can be moved with the mouse: a map of ready constraints for the scene.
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
      if (point.def.kind === 'on-circle') {
        const circleId = point.def.circleId;
        const circle = state.scene.circles.find((item) => item.id === circleId);
        if (!circle) continue;
        const corners = circle.refs.map((id) => resolved.byId.get(id)?.position);
        if (corners.some((position) => !position)) continue;
        const frame = circlePointFrame(circle, corners as V3[]);
        if (typeof frame !== 'string') map.set(point.id, {
          kind: 'plane', origin: vApprox(frame.center), normal: vApprox(frame.normal),
        });
        continue;
      }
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
  }, [state.mode, state.scene, resolved]);

  // Intersection points to which a click snaps. They are computed exactly and therefore only
  // where the figure is clicked: in the transfer mode and in object selection they are not
  // needed. A line removed from the drawing takes no part in them — the same `hidden` that
  // decides what is drawn and what the ray hits: the invisible is never an active area.
  const crossings = useMemo<ReadonlyMap<string, SegmentCrossing[]>>(() => {
    if (state.mode !== 'points' && state.mode !== 'draw') return new Map();
    return collectCrossings(state.scene, resolved, geometry.faces, hidden.segments);
  }, [state.mode, state.scene, resolved, geometry.faces, hidden.segments]);

  /**
   * Candidates by the line in question: the key is the canonical pair of ends, not the
   * segment's identifier. An edge comes from the faces of the shell and has no segment of its
   * own, but intersections with it are needed just the same — on it and on its dashed
   * continuation.
   */
  const crossingsOn = useCallback(
    (ids: readonly string[]): readonly SegmentCrossing[] | undefined =>
      crossings.get(canonicalEdgeKey(ids[0], ids[1])),
    [crossings],
  );

  /** A scene segment by its pair of ends — needed by both the click and the highlight. */
  const segmentBetween = useCallback(
    (ids: readonly string[]) =>
      state.scene.segments.find(
        (s) => (s.a === ids[0] && s.b === ids[1]) || (s.a === ids[1] && s.b === ids[0]),
      ),
    [state.scene.segments],
  );

  // Where the point will land when a face is clicked. Answered at once, not through state:
  // the highlight follows the cursor, and redrawing the page on every mouse move is
  // pointless. The place is computed by the same function as the click itself — they cannot diverge.
  const previewFace = useCallback(
    (ids: string[], hit: FacePickHit): FacePreview | null => {
      const displayIds = faceRefsForDisplay(state.scene, ids);
      const cornerById = new Map(ids.map((id, index) => [id, hit.corners[index]] as const));
      const corners = displayIds.map((id) => cornerById.get(id)).filter((corner): corner is [number, number, number] => corner !== undefined);
      if (corners.length !== displayIds.length) return null;
      const placement = faceClickToPlacement(
        { ids: displayIds, corners, at: hit.at },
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
      const placement = segmentClickToPlacement(
        {
          a: ids[0],
          b: ids[1],
          from: vApprox(from),
          to: vApprox(to),
          at,
          crossings: crossingsOn(ids),
        },
        { snap: state.faceSnap },
      );
      if (!placement) return null;
      return { at: [...placement.at], label: previewLabel(state.scene, topologyEdges, placement.spot) };
    },
    [crossingsOn, resolved, state.faceSnap, state.scene, topologyEdges],
  );

  const previewCircle = useCallback((id: string, at: Vec): FacePreview | null => {
    const placement = circlePlacement(state.scene, id, at, { snap: state.faceSnap }, hidden.points);
    return placement ? { at: vApprox(placement.position), label: tr("точка на окружности") } : null;
  }, [state.scene, state.faceSnap, hidden.points]);

  const previewBody = useCallback(
    (id: string, hit: { at: [number, number, number] }): BodyPreview | null => {
      const geometry = bodies.find((body) => body.id === id)?.geometry;
      if (!geometry) return null;
      const def = bodyClickToPointDef(id, geometry, hit.at, undefined, { snap: state.faceSnap });
      if (!def) return null;
      const placement = bodySurfacePlacement(state.scene, def, hit.at, hidden.points);
      if (!placement) return null;
      return {
        at: vApprox(placement.position),
        label: pointCoordinateLabel(placement.position, state.scale),
        surface: placement.surface,
      };
    },
    [bodies, hidden.points, state.faceSnap, state.scale, state.scene],
  );

  // Drag frames arrive more often than they need redrawing: the latest is accumulated and
  // handed over once per frame.
  const pendingDrag = useRef<PendingExactDrag | null>(null);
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

  // The gesture is aborted. The accumulated frame must die with it: otherwise it would arrive
  // after the cancellation and return the point to where it has just been taken from.
  const handleDragCancel = useCallback(() => {
    pendingDrag.current = null;
    if (dragFrame.current) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
    }
    dispatch({ type: 'drag-cancel' });
  }, []);

  // Pointer-up can beat the RAF that carries the latest pointer position. Cancel that
  // callback and synchronously dispatch its move before `drag-end`; otherwise the final
  // frame is either lost or arrives after the reducer has closed the transaction.
  const handleDragEnd = useCallback(() => {
    if (dragFrame.current) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = 0;
    }
    const actions = finishExactDragActions(pendingDrag.current);
    pendingDrag.current = null;
    for (const action of actions) dispatch(action);
  }, []);

  // The overwriting of exact coordinates is warned about once per session: after that the person knows.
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
      message: tr("Координаты точки {{0}} были точными ({{1}}) — перетаскивание заменит их числами сетки", [displayName(point.name), exact.join(', ')]),
    });
  };

  // Capability discovery and the selected explanation receive the same exact task. It is read
  // from `questionView`: inside the walkthrough what the teacher drew after it began and the
  // question does not name is not part of it (D-024), outside nothing is left out.
  // Scene definitions supply the provenance needed for school-theorem proofs, and the naming
  // sources are part of the task: editing a face token in the statement renames the face in the solution.
  const solveInput = useMemo<SolveInput>(
    () => buildSolveInput(state, { resolved, geometry, points, bodies, polyhedra }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the input reads
    [state.slots, state.taskKind, state.scene, state.statement, state.scale, state.walkthrough, state.lessonCheckpoint,
      resolved, geometry, points, bodies, polyhedra],
  );
  // Solver identity follows exact premises, not scene object identity. Styling,
  // visibility, titles, and sketch ink cannot rebuild three complete school proofs.
  const taskKey = useMemo(
    () => JSON.stringify([state.taskKind, state.slots, questionScene(solveInput.scene!), solveInput.planeNames?.map((source) => source.map((point) => point.id))]),
    [state.taskKind, state.slots, solveInput],
  );
  const computations = useRef(createTaskComputationCache());
  const methodOptions = computations.current.methods(taskKey,
    () => getMethodOptions(state.taskKind, solveInput), state.dragging);
  const explanationKey = JSON.stringify([taskKey, state.solutionMethod, state.solutionRoute ?? null, state.scale, (solveInput.bodies ?? []).map((body) => body.label)]);
  // A drag hides the intermediate explanations — except while the teacher follows the
  // answer, which is exactly what exploration asks for (D-024). The drag commits one
  // position per snapped step, already coalesced to one per animation frame, and a library
  // solution recomputes in milliseconds, so the answer needs no coalescing of its own.
  const outcome = computations.current.explanation(explanationKey,
    () => solve(state.taskKind, { ...solveInput, method: state.solutionMethod, route: state.solutionRoute, scale: state.scale }),
    state.solved, state.dragging && !state.exploring);

  // The walkthrough explains a solution, so while it is open and nothing is solved — the
  // question changed, or another method was chosen — the explanation is prepared again,
  // hidden (D-024), without sending the teacher back to the problem column.
  const taskReady = taskIsReady(state);
  useEffect(() => {
    if (state.walkthrough !== null && !state.solved && !state.dragging && taskReady
      && methodOptions.some((option) => option.method === state.solutionMethod && option.available)) {
      dispatch({ type: 'solve' });
    }
  }, [state.walkthrough, state.solved, state.dragging, state.solutionMethod, taskReady, methodOptions]);

  const solution = outcome?.ok ? outcome.solution : null;
  /*
   * What the card and the remote write. A drag hides the explanation for its duration (a proof
   * and its cues must never describe intermediate dragged geometry), but the words around the
   * drawing must not vanish and come back under the teacher's hand: while a pointer holds a
   * point, they keep the solution they had.
   */
  const fullscreen = useFullscreen();
  /*
   * What differs from the drawing the walkthrough began with, in words: the card says it while the
   * walkthrough lasts, the strip offers to remove or keep it afterwards. A key is not computed
   * for every frame of a drag; the answer stands until the pointer is let go.
   */
  const lastChanges = useRef<LessonChanges | null>(null);
  const changes = useMemo(() => {
    const checkpoint = state.lessonCheckpoint;
    if (checkpoint === null) return null;
    if (state.dragging) return lastChanges.current;
    return describeLessonChanges(checkpoint.document, draftSnapshot(state));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of `state` that the description reads
  }, [state.lessonCheckpoint, state.scene, state.taskKind, state.slots, state.statement, state.scale, state.figureEdited, state.dragging]);
  lastChanges.current = changes;
  const exitOffer = state.walkthrough === null ? changes : null;
  const lastSolution = useRef<Solution | null>(null);
  if (solution) lastSolution.current = solution;
  else if (!state.dragging) lastSolution.current = null;
  const readSolution = solution ?? (state.dragging && state.walkthrough !== null ? lastSolution.current : null);

  // The letters the shown solution writes are taken: a point the teacher draws next must not
  // be called by one of them. Reported whenever the solution changes, empty without one.
  const solutionLabels = useMemo(() => [...solutionPointLabels(solution)].sort(), [solution]);
  useEffect(() => {
    dispatch({ type: 'sync-solution-labels', labels: solutionLabels });
  }, [solutionLabels]);

  /*
   * The solution is visible only in the walkthrough (D-099). Outside it no step and no answer
   * is drawn anywhere — not in the scene, the net, the projection, nor in the statement's
   * tokens — although the solution and the steps reached are kept: entering again draws the
   * cues of the step reached.
   */
  const drawnSolution = state.walkthrough !== null ? solution : null;
  const framingCues = useMemo<readonly Cue[]>(() => drawnSolution ? drawnSolution.cues : [], [drawnSolution]);
  const revealedCues = useMemo<readonly Cue[]>(() => drawnSolution
    ? drawnSolution.steps.slice(0, state.revealed).flatMap(step => step.cues) : [], [drawnSolution, state.revealed]);
  const framingSteps = useMemo<readonly (readonly Cue[])[]>(() => drawnSolution ? drawnSolution.steps.map(step => step.cues) : [], [drawnSolution]);

  const cues = useMemo<readonly Cue[]>(() => {
    if (!drawnSolution) return [];
    if (state.revealed === 0) return [];
    if (state.activeStepId === null) return drawnSolution.cues;
    return drawnSolution.steps.find((step) => step.id === state.activeStepId)?.cues ?? drawnSolution.cues;
  }, [drawnSolution, state.activeStepId, state.revealed]);

  /**
   * The offset drawing. The base survives an edit of the figure while it still has what the
   * drawing was built relative to; if it is gone — the first face is taken, so that the panel
   * does not go empty.
   */
  const projectionBase = useMemo<ProjectionBase | null>(() => {
    const chosen = state.projectionBase;
    if (chosen && baseExists(figure, chosen)) return chosen;
    return defaultBase(figure);
  }, [figure, state.projectionBase]);

  /**
   * «Вынести на плоскость»: the step whose plane the drawing stands on, while it is a step
   * on screen with a plane of its own. Its view is read from the solution as it is now, so
   * a followed answer carries the drawing along with the moving point. A drag that hides
   * the solution for its duration keeps the plane it started from, instead of flicking to
   * the saved base and back at every frame.
   */
  const lastStepPlane = useRef<{ number: number; view: Extract<StepView, { trueShape: true }> } | null>(null);
  const stepPlane = useMemo(() => {
    if (state.stepPlaneId === null) return null;
    if (state.walkthrough === null) return null;
    if (!solution) return state.dragging ? lastStepPlane.current : null;
    const index = solution.steps.findIndex((step) => step.id === state.stepPlaneId);
    const view = index >= 0 && index < state.revealed ? solution.steps[index].view : undefined;
    return view?.trueShape ? { number: index + 1, view } : null;
  }, [solution, state.stepPlaneId, state.revealed, state.dragging, state.walkthrough]);
  useEffect(() => { lastStepPlane.current = stepPlane; }, [stepPlane]);

  /** What the drawing is built relative to: the step's plane, or the base the lesson keeps. */
  const drawingBase = useMemo<DrawingBase | null>(() => stepPlane
    ? { kind: 'direction', direction: stepPlane.view.direction, ...(stepPlane.view.up ? { up: stepPlane.view.up } : {}), through: stepPlane.view.plane.through }
    : projectionBase, [projectionBase, stepPlane]);

  const projection = useMemo(() => {
    const built = project(figure, drawingBase ?? { kind: 'face', ids: [] });
    // Same as for the net: for a scene with a single round body the reason is different, and
    // `project` names it itself.
    if (geometry.faces.length === 0 && figure.bodies.length > 0) return built;
    const blocked = capabilityError(geometry.analysis, 'projection');
    return blocked ? { ...built, warning: blocked } : built;
  }, [figure, drawingBase, geometry.analysis, geometry.faces.length]);

  // What can be labelled on the drawing is decided by exact arithmetic: a projection shortens
  // lengths and angles, and labelling the shortened one with the true value would be a lie.
  const projectionText = useMemo(() => {
    const labels = drawingBase ? projectionLabels(geometry, drawingBase) : null;
    if (!labels || !hasLabel(state.scale)) return labels;
    return {
      ...labels,
      heightOf(id: string) {
        const value = labels.heightOf(id);
        return value === null ? null : dimensionalPlain(value, 1, state.scale);
      },
    };
  }, [geometry, drawingBase, state.scale]);

  const baseOptions = useMemo(() => {
    const nameOf = (id: string) => displayName(resolved.byId.get(id)?.name ?? '?');
    return [
      // A step's plane stands in the list as the current entry while the drawing is on it;
      // choosing any other entry — the saved one included — returns to the lesson's bases.
      // It is named by the plane's short name, so the entry fits the list whole.
      ...(stepPlane && state.stepPlaneId
        ? [{ value: `${STEP_PLANE_KEY}${state.stepPlaneId}`, label: stepPlaneLabel(stepPlane.number, stepPlane.view.plane), group: tr("Решение") }]
        : []),
      // A face is called in the list by the same name as in the inspector, in the catalogue and
      // in the menu title: its vertex order is one for the whole platform, otherwise «Грань ABCD»
      // («Face ABCD») would have to be looked for in the list under the name «DCBA».
      ...figure.faces.map((face) => {
        const refs = faceRefsForDisplay(state.scene, face.ids);
        return { value: `f:${refs.join(',')}`, label: refs.map(nameOf).join(''), group: tr("Грани") };
      }),
      ...figure.points
        .filter((point) => point.role === 'vertex')
        .map((point) => ({ value: `v:${point.id}`, label: displayName(point.name), group: tr("Вершины") })),
      ...solveBodies.flatMap((body) => body.kind === 'sphere'
        ? [{ value: `bs:${body.id}`, label: tr("{{0}}: вид шара", [body.label]), group: tr("Круглые тела") }]
        : [
            { value: `bs:${body.id}`, label: tr("{{0}}: поперёк оси", [body.label]), group: tr("Круглые тела") },
            { value: `ba:${body.id}`, label: tr("{{0}}: вдоль оси", [body.label]), group: tr("Круглые тела") },
          ]),
    ];
  }, [figure, resolved, solveBodies, state.scene, state.stepPlaneId, stepPlane]);

  /**
   * The saved base the drawing stands on right now — none while it stands on a step's plane.
   * «Смотреть на эту грань» asks it whether pressing would change anything.
   */
  const standingBase: ProjectionBase | null = stepPlane ? null : projectionBase;

  /**
   * Which list row counts as chosen. The base comes both from the document and from the face
   * menu, and the vertex order in it may be anything — the face does not change from that. So
   * the row is looked up by the base itself, not by a match of keys. A step's plane is its
   * own entry.
   */
  const baseKey = useMemo(() => {
    if (stepPlane && state.stepPlaneId) return `${STEP_PLANE_KEY}${state.stepPlaneId}`;
    if (!projectionBase) return '';
    const match = baseOptions.find((option) => {
      const base = parseBaseKey(option.value);
      return base !== null && sameProjectionBase(base, projectionBase);
    });
    return match?.value ?? '';
  }, [baseOptions, projectionBase, state.stepPlaneId, stepPlane]);

  /**
   * The solution has been recomputed — the revealed steps are carried over to the new list by
   * their names. Otherwise switching the length unit on would collapse everything the teacher
   * has already shown the class.
   *
   * While the answer is followed, a position the solver refuses leaves no steps at all,
   * and the reveal waits in the store until a position it accepts again. The list to carry
   * over from is therefore the last one that had steps, not an empty one in between.
   */
  const shownStepIds = useRef<readonly string[]>([]);
  useEffect(() => {
    const nextIds = solution?.steps.map((step) => step.id) ?? [];
    const previousIds = shownStepIds.current;
    if (nextIds.length === 0 && state.exploring) return;
    shownStepIds.current = nextIds;
    if (previousIds.length === 0 || nextIds.length === 0) return;

    const next = reconcileProgress(previousIds, nextIds, {
      revealed: state.revealed,
      activeStepId: state.activeStepId,
      stage: state.revealedStage,
    });
    dispatch({ type: 'sync-step-progress', revealed: next.revealed, activeStepId: next.activeStepId, stage: next.stage });
    if (next.dropped) {
      dispatch({ type: 'set-message', message: tr("Решение пересчитано: часть шагов изменилась") });
    }
    // We react to a change of the solution itself; progress is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solution]);

  const { resolved: statementReferenceResolved, cues: statementCues, flat: statementFlatFocus } = useMemo(
    () => statementFocus(state, statementReference, geometry, polyhedra, sections, hidden),
    [state, statementReference, geometry, polyhedra, sections, hidden],
  );

  /**
   * The object under the cursor in the list — on the drawing.
   *
   * By the same road as a reference from the statement: with the `focus` colour hint, and not
   * a second kind of highlight. A list row names the object with a word, and the question
   * «which one is this» is settled only by showing it.
   */
  const hoverCues = useMemo<Cue[]>(() => {
    if (!hoveredObject) return [];
    const hiddenRef = hideableRef(state.scene, hoveredObject);
    const effectivelyHidden = hiddenRef && (
      (hiddenRef.kind === 'point' && hidden.points.has(hiddenRef.id))
      || (hiddenRef.kind === 'segment' && hidden.segments.has(hiddenRef.id))
      || (hiddenRef.kind === 'circle' && hidden.circles.has(hiddenRef.id))
      || (hiddenRef.kind === 'polyhedron' && hidden.polyhedra.has(hiddenRef.id))
      || (hiddenRef.kind === 'section' && hidden.sections.has(hiddenRef.id))
      || (hiddenRef.kind === 'body' && hidden.bodies.has(hiddenRef.id))
    );
    if (effectivelyHidden) return [];
    const positionOf = (id: string) => geometry.points.find((point) => point.id === id)?.position;
    if (hoveredObject.kind === 'point') {
      const at = positionOf(hoveredObject.id);
      return at ? [{ kind: 'point', at, color: 'focus' }] : [];
    }
    if (hoveredObject.kind === 'segment' || hoveredObject.kind === 'edge') {
      const from = positionOf(hoveredObject.pointIds[0]);
      const to = positionOf(hoveredObject.pointIds[1]);
      return from && to ? [{ kind: 'segment', from, to, color: 'focus' }] : [];
    }
    if (hoveredObject.kind === 'face') {
      const key = [...hoveredObject.ids].sort().join('|');
      const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === key);
      return face ? [{ kind: 'polygon', points: face.positions, color: 'focus', filled: true }] : [];
    }
    if (hoveredObject.kind === 'circle') {
      const circle = circles.find((candidate) => candidate.id === hoveredObject.id)?.geometry;
      return circle
        ? [{ kind: 'circle', center: circle.center, normal: circle.normal, radiusSq: circle.radiusSq, color: 'focus' }]
        : [];
    }
    if (hoveredObject.kind === 'polyhedron') {
      const found = polyhedra.find((candidate) => candidate.id === hoveredObject.id);
      if (!found || found.error !== null) return [];
      return faceBoundaryEdges(found.faces).flatMap(([a, b]): Cue[] => {
        const from = positionOf(a);
        const to = positionOf(b);
        return from && to ? [{ kind: 'segment', from, to, color: 'focus' }] : [];
      });
    }
    if (hoveredObject.kind === 'section') {
      return sectionCue(sections.find((candidate) => candidate.id === hoveredObject.id)?.geometry);
    }
    return [{ kind: 'body', id: hoveredObject.id, color: 'focus' }];
  }, [circles, polyhedra, sections, geometry.faces, geometry.points, hidden, hoveredObject, state.scene]);

  /**
   * A section whose plane only touches the figure draws the touch — the vertex, the edge,
   * the tangent point — the way a solution draws a contact («Касание в вершине» of the
   * coordinate method), in the answer's colour: a contact is an answer, and zero area is
   * no polygon (D-069). It is the object's own drawing, so it leaves the drawing with the
   * object, as a polygon does.
   */
  const contactCues = useMemo<Cue[]>(() => sections.flatMap((section): Cue[] => {
    if (!section.contact || hidden.sections.has(section.id)) return [];
    const [from, to] = section.contact.points;
    return [
      ...(to ? [{ kind: 'segment' as const, from, to, color: 'result' as const }] : []),
      ...section.contact.points.map((at): Cue => ({ kind: 'point', at, color: 'result' })),
    ];
  }), [hidden, sections]);

  /**
   * The step's drawing on the orthographic drawing too: its points lettered, its sides
   * named, its angle marked, projected like the figure (`projectCues`). A letter the figure
   * already writes at the same place is not written twice.
   */
  const projectionOverlay = useMemo<ProjectionOverlay[]>(
    () => projectCues(projection, [...cues, ...contactCues, ...statementCues, ...hoverCues], state.flags.labels ? figure.points : []),
    // `theme` is not read here, but the cue colours `projectCues` writes down are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contactCues, cues, figure.points, hoverCues, projection, state.flags.labels, statementCues, theme],
  );

  /**
   * The projection rays are shown in the scene, not on the drawing: under an orthogonal
   * projection the ray goes along the line of sight and on a flat drawing converges to a
   * point. Whereas in the scene the main thing is visible — where the drawing plane stands and
   * where the figure falls.
   */
  const projectionCues = useMemo<Cue[]>(() => {
    // The hints go to the scene — computing them when there is no scene beside the drawing is pointless.
    // This introduction compares views before teaching projection planes and rays.
    const shown = !practice && state.centerView === 'projection' && state.withFigure;
    const plane = shown && drawingBase ? projectionPlaneOf(geometry, drawingBase) : null;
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
  }, [geometry, projection, drawingBase, state.centerView, state.withFigure, Boolean(practice)]);

  /** The drawing plane and the rays go to the scene together with the highlight of a solution step. */
  const sceneCues = useMemo<readonly Cue[]>(
    () => [...cues, ...contactCues, ...projectionCues, ...statementCues, ...hoverCues],
    [contactCues, cues, hoverCues, projectionCues, statementCues],
  );

  /** Which flat drawing is on screen and whether a scene stands beside it are two different
   * questions. */
  const flatPanel = state.centerView === 'figure' ? null : state.centerView;
  /**
   * Whether this drawing can stand beside the scene at all.
   *
   * For the net and the projection the answer is always «yes»: they are views of the figure,
   * and without it they have nothing to show by themselves. The sketch is the only drawing that
   * lives in a document without a single vertex (that is its main scenario), and there is
   * nothing to put beside it: an empty three-dimensional stand would take half of the canvas
   * and show nothing. So for a sketch the pair is offered exactly when the document has a
   * figure.
   *
   * Earlier a sketch never stood beside a figure, and this was said as a principle: a pair of a
   * schematic drawing with an exact one is supposedly the very confusion the page must rule out.
   * The confusion lies in taking a diagram for something computed, and that is guarded against
   * by other things: its own palette, its own handwritten language, its own properties column
   * and the ban on a sketch reaching the solver. Two separate panels side by side cancel none
   * of that, while they give what the page was conceived for — marking up an already built
   * figure while looking at it, not from memory.
   */
  const pairAvailable = state.centerView !== 'sketch' || !isSceneEmpty(state.scene);
  const withFigure = state.centerView === 'figure' || (state.withFigure && pairAvailable);
  const foldAvailable = withFigure
    && (foldPlan.unfolding.faces.length > 0 || foldPlan.cones.length > 0);
  const flatAvailable = flatPanel === 'net'
    ? unfolding.faces.length > 0 || solidNetSheet.nets.length > 0
    : flatPanel === 'projection'
      ? projection.faces.length > 0 || projection.bodies.length > 0
      : flatPanel === 'sketch';
  const flatUnavailableMessage = flatPanel === 'net'
    ? solidNetSheet.warnings[0] ?? unfolding.warning ?? tr("Для этой фигуры развёртка недоступна")
    : flatPanel === 'projection'
      ? projection.warning ?? tr("Для этой фигуры выносной чертёж недоступен")
      : null;
  // An unavailable companion must not reserve half of the central stage: the useful
  // 3D scene remains full-size and the refusal is shown as an explicit overlay.
  const layout = flatPanel && withFigure && flatAvailable ? 'both' : withFigure ? 'figure' : state.centerView;
  /**
   * The net and the projection compute a dragged point's new place via the 3D scene's own
   * ray math, so «Перенести» needs the figure sitting beside them. A sketch has no such
   * dependency — it drags itself, in its own flat coordinates — so it is never disabled.
   */
  const moveDisabled = (flatPanel === 'net' || flatPanel === 'projection') && !withFigure;
  /** Both panels are shown at once — there is someone to hand the column and the tool rail to. */
  const sketchPaired = state.centerView === 'sketch' && layout === 'both';
  /**
   * Whose column and whose rail it is while «Набросок» (Sketch) and the figure stand as a pair.
   * Outside the pair, or outside «Набросок», the question does not arise — both parts of the
   * screen simply follow the open tab.
   */
  const focusView: CenterView = sketchPaired ? state.sketchFocus : state.centerView;

  /**
   * «Взглянуть …» on a step card: the step becomes the active one and the camera flies to
   * its viewpoint. Where no figure is on screen, the figure is put beside the flat drawing
   * first — the saved presentation choice «фигура рядом», as if the teacher had pressed it —
   * and the flight starts once the scene is there. The flight itself is the teacher's
   * camera, never document state.
   */
  const pendingFlight = useRef<StepView | null>(null);
  const flyTo = useCallback((view: StepView) => {
    sceneController.current?.flyAlong(vApprox(view.direction), {
      up: view.up ? vApprox(view.up) : null,
      aim: view.aim ? vApprox(view.aim) : null,
    });
  }, []);
  const lookAlong = (step: SolutionStep) => {
    if (!step.view) return;
    dispatch({ type: 'set-active-step', id: step.id });
    if (withFigure) {
      flyTo(step.view);
      return;
    }
    pendingFlight.current = step.view;
    dispatch({ type: 'set-with-figure', value: true });
  };
  useEffect(() => {
    const view = pendingFlight.current;
    if (!withFigure || !view) return;
    pendingFlight.current = null;
    flyTo(view);
  }, [flyTo, withFigure]);

  /**
   * «Вынести на плоскость»: the orthographic drawing stands on the step's own plane, beside
   * the figure, so the class sees where the flat triangle comes from. Which tab is open and
   * whether the figure stands beside it are the lesson's saved presentation choices and go
   * through their ordinary actions; the step's plane itself is transient (`stepPlaneId`).
   */
  const flatten = (step: SolutionStep) => {
    if (!step.view?.trueShape) return;
    dispatch({ type: 'show-step-plane', stepId: step.id });
    if (state.centerView !== 'projection') dispatch({ type: 'set-center-view', view: 'projection' });
    if (!state.withFigure) dispatch({ type: 'set-with-figure', value: true });
  };

  const selection = useMemo(() => {
    const ids = Object.values(state.slots).flatMap(slotIds);
    if (state.pendingSegmentStart) ids.push(state.pendingSegmentStart);
    if (statementReferenceResolved) ids.push(...statementReferenceResolved.pointIds);
    return [...new Set(ids)];
  }, [state.slots, state.pendingSegmentStart, statementReferenceResolved]);

  const spec = getTaskSpec(state.taskKind);
  const activeSlotSpec = spec.slots.find((slot) => slot.key === state.activeSlot);
  const bodyTargetPickActive = Boolean(activeSlotSpec?.target);
  const taskPickActive = Boolean(
    activeSlotSpec
    && !activeSlotSpec.target
    && !slotFilled(activeSlotSpec, state.slots[activeSlotSpec.key]),
  );
  /**
   * The waiting field is a plane field: a click on a section then names the plane it lies in
   * (`pick-section`), whether the field is empty or already holds a plane, exactly as a click
   * on a face does. On any other field a section still only selects.
   */
  const planeFieldWaiting = Boolean(activeSlotSpec && slotTakes(activeSlotSpec, 'plane') && state.mode === 'select');
  /**
   * The one context every list of actions is computed against — the inspector's, the
   * context menu's, the status strip's and the running request's. Worded in one place, a
   * request cannot ask for something in words the button never said.
   */
  const actionContext: ObjectActionContext = { state, faces: geometry.faces, projectionBase: standingBase };
  /**
   * The action over several objects that is waiting for the rest of them, planned against
   * what has been named so far. Recomputed rather than stored (see `collectingActionId`),
   * so it simply disappears when its objects do.
   */
  const collecting = collectingActionId
    ? collectingAction(actionContext, collectingActionId, selectedObjects)
    : null;
  /**
   * What a press on any drawing may name while that request is waiting.
   *
   * The drawings stop offering what cannot answer it — the rule every other capture
   * already follows (D-042) — so a press aimed at the line the platform asked for is not
   * taken by a circle whose contour runs close to it. Kept as one memoised value because
   * the request is rebuilt on every render and the drawings compare it by identity.
   */
  const wantedOperandsKey = collecting ? collecting.request.accepts.join(',') : '';
  const wantedOperands = useMemo<readonly OperandKind[] | null>(
    () => (wantedOperandsKey === '' ? null : wantedOperandsKey.split(',') as OperandKind[]),
    [wantedOperandsKey],
  );
  const allSlotsFilled = taskReady;
  const selectedMethodUnavailable = allSlotsFilled
    && methodOptions.some((option) => option.method === state.solutionMethod && !option.available);
  const nameOf = (id: string) => displayName(points.find((p) => p.id === id)?.name ?? '?');

  /**
   * The analysis of the figure stands in the strip above the mode hint.
   *
   * A warning about a vertex is born at exactly the moment it is dragged and concerns what is
   * happening on the drawing right now; the mode hint repeats constantly and is not going
   * anywhere. Earlier such a warning lived only in the left panel below the coordinate table —
   * that is, below the fold, and the teacher learned of it only by scrolling the panel.
   */
  const figureWarning = geometry.analysis.issues.find((issue) => issue.severity === 'warning') ?? null;
  const figureBroken = resolved.errors.length > 0 || geometry.analysis.status === 'invalid';
  /**
   * There are fewer than four vertices so far — this is not a breakage but an unfinished
   * polyhedron. It deserves neither an alarming tone nor the «Вернуть как было» (Restore) button:
   * that offered to undo the one step made, and on a round-body blank — where there are no
   * vertices at all and the first one added is inevitably alone — it looked like a refusal to work.
   */
  const figureIncomplete = figureWarning?.code === 'insufficient-vertices';

  /**
   * What has just gone from the drawing — and whether it can be brought back.
   *
   * The line is the very same `state.message` every other notice uses; what tells it
   * apart is the mark «one undo step takes this back», set by the removing action itself.
   * No second queue of messages is started for it: the two would part ways over timing,
   * wording and place. With nothing to undo the line keeps quiet — a button that would do
   * nothing must not be promised. A frozen drag and an unfolded figure keep the line to
   * themselves: they describe what the drawing is doing right now, and that outranks a
   * loss that has already been reported.
   */
  const removalNotice = state.message?.undo
    && canUndo(state)
    && !sceneReport.unfolded
    && !sceneReport.freeze
    ? state.message
    : null;

  // Navigation follows the current visible entry, not just the window breakpoint.
  // Drawers and wide collapsed columns have different opening controls.
  const taskPanelOverlay = compactShell;
  const taskPanelWidth = usePanelWidth(taskPanelOverlay ? 'drawer' : 'wide');
  /**
   * A closed column is `inert`, and focus standing in it moves to what opens it again.
   *
   * As a drawer (compact shell) the closed column only slides past the edge
   * and stays mounted, so its scroll and content survive — and without `inert` its
   * controls would stay in the Tab order at x < 0, where focus vanishes from the screen.
   * On a wide screen the same column is `display: none` behind its stub, which the
   * attribute changes nothing about. The attribute lands in React's mutation phase, before
   * any layout or passive effect of the same commit, so a panel that opens its column and
   * focuses a field inside it in one update still reaches the field.
   *
   * The browser drops focus from an element that has just become inert to the page on its
   * next rendering step; until then it is still the active element, so these layout
   * effects hand it on first: to the column's button in the «Панели» row on a drawer
   * layout, to the stub on a wide one. An opener that cannot take focus — disabled while a
   * sketch relation pick holds the columns, gated by the practice guide — takes nothing,
   * and the pick's panel or the guide hands focus on instead.
   */
  const leftColumnRef = useRef<HTMLElement>(null);
  const rightColumnRef = useRef<HTMLElement>(null);
  const drawingHeaderRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const header = drawingHeaderRef.current;
    const workspace = header?.closest<HTMLElement>('.workspace');
    if (!header || !workspace) return;
    const center = header.closest('.column--center');
    const measure = () => {
      const box = header.getBoundingClientRect();
      if (box.height <= 0) return;
      workspace.style.setProperty('--drawing-header-bottom', `${box.bottom - workspace.getBoundingClientRect().top}px`);
      workspace.style.setProperty('--drawing-header-extent', `${box.bottom - (center?.getBoundingClientRect().top ?? box.top)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(workspace);
    if (center) observer.observe(center);
    return () => {
      observer.disconnect();
      workspace.style.removeProperty('--drawing-header-bottom');
      workspace.style.removeProperty('--drawing-header-extent');
    };
  }, [hydrated]);
  const leftToggleRef = useRef<HTMLButtonElement>(null);
  const rightToggleRef = useRef<HTMLButtonElement>(null);
  const leftStubRef = useRef<HTMLButtonElement>(null);
  const rightStubRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (leftOpen) focusCollapseOfOpenedColumn(leftColumnRef.current, leftStubRef.current);
    else focusOpenerOfClosedColumn(leftColumnRef.current, taskPanelOverlay ? leftToggleRef.current : leftStubRef.current);
  }, [leftOpen, taskPanelOverlay]);
  useLayoutEffect(() => {
    if (rightOpen) focusCollapseOfOpenedColumn(rightColumnRef.current, rightStubRef.current);
    else focusOpenerOfClosedColumn(rightColumnRef.current, taskPanelOverlay ? rightToggleRef.current : rightStubRef.current);
  }, [rightOpen, taskPanelOverlay]);
  const taskPanelEntry = tr("Задача");
  const taskPanelHint = (action: string): string => rightOpen
    ? `${action} ${taskPanelOverlay ? tr("в панели «Задача»") : tr("в правой колонке")}`
    : `«${taskPanelEntry}» → ${action}`;
  // The card needs a solution to read; the step remote needs one to drive. While a drag hides
  // the explanation they keep the one the pointer took the point from (`readSolution`).
  const cardShown = state.walkthrough === 'card';
  const stepRemoteShown = state.walkthrough === 'collapsed';
  // The step caption stands over the figure's bottom edge, so the automatic frame reserves
  // room for it (`sceneCover`): the key changes when it appears, goes or names another step,
  // whose title may wrap differently.
  const captionIndex = stepRemoteShown && readSolution && !sceneNotes.editing
    ? readSolution.steps.findIndex((step) => step.id === state.activeStepId) : -1;
  const captionKey = captionIndex >= 0 && captionIndex < state.revealed ? captionIndex : '';
  // The folded walkthrough writes the answer in the strip, the one place it leaves for it.
  const solvedStatus: ReactNode = stepRemoteShown && readSolution
    ? (state.hideAnswer
      ? tr("Решение готово · ответ скрыт")
      : (
        <span data-testid="strip-answer">{tr("Ответ: ")}{readSolution.answerText !== undefined ? `${readSolution.answerText} ` : null}
          <Formula tex={readSolution.answerTex} />
        </span>
      ))
    : cardShown && readSolution
      ? stepStatusText(state, readSolution.steps.map((step) => step.id))
      : tr("Решение готово — шаги и ответ в «Разборе решения»");

  const status: ReactNode = (() => {
    if (resolved.errors.length > 0) {
      return sceneStatus(
        tr("Ошибка"),
        <>{tr("Координаты точки ")}{displayName(resolved.errors[0].name)}: {resolved.errors[0].message}</>,
        'error',
      );
    }
    if (geometry.analysis.status === 'invalid') {
      return sceneStatus(tr("Ошибка"), geometry.analysis.issues[0]?.message, 'error');
    }
    // The current scene remains usable while a template value is being corrected, but
    // its exact refusal must stay visible even when the figure editor is closed. Actual
    // errors in the scene above still take precedence because they describe what is on
    // the drawing now.
    if (state.templateError) {
      return sceneStatus(tr("Ошибка"), state.templateError, 'error');
    }
    if (sceneNotes.editing) {
      return sceneStatus(tr("Пометки"), tr("Пишите поверх фигуры; нажмите «К фигуре», чтобы вернуться к инструментам сцены"), 'action');
    }
    if (statementPickActive) {
      return sceneStatus(tr("Условие"), tr("Выберите на чертеже точку, линию, грань или круглое тело для вставки"), 'action');
    }
    if (bodyTargetPickActive) {
      return sceneStatus(tr("Тело"), tr("Выберите круглое тело на любом видимом чертеже"), 'action');
    }
    if (collecting) {
      return sceneStatus(collecting.request.title, tr("{{0}} на любом видимом чертеже", [collecting.request.prompt]), 'action');
    }
    if (figureWarning) {
      return sceneStatus(tr("Фигура"), figureWarning.message, figureIncomplete ? 'action' : 'warning');
    }
    // The hints of the exact model («click a face», a transfer without a figure beside it) do
    // not suit a sketch: it has its own vocabulary of tools, and the task-type switches have no
    // effect here at all. While focus is switched to «Построение» (Construction), the rail and
    // the column are narrower than the figure — the strip must follow them, not the tab.
    if (focusView === 'sketch') {
      if (sketchRelationPick) {
        return sceneStatus(
          sketchRelationPick.kind === 'occlusion' ? tr("Линия за плоскостью") : tr("Перпендикуляр к плоскости"),
          sketchRelationPick.kind === 'occlusion'
            ? tr("Щёлкайте плоскости на холсте; выбранные контуры подсвечены. Затем нажмите «Готово»")
            : tr("Щёлкните нужную плоскость на холсте и нажмите «Готово»"),
          'action',
        );
      }
      if (state.mode === 'pan') {
        // An unfinished construction survives «Обзор» (`keepsPendingConstruction` in
        // store.ts), and the strip has to say so: otherwise a teacher who went to look at
        // another corner of the sheet decides the work is lost and starts over.
        if (state.pendingSketchLineStart) {
          return sceneStatus(null, tr("Тащите лист мышью или пальцем; начатая ломаная ждёт — вернитесь к «Линии», чтобы продолжить"), 'action');
        }
        if (state.pendingSketchAnglePointIds.length > 0) {
          return sceneStatus(null, tr("Тащите лист мышью или пальцем; начатая пометка угла ждёт — вернитесь к «Пометке угла», чтобы продолжить"), 'action');
        }
        return sceneStatus(tr("Обзор"), tr("Тащите лист мышью или пальцем — чертёж при этом не меняется"), 'action');
      }
      // With «фигура рядом» (figure alongside) on, there are two drawings on screen, and the tool
      // shared by them does its own thing on each: a click on the sketch canvas places a sketch
      // point, a click on a face places a figure point. The hint must name both, otherwise it
      // describes half of the screen and is silent about what the teacher will see by poking the
      // wrong place.
      const alsoFigure = withFigure;
      if (state.mode === 'points') {
        return sceneStatus(
          tr("Точка"),
          alsoFigure
            ? tr("Щелчок по холсту наброска ставит точку наброска, по грани фигуры — точку фигуры")
            : tr("Щёлкните по холсту, чтобы поставить точку наброска"),
          'action',
        );
      }
      if (state.mode === 'draw') {
        return state.pendingSketchLineStart ? (
          sceneStatus(null, tr("Укажите следующую точку; «Завершить ломаную» или Escape остановит построение"), 'action')
        ) : (
          sceneStatus(tr("Линия"), tr("Щёлкните начальную точку, затем ведите ломаную следующими щелчками"))
        );
      }
      if (state.mode === 'blob') {
        return sceneStatus(tr("Облако"), tr("Протяните от угла до угла — облако плоскости впишется в этот прямоугольник"), 'action');
      }
      if (state.mode === 'label') return sceneStatus(tr("Надпись"), tr("Щёлкните по холсту, чтобы поставить надпись"), 'action');
      if (state.mode === 'pencil') {
        return sceneStatus(tr("Карандаш"), tr("Ведите мышью или пальцем — штрих останется таким, как нарисован"), 'action');
      }
      if (state.mode === 'circle') {
        return sceneStatus(tr("Окружность"), tr("Протяните от центра — получится эллипс, а вблизи круга ровная окружность"), 'action');
      }
      if (state.mode === 'angle') {
        const picked = state.pendingSketchAnglePointIds.length;
        if (picked === 0) return sceneStatus(tr("Угол"), tr("Щёлкните по точке наброска — она станет вершиной угла"), 'action');
        return sceneStatus(
          null,
          picked === 1 ? tr("Вершина отмечена — щёлкните точку на одной стороне") : tr("Теперь точку на второй стороне"),
          'action',
        );
      }
      if (sketchSelections.length > 1) return sceneStatus(tr("Группа"), tr("Выбрано объектов: {{0}}; тяните любой из них, чтобы двигать вместе", [sketchSelections.length]), 'action');
      if (sketchSelection) return sceneStatus(tr("Набросок"), tr("Быстрые пометки — под чертежом, все свойства — в колонке слева"), 'action');
      return sceneStatus(null, tr("Выберите инструмент в рельсе слева от чертежа"));
    }
    if (state.mode === 'points') {
      return sceneStatus(
        tr("Точка"),
        <>
          {state.flags.faces
            ? tr("Щёлкните по грани, линии, окружности или круглому телу")
            : tr("Каркас: ставьте точки на линиях, окружностях и очерках тел")}
          {state.faceSnap ? '' : tr(" · привязка выключена")}
        </>,
      );
    }
    if (state.mode === 'move' && !withFigure) {
      return sceneStatus(
        tr("Перенос"),
        tr("Недоступно без фигуры рядом — включите «фигура рядом» или переключитесь на «Фигура»"),
        'warning',
      );
    }
    if (state.mode === 'move') {
      return sceneStatus(
        tr("Перенос"),
        <>{tr("Перетащите точку в кружке")}{state.dragAxis === 'vertical' ? tr(" вверх или вниз") : tr(" по горизонтали")}
          {state.faceSnap ? '' : tr(" · привязка выключена")}
        </>,
      );
    }
    if (state.mode === 'draw') {
      return state.pendingSegmentStart ? (
        sceneStatus(
          null,
          <>{tr("Отрезок начат в ")}{nameOf(state.pendingSegmentStart)}{tr(" — укажите второй конец щелчком или координатами")}</>,
          'action',
        )
      ) : (
        sceneStatus(
          tr("Отрезок"),
          state.flags.faces
            ? tr("Щёлкните по двум точкам, линиям или грани")
            : tr("Каркас: выбирайте точки, линии и очерки тел; залитых поверхностей нет"),
        )
      );
    }
    if (activeSlotSpec) {
      const chosen = state.slots[state.activeSlot ?? ''];
      if (!slotFilled(activeSlotSpec, chosen)) {
        return sceneStatus(
          tr("Выбор"),
          nextPointPrompt(activeSlotSpec.label, slotIds(chosen), activeSlotSpec.count, nameOf),
          'action',
        );
      }
    }
    if (state.mode === 'select') {
      const contextual = selectionContextStatus(
        { state, faces: geometry.faces, projectionBase: standingBase },
        selectedObjects,
        { open: leftOpen, entry: tr("Построение") },
      );
      if (contextual) return sceneStatus(contextual.mode, contextual.message, 'action');
    }
    if (allSlotsFilled) {
      if (selectedMethodUnavailable) {
        return sceneStatus(null, taskPanelHint(tr("Выберите доступный метод")), 'warning');
      }
      // The task is already solved — calling to press «Разбор решения» is dishonest, on the lesson screen too.
      // A stale answer does not come through here: the edit that made it stale cleared
      // `solved` with it, so the strip falls to the «Разбор решения» line below and the
      // problem column says «Задача изменилась — разбор начнётся заново» under the button.
      if (readSolution) {
        return sceneStatus(null, solvedStatus);
      }
      return sceneStatus(null, taskPanelHint(tr("«Разбор решения»")));
    }
    return sceneStatus(null, !taskPanelOverlay && leftOpen && rightOpen ? tr("Выберите, что хотите построить или найти — фигуру слева или задачу справа") : tr("Выберите задачу или построение"));
  })();

  const captureRequest: { title: string; message: string; progress?: string } | null = (() => {
    if (statementPickActive) {
      return { title: tr("Вставка в условие"), message: tr("Выберите точку, линию, грань или тело на любом чертеже") };
    }
    if (bodyTargetPickActive) {
      return { title: activeSlotSpec?.label ?? tr("Тело"), message: tr("Выберите круглое тело на любом чертеже") };
    }
    if (collecting) {
      return {
        title: collecting.request.title,
        message: tr("{{0}} на фигуре, развёртке или проекции", [collecting.request.prompt]),
        progress: collecting.request.atLeast === undefined
          ? tr("{{0}} из {{1}}", [selectedObjects.length, collecting.request.total])
          : pointsProgress(selectedObjects.length, collecting.request.atLeast),
      };
    }
    if (!activeSlotSpec) return null;
    const held = state.slots[activeSlotSpec.key];
    if (slotFilled(activeSlotSpec, held)) return null;
    const chosen = slotIds(held);
    /**
     * There may physically be too few points in the scene: a fresh cylinder has two — the
     * centres of the bases — while a cutting plane needs three. A silent «0 of 3» in that
     * position suggests looking for something that does not exist, so the hint says where to
     * get the points.
     */
    const short = state.scene.points.length < activeSlotSpec.count && state.scene.bodies.length > 0;
    const onlyBody = state.scene.bodies.length === 1 ? state.scene.bodies[0] : null;
    const bodyPointHint = onlyBody?.kind === 'sphere'
      ? tr("Добавьте верхнюю и нижнюю точки в инспекторе шара, затем поставьте ещё одну точку на поверхности.")
      : state.taskKind === 'section' && onlyBody
        ? tr("Откройте инспектор тела и нажмите «Построить поперечное сечение» либо «Построить осевое сечение», а затем «Найти площадь этого сечения».")
        : tr("Поставьте недостающие точки на поверхности круглого тела.");
    return {
      title: activeSlotSpec.label,
      message: short
        ? bodyPointHint
        : nextPointPrompt(null, chosen, activeSlotSpec.count, nameOf),
      progress: tr("{{0}} из {{1}}", [chosen.length, activeSlotSpec.count]),
    };
  })();

  const replaceDocument = async (
    document: DocumentState,
    named: boolean,
    preserveCurrent = true,
  ): Promise<boolean> => {
    if (documentReplacing.current) return false;
    documentReplacing.current = true;
    setReplacementBusy(true);
    try {
      await draftSession.replace({ document, history: emptyDraftHistoryRecord(document) }, preserveCurrent
        ? { document: toDocumentState(state), history: toDraftHistoryRecord(state) } : undefined);
      dispatch({ type: 'apply-document', document });
      setSceneNotes(EMPTY_INK_SESSION);
      // Reopening the same library preserves its search. A new working lesson starts
      // from the collection appropriate to that document, rather than an old preview.
      if (document.documentId !== state.documentId) setTasksView(undefined);
      setSelectedObjects([]);
      setCollectingActionId(null);
      setContextMenu(null);
      setNamedRevision(named ? document.revision : null);
      setSaveStatus('saved');
      setStoredToken((token) => token + 1);
      if (document.documentId === offerCopyId.current) setCloudDraftOffer(null);
      await refreshLibrary();
      return true;
    } catch (error) {
      setSaveStatus('unavailable');
      dispatch({
        type: 'set-message',
        message: error instanceof Error ? error.message : tr("Не удалось заменить текущую работу"),
      });
      return false;
    } finally {
      documentReplacing.current = false;
      setReplacementBusy(false);
      if (deferredHashChange.current) {
        deferredHashChange.current = false;
        // Resume navigation after the caller has acknowledged the committed document.
        window.setTimeout(() => window.dispatchEvent(new HashChangeEvent('hashchange')), 0);
      }
    }
  };

  const applyPublication = async (publication: CatalogDetail, preserveCurrent: boolean) => {
    if (publicationApplying.current) return;
    publicationApplying.current = true;
    const epoch = publicationRequest.current;
    const copy = { ...copyDocument(publication.payload, 'share'), scene: { ...publication.payload.scene, title: publication.title } };
    const applied = await replaceDocument(copy, false, preserveCurrent);
    publicationApplying.current = false;
    if (epoch !== publicationRequest.current) return;
    if (applied) {
      setPublicationSource({ documentId: copy.documentId, detail: publication });
      publicationRequest.current++;
      setPublicationPreview(null);
      if (location.hash === `#p=${publication.publicationId}`) consumeShareHash();
      if (catalog) void recordAcceptedPublication(catalog, publication.publicationId);
    } else {
      setPublicationPreview({ id: publication.publicationId, detail: publication, loading: false,
        error: tr("Не удалось сохранить копию на устройстве. Повторите открытие; публикация уже загружена.") });
    }
  };

  /** The one question every replacement, the Save accent and the welcome ask of the board. */
  const meaningfulWork = (): boolean => isMeaningfulDocument(toDocumentState(state), state.pristineRevision);

  const requestPublication = (publication: CatalogDetail) => {
    setPersistenceModal(null);
    setPublicationPreview(null);
    if (meaningfulWork()) {
      setPendingDocument({ document: publication.payload, named: false, kind: 'scene', publication });
    } else void applyPublication(publication, false);
  };

  const requestDocument = (
    document: DocumentState,
    named = false,
    kind: ReplaceDocumentKind = 'scene',
  ): void => {
    if (meaningfulWork()) setPendingDocument({ document, named, kind });
    else void replaceDocument(document, named, false);
  };

  /**
   * What «Восстановить» in Recovery does, and what the cloud-draft notice does with the version it
   * names: a copy with a new identity goes through the ordinary replace confirmation, so the
   * current work is never dropped silently.
   */
  const restoreFromRecovery = (document: DocumentState, fromCloudOffer = false): void => {
    setPersistenceModal(null);
    const copy = copyDocument(document, 'recovery');
    if (fromCloudOffer) offerCopyId.current = copy.documentId;
    requestDocument(copy);
  };

  const finishIncomingShare = (acceptedHash?: string): void => {
    if (acceptedHash === undefined || location.hash === acceptedHash) consumeShareHash();
    incomingShare.current = null;
    acceptingShare.current = false;
    setIncomingShareState({ kind: 'idle' });
    setPendingDocument((current) => current?.kind === 'share' ? null : current);
  };

  const acceptIncomingShare = async (
    document: DocumentState,
    title: string,
    preserveCurrent: boolean,
  ): Promise<void> => {
    const acceptedHash = location.hash;
    const copy = copyDocument(document, 'share');
    if (await replaceDocument(copy, false, preserveCurrent)) finishIncomingShare(acceptedHash);
    else {
      acceptingShare.current = false;
      setPendingDocument((current) => current?.kind === 'share' ? null : current);
      setIncomingShareState(stateFromShareApplyFailure(document, title));
    }
  };

  useEffect(() => {
    if (!hydrated || incomingShareState.kind !== 'ready' || acceptingShare.current) return;
    const current = toDocumentState(state);
    // Publication metadata names the sender's link; the incoming lesson uses the recipient's language.
    const incomingTitle = documentDisplayTitle(incomingShareState.document);
    if (isMeaningfulDocument(current, state.pristineRevision)) {
      acceptingShare.current = true;
      setPersistenceModal(null);
      setPendingDocument({
        document: incomingShareState.document,
        named: false,
        kind: 'share',
        incomingTitle,
        currentTitle: documentDisplayTitle(current),
      });
      return;
    }
    acceptingShare.current = true;
    void acceptIncomingShare(incomingShareState.document, incomingTitle, false);
  }, [hydrated, incomingShareState]);

  const openFile = async (file: File) => {
    try {
      const imported = await readDocumentFile(file);
      // The remarks do not prevent opening the file, but they cannot be kept silent either: they
      // are exactly the places where what was written by hand diverged from what the platform can do.
      if (imported.warnings.length > 0) {
        dispatch({ type: 'set-message', message: tr("Файл открыт с замечаниями — {{0}}", [describeIssues(imported.warnings)]) });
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
        const desiredTitle = cleanSceneTitle(document.scene.title);
        const uniqueTitle = desiredTitle ? await repository.suggestUniqueSceneTitle(desiredTitle) : '';
        if (uniqueTitle !== desiredTitle || desiredTitle !== document.scene.title) {
          renamed += 1;
          document = {
            ...document,
            revision: document.revision + 1,
            scene: { ...document.scene, title: uniqueTitle },
          };
        }
        await repository.saveScene(document, null, undefined, { preserveGeneratedTitle: true });
      }
      await refreshLibrary();
      if (imported.archive.draft) {
        setPersistenceModal(null);
        requestDocument(copyDocument(imported.archive.draft.payload, 'import'));
      }
      dispatch({
        type: 'set-message',
        message: tr("Импортировано задач: {{0}}{{1}}", [imported.archive.scenes.length, renamed > 0 ? tr("; переименовано: {{0}}", [renamed]) : '']),
      });
    } catch (error) {
      const message = error instanceof DocumentImportError
        ? tr("Файл не открыт. {{0}}", [describeIssues(error.issues)])
        : error instanceof Error ? error.message : tr("Не удалось импортировать файл");
      dispatch({ type: 'set-message', message });
    }
  };

  /** The type chosen by the user determines the action; the callback substitutes nothing. */
  const createShareLink = async (kind: ShareKind): Promise<ShareOutcome> => {
    const document = toDocumentState(state);
    if (kind === 'embedded') {
      const url = shareUrlEmbedded(document);
      const assessment = assessEmbeddedLink(url, LONG_LINK_LIMIT);
      if (assessment.kind === 'too-long') return { ok: false, ...assessment };
      reportTelemetry('share-created');
      return { ok: true, link: { kind: 'embedded', url } };
    }
    if (!cloud.publishShare || !cloud.online) {
      return { ok: false, kind: 'error', message: tr("Онлайн-публикация сейчас недоступна. Проверьте вход и сеть.") };
    }
    try {
      const record = shareAttempt.current ??= shareRecord(document, documentDisplayTitle(document));
      await cloud.publishShare(record);
      reportTelemetry('share-created');
      return { ok: true, link: { kind: 'id', url: shareUrlById(record.shareId) } };
    } catch (error) {
      if (error instanceof CloudConflictError) shareAttempt.current = null;
      return {
        ok: false,
        kind: 'error',
        message: error instanceof Error
          ? tr("Не удалось опубликовать снимок: {{0}}", [error.message])
          : tr("Не удалось опубликовать снимок"),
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
      // An empty title is not a title but «not entered yet»: the dialog is offered the same
      // thing the person sees in the heading, otherwise they would get «Без названия» (Untitled).
      const suggested = documentDisplayTitle(savingDocument);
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
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr("Не удалось открыть сохранение") });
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
    const workspaceAtStart = liveWorkspace.current;
    const cleanedTitle = cleanSceneTitle(title);
    if (!cleanedTitle) return { kind: 'error' as const, message: tr("Введите название задачи") };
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
      // Saving may finish after another document or dialog has been opened.
      if (liveWorkspace.current.documentId !== workspaceAtStart.documentId) return { kind: 'saved' as const };
      setPersistenceModal((current) => current?.kind === 'save' && current.request === request ? null : current);
      if (request.sourceDocumentId === liveWorkspace.current.documentId) {
        // The reducer checks the current document identity after this asynchronous save.
        // Acknowledgment adopts saved metadata while preserving the live workspace.
        dispatch({ type: 'apply-saved', document: saved.payload, base: request.sourceRevision,
          sourceDocumentId: request.sourceDocumentId });
        setNamedRevision(saved.revision);
        setDraftToken((token) => token + 1);
      } else if (liveWorkspace.current.revision === workspaceAtStart.revision
        && liveWorkspace.current.persistenceModal?.kind === 'save'
        && liveWorkspace.current.persistenceModal.request === request) {
        // Opening a library copy still belongs to the original, unchanged workspace.
        requestDocument(saved.payload, true);
      }
      dispatch({
        type: 'set-message',
        message: revisionConflictCopy
          ? tr("Обнаружен конфликт изменений — сохранена отдельная копия")
          : request.copy ? tr("Копия сохранена") : tr("Задача сохранена"),
      });
      return { kind: 'saved' as const };
    } catch (error) {
      if (error instanceof SceneTitleConflictError) return { kind: 'conflict' as const, scene: error.scene };
      return {
        kind: 'error' as const,
        message: error instanceof Error ? error.message : tr("Не удалось сохранить задачу"),
      };
    }
  };

  /** The main save: asks for a name the first time, an open named task is updated at once. */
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
    if (liveWorkspace.current.documentId !== request.sourceDocumentId || liveWorkspace.current.persistenceModal !== null) return;
    if (result.kind === 'conflict') {
      // An ordinary update stays one-step; the question appears only on an attempt to take
      // the name of another task, because it cannot be silently deleted.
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
      if (!activeRef.current || practice) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (sceneNotesLive.current.editing && !sceneNotesController.current?.run({ kind: 'close' })) return;
      if (!saveShortcut.current.modalOpen) void saveShortcut.current.run();
    };
    window.addEventListener('keydown', onSaveShortcut);
    return () => window.removeEventListener('keydown', onSaveShortcut);
  }, []);

  const addDeviceToAccount = async (source: DocumentEnvelope): Promise<void> => {
    try {
      const saved = await copyEnvelopeToAccount(source, repository);
      await refreshLibrary();
      cloud.refresh();
      dispatch({ type: 'set-message', message: tr("Задача «{{0}}» добавлена в аккаунт; оригинал остался на устройстве", [saved.title]) });
    } catch (error) {
      dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr("Не удалось добавить задачу в аккаунт") });
    }
  };

  const exportArchive = async (): Promise<void> => {
    // Capture what the teacher sees before any repository read or autosave completion.
    const current = toDocumentState(state);
    const archive = await createDocumentArchive(current, repository);
    downloadJson(archive, tr("задачи"));
  };

  /**
   * «Новая задача» (New task) — the blank stays, everything built on it goes. We ask only if
   * there is something to lose: on a clean scene the press passes silently.
   */
  const startNewTask = (): void => {
    const fresh = reducer(state, { type: 'reset-figure' });
    requestDocument(toDocumentState(fresh), false, 'new-task');
  };

  const isolatedPanels = taskPanelOverlay;
  /**
   * Show the column that holds the sketch inspector.
   *
   * A newly placed inscription or plane cloud is selected so its own text field can be
   * typed into at once (`SketchPanel.onRevealInspector`), and that promise is empty while
   * the column is collapsed: on a wide screen the field is `display: none` and cannot take
   * focus at all, on a narrow one the drawer sits off the edge with the caret invisibly
   * inside it. Both are the same fix — open the column — and it is the one `selectObject`
   * already applies when an object is picked in the scene, right down to yielding the
   * screen to a single panel where the two cannot stand side by side.
   */
  const revealSketchInspector = (): void => {
    // The column may currently be handed to the figure (see the pairing focus switch); the
    // sketch inspector this promise counts on isn't even mounted then.
    if (state.sketchFocus === 'figure') dispatch({ type: 'set-sketch-focus', focus: 'sketch' });
    setLeftOpen(true);
    if (isolatedPanels) {
      setRightOpen(false);
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  const selectObject = (
    selection: SceneObjectSelection | null,
    revealInspector = true,
    additive = false,
  ): void => {
    if (!selection) {
      setSelectedObjects([]);
      setCollectingActionId(null);
    } else if (collecting) {
      if (!nameCollectedObject(selection)) return;
    } else {
      setSelectedObjects((current) => updateSelections(current, selection, additive));
    }
    if (!selection || !revealInspector) return;
    if (!leftOpen) setDrawerOpenedByPress(true);
    setLeftOpen(true);
    if (isolatedPanels) {
      setRightOpen(false);
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  const selectFlatObject = (selection: SceneObjectSelection, additive = false): void => {
    if (state.activeSlot === null) selectObject(selection, true, additive);
    if (selection.kind === 'section') {
      if (planeFieldWaiting) dispatch({ type: 'pick-section', id: selection.id });
      return;
    }
    if (selection.kind === 'point') {
      dispatch({ type: 'pick-point', id: selection.id });
      return;
    }
    if (selection.kind === 'segment' || selection.kind === 'edge') {
      dispatch({
        type: 'pick-segment',
        ids: selection.pointIds,
        crossings: crossingsOn(selection.pointIds),
      });
    }
  };
  /**
   * Start an action that needs more objects than are chosen: from here on a click on a
   * drawing names one of them instead of selecting.
   *
   * The capture is the teacher's own doing and replaces whatever other capture was
   * running (D-042), the tool goes back to «Выбрать» because a click has to mean
   * «вот этот объект», and a visible cancel stands in the request bar above the drawing.
   */
  const startCollecting = (action: ObjectAction): void => {
    if (action.effect.kind !== 'collect' || !selectedObject) return;
    if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
    if (state.mode !== 'select') dispatch({ type: 'set-mode', mode: 'select' });
    setStatementPickActive(false);
    setPickedStatementReference(null);
    setCollectingActionId(action.id);
  };
  /**
   * One more object for the action that is waiting — named, refused, or the last one.
   *
   * A started request survives a wrong click (D-042): an object the step cannot take is
   * answered in words and changes nothing, because at a board a slip of the finger is the
   * ordinary case and starting the whole construction again costs the class's attention.
   * The answer to «все объекты названы, а построение всё равно невозможно» is the refusal
   * the action itself carries, said out loud, with the objects left chosen so that the
   * inspector shows the very same sentence beside the very same button (D-069).
   *
   * Returns false when nothing was named, so the caller leaves the selection alone.
   */
  const nameCollectedObject = (selection: SceneObjectSelection): boolean => {
    if (!collecting) return false;
    if (selectedObjects.some((candidate) => sameSelection(candidate, selection))) {
      dispatch({ type: 'set-message', message: tr("Этот объект уже назван — укажите другой") });
      return false;
    }
    if (!acceptsOperand(collecting.request, selection)) {
      dispatch({ type: 'set-message', message: collecting.request.refusal });
      return false;
    }
    const named = [...selectedObjects, selection];
    setSelectedObjects(named);
    if (named.length < collecting.request.total) return true;
    setCollectingActionId(null);
    const ready = multiObjectActions(actionContext, named)
      .find((candidate) => candidate.id === collecting.action.id);
    if (!ready) return true;
    runReadyAction(ready);
    return true;
  };
  /**
   * Carry out the action a request has collected everything for: a document action goes to
   * the store, a refusal is said out loud, a deletion asks first, and an object that already
   * stands on these very objects is chosen instead of being built twice.
   */
  const runReadyAction = (ready: ObjectAction): void => {
    if (ready.disabled) {
      dispatch({ type: 'set-message', message: ready.hint ?? tr("Это построение здесь невозможно") });
      return;
    }
    if (ready.effect.kind === 'select') {
      setSelectedObjects([ready.effect.selection]);
      return;
    }
    if (ready.effect.kind !== 'dispatch') return;
    if (ready.confirm) {
      setActionConfirm(ready);
      return;
    }
    runObjectAction(ready.effect, dispatch, ready.repeatable);
  };
  /**
   * «Готово» of an open-ended request. A refusal keeps the request open: the points named so
   * far are still there to be added to, and a request that closed on a flat set would throw
   * away the teacher's choice for a mistake one more point would mend.
   */
  const finishCollecting = (): void => {
    if (!collecting || collecting.request.atLeast === undefined) return;
    if (selectedObjects.length < collecting.request.atLeast || collecting.action.effect.kind === 'collect') return;
    if (collecting.action.disabled) {
      dispatch({ type: 'set-message', message: collecting.action.hint ?? tr("Это построение здесь невозможно") });
      return;
    }
    setCollectingActionId(null);
    runReadyAction(collecting.action);
  };
  const clearSelectionOnMiss = (): void => {
    if (collecting) {
      dispatch({ type: 'set-message', message: tr("Объект не выбран. {{0}}", [collecting.request.prompt]) });
      return;
    }
    selectObject(null);
    setHoveredObject(null);
    setSceneHoverPointId(null);
  };
  /**
   * A right click does what a left click does: it selects the object. The menu and the
   * inspector then speak about the same thing — otherwise the object is highlighted in 3D
   * while the left column stays on the overview, and closing the menu leaves no trace.
   *
   * The column is deliberately not revealed underneath: on a narrow workspace it would
   * cover what was clicked. An already open column shows the same object by itself.
   */
  const openContextMenu = (
    source: 'scene' | 'net' | 'projection',
    selection: SceneObjectSelection | null,
    hit: ScenePickHit | null,
    clientX: number,
    clientY: number,
    fitView?: () => void,
  ): void => {
    const target = selection;
    /*
     * While an action is collecting objects, every press on a drawing means «вот этот
     * объект» — a right press included. Opening a menu over a half-finished request would
     * offer a second thing to start before the first one has been answered, and at a board
     * there is no right button at all: the capture must behave the same for both.
     */
    if (collecting) {
      // A press past everything answers the same way whichever button made it: silence
      // after a right press would read as «попал, но ничего не произошло».
      if (target) selectObject(target, false);
      else clearSelectionOnMiss();
      return;
    }
    if (!target || !selectedObjects.some((candidate) => sameSelection(candidate, target))) {
      selectObject(target, false);
    }
    setContextMenu({ selection: target, hit: target ? hit : null, source, fitView, x: clientX, y: clientY });
  };
  /**
   * A menu entry is carried out here: a document action goes to the store, a command goes
   * to the workspace, and a deletion that takes other constructions with it asks first, in
   * the same words the inspector uses.
   */
  const runMenuAction = (action: ObjectAction): void => {
    setContextMenu(null);
    if (action.confirm) {
      setActionConfirm(action);
      return;
    }
    if (action.effect.kind === 'dispatch') {
      runObjectAction(action.effect, dispatch, action.repeatable);
      return;
    }
    if (action.effect.kind === 'collect') {
      startCollecting(action);
      return;
    }
    if (action.effect.kind === 'select') {
      selectObject(action.effect.selection);
      return;
    }
    if (action.effect.kind === 'turn') {
      sceneController.current?.turnToFace(action.effect.face);
      return;
    }
    switch (action.effect.command) {
      case 'properties':
        if (contextMenu?.selection) selectObject(contextMenu.selection);
        return;
      case 'fit-view':
        sceneController.current?.fitView();
        return;
      case 'iso-view':
        sceneController.current?.setStandardView('iso');
        return;
      case 'toggle-fold':
        sceneController.current?.toggleFold();
        return;
      case 'fit-flat':
        contextMenu?.fitView?.();
        return;
    }
  };
  const toggleLeftPanel = (): void => {
    const next = !leftOpen;
    setDrawerOpenedByPress(false);
    setLeftOpen(next);
    if (next && isolatedPanels) {
      setRightOpen(false);
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  const toggleRightPanel = (): void => {
    const next = !rightOpen;
    setDrawerOpenedByPress(false);
    setRightOpen(next);
    if (next && isolatedPanels) setLeftOpen(false);
    if (!next) {
      setStatementPickActive(false);
      setPickedStatementReference(null);
    }
  };
  /**
   * Escape is one ladder of exit, one rung per press.
   *
   * First an open object menu is closed, then what has been started is cancelled: the choice of
   * a reference for the statement, then an unfinished segment.
   * When there is nothing to cancel, the press returns the workspace to its initial position —
   * the «Выбрать» (Select) tool, the selection cleared and the overview in the left column.
   * Earlier Escape could do only the first half, and it was impossible to leave construction
   * mode without a mouse.
   *
   * Waiting for task data is also a rung: the slot is switched on by an explicit action (the
   * choice of a task type or a click on the slot), and Escape does the same as the visible
   * «Остановить выбор» (Stop choosing) button. A point transfer is cancelled by Escape inside
   * the scene: the gesture lives there, and there is no need to know about it outside — what
   * matters is only not to jump over it.
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (sceneNotes.editing) return;
      if (event.key !== 'Escape') return;
      // An open menu is the top layer and goes first. The keys go back to the drawing:
      // otherwise the next press goes nowhere, and the menu was opened without a mouse.
      if (contextMenu) {
        setContextMenu(null);
        if (contextMenu.source === 'scene') sceneController.current?.focusCanvas();
        return;
      }
      if (statementPickActive || pickedStatementReference) {
        event.preventDefault();
        cancelStatementScenePick();
        return;
      }
      if (collectingActionId) {
        setCollectingActionId(null);
        return;
      }
      if (sketchRelationPick) {
        cancelSketchRelationPick('trigger');
        return;
      }
      if (state.pendingSegmentStart !== null) {
        dispatch({ type: 'cancel-segment' });
        return;
      }
      if (state.pendingSketchLineStart !== null) {
        dispatch({ type: 'cancel-sketch-line' });
        return;
      }
      if (state.pendingSketchAnglePointIds.length > 0) {
        dispatch({ type: 'cancel-sketch-angle' });
        return;
      }
      // A point transfer in progress is also a rung, and the scene itself cancels it: the
      // gesture lives there. What matters here is not to jump over it to leaving the mode.
      if (sceneReport.dragging || state.dragging) return;
      if (state.activeSlot !== null) {
        dispatch({ type: 'set-active-slot', key: null });
        return;
      }
      // In an input field Escape belongs to the field: the platform will not change the tool
      // under the hands of someone typing a coordinate.
      if (isTyping(event.target)) return;
      if (sketchSelections.length > 0) {
        setSketchSelections([]);
        return;
      }
      if (state.mode !== 'select') dispatch({ type: 'set-mode', mode: 'select' });
      setSelectedObjects([]);
      setCollectingActionId(null);
      setHoveredObject(null);
      setFigureRoute('overview');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextMenu,
    cancelStatementScenePick,
    pickedStatementReference,
    sceneReport.dragging,
    sceneNotes.editing,
    collectingActionId,
    state.activeSlot,
    state.dragging,
    state.mode,
    state.pendingSegmentStart,
    state.pendingSketchAnglePointIds.length,
    state.pendingSketchLineStart,
    statementPickActive,
    sketchRelationPick,
    sketchSelections.length,
  ]);

  /**
   * A drawing key stays silent wherever the press belongs to something else: a text field
   * or the statement editor, an open modal, an open object menu, a point drag in progress.
   * One question for all of them at once — otherwise every key would grow its own list of
   * exceptions, and they would diverge on the first key added after that.
   */
  const keyBelongsElsewhere = (target: EventTarget | null): boolean =>
    isTyping(target)
    // A list owns its digits and letters: they are how a row is chosen inside it.
    || target instanceof HTMLSelectElement
    || sceneReport.dragging
    || sceneNotes.editing
    || contextMenu !== null
    || document.querySelector('[aria-modal="true"]') !== null;

  /**
   * Delete and Backspace remove what is selected.
   *
   * The key decides neither what disappears nor what is asked about it: it takes the
   * object's dangerous action — the very one the inspector's red button and the menu's
   * last entry run — so the question comes in the same words. An object without such an
   * action, a face or an edge of the polyhedron, is simply not deleted by the key.
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // One question for both drawings, asked before either of them acts. The sketch
      // branch used to carry a shorter list of its own (a text field and a `<select>`),
      // and so lost the two exceptions that matter most to a destructive key: an open
      // modal and an open object menu. A press that belongs to a dialog must not delete
      // what is selected on the paper behind it.
      if (keyBelongsElsewhere(event.target)) return;
      if (state.centerView === 'sketch' && sketchSelections.length > 0) {
        event.preventDefault();
        if (state.dragging) dispatch({ type: 'sketch-drag-cancel' });
        dispatch({ type: 'remove-sketch-objects', refs: sketchSelections });
        setSketchSelections([]);
        return;
      }
      // A set of objects has no visually distinguished deletion target: every member is
      // drawn with the same selection highlight and the inspector of the set speaks about
      // them together. Deleting only the first here would be a hidden destructive choice.
      if (!selectedObject || secondarySelectedObject) return;
      const removal = objectActions({ state, faces: geometry.faces }, selectedObject)
        .find((action) => action.danger && !action.disabled);
      if (!removal) return;
      event.preventDefault();
      if (removal.confirm) {
        setActionConfirm(removal);
        return;
      }
      runObjectAction(removal.effect, dispatch);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextMenu,
    geometry.faces,
    sceneReport.dragging,
    sceneNotes.editing,
    secondarySelectedObject,
    selectedObject,
    sketchSelections,
    state,
  ]);

  /**
   * The digits are the rail's tools, `F` fits the figure into the frame.
   *
   * The order of the digits is the order of the rail, and it is taken from the rail
   * itself: two lists would diverge on the first rearrangement of the buttons. A key is
   * read by its physical place (`event.code`), so the Russian layout does not get in its
   * way.
   */
  useEffect(() => {
    const toolOrder = toolOrderFor(focusView);
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const insideRelationPicker = event.target instanceof Element
        && event.target.closest('[data-testid="sketch-relation-picker"]') !== null;
      if (keyBelongsElsewhere(event.target) && !(sketchRelationPick && insideRelationPicker)) return;
      const tool = toolOrder.findIndex(
        (_, at) => event.code === `Digit${at + 1}` || event.key === String(at + 1),
      );
      if (tool >= 0) {
        const mode = toolOrder[tool];
        if (mode === 'move' && moveDisabled) return;
        event.preventDefault();
        if (sketchRelationPick) cancelSketchRelationPick('canvas');
        dispatch({ type: 'set-mode', mode });
        return;
      }
      if (event.code === 'KeyF') {
        event.preventDefault();
        sceneController.current?.fitView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, sceneReport.dragging, sceneNotes.editing, focusView, moveDisabled, sketchRelationPick]);

  /**
   * “Solution walkthrough”: prepare the explanation, then give the workspace its shape.
   *
   * The solution is computed here, with the same key and function the render uses, so a task
   * the solver refuses is refused where the teacher pressed (the problem column shows the
   * reason, as for any refusal) and the walkthrough only ever opens over a solution. Entering
   * leaves nothing half done on the drawing — a started request, a waiting field, a chosen
   * object, an open menu — puts the construction column away to its stub (the whole tool rail
   * stays; nothing in the walkthrough is read-only) and remembers whether it was open.
   */
  const openWalkthrough = (): void => {
    if (state.walkthrough !== null) return;
    const prepared = computations.current.explanation(
      explanationKey,
      () => solve(state.taskKind, { ...solveInput, method: state.solutionMethod, route: state.solutionRoute, scale: state.scale }),
      true,
      false,
    );
    if (!prepared?.ok) {
      dispatch({ type: 'solve' });
      return;
    }
    leftOpenBeforeWalkthrough.current = leftOpen;
    setSelectedObjects([]);
    setSketchSelections([]);
    if (sketchRelationUi.current) {
      sketchRelationUi.current.restoreLeftOpen = null;
      sketchRelationUi.current.focusAfterClose = 'none';
    }
    setSketchRelationPick(null);
    setCollectingActionId(null);
    setHoveredObject(null);
    setFigureRoute('overview');
    setContextMenu(null);
    setLeftOpen(false);
    setRightOpen(false);
    setStatementPickActive(false);
    setPickedStatementReference(null);
    dispatch({ type: 'enter-walkthrough', solve: !state.solved });
  };
  // Every way out of the walkthrough — its button, a replaced document, a crash recovery —
  // puts the columns back as they were: the problem column open on a wide shell, the
  // construction column as it stood before. The tool is the teacher's and stays.
  const walkthroughWas = useRef(false);
  useEffect(() => {
    const walking = state.walkthrough !== null;
    if (walkthroughWas.current && !walking) {
      setRightOpen(true);
      setLeftOpen(compactShell ? false : (leftOpenBeforeWalkthrough.current ?? true));
    }
    walkthroughWas.current = walking;
  }, [state.walkthrough, compactShell]);
  const applyDisplayPreset = (flags: ViewportFlags): void => {
    dispatch({ type: 'set-flags', flags });
  };
  if (!hydrated) {
    return <OpeningGate />;
  }
  // Two independent things: what is saved and how far it has got. The decision is in a pure function.
  const saveView = describeSaveState({ local: saveStatus, durability, queued: queuedRevision, documentId: state.documentId, revision: state.revision, namedRevision });
  const onlineShareAvailable = canPublishOnline(cloud.publishShare !== null, cloud.online);
  const onlineShareUnavailableReason = onlineShareAvailable
    ? null
    : !cloud.available
      ? tr("в этой сборке нет облака; нужна веб-версия с входом в аккаунт")
      : auth.status !== 'signed-in'
        ? tr("войдите в аккаунт")
        : !cloud.online
          ? tr("нет сети")
          : tr("публикация снимков сейчас недоступна");
  const shareStatus = incomingShareState.kind === 'idle' || incomingShareState.kind === 'ready'
    ? null
    : incomingShareState;

  const showHelpWelcome = !practice && active && !helpOpen && welcomeEligible && welcomeEntryAllowed && !welcomeDismissed && state.walkthrough === null && !persistenceModal
    && !publicationPreview && !pendingDocument && incomingShareState.kind === 'idle'
    && focusView === 'figure' && figureRoute === 'overview' && !selectedObject
    && !meaningfulWork();
  const startPractice = () => {
    dismissWelcome(); setHelpOpen(false); setPersistenceModal(null);
    onStartPractice?.(documentDisplayTitle(state), meaningfulWork());
  };
  const helpWelcome = showHelpWelcome ? <HelpWelcome onOpen={startPractice}
    onDismiss={() => { dismissWelcome(); requestAnimationFrame(() => helpReturnRef.current?.focus()); }} /> : null;

  return (
    <div ref={appRoot} data-workspace={practice ? 'practice' : 'ordinary'} data-practice-step={practice ? lessonStep : undefined} className="app">
      {contextMenu ? (
        <div
          ref={contextMenuRef}
          className="scene-context-menu"
          role="menu"
          aria-label={tr("Действия с объектом")}
          aria-describedby="scene-context-menu-title"
          style={{ left: menuPlacement?.left ?? contextMenu.x, top: menuPlacement?.top ?? contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
            if (items.length === 0) return;
            event.preventDefault();
            const current = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? items.length - 1
                : event.key === 'ArrowDown'
                  ? (current + 1 + items.length) % items.length
                  : (current - 1 + items.length) % items.length;
            items[next]?.focus();
          }}
        >
          {/* The menu names its object: the menu of vertex B₁ and the menu of vertex A must
              not look alike. The name is the one the inspector and the catalogue use. */}
          <p className="scene-context-menu__title" id="scene-context-menu-title">
            {contextMenu.selection
              ? describeSelection(state.scene, geometry.faces, contextMenu.selection) ?? tr("Объект")
              : sceneMenuTitle(contextMenu.source)}
          </p>
          {(contextMenu.selection
            ? objectMenuActions(
              { state, faces: geometry.faces, hit: contextMenu.hit, projectionBase: standingBase, sceneShown: withFigure },
              contextMenu.selection,
            )
            : sceneMenuActions({
              state,
              source: contextMenu.source,
              foldAvailable,
              folded: sceneReport.folded,
            })
          ).map((action, index, list) => (
            <Fragment key={action.id}>
              {/* Destructive entries stand behind a rule: a hand travelling down the list
                  meets a deletion only after the ordinary actions have run out. Keyboard
                  traversal steps over it — menu entries are found by role="menuitem". */}
              {/* The group of actions over several objects is set off wherever it is
                  drawn, so that «с другим объектом» reads as a group and not as three
                  more entries of the object's own list. */}
              {(list[index - 1]?.separatorAfter
                || (action.several && !list[index - 1]?.several)
                || (action.danger && !list[index - 1]?.danger))
                ? <hr className="scene-context-menu__split" />
                : null}
              {/* A menu entry does not show toggle state: its own label says it —
                  «Убрать вписанную окружность», «Сложить». */}
              <Button
                role="menuitem"
                variant={action.danger ? 'danger' : 'ghost'}
                disabled={action.disabled}
                title={action.hint}
                onClick={() => runMenuAction(action)}
              >
                {action.label}
              </Button>
            </Fragment>
          ))}
        </div>
      ) : null}
      {pendingLanguage ? (
        <ConfirmModal
          title={tr('Сменить язык интерфейса?')}
          undoable={false}
          consequence={tr('Задача откроется на выбранном языке. Временные пометки и открытые шаги решения сбросятся.')}
          confirmLabel={tr('Сменить язык')}
          onConfirm={() => {
            if (workStored || (hydrated && !meaningfulWork())) changeLocale(pendingLanguage);
            setPendingLanguage(null);
          }}
          onClose={() => setPendingLanguage(null)}
        />
      ) : null}
      {actionConfirm ? (
        <ConfirmModal
          title={actionConfirm.confirm?.title ?? ''}
          consequence={actionConfirm.confirm?.consequence ?? ''}
          confirmLabel={actionConfirm.confirm?.confirmLabel ?? tr("Удалить")}
          onConfirm={() => runObjectAction(
            actionConfirm.effect,
            dispatch,
            actionConfirm.repeatable,
          )}
          onClose={() => setActionConfirm(null)}
        />
      ) : null}
      {shareStatus && !replacementBusy ? (
        <IncomingShareStatusModal
          state={shareStatus}
          onRetry={() => {
            if (shareStatus.kind === 'apply-error') {
              acceptingShare.current = true;
              void acceptIncomingShare(
                shareStatus.document,
                shareStatus.title,
                meaningfulWork(),
              );
            } else if ('shareId' in shareStatus && shareStatus.shareId) {
              void openSharedById(shareStatus.shareId);
            }
          }}
          onClear={() => finishIncomingShare()}
        />
      ) : null}
      {pendingDocument && !replacementBusy ? (
        <ReplaceDocumentModal
          kind={pendingDocument.kind}
          incomingTitle={pendingDocument.incomingTitle}
          currentTitle={pendingDocument.currentTitle}
          onConfirm={() => {
            if (pendingDocument.publication) {
              void applyPublication(pendingDocument.publication, true);
            } else if (pendingDocument.kind === 'share') {
              void acceptIncomingShare(
                pendingDocument.document,
                pendingDocument.incomingTitle ?? documentDisplayTitle(pendingDocument.document),
                true,
              );
            }
            else void replaceDocument(pendingDocument.document, pendingDocument.named);
          }}
          onClose={() => {
            if (pendingDocument.kind === 'share') finishIncomingShare();
            else setPendingDocument(null);
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'delete' ? (
        <DeleteSceneModal
          title={persistenceModal.unreadable ? unreadableDraftTitle(persistenceModal.scene) : persistenceModal.scene.title}
          unreadable={persistenceModal.unreadable}
          onConfirm={() => {
            const deleting = persistenceModal.scene;
            const removed = persistenceModal.unreadable
              ? repository.discardUnreadableDraft(deleting.documentId)
              : repository.deleteScene(deleting.documentId);
            void removed.then(async () => {
              if (!persistenceModal.unreadable && deleting.documentId === state.documentId) setNamedRevision(null);
              if (persistenceModal.unreadable) setIncompatibleDraft((shown) => shown?.documentId === deleting.documentId ? null : shown);
              await refreshLibrary();
              cloud.refresh();
            }).catch((error: unknown) => {
              dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr("Не удалось удалить задачу") });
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
          onCurrent={() => downloadJson(toDocumentState(state), documentDisplayTitle(state))}
          onAll={exportArchive}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {publicationPreview && !replacementBusy ? publicationPreview.detail ? (
        <PublicationPreviewModal
          publication={publicationPreview.detail} openError={publicationPreview.error} catalog={catalog} signedIn={auth.status === 'signed-in'} online={cloud.online}
          onSignIn={() => {
            history.replaceState(null, '', `${location.pathname}${location.search}#p=${publicationPreview.id}`);
            publicationRequest.current++;
            setPublicationPreview(null);
            setPersistenceModal({ kind: 'account' });
          }}
          onOpen={() => requestPublication(publicationPreview.detail!)} onClose={closePublicationPreview}
        />
      ) : (
        <Modal title={tr("Задача из задачника")} onClose={closePublicationPreview}>
          <p role={publicationPreview.error ? 'alert' : 'status'}>{publicationPreview.error ?? tr("Загружаем публикацию…")}</p>
          {!publicationPreview.loading && catalog ? <Button onClick={() => void openPublicationPreview(publicationPreview.id)}>{tr("Повторить")}</Button> : null}
        </Modal>
      ) : null}
      {replacementBusy ? <DelayedBusyModal title={tr("Открываем задачу")}>
        <p role="status">{tr("Сохраняем текущую работу и открываем выбранную задачу…")}</p>
      </DelayedBusyModal> : null}
      {persistenceModal?.kind === 'publish' && catalog ? (
        <PublishCatalogModal document={persistenceModal.document} catalog={catalog}
          onClose={() => setPersistenceModal({ kind: 'scenes' })}
          onPublished={() => { setTasksView({ ...initialTasksView(true), section: 'publications' }); setPersistenceModal({ kind: 'scenes' }); }} />
      ) : null}
      {persistenceModal?.kind === 'share' ? (
        <ShareModal
          title={documentDisplayTitle(state)}
          onlineAvailable={onlineShareAvailable}
          onlineUnavailableReason={onlineShareUnavailableReason}
          onCreate={createShareLink}
          onExport={() => downloadJson(toDocumentState(state), documentDisplayTitle(state))}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {classVariantsOpen ? (
        <ClassVariantsModal
          task={classVariantsTask}
          title={documentDisplayTitle(state)}
          stored={state.classVariants}
          onStore={storeClassVariants}
          onClose={() => setClassVariantsOpen(false)}
        />
      ) : null}
      {/* The link from the recovery email: the window opens by itself, with no press at all. */}
      {resetToken ? (
        <PasswordResetModal
          token={resetToken}
          onClose={() => {
            setResetToken(null);
            // The token leaves the address: it is one-time, and there is no need to leave it
            // in the browser history and in bookmarks.
            history.replaceState(null, '', `${location.pathname}${location.search}`);
          }}
        />
      ) : null}
      {/* The link from the registration letter: confirms the address at once, with no press. */}
      {confirmToken ? (
        <RegistrationConfirmModal
          token={confirmToken}
          onClose={() => {
            setConfirmToken(null);
            // Spent or useless: either way it does not belong in history and bookmarks.
            history.replaceState(null, '', `${location.pathname}${location.search}`);
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'account' ? (
        <AccountModal
          auth={cloud.auth}
          catalog={catalog}
          onPublications={() => { setTasksView({ ...initialTasksView(true), section: 'publications' }); setPersistenceModal({ kind: 'scenes' }); }}
          notice={authOutcome}
          cloudStatus={cloud.status}
          online={cloud.online}
          onSync={cloud.refresh}
          listPublishedShares={cloud.listPublishedShares}
          listRejectedOperations={listRejectedOperations}
          retryRejectedOperation={retryRejectedOperation}
          onClose={() => {
            setPersistenceModal(null);
            setAuthOutcome(null);
          }}
        />
      ) : null}

      <div className="app-heading">
      {practice ? <header className="practice-topbar">
        {/* The lesson ends in the collection, and the button it teaches is the button the
            teacher will look for afterwards: same icon, same size, same first place in the
            bar. The window opens on the taskbook, ready to be browsed. */}
        <Button practiceTarget="library" onClick={() => { setTasksView(initialTasksView(false)); setPersistenceModal({ kind: 'scenes' }); }}><Icon kind="library" />{tr("Библиотека")}</Button>
        <div className="practice-topbar__identity"><strong>{tr("Учебный пример")}</strong><span>{tr("Хранится до перезагрузки страницы")}</span></div>
        <Button buttonRef={helpReturnRef} onClick={() => setHelpOpen(true)}>{tr("Справка")}</Button>
        <Button onClick={practice.onReturn}>{tr("Вернуться к работе")}</Button>
      </header> : <Topbar
        appTitle={`${APP_NAME} — ${APP_TAGLINE}`}
        title={state.scene.title}
        placeholder={documentDisplayTitle(state)}
        documentId={state.documentId}
        revision={state.revision}
        stage={saveStatus}
        save={saveView}
        emphasizeSave={meaningfulWork() && (!saveView.namedSaved || saveView.offerSave)}
        canUndo={canUndo(state)} canRedo={canRedo(state)} auth={cloud.auth}
        onTitle={(title) => dispatch({ type: 'set-scene-title', title })}
        onLibrary={() => setPersistenceModal({ kind: 'scenes' })}
        theme={theme} onThemeChange={onThemeChange}
        onNew={startNewTask} onOpenFile={() => fileInputRef.current?.click()} onSave={() => void saveCurrent()}
        onShare={() => setPersistenceModal({ kind: 'share' })}
        onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })}
        onHelp={() => setHelpOpen(true)} helpReturnRef={helpReturnRef}
        onAccount={() => setPersistenceModal({ kind: 'account' })}
        onSaveToFile={() => setPersistenceModal({ kind: 'export' })} onRetry={cloud.refresh}
        languageEnabled={workStored || (hydrated && !meaningfulWork())}
        onLanguageChange={locale => {
          // Reloading is destructive only when the teacher has temporary annotations.
          if ([sceneNotes.history.present, ...sceneNotes.history.past, ...sceneNotes.history.future].some(items => items.length)) setPendingLanguage(locale);
          else changeLocale(locale);
        }}
      />}
      {practice?.originalUnavailable ? <div className="practice-storage" role="status">{tr("Ваша обычная работа не сохранена: хранилище недоступно. Перезагрузка может удалить изменения. Вернитесь к работе и экспортируйте файл через «Поделиться».")}</div> : null}
      </div>
      {publicationSource?.documentId === state.documentId ? (
        <div className="catalog-source" role="status">{tr("Открыта копия задачи «")}{publicationSource.detail.title}{tr("». Автор: ")}{publicationSource.detail.authorName ?? tr("не указан")}.
          <Button variant="ghost" onClick={() => void openPublicationPreview(publicationSource.detail.publicationId)}>{tr("Публикация и обсуждение")}</Button>
        </div>
      ) : null}

      {/*
        The badge at the top speaks about the workspace: a file opened, a scene saved, a
        name taken. A message about a construction that vanished does not come here — its
        place is under the drawing, beside the loss, and so is its «Отменить» button.
      */}
      {state.message && !state.message.undo ? (
        <div className="toast" role="status" aria-live="polite">
          {state.message.text}
        </div>
      ) : null}
      {incompatibleDraft ? (
        <div className="storage-warning storage-warning--actions" role="status" aria-live="polite">
          <span className="storage-warning__text">{tr("Черновик записан более новой версией площадки и здесь не открывается. Он отложен — заберите его файлом. Позже он ждёт в «Библиотеке» → «Восстановление».")}</span>
          <span className="storage-warning__actions">
            <Button onClick={() => downloadJson(incompatibleDraft.payload, unreadableDraftTitle(incompatibleDraft))}>{tr("Выгрузить файл")}</Button>
            <Button variant="ghost" onClick={() => setIncompatibleDraft(null)}>{tr("Скрыть")}</Button>
          </span>
        </div>
      ) : null}
      {cleanStartBoard === state.documentId ? (
        <div className="storage-warning storage-warning--actions storage-warning--note" role="status" aria-live="polite">
          <span className="storage-warning__text">{tr("Доска открыта чистой. Прежняя работа сохранена в «Библиотека» → «Сохранённые задачи» → «Восстановление», оттуда её можно открыть.")}</span>
          <span className="storage-warning__actions">
            <Button onClick={() => {
              setTasksView({ ...initialTasksView(true), mine: 'recovery' });
              setPersistenceModal({ kind: 'scenes' });
            }}>{tr("Открыть «Восстановление»")}</Button>
            <Button variant="ghost" onClick={() => setCleanStartBoard(null)}>{tr("Скрыть")}</Button>
          </span>
        </div>
      ) : null}
      {cloudDraftOffer ? (
        <div className="storage-warning storage-warning--actions storage-warning--note" role="status" aria-live="polite">
          <span className="storage-warning__text">{tr("Черновик изменён на другом устройстве. Открытая работа осталась на месте, а другая версия сохранена в «Библиотека» → «Сохранённые задачи» → «Восстановление».")}</span>
          <span className="storage-warning__actions">
            <Button variant="primary" onClick={() => restoreFromRecovery(cloudDraftOffer.payload, true)}>{tr("Открыть другую версию")}</Button>
            <Button variant="ghost" onClick={() => setCloudDraftOffer(null)}>{tr("Скрыть")}</Button>
          </span>
        </div>
      ) : null}
      {!practice ? <SiteUpdateNotice
        canReload={workStored}
        storageUnavailable={saveStatus === 'unavailable'}
      /> : null}
      {departureFailed ? <div className="storage-warning" role="alert">{tr("Не удалось сохранить работу перед сменой аккаунта. Вернитесь в прежний аккаунт (или выйдите из аккаунта, если работали без входа), чтобы скачать её как файл.")}</div> : null}
      {quotaWarning ? (
        <div className="storage-warning" role="status" aria-live="polite">{tr("Хранилище заполнено примерно на 80%. Экспортируйте важные задачи.")}</div>
      ) : null}

      <main
        className={[
          'workspace',
          practice ? 'workspace--practice' : '',
          practice && (compactShell || lessonTaskColumn) ? 'workspace--practice-row' : '',
          leftOpen ? 'workspace--panel-left' : 'workspace--left-closed',
          rightOpen ? 'workspace--panel-right' : 'workspace--right-closed',
          state.walkthrough !== null ? 'workspace--walkthrough' : '',
          state.walkthrough === 'collapsed' ? 'workspace--walkthrough-collapsed' : '',
        ].join(' ')}
        style={taskPanelWidth.style}
        // How many cues of the shown step the drawings carry: none outside the walkthrough (D-099).
        data-solution-cues={cues.length}
      >
        {/* On a narrow screen the columns become slide-out ones, and this strip opens them.
            On a wide one it is absent: there the columns stand side by side, and «‹» collapses them. */}
        <div className="workspace__tabs">
          <span className="workspace__tabs-label">{tr("Панели")}</span>
          <Button
            buttonRef={leftToggleRef}
            active={leftOpen}
            disabled={Boolean(sketchRelationPick)}
            onClick={toggleLeftPanel}
            ariaExpanded={leftOpen}
            ariaControls="column-figure"
          >{tr("Построение")}</Button>
          {!practice && state.walkthrough === null ? <Button
            buttonRef={rightToggleRef}
            active={rightOpen}
            disabled={Boolean(sketchRelationPick)}
            onClick={toggleRightPanel}
            ariaExpanded={rightOpen}
            ariaControls="column-task"
          >{tr("Задача")}</Button> : null}
        </div>

        {/* On a narrow screen the column stays in the tree and only
            slides past the edge, so its scroll and mounted content survive; closed, it is
            inert, so nobody tabs into what nobody can see. */}
        <aside ref={leftColumnRef} className="column column--left" id="column-figure" inert={!leftOpen}>
          <div className="column__head">
            {sketchPaired ? (
              <Segmented
                value={state.sketchFocus}
                onChange={(focus) => dispatch({ type: 'set-sketch-focus', focus })}
                ariaLabel={tr("Какую панель показывать слева")}
                options={[
                  // Disabled while a plane is being chosen for a line: that «Готово» (Done) button and
                  // the list of clicks live in the sketch inspector, and taking the column away from
                  // the figure in the middle of this choice would leave it without an interface.
                  { value: 'sketch', label: tr("Набросок"), disabled: Boolean(sketchRelationPick) },
                  { value: 'figure', label: tr("Построение"), disabled: Boolean(sketchRelationPick) },
                ]}
              />
            ) : (
              <span>{focusView === 'sketch' ? tr("Набросок") : tr("Построение")}</span>
            )}
            <button
              type="button"
              className="column__collapse hit-target"
              onClick={() => { setDrawerOpenedByPress(false); setLeftOpen(false); }}
              aria-label={focusView === 'sketch' ? tr("Скрыть колонку «Набросок»") : tr("Скрыть колонку «Построение»")}
            >
              <span aria-hidden="true">‹</span>
              <span className="column__collapse-label">{tr("Скрыть")}</span>
            </button>
          </div>
          <div className="column__scroll">
            {focusView === 'sketch' ? (
              <SketchInspector
                sketch={state.scene.sketch}
                selection={sketchSelection}
                selections={sketchSelections}
                onSelect={chooseSketchObject}
                onSelectionsChange={setSketchSelections}
                brand={<AppBrand />}
                onStartRelationPick={startSketchRelationPick}
                onObjectPickerDone={focusSketchCanvas}
                dispatch={dispatch}
              />
            ) : (
              <FigurePanel
                introduction={null}
                taughtAction={lessonTarget}
                taughtTemplate={taughtChoice?.control === 'template' ? taughtChoice.value : undefined}
                state={state}
                resolved={resolved}
                circles={circles}
                polyhedra={polyhedra}
                sections={sections}
                bodies={bodies}
                figureAnalysis={geometry.analysis}
                faces={geometry.faces}
                projectionBase={standingBase}
                sceneShown={withFigure}
                onTurnToFace={(ids) => sceneController.current?.turnToFace(ids)}
                edges={topologyEdges}
                selections={selectedObjects}
                onSelect={(selection) => selectObject(selection)}
                collectingActionId={collectingActionId}
                onCollect={startCollecting}
                onHover={setHoveredObject}
                route={figureRoute}
                onRoute={setFigureRoute}
                dispatch={dispatch}
              />
            )}
          </div>
        </aside>
        <button
          ref={leftStubRef}
          type="button"
          className="column-stub column-stub--left hit-target"
          onClick={() => { setDrawerOpenedByPress(false); setLeftOpen(true); }}
          title={focusView === 'sketch' ? tr("Показать колонку «Набросок»") : tr("Показать колонку «Построение»")}
        >
          {focusView === 'sketch' ? tr("Набросок") : tr("Построение")} ›
        </button>

        <section className="column column--center">
          {/*
            One strip for two questions about the presentation: which drawing is in front of us and
            from which side to look at it. Both concern the centre as a whole, so they stand
            together instead of being scattered over the column and the top panel.
          */}
          {/* The selected tab merges with what is drawn right under it, and under the strip
              there is either a volumetric scene or a white flat drawing — hence the modifier.
              The scene always comes first in the centre, if it is on screen at all, so the
              condition is exactly `withFigure`. */}
          <div ref={drawingHeaderRef} className={`center-tabs${withFigure ? ' center-tabs--over-scene' : ''}`}>
            <div className="center-tabs__views">
              <Segmented
                value={state.centerView}
                onChange={(view) => dispatch({ type: 'set-center-view', view })}
                ariaLabel={tr("Какой чертёж показывать")}
                options={[
                  {
                    value: 'figure',
                    label: tr("Фигура"),
                    title: tr("Только объёмный чертёж"),
                    icon: CENTER_VIEW_ICONS.figure,
                  },
                  {
                    value: 'net',
                    label: tr("Развёртка"),
                    title: tr("Плоская развёртка многогранника"),
                    icon: CENTER_VIEW_ICONS.net,
                  },
                  {
                    value: 'projection',
                    label: tr("Проекция"),
                    title: tr("Выносной чертёж: вид на выбранную грань или из выбранной вершины"),
                    icon: CENTER_VIEW_ICONS.projection,
                  },
                  {
                    value: 'sketch',
                    label: tr("Набросок"),
                    title: tr("Условный чертёж по образцу учебника — не точная геометрия"),
                    icon: CENTER_VIEW_ICONS.sketch,
                  },
                ]}
              />
            </div>

            {/* There is nothing to put beside the figure itself — it has no switch. A sketch has
                one, but only when the document really has a figure: see `pairAvailable` above. */}
            {state.centerView === 'figure' || !pairAvailable ? null : (
              <Switch
                checked={state.withFigure}
                onChange={(value) => dispatch({ type: 'set-with-figure', value })}
                label={tr("фигура рядом")}
                title={tr("Показывать объёмную фигуру рядом с плоским чертежом")}
              />
            )}

            {/* The right side of the header: what concerns the drawing as a whole. Annotations
                and the view list are about the 3D scene, so they stand only while it is on
                screen; in the guided lesson the annotations are not part of the route. */}
            <div className="center-tabs__actions">
              {withFigure && !practice ? (
                <NotesButton
                  className="btn hit-target btn--default btn--sm center-tabs__notes"
                  onClick={() => (sceneNotes.editing ? closeSceneNotes() : sceneController.current?.openNotes())}
                >
                  {sceneNotes.editing ? tr("К фигуре") : <><NotesIcon />{tr("Пометки")}</>}
                </NotesButton>
              ) : null}
              {/* Keyed by the walkthrough: an open list never stays open across entering, folding or leaving it. */}
              <ViewMenu
                key={String(state.walkthrough)}
                withFigure={withFigure}
                flags={state.flags}
                sceneMeasures={state.sceneMeasures}
                labelScale={state.labelScale}
                projection={state.projection}
                stepReveal={state.stepReveal}
                dashedAvailable={geometry.analysis.capabilities.visibility}
                closeRequested={Boolean(practice && lessonStep >= PRACTICE_TASKBOOK)}
                onStandardView={(view) => sceneController.current?.setStandardView(view)}
                onFit={() => sceneController.current?.fitView()}
                onPreset={applyDisplayPreset}
                dispatch={dispatch}
              />
            </div>
          </div>

          <div className="center-body">
            {/* The tool is one for both drawings: on the net points are placed by the same modes
                as on the figure. */}
            <ToolRail
              view={focusView}
              mode={state.mode}
              onModeChange={(mode) => {
                if (sketchRelationPick) cancelSketchRelationPick('none');
                dispatch({ type: 'set-mode', mode });
              }}
              folded={sceneReport.folded}
              onToggleFold={() => sceneController.current?.toggleFold()}
              foldAvailable={foldAvailable}
              moveDisabled={moveDisabled}
              notesToolbar={sceneNotes.editing ? <NotesToolbar session={sceneNotes} controller={sceneNotesController} /> : undefined}
            />

            <div className="center-stage">
          {/* Over the drawing, never in front of a press: the layer is inert. It stays away from
              the notes' own tools, which take that corner, and from a drawer, whose panel already
              shows the step in full. */}
          {stepRemoteShown && readSolution && !sceneNotes.editing ? <StepCaption state={state} solution={readSolution} /> : null}
          <div className={`center-views center-views--${layout}`}>
            {/* Visible only when the centre lacks the width for two drawings at once. */}
            <p className="center-views__note">{tr("Фигура рядом не помещается — она вернётся на широком экране.")}</p>
            {withFigure ? (
              <ScenePanel
                  active={active}
                  drawers={`${leftOpen}|${rightOpen}|${state.walkthrough}|${captionKey}|${rightOpen && taskPanelOverlay ? taskPanelWidth.width : 0}`}
                  panelWidth={rightOpen && !taskPanelOverlay ? taskPanelWidth.width : 0}
                  followDrawers={!drawerOpenedByPress}
                  layout={state.walkthrough ?? 'full'}
                controller={sceneController}
                onReport={setSceneReport}
                notes={sceneNotes}
                onNotesChange={setSceneNotes}
                notesController={sceneNotesController}
                onOpenNotes={(frame) => {
                  dispatch({ type: 'set-mode', mode: 'select' });
                  dispatch({ type: 'set-active-slot', key: null });
                  cancelStatementScenePick();
                  setCollectingActionId(null);
                  setSceneNotes((current) => ({ ...current, frame: current.frame ?? frame, visible: true, editing: true, tool: 'pencil' }));
                }}
                figure={figure}
                foldPlan={foldPlan}
                cues={sceneCues}
                framingCues={framingCues}
                framingSteps={framingSteps}
                revealedCues={revealedCues}
                selection={selection}
                practiceTarget={lessonWait && (lessonWait.kind === 'point' || lessonWait.kind === 'line') ? lessonWait : null}
                allowPracticePick={practice ? (hit) => practicePickAllowed(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId }, hit) : undefined}
                onPracticeMiss={() => { if (practice) setPracticeHint(guidanceMiss(state, lessonStep, lessonWait)); }}
                onStopPracticeCapture={practice && collectingActionId ? () => setCollectingActionId(null) : null}
                selectedObjects={selectedObjects}
                wantedOperands={wantedOperands}
                measure={sceneMeasure}
                flags={state.flags}
                labelScale={state.labelScale}
                projection={state.projection}
                refitToken={state.refitToken}
                mode={state.mode}
                referencePickActive={statementPickActive}
                bodyPickActive={bodyTargetPickActive}
                taskPickActive={taskPickActive}
                planePickActive={planeFieldWaiting}
                draggable={draggable}
                dragAxis={state.dragAxis}
                onDragAxisChange={(axis) => dispatch({ type: 'set-drag-axis', axis })}
                awaitingSegmentEnd={state.mode === 'draw' && state.pendingSegmentStart !== null}
                faceSnap={state.faceSnap}
                onFaceSnapChange={(value) => dispatch({ type: 'set-face-snap', value })}
                dashedAvailable={geometry.analysis.capabilities.visibility}
                scale={state.scale}
                onPickPoint={(id, additive) => {
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'point', pointId: id });
                  } else {
                    if (state.mode === 'select' && state.activeSlot === null) selectObject({ kind: 'point', id }, true, additive);
                    dispatch({ type: 'pick-point', id });
                  }
                }}
                onHoverPoint={setSceneHoverPointId}
                onPickSegment={(ids, at, additive, polyhedronId) => {
                  // A side of a polyhedron on points names the polyhedron, wherever a press is waiting for an object.
                  if (polyhedronId !== undefined && statementPickActive) {
                    pickStatementReference({ kind: 'polyhedron', polyhedronId });
                    return;
                  }
                  if (polyhedronId !== undefined && bodyTargetPickActive && activeSlotSpec) {
                    if (targetTakes(activeSlotSpec.target, 'polyhedron')) {
                      dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: polyhedronId });
                    }
                    return;
                  }
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'line', a: ids[0], b: ids[1] });
                    return;
                  }
                  const segment = segmentBetween(ids);
                  if (state.mode === 'select' && state.activeSlot === null) {
                    // A side of a polyhedron on points is not a line of the scene: the press is on
                    // the polyhedron, which is what the class sees there.
                    if (polyhedronId !== undefined) {
                      selectObject({ kind: 'polyhedron', id: polyhedronId }, true, additive);
                      return;
                    }
                    if (segment) {
                      selectObject({ kind: 'segment', id: segment.id, pointIds: ids }, state.activeSlot === null, additive);
                    } else {
                      const key = canonicalEdgeKey(ids[0], ids[1]);
                      if (topologyEdges.has(key)) selectObject({ kind: 'edge', key, pointIds: ids }, state.activeSlot === null, additive);
                    }
                  }
                  dispatch({ type: 'pick-segment', ids, at, crossings: crossingsOn(ids) });
                }}
                onPickCircle={(id, at, additive) => {
                  if (state.mode === 'points' || state.mode === 'draw') dispatch({ type: 'pick-circle', id, at });
                  else if (!taskPickActive) selectObject({ kind: 'circle', id }, true, additive);
                }}
                onPickSection={(id, additive) => {
                  // A section names a plane, so a plane field takes it; it takes no point and
                  // no other field, and outside a task pick it is selected.
                  if (planeFieldWaiting) dispatch({ type: 'pick-section', id });
                  else if (!taskPickActive) selectObject({ kind: 'section', id }, true, additive);
                }}
                onPickFace={(ids, hit, additive) => {
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'face', refs: [...ids] });
                  } else {
                    if (state.mode === 'select' && state.activeSlot === null) selectObject({ kind: 'face', ids: [...ids] }, true, additive);
                    dispatch({ type: 'pick-face', ids, hit });
                  }
                }}
                onPickBody={(id, hit, additive) => {
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'body', bodyId: id });
                    return;
                  }
                  if (bodyTargetPickActive && activeSlotSpec) {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: id });
                    return;
                  }
                  if (state.mode === 'select') {
                    selectObject({ kind: 'body', id }, true, additive);
                    return;
                  }
                  if (state.mode === 'points' || state.mode === 'draw') {
                    const geometry = bodies.find((body) => body.id === id)?.geometry;
                    const def = geometry ? bodyClickToPointDef(id, geometry, hit.at, undefined, { snap: state.faceSnap }) : null;
                    if (def) dispatch({ type: 'pick-body-surface', def, at: hit.at });
                    else dispatch({ type: 'set-message', message: tr("Точку на этой поверхности нельзя задать точно") });
                  }
                }}
                /*
                  A click that misses says «none of these»: the selection goes and the
                  inspector closes. A miss cancels nothing that was started — a waiting
                  task field, an unfinished segment and statement reference capture all
                  stay: each has its own Escape rung and its own visible button.
                */
                onPickNothing={() => {
                  clearSelectionOnMiss();
                }}
                onContextObject={(selection, hit, x, y) => { if (!practice) openContextMenu('scene', selection, hit, x, y); }}
                segmentStart={state.mode === 'draw' ? state.pendingSegmentStart : null}
                onPreviewFace={previewFace}
                onPreviewCircle={previewCircle}
                onPreviewSegment={previewSegment}
                onPreviewBody={previewBody}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={handleDragEnd}
                onDragCancel={handleDragCancel}
                onFinishSegmentAt={(x, y, z) => dispatch({ type: 'finish-segment-at', x, y, z })}
                onCancelSegment={() => dispatch({ type: 'cancel-segment' })}
                onFlagChange={(key, value) => dispatch({ type: 'set-flag', key, value })}
              />
            ) : null}

            {flatPanel && withFigure && !flatAvailable ? (
              <p className="flat-unavailable" role="status">{flatUnavailableMessage}</p>
            ) : null}

            {flatPanel === 'net' && (flatAvailable || !withFigure) ? (
              <NetPanel
                unfolding={unfolding}
                solidNets={solidNetSheet.nets}
                bodyPoints={netBodyPoints}
                solidWarnings={solidNetSheet.warnings}
                figure={figure}
                mode={state.mode}
                referencePickActive={statementPickActive || bodyTargetPickActive}
                taskPickActive={taskPickActive}
                planePickActive={planeFieldWaiting}
                onPickReference={(reference) => {
                  if (statementPickActive) {
                    pickStatementReference(reference);
                  } else if (bodyTargetPickActive && activeSlotSpec && reference.kind === 'body') {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: reference.bodyId });
                  }
                }}
                selectedObjects={selectedObjects}
                wantedOperands={wantedOperands}
                hoveredObject={hoveredObject}
                focusedPointIds={statementFlatFocus.pointIds}
                focusedLineIds={statementFlatFocus.lineIds}
                focusedFaceIds={statementFlatFocus.faceIds}
                focusedBodyId={statementFlatFocus.bodyId}
                focusFigure={statementFlatFocus.figure}
                onSelectObject={practice ? () => {} : selectFlatObject}
                onPickNothing={clearSelectionOnMiss}
                onContextObject={(selection, x, y, fitView) => { if (!practice) openContextMenu('net', selection, null, x, y, fitView); }}
                showLabels={state.flags.labels}
                showLengths={state.netLengths}
                labelScale={state.labelScale}
                lengthOf={lengthOf}
                onPickFace={(ids, at) => {
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'face', refs: [...ids] });
                    return;
                  }
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPickBody={(id, position) => {
                  const geometry = bodies.find((body) => body.id === id)?.geometry;
                  const placement = geometry
                    ? bodyNetToPointDef(id, geometry, position, { snap: state.faceSnap })
                    : null;
                  if (placement) dispatch({ type: 'pick-body-surface', ...placement });
                }}
                onPickCircle={(id, at) => dispatch({ type: 'pick-circle', id, at: [...at] })}
                onPreviewCircle={previewCircle}
                onPickPoint={(id) => dispatch({ type: 'pick-point', id })}
                onPickSegment={(ids, at) => dispatch({ type: 'pick-segment', ids, at: [...at], crossings: crossingsOn(ids) })}
                onPreviewSegment={(ids, at) => previewSegment(ids, [...at])}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
                onLengthsChange={(value) => dispatch({ type: 'set-net-lengths', value })}
              />
            ) : null}

            {flatPanel === 'projection' && (flatAvailable || !withFigure) ? (
              <ProjectionPanel
                figure={figure}
                projection={projection}
                baseKey={baseKey}
                baseOptions={baseOptions}
                taughtBase={taughtChoice?.control === 'projection-base' ? taughtChoice.value : undefined}
                onBaseChange={(value) => {
                  if (!value.startsWith(STEP_PLANE_KEY)) dispatch({ type: 'set-projection-base', base: parseBaseKey(value) });
                }}
                labels={projectionText}
                styles={flatStyles(figure.segments, [...figure.circles, ...figure.sections, ...figure.bodies])}
                bodyLabels={projectionBodyLabels}
                overlay={projectionOverlay}
                mode={state.mode}
                referencePickActive={statementPickActive || bodyTargetPickActive}
                taskPickActive={taskPickActive}
                planePickActive={planeFieldWaiting}
                onPickReference={(reference) => {
                  if (statementPickActive) {
                    pickStatementReference(reference);
                  } else if (bodyTargetPickActive && activeSlotSpec && reference.kind === 'body') {
                    dispatch({ type: 'set-slot-target', key: activeSlotSpec.key, value: reference.bodyId });
                  }
                }}
                selectedObjects={selectedObjects}
                wantedOperands={wantedOperands}
                onSelectObject={practice ? () => {} : selectFlatObject}
                onPickNothing={clearSelectionOnMiss}
                onContextObject={(selection, x, y, fitView) => { if (!practice) openContextMenu('projection', selection, null, x, y, fitView); }}
                showLabels={state.flags.labels}
                showLengths={state.projectionLengths}
                showHeights={state.projectionHeights}
                labelScale={state.labelScale}
                dashed={state.flags.dashed}
                filled={state.flags.faces}
                lengthOf={lengthOf}
                onLengthsChange={(value) => dispatch({ type: 'set-projection-lengths', value })}
                onHeightsChange={(value) => dispatch({ type: 'set-projection-heights', value })}
                onPickFace={(ids, at) => {
                  if (statementPickActive) {
                    pickStatementReference({ kind: 'face', refs: [...ids] });
                    return;
                  }
                  const corners = cornersOf(ids);
                  if (corners) dispatch({ type: 'pick-face', ids, hit: { corners, at: [...at] } });
                }}
                onPickBody={(id, at) => {
                  if (state.mode !== 'points' && state.mode !== 'draw') return;
                  const geometry = bodies.find((body) => body.id === id)?.geometry;
                  const def = geometry ? bodyClickToPointDef(id, geometry, [...at], undefined, { snap: state.faceSnap }) : null;
                  if (def) dispatch({ type: 'pick-body-surface', def, at: [...at] });
                }}
                onPickCircle={(id, at) => dispatch({ type: 'pick-circle', id, at: [...at] })}
                onPreviewCircle={previewCircle}
                onPickPoint={(id) => dispatch({ type: 'pick-point', id })}
                onPickSegment={(ids, at) => dispatch({ type: 'pick-segment', ids, at: [...at], crossings: crossingsOn(ids) })}
                onPreviewSegment={(ids, at) => previewSegment(ids, [...at])}
                onPreviewFace={(ids, at) => {
                  const corners = cornersOf(ids);
                  return corners ? previewFace(ids, { corners, at: [...at] }) : null;
                }}
              />
            ) : null}

            {flatPanel === 'sketch' ? (
              <SketchPanel
                sketch={state.scene.sketch}
                mode={state.mode}
                selection={sketchSelection}
                selections={sketchSelections}
                onSelect={chooseSketchObject}
                onSelectionsChange={setSketchSelections}
                lineStart={state.mode === 'draw' ? state.pendingSketchLineStart : null}
                drawKind={state.sketchDrawKind}
                onDrawKindChange={(kind) => dispatch({ type: 'set-sketch-draw-kind', kind })}
                anglePicks={state.mode === 'angle' || state.mode === 'pan' ? state.pendingSketchAnglePointIds : []}
                anchorSnap={state.sketchAnchorSnap}
                onAnchorSnapChange={(value) => dispatch({ type: 'set-sketch-anchor-snap', value })}
                gridSnap={state.sketchGridSnap}
                onGridSnapChange={(value) => dispatch({ type: 'set-sketch-grid-snap', value })}
                dragging={state.dragging}
                relationPick={sketchRelationPick}
                onRelationBlobPick={pickSketchRelationBlob}
                onRelationPickFinish={finishSketchRelationPick}
                onRelationPickCancel={() => cancelSketchRelationPick('trigger')}
                onRevealInspector={revealSketchInspector}
                dispatch={dispatch}
              />
            ) : null}
          </div>
            </div>

              {/*
                The only strip that has been given a permanent place under the drawing: it answers
                the question «what is wanted from me now» and changes by the minute.
                Its height is fixed — otherwise a long warning that arrives in the middle of a
                drag would shift the canvas, and the point would slip from under the finger.
              */}
              <div className="center-status">
                {captureRequest && !practice ? (
                  <span className="capture-bar" role="status" aria-live="polite">
                    <span className="capture-bar__copy">
                      <strong>{captureRequest.title}</strong>
                      <span>{captureRequest.message}</span>
                    </span>
                    {captureRequest.progress ? <span className="capture-bar__progress">{captureRequest.progress}</span> : null}
                    {collectingActionId && collecting?.request.atLeast !== undefined
                      && selectedObjects.length >= collecting.request.atLeast ? (
                      <Button size="sm" variant="primary" onClick={finishCollecting}>{tr("Готово")}</Button>
                    ) : null}
                    <Button
                      size="sm"
                      onClick={() => {
                        if (statementPickActive) {
                          cancelStatementScenePick();
                        } else if (collectingActionId) {
                          setCollectingActionId(null);
                        } else {
                          dispatch({ type: 'set-active-slot', key: null });
                        }
                      }}
                    >{tr("Остановить выбор")}</Button>
                  </span>
                ) : (
                <span className="center-status__text" tabIndex={0} aria-label={tr("Подсказка для чертежа")}>
                {removalNotice ? (
                  <span
                    data-testid="removal-notice"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {sceneStatus(removalNotice.label ?? tr("Удалено"), removalNotice.text, 'action')}
                    <span className="sr-only">{tr("Доступно действие «Отменить».")}</span>
                  </span>
                ) : sceneReport.unfolded ? (
                  sceneStatus(tr("Развёртка"), tr("Точки не ставятся; любой режим работы сложит фигуру обратно"), 'action')
                ) : sceneReport.freeze === 'discontinuous' ? (
                  <span data-testid="drag-status">
                    {sceneStatus(tr("Перенос"), tr("Приостановлен: ведите медленнее или поверните сцену"), 'warning')}
                  </span>
                ) : sceneReport.freeze === 'grazing' ? (
                  <span data-testid="drag-status">
                    {sceneStatus(tr("Перенос"), tr("Поверните сцену или смените направление: луч скользит вдоль поверхности"), 'warning')}
                  </span>
                ) : exitOffer ? (
                  <span data-testid="walkthrough-offer">
                    {sceneStatus(tr("Разбор"), <>{tr("Построенное во время разбора осталось на чертеже")}: {lessonChangesInline(exitOffer)}</>, 'action')}
                  </span>
                ) : (
                  practice ? sceneStatus(tr("Знакомство"), tr("Учебный чертёж"), 'action') : status
                )}
                </span>
                )}

                {/* The way back stands beside the reason, not behind the fold of the left
                    column: one movement of the mouse is enough to break the figure and
                    one key is enough to delete a construction, so the answer to «как
                    вернуть» has to be visible where it is said what happened. An
                    interactive whiteboard has no Ctrl+Z, and the undo button in the
                    header is far from the object that has just gone. */}
                {removalNotice ? (
                  <span className="center-status__action">
                    <Button
                      size="sm"
                      onClick={() => dispatch({ type: 'undo' })}
                      title={tr("Отменить последнее изменение (Ctrl+Z)")}
                    >{tr("Отменить")}</Button>
                  </span>
                ) : exitOffer ? (
                  <span className="center-status__action center-status__offer">
                    <Button size="sm" onClick={() => dispatch({ type: 'keep-walkthrough-changes' })}>{tr("Оставить")}</Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        dispatch({ type: 'return-to-walkthrough-start' });
                        dispatch({ type: 'keep-walkthrough-changes' });
                      }}
                      title={tr("Вернуть чертёж таким, каким он был в начале разбора")}
                    >{tr("Убрать")}</Button>
                  </span>
                ) : (figureBroken || (figureWarning && !figureIncomplete))
                  && !sceneReport.unfolded && !sceneReport.freeze && canUndo(state) ? (
                  <span className="center-status__action">
                    <Button
                      size="sm"
                      onClick={() => dispatch({ type: 'undo-figure-edits' })}
                      title={tr("Вернуть фигуру такой, какой она была до правки вершин")}
                    >{tr("Вернуть как было")}</Button>
                  </span>
                ) : null}

                {stepRemoteShown ? (
                  <StepRemote state={state} solution={readSolution} dispatch={dispatch} onExpand={() => dispatch({ type: 'set-walkthrough-view', view: 'card' })} onExit={() => dispatch({ type: 'exit-walkthrough' })} />
                ) : null}
              </div>
          </div>
        </section>

        {practice ? <PracticeGuide state={state} step={lessonStep} wait={lessonWait} active={active} feedback={practiceHint} controls={practice} root={appRoot}
          revealFigure={(open) => { if (open) setLeftOpen(true); else setFigureRoute('overview'); if (compactShell) { if (!lessonTaskColumn) setRightOpen(false); if (!open) setLeftOpen(false); } }}
          revealTask={(open) => { if (!open || state.walkthrough !== null) return; setRightOpen(true); if (compactShell) setLeftOpen(false); }}
          onHelp={(topic) => { if (topic) helpSession.selectTopic(topic); setHelpOpen(true); }} /> : null}
        {!practice || lessonTaskColumn ? <aside ref={rightColumnRef} className={`column column--right${practice ? '' : ' column--tabbed'}`} id="column-task" aria-label={tr("Задача")} inert={!rightOpen || state.walkthrough !== null}>
            <div className="column__head">
              <span>{tr("Задача")}</span>
              <button type="button" className="column__collapse hit-target" onClick={() => {
                setRightOpen(false);
                setStatementPickActive(false);
                setPickedStatementReference(null);
              }} aria-label={tr("Скрыть колонку «Задача»")}>
                <span className="column__collapse-label">{tr("Скрыть")}</span>
                <span aria-hidden="true">›</span>
              </button>
            </div>
            <div className="column__scroll">
              <TaskPanel
                state={state}
                points={points}
                outcome={outcome}
                methodOptions={methodOptions}
                solveBlocked={isSectionTask(state.taskKind) && sectionTarget === FIGURE_TARGET ? sectionBlocked : null}
                faces={geometry.faces}
                resolved={resolved}
                bodies={solveBodies}
                polyhedra={solvePolyhedra}
                sceneHoverPointId={sceneHoverPointId}
                onStatementReferenceFocus={setStatementReference}
                statementPickActive={statementPickActive}
                pickedStatementReference={pickedStatementReference}
                onStartStatementPick={() => {
                  setPickedStatementReference(null);
                  setStatementPickActive(true);
                }}
                onCancelStatementPick={() => {
                  cancelStatementScenePick();
                }}
                onOpenWalkthrough={openWalkthrough}
                onOpenClassVariants={() => setClassVariantsOpen(true)}
                dispatch={dispatch}
              />
            </div>
            {/* Not in the lesson (its panel is the guide's, at a fixed place) and not while
                the panel is closed: a closed drawer is inert, and the strip must not stay a
                press area on the drawing. */}
            {rightOpen && !practice && state.walkthrough === null
              ? <PanelResizeHandle width={taskPanelWidth.width} min={taskPanelWidth.min} max={taskPanelWidth.max} onCommit={taskPanelWidth.commit} />
              : null}
        </aside> : null}
        <button
          ref={rightStubRef}
          type="button"
          className="column-stub column-stub--right hit-target"
          onClick={() => { setDrawerOpenedByPress(false); setRightOpen(true); }}
          title={tr("Показать колонку «Задача»")}
        >{tr("‹ Задача")}</button>
        {cardShown ? (
          <WalkthroughCard
            state={state}
            outcome={outcome}
            solution={readSolution}
            methodOptions={methodOptions}
            ready={taskReady}
            faces={geometry.faces}
            sceneHoverPointId={sceneHoverPointId}
            changes={changes}
            fullscreen={fullscreen}
            onStatementReferenceFocus={setStatementReference}
            // The guided first drawing walks a fixed route and has no step views in it.
            onLookAlong={practice ? undefined : lookAlong}
            onFlatten={practice ? undefined : flatten}
            onMethod={(method) => dispatch({ type: 'set-solution-method', method })}
            onRoute={(route) => dispatch({ type: 'set-solution-route', route })}
            onCollapse={() => dispatch({ type: 'set-walkthrough-view', view: 'collapsed' })}
            onExit={() => dispatch({ type: 'exit-walkthrough' })}
            onReturnToStart={() => dispatch({ type: 'return-to-walkthrough-start' })}
            dispatch={dispatch}
          />
        ) : null}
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
        <TasksModal
          current={toDocumentState(state)}
          currentMeaningful={meaningfulWork()}
          catalog={catalog} signedIn={auth.status === 'signed-in'} online={cloud.online}
          favorites={favorites}
          viewState={tasksView} onViewStateChange={setTasksView}
          loading={libraryLoading} loadError={libraryError} onRetry={() => void refreshLibrary()}
          onSignIn={() => { rememberTaskbookReturn(tasksView?.selectedTask ?? 'publications'); setPersistenceModal({ kind: 'account' }); }}
          onPublish={(document) => setPersistenceModal({ kind: 'publish', document: structuredClone(document) })}
          onOpenPublication={requestPublication}
          onRestore={(document) => restoreFromRecovery(document)}
          currentNamed={namedRevision !== null}
          currentStatus={`${saveView.label} · ${saveView.detail}`}
          scenes={scenes}
          recovery={recovery}
          unreadable={unreadableDrafts}
          deviceDraft={deviceDraft}
          deviceScenes={deviceScenes}
          onClose={() => setPersistenceModal(null)}
          onOpen={(document) => { setPersistenceModal(null); requestDocument(document, true); }}
          onCopy={(document) => void openSaveDialog(document, true, true)}
          onSaveCurrent={() => { setPersistenceModal(null); void saveCurrent(); }}
          onAddDevice={(envelope) => void addDeviceToAccount(envelope)}
          onDelete={(scene) => setPersistenceModal({ kind: 'delete', scene })}
          onDiscardUnreadable={(scene) => setPersistenceModal({ kind: 'delete', scene, unreadable: true })}
          guidance={practice && lessonStep >= PRACTICE_TASKBOOK && lessonStep < PRACTICE_SOLVE ? <PracticeWindowNote step={lessonStep}
            target={tasksView?.selectedTask?.startsWith('builtin:') ? 'library-open' : 'library-list'} /> : undefined}
          onPickTask={(task) => {
            setPersistenceModal(null);
            // The temporary example has no recovery slot to promise, so the guided lesson
            // dispatches `load-library-task` itself instead of going through `requestDocument`.
            if (practice) { setSceneNotes(EMPTY_INK_SESSION); dispatch({ type: 'load-library-task', task }); return; }
            const next = reducer(state, { type: 'load-library-task', task });
            requestDocument(toDocumentState(next));
          }}
          onImport={() => fileInputRef.current?.click()}
          onExport={() => setPersistenceModal({ kind: 'export' })}
        />
      ) : null}
      {helpWelcome}
      {helpOpen ? <HelpModal session={helpSession} onClose={() => setHelpOpen(false)}
        practiceActive={Boolean(practice)} hasPractice={hasPractice}
        onTry={practice ? () => setHelpOpen(false) : startPractice} /> : null}
    </div>
  );
}
