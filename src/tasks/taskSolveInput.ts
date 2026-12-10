/**
 * The one assembly of the solver's input (`assembleSolveInput`) and the solutions of a task
 * that is not on the board.
 */
import type { SolidMeasureOptions } from '../solve/solidMeasureOptions';
import type { StatementState } from '../app/document';
import { PLAIN_SCALE, type MeasureScale } from '../math/dimension';
import { resolveBodies, type ResolvedBody } from '../model/bodies';
import { solverFrameView } from '../model/frameView';
import { capabilityError, computeFigure, slotsToPoints, toSolvePoints, type FigureGeometry } from '../model/figure';
import { resolvePolyhedra, type ResolvedPolyhedron } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/resolveScene';
import type { ResolvedScene, Scene } from '../model/types';
import type { RouteCode } from '../solve/routes';
import type { Chapter } from '../solve/claim/types';
import { solve } from '../solve/solvers';
import {
  taskTargets,
  type Pt,
  type SlotValue,
  type SolutionMethod,
  type SolveOutcome,
  type TaskKind,
  type SolveInput,
} from '../solve/types';
import { planeNamingSources } from './planeNaming';
import { findLibraryTask } from './library';
import { resolveStatementReference, type StatementSource } from './statement';

/** What the input is read from: the part of a document that decides the question. */
export type SolvableTask = StatementSource;

/**
 * What a solve input needs from a task: the scene, the kind and its fields. The statement
 * (it names the round bodies and the planes) and the scale default to an empty plain
 * statement in plain numbers. A fixture that asks about a figure and nothing else leaves the
 * kind out: it then has no object target and no plane the task itself names.
 */
export interface SolveSource {
  scene: Scene;
  taskKind?: TaskKind;
  solidMeasure?: SolidMeasureOptions;
  slots: Record<string, SlotValue>;
  statement?: StatementState;
  scale?: MeasureScale;
}

/** What a scene resolves to, once: the parts every solve input and the drawing both read. */
export interface SolveParts {
  resolved: ResolvedScene;
  geometry: FigureGeometry;
  points: Pt[];
  bodies: ResolvedBody[];
  polyhedra: ResolvedPolyhedron[];
}

export function solveParts(scene: Scene): SolveParts {
  const resolved = resolveScene(scene);
  const geometry = computeFigure(scene, resolved);
  return {
    resolved,
    geometry,
    points: toSolvePoints(geometry),
    bodies: resolveBodies(scene, resolved),
    polyhedra: resolvePolyhedra(scene, resolved),
  };
}

const EMPTY_STATEMENT: StatementState = { mode: 'plain', text: '', edited: false };

/** Curriculum context follows a task's structural source identity, never its wording. */
function taskChapter(statement: StatementState): Chapter {
  const topic =
    statement.mode === 'scene' && statement.generator?.kind === 'library' ? findLibraryTask(statement.generator.taskId)?.topic : undefined;
  return topic === 'volumes' ? 'volumes' : 'perpendicularity';
}

/** The round bodies as the solver and the task column read them: the caption comes from the statement. */
export function solveBodiesOf(
  source: SolveSource,
  bodies: readonly ResolvedBody[],
): (NonNullable<SolveInput['bodies']>[number] & { kind: ResolvedBody['kind'] })[] {
  // A body's caption does not depend on the kind: it is read only to colour a solution on screen.
  const task = {
    ...source,
    taskKind: source.taskKind ?? 'segment-length',
    statement: source.statement ?? EMPTY_STATEMENT,
    scale: source.scale ?? PLAIN_SCALE,
  };
  return bodies.flatMap((body) =>
    body.geometry
      ? [
          {
            id: body.id,
            kind: body.kind,
            label: resolveStatementReference(task, { kind: 'body', bodyId: body.id }).text,
            geometry: body.geometry,
          },
        ]
      : [],
  );
}

