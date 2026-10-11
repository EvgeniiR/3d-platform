import { resolveBodies, type ResolvedBody } from '../model/bodies';
import { capabilityError, computeFigure, slotsToPoints, toSolvePoints, type FigureGeometry } from '../model/figure';
import { resolvePolyhedra, type ResolvedPolyhedron } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import type { ResolvedScene } from '../model/types';
import { FIGURE_TARGET, getTaskSpec, slotIds, type Pt } from '../solve/types';
import type { SolveInput } from '../solve/solvers';
import { planeNamingSources } from '../tasks/planeNaming';
import { resolveStatementReference } from '../tasks/statement';
import { questionView } from './lessonAdditions';
import type { AppState } from './store';

/** What a state's scene resolves to, once: the parts every solve input and the drawing both read. */
export interface SolveParts {
  resolved: ResolvedScene;
  geometry: FigureGeometry;
  points: Pt[];
  bodies: ResolvedBody[];
  polyhedra: ResolvedPolyhedron[];
}

export function solveParts(state: Pick<AppState, 'scene'>): SolveParts {
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  return {
    resolved,
    geometry,
    points: toSolvePoints(geometry),
    bodies: resolveBodies(state.scene, resolved),
    polyhedra: resolvePolyhedra(state.scene, resolved),
  };
}

type SolveInputState = Pick<
  AppState,
  'scene' | 'walkthrough' | 'lessonCheckpoint' | 'taskKind' | 'slots' | 'statement' | 'scale'
>;

/** The round bodies as the solver and the task column read them: the caption comes from the statement. */
export function solveBodiesOf(
  state: SolveInputState,
  bodies: readonly ResolvedBody[],
): (NonNullable<SolveInput['bodies']>[number] & { kind: ResolvedBody['kind'] })[] {
  return bodies.flatMap((body) => (body.geometry
    ? [{
        id: body.id,
        kind: body.kind,
        label: resolveStatementReference(state, { kind: 'body', bodyId: body.id }).text,
        geometry: body.geometry,
      }]
    : []));
}

/**
 * The exact task the solvers and the method list receive.
 *
 * The one builder of that input, so the workspace and the proofs of the walkthrough rule read
 * the same thing. It is built from `questionView`: outside the walkthrough that is the scene
 * itself and nothing below is filtered; inside it, what the teacher drew after the walkthrough
 * began and the question does not name is absent — from the scene, the points, the polyhedra,
 * the bodies and the names planes are given (D-024). Solvers read everything they receive
 * (reserved names, the letters a coincident point lends a constructed one, the school proof's
 * second pass over every point), so a key that ignored an addition while the solver still saw
 * it would leave a stale solution on screen. Hence both are pruned, and only for additions.
 */
export function buildSolveInput(state: SolveInputState, parts: SolveParts = solveParts(state)): SolveInput {
  const scene = questionView(state);
  const pruned = scene !== state.scene;
  const pointIds = pruned ? new Set(scene.points.map((point) => point.id)) : null;
  const points = pointIds ? parts.points.filter((point) => pointIds.has(point.id)) : parts.points;
  const bodyIds = pruned ? new Set(scene.bodies.map((body) => body.id)) : null;
  const bodies = solveBodiesOf(state, bodyIds ? parts.bodies.filter((body) => bodyIds.has(body.id)) : parts.bodies);
  const polyhedraIds = pruned ? new Set(scene.polyhedra.map((polyhedron) => polyhedron.id)) : null;
  const polyhedra = polyhedronSolveInputs(
    scene,
    polyhedraIds ? parts.polyhedra.filter((polyhedron) => polyhedraIds.has(polyhedron.id)) : parts.polyhedra,
  );
  // A point of the task that failed to resolve is refused by its own reason, not by the
  // count of the points left — which is what a followed answer shows when a ratio is
  // being typed (D-024).
  const { slots, planes, unresolved } = slotsToPoints(state.slots, points, parts.resolved);
  const targets: Record<string, string> = {};
  for (const slot of getTaskSpec(state.taskKind).slots) {
    if (slot.target) targets[state.taskKind] = slotIds(state.slots[slot.key])[0] ?? FIGURE_TARGET;
  }
  return {
    slots,
    planes,
    targets,
    bodies,
    polyhedra,
    faces: parts.geometry.faces.map((face) => face.positions),
    surfaceError: capabilityError(parts.geometry.analysis, 'sections'),
    unresolved,
    allPoints: points,
    scene,
    planeNames: planeNamingSources(
      scene,
      state.taskKind,
      state.slots,
      state.statement.mode === 'scene' ? state.statement.nodes : [],
      points,
    ),
  };
}
