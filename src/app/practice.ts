import { tr } from '../i18n/messages';
/**
 * The route of the fixed introduction, and the gate that keeps it on that route.
 *
 * The lesson is one school construction rather than a tour of the buttons. On a
 * rectangular box a teacher draws the diagonal AB₁ of a side face, marks the midpoint M
 * of the edge BB₁ and joins A to M. The figure is then laid out flat and folded back, so
 * that both drawn segments are seen travelling with their faces. Back on the folded box the
 * teacher finds where AM meets the line of the edge A₁B₁ — the trace of the cutting plane
 * on the plane of the top face, which lies outside the figure and is reached by continuing
 * both lines — draws D₁N, the trace line itself, and builds the section AMD₁, whose top
 * side then lies on that very line, from D₁ to the edge B₁C₁ it crosses. That is the school
 * construction in the order a teacher performs it at the board, with nothing claimed that
 * the drawing does not show. Then the same figure is looked at on the net — where the
 * sides of the section are visible on the faces — and on the orthographic drawing, from a
 * vertex, where two of them fall together, and perpendicular to a face, where the whole
 * box flattens into it. It is dressed for a class, and the lesson closes in the taskbook
 * and in the solution walkthrough of the exercise taken from it.
 *
 * Every milestone is a state of the actual document, read back here; nothing advances on
 * a timer, an acknowledgement or a camera move. The objects the lesson names are written
 * once, at the top, because the copy, the cue on the drawing and this gate must not come
 * to mean different objects.
 */

