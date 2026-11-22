/** Handlers for the figure itself: its template and sizes, its points and their coordinates, and a point dragged on the exact drawing. */
import { tr } from '../../i18n/messages';
import { describeRemovalOf, dropMissingFromSlots, removalOf } from '../removal';

import { capitalize, displayName } from '../../math/format';
import { circleClickToPointDef, circlePointFrame } from '../../model/onCircle';
import type { V3 } from '../../math/vec3';
import { vApprox } from '../../math/vec3';
import { dragToDef } from '../../model/drag';
import { bodyTargetToPointDef, isBodySurfaceDef } from '../../model/bodySurface';
import { resolveBodies } from '../../model/bodies';
import type { Vec } from '../../model/onFace';
import { definitionRefs, sameDefinition } from '../../model/definitions';
import { findPointAt, resolveScene } from '../../model/resolveScene';
import { sceneSnapSteps } from '../../model/snapStep';
import {
  addPoint,
  findPoint,
  findPointByDefinition,
  suggestPointName,
  suggestVertexName,
  updatePoint,
  withoutPoint,
} from '../../model/sceneObjects';
import { defaultParams, getTemplate } from '../../model/templates';
import { planTemplateParamChange } from '../../model/templateTransitions';
import type { PointDef } from '../../model/types';
import { createDocumentId } from '../document';
import { builtObject } from './built';
import { hasLiveDefinitionRefs, markEdited } from './common';
import { note, undoable } from './messages';
import { rebuild } from './rebuild';
import type { AppState, Handlers } from './types';

export type FigureAction =
  | { type: 'set-template'; id: string }
  | { type: 'set-template-param'; key: string; value: string }
  /** Give the vertices the template's coordinates back after manual edits. */
  | { type: 'restore-template' }
  | { type: 'reset-figure' }
  | { type: 'set-point-coord'; id: string; axis: 'x' | 'y' | 'z'; value: string }
  | { type: 'rename-point'; id: string; name: string }
  | { type: 'add-vertex' }
  | { type: 'remove-point'; id: string }
  /**
   * `reveal` — the point is the answer to a construction over several objects, so the
   * workspace is handed it (see `AppState.created`).
   *
   * The very same action builds the centre of a face, and there it must *not* be handed
   * over: that press is a toggle on the face — “Add face center” becomes “Remove face center” — and moving the column to the new point would take the teacher away
   * from the object whose button they just pressed, and from the rest of its list. One
   * action, two callers, and the caller that asked for a new object says so.
   */
  | { type: 'add-derived-point'; def: PointDef; name?: string; reveal?: true }
  | {
      type: 'set-point-param';
      id: string;
      key: 'u' | 'v' | 'm' | 'n' | 't' | 'angle' | 'latitude' | 'longitude';
      value: string;
    }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-move'; id: string; at: [number, number, number] }
  | { type: 'drag-end' }
  | { type: 'drag-cancel' }
  | { type: 'refit' };

const endDrag = (state: AppState, _action: Extract<FigureAction, { type: 'drag-end' | 'drag-cancel' }>): AppState => {
  return state.dragging ? { ...state, dragging: false, dragTransaction: null } : state;
};

