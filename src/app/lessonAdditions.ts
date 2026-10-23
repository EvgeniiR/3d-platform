import { definitionBodyId, definitionCircleId, definitionRefs } from '../model/definitions';
import { bodyAnchorIds, segmentId } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { FIGURE_TARGET, slotIds, type SlotValue, type TaskKind } from '../solve/types';
import { statementReferences } from '../tasks/statement';
import type { StatementState } from './document';
import type { AppState } from './store';
import type { StoredSolutionSource } from './solutionProgressTypes';

/**
 * What the teacher drew during the solution walkthrough that the question does not reach
 * (D-024, D-099).
 *
 * The solution is a function of the question — the task, its data and the exact scene
 * (`questionScene`). Inside the walkthrough the teacher draws an auxiliary segment or marks
 * a point for the class without asking a different question, so anything created after the
 * walkthrough began, and named by nothing the question is made of, is drawing: it is left out
 * of the question key and out of what the solver receives, and the answer and the open steps
 * stay. Outside the walkthrough nothing is left out: the same scene object goes everywhere.
 */
export interface LessonAdditions {
  points: ReadonlySet<string>;
  segments: ReadonlySet<string>;
  circles: ReadonlySet<string>;
  polyhedra: ReadonlySet<string>;
  sections: ReadonlySet<string>;
  bodies: ReadonlySet<string>;
}

const NONE: LessonAdditions = {
  points: new Set(),
  segments: new Set(),
  circles: new Set(),
  polyhedra: new Set(),
  sections: new Set(),
  bodies: new Set(),
};

function isEmpty(additions: LessonAdditions): boolean {
  return (
    additions.points.size === 0 &&
    additions.segments.size === 0 &&
    additions.circles.size === 0 &&
    additions.polyhedra.size === 0 &&
    additions.sections.size === 0 &&
    additions.bodies.size === 0
  );
}

interface Cached {
  taskKind: TaskKind;
  excluded: LessonAdditions;
}

// Scene records are immutable, so a result is valid for as long as its four inputs are the
// same objects; the weak maps keep no old lesson history alive.
const byScene = new WeakMap<Scene, WeakMap<Scene, WeakMap<object, WeakMap<object, Cached>>>>();

/**
 * Additions since the checkpoint that nothing in the question reaches. Empty when `checkpoint`
 * is the scene itself.
 *
 * An object is an addition when its id is absent from the checkpoint scene. A `vertex`-role
 * point is never one: it changes the figure, which is the question as ever. The question
 * reaches an object when it is a checkpoint object still on the drawing, is held by the task
 * data (a field's points, bodies and polyhedra, a plane's construction), is named by a token of
 * the linked statement, or is something a reached object is built from — a point's definition,
 * a circle's or a polyhedron's points, a body's anchors. So an addition that a checkpoint
 * object has been re-attached to, or that the task or the statement now names, is part of the
 * question and invalidates the solution as any edit of it would.
 */
export function excludedLessonAdditions(
  scene: Scene,
  checkpoint: Scene,
  taskKind: TaskKind,
  slots: Record<string, SlotValue>,
  statement: StatementState,
): LessonAdditions {
  if (scene === checkpoint) return NONE;
  let byCheckpoint = byScene.get(scene);
  if (!byCheckpoint) byScene.set(scene, (byCheckpoint = new WeakMap()));
  let bySlots = byCheckpoint.get(checkpoint);
  if (!bySlots) byCheckpoint.set(checkpoint, (bySlots = new WeakMap()));
  let byStatement = bySlots.get(slots);
  if (!byStatement) bySlots.set(slots, (byStatement = new WeakMap()));
  const cached = byStatement.get(statement);
  if (cached && cached.taskKind === taskKind) return cached.excluded;
  const excluded = computeExcluded(scene, checkpoint, slots, statement);
  byStatement.set(statement, { taskKind, excluded });
  return excluded;
}

