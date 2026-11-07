/** Handlers for the sketch (the schematic drawing outside the exact model): every action touches only `scene.sketch` and the pending sketch picks. */
import { plural } from '../../i18n/plural';
import { tr } from '../../i18n/messages';

import { displayName } from '../../math/format';
import { getSketchPreset } from '../../model/sketchPresets';
import {
  addSketchBlob,
  addSketchLabel,
  addSketchLine,
  addSketchPoint,
  deleteSketchBlob,
  deleteSketchLabel,
  deleteSketchLineWithOwnedPoints,
  deleteSketchPoint,
  editSketchLabel,
  emptySketch,
  isSketchEmpty,
  moveSketchBlob,
  moveSketchLabel,
  moveSketchPoint,
  relabelSketchBlob,
  renameSketchPoint,
  addSketchAngle,
  addSketchArea,
  addSketchCircle,
  addSketchStroke,
  sketchLineMidpoint,
  sketchPointAt,
  captionSketchLine,
  reverseSketchLineIssue,
  setSketchLineKindIssue,
  deleteSketchAngle,
  deleteSketchArea,
  deleteSketchCircle,
  deleteSketchStroke,
  deleteSketchObjects,
  duplicateSketchObjects,
  moveSketchCircle,
  moveSketchObjects,
  moveSketchStroke,
  relabelSketchAngle,
  reverseSketchLine,
  reshapeSketchBlob,
  setSketchAngleArcs,
  setSketchAngleSquare,
  setSketchAreaStyle,
  setSketchAccent,
  setSketchCircleStyle,
  setSketchLineDashed,
  setSketchLineEqualMarks,
  setSketchLineKind,
  setSketchLineOccludedByList,
  setSketchLineParallelMarks,
  setSketchLinePerpendicularTo,
  setSketchLabelPlacement,
  sketchLabelPlacement,
  setSketchStrokeArrow,
  setSketchStrokeDashed,
  sketchAreaIssue,
  sketchObjectsMoveIssue,
  sketchPointMoveIssue,
  transformSketchBlob,
  transformSketchCircle,
  type SketchBlobGeometry,
  type SketchAnchoredLabelKind,
  type SketchAreaIssue,
  type SketchObjectKind,
  type SketchObjectRef,
} from '../../model/sketch';
import type { Sketch, SketchArea, SketchCircle, SketchLine } from '../../model/types';
import { finiteVec2, sceneWithSketch } from './common';
import { note, undoable, undoableAs } from './messages';
import { cancelPendingSketchAngle, cancelPendingSketchLine } from './pending';
import type { AppState, Handlers, SketchDragTarget } from './types';

