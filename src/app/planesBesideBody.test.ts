import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { resolveSections } from '../model/sections';
import { SPACE_TARGET } from '../model/types';
import { solve } from '../solve/solvers';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { run } from '../test/storeHarness';
import { computeFigure } from '../model/figure';
import { operandPlane, planLinePlanePoint, planPlaneIntersection, facePlaneOperand } from './planeConstructions';
import { createInitialState, type AppState } from './store';

const idOf = (state: AppState, name: string): string => state.scene.points.find((point) => point.name === name)!.id;

/** The initial cube with a plane in space through A, C and B1 standing beside it. */
function cubeWithPlane(): AppState {
  const state = createInitialState();
  const refs = ['A', 'C', 'B1'].map((name) => idOf(state, name));
  return run(state, { type: 'add-section', plane: { refs }, target: SPACE_TARGET });
}

describe('a plane in space beside a polyhedron', () => {
  it('is drawn as a window that reaches past the whole figure, and cuts nothing', () => {
    const state = cubeWithPlane();
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const [window] = resolveSections(state.scene, resolved, faces).filter((section) => section.geometry?.kind === 'window');
    expect(window).toBeDefined();
    if (window.geometry?.kind !== 'window') throw new Error('a window');
    // Every vertex of the cube, carried onto the plane along its normal, lies within the window's square.
    const [c0, c1, , c3] = window.geometry.corners;
    const u = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]];
    const v = [c3[0] - c0[0], c3[1] - c0[1], c3[2] - c0[2]];
    const dot = (p: number[], q: number[]) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    for (const point of resolved.valid) {
      const at = vApprox(point.position);
      const d = [at[0] - c0[0], at[1] - c0[1], at[2] - c0[2]];
      const s = dot(d, u) / dot(u, u);
      const t = dot(d, v) / dot(v, v);
      expect(s, point.name).toBeGreaterThanOrEqual(-1e-9);
      expect(s, point.name).toBeLessThanOrEqual(1 + 1e-9);
      expect(t, point.name).toBeGreaterThanOrEqual(-1e-9);
      expect(t, point.name).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('takes a face as a plane operand, named by its plane, and refuses a face that is not there', () => {
    const state = cubeWithPlane();
    const base = ['A', 'B', 'C'].map((name) => idOf(state, name));
    const operand = operandPlane(state.scene, facePlaneOperand(base));
    expect(typeof operand).toBe('object');
    expect(operandPlane(state.scene, facePlaneOperand(['x', 'y', 'z']))).toBe('Такой грани нет');
    const resolved = resolveScene(state.scene);
    const faces = computeFigure(state.scene, resolved).faces;
    const plane = state.scene.sections[0].id;
    // The base plane and the plane through A, C, B1 meet along the diagonal AC, which is not drawn yet.
    const meet = planPlaneIntersection(state.scene, resolved, faces, facePlaneOperand(base), plane);
    expect(meet.ok).toBe(true);
    // A line through two points of the plane meets it nowhere new; the sentence names the face's plane.
    const line = planLinePlanePoint(state.scene, resolved, [idOf(state, 'A'), idOf(state, 'C1')], facePlaneOperand(base));
    if (line.ok) expect(line.label).toContain('плоскости грани');
  });

  it('is invisible to the solver: a task on the cube solves exactly as without it, and a point built on it is refused in words', () => {
    const plain = createInitialState();
    const beside = cubeWithPlane();
    const input = (state: AppState) => ({ ...assembleSolveInput(state), method: state.solutionMethod, scale: state.scale });
    expect(JSON.stringify(solve(beside.taskKind, input(beside)))).toBe(JSON.stringify(solve(plain.taskKind, input(plain))));
    const refs = beside.scene.sections[0].plane;
    const withPoint = run(beside, {
      type: 'add-derived-point',
      def: { kind: 'on-plane', refs, solve: 'z', first: '1', second: '1' },
      name: 'E',
    });
    const point = withPoint.scene.points.find((candidate) => candidate.name === 'E')!;
    const task: AppState = {
      ...withPoint,
      slots: { l1: [point.id, idOf(withPoint, 'B')], l2: [idOf(withPoint, 'A'), idOf(withPoint, 'D')] },
    };
    const result = solve(task.taskKind, input(task));
    expect(JSON.stringify(result)).toContain('построена от координатных осей или плоскостей');
  });
});