/**
 * The exact task every solver receives: the one assembly of a solve input, read by the board,
 * the class variants, the library sweeps and the tests alike, so none of them solves an input
 * the others never build.
 *
 * `options.parts` hands in a scene already resolved (the board resolves it once for the drawing
 * as well). `options.view` is a scene with some of the objects left out (`questionView` in the
 * app: what the teacher drew after the walkthrough began and the question does not name is
 * absent, D-024); the points, bodies and polyhedra are pruned to it and the plane names are
 * given from it, because a solver reads everything it receives (reserved names, the letters a
 * coincident point lends a constructed one) and an addition it still saw would leave a stale
 * solution on screen. The scene the solver holds is then the view,
 * without the points built from the coordinate frame (`solverFrameView`).
 */
export function assembleSolveInput(source: SolveSource, options: { parts?: SolveParts; view?: Scene } = {}): SolveInput {
  const parts = options.parts ?? solveParts(source.scene);
  // The solvers read every definition they receive and have not learned the coordinate frame:
  // a point built from an axis or a frame plane is left out, with what hangs on it (D-102).
  const framed = solverFrameView(options.view ?? source.scene);
  const scene = framed.scene;
  // Leaving out the teacher's marks and solution alone (`solverFrameView`) prunes nothing.
  const pruned = scene.points !== source.scene.points || scene.bodies !== source.scene.bodies || scene.polyhedra !== source.scene.polyhedra;
  const pointIds = pruned ? new Set(scene.points.map((point) => point.id)) : null;
  const points = pointIds ? parts.points.filter((point) => pointIds.has(point.id)) : parts.points;
  const bodyIds = pruned ? new Set(scene.bodies.map((body) => body.id)) : null;
  const bodies = solveBodiesOf(source, bodyIds ? parts.bodies.filter((body) => bodyIds.has(body.id)) : parts.bodies);
  const polyhedraIds = pruned ? new Set(scene.polyhedra.map((polyhedron) => polyhedron.id)) : null;
  const polyhedra = polyhedronSolveInputs(
    scene,
    polyhedraIds ? parts.polyhedra.filter((polyhedron) => polyhedraIds.has(polyhedron.id)) : parts.polyhedra,
  );
  // A point of the task that failed to resolve is refused by its own reason, not by the
  // count of the points left — which is what a followed answer shows when a ratio is
  // being typed (D-024).
  const { slots, planes, unresolved } = slotsToPoints(source.slots, points, parts.resolved, (id) => framed.excluded.get(id));
  const targets: Record<string, string> = {};
  const { taskKind } = source;
  const selectedTargets = taskKind ? taskTargets(taskKind, source.slots) : [];
  const targetSlots = Object.fromEntries(selectedTargets.flatMap(({ key, target }) => (target === null ? [] : [[key, target]])));
  if (taskKind && selectedTargets.length === 1 && selectedTargets[0].target !== null) targets[taskKind] = selectedTargets[0].target;
  const statement = source.statement ?? EMPTY_STATEMENT;
  return {
    slots,
    chapter: taskChapter(statement),
    ...(source.solidMeasure ? { solidMeasure: source.solidMeasure } : {}),
    planes,
    targets,
    targetSlots,
    bodies,
    polyhedra,
    faces: parts.geometry.faces.map((face) => face.positions),
    surfaceError: capabilityError(parts.geometry.analysis, 'sections'),
    unresolved,
    allPoints: points,
    scene,
    planeNames: planeNamingSources(scene, taskKind ?? null, source.slots, statement.mode === 'scene' ? statement.nodes : [], points),
  };
}

/**
 * The input of a task that is not on the board, or `null` when the scene does not resolve (a
 * point has no coordinates: the board draws such a figure with an error and has nothing to hand
 * the solver). The class variants (`classVariants.ts`) solve many such tasks one after another.
 */
export function taskSolveInput(task: SolvableTask): SolveInput | null {
  const parts = solveParts(task.scene);
  if (parts.resolved.errors.length > 0) return null;
  return assembleSolveInput(task, { parts });
}

/** One solution of the task by one method, in the given quantity (`null`: the dimensionless coefficients). */
export function solveTaskWith(
  task: SolvableTask,
  input: SolveInput,
  method: SolutionMethod,
  options: { scale: MeasureScale | null; route?: RouteCode },
): SolveOutcome {
  return solve(task.taskKind, { ...input, method, route: options.route, scale: options.scale });
}