export type SketchAction =
  | { type: 'add-sketch-point'; x: number; y: number }
  | { type: 'rename-sketch-point'; id: string; name: string }
  | { type: 'remove-sketch-point'; id: string }
  /** A tap on an existing sketch point with the “Construct segment” tool. */
  | { type: 'sketch-draw-point'; id: string }
  /** A tap on empty space with the same tool: a point is placed there first. */
  | { type: 'sketch-draw-at'; x: number; y: number }
  | { type: 'cancel-sketch-line' }
  | { type: 'remove-sketch-line'; id: string }
  | { type: 'set-sketch-line-dashed'; id: string; value: boolean }
  | { type: 'set-sketch-line-kind'; id: string; kind: NonNullable<SketchLine['kind']> }
  | { type: 'reverse-sketch-line'; id: string }
  | { type: 'set-sketch-line-equal-marks'; id: string; value: SketchLine['equalMarks'] }
  | { type: 'set-sketch-line-parallel-marks'; id: string; value: SketchLine['parallelMarks'] }
  | { type: 'set-sketch-line-occluded-by-list'; id: string; blobIds: readonly string[] }
  | { type: 'set-sketch-line-perpendicular-to'; id: string; value?: SketchLine['perpendicularTo'] }
  | { type: 'insert-sketch-preset'; id: string }
  /** Wipes the whole sketch back to empty — one dispatch, one undo step. Refused (no-op) when it is already empty. */
  | { type: 'clear-sketch' }
  | { type: 'caption-sketch-line'; id: string; caption: string }
  | {
      type: 'set-sketch-label-offset';
      kind: SketchAnchoredLabelKind;
      id: string;
      offset: [number, number];
      axis: 'x' | 'y' | 'both';
      /** One focused numeric-field visit; a later visit must start a new Undo step. */
      editKey?: string;
    }
  | { type: 'set-sketch-label-hidden'; kind: SketchAnchoredLabelKind; id: string; value: boolean }
  /** “Add midpoint”: an ordinary sketch point exactly in the middle of a line — see the reducer case. */
  | { type: 'add-sketch-midpoint'; id: string }
  | { type: 'add-sketch-blob'; path: readonly [number, number][] }
  | { type: 'relabel-sketch-blob'; id: string; label: string }
  | { type: 'set-sketch-blob-geometry'; id: string; geometry: SketchBlobGeometry; editKey?: string }
  | { type: 'remove-sketch-blob'; id: string }
  | { type: 'add-sketch-label'; x: number; y: number }
  | { type: 'edit-sketch-label'; id: string; text: string }
  | { type: 'remove-sketch-label'; id: string }
  /** Freehand: the traced path, already thinned by `simplifyStroke` (`ui/sketch/sketchStroke.ts`). */
  | { type: 'add-sketch-stroke'; path: readonly [number, number][] }
  | { type: 'set-sketch-stroke-dashed'; id: string; value: boolean }
  | { type: 'set-sketch-stroke-arrow'; id: string; value: boolean }
  | { type: 'remove-sketch-stroke'; id: string }
  /** A circle or ellipse from its centre out — `rx`/`ry` are half-extents, not a drag corner. */
  | { type: 'add-sketch-circle'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'set-sketch-circle-style'; id: string; style: SketchCircle['style'] }
  | {
      type: 'set-sketch-circle-geometry';
      id: string;
      geometry: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>;
      editKey?: string;
    }
  | { type: 'remove-sketch-circle'; id: string }
  /**
   * One tap of “Angle mark” on an existing point: the vertex, then a point on each side.
   * The mark appears on the third — see `pendingSketchAnglePointIds`.
   */
  | { type: 'sketch-angle-pick'; id: string }
  | { type: 'cancel-sketch-angle' }
  | { type: 'relabel-sketch-angle'; id: string; label: string }
  | { type: 'set-sketch-angle-square'; id: string; value: boolean }
  | { type: 'set-sketch-angle-arcs'; id: string; value: 1 | 2 | 3 }
  | { type: 'remove-sketch-angle'; id: string }
  | { type: 'add-sketch-area'; pointIds: readonly string[]; style?: SketchArea['style'] }
  | { type: 'set-sketch-area-style'; id: string; style: SketchArea['style'] }
  | { type: 'remove-sketch-area'; id: string }
  /** “Highlight with color” — see `SketchPoint.accent` in `model/types.ts`. */
  | { type: 'set-sketch-accent'; kind: SketchObjectKind; id: string; value: boolean }
  | { type: 'duplicate-sketch-objects'; refs: readonly SketchObjectRef[]; dx?: number; dy?: number }
  | { type: 'nudge-sketch-objects'; refs: readonly SketchObjectRef[]; dx: number; dy: number }
  | { type: 'remove-sketch-objects'; refs: readonly SketchObjectRef[] }
  | { type: 'sketch-drag-start'; target: SketchDragTarget }
  | { type: 'sketch-drag-move'; target: SketchDragTarget; dx: number; dy: number }
  | { type: 'sketch-circle-transform-move'; id: string; geometry: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'> }
  | { type: 'sketch-blob-reshape-move'; id: string; path: readonly [number, number][]; rotation?: number }
  | { type: 'sketch-drag-end' }
  | { type: 'sketch-drag-cancel' };

/** Every ref a group action names must still be on the sketch. */
function liveSketchObjectRefs(sketch: Sketch, refs: readonly SketchObjectRef[]): boolean {
  return refs.every((ref) => sketchObjectExists(sketch, ref));
}

/** A drag target is live while the object (or every object of a group) is still on the sketch. */
export function liveSketchDragTarget(sketch: Sketch, target: SketchDragTarget): boolean {
  return target.kind === 'objects'
    ? target.refs.length > 0 && liveSketchObjectRefs(sketch, target.refs)
    : sketchObjectExists(sketch, { kind: target.kind, id: target.id });
}

function finiteSketchPath(path: readonly [number, number][], least: number): boolean {
  return path.length >= least && path.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
}

function reconciledSketchPicks(
  state: AppState,
  sketch: Sketch,
): Pick<AppState, 'pendingSketchLineStart' | 'pendingSketchLinePointIds' | 'pendingSketchAnglePointIds'> {
  const live = new Set(sketch.points.map((point) => point.id));
  const lineStart = state.pendingSketchLineStart && live.has(state.pendingSketchLineStart) ? state.pendingSketchLineStart : null;
  return {
    pendingSketchLineStart: lineStart,
    pendingSketchLinePointIds: lineStart ? state.pendingSketchLinePointIds.filter((id) => live.has(id)) : [],
    pendingSketchAnglePointIds: state.pendingSketchAnglePointIds.every((id) => live.has(id)) ? state.pendingSketchAnglePointIds : [],
  };
}

/**
 * Polyline construction: after the second tap the new endpoint immediately becomes the
 * start of the next segment. Tapping it again, Escape, or the visible “Finish” action
 * ends the chain; a lone point created before any segment is still removed on cancel.
 */
function continueSketchLine(state: AppState, sketch: Sketch, id: string, created = false): AppState {
  const createdNow = created ? [id] : [];
  const withSketch: AppState = { ...state, scene: sceneWithSketch(state.scene, sketch) };
  if (state.pendingSketchLineStart === null) {
    return { ...withSketch, pendingSketchLineStart: id, pendingSketchLinePointIds: createdNow, message: null };
  }
  if (state.pendingSketchLineStart === id) return cancelPendingSketchLine(withSketch);
  const added = addSketchLine(sketch, state.pendingSketchLineStart, id, state.sketchDrawKind);
  const nextSketch = added?.sketch ?? sketch;
  return {
    ...withSketch,
    scene: sceneWithSketch(state.scene, nextSketch),
    pendingSketchLineStart: id,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    message: note(tr('Линия построена — укажите следующую точку или завершите ломаную')),
  };
}

function sketchAreaMoveMessage(issue: SketchAreaIssue): string {
  if (issue === 'self-intersection') {
    return tr('Перемещение отменено: точки области должны идти подряд по границе; иначе граница пересекает сама себя');
  }
  if (issue === 'degenerate') return tr('Перемещение отменено: область стала бы вырожденной');
  return tr('Перемещение отменено: граница области стала бы недопустимой');
}

function sketchObjectExists(sketch: Sketch, ref: SketchObjectRef): boolean {
  switch (ref.kind) {
    case 'point':
      return sketch.points.some((point) => point.id === ref.id);
    case 'line':
      return sketch.lines.some((line) => line.id === ref.id);
    case 'blob':
      return sketch.blobs.some((blob) => blob.id === ref.id);
    case 'label':
      return sketch.labels.some((label) => label.id === ref.id);
    case 'stroke':
      return sketch.strokes.some((stroke) => stroke.id === ref.id);
    case 'circle':
      return sketch.circles.some((circle) => circle.id === ref.id);
    case 'angle':
      return sketch.angles.some((angle) => angle.id === ref.id);
    case 'area':
      return sketch.areas.some((area) => area.id === ref.id);
    default:
      return false;
  }
}

export function canonicalSketchDragTarget(target: SketchDragTarget): string {
  if (target.kind !== 'objects') return JSON.stringify([target.kind, target.id]);
  return JSON.stringify([target.kind, [...new Set(target.refs.map((ref) => JSON.stringify([ref.kind, ref.id])))].sort()]);
}

/** The state with this sketch, or the very same state when the sketch did not change. */
function withSketch(state: AppState, sketch: Sketch): AppState {
  return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
}

/**
 * A handler for an action that is one operation on the sketch. The sketch functions return the
 * very same sketch when they change nothing, which keeps the state, and so the history, untouched.
 */
function sketchSetter<A>(update: (sketch: Sketch, action: A) => Sketch): (state: AppState, action: A) => AppState {
  return (state, action) => withSketch(state, update(state.scene.sketch, action));
}

const endSketchDrag = (state: AppState, _action: Extract<SketchAction, { type: 'sketch-drag-end' | 'sketch-drag-cancel' }>): AppState => {
  return state.dragging ? { ...state, dragging: false, dragTransaction: null } : state;
};

export const sketchHandlers: Handlers<SketchAction> = {
  // ─────────────────────── sketch ───────────────────────
  'add-sketch-point': (state, action) => {
    if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
    // The coordinate arrives already resolved — grid, anchor or free — by
    // `SketchPanel`'s own snap preview (`ui/sketch/sketchSnap.ts`), the same «resolve once,
    // reuse for both preview and commit» rule the round-solid surface ladder follows
    // (`docs/architecture/scene.md`, “What is selected under the pointer”). A place that already names an existing point exactly —
    // the anchor snap's own "existing point" candidate — is not a second, unnamed twin:
    // same refusal and message as `pointAtHit` gives the exact scene for the same case.
    const twin = sketchPointAt(state.scene.sketch, action.x, action.y);
    if (twin) return { ...state, message: note(tr('Здесь уже есть точка {{0}}', [displayName(twin.name)])) };
    const added = addSketchPoint(state.scene.sketch, action.x, action.y);
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  /**
   * «Добавить середину» on a chosen line. An ordinary point is placed, as by hand — a sketch
   * has no constraints, and the midpoint will not follow the ends if they are moved later
   * (`sketchLineMidpoint` in `model/sketch.ts` explains why that is more honest than a
   * promise there is nothing to keep). The refusal is exactly the same and in the same words
   * as for a tap on a place where a point already stands: the same `sketchPointAt` check.
   */
  'add-sketch-midpoint': (state, action) => {
    const middle = sketchLineMidpoint(state.scene.sketch, action.id);
    if (!middle) return state;
    const twin = sketchPointAt(state.scene.sketch, middle[0], middle[1]);
    if (twin) return { ...state, message: note(tr('Здесь уже есть точка {{0}}', [displayName(twin.name)])) };
    const added = addSketchPoint(state.scene.sketch, middle[0], middle[1]);
    const placed = added.sketch.points.find((point) => point.id === added.id);
    return {
      ...state,
      scene: { ...state.scene, sketch: added.sketch },
      // The point appears not under the cursor but on the drawing — telling its name is the same
      // as saying «Отрезок проведён к точке B» when constructing without looking.
      message: placed ? note(tr('Поставлена точка {{0}} — середина линии', [displayName(placed.name)])) : null,
    };
  },

  'rename-sketch-point': (state, action) => {
    const trimmed = action.name.trim();
    if (trimmed === '') return state;
    const taken = state.scene.sketch.points.some((p) => p.id !== action.id && p.name === trimmed);
    if (taken) return { ...state, message: note(tr('Имя «{{0}}» уже занято', [trimmed])) };
    const sketch = renameSketchPoint(state.scene.sketch, action.id, trimmed);
    if (sketch === state.scene.sketch) return state;
    return {
      ...state,
      scene: sceneWithSketch(state.scene, sketch),
      message: null,
    };
  },

  'remove-sketch-point': (state, action) => {
    const point = state.scene.sketch.points.find((p) => p.id === action.id);
    if (!point) return state;
    const sketch = deleteSketchPoint(state.scene.sketch, action.id);
    const lost = state.scene.sketch.lines.length - sketch.lines.length;
    return {
      ...state,
      scene: { ...state.scene, sketch },
      ...reconciledSketchPicks(state, sketch),
      message: undoable(
        tr('Точка {{0}} удалена', [point.name]) +
          (lost > 0 ? tr('; вместе с ней {{0}} {{1}} наброска', [lost, plural(lost, tr('линия'), tr('линии'), tr('линий'))]) : ''),
      ),
    };
  },

  'sketch-draw-point': (state, action) => {
    if (!state.scene.sketch.points.some((p) => p.id === action.id)) return state;
    return continueSketchLine(state, state.scene.sketch, action.id);
  },

  'sketch-draw-at': (state, action) => {
    if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
    // Already resolved by `SketchPanel` — see `add-sketch-point`'s own comment above.
    // Landing on an existing point does not reach this action at all: the panel
    // dispatches `sketch-draw-point` with that point's id instead, the same reuse the
    // draw tool already gave a tap on an existing point before this feature.
    //
    // `origin: 'line'` marks this point as the line's own by-product, not something the
    // teacher asked for in its own right — `deleteSketchLineWithOwnedPoints` reads it
    // back when the line goes (see `SketchPoint.origin`).
    const added = addSketchPoint(state.scene.sketch, action.x, action.y, undefined, 'line');
    return continueSketchLine(state, added.sketch, added.id, true);
  },

  'cancel-sketch-line': (state) => {
    return cancelPendingSketchLine(state);
  },

  'remove-sketch-line': (state, action) => {
    const exists = state.scene.sketch.lines.some((l) => l.id === action.id);
    if (!exists) return state;
    // Endpoints drawn just for this line go with it, the same "what disappears with
    // this" the exact scene tells for `removeSegmentsWithOwnedPoints` — a point placed
    // on purpose, or still an end of another line, stays untouched.
    const { sketch, removedPointIds } = deleteSketchLineWithOwnedPoints(state.scene.sketch, action.id);
    const withPoints =
      removedPointIds.length > 0
        ? tr('; вместе с ней {{0}} {{1}}', [removedPointIds.length, plural(removedPointIds.length, tr('точка'), tr('точки'), tr('точек'))])
        : '';
    return {
      ...state,
      scene: { ...state.scene, sketch },
      ...reconciledSketchPicks(state, sketch),
      message: undoable(tr('Линия наброска удалена{{0}}', [withPoints])),
    };
  },

  'set-sketch-line-dashed': sketchSetter((sketch, action) => setSketchLineDashed(sketch, action.id, action.value)),

  'set-sketch-line-kind': (state, action) => {
    if (setSketchLineKindIssue(state.scene.sketch, action.id, action.kind) === 'duplicate') {
      return { ...state, message: note(tr('Такая линия уже существует')) };
    }
    const sketch = setSketchLineKind(state.scene.sketch, action.id, action.kind);
    return withSketch(state, sketch);
  },

  'reverse-sketch-line': (state, action) => {
    if (reverseSketchLineIssue(state.scene.sketch, action.id) === 'duplicate') {
      return { ...state, message: note(tr('Такая линия уже существует')) };
    }
    const sketch = reverseSketchLine(state.scene.sketch, action.id);
    return withSketch(state, sketch);
  },

  'set-sketch-line-equal-marks': sketchSetter((sketch, action) => setSketchLineEqualMarks(sketch, action.id, action.value)),

  'set-sketch-line-parallel-marks': sketchSetter((sketch, action) => setSketchLineParallelMarks(sketch, action.id, action.value)),

  'set-sketch-line-occluded-by-list': sketchSetter((sketch, action) => setSketchLineOccludedByList(sketch, action.id, action.blobIds)),

  'set-sketch-line-perpendicular-to': sketchSetter((sketch, action) => setSketchLinePerpendicularTo(sketch, action.id, action.value)),

  'caption-sketch-line': (state, action) => {
    // Spaces are authored content (for example, `5 см`). Trimming every onChange
    // frame makes it impossible to type such a caption because the intermediate
    // trailing space is discarded before the next character arrives.
    const sketch = captionSketchLine(state.scene.sketch, action.id, action.caption);
    return withSketch(state, sketch);
  },

  'add-sketch-blob': (state, action) => {
    if (!finiteSketchPath(action.path, 3)) return state;
    const added = addSketchBlob(state.scene.sketch, action.path);
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  'relabel-sketch-blob': sketchSetter((sketch, action) => relabelSketchBlob(sketch, action.id, action.label)),

  'set-sketch-blob-geometry': sketchSetter((sketch, action) => transformSketchBlob(sketch, action.id, action.geometry)),

  'remove-sketch-blob': (state, action) => {
    if (!state.scene.sketch.blobs.some((b) => b.id === action.id)) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: deleteSketchBlob(state.scene.sketch, action.id) },
      message: undoable(tr('Облако плоскости удалено')),
    };
  },

  'add-sketch-label': (state, action) => {
    if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
    // Already resolved by `SketchPanel` — see `add-sketch-point`'s own comment above;
    // a label shares the same grid-precision policy as a point, gated by the same
    // `sketchGridSnap` toggle, so turning it off gives genuinely freehand text too.
    const added = addSketchLabel(state.scene.sketch, action.x, action.y);
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  'edit-sketch-label': sketchSetter((sketch, action) => editSketchLabel(sketch, action.id, action.text)),

  'remove-sketch-label': (state, action) => {
    if (!state.scene.sketch.labels.some((l) => l.id === action.id)) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: deleteSketchLabel(state.scene.sketch, action.id) },
      message: undoable(tr('Надпись удалена')),
    };
  },

  'add-sketch-stroke': (state, action) => {
    if (!finiteSketchPath(action.path, 2)) return state;
    const added = addSketchStroke(state.scene.sketch, action.path);
    if (!added) return state;
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  'set-sketch-stroke-dashed': sketchSetter((sketch, action) => setSketchStrokeDashed(sketch, action.id, action.value)),

  'set-sketch-stroke-arrow': sketchSetter((sketch, action) => setSketchStrokeArrow(sketch, action.id, action.value)),

  'remove-sketch-stroke': (state, action) => {
    if (!state.scene.sketch.strokes.some((stroke) => stroke.id === action.id)) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: deleteSketchStroke(state.scene.sketch, action.id) },
      message: undoable(tr('Карандашный штрих удалён')),
    };
  },

  'add-sketch-circle': (state, action) => {
    if (![action.cx, action.cy, action.rx, action.ry].every(Number.isFinite)) return state;
    // A drag too small to be a circle leaves nothing behind rather than a dot-sized
    // outline nobody can see or select — `addSketchCircle`'s own `MIN_CIRCLE_RADIUS`.
    const added = addSketchCircle(state.scene.sketch, action.cx, action.cy, action.rx, action.ry);
    if (!added) return state;
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  'set-sketch-circle-style': sketchSetter((sketch, action) => setSketchCircleStyle(sketch, action.id, action.style)),

  'set-sketch-circle-geometry': sketchSetter((sketch, action) => transformSketchCircle(sketch, action.id, action.geometry)),

  'remove-sketch-circle': (state, action) => {
    if (!state.scene.sketch.circles.some((circle) => circle.id === action.id)) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: deleteSketchCircle(state.scene.sketch, action.id) },
      message: undoable(tr('Окружность удалена')),
    };
  },

  /**
   * The three taps of «Пометка угла», in the order the mark is named: the vertex, then a
   * point on each side. Tapping the same point again takes it back — the same "tap the
   * start again to cancel" the line tool already has — and the running hint says which
   * tap comes next, because a tool that silently wants two more taps is a tool a teacher
   * abandons halfway.
   */
  'sketch-angle-pick': (state, action) => {
    if (!state.scene.sketch.points.some((point) => point.id === action.id)) return state;
    const picked = state.pendingSketchAnglePointIds;
    if (picked.includes(action.id)) {
      return { ...state, pendingSketchAnglePointIds: picked.filter((id) => id !== action.id), message: null };
    }
    if (picked.length < 2) {
      const next = [...picked, action.id];
      return {
        ...state,
        pendingSketchAnglePointIds: next,
        message: note(
          next.length === 1 ? tr('Вершина отмечена: щёлкните точку на одной стороне угла') : tr('Теперь точку на второй стороне угла'),
        ),
      };
    }
    const added = addSketchAngle(state.scene.sketch, picked[0], picked[1], action.id);
    if (!added) return { ...state, pendingSketchAnglePointIds: [], message: null };
    // Marking a corner that is already marked hands back the mark that is already there
    // (`addSketchAngle`), so the drawing does not change — and three deliberate taps that
    // visibly do nothing read as a broken tool. Say which mark answered them instead, the
    // way «Линия / ломаная» reports the line it hands back rather than falling silent.
    const existed = added.sketch === state.scene.sketch;
    return {
      ...state,
      scene: { ...state.scene, sketch: added.sketch },
      pendingSketchAnglePointIds: [],
      message: existed ? note(tr('Этот угол уже отмечен — пометка выбрана, а не создана заново')) : null,
    };
  },

  'cancel-sketch-angle': (state) => {
    return cancelPendingSketchAngle(state);
  },

  'relabel-sketch-angle': sketchSetter((sketch, action) => relabelSketchAngle(sketch, action.id, action.label)),

  'set-sketch-angle-square': sketchSetter((sketch, action) => setSketchAngleSquare(sketch, action.id, action.value)),

  'set-sketch-angle-arcs': sketchSetter((sketch, action) => setSketchAngleArcs(sketch, action.id, action.value)),

  'remove-sketch-angle': (state, action) => {
    if (!state.scene.sketch.angles.some((angle) => angle.id === action.id)) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: deleteSketchAngle(state.scene.sketch, action.id) },
      message: undoable(tr('Пометка угла удалена')),
    };
  },

  'add-sketch-area': (state, action) => {
    const issue = sketchAreaIssue(state.scene.sketch, action.pointIds);
    if (issue) {
      const reason =
        issue === 'self-intersection'
          ? tr('точки должны идти подряд по границе; сейчас граница пересекает сама себя')
          : issue === 'degenerate'
            ? tr('выбранные точки лежат почти на одной линии')
            : issue === 'missing-point'
              ? tr('одной из выбранных точек уже нет')
              : tr('нужны хотя бы три разные точки');
      return { ...state, message: note(tr('Область не создана: {{0}}', [reason])) };
    }
    const added = addSketchArea(state.scene.sketch, action.pointIds, action.style);
    if (!added || added.sketch === state.scene.sketch) return state;
    return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
  },

  'set-sketch-area-style': sketchSetter((sketch, action) => setSketchAreaStyle(sketch, action.id, action.style)),

  'remove-sketch-area': (state, action) => {
    const sketch = deleteSketchArea(state.scene.sketch, action.id);
    return sketch === state.scene.sketch
      ? state
      : {
          ...state,
          scene: sceneWithSketch(state.scene, sketch),
          message: undoable(tr('Замкнутая область удалена')),
        };
  },

  'set-sketch-accent': sketchSetter((sketch, action) => setSketchAccent(sketch, action.kind, action.id, action.value)),

  'set-sketch-label-offset': (state, action) => {
    if (!finiteVec2(action.offset)) return state;
    const current = sketchLabelPlacement(state.scene.sketch, action.kind, action.id);
    const sketch = setSketchLabelPlacement(state.scene.sketch, action.kind, action.id, {
      ...(current?.hidden ? { hidden: true as const } : {}),
      offset: action.offset,
    });
    return withSketch(state, sketch);
  },

  'set-sketch-label-hidden': (state, action) => {
    const current = sketchLabelPlacement(state.scene.sketch, action.kind, action.id);
    const sketch = setSketchLabelPlacement(state.scene.sketch, action.kind, action.id, {
      ...(current?.offset ? { offset: current.offset } : {}),
      ...(action.value ? { hidden: true as const } : {}),
    });
    return withSketch(state, sketch);
  },

  'duplicate-sketch-objects': (state, action) => {
    if (!liveSketchObjectRefs(state.scene.sketch, action.refs)) return state;
    const duplicated = duplicateSketchObjects(state.scene.sketch, action.refs, action.dx, action.dy);
    if (duplicated.sketch === state.scene.sketch) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch: duplicated.sketch },
      message: note(duplicated.refs.length > 1 ? tr('Создано копий: {{0}}', [duplicated.refs.length]) : tr('Создана копия')),
    };
  },

  'nudge-sketch-objects': (state, action) => {
    if (!liveSketchObjectRefs(state.scene.sketch, action.refs)) return state;
    const issue = sketchObjectsMoveIssue(state.scene.sketch, action.refs, action.dx, action.dy);
    if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
    const sketch = moveSketchObjects(state.scene.sketch, action.refs, action.dx, action.dy);
    return withSketch(state, sketch);
  },

  'remove-sketch-objects': (state, action) => {
    if (!liveSketchObjectRefs(state.scene.sketch, action.refs)) return state;
    const sketch = deleteSketchObjects(state.scene.sketch, action.refs);
    if (sketch === state.scene.sketch) return state;
    return {
      ...state,
      scene: { ...state.scene, sketch },
      ...reconciledSketchPicks(state, sketch),
      message: undoable(action.refs.length > 1 ? tr('Удалено объектов: {{0}}', [action.refs.length]) : tr('Объект наброска удалён')),
    };
  },

  'sketch-drag-start': (state) => {
    return { ...state, dragging: true, message: null };
  },

  'sketch-drag-move': (state, action) => {
    const { target, dx, dy } = action;
    const sketch = state.scene.sketch;
    let nextSketch: Sketch;
    switch (target.kind) {
      case 'objects': {
        const issue = sketchObjectsMoveIssue(sketch, target.refs, dx, dy);
        if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
        nextSketch = moveSketchObjects(sketch, target.refs, dx, dy);
        break;
      }
      case 'point': {
        const point = sketch.points.find((p) => p.id === target.id);
        if (!point) return state;
        const issue = sketchPointMoveIssue(sketch, target.id, point.x + dx, point.y + dy);
        if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
        nextSketch = moveSketchPoint(sketch, target.id, point.x + dx, point.y + dy);
        break;
      }
      case 'label': {
        const label = sketch.labels.find((l) => l.id === target.id);
        if (!label) return state;
        nextSketch = moveSketchLabel(sketch, target.id, label.x + dx, label.y + dy);
        break;
      }
      case 'stroke':
        if (!sketch.strokes.some((stroke) => stroke.id === target.id)) return state;
        nextSketch = moveSketchStroke(sketch, target.id, dx, dy);
        break;
      case 'circle':
        if (!sketch.circles.some((circle) => circle.id === target.id)) return state;
        nextSketch = moveSketchCircle(sketch, target.id, dx, dy);
        break;
      case 'blob':
        if (!sketch.blobs.some((blob) => blob.id === target.id)) return state;
        nextSketch = moveSketchBlob(sketch, target.id, dx, dy);
        break;
      default:
        return state;
    }
    return nextSketch === sketch ? state : { ...state, scene: sceneWithSketch(state.scene, nextSketch) };
  },

  'sketch-circle-transform-move': sketchSetter((sketch, action) => transformSketchCircle(sketch, action.id, action.geometry)),

  'sketch-blob-reshape-move': sketchSetter((sketch, action) => reshapeSketchBlob(sketch, action.id, action.path, action.rotation)),

  'sketch-drag-end': endSketchDrag,

  'sketch-drag-cancel': endSketchDrag,

  'insert-sketch-preset': (state, action) => {
    const preset = getSketchPreset(action.id);
    if (!preset) return state;
    // A scheme put over a drawing replaces it; the question before the press promised the way back.
    return {
      ...state,
      scene: { ...state.scene, sketch: preset.build() },
      message: isSketchEmpty(state.scene.sketch) ? null : undoableAs(tr('Заменено'), tr('Набросок заменён схемой «{{0}}»', [preset.title])),
    };
  },

  // «Очистить набросок» (`SketchOverview`): the UI only offers this button while
  // `!isSketchEmpty`, but the guard is repeated here so a stray dispatch can never turn
  // an already-empty sketch into a spurious undo step.
  'clear-sketch': (state) => {
    if (isSketchEmpty(state.scene.sketch)) return state;
    return { ...state, scene: { ...state.scene, sketch: emptySketch() }, message: undoable(tr('Набросок очищен')) };
  },
};
