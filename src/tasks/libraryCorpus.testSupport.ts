/**
 * The task library as the tests sweep it: every entry, every method it advertises, solved
 * from the same input the workspace builds, with the figure ready for the flat drawings.
 *
 * Test support only. A sweep over the whole corpus is how the checks of a solution's
 * drawing avoid confirming the one example their author happened to pick.
 */
import type { ProjectionInput } from '../geometry/project';
import type { Solid } from '../geometry/quadric';
import type { Vec } from '../geometry/vec';
import { radToNumber } from '../math/rad';
import { vApprox, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from '../model/bodies';
import { computeFigure, faceBoundaryEdges, slotsToPoints, toSolvePoints, type FigureGeometry } from '../model/figure';
import { resolveScene } from '../model/scene';
import { solve, type SolveInput } from '../solve/solvers';
import { getTaskSpec, type Solution, type SolutionMethod } from '../solve/types';
import { LIBRARY, loadLibraryTask, type LibraryTask } from './library';

export interface LibraryCase {
  task: LibraryTask;
  method: SolutionMethod;
  input: SolveInput;
  geometry: FigureGeometry;
  /** The figure's faces in the exact coordinates the solver was given. */
  faces: V3[][];
  /** The figure as the orthographic drawing takes it. */
  drawing: ProjectionInput;
  solution: Solution;
}

function solidOf(shape: BodyGeometry): Solid {
  const radius = Math.sqrt(Math.max(0, radToNumber(shape.radiusSq)));
  return shape.kind === 'sphere'
    ? { kind: 'sphere', center: vApprox(shape.center), radius }
    : shape.kind === 'cylinder'
      ? { kind: 'cylinder', base: vApprox(shape.base), top: vApprox(shape.top), radius }
      : { kind: 'cone', base: vApprox(shape.base), apex: vApprox(shape.apex), radius };
}

/** The solver input and the drawing input of one library entry. */
export function libraryInput(task: LibraryTask): Omit<LibraryCase, 'method' | 'solution' | 'task'> {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(`${task.id}: ${loaded.error}`);
  const scene = loaded.loaded.scene;
  const resolved = resolveScene(scene);
  const geometry = computeFigure(scene, resolved);
  const points = toSolvePoints(geometry);
  const { slots } = slotsToPoints(loaded.loaded.slots, points);
  const targets: Record<string, string> = {};
  for (const slot of getTaskSpec(task.kind).slots) {
    const value = slot.target ? loaded.loaded.slots[slot.key]?.[0] : undefined;
    if (value) targets[task.kind] = value;
  }
  const bodies = resolveBodies(scene, resolved).flatMap((body) => body.geometry ? [{ id: body.id, geometry: body.geometry, kind: body.kind }] : []);
  const faces = geometry.faces.map((face) => face.positions);
  const at = new Map(geometry.points.map((point) => [point.id, vApprox(point.position) as Vec]));
  const drawing: ProjectionInput = {
    points: geometry.points.map((point) => ({ id: point.id, name: point.name, role: point.role, xyz: at.get(point.id)! })),
    segments: faceBoundaryEdges(geometry.faces).map(([a, b]) => ({ id: `topology-${a}|${b}`, aId: a, bId: b, kind: 'edge' as const, a: at.get(a)!, b: at.get(b)! })),
    faces: geometry.faces.map((face) => ({ ids: [...face.ids], corners: face.positions.map((position) => vApprox(position) as Vec) })),
    circles: [],
    sections: [],
    bodies: bodies.map((body) => ({ id: body.id, solid: solidOf(body.geometry) })),
  };
  return {
    geometry,
    faces,
    drawing,
    input: {
      slots,
      scene,
      faces,
      allPoints: points,
      targets,
      bodies: bodies.map((body) => ({ id: body.id, label: body.kind, geometry: body.geometry })),
    },
  };
}

/** Every library entry solved by every method it advertises; a refusal is a broken fixture. */
export function librarySolutions(): LibraryCase[] {
  return LIBRARY.flatMap((task) => {
    const prepared = libraryInput(task);
    return (task.methods ?? ['coordinate' as const]).map((method) => {
      const outcome = solve(task.kind, { ...prepared.input, method });
      if (!outcome.ok) throw new Error(`${task.id} / ${method}: ${outcome.error}`);
      return { task, method, ...prepared, solution: outcome.solution };
    });
  });
}
