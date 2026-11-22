import { planSectionPolyhedra } from './sectionPolyhedra';
import { playbackRefusal } from './pointPlayback';
import { playbackPlan } from '../model/pointPlayback';
import { tr } from '../i18n/messages';
import { triangleActions } from './triangleObjectActions';
import { describePolygon, polygonErrorText, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { polyhedronFaceName } from './polyhedronFaces';
/**
 * What can be done to the object the teacher has in front of them.
 *
 * There is one list of actions per scene object, and it is computed here, from the scene
 * alone. Two surfaces draw that list: the inspector in the left column draws all of it,
 * and the context menu draws the entries marked for the menu — in the same order, with
 * the same wording. A menu item is therefore never a shortcut invented next to the
 * inspector: it is the inspector's own action performed on the object under the pointer.
 *
 * What is deliberately *not* an action, and stays with the surface that shows it:
 * measurements, the name and coordinate fields, definition cards, navigation to a related
 * object, and the colour palette. A palette is a choice among many, a setting over one
 * object rather than a step, and a row of swatches does not fit a menu. Thickness is the
 * opposite: one press, one visible result, and at a lesson it is not styling but a
 * gesture — “this edge here”. So thickness is an action of every object that has one — an
 * edge, a segment, a circle, a round solid — and colour is an action of none of them.
 *
 * Two more things this list does not hold: switching the tool, which says nothing about
 * the object under the pointer, and anything the click point is unknown for. The place
 * that was clicked comes with the context, and the entries that need it — “Place point here” — exist only in the menu, where a place exists.
 *
 * Removal is described here too, confirmation included, so the question of what else
 * disappears with it is asked in the same words wherever the deletion was started from.
 */

import { capitalize, displayName } from '../math/format';
import { resolvedCircleFrame } from '../model/onCircle';
import type { Measurement } from '../model/measures';
import {
  constructCircle,
  ensureCircleCenter,
  faceCircleOffer,
  findCircleCenter,
  pointBelongsToCircle,
  type CircleConstruction,
} from './circleConstructions';
import {
  axialSectionOf,
  planSectionCenter,
  planSectionParts,
  sectionIsConic,
  sectionIsContact,
  sectionOfSide,
  sectionPartsState,
  sectionShifted,
  transverseSectionOf,
} from './sectionConstructions';
import { pyramidAltitudeAction, pyramidRebuildAction } from './pyramidActions';
import { multiObjectActions } from './multiObjectActions';
import {
  bodyBodyRequests,
  faceBodyRequests,
  figureBaseFaces,
  figureBodyRequests,
  planRelatedBody,
  polyhedronBodyRequests,
  type RelatedBodyRequest,
} from './inscribedBodies';
import { taskReplacementConfirmation } from './taskChange';
import { vApprox, type V3 } from '../math/vec3';
import { faceSpotParameters } from '../model/onFace';
import { isDraggable } from '../model/drag';
import { recognizeFaceCenter } from '../model/faceCenter';
import { findPointAt, resolveScene } from '../model/resolveScene';
import { planLiquid } from './liquidLevel';
import { planCutOff } from './cutOffBody';
import { faceEdges, faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { coordinatePlaneOf } from '../model/planeRef';
import { findPointByDefinition, sectionPlaneRef, withoutBody, withoutCircle, withoutPoint, withoutSection } from '../model/sceneObjects';
import { sceneMarks } from '../model/markDefinition';
import { marksTruth } from '../model/marks';
import { resolveSections } from '../model/sections';
import { boundaryPlane, markedAngle } from './workspaceView/trueShape';
import { bodyWord, bodyWordOf, describeCircle, describeMark, describeRemoval, describeSection } from '../model/sceneWording';
import { boxAction, frameActions } from './coordinateActions';
import { tangentPlaneActions } from './tangentPlanes';
import { axisLabel } from '../model/coordinateFrame';
import { polyhedronTitle, type PolyhedronTask } from './polyhedronConstructions';
import { isTrueShapeBase, sameProjectionBase, type ProjectionBase } from '../geometry/project';
import { computeFigure, type FigureFace } from '../model/figure';
import { SPACE_TARGET, type EdgeStyleOverride, type PointDef, type Scene, type SceneBody } from '../model/types';
import type { ScenePickHit } from '../scene/renderFigure';
import { getTaskSpec, slotIds } from '../solve/types';
import type { StatementReference } from './document';
import { questionFieldFilled } from './taskReadiness';
import { fillSlotActions, slotAcceptsReference } from './slotFill';
import { operandKind, sameSelection, selectionKey, type OperandKind, type SceneObjectSelection, type SceneObjectSelections } from './selection';
import { edgeLine, lineLabel, lineNoun, MISSING_LINE_NOUN, type LineFacts } from './segmentNames';
import { appearsAtStep, flaggedHidden, hasHiddenObjects, hiddenObjects, hideableRef, namedByStatement, selectionAppearsAtStep, type HideableRef } from './visibility';
import { describeRemovalOf, removalBetween } from './removal';
import {
  canUndo,
  reducer,
  shiftedSectionReason,
  type Action,
  type AppState,
  type PolyhedronTaskKind,
  type RepeatableConstructionKind,
} from './store';

/** What an entry does: changes the document, or commands the workspace. */
export type ObjectActionEffect =
  | { kind: 'dispatch'; actions: readonly Action[] }
  /** A workspace command: it has no place in the document and no undo. */
  | { kind: 'command'; command: WorkspaceCommand }
  /**
   * The action needs another object and opens a request for it. The workspace starts the
   * capture; nothing is built until the last object has been named.
   */
  | { kind: 'collect'; request: OperandRequest }
  | { kind: 'measure'; measurements: readonly Measurement[]; hideLabel: string }
  /**
   * The action moves the selection to another object of the same scene.
   *
   * It builds nothing and changes no document, so it is not a `dispatch`; and it names a
   * target, so it is not one of the fixed `WorkspaceCommand`s. It exists for the one
   * journey a drawing cannot offer by itself: from a part of a construction to the whole
   * it belongs to — a side of a section to the section (D-092).
   */
  | { kind: 'select'; selection: SceneObjectSelection }
  /**
   * The action turns the camera to the school view of a face.
   *
   * Like a standard view it changes no document and leaves no undo step, and it names a
   * target, so it is not one of the fixed `WorkspaceCommand`s. Only `App` and
   * `FigurePanel` run it, against the scene they can reach.
   */
  | { kind: 'turn'; face: readonly string[] };

/**
 * What an unfinished action is waiting for.
 *
 * It is recomputed from the action and the objects already named, never stored, so a
 * deletion or an undo underneath a half-finished request cannot leave a stale sentence on
 * the screen.
 */
export interface OperandRequest {
  /** The action's own name, without the ellipsis the button ends in. */
  title: string;
  /** How many objects the whole action takes, the one it started from included. */
  total: number;
  /** The request bar's own line: “Select the second line”. */
  prompt: string;
  /** The answer to a click on an object this step cannot take. */
  refusal: string;
  /** What the step now waiting can be filled with — data, so an action stays comparable. */
  accepts: readonly OperandKind[];
  /** When only some objects of an accepted kind can answer the request. */
  operandKeys?: readonly string[];
  /** When choosing a base, the face must belong to the selected solid. */
  polyhedronId?: string;
  /** Limit a section operand to the plane in space listed under Planes. */
  sectionTarget?: typeof SPACE_TARGET;
  /** When the request names a bounded set, these are its eligible objects. */
  choices?: SceneObjectSelections;
  /** For an action on circumferences, only the sections that currently have a circular boundary. */
  allowedSectionIds?: readonly string[];
  /**
   * An open-ended request: `total` is then the most it takes, and the action can be finished
   * as soon as this many are named. The request bar shows “Done” from that moment; the
   * actions that take an exact number leave it out (D-093).
   */
  atLeast?: number;
  /**
   * A press on the surface of the body the action started from places a point there and finishes the
   * request in one step (a tangent plane starts from the body, not from a point that has to exist first).
   * An existing point answers the request as usual.
   */
  placesPoint?: true;
}

/**
 * The inspector's sections, in the order it draws them; the last two stand apart — what only
 * changes how the object looks, behind its own disclosure, and the removals after a divider.
 */
export type ActionGroup =
  | 'construct'
  | 'points'
  | 'coordinates'
  | 'lines'
  | 'triangle'
  | 'planes'
  | 'sections'
  | 'marks'
  | 'bodies'
  | 'view'
  | 'compare'
  | 'find'
  | 'appearance'
  | 'remove';

/** Which section of the inspector an action belongs to. Pure presentation: no action changes by it. */
export function actionGroup(action: ObjectAction): ActionGroup {
  if (action.danger) return 'remove';
  return action.group ?? 'construct';
}

/** Does this object fit the step now waiting? */
export function acceptsOperand(
  request: Pick<OperandRequest, 'accepts' | 'operandKeys' | 'polyhedronId' | 'sectionTarget' | 'choices' | 'allowedSectionIds'>,
  selection: SceneObjectSelection,
  scene?: Scene,
): boolean {
  const kind = operandKind(selection);
  return (
    kind !== null &&
    request.accepts.includes(kind) &&
    (selection.kind !== 'section' || request.allowedSectionIds === undefined || request.allowedSectionIds.includes(selection.id)) &&
    (request.choices?.some((choice) => sameSelection(choice, selection)) ?? true) &&
    (request.operandKeys?.includes(selectionKey(selection)) ?? true) &&
    (request.polyhedronId === undefined || (selection.kind === 'polyhedron-face' && request.polyhedronId === selection.polyhedronId)) &&
    (selection.kind !== 'section' ||
      request.sectionTarget === undefined ||
      scene?.sections.some((section) => section.id === selection.id && section.target === request.sectionTarget) === true)
  );
}

type WorkspaceCommand =
  /** Open this object's inspector. */
  | 'properties'
  | 'fit-view'
  | 'iso-view'
  | 'toggle-fold'
  /** Play the chosen point along its line: workspace state, no document change, no undo step. */
  | 'play-point'
  /** Open the contextual form with the selected operand already filled. */
  | 'ray-length-form'
  | 'ray-length-source-form'
  | 'triangle-lengths-form'
  | 'surface-route-form'
  /** Open the selected polygon's transformation form. */
  | 'transform-polygon'
  /** Fit the flat drawing — the net or the projection. */
  | 'fit-flat';

/** The question asked before a deletion: what exactly this action takes with it. */
interface ActionConfirmation {
  title: string;
  consequence: string;
  confirmLabel?: string;
}

export interface ObjectAction {
  /** Stable identity: how an entry is found in tests and in the markup. */
  id: string;
  /** The label, one and the same in the inspector and in the menu. */
  label: string;
  effect: ObjectActionEffect;
  /** The construction this action names already exists: the label offers to remove it. */
  active?: boolean;
  /**
   * The inspector draws this action as one short button in a labelled row of its siblings (the six
   * projections of a point: three planes, three axes), instead of a full-width button; `label`
   * stays its accessible name and the menu's text.
   */
  compact?: { row: 'plane' | 'axis' | 'parallel'; short: string };
  /** Cannot run right now; `hint` says why. */
  disabled?: boolean;
  /**
   * On a completed set: the objects named can never make this construction (two points that span
   * no figure), so a request still collecting refuses the last object in the hint's words and
   * stays open, instead of closing on a set it cannot use.
   */
  refusesOperands?: true;
  /**
   * Under the inspector button; a tooltip in the menu. On a disabled action it is the
   * reason. On an enabled one it describes the action, and the inspector keeps it behind
   * its "?" unless `hintIsStatus` says it reports a state the teacher must see.
   */
  hint?: string;
  /** The hint reports a state of the construction, not what the button does: always shown. */
  hintIsStatus?: true;
  /** The action takes constructions away: its place is last, behind a separator. */
  danger?: boolean;
  /**
   * Where the inspector draws the action (see `actionGroup`). Presentation only: the list and
   * its order, which the context menu also reads, do not depend on it. Left out, an action is
   * a construction.
   */
  group?: Exclude<ActionGroup, 'construct' | 'remove'>;
  /** The entry appears in the context menu too. */
  menu?: boolean;
  /**
   * The action takes more than one object. Context menus use this to separate requests
   * from immediate actions; the inspector groups them by mathematical result.
   */
  several?: true;
  /**
   * The action is already complete for these objects and would still take more: the
   * request the workspace keeps open until “Done” — the polyhedron on chosen points, which
   * has no fixed number of them. The button itself runs the construction.
   */
  more?: OperandRequest;
  confirm?: ActionConfirmation;
  /** The object's leading action, emphasised in the inspector. */
  primary?: boolean;
  /**
   * The exact next step the status strip may suggest while this add side is available.
   * It is explicit metadata: the strip never infers meaning from the Russian button label.
   */
  nextStep?: string;
  /**
   * An explicitly repeatable constructive add/preparation side of this action.
   * Removal sides and non-construction actions deliberately omit the metadata.
   */
  repeatable?: { kind: RepeatableConstructionKind; label: string };
  /** Draw a group separator immediately after this entry in a context menu. */
  separatorAfter?: boolean;
}

export interface ObjectActionContext {
  state: AppState;
  faces: readonly FigureFace[];
  /**
   * Where the pointer landed, when that is known. The inspector has no click point and
   * passes nothing — the entries that act “here” then do not exist at all, and the menu
   * of the same object shows one more line than the inspector does.
   */
  hit?: ScenePickHit | null;
  /**
   * What the orthographic drawing currently stands on — the base the workspace resolved,
   * not the raw stored choice: a stored `null` still draws some face, and “View this face” has to disappear at that face too.
   */
  projectionBase?: ProjectionBase | null;
  /**
   * The 3D scene is on screen. The camera turn has nothing to turn otherwise, so absent
   * means the action is not offered.
   */
  sceneShown?: boolean;
}

/**
 * Run an action that changes the document. Workspace commands and camera turns are not
 * handled here: only `App` and `FigurePanel` know them.
 */
export function runObjectAction(
  effect: ObjectActionEffect,
  dispatch: (action: Action) => void,
  repeatable?: ObjectAction['repeatable'],
): void {
  if (effect.kind !== 'dispatch') return;
  for (const action of effect.actions) dispatch(action);
  if (repeatable) dispatch({ type: 'remember-construction', kind: repeatable.kind });
}

const dispatch = (...actions: Action[]): ObjectActionEffect => ({ kind: 'dispatch', actions });
const command = (name: WorkspaceCommand): ObjectActionEffect => ({ kind: 'command', command: name });

export interface SelectionDescription {
  /** A lower-case mathematical noun phrase, ready to follow “Selected”. */
  label: string;
  gender: 'masculine' | 'feminine' | 'neuter';
}

/** The object's mathematical name and grammatical gender, shared by every UI sentence. */
export function selectionDescription(
  scene: Scene,
  faces: readonly FigureFace[],
  selection: SceneObjectSelection,
  task?: PolyhedronTask,
): SelectionDescription | null {
  switch (selection.kind) {
    case 'figure':
      return faces.length > 0 ? { label: tr('основной многогранник'), gender: 'masculine' } : null;
    case 'point': {
      const point = scene.points.find((candidate) => candidate.id === selection.id);
      if (!point) return null;
      return {
        label: `${point.role === 'vertex' ? tr('вершина') : tr('точка')} ${displayName(point.name)}`,
        gender: 'feminine',
      };
    }
    case 'segment': {
      const segment = scene.segments.find((candidate) => candidate.id === selection.id);
      if (!segment) return null;
      /*
       * The noun says what the line is and the letters follow the noun — one rule, in
       * `src/app/segmentNames.ts`, which every surface that writes this object down asks.
       *
       * «отрезок» and «прямая» are undirected words: drawn from C to A the line is still
       * AC, the name the statement token, the object picker of the statement editor and
       * the field of the task give it. «вектор» is a directed word and takes the ends the
       * arrow is drawn between, so this heading, the «Вектор C → A» switch of the
       * inspector and «Обратить вектор» in this object's own actions cannot contradict
       * one another. Nothing of that reaches the document, which keeps the ends the
       * teacher drew.
       */
      return { label: lineLabel(scene, segment), gender: lineNoun(segment).gender };
    }
    case 'edge': {
      /*
       * The same rule as a drawn line, and for the same reason: what the object is called
       * follows what is on the drawing. Plain, it is «ребро AB» — the same traversal a
       * face gets, so edge A₁B₁ and edge B₁A₁ are one name. Continued past its vertices
       * it is «прямая AB», with an arrow «вектор A → B», because that is what the class
       * sees. None of it makes the edge a construction: the hull still owns the line, and
       * only its presentation is stored (D-030).
       */
      const line = edgeLine(selection.pointIds, edgeStyleOf(scene, selection.key));
      return { label: lineLabel(scene, line), gender: lineNoun(line).gender };
    }
    case 'polyhedron-face': {
      const label = polyhedronFaceName(scene, selection);
      return label ? { label, gender: 'feminine' } : null;
    }
    case 'face': {
      const face = findFace(faces, selection.ids);
      if (!face) return null;
      return { label: tr('грань {{0}}', [faceName(scene, face.ids)]), gender: 'feminine' };
    }
    case 'circle': {
      const circle = scene.circles.find((candidate) => candidate.id === selection.id);
      if (!circle) return null;
      return { label: describeCircle(scene, circle), gender: 'feminine' };
    }
    case 'polygon': {
      const polygon = scenePolygons(scene).find((candidate) => candidate.id === selection.id);
      return polygon ? { label: describePolygon(scene, polygon), gender: 'masculine' } : null;
    }
    case 'polyhedron': {
      const polyhedron = scene.polyhedra.find((candidate) => candidate.id === selection.id);
      if (!polyhedron) return null;
      return polyhedronTitle(scene, polyhedron, task);
    }
    case 'section': {
      const section = scene.sections.find((candidate) => candidate.id === selection.id);
      if (!section) return null;
      return { label: describeSection(scene, section), gender: section.target === SPACE_TARGET ? 'feminine' : 'neuter' };
    }
    case 'body': {
      const body = scene.bodies.find((candidate) => candidate.id === selection.id);
      return body ? { label: bodyWord(body.kind), gender: 'masculine' } : null;
    }
    case 'axis':
      return { label: tr('ось {{0}}', [axisLabel(selection.axis)]), gender: 'feminine' };
    case 'mark': {
      const mark = sceneMarks(scene).find((candidate) => candidate.id === selection.id);
      return mark ? { label: describeMark(scene, mark), gender: 'feminine' } : null;
    }
  }
}

/** The capitalised form used as a standalone inspector or context-menu heading. */
export function describeSelection(
  scene: Scene,
  faces: readonly FigureFace[],
  selection: SceneObjectSelection,
  task?: PolyhedronTask,
): string | null {
  const description = selectionDescription(scene, faces, selection, task);
  return description ? capitalize(description.label) : null;
}

function findFace(faces: readonly FigureFace[], ids: readonly string[]): FigureFace | undefined {
  const key = [...ids].sort().join('|');
  return faces.find((candidate) => [...candidate.ids].sort().join('|') === key);
}

/**
 * Every action over the object, in the order the inspector offers them.
 *
 * A topology edge is not deletable — it is defined by the faces — but it is not actionless
 * either: it has a midpoint to build and a thickness to raise, the two things a lesson
 * asks of an edge. Only its colour stays behind, in the inspector next to its length.
 */
export function objectActions(context: ObjectActionContext, selection: SceneObjectSelection): ObjectAction[] {
  return withRemovalConfirmations(context.state, listObjectActions(context, selection));
}

/**
 * The removals that can take more than they were pointed at: a point carries what is built on
 * it, a circle its centre and points, a solid its surface points and cuts, a polyhedron the
 * field of a task that held it.
 */
const CASCADING_REMOVALS = new Set(['remove-point', 'remove-circle', 'remove-body', 'remove-polyhedron', 'remove-section']);

/**
 * The question before a removal, attached to every entry whose press would remove something.
 *
 * What the dialog lists is not worked out here. The entry's own actions are run through the
 * reducer on the current state and the two states are compared (`removalBetween`), so the list
 * is the set the press really removes — objects of every kind and the task's fields — and it is
 * the same record the line under the drawing reads afterwards (D-047, D-072). An entry that
 * would take nothing but its target stays immediate; a vertex always asks, since taking it
 * changes the figure itself.
 */
function withRemovalConfirmations(state: AppState, actions: ObjectAction[]): ObjectAction[] {
  return actions.map((action) => {
    if (action.effect.kind !== 'dispatch') return action;
    const removals = action.effect.actions.filter((step) => CASCADING_REMOVALS.has(step.type));
    if (removals.length === 0) return action;
    const confirm = removalConfirmation(state, action.effect.actions);
    return confirm ? { ...action, confirm } : action;
  });
}

function removalConfirmation(state: AppState, steps: readonly Action[]): ActionConfirmation | undefined {
  const first = steps.find((step) => CASCADING_REMOVALS.has(step.type));
  if (!first || !('id' in first)) return undefined;
  const after = steps.reduce(reducer, state);
  const lost = describeRemovalOf(
    removalBetween(
      state,
      after,
      steps.flatMap((step) => ('id' in step && typeof step.id === 'string' ? [step.id] : [])),
    ),
  );
  const scene = state.scene;
  switch (first.type) {
    case 'remove-point': {
      const point = scene.points.find((candidate) => candidate.id === first.id);
      if (!point) return undefined;
      const vertex = point.role === 'vertex';
      if (!lost && !vertex) return undefined;
      return {
        title: tr('Удалить {{0}} {{1}}?', [vertex ? tr('вершину') : tr('точку'), displayName(point.name)]),
        consequence: lost ? tr('Вместе с ней исчезнет: {{0}}.', [lost]) : tr('Многогранник перестроится по оставшимся вершинам.'),
      };
    }
    case 'remove-circle':
      return lost ? { title: tr('Удалить окружность?'), consequence: tr('Вместе с ней исчезнет: {{0}}.', [lost]) } : undefined;
    case 'remove-section': {
      const plane = scene.sections.find((section) => section.id === first.id)?.target === SPACE_TARGET;
      if (!lost) return undefined;
      return {
        title: plane ? tr('Удалить плоскость?') : tr('Удалить сечение?'),
        consequence: plane ? tr('Вместе с ней исчезнет: {{0}}.', [lost]) : tr('Вместе с ним исчезнет: {{0}}.', [lost]),
      };
    }
    case 'remove-body': {
      const body = scene.bodies.find((candidate) => candidate.id === first.id);
      return lost && body
        ? { title: tr('Удалить {{0}}?', [bodyWord(body.kind)]), consequence: tr('Вместе с ним исчезнет: {{0}}.', [lost]) }
        : undefined;
    }
    case 'remove-section': {
      const section = scene.sections.find((candidate) => candidate.id === first.id);
      return lost && section
        ? {
            title: section.target === SPACE_TARGET ? tr('Удалить плоскость?') : tr('Удалить сечение?'),
            consequence: section.target === SPACE_TARGET ? tr('Вместе с ней исчезнет: {{0}}.', [lost]) : tr('Вместе с ним исчезнет: {{0}}.', [lost]),
          }
        : undefined;
    }
    case 'remove-polyhedron':
      return lost ? { title: tr('Удалить многогранник?'), consequence: tr('Вместе с ним исчезнет: {{0}}.', [lost]) } : undefined;
    default:
      return undefined;
  }
}

function listObjectActions(context: ObjectActionContext, selection: SceneObjectSelection): ObjectAction[] {
  const { state } = context;
  const scene = state.scene;
  if (selectionAppearsAtStep(state, selection) !== null) return [];
  const place = placeOn(context.hit ?? null, selection);
  const own = ((): ObjectAction[] => {
    switch (selection.kind) {
      case 'figure':
        return [];
      case 'point':
        return pointActions(state, selection.id);
      case 'segment':
        return segmentActions(context, selection.id, place);
      case 'edge':
        return edgeActions(scene, selection.key, selection.pointIds, place);
      case 'polyhedron-face':
        if (!scene.polyhedra.some((body) => body.id === selection.polyhedronId)) return [];
        return [
          {
            id: 'polyhedron-face-parent',
            group: 'view',
            label: tr('Свойства многогранника'),
            effect: { kind: 'select', selection: { kind: 'polyhedron', id: selection.polyhedronId } },
            menu: true,
          },
        ];
      case 'face':
        return faceActions(context, selection.ids, place);
      case 'circle':
        return circleActions(scene, selection.id, place);
      case 'polyhedron':
        return polyhedronActions(context, selection.id);
      case 'polygon':
        return polygonActions(context, selection.id);
      case 'section':
        return sectionActions(context, selection.id, place);
      case 'body':
        return bodyActions(state, selection.id, place);
      case 'mark':
        return markActions(state, selection.id);
      // An axis has nothing of its own to do but take a point where the press landed; what it
      // starts is a projection (`multiObjectActions`).
      case 'axis':
        return place ? [placeHereAction(place)] : [];
    }
  })();

  if (selection.kind === 'face' || selection.kind === 'polyhedron-face') {
    const altitude = pyramidAltitudeAction(scene, context.faces, selection);
    if (altitude) own.unshift(altitude);
  }
  /*
   * What this object can do together with another one stands after everything it can do
   * alone. It is not a second list: `multiObjectActions` is asked with this one object,
   * and the inspector of a chosen set asks the very same function with the whole set —
   * which is what lets an action be started from either end without two sets of rules.
   */
  const several = multiObjectActions(context, [selection]);

  /*
   * The list is grouped by *whose* object an action is about: everything this one object
   * can do alone, then what it does together with another, then the removals the
   * separator cuts off.
   *
   * It used to be grouped by «construction or not»: hiding the object and looking at the
   * drawing from it stood after the several-object group, as the two entries that build
   * nothing. That reading put seven buttons between «Перенести точку» and «Смотреть из
   * этой вершины» — a vertex's own list, split down the middle by actions about a second
   * object that is not chosen yet. On a 1366 × 768 laptop it pushed the object's own
   * actions off the first screen altogether, which is the cost D-093 accepted and this
   * ordering pays back.
   */
  const extras = [
    visibilityAction(state, selection),
    viewFromObjectAction(context, selection),
    turnToFaceAction(context, selection),
  ].filter((action): action is ObjectAction => action !== null);
  // The coordinate frame is a reference of every scene: a point always has its projections.
  if (selection.kind === 'point') extras.push(...frameActions(context, selection.id), ...tangentPlaneActions(context, selection.id));
  // A segment or an edge AB is a diagonal of a box with faces parallel to the coordinate planes.
  if (selection.kind === 'segment' || selection.kind === 'edge') {
    const box = boxAction(context, { kind: 'pair', a: selection.pointIds[0], b: selection.pointIds[1] });
    if (box) extras.push(box);
  }
  if (selection.kind === 'point' || selection.kind === 'segment' || selection.kind === 'edge') {
    extras.push({
      id: 'ray-length-form',
      group: 'points',
      label: tr('Отложить длину на луче…'),
      effect: command('ray-length-form'),
    });
  }
  if (selection.kind === 'segment' || selection.kind === 'edge') {
    extras.push({
      id: 'ray-length-source-form',
      group: 'points',
      label: tr('Перенести длину этого отрезка на луч…'),
      effect: command('ray-length-source-form'),
    });
  }
  if (['point', 'segment', 'edge', 'face', 'section'].includes(selection.kind)) {
    extras.push({
      id: 'triangle-lengths-form',
      group: 'triangle',
      label: tr('Построить треугольник по длинам…'),
      effect: command('triangle-lengths-form'),
    });
  }
  if (several.length === 0 && extras.length === 0) return own;
  const removals = own.findIndex((action) => action.danger);
  const ownBefore = removals < 0 ? own : own.slice(0, removals);
  const ownRemovals = removals < 0 ? [] : own.slice(removals);
  return [...ownBefore, ...extras, ...several, ...ownRemovals];
}

/**
 * What leans on this object — the very list a deletion would take with it, and the list
 * hiding deliberately leaves alone. A segment has no dependent definitions.
 */
function dependents(scene: Scene, ref: HideableRef): string | null {
  if (ref.kind === 'point') return describeRemoval(scene, withoutPoint(scene, ref.id), ref.id);
  if (ref.kind === 'circle') return describeRemoval(scene, withoutCircle(scene, ref.id), ref.id);
  if (ref.kind === 'section') return describeRemoval(scene, withoutSection(scene, ref.id), ref.id);
  if (ref.kind === 'polyhedron' || ref.kind === 'mark') return null;
  if (ref.kind === 'body') {
    return describeRemoval(scene, withoutBody(scene, ref.id), ref.id);
  }
  return null;
}

/** How the object is named after «Скрыть»: accusative, which for all four is its own word. */
function hideableNoun(scene: Scene, ref: HideableRef): string {
  switch (ref.kind) {
    case 'point':
      return tr('точку');
    case 'segment': {
      // «Скрыть вектор» and «Скрыть прямую»: the entry takes away this very object and
      // has to call it what the heading above it calls it.
      const segment = scene.segments.find((candidate) => candidate.id === ref.id);
      return (segment ? lineNoun(segment) : MISSING_LINE_NOUN).it;
    }
    case 'circle':
      return tr('окружность');
    case 'polyhedron':
      return tr('многогранник');
    case 'polygon':
      return scenePolygons(scene).find((polygon) => polygon.id === ref.id)?.refs.length === 3 ? tr('треугольник') : tr('многоугольник');
    case 'section':
      return scene.sections.find((candidate) => candidate.id === ref.id)?.target === SPACE_TARGET ? tr('плоскость') : tr('сечение');
    case 'body': {
      const body = scene.bodies.find((candidate) => candidate.id === ref.id);
      // Inanimate masculine: «скрыть цилиндр» is the nominative word unchanged.
      return body ? bodyWord(body.kind) : tr('тело');
    }
    case 'mark':
      return tr('отметку');
  }
}

/**
 * «Скрыть» и «Показать» — one entry, one wording, three surfaces: the inspector, the
 * context menu and the eye of the object catalogue all read this very action.
 *
 * Only a construction has it. A vertex, an edge and a face of the polyhedron get no entry
 * at all (`hideableRef` returns null): the figure is its vertices, and a hidden one would
 * describe another figure.
 *
 * The hint states the rule exactly where it can be doubted: when something leans on this
 * object, it names what stays on the drawing. Hiding takes away this object and nothing
 * else, and the loss list of the deletion is the very list that does *not* follow it here.
 * An object the statement names cannot be taken away at all — the drawing has to show what
 * the task talks about, or a solution hint points into emptiness — and the entry says that
 * in place of acting.
 */
export function visibilityAction(state: AppState, selection: SceneObjectSelection): ObjectAction | null {
  const scene = state.scene;
  const ref = hideableRef(scene, selection);
  if (!ref) return null;
  const hidden = flaggedHidden(scene, ref);
  const named = namedByStatement(state, ref);
  const noun = hideableNoun(scene, ref);
  const kept = hidden ? null : dependents(scene, ref);
  return {
    id: 'hidden',
    group: 'appearance',
    label: hidden ? tr('Показать {{0}}', [noun]) : tr('Скрыть {{0}}', [noun]),
    effect: dispatch({ type: 'set-object-hidden', object: ref, hidden: !hidden }),
    active: hidden,
    disabled: named && !hidden,
    hint: named
      ? hidden
        ? tr('Объект назван в условии задачи и потому нарисован, хотя и помечен скрытым.')
        : tr('Объект назван в условии задачи: чертёж обязан его показывать.')
      : kept === null
        ? undefined
        : tr('Скрывается только этот объект; на чертеже остаётся: {{0}}.', [kept]),
    menu: true,
  };
}

/**
 * «Смотреть на эту грань» и «Смотреть из этой вершины» — the orthographic drawing rebuilt
 * on the object under the pointer.
 *
 * The entry uses the same preparation settings as the projection panel's base list.
 * An auxiliary figure opens beside the solid so the teacher can show where it comes from.
 *
 * A round solid is offered nothing: its bases are «вдоль оси» and «поперёк оси», and
 * neither of them is an object anyone can click. An auxiliary point is offered nothing
 * either — the drawing looks out of a corner of the figure, and the list of bases holds
 * vertices alone.
 *
 * When the drawing already stands on this very object and its tab is already open, the
 * entry is absent: it would change nothing.
 */
function viewFromObjectAction(context: ObjectActionContext, selection: SceneObjectSelection): ObjectAction | null {
  const base = projectionBaseOf(context, selection);
  if (!base) return null;
  const current = context.projectionBase;
  const shown = context.state.presentation.centerView === 'projection';
  const trueShape = isTrueShapeBase(base);
  if (shown && current && sameProjectionBase(current, base) && (!trueShape || context.state.presentation.withFigure)) return null;
  const plane = base.kind === 'plane' || base.kind === 'coordinate-plane';
  return {
    id: 'view-from-here',
    group: 'view',
    label: trueShape
      ? tr('Вынести на плоскость')
      : base.kind === 'face'
        ? tr('Смотреть на эту грань')
        : plane
          ? tr('Смотреть на эту плоскость')
          : tr('Смотреть из этой вершины'),
    effect: dispatch(
      { type: 'set-presentation', key: 'centerView', value: 'projection' },
      { type: 'set-presentation', key: 'projectionBase', value: base },
      ...(trueShape ? [{ type: 'set-presentation', key: 'withFigure', value: true } as const] : []),
    ),
    hint: trueShape
      ? tr('Показать этот объект в истинную величину рядом с фигурой.')
      : base.kind === 'face'
        ? tr('Выносной чертёж в истинную величину: взгляд перпендикулярно этой грани.')
        : plane
          ? tr('Выносной чертёж: ортогональная проекция сцены на эту плоскость.')
          : tr('Выносной чертёж: взгляд из этой вершины в центр фигуры.'),
    menu: true,
  };
}

/**
 * «Сделать эту грань передней»: the camera flies to the way a textbook draws a solid with
 * this face in front (`frontViewOffset`). Only a face, and only while the 3D scene is shown.
 */
function turnToFaceAction(context: ObjectActionContext, selection: SceneObjectSelection): ObjectAction | null {
  if (!context.sceneShown || selection.kind !== 'face') return null;
  const face = findFace(context.faces, selection.ids);
  if (!face) return null;
  return {
    id: 'turn-front',
    group: 'view',
    label: tr('Сделать эту грань передней'),
    effect: { kind: 'turn', face: faceRefsForDisplay(context.state.scene, face.ids) },
    hint: tr('Повернуть фигуру, как её рисуют в учебнике: эта грань спереди, верхняя и боковая тоже видны.'),
    menu: true,
  };
}

/** The base of the orthographic drawing this object can become; null when it cannot. */
function projectionBaseOf(context: ObjectActionContext, selection: SceneObjectSelection): ProjectionBase | null {
  if (selection.kind === 'face') {
    const face = findFace(context.faces, selection.ids);
    // The one traversal a face is named by everywhere, so the document never gains a
    // second spelling of the same face. The drawing itself does not tell traversals apart.
    return face ? { kind: 'face', ids: faceRefsForDisplay(context.state.scene, face.ids) } : null;
  }
  if (selection.kind === 'point') {
    const point = context.state.scene.points.find((candidate) => candidate.id === selection.id);
    return point?.role === 'vertex' ? { kind: 'vertex', id: point.id } : null;
  }
  const { scene } = context.state;
  if (selection.kind === 'section') {
    const section = scene.sections.find((candidate) => candidate.id === selection.id);
    if (!section) return null;
    if (section.target === SPACE_TARGET) {
      const frame = coordinatePlaneOf(sectionPlaneRef(section));
      return frame === null ? { kind: 'plane', id: section.id } : { kind: 'coordinate-plane', plane: frame };
    }
    if (hiddenObjects(context.state).sections.has(section.id)) return null;
    const cut = resolveSections(scene, resolveScene(scene), context.faces).find((candidate) => candidate.id === section.id)?.geometry;
    return cut?.kind === 'polygon' && boundaryPlane(cut.polygon) ? { kind: 'section', id: section.id } : null;
  }
  if (selection.kind === 'polygon') {
    const polygon = scenePolygons(scene).find((candidate) => candidate.id === selection.id);
    if (!polygon || hiddenObjects(context.state).polygons.has(polygon.id)) return null;
    return resolvePolygonBoundary(resolveScene(scene), polygon.refs).plane ? { kind: 'polygon', id: polygon.id } : null;
  }
  if (selection.kind === 'mark') {
    const mark = sceneMarks(scene).find((candidate) => candidate.id === selection.id);
    if (!mark || (mark.kind !== 'angle' && mark.kind !== 'right-angle') || hiddenObjects(context.state).marks.has(mark.id)) return null;
    const resolved = resolveScene(scene);
    return markedAngle(mark, resolved) && marksTruth(scene, resolved).get(mark.id)?.state === 'true' ? { kind: 'mark', id: mark.id } : null;
  }
  return null;
}

const sameIds = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/**
 * The place the pointer landed on, but only when it is this very object. The menu is
 * built from a selection and from a hit taken by one and the same click, so they always
 * agree; the check is here so that a point can never be built on a neighbour.
 */
function placeOn(hit: ScenePickHit | null, selection: SceneObjectSelection): ScenePickHit | null {
  if (!hit) return null;
  switch (hit.kind) {
    case 'face':
      return selection.kind === 'face' && sameIds(hit.ids, selection.ids) ? hit : null;
    case 'circle':
      return selection.kind === 'circle' && hit.id === selection.id ? hit : null;
    case 'body':
      return selection.kind === 'body' && hit.id === selection.id ? hit : null;
    case 'line':
      return (selection.kind === 'segment' || selection.kind === 'edge') && sameIds(hit.pointIds, selection.pointIds) ? hit : null;
    case 'axis':
      return selection.kind === 'axis' && hit.axis === selection.axis ? hit : null;
    case 'plane':
      return selection.kind === 'section' && hit.id === selection.id ? hit : null;
  }
}

/**
 * «Поставить точку здесь» — the entry that exists only where the click landed is known.
 *
 * It places exactly the point an ordinary click on this very spot would place: the same
 * snapping to the characteristic points, the same naming, the same answer when the spot
 * is taken. The tool does not change — the teacher was in «Выбрать» and stays there — so
 * the entry goes to a store action of its own instead of the picking actions, which
 * belong to the tools and in «Выбрать» fill the task statement instead of building.
 */
/** The noun an existing related body is offered under: «Выбрать вписанный шар». */
function relatedBodyNoun(request: RelatedBodyRequest): string {
  const inscribed = request.relation === 'inscribed';
  switch (request.guest) {
    case 'sphere':
      return inscribed ? tr('вписанный шар') : tr('описанный шар');
    case 'cylinder':
      return inscribed ? tr('вписанный цилиндр') : tr('описанный цилиндр');
    case 'cone':
      return inscribed ? tr('вписанный конус') : tr('описанный конус');
  }
}

function relatedBodyLabel(request: RelatedBodyRequest): string {
  const inscribed = request.relation === 'inscribed';
  switch (request.guest) {
    case 'sphere':
      return inscribed ? tr('Вписать шар') : tr('Описать шар');
    case 'cylinder':
      return inscribed ? tr('Вписать цилиндр') : tr('Описать цилиндр');
    case 'cone':
      return inscribed ? tr('Вписать конус') : tr('Описать конус');
  }
}

function relatedBodyFaceLabel(request: RelatedBodyRequest): string {
  const inscribed = request.relation === 'inscribed';
  return request.guest === 'cone'
    ? inscribed
      ? tr('Вписать конус с основанием в этой грани')
      : tr('Описать конус с основанием в этой грани')
    : inscribed
      ? tr('Вписать цилиндр с основанием в этой грани')
      : tr('Описать цилиндр с основанием в этой грани');
}

/**
 * «Вписать шар», «Описать цилиндр»: one entry per request, for every surface that offers an
 * inscribed or circumscribed body (the figure card, a base face, a round solid, a polyhedron on
 * points). The label, the refusal and the effect come from `planRelatedBody`, the function the
 * press itself runs (D-072). A body that already stands there is offered for selecting, not built
 * twice; a request the geometry cannot satisfy is disabled with the reason.
 */
function relatedBodyAction(
  scene: Scene,
  request: RelatedBodyRequest,
  options: { menu: boolean; faceLabel?: true; statusHint?: string },
): ObjectAction {
  const plan = planRelatedBody(scene, request);
  const inscribed = request.relation === 'inscribed';
  const id = `${inscribed ? 'inscribe' : 'circumscribe'}-${request.guest}`;
  if (plan.ok && plan.existing) {
    return {
      id,
      group: 'bodies',
      label: tr('Выбрать {{0}}', [relatedBodyNoun(request)]),
      effect: { kind: 'select', selection: { kind: 'body', id: plan.bodyId } },
      menu: options.menu,
    };
  }
  return {
    id,
    group: 'bodies',
    label: options.faceLabel ? relatedBodyFaceLabel(request) : relatedBodyLabel(request),
    effect: dispatch({ type: 'construct-related-body', request }),
    disabled: !plan.ok,
    hint: plan.ok ? options.statusHint : plan.reason,
    ...(plan.ok && options.statusHint ? { hintIsStatus: true as const } : {}),
    menu: options.menu,
  };
}

/** What the figure card offers: a sphere, a cylinder or a cone about or in the figure. */
export function figureBodyActions(context: ObjectActionContext): ObjectAction[] {
  const scene = context.state.scene;
  return figureBodyRequests(scene).map((request) => {
    const bases = request.guest === 'sphere' ? null : figureBaseFaces(scene, request.guest);
    const statusHint = !bases
      ? undefined
      : bases.top
        ? tr('Основания — грани {{0}} и {{1}}; другую пару выберите в свойствах грани.', [
            faceName(scene, bases.base),
            faceName(scene, bases.top),
          ])
        : tr('Основание — грань {{0}}.', [faceName(scene, bases.base)]);
    return relatedBodyAction(scene, request, { menu: false, ...(statusHint ? { statusHint } : {}) });
  });
}

/**
 * What the figure card offers beside its dimensions: pouring a liquid to a level. Completing a tetrahedron to a
 * parallelepiped is not here: it is a method for some problems, not a property of every tetrahedron, so it is asked
 * for by choosing four points.
 */
export function figureCompletionActions(context: ObjectActionContext): ObjectAction[] {
  const scene = context.state.scene;
  const resolved = resolveScene(scene);
  const actions: ObjectAction[] = [];
  if (context.faces.length > 0) {
    const pour = planLiquid(scene, resolved, context.faces, { kind: 'figure' });
    actions.push({
      id: 'pour-liquid',
      label: tr('Налить до уровня'),
      effect: dispatch({ type: 'pour-liquid', target: { kind: 'figure' } }),
      disabled: !pour.ok,
      hint: !pour.ok
        ? pour.reason
        : tr('Горизонтальное сечение на середине высоты и многогранник ниже него цвета воды; уровень двигает «Параллельный перенос».'),
    });
  }
  return actions;
}

function placeHereAction(hit: ScenePickHit): ObjectAction {
  return {
    id: 'place-point-here',
    label: tr('Поставить точку здесь'),
    effect: dispatch({ type: 'place-point-at', hit }),
    menu: true,
  };
}

/** How an object is named in a thickness label: accusative, genitive, and «жирный» to match. */
interface ThicknessNoun {
  /** Accusative: «Сделать отрезок жирным», «Сделать прямую жирной». */
  one: string;
  of: string;
  /** Instrumental: «жирным» for a masculine or a neuter word, «жирной» for a feminine one. */
  bold: string;
}

/**
 * Thickness, wherever the object has one. One press, one visible result, and the label
 * says what the next press will do — the same entry raises it and puts it back.
 */
function thicknessAction(noun: ThicknessNoun, bold: boolean | undefined, toggle: Action): ObjectAction {
  return {
    id: 'bold',
    group: 'appearance',
    label: bold ? tr('Обычная толщина {{0}}', [noun.of]) : tr('Сделать {{0}} {{1}}', [noun.one, noun.bold]),
    effect: dispatch(toggle),
    active: Boolean(bold),
    menu: true,
  };
}

function pointActions(state: AppState, id: string): ObjectAction[] {
  const scene = state.scene;
  const point = scene.points.find((candidate) => candidate.id === id);
  if (!point) return [];
  const actions: ObjectAction[] = [
    {
      id: 'start-segment',
      label: tr('Начать отрезок отсюда'),
      effect: dispatch({ type: 'begin-segment-from-point', id }),
      menu: true,
      nextStep: tr('начать отрезок отсюда'),
    },
  ];
  if (isDraggable(point.def)) {
    actions.push({
      id: 'move-point',
      label: tr('Перенести точку'),
      effect: dispatch({ type: 'set-mode', mode: 'move' }),
      // The menu never offers to switch to the tool already in use: the entry would do nothing.
      menu: state.mode !== 'move',
      active: state.mode === 'move',
    });
  }

  // A point on a line or a segment walks along it by exact stops, and everything that hangs on it follows; nothing is written.
  // A midpoint is listed too, refused with the way to a point that can move: a teacher looks for the walk on any point of an edge.
  if (point.def.kind === 'on-line' || point.def.kind === 'ratio' || point.def.kind === 'midpoint') {
    const plan = playbackPlan(scene, id);
    const refusal = playbackRefusal(state) ?? ('reason' in plan ? plan.reason : null);
    actions.push({
      id: 'play-point',
      label: tr('Пройти по прямой'),
      effect: command('play-point'),
      group: 'view',
      menu: true,
      disabled: refusal !== null,
      hint:
        refusal ??
        tr(
          'Точка проходит по прямой через 48 равноотстоящих положений, а всё, что от неё зависит, следует за ней. Чертёж и задача не меняются.',
        ),
    });
  }

  /**
   * A point on a sphere knows its solid, and the solid knows its centre: the antipodal
   * point is defined by that symmetry and stays antipodal when the radius changes.
   */
  const onSphere = point.def.kind === 'sphere-angle' || (point.def.kind === 'on-body' && point.def.surface === 'sphere') ? point.def : null;
  const sphere = onSphere ? scene.bodies.find((body) => body.id === onSphere.bodyId && body.kind === 'sphere') : undefined;
  if (sphere && sphere.kind === 'sphere') {
    const antipodeDef: PointDef = { kind: 'reflect-point', point: point.id, center: sphere.center };
    const antipode = findPointByDefinition(scene, antipodeDef);
    actions.push({
      id: 'antipode',
      label: antipode
        ? tr('Убрать диаметрально противоположную ({{0}})', [displayName(antipode.name)])
        : tr('Добавить диаметрально противоположную'),
      effect: dispatch(antipode ? { type: 'remove-point', id: antipode.id } : { type: 'add-derived-point', def: antipodeDef }),
      active: Boolean(antipode),
      menu: true,
      repeatable: antipode
        ? undefined
        : {
            kind: 'antipode',
            label: tr('диаметрально противоположную точку'),
          },
      nextStep: antipode ? undefined : tr('построить диаметрально противоположную точку'),
    });
  }

  for (const circle of scene.circles) {
    if (!pointBelongsToCircle(scene, circle.id, id)) continue;
    const label = describeCircle(scene, circle);
    actions.push(circleConstructionAction(scene, circle.id, 'radius', tr('Провести радиус: {{0}}', [label]), id));
    actions.push(
      circleConstructionAction(scene, circle.id, 'antipode', tr('Построить диаметрально противоположную точку: {{0}}', [label]), id),
    );
  }

  /**
   * A deletion that takes someone else's work with it asks first and names the loss; the
   * question is attached to every removing entry in one place (`withRemovalConfirmations`),
   * so this entry, the face centre's and the circle centre's cannot word it differently.
   */
  const vertex = point.role === 'vertex';
  actions.push({
    id: 'remove-point',
    label: tr('Удалить {{0}}', [vertex ? tr('вершину') : tr('точку')]),
    effect: dispatch({ type: 'remove-point', id }),
    danger: true,
    menu: true,
  });
  return actions;
}

/**
 * What a straight line offers, whichever kind it is: an edge of the hull and a drawn
 * segment answer the same four questions — where its middle is, how far past its ends it
 * runs, which way it points, and how loud it is drawn.
 *
 * The midpoint is a construction, not a coordinate: `PointDef {kind:'midpoint'}` keeps
 * following both ends through a resize. Ours is recognized by its definition, so a point
 * that merely happens to stand in the middle belongs to someone else and is left alone —
 * the entry says the spot is taken instead of deleting it.
 *
 * The continuation is an action and not a setting for the reason this module's own header
 * gives thickness: at a lesson «продолжить AB до пересечения» is not styling but a
 * gesture — one press with a visible result — and it is the first move of the school trace
 * method. It used to be two big radio buttons in the segment inspector and nothing at all
 * on an edge; a second command model for one thing is what D-072 forbids.
 *
 * Reversal is offered only while the line carries an arrow, because only a vector has a
 * direction. It renames the object as it turns it: reversed, this is the other vector.
 */
function lineActions(
  scene: Scene,
  line: LineFacts,
  commands: {
    bold?: boolean;
    toggleBold: Action;
    toggleExtend: Action;
    /** Turning the arrow round; asked for only while there is an arrow to turn. */
    reverse: Action;
  },
  place: ScenePickHit | null,
): ObjectAction[] {
  const noun = lineNoun(line);
  const def: PointDef = { kind: 'midpoint', a: line.a, b: line.b };
  const midpoint = findPointByDefinition(scene, def);
  const occupant = midpoint ? null : findPointAt(scene, def);
  const actions: ObjectAction[] = [
    {
      id: 'midpoint',
      label: midpoint ? tr('Убрать середину ({{0}})', [displayName(midpoint.name)]) : tr('Добавить середину'),
      effect: dispatch(midpoint ? { type: 'remove-point', id: midpoint.id } : { type: 'add-derived-point', def }),
      active: Boolean(midpoint),
      disabled: Boolean(occupant),
      hint: occupant ? tr('Здесь уже стоит точка {{0}}.', [displayName(occupant.name)]) : undefined,
      menu: true,
      repeatable: midpoint || occupant ? undefined : { kind: 'midpoint', label: tr('середину') },
      nextStep: midpoint ? undefined : tr('построить середину'),
    },
  ];
  if (line.arrow) {
    actions.push({
      id: 'reverse-segment',
      group: 'appearance',
      label: tr('Обратить вектор: {{0}} → {{1}}', [pointName(scene, line.b), pointName(scene, line.a)]),
      effect: dispatch(commands.reverse),
      menu: true,
    });
  }
  actions.push({
    id: 'extend',
    group: 'appearance',
    label: line.extend ? tr('Убрать продолжение') : tr('Продолжить прямую'),
    effect: dispatch(commands.toggleExtend),
    active: Boolean(line.extend),
    // The explanation the removed «Геометрия» fieldset carried, plus the one thing the
    // fieldset never had to say: a vector ends at its arrowhead, so continuing it takes
    // the arrow off rather than drawing past it.
    hint: line.extend
      ? undefined
      : line.arrow
        ? tr(
            'Штриховой линией за оба конца; на продолжении можно ставить точки. Стрелка при этом снимется: вектор за свой конец не продолжается.',
          )
        : tr('Штриховой линией за оба конца; на продолжении можно ставить точки.'),
    menu: true,
    // «продолжить его за концы» — the pronoun agrees with whatever the object is called
    // right now, the same way «Скрыть прямую» does.
    nextStep: line.extend ? undefined : tr('продолжить {{0}} за концы', [noun.pronoun]),
  });
  actions.push(thicknessAction({ one: noun.it, of: noun.of, bold: noun.boldWith }, commands.bold, commands.toggleBold));
  if (place) actions.push(placeHereAction(place));
  return actions;
}

/** The presentation stored for this edge, if a teacher has dressed it at all. */
function edgeStyleOf(scene: Scene, key: string): EdgeStyleOverride | undefined {
  return scene.edgeStyles.find((style) => style.key === key);
}

/**
 * What a topology edge offers.
 *
 * Exactly the line actions and nothing else: an edge comes out of the hull's faces, so
 * there is nothing to delete and nothing to hide (D-030, D-055). The arrow's default end
 * is the second of the two the figure names, so turning it on gives «Вектор A → B» and
 * «Обратить вектор» is what asks for the other direction.
 */
function edgeActions(scene: Scene, key: string, pointIds: readonly [string, string], place: ScenePickHit | null): ObjectAction[] {
  const style = edgeStyleOf(scene, key);
  const line = edgeLine(pointIds, style);
  // The end the arrow does not stand on: reversal is offered only while it stands on one.
  const other = key.split('|').find((end) => end !== style?.arrowTo) ?? pointIds[0];
  return lineActions(
    scene,
    line,
    {
      bold: style?.bold,
      toggleBold: { type: 'toggle-edge-bold', key },
      toggleExtend: { type: 'toggle-edge-extend', key },
      reverse: { type: 'set-edge-arrow', key, to: other },
    },
    place,
  );
}

function segmentActions(context: ObjectActionContext, id: string, place: ScenePickHit | null): ObjectAction[] {
  const state = context.state;
  const scene = state.scene;
  const segment = scene.segments.find((candidate) => candidate.id === id);
  if (!segment) return [];
  // Every label below calls the object by the same noun the heading above them does:
  // «Сделать вектор жирным», «Удалить прямую».
  const noun = lineNoun(segment);
  const actions = lineActions(
    scene,
    segment,
    {
      bold: segment.bold,
      toggleBold: { type: 'toggle-segment-bold', id },
      toggleExtend: { type: 'toggle-segment-extend', id },
      reverse: { type: 'reverse-segment', id },
    },
    place,
  );
  // The way up from a part to the whole: this line is a side of a section, and the
  // section's own actions are not reachable from the line that stands for it otherwise.
  const owner = segment.kind === 'drawn' ? sectionOfSide(scene, resolveScene(scene), context.faces, id) : null;
  if (owner) {
    actions.push({
      id: 'section-of-side',
      group: 'view',
      label: tr('Перейти к {{0}}', [describeSection(scene, owner, 'dative')]),
      effect: { kind: 'select', selection: { kind: 'section', id: owner.id } },
      menu: true,
    });
  }
  // A polyhedron edge is defined by its faces: no construction deletes it.
  if (segment.kind === 'drawn') {
    actions.push({
      id: 'remove-segment',
      label: tr('Удалить {{0}}', [noun.it]),
      effect: dispatch({ type: 'remove-segment', id }),
      danger: true,
      menu: true,
    });
  }
  return actions;
}

function faceActions(context: ObjectActionContext, ids: readonly string[], place: ScenePickHit | null): ObjectAction[] {
  const { state, faces } = context;
  const scene = state.scene;
  const face = findFace(faces, ids);
  if (!face) return [];
  const displayIds = faceRefsForDisplay(scene, face.ids);
  const positionById = new Map(face.ids.map((id, index) => [id, face.positions[index]] as const));
  const displayPositions = displayIds.map((id) => positionById.get(id) as V3);

  /**
   * A construction either exists or it does not, and the label says exactly that. Ours is
   * recognized by its definition: a point that happens to stand in the same place with a
   * different definition belongs to someone else, and removing it here would be a forgery.
   */
  const center = recognizeFaceCenter(displayPositions);
  const centerDef: PointDef | null = center.supported
    ? { kind: 'face-center', refs: [...displayIds], definition: center.definition }
    : null;
  const centerPoint = centerDef ? findPointByDefinition(scene, centerDef) : null;
  const centerOccupant = centerDef && !centerPoint ? findPointAt(scene, centerDef) : null;
  const actions: ObjectAction[] = [
    {
      id: 'face-center',
      label: centerPoint ? tr('Убрать центр грани ({{0}})', [displayName(centerPoint.name)]) : tr('Добавить центр грани'),
      effect: dispatch(
        centerPoint
          ? { type: 'remove-point', id: centerPoint.id }
          : centerDef
            ? { type: 'add-derived-point', def: centerDef }
            : { type: 'set-mode', mode: 'points' },
      ),
      active: Boolean(centerPoint),
      disabled: centerDef === null || Boolean(centerOccupant),
      // What defines this centre — in the same word the solution will use for it.
      hint: centerOccupant
        ? tr('Здесь уже стоит точка {{0}}.', [displayName(centerOccupant.name)])
        : center.supported
          ? center.label
          : center.reason,
      menu: true,
      repeatable: centerPoint || centerDef === null || centerOccupant ? undefined : { kind: 'face-center', label: tr('центр грани') },
      nextStep: centerPoint || centerDef === null ? undefined : tr('построить центр'),
    },
  ];

  for (const kind of ['face-incircle', 'face-circumcircle'] as const) {
    const inscribed = kind === 'face-incircle';
    const { support, existing } = faceCircleOffer(scene, kind, displayIds, displayPositions);
    const word = inscribed ? tr('вписанную окружность') : tr('описанную окружность');
    actions.push({
      id: kind,
      label: existing ? tr('Убрать {{0}}', [word]) : tr('Построить {{0}}', [word]),
      effect: dispatch(existing ? { type: 'remove-circle', id: existing.id } : { type: 'add-face-circle', kind, refs: [...displayIds] }),
      active: Boolean(existing),
      disabled: !existing && !support.supported,
      hint: !existing && !support.supported ? support.reason : undefined,
      menu: true,
      repeatable:
        existing || !support.supported
          ? undefined
          : {
              kind,
              label: inscribed ? tr('вписанную окружность') : tr('описанную окружность'),
            },
      nextStep:
        existing || !support.supported ? undefined : tr('построить {{0}} окружность', [inscribed ? tr('вписанную') : tr('описанную')]),
    });
  }

  /**
   * A point on a face, two ways, and both are needed: a click chooses the spot, while the
   * button serves whoever cannot aim — a board or a keyboard. This is not the centre: the
   * centre is a separate construction above, with a definition of its own.
   */
  const spot = faceSpotParameters(displayPositions.map(vApprox));
  const spotDef: PointDef | null = spot ? { kind: 'on-face', refs: [...displayIds], u: spot.u, v: spot.v } : null;
  const spotPoint = spotDef ? findPointByDefinition(scene, spotDef) : null;
  const spotOccupant = spotDef && !spotPoint ? findPointAt(scene, spotDef) : null;
  const edges = faceEdges(scene, displayIds);
  actions.push({
    id: 'face-spot',
    label: spotPoint ? tr('Убрать точку на грани ({{0}})', [displayName(spotPoint.name)]) : tr('Добавить точку на грани'),
    effect: dispatch(
      spotPoint
        ? { type: 'remove-point', id: spotPoint.id }
        : spotDef
          ? { type: 'add-derived-point', def: spotDef }
          : { type: 'set-mode', mode: 'points' },
    ),
    active: Boolean(spotPoint),
    disabled: spotDef === null || Boolean(spotOccupant),
    hint: spotOccupant
      ? tr('Здесь уже стоит точка {{0}}.', [displayName(spotOccupant.name)])
      : spot
        ? tr('Свободная точка грани: {{0}} по {{1}} и {{2}} по {{3}}. Доли правятся в её свойствах, а саму точку можно перенести.', [
            spot.u,
            edges.along,
            spot.v,
            edges.across,
          ])
        : tr('Точку этой грани кнопкой не поставить — укажите место щелчком.'),
    // The menu says «здесь» instead: it knows the place that was clicked, and this
    // entry does not — it picks a free spot of the face on its own.
    menu: false,
    repeatable: spotPoint || spotDef === null || spotOccupant ? undefined : { kind: 'face-point', label: tr('точку на грани') },
    nextStep: spotPoint || spotDef === null ? undefined : tr('построить точку на грани'),
  });

  // A cylinder on a base of a right prism, a cone on a base of a pyramid: the face names the base.
  for (const request of faceBodyRequests(scene, displayIds))
    actions.push(relatedBodyAction(scene, request, { menu: false, faceLabel: true }));
  if (place) actions.push(placeHereAction(place));
  return actions;
}

function circleConstructionAction(
  scene: Scene,
  id: string,
  construction: CircleConstruction,
  label: string,
  pointId?: string,
): ObjectAction {
  const outcome = constructCircle(scene, id, construction, pointId);
  const complete = outcome.ok && outcome.scene === scene;
  return {
    id: `circle-${construction}${pointId ? `-${id}` : ''}`,
    label,
    effect: dispatch({ type: 'construct-circle', id, construction, pointId }),
    disabled: !outcome.ok || complete,
    hint: !outcome.ok ? outcome.reason : complete ? tr('Уже построено.') : undefined,
    menu: true,
  };
}

/**
 * Everything that can be done to a section.
 *
 * The leading action is “Construct vertices and sides”: the object draws the cut, and a
 * lesson needs letters that can be said out loud. What would be built, what deliberately
 * is not, and why it cannot be, is decided by `planSectionParts` — the same function that
 * words the button, so there is no second command model here (D-072).
 *
 * **A circular cut leads with “Construct center” instead**, because a circle has no corners
 * and a press that offered to build them would be a lie about the object. Its centre is
 * what a class does draw, and `planSectionCenter` words that button the same way.
 *
 * “Find the area of this section” is the bridge into the task, and it asks the very
 * question every other fast route into a task asks before replacing prepared work.
 */
function sectionActions(context: ObjectActionContext, id: string, place: ScenePickHit | null): ObjectAction[] {
  const scene = context.state.scene;
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return [];
  // A plane in space has no polygon, no parts, no centre and no area: it takes a point where
  // the press landed, a thickness and its removal. What it starts is in `multiObjectActions`.
  if (section.target === SPACE_TARGET) {
    return [
      ...(place ? [placeHereAction(place)] : []),
      thicknessAction({ one: tr('плоскость'), of: tr('плоскости'), bold: tr('жирной') }, section.bold, { type: 'toggle-section-bold', id }),
      {
        id: 'remove-section',
        label: tr('Удалить плоскость'),
        effect: dispatch({ type: 'remove-section', id }),
        danger: true,
        menu: true,
      },
    ];
  }
  const resolved = resolveScene(scene);
  const centre = planSectionCenter(scene, resolved, context.faces, id);
  const plan = planSectionParts(scene, resolved, context.faces, id);
  const parts = sectionPartsState(scene, resolved, context.faces, id);
  const stale = parts !== null && parts.stale > 0;
  // A plane that only touches the figure has nothing of its own to build: the vertex or
  // edge it touches is already the figure's. The press is not offered at all, as for the
  // corners of a circle, and the inspector states the contact once instead of this press
  // repeating it as the reason it is disabled.
  const contact = centre === null && sectionIsContact(scene, resolved, context.faces, id);
  // A conic has no corners to name and no area the platform computes: neither press is offered.
  const conic = sectionIsConic(scene, resolved, context.faces, id);

  const actions: ObjectAction[] =
    contact || conic
      ? []
      : centre === null
        ? [
            {
              id: 'section-parts',
              label: plan.ok ? plan.label : tr('Построить вершины и стороны'),
              effect: dispatch({ type: 'add-section-parts', id }),
              disabled: !plan.ok || plan.done,
              hint: !plan.ok
                ? plan.reason
                : plan.alongEdges.length > 0
                  ? tr('{{0}} {{1}} {{2}} по ребру многогранника: отдельной линией {{3}}.', [
                      plan.alongEdges.length === 1 ? tr('Сторона') : tr('Стороны'),
                      plan.alongEdges.join(', '),
                      plan.alongEdges.length === 1 ? tr('идёт') : tr('идут'),
                      plan.alongEdges.length === 1 ? tr('она не проводится') : tr('они не проводятся'),
                    ])
                  : undefined,
              primary: plan.ok && !plan.done,
              menu: true,
              nextStep: plan.ok && !plan.done ? tr('построить вершины и стороны сечения') : undefined,
            },
          ]
        : [
            {
              id: 'section-center',
              label: centre.ok ? centre.label : tr('Построить центр'),
              effect: dispatch({ type: 'add-section-center', id }),
              disabled: !centre.ok || centre.done,
              hint: centre.ok ? undefined : centre.reason,
              primary: centre.ok && !centre.done,
              menu: true,
              nextStep: centre.ok && !centre.done ? tr('построить центр сечения') : undefined,
            },
          ];

  if (centre !== null) actions.push(circlePointAction(resolvedCircleFrame(scene, resolved, id), section.hidden === true));

  if (section.target === undefined && !contact) {
    const solids = planSectionPolyhedra(scene, resolved, context.faces, id);
    actions.push({
      id: 'section-polyhedra',
      group: 'bodies',
      label: tr('Построить два многогранника по разные стороны от плоскости'),
      effect: dispatch({ type: 'add-section-polyhedra', id }),
      disabled: !solids.ok || solids.done,
      hint: !solids.ok ? solids.reason : solids.done ? solids.message : undefined,
      menu: true,
    });
  }

  // The part of a cone or a pyramid cut off by a section parallel to the base: offered only where it is one.
  if (!contact && !conic) {
    const cutOff = planCutOff(scene, resolved, context.faces, id);
    if (cutOff.ok || cutOff.applicable) {
      actions.push({
        id: 'cut-off-body',
        group: 'bodies',
        label: tr('Построить отсечённое тело'),
        effect: dispatch({ type: 'add-cut-off-body', id }),
        disabled: !cutOff.ok || cutOff.done,
        hint: !cutOff.ok ? cutOff.reason : cutOff.done ? cutOff.message : undefined,
        menu: true,
      });
    }
  }

  if (stale && centre === null) {
    actions.push({
      id: 'rebuild-section-parts',
      label: tr('Перестроить вершины и стороны'),
      effect: dispatch({ type: 'rebuild-section-parts', id }),
      // Two causes, one press: the figure changed under the plane, or the plane was moved
      // across the figure. The hint names the one that happened.
      hint: parts?.moved
        ? tr('Плоскость перенесена: построенные вершины и стороны остались на прежнем месте.')
        : tr('Фигура изменилась: часть построенных вершин больше не лежит на своих рёбрах.'),
      hintIsStatus: true,
      menu: true,
    });
  }
  // A moved plane no longer passes through the points a task field would hold, so the
  // bridge into the task waits for the plane to come back — and says so (D-069).
  const shifted = sectionShifted(section);

  actions.push(
    thicknessAction({ one: tr('сечение'), of: tr('сечения'), bold: tr('жирным') }, section.bold, { type: 'toggle-section-bold', id }),
    ...(conic
      ? []
      : [
          {
            id: 'section-area-task',
            group: 'find' as const,
            label: tr('Найти площадь этого сечения'),
            effect: dispatch({ type: 'set-task-from-section', id }),
            confirm: shifted ? undefined : (taskReplacementConfirmation(context.state, 'section') ?? undefined),
            disabled: shifted || undefined,
            hint: shifted ? `${shiftedSectionReason(scene, section)}.` : undefined,
            menu: true,
          },
        ]),
  );
  // A circle has no vertices and no sides, so the press that removes them is not offered
  // at all rather than offered disabled: there is nothing to explain about a question
  // that is not asked (the same rule `hideableRef` follows for a vertex of the figure).
  if (centre === null && !conic) {
    actions.push({
      id: 'remove-section-parts',
      label: tr('Убрать вершины и стороны'),
      /*
       * What the press would take is `own`, not `built`.
       *
       * A corner that fell on a vertex of the figure is named by that vertex and belongs
       * to nobody, so `built` reads 3 for a cut like `ACB₁` of a cube from the moment it
       * is created — and the red button stood ready to remove nothing at all.
       */
      effect: dispatch({ type: 'remove-section-parts', id }),
      disabled: parts === null || parts.own === 0,
      // A disabled entry says why, like every other one in this list.
      hint:
        parts === null
          ? tr('Это сечение — не многоугольник.')
          : parts.own === 0
            ? tr('Вершины и стороны этого сечения ещё не построены.')
            : undefined,
      danger: true,
      menu: true,
    });
  }
  actions.push({
    id: 'remove-section',
    label: tr('Удалить сечение'),
    effect: dispatch({ type: 'remove-section', id }),
    danger: true,
    menu: true,
  });
  return actions;
}

/**
 * A teacher's mark has nothing to build on: it is a claim about its points, so what it offers is its removal.
 * The count of arcs, ticks or arrows and the colour are set in its inspector, and hiding is the ordinary entry
 * every construction gets (D-055).
 */
function markActions(state: AppState, id: string): ObjectAction[] {
  if (!sceneMarks(state.scene).some((mark) => mark.id === id)) return [];
  return [
    {
      id: 'remove-mark',
      label: tr('Удалить отметку'),
      effect: dispatch({ type: 'remove-mark', id }),
      danger: true,
      menu: true,
    },
  ];
}

function circleActions(scene: Scene, id: string, place: ScenePickHit | null): ObjectAction[] {
  const circle = scene.circles.find((candidate) => candidate.id === id);
  if (!circle) return [];
  const actions: ObjectAction[] = [];
  if (circle.kind !== 'center-radius') {
    const centrePoint = findCircleCenter(scene, circle);
    const centered = ensureCircleCenter(scene, id);
    actions.push({
      id: 'circle-centre',
      label: centrePoint ? tr('Убрать центр ({{0}})', [displayName(centrePoint.name)]) : tr('Добавить центр окружности'),
      effect: dispatch(centrePoint ? { type: 'remove-point', id: centrePoint.id } : { type: 'ensure-circle-center', id }),
      active: Boolean(centrePoint),
      disabled: !centered.ok,
      hint: !centered.ok ? centered.reason : undefined,
      menu: true,
      repeatable: centrePoint || !centered.ok ? undefined : { kind: 'circle-center', label: tr('центр окружности') },
      nextStep: centrePoint ? undefined : tr('построить центр окружности'),
    });
    if (circle.kind === 'face-incircle') {
      actions.push(circleConstructionAction(scene, id, 'contacts', tr('Построить точки касания')));
    }
    const radii = circle.kind === 'face-incircle'
      ? tr('Провести радиусы к точкам касания')
      : circle.kind === 'three-point'
        ? tr('Провести радиусы к трём точкам')
        : tr('Провести радиусы к вершинам');
    actions.push(circleConstructionAction(scene, id, 'radii', radii));
  }
  const frame = resolvedCircleFrame(scene, resolveScene(scene), id);
  actions.push(circlePointAction(frame, circle.hidden === true));
  if (place) actions.push(placeHereAction(place));
  actions.push(
    thicknessAction({ one: tr('окружность'), of: tr('окружности'), bold: tr('жирной') }, circle.bold, { type: 'toggle-circle-bold', id }),
    {
      id: 'remove-circle',
      label: tr('Удалить окружность'),
      effect: dispatch({ type: 'remove-circle', id }),
      danger: true,
      menu: true,
    },
  );
  return actions;
}

function circlePointAction(frame: ReturnType<typeof resolvedCircleFrame>, hidden: boolean): ObjectAction {
  return {
    id: 'circle-point',
    label: tr('Поставить точку на окружности'),
    disabled: typeof frame === 'string' || hidden,
    hint: typeof frame === 'string' ? frame : hidden ? tr('Сначала покажите окружность.') : undefined,
    effect: dispatch(
      { type: 'set-mode', mode: 'points' },
      { type: 'set-message', message: tr('Нажмите на окружность, чтобы поставить точку на ней.') },
    ),
    menu: true,
  };
}

function polygonActions(context: ObjectActionContext, id: string): ObjectAction[] {
  const scene = context.state.scene;
  const polygon = scenePolygons(scene).find((candidate) => candidate.id === id);
  if (!polygon) return [];
  const resolved = resolveScene(scene);
  const boundary = resolvePolygonBoundary(resolved, polygon.refs);
  const triangle = polygon.refs.length === 3;
  const noun = triangle ? tr('треугольник') : tr('многоугольник');
  return [
    {
      id: 'transform-polygon',
      label: tr('Построить образ…'),
      effect: command('transform-polygon'),
      disabled: boundary.error !== undefined,
      hint: boundary.error === undefined ? undefined : polygonErrorText(boundary.error),
      menu: true,
    },
    ...(triangle && boundary.positions ? triangleActions(context, polygon, resolved) : []),
    thicknessAction({ one: noun, of: triangle ? tr('треугольника') : tr('многоугольника'), bold: tr('жирным') }, polygon.bold, {
      type: 'toggle-polygon-bold',
      id,
    }),
    {
      id: 'remove-polygon',
      label: triangle ? tr('Удалить треугольник') : tr('Удалить многоугольник'),
      effect: dispatch({ type: 'remove-polygon', id }),
      danger: true,
      menu: true,
    },
  ];
}

/**
 * A polyhedron on chosen points is drawn and measured, never cut or unfolded (D-001), so
 * its own list is short: how heavy the edges are drawn, and the removal. Hiding stands
 * beside them as for every construction; the questions about it are the task entries.
 */
function polyhedronActions(context: ObjectActionContext, id: string): ObjectAction[] {
  const polyhedron = context.state.scene.polyhedra.find((candidate) => candidate.id === id);
  if (!polyhedron) return [];
  const ask = (actionId: string, label: string, kind: PolyhedronTaskKind): ObjectAction => ({
    id: actionId,
    group: 'find',
    label,
    effect: dispatch({ type: 'set-task-from-polyhedron', id, kind }),
    confirm: taskReplacementConfirmation(context.state, kind) ?? undefined,
    menu: true,
  });
  const rebuild = pyramidRebuildAction(context.state.scene, context.faces, polyhedron);
  return [
    ...(rebuild ? [rebuild] : []),
    ask('polyhedron-kind-task', tr('Определить вид этого многогранника'), 'polyhedron-kind'),
    ask('polyhedron-volume-task', tr('Найти объём этого многогранника'), 'solid-volume'),
    ask('polyhedron-surface-task', tr('Найти площадь поверхности этого многогранника'), 'solid-surface-area'),
    ...polyhedronBodyRequests(id).map((request) => relatedBodyAction(context.state.scene, request, { menu: true })),
    thicknessAction({ one: tr('многогранник'), of: tr('многогранника'), bold: tr('жирным') }, polyhedron.bold, {
      type: 'toggle-polyhedron-bold',
      id,
    }),
    {
      id: 'remove-polyhedron',
      label: polyhedron.color === 'water' ? tr('Удалить жидкость') : tr('Удалить многогранник'),
      effect: dispatch({ type: 'remove-polyhedron', id }),
      danger: true,
      menu: true,
    },
  ];
}

function bodyActions(state: AppState, id: string, place: ScenePickHit | null): ObjectAction[] {
  const scene = state.scene;
  const body = scene.bodies.find((candidate) => candidate.id === id);
  if (!body) return [];
  const actions: ObjectAction[] = [];

  /**
   * The axis of a cylinder or a cone is a segment between its own anchor points. Almost
   * every axial-section task needs it drawn, and by hand that is a tool change plus two
   * precise hits on points, one of which the solid itself covers.
   */
  const axisEnds: [string, string] | null =
    body.kind === 'cone' ? [body.base, body.apex] : body.kind === 'sphere' ? null : [body.base, body.top];
  if (axisEnds) {
    const axisSegment =
      scene.segments.find(
        (segment) =>
          segment.kind === 'drawn' &&
          ((segment.a === axisEnds[0] && segment.b === axisEnds[1]) || (segment.a === axisEnds[1] && segment.b === axisEnds[0])),
      ) ?? null;
    actions.push({
      id: 'body-axis',
      label: axisSegment ? tr('Убрать ось') : tr('Провести ось {{0}}{{1}}', [pointName(scene, axisEnds[0]), pointName(scene, axisEnds[1])]),
      effect: dispatch(
        axisSegment ? { type: 'remove-segment', id: axisSegment.id } : { type: 'add-segment', a: axisEnds[0], b: axisEnds[1] },
      ),
      active: Boolean(axisSegment),
      menu: true,
      repeatable: axisSegment ? undefined : { kind: 'body-axis', label: tr('ось тела') },
      nextStep: axisSegment ? undefined : tr('провести ось'),
    });
  }

  /*
   * An axial section is a scene object, not a set of lines (D-092).
   *
   * So "removing" it is the ordinary deletion of a section, and there is no second command for
   * it. A sphere has no entry at all: it has no distinguished plane through the axis (D-083),
   * and there is nothing to explain where the question is not asked.
   */
  if (body.kind !== 'sphere') {
    const axial = axialSectionOf(scene, id);
    actions.push({
      id: 'axial-section',
      label: axial ? tr('Убрать осевое сечение') : tr('Построить осевое сечение'),
      effect: axial ? dispatch({ type: 'remove-section', id: axial.id }) : dispatch({ type: 'add-axial-section', bodyId: id }),
      active: Boolean(axial),
      danger: Boolean(axial),
      hint: axial ? undefined : tr('Плоскость через ось: вершины и стороны сечения строятся вместе с ним.'),
      menu: true,
      repeatable: axial ? undefined : { kind: 'axial-section', label: tr('осевое сечение') },
      nextStep: axial ? undefined : tr('построить осевое сечение'),
    });
  }

  /*
   * A cross-section is an object too, and it is removed by the same «Удалить сечение» (Delete
   * the section).
   *
   * This press used to replace the task statement at once and therefore asked for permission.
   * Now it replaces nothing: an object is built, and it is translated into the task by its own
   * «Найти площадь этого сечения» — with the same confirmation as for a polyhedron.
   */
  if (body.kind !== 'sphere') {
    const transverse = transverseSectionOf(scene, id);
    actions.push({
      id: 'transverse-section',
      label: transverse ? tr('Убрать поперечное сечение') : tr('Построить поперечное сечение'),
      effect: transverse
        ? dispatch({ type: 'remove-section', id: transverse.id })
        : dispatch({ type: 'add-transverse-section', bodyId: id }),
      active: Boolean(transverse),
      danger: Boolean(transverse),
      hint: transverse ? undefined : tr('Плоскость перпендикулярно оси, посередине тела: сечение — круг.'),
      menu: true,
      repeatable: transverse ? undefined : { kind: 'transverse-section', label: tr('поперечное сечение') },
      nextStep: transverse ? undefined : tr('построить поперечное сечение'),
    });
  }

  if (body.kind === 'cylinder' || body.kind === 'cone') {
    const resolved = resolveScene(scene);
    const pour = planLiquid(scene, resolved, computeFigure(scene, resolved).faces, { kind: 'body', id });
    actions.push({
      id: 'pour-liquid',
      label: tr('Налить до уровня'),
      effect: dispatch({ type: 'pour-liquid', target: { kind: 'body', id } }),
      disabled: !pour.ok || pour.done,
      hint: !pour.ok
        ? pour.reason
        : pour.done
          ? pour.message
          : tr('Сечение на середине высоты и часть ниже него цвета воды; уровень двигает «Параллельный перенос».'),
      menu: true,
    });
  }

  for (const { key, def, label, repeatKind } of characteristicPoints(body)) {
    const point = findPointByDefinition(scene, def);
    const occupant = point ? null : findPointAt(scene, def);
    actions.push({
      id: key,
      label: point ? tr('Убрать {{0}} ({{1}})', [label, displayName(point.name)]) : tr('Добавить {{0}}', [label]),
      effect: dispatch(point ? { type: 'remove-point', id: point.id } : { type: 'add-derived-point', def }),
      active: Boolean(point),
      disabled: Boolean(occupant),
      hint: occupant ? tr('Здесь уже стоит точка {{0}}.', [displayName(occupant.name)]) : undefined,
      menu: false,
      repeatable: point || occupant ? undefined : { kind: repeatKind, label },
      nextStep: point ? undefined : tr('построить {{0}}', [label]),
    });
  }

  for (const request of bodyBodyRequests(body)) actions.push(relatedBodyAction(scene, request, { menu: true }));

  actions.push(
    thicknessAction({ one: bodyWord(body.kind), of: bodyWordOf(body.kind), bold: tr('жирным') }, body.bold, {
      type: 'toggle-body-bold',
      id,
    }),
  );
  if (place) actions.push(placeHereAction(place));

  actions.push({
    id: 'remove-body',
    label: tr('Удалить тело'),
    effect: dispatch({ type: 'remove-body', id }),
    danger: true,
    menu: true,
  });
  return actions;
}

/**
 * The characteristic points of a solid. Each is given by its relation to the surface
 * rather than by coordinates: the point stays the pole and stays on the base circle at
 * any radius. A click with snapping lands on the same definitions, and the button is what
 * makes them reachable without aiming — on a board there is no hover to aim by.
 */
function characteristicPoints(body: SceneBody): {
  key: string;
  def: PointDef;
  label: string;
  repeatKind: RepeatableConstructionKind;
}[] {
  return body.kind === 'sphere'
    ? [
        {
          key: 'north',
          repeatKind: 'sphere-north',
          label: tr('верхнюю точку'),
          def: { kind: 'sphere-angle', bodyId: body.id, latitude: '90', longitude: '0' },
        },
        {
          key: 'south',
          repeatKind: 'sphere-south',
          label: tr('нижнюю точку'),
          def: { kind: 'sphere-angle', bodyId: body.id, latitude: '-90', longitude: '0' },
        },
        // Longitude zero makes the angular origin visible, just as the zero-angle rim
        // point does for a cylinder or cone.
        {
          key: 'equator',
          repeatKind: 'sphere-equator',
          label: tr('точку экватора'),
          def: { kind: 'sphere-angle', bodyId: body.id, latitude: '0', longitude: '0' },
        },
      ]
    : [
        {
          key: 'rim',
          repeatKind: 'body-rim',
          label: tr('точку на окружности основания'),
          def: { kind: 'rim-angle', bodyId: body.id, cap: 'base', angle: '0' },
        },
        {
          key: 'rim-opposite',
          repeatKind: 'body-rim-opposite',
          label: tr('противоположную точку основания'),
          def: { kind: 'rim-angle', bodyId: body.id, cap: 'base', angle: '180' },
        },
      ];
}

/**
 * «В условие: Первая прямая (0/2)» — the object goes into a field of the statement from
 * where it is drawn, instead of the round trip through «Выбрать на чертеже» in the right
 * column and back to the figure with the eyes.
 *
 * One entry per unfilled field that takes this object, and what a field takes is not
 * decided here: `slotAcceptsReference` and `slotFilled` are the platform's only answers to
 * «принимает ли» and «заполнено ли», and the click that lands while a field is waiting
 * reads the very same two. The entry then performs exactly that click — `fillSlotActions`
 * makes the field the waiting one and sends the object's own picking action — so filling
 * from the menu, from the drawing and from the placeholder in the statement cannot drift
 * apart, and the jump to the next unfilled field comes along for free, because it lives
 * inside those picking actions.
 *
 * The waiting field goes first and says so: among several offers it is the one the lesson
 * is on right now.
 *
 * These entries belong to the menu alone. The inspector opens next to the right column,
 * where the very same fields already stand with their counters and their chips; two lists
 * of one thing on screen at once would leave the teacher guessing which of them is the
 * statement. The menu is transient and stands at the object instead.
 */
function statementActions(state: AppState, selection: SceneObjectSelection): ObjectAction[] {
  const reference = statementReferenceFor(selection);
  if (!reference) return [];
  const open = getTaskSpec(state.taskKind).slots.filter(
    (slot) => slotAcceptsReference(slot, reference) && !questionFieldFilled(state, slot),
  );
  const waitingFirst = [...open.filter((slot) => slot.key === state.activeSlot), ...open.filter((slot) => slot.key !== state.activeSlot)];
  return waitingFirst.flatMap((slot) => {
    // A field of points shows how much of it is already gathered; a field of a solid has
    // nothing to count — it holds one body or none.
    const counter = slot.target ? '' : ` (${slotIds(state.slots[slot.key]).length}/${slot.count})`;
    const waiting = slot.key === state.activeSlot ? tr(' — ждёт объект') : '';
    const fill = fillSlotActions(slot, reference);
    if (!fill) return [];
    return [
      {
        id: `statement-${slot.key}`,
        label: tr('В условие: {{0}}{{1}}{{2}}', [slot.label, counter, waiting]),
        effect: dispatch(...fill),
        hint: slot.hint,
        menu: true,
      },
    ];
  });
}

/**
 * What the object is in the language of a statement. Naming it as a statement reference is
 * what lets the menu share one rule of acceptance and one filling action with the
 * placeholder in the text (`src/app/slotFill.ts`). A circle names nothing: no field of any
 * task is filled by one.
 */
function statementReferenceFor(selection: SceneObjectSelection): StatementReference | null {
  switch (selection.kind) {
    case 'point':
      return { kind: 'point', pointId: selection.id };
    case 'segment':
    case 'edge':
      return { kind: 'line', a: selection.pointIds[0], b: selection.pointIds[1] };
    case 'face':
      return { kind: 'face', refs: [...selection.ids] };
    case 'body':
      return { kind: 'body', bodyId: selection.id };
    case 'polyhedron':
      return { kind: 'polyhedron', polyhedronId: selection.id };
    case 'circle':
    case 'section':
    case 'polygon':
    case 'polyhedron-face':
    case 'figure':
    case 'axis':
    case 'mark':
      return null;
  }
}

/**
 * The object's context menu: what it gives the statement, its menu-marked actions, and the
 * door into the inspector.
 *
 * A compatible repeat accelerator leads when one exists; statement entries otherwise lead,
 * because filling a field is the most frequent step of a lesson and the menu previously had
 * no answer for it at all. «Свойства…» is the last ordinary entry —
 * after it the destructive ones begin, behind a separator. A hand travelling down the list
 * therefore never meets a deletion before the ordinary actions have run out.
 */
export function objectMenuActions(context: ObjectActionContext, selection: SceneObjectSelection): ObjectAction[] {
  const ordinary = objectActions(context, selection);
  const repeated = repeatAction(context.state.lastConstruction, ordinary);
  const actions = [
    ...(repeated ? [repeated] : []),
    ...statementActions(context.state, selection),
    ...ordinary.filter((action) => action.menu),
  ];
  const properties: ObjectAction = {
    id: 'properties',
    label: tr('Свойства…'),
    effect: command('properties'),
  };
  return [...actions.filter((action) => !action.danger), properties, ...actions.filter((action) => action.danger)];
}

/**
 * Resolve the transient accelerator back to this target's ordinary action.
 *
 * The memory contains only a semantic kind. The effect, disabled state, confirmation,
 * and current target all come from the freshly computed action list, so repeating never
 * retains an object id or creates a second construction path. Removal sides do not carry
 * `repeatable`, hence a construction that already exists cannot produce a duplicate.
 */
function repeatAction(remembered: RepeatableConstructionKind | null, ordinary: readonly ObjectAction[]): ObjectAction | null {
  if (!remembered) return null;
  const current = ordinary.find((action) => action.repeatable?.kind === remembered && !action.disabled && !action.active);
  if (!current || !current.repeatable) return null;
  return {
    ...current,
    id: `repeat-${remembered}`,
    label: tr('Повторить: {{0}}', [current.repeatable.label]),
    menu: true,
    separatorAfter: true,
  };
}

export interface SceneMenuContext {
  state: AppState;
  /** Which drawing is under the pointer: the 3D scene or a flat one. */
  source: 'scene' | 'net' | 'projection';
  /** A figure without faces has nothing to unfold. */
  foldAvailable: boolean;
  /** The figure is currently laid out flat. */
  folded: boolean;
}

/**
 * The menu of the empty background. There is no object here, so the entries speak about
 * the drawing itself: take the last step back, show the whole figure, stand on the
 * isometric view, lay it out flat. They do not duplicate the rail for duplication's sake —
 * this is what a hand reaches for without leaving the drawing. Styling does not move
 * here: it is a row of switches, not an action.
 */
export function sceneMenuActions(context: SceneMenuContext): ObjectAction[] {
  const { state, source, foldAvailable, folded } = context;
  /**
   * Restoring what is hidden. The entry appears only when there is something to restore, and
   * stands on every drawing: an object can be hidden from the menu of any of the three, and
   * it must be possible to restore it from the same place — a hidden object can no longer be
   * caught with a right click.
   */
  const showAll: ObjectAction[] = !hasHiddenObjects(state)
    ? []
    : [
        {
          id: 'show-all',
          label: tr('Показать всё скрытое'),
          effect: dispatch({ type: 'show-all-objects' }),
          menu: true,
        },
      ];
  if (source !== 'scene') {
    return [
      {
        id: 'fit-flat',
        label: source === 'net' ? tr('Вписать развёртку') : tr('Вписать чертёж'),
        effect: command('fit-flat'),
        menu: true,
      },
      ...showAll,
    ];
  }
  const actions: ObjectAction[] = [];
  actions.push({
    id: 'undo',
    label: tr('Отменить последнее'),
    effect: dispatch({ type: 'undo' }),
    disabled: !canUndo(state),
    hint: canUndo(state) ? undefined : tr('Отменять пока нечего.'),
    menu: true,
  });
  actions.push(...showAll);
  actions.push(
    { id: 'fit-view', label: tr('Вписать фигуру'), effect: command('fit-view'), menu: true },
    { id: 'iso-view', label: tr('Изометрия'), effect: command('iso-view'), menu: true },
  );
  if (foldAvailable) {
    actions.push({
      id: 'toggle-fold',
      label: folded ? tr('Сложить') : tr('Разложить'),
      effect: command('toggle-fold'),
      active: folded,
      menu: true,
    });
  }
  return actions;
}

/** The heading of the background menu: the drawing names itself. */
export function sceneMenuTitle(source: 'scene' | 'net' | 'projection'): string {
  return source === 'net' ? tr('Развёртка') : source === 'projection' ? tr('Выносной чертёж') : tr('Сцена');
}