function computeExcluded(scene: Scene, checkpoint: Scene, slots: Record<string, SlotValue>, statement: StatementState): LessonAdditions {
  const had = {
    points: new Set(checkpoint.points.map((point) => point.id)),
    segments: new Set(checkpoint.segments.map((segment) => segment.id)),
    circles: new Set(checkpoint.circles.map((circle) => circle.id)),
    polyhedra: new Set(checkpoint.polyhedra.map((polyhedron) => polyhedron.id)),
    sections: new Set(checkpoint.sections.map((section) => section.id)),
    bodies: new Set(checkpoint.bodies.map((body) => body.id)),
  };
  const pointsById = new Map(scene.points.map((point) => [point.id, point]));
  const circlesById = new Map(scene.circles.map((circle) => [circle.id, circle]));
  const polyhedraById = new Map(scene.polyhedra.map((polyhedron) => [polyhedron.id, polyhedron]));
  const bodiesById = new Map(scene.bodies.map((body) => [body.id, body]));

  const reached = {
    points: new Set<string>(),
    segments: new Set<string>(),
    circles: new Set<string>(),
    polyhedra: new Set<string>(),
    bodies: new Set<string>(),
  };
  const queue: { kind: 'point' | 'circle' | 'polyhedron' | 'body'; id: string }[] = [];
  const reach = (kind: 'point' | 'circle' | 'polyhedron' | 'body', id: string): void => {
    const set =
      kind === 'point' ? reached.points : kind === 'circle' ? reached.circles : kind === 'polyhedron' ? reached.polyhedra : reached.bodies;
    if (set.has(id)) return;
    set.add(id);
    queue.push({ kind, id });
  };

  // Seeds: the checkpoint's own objects, the figure's vertices, the task data, the statement.
  for (const point of scene.points) if (had.points.has(point.id) || point.role === 'vertex') reach('point', point.id);
  for (const circle of scene.circles) if (had.circles.has(circle.id)) reach('circle', circle.id);
  for (const polyhedron of scene.polyhedra) if (had.polyhedra.has(polyhedron.id)) reach('polyhedron', polyhedron.id);
  for (const body of scene.bodies) if (had.bodies.has(body.id)) reach('body', body.id);

  // A field holds point ids, or the id of a body or a polyhedron; the figure is no object.
  const named = (id: string): void => {
    if (id === FIGURE_TARGET) return;
    if (pointsById.has(id)) reach('point', id);
    else if (bodiesById.has(id)) reach('body', id);
    else if (polyhedraById.has(id)) reach('polyhedron', id);
    else if (circlesById.has(id)) reach('circle', id);
  };
  for (const value of Object.values(slots)) for (const id of slotIds(value)) named(id);
  for (const reference of statementReferences(statement)) {
    switch (reference.kind) {
      case 'point':
        reach('point', reference.pointId);
        break;
      case 'line':
        reach('point', reference.a);
        reach('point', reference.b);
        reached.segments.add(segmentId(reference.a, reference.b));
        break;
      case 'face':
        for (const id of reference.refs) reach('point', id);
        break;
      case 'body':
        reach('body', reference.bodyId);
        break;
      case 'polyhedron':
        reach('polyhedron', reference.polyhedronId);
        break;
      default:
        break;
    }
  }

  // Closure: what a reached object is built from is reached too.
  while (queue.length > 0) {
    const { kind, id } = queue.pop()!;
    switch (kind) {
      case 'point': {
        const point = pointsById.get(id);
        if (!point) break;
        for (const ref of definitionRefs(point.def)) reach('point', ref);
        const circleId = definitionCircleId(point.def);
        if (circleId !== null) reach('circle', circleId);
        const bodyId = definitionBodyId(point.def);
        if (bodyId !== null) reach('body', bodyId);
        break;
      }
      case 'circle':
        for (const ref of circlesById.get(id)?.refs ?? []) reach('point', ref);
        break;
      case 'polyhedron':
        for (const ref of polyhedraById.get(id)?.refs ?? []) reach('point', ref);
        break;
      case 'body': {
        const body = bodiesById.get(id);
        if (body) for (const anchor of bodyAnchorIds(body)) reach('point', anchor);
        break;
      }
    }
  }

  const excluded: LessonAdditions = {
    points: new Set(scene.points.filter((point) => !reached.points.has(point.id)).map((point) => point.id)),
    segments: new Set(
      scene.segments.filter((segment) => !had.segments.has(segment.id) && !reached.segments.has(segment.id)).map((segment) => segment.id),
    ),
    circles: new Set(scene.circles.filter((circle) => !reached.circles.has(circle.id)).map((circle) => circle.id)),
    polyhedra: new Set(scene.polyhedra.filter((polyhedron) => !reached.polyhedra.has(polyhedron.id)).map((polyhedron) => polyhedron.id)),
    // No task field holds a section: the plane is what a field names, never the object.
    sections: new Set(scene.sections.filter((section) => !had.sections.has(section.id)).map((section) => section.id)),
    bodies: new Set(scene.bodies.filter((body) => !reached.bodies.has(body.id)).map((body) => body.id)),
  };
  return isEmpty(excluded) ? NONE : excluded;
}

