/** The angle drawn in the result colour is the angle the answer names: acute for planes, as asked for a dihedral angle. */
import { describe, expect, it } from 'vitest';
import { radToNumber } from '../../math/rad';
import { vSub as vSubV, type V3 } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { computeFigure, slotsToPoints, toSolvePoints } from '../../model/figure';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import type { Pt } from '../types';

type F3 = readonly [number, number, number];
const sub = (a: F3, b: F3): F3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: F3, b: F3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: F3, b: F3): F3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const cosine = (a: F3, b: F3) => dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
const numeric = (v: V3): F3 => [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];

/** The cosine of the angle the answer names, from the positions of the slot points. */
function answerCosine(kind: string, slots: Record<string, Pt[]>) {
  const at = (point: Pt) => numeric(point.position);
  const direction = (points: Pt[]) => sub(at(points[1]), at(points[0]));
  if (kind === 'angle-planes') {
    const normal = (points: Pt[]) => cross(direction(points), sub(at(points[2]), at(points[0])));
    return Math.abs(cosine(normal(slots.plane1), normal(slots.plane2)));
  }
  const edge = direction(slots.edge);
  const across = (point: Pt) => cross(edge, cross(sub(at(point), at(slots.edge[0])), edge));
  return cosine(across(slots.p1[0]), across(slots.p2[0]));
}

describe('the result-coloured angle of an angle between planes and a dihedral angle', () => {
  const tasks = LIBRARY.filter((task) => task.kind === 'angle-planes' || task.kind === 'dihedral-edge');
  it('covers the obtuse dihedral angle and an angle between planes', () => {
    expect(tasks.map((task) => task.id)).toContain('school-octahedron-obtuse-dihedral');
    expect(tasks.some((task) => task.kind === 'angle-planes')).toBe(true);
  });
  it.each(tasks.map((task) => task.id))('draws the answer angle for %s', (id) => {
    const task = tasks.find((candidate) => candidate.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({
      ...loaded.loaded,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
    const result = solve(task.kind, { ...input, method: 'synthetic', scale: null });
    if (!result.ok) return;
    const geometry = computeFigure(loaded.loaded.scene, resolveScene(loaded.loaded.scene));
    const slots = slotsToPoints(loaded.loaded.slots, toSolvePoints(geometry)).slots;
    const expected = answerCosine(task.kind, slots);
    const drawn = result.solution.steps
      .flatMap((step) => step.cues)
      .filter((cue) => cue.kind === 'angle' && cue.color === 'result' && cue.label === 'φ');
    for (const cue of drawn) {
      if (cue.kind !== 'angle') continue;
      const drawnCosine = cosine(numeric(vSubV(cue.toward1, cue.at)), numeric(vSubV(cue.toward2, cue.at)));
      expect(drawnCosine, `${id}: drawn φ against the answer`).toBeCloseTo(expected, 9);
    }
  });
  it('draws the obtuse angle of the obtuse dihedral task', () => {
    const task = tasks.find((candidate) => candidate.id === 'school-octahedron-obtuse-dihedral')!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({
      ...loaded.loaded,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    });
    const result = solve(task.kind, { ...input, method: 'synthetic', scale: null });
    if (!result.ok) throw Error(result.error);
    const drawn = result.solution.steps.flatMap((step) => step.cues).filter((cue) => cue.kind === 'angle' && cue.color === 'result');
    expect(drawn.length).toBeGreaterThan(0);
    for (const cue of drawn)
      if (cue.kind === 'angle')
        expect(cosine(numeric(vSubV(cue.toward1, cue.at)), numeric(vSubV(cue.toward2, cue.at)))).toBeCloseTo(-1 / 3, 9);
  });
});