export const figureHandlers: Handlers<FigureAction> = {
  'set-template': (state, action) => {
    const template = getTemplate(action.id);
    if (!template) return state;
    const rebuilt = rebuild({ ...state, templateId: action.id, templateParams: defaultParams(template) }, { keepWork: true, refit: true });
    // The entry's opening view is document preparation, not part of the scene: Undo takes the scene
    // back and leaves the switches, like any other `set-flag`.
    return template.openingFlags
      ? { ...rebuilt, presentation: { ...rebuilt.presentation, flags: { ...rebuilt.presentation.flags, ...template.openingFlags } } }
      : rebuilt;
  },

  'set-template-param': (state, action) => {
    if (state.templateParams[action.key] === action.value) return state;
    const transition = planTemplateParamChange(state.scene, state.templateId, state.templateParams, action.key, action.value);
    const next = rebuild({ ...state, templateParams: transition.params }, { keepWork: true });
    return transition.error && next.templateError ? { ...next, templateError: transition.error } : next;
  },

  // «Вернуть заготовку» brings back the template's own vertices at the sizes the figure on the
  // drawing was built with. The text in the size fields may be a refused one ("-3"): rebuilding
  // from it would refuse again and the button would do nothing, so the fields return to the
  // sizes of the figure first — the refusal goes away together with the text that caused it.
  'restore-template': (state) => {
    return rebuild({ ...state, templateParams: state.scene.template?.params ?? state.templateParams }, { keepWork: true });
  },

  'reset-figure': (state) => {
    return {
      ...rebuild(state, { keepWork: false, refit: true }),
      // A new problem is a new document with no history: nothing here to take back.
      message: null,
      documentId: createDocumentId(),
      revision: 1,
      classVariants: null,
      provenance: { source: 'new', templateId: state.templateId, libraryTaskId: null },
      dragging: false,
      dragTransaction: null,
      lastConstruction: null,
      created: null,
    };
  },

  'set-point-coord': (state, action) => {
    const point = state.scene.points.find((p) => p.id === action.id);
    if (!point || point.def.kind !== 'coords') return state;
    if (point.def[action.axis] === action.value) return state;
    const def: PointDef = { ...point.def, [action.axis]: action.value };
    return {
      ...state,
      scene: updatePoint(state.scene, action.id, { def }),
      figureEdited: markEdited(state, point.role),
    };
  },

  'rename-point': (state, action) => {
    const point = state.scene.points.find((candidate) => candidate.id === action.id);
    if (!point) return state;
    const trimmed = action.name.trim();
    if (trimmed === '' || point.name === trimmed) return state;
    const taken = state.scene.points.some((p) => p.id !== action.id && p.name === trimmed);
    // The message quotes what was typed, so it stays ASCII like the field itself.
    if (taken) return { ...state, message: note(tr('Имя «{{0}}» уже занято', [trimmed])) };
    return { ...state, scene: updatePoint(state.scene, action.id, { name: trimmed }), message: null };
  },

  'add-vertex': (state) => {
    const name = suggestVertexName(state.scene);
    const added = addPoint(state.scene, {
      name,
      role: 'vertex',
      def: { kind: 'coords', x: '0', y: '0', z: '0' },
    });
    return { ...state, scene: added.scene, figureEdited: markEdited(state, 'vertex') };
  },

  'remove-point': (state, action) => {
    const removed = findPoint(state.scene, action.id);
    if (!removed) return state;
    const scene = withoutPoint(state.scene, action.id);
    // What rested on the point goes along with it: midpoints, centres, points on a face, the
    // segments and sections through it, a solid it held. Staying silent about it is not an
    // option — the loss is easy to miss — and the line is the very list the question before
    // the press showed (`removalOf`).
    const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
    return {
      ...state,
      scene,
      figureEdited: markEdited(state, removed.role),
      slots: dropMissingFromSlots(state, scene),
      pendingSegmentStart:
        state.pendingSegmentStart && scene.points.some((point) => point.id === state.pendingSegmentStart)
          ? state.pendingSegmentStart
          : null,
      pendingSegmentPointIds: state.pendingSegmentPointIds.filter((id) => scene.points.some((point) => point.id === id)),
      message: undoable(
        tr('{{0}} {{1}} удалена', [removed.role === 'vertex' ? tr('Вершина') : tr('Точка'), displayName(removed.name)]) +
          (withIt ? tr('; вместе с ней: {{0}}', [withIt]) : ''),
      ),
    };
  },

  'add-derived-point': (state, action) => {
    if (!hasLiveDefinitionRefs(state.scene, action.def)) return state;
    const requestedName = action.name?.trim();
    if (action.name !== undefined && (requestedName === '' || state.scene.points.some((point) => point.name === requestedName)))
      return state;
    // Asked for the very same construction twice, the platform is refusing over its own
    // work, not over someone else's: `sameDefinition` recognizes «проекция A на AC» as the
    // point already standing in the list, whichever order that row wrote its ends in, and
    // the sentence says which point that is. «Здесь уже есть точка» stays for what it
    // really means — a point built some other way that happens to occupy the place.
    const route = action.def.kind === 'surface-route-crossing';
    const built = findPointByDefinition(state.scene, action.def);
    if (built) {
      return route
        ? {
            ...state,
            created: { kind: 'point', id: built.id },
            message: note(tr('Этот маршрут уже построен')),
          }
        : { ...state, message: note(tr('Эта точка уже построена: {{0}}', [displayName(built.name)])) };
    }
    // A route can run along its hinge or start there. Its dependent point may then
    // coincide with an existing point, while each construction retains its own meaning.
    const twin = route ? null : findPointAt(state.scene, action.def);
    if (twin) return { ...state, message: note(tr('Здесь уже есть точка {{0}}', [displayName(twin.name)])) };
    const name = requestedName ?? suggestPointName(state.scene, action.def);
    const added = addPoint(state.scene, { name, role: 'aux', def: action.def });
    // A point named a centre of a triangle is that centre or it is not built (D-013).
    const failure = route || action.def.kind === 'triangle-point' ? resolveScene(added.scene).byId.get(added.id)?.error : null;
    if (failure) return { ...state, message: note(capitalize(failure)) };
    return action.reveal
      ? builtObject(
          state,
          added.scene,
          { kind: 'point', id: added.id },
          route ? tr('Маршрут по двум граням построен') : tr('Точка {{0}} построена', [displayName(name)]),
        )
      : { ...state, scene: added.scene, message: null };
  },

  'set-point-param': (state, action) => {
    const point = state.scene.points.find((p) => p.id === action.id);
    if (!point) return state;
    // u and v belong to a point on a face, m and n to a point dividing an edge; a foreign parameter is left alone.
    const onFace = point.def.kind === 'on-face' && (action.key === 'u' || action.key === 'v');
    const onEdge = point.def.kind === 'ratio' && (action.key === 'm' || action.key === 'n');
    const onLine = point.def.kind === 'on-line' && action.key === 't';
    const onRim = point.def.kind === 'rim-angle' && action.key === 'angle';
    const onSphere = point.def.kind === 'sphere-angle' && (action.key === 'latitude' || action.key === 'longitude');
    const onSide = point.def.kind === 'side-angle' && (action.key === 'angle' || action.key === 't');
    if (!onFace && !onEdge && !onLine && !onRim && !onSphere && !onSide) return state;
    if (Reflect.get(point.def, action.key) === action.value) return state;
    const def: PointDef = { ...point.def, [action.key]: action.value };
    return { ...state, scene: updatePoint(state.scene, action.id, { def }) };
  },

  'drag-start': (state) => {
    return { ...state, dragging: true, message: null };
  },

  'drag-move': (state, action) => {
    if (!action.at.every(Number.isFinite)) return state;
    const point = findPoint(state.scene, action.id);
    if (!point) return state;
    const resolved = resolveScene(state.scene);
    const refs: Vec[] = [];
    for (const refId of definitionRefs(point.def)) {
      const position = resolved.byId.get(refId)?.position;
      if (!position) return state;
      refs.push(vApprox(position));
    }
    let def: PointDef | null;
    if (point.def.kind === 'on-circle') {
      const circleId = point.def.circleId;
      const circle = state.scene.circles.find((item) => item.id === circleId);
      if (!circle) return state;
      const corners = circle.refs.map((id) => resolved.byId.get(id)?.position);
      if (corners.some((position) => !position)) return state;
      const frame = circlePointFrame(circle, corners as V3[]);
      def = typeof frame === 'string' ? null : circleClickToPointDef(circleId, frame, action.at, { snap: state.faceSnap });
    } else if (isBodySurfaceDef(point.def)) {
      const surfaceDef = point.def;
      const body = resolveBodies(state.scene, resolved).find((item) => item.id === surfaceDef.bodyId);
      def = body?.geometry ? bodyTargetToPointDef(surfaceDef, body.geometry, action.at, { snap: state.faceSnap }) : null;
    } else {
      def = dragToDef(point.def, action.at, {
        refs,
        snap: state.faceSnap,
        step: sceneSnapSteps(state.scene, resolved).free,
      });
    }
    // Snapping makes most frames empty — then the state is not touched at all,
    // and React does not redraw the scene for nothing.
    if (!def || sameDefinition(def, point.def)) return state;
    return {
      ...state,
      scene: updatePoint(state.scene, action.id, { def }),
      figureEdited: markEdited(state, point.role),
    };
  },

  'drag-end': endDrag,

  'drag-cancel': endDrag,

  refit: (state) => {
    return { ...state, refitToken: state.refitToken + 1 };
  },
};