const pruned = new WeakMap<LessonAdditions, WeakMap<Scene, Scene>>();

/**
 * The same scene object when nothing is excluded; otherwise a copy without the excluded
 * objects. Cached, so questions and solvers that key on the scene's identity keep hitting.
 */
export function withoutLessonAdditions(scene: Scene, excluded: LessonAdditions): Scene {
  if (isEmpty(excluded)) return scene;
  let byScene = pruned.get(excluded);
  if (!byScene) pruned.set(excluded, (byScene = new WeakMap()));
  const known = byScene.get(scene);
  if (known) return known;
  const copy: Scene = {
    ...scene,
    points: scene.points.filter((point) => !excluded.points.has(point.id)),
    segments: scene.segments.filter((segment) => !excluded.segments.has(segment.id)),
    circles: scene.circles.filter((circle) => !excluded.circles.has(circle.id)),
    polyhedra: scene.polyhedra.filter((polyhedron) => !excluded.polyhedra.has(polyhedron.id)),
    sections: scene.sections.filter((section) => !excluded.sections.has(section.id)),
    bodies: scene.bodies.filter((body) => !excluded.bodies.has(body.id)),
  };
  byScene.set(scene, copy);
  return copy;
}

type QuestionViewSource = Pick<AppState, 'scene' | 'walkthrough' | 'lessonCheckpoint' | 'taskKind' | 'slots' | 'statement'>;

const sourceSeeds = new WeakMap<Scene, WeakMap<StoredSolutionSource, Scene>>();

/** Reuses the ordinary reachability closure over current definitions and untrusted saved membership. */
export function sourceSceneFromMembership(
  state: Pick<AppState, 'scene' | 'taskKind' | 'slots' | 'statement'>,
  source: StoredSolutionSource,
): Scene {
  let seeds = sourceSeeds.get(state.scene);
  if (!seeds) sourceSeeds.set(state.scene, (seeds = new WeakMap()));
  let seed = seeds.get(source);
  if (!seed) {
    seed = { ...state.scene };
    for (const key of ['points', 'segments', 'circles', 'polyhedra', 'sections', 'bodies'] as const) {
      const included = new Set(source[key]);
      Object.assign(seed, { [key]: state.scene[key].filter(({ id }) => included.has(id)) });
    }
    seeds.set(source, seed);
  }
  return withoutLessonAdditions(state.scene, excludedLessonAdditions(state.scene, seed, state.taskKind, state.slots, state.statement));
}

/** What questions and solvers read: the scene itself outside the walkthrough. */
export function questionView(state: QuestionViewSource): Scene {
  if (state.walkthrough === null || state.lessonCheckpoint === null) return state.scene;
  if (state.lessonCheckpoint.questionSource) return sourceSceneFromMembership(state, state.lessonCheckpoint.questionSource);
  const excluded = excludedLessonAdditions(
    state.scene,
    state.lessonCheckpoint.document.scene,
    state.taskKind,
    state.slots,
    state.statement,
  );
  return withoutLessonAdditions(state.scene, excluded);
}
