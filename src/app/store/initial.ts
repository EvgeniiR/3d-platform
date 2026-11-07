/** The state of a fresh board. */
import { emptyScene } from '../../model/sceneObjects';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { TEMPLATES, defaultParams, getTemplate } from '../../model/templates';
import type { TaskKind } from '../../solve/types';
import { defaultMethodFor } from '../../solve/methodSupport';
import { DEFAULT_PRESENTATION, createDocumentId } from '../document';
import { PLAIN_SCALE } from '../../math/dimension';
import { createSceneStatement } from '../../tasks/statement';
import { EMPTY_HISTORY } from '../history';
import { NO_FIT_REQUEST } from './framing';
import { defaultModeFor } from './modes';
import { emptySlots } from './slots';
import type { AppState } from './types';

const DEFAULT_TEMPLATE = 'cube';

export function createInitialState(): AppState {
  const template = getTemplate(DEFAULT_TEMPLATE) ?? TEMPLATES[0];
  const params = defaultParams(template);
  const built = sceneFromTemplate(template.id, params);
  const kind: TaskKind = 'angle-lines';
  const initial: AppState = {
    documentId: createDocumentId(),
    revision: 1,
    pristineRevision: 1,
    scene: built.ok ? built.scene : emptyScene(),
    templateId: template.id,
    templateParams: params,
    templateError: built.ok ? null : built.error,
    mode: defaultModeFor(DEFAULT_PRESENTATION.centerView),
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    sketchDrawKind: 'segment',
    pendingSketchAnglePointIds: [],
    taskKind: kind,
    solutionMethod: defaultMethodFor(kind),
    methodDefaulted: true,
    classVariants: null,
    solutionProgress: null,
    slots: emptySlots(kind),
    // A neutral start: only an explicit field action activates drawing capture.
    activeSlot: null,
    statement: { mode: 'plain', text: '', edited: false },
    provenance: { source: 'new', templateId: template.id, libraryTaskId: null },
    libraryTaskId: null,
    solved: false,
    solutionStale: false,
    solutionStaleCause: null,
    revealed: 0,
    revealedStage: 'full',
    activeStepId: null,
    hideAnswer: true,
    followAnswer: false,
    walkthrough: null,
    walkthroughSource: 'solver',
    lessonCheckpoint: null,
    reservedLabels: [],
    stepPlaneId: null,
    faceSnap: true,
    sketchAnchorSnap: true,
    sketchGridSnap: true,
    dragAxis: 'plane',
    presentation: { ...DEFAULT_PRESENTATION, flags: { ...DEFAULT_PRESENTATION.flags, axes: false, grid: false } },
    sketchFocus: 'sketch',
    scale: PLAIN_SCALE,
    refitToken: 0,
    fitRequest: NO_FIT_REQUEST,
    message: null,
    figureEdited: false,
    dragging: false,
    dragTransaction: null,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
    created: null,
  };
  return { ...initial, statement: createSceneStatement(initial) };
}
