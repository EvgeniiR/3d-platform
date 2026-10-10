/**
 * The solver's input for a task that is not on the board: the same assembly the board makes
 * (`solveInput` in `App.tsx`, which builds it piece by piece for drawing as well), done in one
 * call for code that has only the document's scene, task and statement in hand — the class
 * variants (`classVariants.ts`) solve many such tasks one after another.
 */
import { resolveBodies } from '../model/bodies';
import { capabilityError, computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import { solve, type SolveInput } from '../solve/solvers';
import { FIGURE_TARGET, getTaskSpec, slotIds } from '../solve/types';
import type { SolutionMethod, SolveOutcome } from '../solve/types';
import type { RouteCode } from '../solve/routes';
import type { MeasureScale } from '../math/dimension';
import { planeNamingSources } from './planeNaming';
import { resolveStatementReference, type StatementSource } from './statement';

/** What the input is read from: the part of a document that decides the question. */
export type SolvableTask = StatementSource;

/**
 * The input of the task, or `null` when the scene does not resolve (a point has no coordinates:
 * the board draws such a figure with an error and has nothing to hand the solver).
 */
export function taskSolveInput(task: SolvableTask): SolveInput | null {
  const resolved = resolveScene(task.scene);
  if (resolved.errors.length > 0) return null;
  const geometry = computeFigure(task.scene, resolved);
  const points = toSolvePoints(geometry);
  const { slots, planes, unresolved } = slotsToPoints(task.slots, points, resolved);
  const targets: Record<string, string> = {};
  for (const slot of getTaskSpec(task.taskKind).slots) {
    if (slot.target) targets[task.taskKind] = slotIds(task.slots[slot.key])[0] ?? FIGURE_TARGET;
  }
  const nodes = task.statement.mode === 'scene' ? task.statement.nodes : [];
  return {
    slots,
    planes,
    targets,
    bodies: resolveBodies(task.scene, resolved).flatMap((body) => body.geometry
      ? [{ id: body.id, kind: body.kind, label: resolveStatementReference(task, { kind: 'body', bodyId: body.id }).text, geometry: body.geometry }]
      : []),
    polyhedra: polyhedronSolveInputs(task.scene, resolvePolyhedra(task.scene, resolved)),
    faces: geometry.faces.map((face) => face.positions),
    surfaceError: capabilityError(geometry.analysis, 'sections'),
    unresolved,
    allPoints: points,
    scene: task.scene,
    planeNames: planeNamingSources(task.scene, task.taskKind, task.slots, nodes, points),
  };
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
