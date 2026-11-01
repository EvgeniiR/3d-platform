import { variantSetPayloadSize } from './classVariantDocument';
import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import { changeLocale, type AppLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/** Assembly of the persistent drawing, work panel, shared state and autosave. */

import { createPortal } from 'react-dom';
import {
  practiceAllows,
  practiceListChoice,
  practiceNamedChoice,
  practicePickAllowed,
  practiceStep,
  practiceTargetKey,
  practiceWait,
  PRACTICE_CLEAN,
  PRACTICE_SOLVE,
  PRACTICE_TASKBOOK,
} from './practice';
import { PracticeGuide, type PracticeControls } from '../ui/help/PracticeGuide';
import { guidanceMiss } from '../ui/help/practiceGuidance';
import { PracticeWindowNote } from '../ui/help/ContextualGuidance';
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { displayName } from '../math/format';
import { capabilityError, computeFigure, toSolvePoints, topologyEdgeKeys } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { bodyClickToPointDef, bodyNetToPointDef } from '../model/bodySurface';
import { resolveCircles } from '../model/circles';
import { resolveSections } from '../model/sections';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/resolveScene';
import { applyTheme, readStoredTheme, storeTheme, type Theme } from './theme';
import { labelScaleFactor, type ViewportFlags } from '../scene/view';
import { FIGURE_TARGET, isSectionTask, slotIds } from '../solve/types';
import { HelpWelcome, useHelpWelcome } from '../ui/HelpWelcome';
import { OpeningGate } from '../ui/OpeningGate';
import { PanelResizeHandle } from '../ui/PanelResizeHandle';
import { useHelpSession } from '../ui/help/useHelpSession';
import { FigurePanel, type FigureRoute } from '../ui/figure/FigurePanel';
import { ConfirmModal, HelpModal } from '../ui/Modals';
import { NetPanel } from '../ui/NetPanel';
import { ProjectionPanel } from '../ui/ProjectionPanel';
import { SketchPanel } from '../ui/sketch/SketchPanel';
import { SketchInspector } from '../ui/sketch/SketchInspector';
import { flatStyles } from '../ui/flat';
import { ScenePanel, type SceneController, type SceneReport } from '../ui/ScenePanel';
import { NotesToolbar, type NotesController } from '../ui/SceneInk';
import { EMPTY_INK_SESSION, type InkSession } from '../ui/sceneInk';
import { TaskPanel } from '../ui/TaskPanel';
import { stepProgress } from '../ui/stepProgress';
import { StepCaption, WalkthroughCard } from '../ui/Walkthrough';
import { ToolRail } from '../ui/ToolRail';
import { Button, Segmented, Switch } from '../ui/atoms';
import { canRedo, canUndo, createInitialState, reducer, toDocumentState } from './store';
import { mayShowWelcome } from './welcomeEntry';
import { departScope } from './sessionHandoff';
import { useCatalogBackend } from './useCatalog';
import { useFavorites } from './useFavorites';
import { DocumentDialogs } from './DocumentDialogs';
import { CenterStatus } from './CenterStatus';
import { useStepViewActions } from './workspaceView/useStepViewActions';
import { CenterTabs } from './CenterTabs';
import { ObjectContextMenu } from './ObjectContextMenu';
import { drawingPicks } from './drawingPicks';
import { WorkspaceNotices } from './WorkspaceNotices';
import { useObjectInteraction } from './useObjectInteraction';
import { useSelectionState } from './useSelectionState';
import { useSketchSelection } from './useSketchSelection';
import { useWorkspaceKeys } from './useWorkspaceKeys';
import { isAuthoringField, isQuestionOperandAction } from './workspaceIntent';
import { useShellLayout, type WorkPanelTab } from './useShellLayout';
import { useStatementPick } from './useStatementPick';
import { useUsageTelemetry } from './useUsageTelemetry';
import { useDocumentSession, type AdoptedDocument, type PersistenceModal } from './useDocumentSession';
import { rememberTaskbookReturn, consumeTaskbookReturn } from './taskbookNavigation';
import { TasksModal, initialTasksView, type TasksViewState } from '../ui/TasksModal';
import { describeSaveState } from './saveState';
import { Icon, Topbar } from '../ui/Topbar';
import { readAuthOutcome, readConfirmToken, readResetToken } from '../ui/Account';
import { ClassVariantsModal } from '../ui/ClassVariantsModal';
import { useClassVariantsTask } from '../ui/useClassVariantsTask';
import { documentDisplayTitle } from './displayTitle';
import type { ClassVariantsSet } from './document';
import { accountPersistenceScope, type PersistenceScope } from './repository';
import { useAuth, type AuthState } from '../auth/useAuth';
import { type OperandKind, selectionMeasure } from './selection';
import { describeSelection, runObjectAction, type ObjectActionContext } from './objectActions';
import { collectingAction } from './multiObjectActions';
import { selectionContextStatus } from './contextStatus';
import { solveBodiesOf } from '../tasks/taskSolveInput';
import { useFullscreen } from '../ui/fullscreen';
import { useRenderModel } from './workspaceView/useRenderModel';
import { useSceneInteraction } from './workspaceView/useSceneInteraction';
import { useSolution } from './workspaceView/useSolution';
import { useSolutionExploration } from './useSolutionExploration';
import { useSavedSolutionProgress, type SelectedSolution } from './useSavedSolutionProgress';
import { solutionProgressCompatibility, solutionSourceFingerprint, solutionSourceScene } from './solutionProgress';
import { captureCompletedExplorationIntent, explorationResume } from './explorationIntent';
import { ExplorationCard } from '../ui/exploration/ExplorationCard';
import { ExplorationRemote } from '../ui/exploration/ExplorationRemote';
import { explorationCues, explorationNowText, explorationStepCues } from '../ui/exploration/presentation';
import { StatementView } from '../ui/StatementEditor';
import { SelectionProperties } from '../ui/SelectionProperties';
import { WorkPanelTabs } from '../ui/WorkPanelTabs';
import '../ui/workspaceShell.css';
import { statementParts } from '../tasks/statement';
import { useProjectionModel } from './workspaceView/useProjectionModel';
import { useCues } from './workspaceView/useCues';
import { centerLayout } from './workspaceView/centerLayout';
import { taskFieldWaiting } from './workspaceView/taskField';
import { captureRequestOf, stripStatus } from './workspaceView/statusStrip';
import { useExactDrag } from './useExactDrag';
import { parseBaseKey, STEP_PLANE_KEY } from './workspaceView/projectionView';

/*
 * What the platform calls itself.
 *
 * It used to be “Coordinate-vector method” (the coordinate-vector method): the method is the
 * core of the solver, but not all that is done here. Sections, the net and the offset drawing
 * live by their own geometry, and a lesson starts from the drawing long before coordinates. So
 * the name speaks of the work — drawing and solution — while the method remains what it was:
 * a way to get the answer.
 */
const APP_NAME = tr('Стереометрия: чертёж и решение');
/** Who the platform is for. Only the page's accessible `h1` carries it (see `AppBrand`). */
const APP_TAGLINE = tr('профильная математика, 10–11 класс');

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

export function App(): ReactNode {
  const auth = useAuth();
  const scope =
    auth.status === 'loading' ? null : auth.status === 'signed-in' && auth.user ? accountPersistenceScope(auth.user.uid) : 'device';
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

/** Detached portal hosts retain work and pending persistence without a second active UI. */
function WorkspaceSessions({
  auth,
  scope,
  departureFailed,
}: {
  auth: AuthState;
  scope: PersistenceScope;
  departureFailed: boolean;
}): ReactNode {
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
  return (
    <div ref={mount} className="workspace-session">
      {createPortal(
        <ScopedApp
          auth={auth}
          scope={scope}
          departureFailed={departureFailed}
          active={!active}
          theme={theme}
          onThemeChange={onThemeChange}
          hasPractice={origin !== null}
          onUnavailable={setUnavailable}
          adopted={adopted}
          onStartPractice={(title, meaningful) => {
            setOrigin({ title, meaningful });
            setActive(true);
          }}
        />,
        ordinaryHost,
      )}
      {origin
        ? createPortal(
            <ScopedApp
              key={generation}
              auth={PRACTICE_AUTH}
              scope="device"
              active={active}
              theme={theme}
              onThemeChange={onThemeChange}
              practice={{
                originalTitle: origin.title,
                originalMeaningful: origin.meaningful,
                originalUnavailable: unavailable,
                onReturn: returnToWork,
                onRestart: () => setGeneration((value) => value + 1),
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
                },
              }}
            />,
            practiceHost,
          )
        : null}
    </div>
  );
}

function ScopedApp({
  auth,
  scope,
  departureFailed = false,
  active = true,
  practice,
  onStartPractice,
  hasPractice = false,
  onUnavailable,
  adopted,
  theme,
  onThemeChange,
}: {
  auth: AuthState;
  scope: PersistenceScope;
  departureFailed?: boolean;
  active?: boolean;
  practice?: PracticeControls;
  onStartPractice?: (title: string, meaningful: boolean) => void;
  hasPractice?: boolean;
  onUnavailable?: (value: boolean) => void;
  adopted?: AdoptedDocument | null;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}): ReactNode {
  const appRoot = useRef<HTMLDivElement>(null);
  const [state, rawDispatch] = useReducer(reducer, undefined, () => {
    const initial = createInitialState();
    return practice
      ? {
          ...initial,
          presentation: {
            ...initial.presentation,
            flags: PRACTICE_CLEAN,
            netLengths: false,
            projectionLengths: false,
            projectionHeights: false,
          },
        }
      : initial;
  });
  const catalog = useCatalogBackend(auth.user?.uid ?? null);
  const [explorationOpen, setExplorationOpen] = useState(false);
  const [explorationPreview, setExplorationPreview] = useState<string | null>(null);
  const [explorationCollapsed, setExplorationCollapsed] = useState(false);
  const explorationExpandRef = useRef<HTMLButtonElement>(null);
  const [selectedExploration, setSelectedExploration] = useState<SelectedSolution | null>(null);
  const [argumentRecheck, setArgumentRecheck] = useState<{ source: string; selection: string; attempt: number }>();
  const [solutionDocumentEpoch, setSolutionDocumentEpoch] = useState(0);
  const focusExplorationEntry = useRef(false);
  const [taskbookReturn] = useState(() => (auth.status === 'signed-in' ? consumeTaskbookReturn() : null));
  const [persistenceModal, setPersistenceModal] = useState<PersistenceModal>(() => (taskbookReturn ? { kind: 'scenes' } : null));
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
  useEffect(() => {
    if (practice) setPracticeObserved(lessonStep);
    setPracticeHint(null);
  }, [Boolean(practice), lessonStep, state.pendingSegmentStart]);
  const dispatch: typeof rawDispatch = (action) => {
    if (!practice || practiceAllows(state, lessonStep, action)) rawDispatch(action);
  };
  const session = useDocumentSession({
    scope,
    auth,
    practice: Boolean(practice),
    state,
    dispatch,
    catalog,
    persistenceModal,
    setPersistenceModal,
    adopted,
    onUnavailable,
    onDocumentApplied: (application, document, previousDocumentId) => {
      setSceneNotes(EMPTY_INK_SESSION);
      setExplorationOpen(false);
      setExplorationCollapsed(false);
      setSelectedExploration(null);
      setSolutionDocumentEpoch((epoch) => epoch + 1);
      if (application !== 'replacement') return;
      // Reopening the same library preserves its search. A new working lesson starts
      // from the collection appropriate to that document, rather than an old preview.
      if (document.documentId !== previousDocumentId) setTasksView(undefined);
      setSelectedObjects([]);
      setCollectingActionId(null);
      setContextMenu(null);
    },
  });
  const {
    cloud,
    hydrated,
    welcomeEligible,
    saveStatus,
    durability,
    queuedRevision,
    namedRevision,
    workStored,
    scenes,
    recovery,
    unreadableDrafts,
    deviceDraft,
    deviceScenes,
    libraryLoading,
    libraryError,
    refreshLibrary,
    incomingShareState,
    publicationPreview,
    pendingDocument,
    requestPublication,
    requestDocument,
    restoreFromRecovery,
    meaningfulWork,
    openFile,
    openSaveDialog,
    saveCurrent,
    addDeviceToAccount,
    startNewTask,
  } = session;
  // The taskbook window is what reads the marks, so it is what turns their account
  // exchange on: a lesson that never opens the library asks the account for nothing.
  const favorites = useFavorites(scope, catalog, auth.status === 'signed-in', cloud.online, persistenceModal?.kind === 'scenes');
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
  const [welcomeDismissed, dismissWelcome] = useHelpWelcome();
  // A link or account-return visit has its own purpose, even after its URL is consumed.
  const [welcomeEntryAllowed] = useState(() => mayShowWelcome(location.hash, location.search));
  const [tasksView, setTasksView] = useState<TasksViewState | undefined>(() =>
    taskbookReturn
      ? {
          ...initialTasksView(false),
          section: taskbookReturn === 'publications' ? 'publications' : 'library',
          // A teacher who signed in from a published task returns to the collection it lives in.
          source: taskbookReturn.startsWith('publication:') ? 'community' : 'builtin',
          selectedTask: taskbookReturn === 'publications' ? null : taskbookReturn,
        }
      : undefined,
  );
  useUsageTelemetry({ practice: Boolean(practice), hydrated, revision: state.revision, solved: state.solved });
  /*
   * «Варианты задачи» is drawn here, above the columns, not inside the task column: that column is
   * folded away (and inert) on a narrow window and by its own «Скрыть» button, and a dialog kept in it
   * disappeared with it and came back, unasked, when the column was opened again.
   */
  const [classVariantsOpen, setClassVariantsOpen] = useState(false);
  const variantsDocumentState = useRef(state);
  variantsDocumentState.current = state;
  const storeClassVariants = useCallback(
    (set: ClassVariantsSet | null, options?: { settings?: true }) => {
      const capacity = variantSetPayloadSize(toDocumentState(variantsDocumentState.current), set);
      dispatch({ type: 'set-class-variants', set, ...(options?.settings ? { settings: true as const } : {}) });
      return capacity;
    },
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
  const {
    statementReference,
    setStatementReference,
    statementPickActive,
    setStatementPickActive,
    pickedStatementReference,
    setPickedStatementReference,
    cancelStatementScenePick,
    pickStatementReference,
  } = useStatementPick(state.pendingSegmentPointIds);
  const {
    compactShell,
    isolatedPanels,
    leftOpen,
    setLeftOpen,
    rightOpen,
    setRightOpen,
    panelTab,
    panelOpen,
    openPanel,
    workPanelRef,
    solutionToggleRef,
    taskPanelWidth,
    leftColumnRef,
    rightColumnRef,
    drawingHeaderRef,
    leftToggleRef,
    rightToggleRef,
    rightStubRef,
    showLeftColumn,
    foldColumnsForExplanation,
  } = useShellLayout({
    hydrated,
    explanationActive: state.walkthrough !== null || explorationOpen,
    cancelStatementPick: cancelStatementScenePick,
  });
  useLayoutEffect(() => {
    if (!focusExplorationEntry.current || explorationOpen || state.walkthrough !== null) return;
    if (!rightOpen && !isolatedPanels) return; // The wide problem column is restored in the next commit.
    const target = rightOpen
      ? rightColumnRef.current?.querySelector<HTMLElement>('.exploration-entry')
      : isolatedPanels
        ? rightToggleRef.current
        : rightStubRef.current;
    if (!target || target.closest('[inert]')) return;
    target.focus({ preventScroll: true });
    focusExplorationEntry.current = false;
  }, [explorationOpen, state.walkthrough, rightOpen, isolatedPanels, rightColumnRef, rightToggleRef, rightStubRef]);
  useLayoutEffect(() => {
    if (explorationOpen && explorationCollapsed) explorationExpandRef.current?.focus({ preventScroll: true });
  }, [explorationOpen, explorationCollapsed]);
  const {
    sceneHoverPointId,
    setSceneHoverPointId,
    selectedObjects,
    setSelectedObjects,
    selectedObject,
    collectingActionId,
    setCollectingActionId,
    hoveredObject,
    setHoveredObject,
  } = useSelectionState(state.solved);
  /**
   * What the fixed lesson is waiting for right now.
   *
   * Which press comes next inside a step depends on the tool, on what is chosen and on
   * whether a request over several objects is collecting — the last two are this
   * workspace's own state, so the lesson is asked with them and answers once for
   * everybody: the card words the answer, the panel lights the button it names, the
   * drawing rings the object, and the same answer decides which press the drawing takes.
   */
  useEffect(() => {
    if (state.mode === 'select') return;
    setCollectingActionId(null);
    cancelStatementScenePick();
    if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
  }, [state.mode]);
  const lessonWait = practice ? practiceWait(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId }) : null;
  // An answer to a wrong press belongs to the press, and to nothing after it: the moment
  // the lesson wants something else, the card goes back to saying what that is.
  const lessonTarget = practiceTargetKey(lessonWait);
  useEffect(() => {
    setPracticeHint(null);
  }, [lessonTarget]);
  const {
    sketchSelections,
    setSketchSelections,
    sketchSelection,
    sketchRelationPick,
    abandonSketchRelationPick,
    focusSketchCanvas,
    chooseSketchObject,
    pickSketchRelationBlob,
    startSketchRelationPick,
    cancelSketchRelationPick,
    finishSketchRelationPick,
  } = useSketchSelection({
    sketch: state.scene.sketch,
    centerView: state.presentation.centerView,
    dispatch,
    appRoot,
    compactShell,
    leftOpen,
    setLeftOpen,
  });
  const [figureRoute, setFigureRoute] = useState<FigureRoute>('overview');
  const sceneController = useRef<SceneController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The hash snapshot is read before any async IndexedDB operations: local recovery must not
  // get the chance to overwrite the intent to open an incoming link.
  // Read once at startup, like the incoming publication link: afterwards the address is
  // changed by us, and a repeated read would pick up an already erased token.
  const [resetToken, setResetToken] = useState<string | null>(() => (practice ? null : readResetToken(location.hash)));
  // The same for the registration letter's link; in practice mode neither window opens.
  const [confirmToken, setConfirmToken] = useState<string | null>(() => (practice ? null : readConfirmToken(location.hash)));
  // How the return from the provider ended. Read once and erased from the address at once: the
  // mark describes a transition that took place, not a page, and has no place in a bookmark.
  const [authOutcome, setAuthOutcome] = useState<string | null>(() => (practice ? null : readAuthOutcome(location.search)));

  // A failed sign-in must be visible: the return from the provider by itself looks like
  // «nothing happened», and the teacher presses the same button again with the same outcome.
  useEffect(() => {
    if (!authOutcome) return;
    setPersistenceModal({ kind: 'account' });
    history.replaceState(null, '', `${location.pathname}${location.hash}`);
  }, [authOutcome]);

  const resolved = useMemo(() => resolveScene(state.scene), [state.scene]);
  const geometry = useMemo(() => computeFigure(state.scene, resolved), [state.scene, resolved]);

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
    () =>
      state.presentation.sceneMeasures
        ? (selectionMeasure(selectedObject, geometry.faces, (id) => resolved.byId.get(id)?.position ?? null, state.scale)?.value ?? null)
        : null,
    [geometry.faces, resolved, selectedObject, state.scale, state.presentation.sceneMeasures],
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
  const sections = useMemo(() => resolveSections(state.scene, resolved, geometry.faces), [state.scene, resolved, geometry.faces]);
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

  useEffect(() => {
    if (!state.message || state.message.lasting || state.message.questionCapture !== undefined) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'set-message', message: null }), 4000);
    return () => clearTimeout(timer);
  }, [state.message]);

  const { hidden, figure, unfolding, solidNetSheet, projectionBodyLabels, netBodyPoints, foldPlan } = useRenderModel({
    visibility: state,
    scene: state.scene,
    scale: state.scale,
    resolved,
    geometry,
    polyhedra,
    sections,
    circles,
    bodies,
    theme,
  });

  const { cornersOf, lengthOf, draggable, crossingsOn, segmentBetween, previewFace, previewSegment, previewCircle, previewBody } =
    useSceneInteraction({
      scene: state.scene,
      scale: state.scale,
      mode: state.mode,
      faceSnap: state.faceSnap,
      resolved,
      geometry,
      hidden,
      bodies,
      topologyEdges,
    });

  const {
    onDragStart: handleDragStart,
    onDragMove: handleDragMove,
    onDragCancel: handleDragCancel,
    onDragEnd: handleDragEnd,
  } = useExactDrag(dispatch, state.scene);

  const solutionSource = useMemo(() => {
    const candidate = solutionSourceScene(state, state.solutionProgress?.source);
    return state.solutionProgress?.walkthrough?.selection.kind === 'argument' ||
      solutionProgressCompatibility(state.solutionProgress, state, candidate) === 'ready'
      ? candidate
      : solutionSourceScene(state);
  }, [
    state.scene,
    state.taskKind,
    state.slots,
    state.statement,
    state.walkthrough,
    state.lessonCheckpoint,
    state.solutionProgress?.source,
  ]);
  const compatibleProgress = useMemo(
    () =>
      state.solutionProgress?.walkthrough?.selection.kind === 'argument' ||
      solutionProgressCompatibility(state.solutionProgress, state, solutionSource) === 'ready'
        ? state.solutionProgress
        : null,
    [state.solutionProgress, state.taskKind, state.slots, state.scale, state.statement, solutionSource],
  );
  const ordinaryRecoveryNeeded =
    compatibleProgress?.walkthrough?.selection.kind === 'argument' ||
    (!state.solved && compatibleProgress?.walkthrough?.selection.kind === 'ordinary');
  const resumeExploration = explorationResume(compatibleProgress);
  const {
    outcome,
    methodOptions,
    taskReady,
    solution,
    readSolution,
    changes,
    exitOffer,
    framingCues: solutionFramingCues,
    revealedCues: solutionRevealedCues,
    framingSteps: solutionFramingSteps,
    cues: solutionCues,
    solverRequest,
    explorationRequest,
    argumentResult,
    computedSolution,
    computedDiagnostics,
    prepareExplanation,
    methodsPending,
    selectedMethodUnavailable,
    computationPending,
    computationError,
    solutionNameConflict,
    retryComputation,
    opening,
    walkthroughPrepared,
    finishOpening,
  } = useSolution(
    state,
    dispatch,
    { resolved, geometry, points, bodies, polyhedra },
    selectedExploration,
    (explorationOpen && !ordinaryRecoveryNeeded) ||
      (state.solutionProgress?.walkthrough?.selection.kind === 'exploration' && selectedExploration === null),
    solutionSource,
    solutionDocumentEpoch,
    argumentRecheck,
  );
  const waitForOrdinaryRecovery =
    ordinaryRecoveryNeeded &&
    resumeExploration.status === 'ready' &&
    resumeExploration.intent &&
    'kind' in resumeExploration.intent &&
    !computedSolution;
  const exploration = useSolutionExploration(
    explorationRequest && hydrated && !practice && resumeExploration.status === 'ready' && !waitForOrdinaryRecovery
      ? { ...explorationRequest, constraints: { method: state.solutionMethod } }
      : null,
    explorationOpen,
    () => {
      setExplorationOpen(false);
      setExplorationCollapsed(false);
      setSelectedExploration(null);
    },
    resumeExploration.status === 'ready' ? resumeExploration.intent : undefined,
  );
  useEffect(() => {
    if (!selectedExploration || selectedExploration.key === solverRequest?.key) return;
    setSelectedExploration(null);
    const savedSelection = state.solutionProgress?.walkthrough?.selection;
    const canRestore =
      savedSelection?.kind === 'argument' ||
      (savedSelection?.kind === 'exploration' && solutionProgressCompatibility(state.solutionProgress, state, solutionSource) === 'ready');
    if (!canRestore && state.solved) {
      // A changed unit can keep ordinary reveal intent. A different selected proof cannot
      // inherit it while the ordinary default is being prepared.
      dispatch({ type: 'solve' });
      dispatch({ type: 'set-message', message: tr('Задача изменилась — разбор начнётся заново.') });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExploration, solverRequest?.key]);
  const checkedExplorationCues = useMemo(
    () =>
      explorationOpen && exploration.status === 'supported' && !exploration.restoring ? explorationStepCues(exploration.view, points) : [],
    // Immutable state identity fixes the performed facts. Focusing another open goal cannot refit the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [explorationOpen, exploration.status, exploration.restoring, exploration.view?.state.id, points],
  );
  // The goal and the way being considered are drawn too, but only the performed step frames the camera.
  const shownExplorationCues = useMemo(
    () =>
      explorationOpen && exploration.status === 'supported' && !exploration.restoring
        ? explorationCues(exploration.view, points, explorationPreview)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      explorationOpen,
      exploration.status,
      exploration.restoring,
      exploration.view?.state.id,
      exploration.view?.activeGoal?.id,
      explorationPreview,
      points,
    ],
  );
  const cues = explorationOpen ? shownExplorationCues : solutionCues;
  let explorationHintMessage = tr('Проверяем доступные способы…');
  if (exploration.status === 'unsupported') {
    explorationHintMessage = tr('Для этих данных исследование пока недоступно.');
  } else if (exploration.status === 'cancelled') {
    explorationHintMessage = tr('Проверка остановлена. Выбранный путь можно проверить и продолжить.');
  } else if (exploration.status === 'error' || exploration.rejection) {
    explorationHintMessage = tr('Не удалось продолжить исследование');
  } else if (exploration.restoring) {
    explorationHintMessage = tr('Проверяем сохранённый путь…');
  } else if (exploration.view && explorationNowText(exploration.view)) {
    explorationHintMessage = explorationNowText(exploration.view)!;
  } else if (exploration.view?.status === 'inconclusive') {
    explorationHintMessage = tr('Проверка пока не установила доступный путь для этих данных. Это не означает, что у задачи нет решения.');
  }
  const explorationHint = explorationOpen ? { mode: tr('Исследовать решение'), message: explorationHintMessage } : undefined;
  const framingCues = explorationOpen ? checkedExplorationCues : solutionFramingCues;
  const revealedCues = explorationOpen ? checkedExplorationCues : solutionRevealedCues;
  const framingSteps = useMemo(
    () => (explorationOpen ? [checkedExplorationCues] : solutionFramingSteps),
    [explorationOpen, checkedExplorationCues, solutionFramingSteps],
  );
  const fullscreen = useFullscreen();

  const { drawingBase, projection, projectionText, baseOptions, standingBase, baseKey } = useProjectionModel({
    figure,
    geometry,
    resolved,
    scene: state.scene,
    scale: state.scale,
    savedBase: state.presentation.projectionBase,
    bodies: solveBodies,
    solution,
    stepPlaneId: state.stepPlaneId,
    walkthroughOpen: state.walkthrough !== null,
    revealed: state.revealed,
    dragging: state.dragging,
  });

  const { statementReferenceResolved, statementFlatFocus, projectionOverlay, sceneCues } = useCues({
    state,
    statementReference,
    hoveredObject,
    geometry,
    polyhedra,
    sections,
    circles,
    hidden,
    figure,
    projection,
    drawingBase,
    stepCues: cues,
    practice: Boolean(practice),
    theme,
  });

  const {
    flatPanel,
    pairAvailable,
    withFigure,
    foldAvailable,
    flatAvailable,
    flatUnavailableMessage,
    layout,
    moveDisabled,
    sketchPaired,
    focusView,
  } = centerLayout({
    centerView: state.presentation.centerView,
    withFigurePreference: state.presentation.withFigure,
    sketchFocus: state.sketchFocus,
    scene: state.scene,
    net: {
      hasFaces: unfolding.faces.length > 0,
      hasBodies: solidNetSheet.nets.length > 0,
      warning: unfolding.warning,
      bodyWarning: solidNetSheet.warnings[0],
    },
    projection: { hasFaces: projection.faces.length > 0, hasBodies: projection.bodies.length > 0, warning: projection.warning },
    fold: { hasFaces: foldPlan.unfolding.faces.length > 0, hasCones: foldPlan.cones.length > 0 },
  });

  const { lookAlong, flatten } = useStepViewActions({ state, dispatch, withFigure, sceneController });

  const selection = useMemo(() => {
    const ids = Object.values(state.slots).flatMap(slotIds);
    if (state.pendingSegmentStart) ids.push(state.pendingSegmentStart);
    if (statementReferenceResolved) ids.push(...statementReferenceResolved.pointIds);
    return [...new Set(ids)];
  }, [state.slots, state.pendingSegmentStart, statementReferenceResolved]);

  const { activeSlotSpec, bodyTargetPickActive, taskPickActive, planeFieldWaiting, waitingField } = taskFieldWaiting(state);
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
  const collecting = collectingActionId ? collectingAction(actionContext, collectingActionId, selectedObjects) : null;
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
    () => (wantedOperandsKey === '' ? null : (wantedOperandsKey.split(',') as OperandKind[])),
    [wantedOperandsKey],
  );
  const allSlotsFilled = taskReady;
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
  const removalNotice = state.message?.undo && canUndo(state) && !sceneReport.unfolded && !sceneReport.freeze ? state.message : null;

  const taskPanelHint = (action: string): string => (rightOpen ? `${action} ${tr('в панели «Задача»')}` : tr('«Задача» → {{0}}', [action]));
  // The card and the step remote read only the exact current explanation.
  const cardShown = state.walkthrough !== null;
  const solutionVisible = panelOpen && panelTab === 'solution';
  const stepRemoteShown = state.walkthrough !== null && !solutionVisible;
  const explanationStep = readSolution
    ? stepProgress(
        state,
        readSolution.steps.map((step) => step.id),
      ).focus
    : -1;
  // The step caption stands over the figure's bottom edge, so the automatic frame reserves
  // room for it (`sceneCover`): the key changes when it appears, goes or names another step,
  // whose title may wrap differently.
  const captionIndex =
    stepRemoteShown && readSolution && !sceneNotes.editing ? readSolution.steps.findIndex((step) => step.id === state.activeStepId) : -1;
  const captionKey = captionIndex >= 0 && captionIndex < state.revealed ? captionIndex : '';
  const strip = stripStatus({
    resolveError: resolved.errors[0] ?? null,
    figureInvalid: geometry.analysis.status === 'invalid' ? { message: geometry.analysis.issues[0]?.message } : null,
    templateError: state.templateError ?? null,
    notesEditing: sceneNotes.editing,
    statementPickActive,
    bodyTargetPickActive,
    collecting: collecting ? { title: collecting.request.title, prompt: collecting.request.prompt } : null,
    figureWarning: figureWarning ? { message: figureWarning.message, incomplete: figureIncomplete } : null,
    sketchFocused: focusView === 'sketch',
    withFigure,
    mode: state.mode,
    faceSnap: state.faceSnap,
    dragAxis: state.dragAxis,
    facesShown: state.presentation.flags.faces,
    pendingSegmentStart: state.pendingSegmentStart,
    sketch: {
      relationPick: sketchRelationPick?.kind ?? null,
      pendingLineStart: Boolean(state.pendingSketchLineStart),
      pendingAnglePoints: state.pendingSketchAnglePointIds.length,
      selectionCount: sketchSelections.length,
    },
    waitingField,
    selectionStatus: () => selectionContextStatus(actionContext, selectedObjects, { open: leftOpen, entry: tr('Построение') }),
    task: {
      ready: allSlotsFilled,
      pending: computationPending,
      methodUnavailable: selectedMethodUnavailable,
      solutionReadable: Boolean(readSolution),
    },
    nameOf,
    taskPanelHint,
    bothColumnsOpen: !isolatedPanels && leftOpen && rightOpen,
  });

  const captureRequest = captureRequestOf({
    statementPickActive,
    bodyTargetPickActive,
    activeFieldLabel: activeSlotSpec?.label ?? null,
    collecting: collecting
      ? {
          title: collecting.request.title,
          prompt: collecting.request.prompt,
          total: collecting.request.total,
          atLeast: collecting.request.atLeast,
          chosenCount: selectedObjects.length,
        }
      : null,
    waitingField,
    sceneHasPoints: state.scene.points.length,
    bodies: state.scene.bodies,
    taskKind: state.taskKind,
    nameOf,
  });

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
    showLeftColumn(false);
  };
  const {
    contextMenu,
    setContextMenu,
    contextMenuRef,
    menuPlacement,
    actionConfirm,
    setActionConfirm,
    selectObject,
    selectFlatObject,
    startCollecting,
    finishCollecting,
    nameCollectedObject,
    clearSelectionOnMiss,
    openContextMenu,
    runMenuAction,
  } = useObjectInteraction({
    state,
    dispatch,
    faces: geometry.faces,
    practice: Boolean(practice),
    figureRoute,
    selectedObjects,
    setSelectedObjects,
    setCollectingActionId,
    setHoveredObject,
    setSceneHoverPointId,
    collecting,
    actionContext,
    planeFieldWaiting,
    crossingsOn,
    sceneController,
    showLeftColumn,
    cancelStatementPick: cancelStatementScenePick,
  });
  useWorkspaceKeys({
    active,
    practice: Boolean(practice),
    state,
    dispatch,
    faces: geometry.faces,
    sceneController,
    sceneDragging: sceneReport.dragging,
    notesEditing: sceneNotes.editing,
    tryCloseNotes: () => Boolean(sceneNotesController.current?.run({ kind: 'close' })),
    contextMenuSource: contextMenu?.source ?? null,
    closeContextMenu: () => setContextMenu(null),
    statementPicking: statementPickActive || pickedStatementReference !== null,
    cancelStatementPick: cancelStatementScenePick,
    selectedObjects,
    setSelectedObjects,
    collectingActionId,
    setCollectingActionId,
    setHoveredObject,
    setFigureRoute,
    sketchRelationPicking: sketchRelationPick !== null,
    cancelSketchRelationPick,
    sketchSelections,
    setSketchSelections,
    confirmAction: setActionConfirm,
    focusView,
    moveDisabled,
    saveCurrent,
    saveBlocked: persistenceModal !== null,
  });

  const cancelIncompatibleCapture = (): void => {
    setCollectingActionId(null);
    cancelStatementScenePick();
    if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
  };
  const navigatePanel = (tab: WorkPanelTab): void => {
    if (tab === 'solution') {
      setCollectingActionId(null);
      cancelStatementScenePick();
      if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
    }
    openPanel(tab);
  };
  const problemDispatch = (action: Parameters<typeof dispatch>[0]): void => {
    if (isQuestionOperandAction(action)) {
      setCollectingActionId(null);
      cancelStatementScenePick();
    } else if (action.type !== 'set-message') cancelIncompatibleCapture();
    dispatch(action);
  };

  const inspectNameConflict = (id: string): void => {
    setCollectingActionId(null);
    setSelectedObjects([{ kind: 'point', id }]);
    if (focusView === 'sketch') dispatch({ type: 'set-presentation', key: 'centerView', value: 'figure' });
    showLeftColumn(false);
  };

  /**
   * “Solution walkthrough”: prepare the explanation, then give the workspace its shape.
   *
   * The opening intent waits for the exact task requested, so a task
   * the solver refuses is refused where the teacher pressed (the problem column shows the
   * reason, as for any refusal) and the walkthrough only ever opens over a solution. Entering
   * leaves nothing half done on the drawing — a started request, a waiting field, a chosen
   * object, an open menu — and opens Solution beside the editable drawing.
   */
  const openWalkthrough = (): void => {
    if (savedProgress.restoring) return;
    navigatePanel('solution');
    if (state.walkthrough === null) prepareExplanation();
  };
  const prepareExplanationSurface = (): void => {
    dispatch({ type: 'set-mode', mode: 'select' });
    dispatch({ type: 'set-active-slot', key: null });
    setSelectedObjects([]);
    setSketchSelections([]);
    abandonSketchRelationPick();
    setCollectingActionId(null);
    setHoveredObject(null);
    setContextMenu(null);
    foldColumnsForExplanation();
    cancelStatementScenePick();
  };
  const openExploration = (): void => {
    if (practice || !solverRequest || exploration.status === 'unsupported' || exploration.checking) return;
    prepareExplanationSurface();
    if (state.walkthrough !== null) dispatch({ type: 'exit-walkthrough' });
    setExplorationOpen(true);
    setExplorationCollapsed(false);
    if (exploration.status === 'cancelled') exploration.retry();
  };
  const presentExploration = (): void => {
    if (!solverRequest || !exploration.completion || !exploration.view || exploration.busy || exploration.restoring) return;
    const completion = exploration.completion;
    const intent = captureCompletedExplorationIntent(exploration.view, completion);
    if (!intent) return;
    if (state.solutionProgress?.walkthrough?.selection.kind === 'argument') dispatch({ type: 'automatic-solution-choice' });
    setSelectedExploration({
      kind: 'exploration',
      key: explorationRequest?.key ?? solverRequest.key,
      solution: completion.solution,
      intent,
      evidence: completion.evidence,
    });
    setExplorationOpen(false);
    prepareExplanationSurface();
    dispatch({ type: 'enter-walkthrough', solve: true });
  };
  const classVariantsTask = useClassVariantsTask(
    state,
    selectedExploration?.key === solverRequest?.key ? selectedExploration : null,
    `${state.documentId}:${solutionDocumentEpoch}`,
    solutionSource,
  );
  const savedProgress = useSavedSolutionProgress({
    state,
    dispatch,
    epoch: solutionDocumentEpoch,
    hydrated: hydrated && !practice,
    source: solutionSource,
    request: solverRequest,
    solution: computedSolution,
    diagnostics: computedDiagnostics,
    argumentResult,
    explorationKey: explorationRequest?.key,
    onRecheckArgument: () => {
      const choice = state.solutionProgress?.walkthrough?.selection;
      if (choice?.kind !== 'argument') return;
      setArgumentRecheck((previous) => ({
        source: solutionSourceFingerprint(state, solutionSource),
        selection: argumentSelectionKey(choice.argument),
        attempt: (previous?.attempt ?? 0) + 1,
      }));
    },
    ordinaryError:
      computationError ??
      (ordinaryRecoveryNeeded && selectedMethodUnavailable
        ? tr('Сохранённый разбор изменился. Новый разбор начнётся со скрытыми шагами и ответом.')
        : null),
    onRetryOrdinary: retryComputation,
    exploration,
    explorationOpen,
    selected: selectedExploration,
    onSelected: setSelectedExploration,
    onOpenExploration: () => {
      setExplorationOpen(true);
      setExplorationCollapsed(false);
    },
    onEnterSurface: prepareExplanationSurface,
  });
  useEffect(() => {
    if (!walkthroughPrepared || state.walkthrough !== null) return;
    finishOpening();
    prepareExplanationSurface();
    dispatch({ type: 'enter-walkthrough', solve: !state.solved });
    // Opening is an intent for the exact current computation, not any later task.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkthroughPrepared, state.walkthrough]);
  const applyDisplayPreset = (flags: ViewportFlags): void => {
    dispatch({ type: 'set-presentation', key: 'flags', value: flags });
  };
  if (!hydrated) {
    return <OpeningGate />;
  }
  // Two independent things: what is saved and how far it has got. The decision is in a pure function.
  const saveView = describeSaveState({
    local: saveStatus,
    durability,
    queued: queuedRevision,
    documentId: state.documentId,
    revision: state.revision,
    namedRevision,
  });

  const showHelpWelcome =
    !practice &&
    active &&
    !helpOpen &&
    welcomeEligible &&
    welcomeEntryAllowed &&
    !welcomeDismissed &&
    state.walkthrough === null &&
    !persistenceModal &&
    !publicationPreview &&
    !pendingDocument &&
    incomingShareState.kind === 'idle' &&
    focusView === 'figure' &&
    figureRoute === 'overview' &&
    !selectedObject &&
    !meaningfulWork();
  const startPractice = () => {
    dismissWelcome();
    setHelpOpen(false);
    setPersistenceModal(null);
    onStartPractice?.(documentDisplayTitle(state), meaningfulWork());
  };
  const helpWelcome = showHelpWelcome ? (
    <HelpWelcome
      onOpen={startPractice}
      onDismiss={() => {
        dismissWelcome();
        requestAnimationFrame(() => helpReturnRef.current?.focus());
      }}
    />
  ) : null;

  /*
   * What both flat drawings are told alike. The net and the projection answer a press with the same
   * callbacks, so they are written once; the object is rebuilt on every render because the closures
   * it holds are, and the panels read it live.
   */
  const { scenePicks, flatDrawing } = drawingPicks({
    state,
    dispatch,
    practice: Boolean(practice),
    figure,
    bodies,
    topologyEdges,
    lookups: { cornersOf, lengthOf, crossingsOn, segmentBetween, previewFace, previewSegment, previewCircle },
    selectedObjects,
    wantedOperands,
    selectObject,
    selectFlatObject,
    clearSelectionOnMiss,
    openContextMenu,
    statementPickActive,
    pickStatementReference,
    activeSlotSpec,
    bodyTargetPickActive,
    taskPickActive,
    planeFieldWaiting,
  });

  return (
    <div
      ref={appRoot}
      data-workspace={practice ? 'practice' : 'ordinary'}
      data-practice-step={practice ? lessonStep : undefined}
      className="app"
    >
      {contextMenu ? (
        <ObjectContextMenu
          menu={contextMenu}
          menuRef={contextMenuRef}
          placement={menuPlacement}
          state={state}
          faces={geometry.faces}
          standingBase={standingBase}
          sceneShown={withFigure}
          foldAvailable={foldAvailable}
          folded={sceneReport.folded}
          onRun={runMenuAction}
        />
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
          confirmLabel={actionConfirm.confirm?.confirmLabel ?? tr('Удалить')}
          onConfirm={() => runObjectAction(actionConfirm.effect, dispatch, actionConfirm.repeatable)}
          onClose={() => setActionConfirm(null)}
        />
      ) : null}
      <DocumentDialogs
        session={session}
        state={state}
        dispatch={dispatch}
        auth={auth}
        catalog={catalog}
        persistenceModal={persistenceModal}
        setPersistenceModal={setPersistenceModal}
        setTasksView={setTasksView}
        visit={{
          resetToken,
          confirmToken,
          authOutcome,
          clearResetToken: () => setResetToken(null),
          clearConfirmToken: () => setConfirmToken(null),
          clearAuthOutcome: () => setAuthOutcome(null),
        }}
      />
      {classVariantsOpen ? (
        <ClassVariantsModal
          task={classVariantsTask}
          title={documentDisplayTitle(state)}
          stored={state.classVariants}
          onStore={storeClassVariants}
          onOpenDocument={(document) => {
            setClassVariantsOpen(false);
            requestDocument(document);
          }}
          onClose={() => setClassVariantsOpen(false)}
        />
      ) : null}

      <div className="app-heading">
        {practice ? (
          <header className="practice-topbar">
            {/* The lesson ends in the collection, and the button it teaches is the button the
            teacher will look for afterwards: same icon, same size, same first place in the
            bar. The window opens on the taskbook, ready to be browsed. */}
            <Button
              practiceTarget="library"
              onClick={() => {
                setTasksView(initialTasksView(false));
                setPersistenceModal({ kind: 'scenes' });
              }}
            >
              <Icon kind="library" />
              {tr('Библиотека')}
            </Button>
            <div className="practice-topbar__identity">
              <strong>{tr('Учебный пример')}</strong>
              <span>{tr('Хранится до перезагрузки страницы')}</span>
            </div>
            <Button buttonRef={helpReturnRef} onClick={() => setHelpOpen(true)}>
              {tr('Справка')}
            </Button>
            <Button onClick={practice.onReturn}>{tr('Вернуться к работе')}</Button>
          </header>
        ) : (
          <Topbar
            appTitle={`${APP_NAME} — ${APP_TAGLINE}`}
            title={state.scene.title}
            placeholder={documentDisplayTitle(state)}
            documentId={state.documentId}
            revision={state.revision}
            stage={saveStatus}
            save={saveView}
            emphasizeSave={meaningfulWork() && (!saveView.namedSaved || saveView.offerSave)}
            canUndo={canUndo(state)}
            canRedo={canRedo(state)}
            auth={cloud.auth}
            onTitle={(title) => dispatch({ type: 'set-scene-title', title })}
            onLibrary={() => setPersistenceModal({ kind: 'scenes' })}
            theme={theme}
            onThemeChange={onThemeChange}
            onNew={startNewTask}
            onOpenFile={() => fileInputRef.current?.click()}
            onSave={() => void saveCurrent()}
            onShare={() => setPersistenceModal({ kind: 'share' })}
            onUndo={() => dispatch({ type: 'undo' })}
            onRedo={() => dispatch({ type: 'redo' })}
            onHelp={() => setHelpOpen(true)}
            helpReturnRef={helpReturnRef}
            onAccount={() => setPersistenceModal({ kind: 'account' })}
            onSaveToFile={() => setPersistenceModal({ kind: 'export' })}
            onRetry={cloud.refresh}
            languageEnabled={workStored || (hydrated && !meaningfulWork())}
            onLanguageChange={(locale) => {
              // Reloading is destructive only when the teacher has temporary annotations.
              if ([sceneNotes.history.present, ...sceneNotes.history.past, ...sceneNotes.history.future].some((items) => items.length))
                setPendingLanguage(locale);
              else changeLocale(locale);
            }}
          />
        )}
        {practice?.originalUnavailable ? (
          <div className="practice-storage" role="status">
            {tr(
              'Ваша обычная работа не сохранена: хранилище недоступно. Перезагрузка может удалить изменения. Вернитесь к работе и экспортируйте файл через «Поделиться».',
            )}
          </div>
        ) : null}
      </div>
      <WorkspaceNotices
        solutionProgressNotice={savedProgress.captureNotice}
        session={session}
        state={state}
        practice={Boolean(practice)}
        departureFailed={departureFailed}
        openRecovery={() => {
          setTasksView({ ...initialTasksView(true), mine: 'recovery' });
          setPersistenceModal({ kind: 'scenes' });
        }}
      />

      <main
        className={[
          'workspace',
          practice ? 'workspace--practice' : '',
          practice ? 'workspace--practice-row' : '',
          'workspace--single-panel',
          panelOpen ? 'workspace--work-open' : 'workspace--work-closed',
          compactShell ? 'workspace--work-stacked' : '',
          panelTab === 'solution' ? 'workspace--solution-reading' : '',
          state.walkthrough !== null || explorationOpen ? 'workspace--has-explanation' : '',
        ].join(' ')}
        style={taskPanelWidth.style}
        // How many cues of the shown step the drawings carry: none outside the walkthrough (D-099).
        data-solution-cues={cues.length}
      >
        <aside ref={workPanelRef} className="work-panel" aria-label={tr('Рабочая панель')} inert={!panelOpen}>
          <div className="work-panel__navigation">
            <WorkPanelTabs
              value={panelTab}
              onChange={navigatePanel}
              constructionRef={leftToggleRef}
              problemRef={rightToggleRef}
              solutionRef={solutionToggleRef}
              solutionAvailable={cardShown || explorationOpen || opening || panelTab === 'solution'}
              disabled={Boolean(sketchRelationPick)}
            />
          </div>
          <div
            className="work-panel__body"
            id="work-construction"
            role="tabpanel"
            aria-labelledby="work-tab-construction"
            hidden={!leftOpen}
            inert={!leftOpen}
          >
            <aside ref={leftColumnRef} className="column column--left" id="column-figure" inert={!leftOpen}>
              <div className="column__head construction-panel__head">
                {sketchPaired ? (
                  <Segmented
                    value={state.sketchFocus}
                    onChange={(focus) => dispatch({ type: 'set-sketch-focus', focus })}
                    ariaLabel={tr('Какую панель показывать слева')}
                    options={[
                      // Disabled while a plane is being chosen for a line: that «Готово» (Done) button and
                      // the list of clicks live in the sketch inspector, and taking the column away from
                      // the figure in the middle of this choice would leave it without an interface.
                      { value: 'sketch', label: tr('Набросок'), disabled: Boolean(sketchRelationPick) },
                      { value: 'figure', label: tr('Построение'), disabled: Boolean(sketchRelationPick) },
                    ]}
                  />
                ) : (
                  <span>{focusView === 'sketch' ? tr('Набросок') : tr('Построение')}</span>
                )}
              </div>
              {state.walkthrough !== null || explorationOpen ? (
                <div className="work-panel__step-context" role="status">
                  <strong>
                    {readSolution && explanationStep >= 0
                      ? tr('Шаг {{0}} из {{1}}: {{2}}', [
                          explanationStep + 1,
                          readSolution.steps.length,
                          readSolution.steps[explanationStep].title,
                        ])
                      : (explorationHint?.message ?? tr('Шаги и ответ скрыты'))}
                  </strong>
                  <Button variant="ghost" onClick={() => navigatePanel('solution')}>
                    {tr('Открыть решение')}
                  </Button>
                </div>
              ) : null}
              <div
                className="column__scroll"
                onFocusCapture={(event) => {
                  if (isAuthoringField(event.target)) cancelIncompatibleCapture();
                }}
              >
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
                    dispatch={(action) => {
                      cancelIncompatibleCapture();
                      dispatch(action);
                    }}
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
                    onSelect={(selection) => {
                      setCollectingActionId(null);
                      selectObject(selection, false, false, false);
                    }}
                    collectingActionId={collectingActionId}
                    onCollect={startCollecting}
                    onCollectOperand={nameCollectedObject}
                    onCancelCollect={() => setCollectingActionId(null)}
                    onFinishCollect={finishCollecting}
                    onHover={setHoveredObject}
                    route={figureRoute}
                    onRoute={(route) => {
                      if (route === 'add' || route === 'editor') cancelIncompatibleCapture();
                      setFigureRoute(route);
                    }}
                    dispatch={(action) => {
                      cancelIncompatibleCapture();
                      dispatch(action);
                    }}
                  />
                )}
              </div>
            </aside>
          </div>
          <div
            className="work-panel__body"
            id="work-problem"
            role="tabpanel"
            aria-labelledby="work-tab-problem"
            hidden={!rightOpen}
            inert={!rightOpen}
          >
            {!practice || lessonTaskColumn ? (
              <aside
                ref={rightColumnRef}
                className={`column column--right${practice ? '' : ' column--tabbed'}`}
                id="column-task"
                aria-label={tr('Задача')}
                inert={!rightOpen}
              >
                <div
                  className="column__scroll"
                  onFocusCapture={(event) => {
                    if (isAuthoringField(event.target)) cancelIncompatibleCapture();
                  }}
                >
                  <TaskPanel
                    state={state}
                    classVariantsSource={solutionSource}
                    points={points}
                    outcome={outcome}
                    methodOptions={methodOptions}
                    methodsPending={methodsPending}
                    computationPending={computationPending}
                    computationError={computationError}
                    solutionNameConflict={solutionNameConflict}
                    onInspectNameConflict={inspectNameConflict}
                    onRetryComputation={retryComputation}
                    opening={opening || savedProgress.restoring}
                    progressNotice={savedProgress.notice}
                    progressRestoring={savedProgress.restoring}
                    onRetrySavedProgress={savedProgress.retryable ? savedProgress.retry : undefined}
                    onDiscardSavedProgress={savedProgress.discard}
                    onAutomaticSolution={savedProgress.automatic}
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
                      setCollectingActionId(null);
                      dispatch({ type: 'set-active-slot', key: null });
                      setPickedStatementReference(null);
                      setStatementPickActive(true);
                    }}
                    onCancelStatementPick={() => {
                      cancelStatementScenePick();
                    }}
                    onOpenWalkthrough={openWalkthrough}
                    onOpenExploration={practice ? undefined : openExploration}
                    explorationDisabled={savedProgress.restoring || exploration.checking || exploration.status === 'unsupported'}
                    explorationHint={
                      !taskReady
                        ? undefined
                        : exploration.checking
                          ? tr('Проверяем доступные способы…')
                          : exploration.status === 'unsupported'
                            ? exploration.unsupported === 'method'
                              ? tr('Для исследования выберите геометрический метод.')
                              : tr('Для этих данных исследование пока недоступно.')
                            : tr('Класс выбирает способы, решение записывается по шагам')
                    }
                    onOpenClassVariants={() => setClassVariantsOpen(true)}
                    dispatch={problemDispatch}
                  />
                </div>
              </aside>
            ) : null}
          </div>
          <div
            className="work-panel__body"
            id="work-solution"
            role="tabpanel"
            aria-labelledby="work-tab-solution"
            hidden={!solutionVisible}
            inert={!solutionVisible}
          >
            {explorationOpen ? (
              <ExplorationCard
                scale={labelScaleFactor(state.presentation.labelScale) / labelScaleFactor('normal')}
                collapsed={false}
                onCollapse={() => openPanel('construction')}
                statement={
                  <StatementView
                    parts={statementParts(
                      state,
                      geometry.faces.map((face) => face.ids),
                    )}
                    activePointId={sceneHoverPointId}
                    onFocus={setStatementReference}
                  />
                }
                snapshot={exploration}
                onClose={() => {
                  focusExplorationEntry.current = true;
                  setExplorationOpen(false);
                }}
                onFocus={exploration.focus}
                onChoose={exploration.choose}
                onForced={exploration.forced}
                onStepBack={exploration.stepBack}
                onPreview={setExplorationPreview}
                onBacktrack={exploration.backtrack}
                onComplete={exploration.complete}
                onStopSearch={exploration.stopSearch}
                onResumeSearch={exploration.resumeSearch}
                onCancel={exploration.cancel}
                onRetry={exploration.retry}
                onPresent={presentExploration}
                onResume={exploration.resumePrefix}
              />
            ) : null}
            {cardShown && !explorationOpen ? (
              <WalkthroughCard
                visible={solutionVisible}
                state={state}
                outcome={outcome}
                solution={readSolution}
                methodOptions={methodOptions}
                methodsPending={methodsPending}
                computationPending={computationPending || (savedProgress.restoring && !savedProgress.notice)}
                computationError={savedProgress.notice ?? computationError}
                solutionNameConflict={solutionNameConflict}
                onInspectNameConflict={inspectNameConflict}
                onRetryComputation={savedProgress.retryable ? savedProgress.retry : retryComputation}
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
                onAutomaticSolution={savedProgress.automatic}
                onRoute={(route) => dispatch({ type: 'set-solution-route', route })}
                onCollapse={() => openPanel('construction')}
                onExit={() => dispatch({ type: 'exit-walkthrough' })}
                onReturnToStart={() => dispatch({ type: 'return-to-walkthrough-start' })}
                followBlockedReason={
                  selectedExploration && selectedExploration.key === solverRequest?.key
                    ? tr(
                        'Для выбранного пути автоматическое обновление недоступно. Изменение данных начнёт новый разбор со скрытыми шагами и ответом.',
                      )
                    : undefined
                }
                onReturnToExploration={
                  !practice && state.solutionProgress?.exploration && exploration.view && exploration.status !== 'unsupported'
                    ? openExploration
                    : undefined
                }
                dispatch={dispatch}
              />
            ) : null}
            {!cardShown && !explorationOpen && panelTab === 'solution' ? (
              <section className="work-panel__solution-status" aria-live="polite">
                <h2>{tr('Разбор решения')}</h2>
                <p>
                  {opening || computationPending || methodsPending || savedProgress.restoring
                    ? tr('Готовим решение…')
                    : (computationError ?? savedProgress.notice ?? tr('Вернитесь к задаче, чтобы проверить данные и метод решения.'))}
                </p>
                <Button onClick={() => openPanel('problem')}>{tr('Вернуться к задаче')}</Button>
              </section>
            ) : null}
          </div>
          {!compactShell ? (
            <PanelResizeHandle
              width={taskPanelWidth.width}
              min={taskPanelWidth.min}
              max={taskPanelWidth.max}
              onCommit={taskPanelWidth.commit}
              side="right"
            />
          ) : null}
        </aside>
        <section className="column column--center">
          <div className="center-body">
            {/* The tool is one for both drawings: on the net points are placed by the same modes
                as on the figure. */}

            <div className="center-stage">
              <CenterTabs
                headerRef={drawingHeaderRef}
                state={state}
                dispatch={dispatch}
                practice={Boolean(practice)}
                withFigure={withFigure}
                sceneNotesEditing={sceneNotes.editing}
                onToggleNotes={() => (sceneNotes.editing ? closeSceneNotes() : sceneController.current?.openNotes())}
                dashedAvailable={geometry.analysis.capabilities.visibility}
                closeViewMenu={Boolean(practice && lessonStep >= PRACTICE_TASKBOOK)}
                controller={sceneController}
                onPreset={applyDisplayPreset}
              />
              <div className="drawing-tools">
                {state.presentation.centerView !== 'figure' && pairAvailable ? (
                  <div className="drawing-tools__pair">
                    <Switch
                      checked={state.presentation.withFigure}
                      onChange={(value) => dispatch({ type: 'set-presentation', key: 'withFigure', value })}
                      label={tr('фигура рядом')}
                      title={tr('Показывать объёмную фигуру рядом с плоским чертежом')}
                    />
                  </div>
                ) : null}
                <ToolRail
                  view={focusView}
                  mode={state.mode}
                  onModeChange={(mode) => {
                    if (sketchRelationPick) cancelSketchRelationPick('none');
                    setCollectingActionId(null);
                    cancelStatementScenePick();
                    dispatch({ type: 'set-active-slot', key: null });
                    dispatch({ type: 'set-mode', mode });
                  }}
                  folded={sceneReport.folded}
                  onToggleFold={() => sceneController.current?.toggleFold()}
                  foldAvailable={foldAvailable}
                  moveDisabled={moveDisabled}
                  notesToolbar={sceneNotes.editing ? <NotesToolbar session={sceneNotes} controller={sceneNotesController} /> : undefined}
                />
              </div>

              <div className="drawing-surface">
                {/* Over the drawing, never in front of a press: the layer is inert. It stays away from
                the notes' own tools, which take that corner, and from a drawer, whose panel already
                shows the step in full. */}
                {stepRemoteShown && readSolution && !sceneNotes.editing ? <StepCaption state={state} solution={readSolution} /> : null}
                <div className={`center-views center-views--${layout}`}>
                  {/* Visible only when the centre lacks the width for two drawings at once. */}
                  <p className="center-views__note">{tr('Фигура рядом не помещается — она вернётся на широком экране.')}</p>
                  {withFigure ? (
                    <ScenePanel
                      active={active}
                      drawers={`${panelOpen}|${panelTab === 'solution'}|${captionKey}|${taskPanelWidth.width}`}
                      panelWidth={panelOpen && !compactShell ? taskPanelWidth.width : 0}
                      followDrawers={!captureRequest && !state.dragging && !sceneReport.dragging}
                      layout={solutionVisible && (explorationOpen || state.walkthrough !== null) ? 'card' : 'full'}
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
                        setSceneNotes((current) => ({
                          ...current,
                          frame: current.frame ?? frame,
                          visible: true,
                          editing: true,
                          tool: 'pencil',
                        }));
                      }}
                      figure={figure}
                      foldPlan={foldPlan}
                      cues={sceneCues}
                      stepCues={cues}
                      framingCues={framingCues}
                      framingSteps={framingSteps}
                      revealedCues={revealedCues}
                      selection={selection}
                      practiceTarget={lessonWait && (lessonWait.kind === 'point' || lessonWait.kind === 'line') ? lessonWait : null}
                      allowPracticePick={
                        practice
                          ? (hit) =>
                              practicePickAllowed(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId }, hit)
                          : undefined
                      }
                      onPracticeMiss={() => {
                        if (practice) setPracticeHint(guidanceMiss(state, lessonStep, lessonWait));
                      }}
                      onStopPracticeCapture={practice && collectingActionId ? () => setCollectingActionId(null) : null}
                      selectedObjects={selectedObjects}
                      wantedOperands={wantedOperands}
                      measure={sceneMeasure}
                      flags={state.presentation.flags}
                      labelScale={state.presentation.labelScale}
                      projection={state.presentation.projection}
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
                      {...scenePicks}
                      onHoverPoint={setSceneHoverPointId}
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
                    <p className="flat-unavailable" role="status">
                      {flatUnavailableMessage}
                    </p>
                  ) : null}

                  {flatPanel === 'net' && (flatAvailable || !withFigure) ? (
                    <NetPanel
                      {...flatDrawing}
                      unfolding={unfolding}
                      solidNets={solidNetSheet.nets}
                      bodyPoints={netBodyPoints}
                      solidWarnings={solidNetSheet.warnings}
                      hoveredObject={hoveredObject}
                      focusedPointIds={statementFlatFocus.pointIds}
                      focusedLineIds={statementFlatFocus.lineIds}
                      focusedFaceIds={statementFlatFocus.faceIds}
                      focusedBodyId={statementFlatFocus.bodyId}
                      focusFigure={statementFlatFocus.figure}
                      showLengths={state.presentation.netLengths}
                      onPickBody={(id, position) => {
                        const geometry = bodies.find((body) => body.id === id)?.geometry;
                        const placement = geometry ? bodyNetToPointDef(id, geometry, position, { snap: state.faceSnap }) : null;
                        if (placement) dispatch({ type: 'pick-body-surface', ...placement });
                      }}
                      onLengthsChange={(value) => dispatch({ type: 'set-presentation', key: 'netLengths', value: value })}
                    />
                  ) : null}

                  {flatPanel === 'projection' && (flatAvailable || !withFigure) ? (
                    <ProjectionPanel
                      {...flatDrawing}
                      projection={projection}
                      baseKey={baseKey}
                      baseOptions={baseOptions}
                      taughtBase={taughtChoice?.control === 'projection-base' ? taughtChoice.value : undefined}
                      onBaseChange={(value) => {
                        if (!value.startsWith(STEP_PLANE_KEY))
                          dispatch({ type: 'set-presentation', key: 'projectionBase', value: parseBaseKey(value) });
                      }}
                      labels={projectionText}
                      styles={flatStyles(figure.segments, [...figure.circles, ...figure.sections, ...figure.bodies])}
                      bodyLabels={projectionBodyLabels}
                      overlay={projectionOverlay}
                      showLengths={state.presentation.projectionLengths}
                      showHeights={state.presentation.projectionHeights}
                      dashed={state.presentation.flags.dashed}
                      filled={state.presentation.flags.faces}
                      onLengthsChange={(value) => dispatch({ type: 'set-presentation', key: 'projectionLengths', value: value })}
                      onHeightsChange={(value) => dispatch({ type: 'set-presentation', key: 'projectionHeights', value: value })}
                      onPickBody={(id, at) => {
                        if (state.mode !== 'points' && state.mode !== 'draw') return;
                        const geometry = bodies.find((body) => body.id === id)?.geometry;
                        const def = geometry ? bodyClickToPointDef(id, geometry, [...at], undefined, { snap: state.faceSnap }) : null;
                        if (def) dispatch({ type: 'pick-body-surface', def, at: [...at] });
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
            </div>

            {/*
                The only strip that has been given a permanent place under the drawing: it answers
                the question «what is wanted from me now» and changes by the minute.
                Its height is fixed — otherwise a long warning that arrives in the middle of a
                drag would shift the canvas, and the point would slip from under the finger.
              */}
            <CenterStatus
              selectionAction={
                <SelectionProperties
                  selectedLabel={
                    focusView === 'sketch'
                      ? sketchSelection
                        ? tr('Выбранный объект наброска')
                        : null
                      : selectedObjects.length > 1
                        ? tr('Выбрано объектов: {{0}}', [selectedObjects.length])
                        : selectedObject
                          ? describeSelection(state.scene, geometry.faces, selectedObject, state)
                          : null
                  }
                  onInspect={() => (focusView === 'sketch' ? revealSketchInspector() : openPanel('construction'))}
                />
              }
              remoteVisible={stepRemoteShown}
              onOpenSolution={() => navigatePanel('solution')}
              explanationHint={explorationHint}
              explanationRemote={
                explorationOpen && !solutionVisible ? (
                  <ExplorationRemote
                    view={exploration.view}
                    expandRef={explorationExpandRef}
                    onExpand={() => navigatePanel('solution')}
                    onClose={() => {
                      focusExplorationEntry.current = true;
                      setExplorationOpen(false);
                    }}
                  />
                ) : undefined
              }
              state={state}
              dispatch={dispatch}
              practice={Boolean(practice)}
              strip={strip}
              captureRequest={captureRequest}
              readSolution={readSolution}
              sceneReport={sceneReport}
              removalNotice={removalNotice}
              exitOffer={exitOffer}
              canRepairFigure={
                (figureBroken || (figureWarning !== null && !figureIncomplete)) &&
                !sceneReport.unfolded &&
                !sceneReport.freeze &&
                canUndo(state)
              }
              collectingAtLeast={collecting?.request.atLeast}
              collectedCount={selectedObjects.length}
              collecting={Boolean(collectingActionId)}
              onFinishCollecting={finishCollecting}
              onStopCapture={() => {
                if (statementPickActive) {
                  cancelStatementScenePick();
                } else if (collectingActionId) {
                  setCollectingActionId(null);
                } else {
                  dispatch({ type: 'set-active-slot', key: null });
                }
              }}
            />
          </div>
        </section>

        {practice ? (
          <PracticeGuide
            state={state}
            step={lessonStep}
            wait={lessonWait}
            active={active}
            feedback={practiceHint}
            namedChoice={practiceNamedChoice(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId })}
            onChooseNamed={() => {
              const choice = practiceNamedChoice(state, lessonStep, { chosen: selectedObjects, collecting: collectingActionId });
              if (choice) selectObject(choice.selection);
            }}
            controls={practice}
            root={appRoot}
            revealFigure={(open) => {
              if (open) setLeftOpen(true);
              else setFigureRoute('overview');
              if (compactShell) {
                if (!lessonTaskColumn) setRightOpen(false);
                if (!open) setLeftOpen(false);
              }
            }}
            revealTask={(open) => {
              if (!open || state.walkthrough !== null || explorationOpen) return;
              openPanel('problem');
            }}
            onHelp={(topic) => {
              if (topic) helpSession.selectTopic(topic);
              setHelpOpen(true);
            }}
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
          catalog={catalog}
          signedIn={auth.status === 'signed-in'}
          online={cloud.online}
          favorites={favorites}
          viewState={tasksView}
          onViewStateChange={setTasksView}
          loading={libraryLoading}
          loadError={libraryError}
          onRetry={() => void refreshLibrary()}
          onSignIn={() => {
            rememberTaskbookReturn(tasksView?.selectedTask ?? 'publications');
            setPersistenceModal({ kind: 'account' });
          }}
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
          onOpen={(document) => {
            setPersistenceModal(null);
            requestDocument(document, true);
          }}
          onCopy={(document) => void openSaveDialog(document, true, true)}
          onSaveCurrent={() => {
            setPersistenceModal(null);
            void saveCurrent();
          }}
          onAddDevice={(envelope) => void addDeviceToAccount(envelope)}
          onDelete={(scene) => setPersistenceModal({ kind: 'delete', scene })}
          onDiscardUnreadable={(scene) => setPersistenceModal({ kind: 'delete', scene, unreadable: true })}
          guidance={
            practice && lessonStep >= PRACTICE_TASKBOOK && lessonStep < PRACTICE_SOLVE ? (
              <PracticeWindowNote
                step={lessonStep}
                target={tasksView?.selectedTask?.startsWith('builtin:') ? 'library-open' : 'library-list'}
              />
            ) : undefined
          }
          onPickTask={(task) => {
            setPersistenceModal(null);
            // The temporary example has no recovery slot to promise, so the guided lesson
            // dispatches `load-library-task` itself instead of going through `requestDocument`.
            if (practice) {
              setSceneNotes(EMPTY_INK_SESSION);
              dispatch({ type: 'load-library-task', task });
              return;
            }
            const next = reducer(state, { type: 'load-library-task', task });
            requestDocument(toDocumentState(next));
          }}
          onNew={() => {
            setPersistenceModal(null);
            startNewTask();
          }}
          onImport={() => fileInputRef.current?.click()}
          onExport={() => setPersistenceModal({ kind: 'export' })}
        />
      ) : null}
      {helpWelcome}
      {helpOpen ? (
        <HelpModal
          session={helpSession}
          onClose={() => setHelpOpen(false)}
          practiceActive={Boolean(practice)}
          hasPractice={hasPractice}
          onTry={practice ? () => setHelpOpen(false) : startPractice}
        />
      ) : null}
    </div>
  );
}