import { sameProjectionBase } from '../geometry/project';
import { displayName } from '../math/format';
import { sameDefinition } from '../model/definitions';
import { faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { canonicalEdgeKey, findPointByDefinition, nextAuxName, sectionOnPlane } from '../model/sceneObjects';
import type { ScenePoint, SceneSection, Segment } from '../model/types';
import type { ViewportFlags } from '../scene/view';
import { usedPointNames } from './pointNames';
import { edgeLine, lineNaming } from './segmentNames';
import { isLineSelection, type SceneObjectSelection } from './selection';
import type { Action, AppState } from './store';

export const PRACTICE_CLEAN: ViewportFlags = {
  labels: true,
  coords: false,
  dashed: true,
  faces: true,
  axes: false,
  grid: false,
  unitVectors: false,
  axisNumbers: false,
};
export const PRACTICE_DEFAULT: ViewportFlags = {
  labels: true,
  coords: false,
  dashed: true,
  faces: true,
  axes: true,
  grid: true,
  unitVectors: false,
  axisNumbers: false,
};
export const PRACTICE_WIREFRAME: ViewportFlags = {
  labels: true,
  coords: false,
  dashed: true,
  faces: false,
  axes: false,
  grid: false,
  unitVectors: false,
  axisNumbers: false,
};
/** How many milestones the fixed lesson has; reaching the last one finishes it. */
export const PRACTICE_STEPS = 22;
/** First step after the construction of the section. */
export const PRACTICE_SECTION_BUILT = 10;
/** First step of the chapter where the taskbook window rather than the board answers. */
export const PRACTICE_TASKBOOK = 17;
/** First step of the closing chapter, where the task's own column answers. */
export const PRACTICE_SOLVE = 19;
/** The first solution step is visible and the answer can be opened. */
export const PRACTICE_FIRST_STEP_REVEALED = PRACTICE_SOLVE + 2;

/** The diagonal of the side face: the first thing the teacher draws. */
const DIAGONAL: readonly [string, string] = ['A', 'B1'];
/** The edge whose midpoint the section is made to pass through. */
const MIDPOINT_EDGE: readonly [string, string] = ['B', 'B1'];
/** The edge whose line the cut meets outside the figure. */
const TRACE_EDGE: readonly [string, string] = ['A1', 'B1'];
/** The vertex that completes the cutting plane, and the end the trace line starts from. */
const SECTION_POINT = 'D1';
/** The face the drawing is finally looked at from: the one the diagonal and the cut lie in. */
const VIEW_FACE: readonly string[] = ['A', 'B', 'B1', 'A1'];
/** The end both drawn segments start from. */
const CUT_START = 'A';

const samePair = (a: string, b: string, c: string, d: string): boolean => (a === c && b === d) || (a === d && b === c);
const sameFlags = (a: ViewportFlags, b: ViewportFlags) =>
  Object.keys(b).every((key) => a[key as keyof ViewportFlags] === b[key as keyof ViewportFlags]);
const segmentBetween = (state: AppState, a: string, b: string): Segment | undefined =>
  state.scene.segments.find((segment) => samePair(segment.a, segment.b, a, b));

export function practiceDiagonal(state: AppState): Segment | undefined {
  return segmentBetween(state, DIAGONAL[0], DIAGONAL[1]);
}
/** The midpoint of BB₁, by the definition “Add midpoint” writes. */
export function practiceMidpoint(state: AppState): ScenePoint | null {
  return findPointByDefinition(state.scene, { kind: 'midpoint', a: MIDPOINT_EDGE[0], b: MIDPOINT_EDGE[1] });
}
/** The cut AM: the first side of the section to come. */
export function practiceCut(state: AppState): Segment | undefined {
  const midpoint = practiceMidpoint(state);
  return midpoint ? segmentBetween(state, CUT_START, midpoint.id) : undefined;
}
/** Where the cut meets the line of the edge A₁B₁ — on both continuations, outside the figure. */
export function practiceTrace(state: AppState): ScenePoint | null {
  const midpoint = practiceMidpoint(state);
  if (!midpoint) return null;
  return findPointByDefinition(state.scene, {
    kind: 'cross-lines',
    a: CUT_START,
    b: midpoint.id,
    c: TRACE_EDGE[0],
    d: TRACE_EDGE[1],
  });
}
/** The trace line D₁N: the line the cutting plane leaves on the plane of the top face. */
export function practiceTraceLine(state: AppState): Segment | undefined {
  const trace = practiceTrace(state);
  return trace ? segmentBetween(state, SECTION_POINT, trace.id) : undefined;
}
/** The section through A, M and D₁. */
export function practiceSection(state: AppState): SceneSection | undefined {
  const midpoint = practiceMidpoint(state);
  if (!midpoint) return undefined;
  return sectionOnPlane(state.scene, [CUT_START, midpoint.id, SECTION_POINT]) ?? undefined;
}

/**
 * What the lesson's own objects are called on the drawing: the two letters, the cut in the
 * accusative ready to follow “press”, and the face the last drawing is built from —
 * under the one traversal the whole platform names that face by.
 */
export interface PracticeNames {
  midpoint: string;
  trace: string;
  cut: string;
  face: string;
}

/**
 * The letters the lesson's two built points carry.
 *
 * The platform names an auxiliary point itself, and the copy speaks about those points
 * before they exist — “will place point N” is said while the request is still collecting. So
 * a name that is already on the drawing is read from the drawing, and a name that is not
 * yet there is asked of the very function that will choose it, against a scene that
 * already holds the point before it. A lesson promising a letter the drawing then failed
 * to show would teach a teacher to distrust the drawing.
 */
export function practiceNames(state: AppState): PracticeNames {
  const midpoint = practiceMidpoint(state);
  const trace = practiceTrace(state);
  const used = usedPointNames(state);
  const midpointName = displayName(midpoint ? pointName(state.scene, midpoint.id) : nextAuxName(used));
  // The cut is called what the interface calls it, and that changes under the teacher's
  // hands: continuing it to the trace turns “segment AM” into “line AM”, and the step
  // that asks them to press it again may not go on using the old word.
  const drawn = practiceCut(state);
  const named = drawn ? lineNaming(state.scene, drawn) : null;
  return {
    midpoint: midpointName,
    trace: displayName(trace ? pointName(state.scene, trace.id) : nextAuxName(new Set([...used, midpointName]))),
    cut: named ? `${named.noun.it} ${named.name}` : tr('отрезок A{{0}}', [midpointName]),
    face: faceName(state.scene, VIEW_FACE),
  };
}

/**
 * The two facts the document cannot report about itself.
 *
 * An open window and an unfolded figure are states of the interface — one belongs to a
 * dialog, the other to the spatial viewport — so the workspace that owns them reports
 * them, and everything else the lesson watches is read back from the document.
 */
export interface PracticeStage {
  /** The taskbook window stands open. */
  taskbook: boolean;
  /** The figure is laid out flat on the spatial drawing. */
  folded: boolean;
}

/**
 * Observed milestones are page-local. A normal initial display cannot complete a wireframe
 * comparison, and folding the figure back is a milestone only once it has been unfolded:
 * the walk starts at the milestone already seen, so «not folded» cannot count before then.
 */
export function practiceStep(state: AppState, observed: number, stage: PracticeStage): number {
  const reached = [
    state.templateId === 'box' && !state.figureEdited,
    Boolean(practiceDiagonal(state)),
    state.mode === 'select' && state.pendingSegmentStart === null,
    Boolean(practiceMidpoint(state)),
    Boolean(practiceCut(state)),
    stage.folded,
    !stage.folded,
    Boolean(practiceTrace(state)),
    Boolean(practiceTraceLine(state)),
    Boolean(practiceSection(state)),
    state.presentation.centerView === 'net',
    state.presentation.centerView === 'projection',
    state.presentation.projectionBase?.kind === 'vertex' && state.presentation.projectionBase.id === 'A',
    Boolean(
      state.presentation.projectionBase && sameProjectionBase(state.presentation.projectionBase, { kind: 'face', ids: [...VIEW_FACE] }),
    ),
    state.presentation.centerView === 'figure',
    sameFlags(state.presentation.flags, PRACTICE_WIREFRAME),
    sameFlags(state.presentation.flags, PRACTICE_DEFAULT),
    stage.taskbook,
    state.libraryTaskId !== null,
    state.solved,
    state.revealed > 0,
    !state.hideAnswer,
  ];
  let step = observed;
  while (step < reached.length && reached[step]) step++;
  return step;
}
/**
 * The two steps whose answer is a value in a list, and the value they teach. The lesson
 * marks that value and the list itself offers it; both need the same source, so neither
 * the mark nor the guided list can drift from what `practiceAllows` will accept.
 */
export function practiceListChoice(state: AppState, step: number): { control: 'template' | 'projection-base'; value: string } | null {
  if (step === 0) return { control: 'template', value: 'box' };
  if (step === 12) return { control: 'projection-base', value: 'v:A' };
  // A face is offered under the one traversal the whole platform names it by, so the
  // taught row is asked for in that spelling rather than in the lesson's own.
  if (step === 13) return { control: 'projection-base', value: `f:${faceRefsForDisplay(state.scene, VIEW_FACE).join(',')}` };
  return null;
}

/**
 * What the lesson is waiting for right now, inside a step.
 *
 * A milestone is a state of the document, but reaching it takes several presses, and
 * which press comes next depends on the tool, on what is chosen and on whether a request
 * over several objects is already collecting. Those last two are facts of the interface,
 * so the workspace hands them in. One answer then serves everyone: the card words it, the
 * panel lights the button it names, the drawing rings the object, and the same answer
 * decides which press on the drawing the lesson accepts.
 */
export interface PracticeSurface {
  /** The objects chosen on the drawing, in the order the workspace holds them. */
  chosen: readonly SceneObjectSelection[];
  /** The several-object action whose request is waiting for one more object. */
  collecting: string | null;
}
export type PracticeWait =
  | { kind: 'tool'; mode: 'select' | 'draw' }
  | { kind: 'point'; id: string; role: PracticeRole }
  | { kind: 'line'; a: string; b: string; role: PracticeRole }
  /** A button in the object's own properties, addressed by the action's id. */
  | { kind: 'action'; id: string };
/**
 * Why this object is being pressed: an end of the segment being drawn, the object an
 * action starts from, or the one a started request is still waiting for. The three read
 * differently to a teacher, so the copy keys off this rather than off the step number.
 */
type PracticeRole = 'endpoint' | 'object' | 'operand';

/** The name this step's target goes by: the copy keys off it, the panel finds a control by it. */
export function practiceTargetKey(wait: PracticeWait | null): string | null {
  if (!wait) return null;
  if (wait.kind === 'tool') return `${wait.mode}-tool`;
  if (wait.kind === 'action') return wait.id;
  return wait.role;
}

/** Is this line, and only this line, what the teacher has chosen? */
function chosenLine(surface: PracticeSurface, a: string, b: string): boolean {
  const only = surface.chosen.length === 1 ? surface.chosen[0] : null;
  return Boolean(only && isLineSelection(only) && samePair(only.pointIds[0], only.pointIds[1], a, b));
}

export function practiceWait(state: AppState, step: number, surface: PracticeSurface): PracticeWait | null {
  const midpoint = practiceMidpoint(state);
  if (step === 1) {
    if (state.mode !== 'draw') return { kind: 'tool', mode: 'draw' };
    const id = state.pendingSegmentStart === DIAGONAL[0] ? DIAGONAL[1] : DIAGONAL[0];
    return { kind: 'point', id, role: 'endpoint' };
  }
  if (step === 3) {
    if (state.mode !== 'select') return { kind: 'tool', mode: 'select' };
    return chosenLine(surface, MIDPOINT_EDGE[0], MIDPOINT_EDGE[1])
      ? { kind: 'action', id: 'midpoint' }
      : { kind: 'line', a: MIDPOINT_EDGE[0], b: MIDPOINT_EDGE[1], role: 'object' };
  }
  if (step === 4 || step === 8) {
    const ends = practiceEndpoints(state, step);
    if (!ends) return null;
    if (state.mode !== 'draw') return { kind: 'tool', mode: 'draw' };
    const id = state.pendingSegmentStart === ends[0] ? ends[1] : ends[0];
    return { kind: 'point', id, role: 'endpoint' };
  }
  if ((step === 7 || step === 9) && midpoint) {
    if (state.mode !== 'select') return { kind: 'tool', mode: 'select' };
    const action = step === 7 ? 'intersect-lines' : 'section-pair';
    if (surface.collecting === action) {
      return step === 7
        ? { kind: 'line', a: TRACE_EDGE[0], b: TRACE_EDGE[1], role: 'operand' }
        : { kind: 'point', id: SECTION_POINT, role: 'operand' };
    }
    return chosenLine(surface, CUT_START, midpoint.id)
      ? { kind: 'action', id: action }
      : { kind: 'line', a: CUT_START, b: midpoint.id, role: 'object' };
  }
  return null;
}

/** The two ends of the segment this step draws; a teacher may start from either of them. */
export function practiceEndpoints(state: AppState, step: number): readonly [string, string] | null {
  if (step === 1) return DIAGONAL;
  const midpoint = practiceMidpoint(state);
  if (step === 4 && midpoint) return [CUT_START, midpoint.id];
  const trace = practiceTrace(state);
  return step === 8 && trace ? [SECTION_POINT, trace.id] : null;
}

/** The same predicate owns both real canvas taps and their hover promises. */
export function practiceEndpointAllowed(state: AppState, step: number, id: string): boolean {
  if (state.mode !== 'draw') return false;
  const ends = practiceEndpoints(state, step);
  return ends !== null && ends.includes(id) && id !== state.pendingSegmentStart;
}

/**
 * Whether a press on a drawing belongs to this step.
 *
 * A segment is drawn from either end, so both endpoints answer while one of them is
 * marked; everywhere else the step wants one named object and takes nothing else. A press
 * on anything else is not an error to be punished — it builds nothing and is answered in
 * words by the surface that received it.
 */
export function practicePickAllowed(
  state: AppState,
  step: number,
  surface: PracticeSurface,
  hit: { kind: string; id?: string; pointIds?: readonly string[] },
): boolean {
  if (hit.kind === 'point' && practiceEndpointAllowed(state, step, hit.id ?? '')) return true;
  const wait = practiceWait(state, step, surface);
  if (!wait) return false;
  if (wait.kind === 'point') return hit.kind === 'point' && hit.id === wait.id;
  if (wait.kind !== 'line') return false;
  const ids = hit.pointIds;
  if (!ids || ids.length !== 2) return false;
  return (hit.kind === 'segment' || hit.kind === 'edge' || hit.kind === 'line') && samePair(ids[0], ids[1], wait.a, wait.b);
}

/** The same object the lesson marks on the drawing, available by name at any camera angle. */
export function practiceNamedChoice(
  state: AppState,
  step: number,
  surface: PracticeSurface,
): { selection: SceneObjectSelection; name: string } | null {
  const wait = practiceWait(state, step, surface);
  if (wait?.kind === 'point') {
    const selection = { kind: 'point', id: wait.id } as const;
    return { selection, name: displayName(pointName(state.scene, wait.id)) };
  }
  if (wait?.kind !== 'line') return null;
  const segment = segmentBetween(state, wait.a, wait.b);
  const pointIds: [string, string] = [wait.a, wait.b];
  const selection: SceneObjectSelection = segment
    ? { kind: 'segment', id: segment.id, pointIds }
    : { kind: 'edge', key: canonicalEdgeKey(wait.a, wait.b), pointIds };
  return { selection, name: lineNaming(state.scene, segment ?? edgeLine(pointIds)).name };
}

/** Do these chosen objects name the cut and the object the step builds with it? */
function namesCutAnd(
  state: AppState,
  selections: readonly SceneObjectSelection[],
  other: (selection: SceneObjectSelection) => boolean,
): boolean {
  const midpoint = practiceMidpoint(state);
  if (!midpoint || selections.length !== 2) return false;
  const cut = (selection: SceneObjectSelection): boolean =>
    isLineSelection(selection) && samePair(selection.pointIds[0], selection.pointIds[1], CUT_START, midpoint.id);
  const [first, second] = selections;
  return (cut(first) && other(second)) || (cut(second) && other(first));
}
const namesTraceEdge = (selection: SceneObjectSelection): boolean =>
  isLineSelection(selection) && samePair(selection.pointIds[0], selection.pointIds[1], TRACE_EDGE[0], TRACE_EDGE[1]);
const namesSectionPoint = (selection: SceneObjectSelection): boolean => selection.kind === 'point' && selection.id === SECTION_POINT;

/** Only this fixed lesson's commands; ordinary document reducers have no tutorial policy. */
export function practiceAllows(state: AppState, step: number, action: Action): boolean {
  if (action.type === 'set-message' || action.type === 'sync-step-progress' || action.type === 'sync-solution-labels') return true;
  if (action.type === 'cancel-segment') return true;
  // Which construction was the last one is a memory of the workspace, not a change to the
  // drawing: the offer to repeat it has to be true in the lesson as well.
  if (action.type === 'remember-construction') return true;
  if (action.type === 'set-template') return step === 0 && action.id === 'box';
  if (action.type === 'set-mode') {
    return (
      (action.mode === 'draw' && (step === 1 || step === 4 || step === 8)) ||
      (action.mode === 'select' && (step === 2 || step === 3 || step === 7 || step === 9))
    );
  }
  if (action.type === 'pick-point') return practiceEndpointAllowed(state, step, action.id);
  if (action.type === 'add-derived-point') {
    return step === 3 && sameDefinition(action.def, { kind: 'midpoint', a: MIDPOINT_EDGE[0], b: MIDPOINT_EDGE[1] });
  }
  if (action.type === 'intersect-lines') return step === 7 && namesCutAnd(state, action.selections, namesTraceEdge);
  if (action.type === 'add-section-from-pair') return step === 9 && namesCutAnd(state, action.selections, namesSectionPoint);
  if (action.type === 'set-presentation') {
    switch (action.key) {
      case 'centerView':
        return (
          (step === PRACTICE_SECTION_BUILT && action.value === 'net') ||
          (step === 11 && action.value === 'projection') ||
          (step === 14 && action.value === 'figure')
        );
      case 'projectionBase':
        if (!action.value) return false;
        if (step === 12) return action.value.kind === 'vertex' && action.value.id === 'A';
        return step === 13 && sameProjectionBase(action.value, { kind: 'face', ids: [...VIEW_FACE] });
      case 'flags':
        return (step === 15 && sameFlags(action.value, PRACTICE_WIREFRAME)) || (step === 16 && sameFlags(action.value, PRACTICE_DEFAULT));
      default:
        return false;
    }
  }
  // The teacher picks the exercise; the lesson only says when the taskbook is the step.
  if (action.type === 'load-library-task') return step === 18;
  // The closing chapter answers in the task's own column: the exercise is solved, its
  // first step is opened, and the answer is revealed — each by the press that does it.
  if (action.type === 'solve') return step >= PRACTICE_SOLVE;
  // The walkthrough computes the solution itself, hidden, and opens the card: the same press.
  // It can be opened again at any point of the chapter and after it.
  if (action.type === 'enter-walkthrough') return step >= PRACTICE_SOLVE;
  // Leaving the card is part of the lesson only once the lesson is over: until then the
  // chapter's controls are in the card.
  if (action.type === 'exit-walkthrough') return step >= PRACTICE_STEPS;
  // Reading a solution is free from the moment its first step is open: the lesson names the
  // press that finishes it (the answer), not the order in which the class goes through the
  // rest. None of these changes the document, only what of the solution is on view.
  if (
    action.type === 'reveal-next' ||
    action.type === 'reveal-prev' ||
    action.type === 'reveal-all' ||
    action.type === 'toggle-hide-answer'
  )
    return step >= PRACTICE_SOLVE + 1;
  // The views a revealed solution keeps in step with itself: no document changes.
  if (action.type === 'set-active-step' || action.type === 'collapse-steps' || action.type === 'set-walkthrough-view')
    return step >= PRACTICE_SOLVE;
  return false;
}
