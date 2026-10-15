/** Regression checks for readable, logically ordered school explanations. */
import { describe, expect, it } from 'vitest';
import type { Scene } from '../model/types';
import { compactSchoolSteps } from './schoolFinish';
import { solve } from './solvers';
import type { Solution, SolutionStep, TaskKind, SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';

function input(scene: Scene, slots: Record<string, string[]>): SolveInput {
  return assembleSolveInput({ scene, slots });
}
function scene(id: string, params: Record<string, string>): Scene {
  return templateScene(id, params);
}
function solution(kind: TaskKind, data: SolveInput, method: 'synthetic' | 'volume' = 'synthetic'): Solution {
  const result = solve(kind, { ...data, method });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw Error(result.error);
  return result.solution;
}
function orderedDependencies(result: Solution): void {
  const at = new Map(result.steps.map((step, index) => [step.id, index]));
  for (const [index, step] of result.steps.entries())
    for (const dependency of step.dependsOn ?? []) {
      expect(at.has(dependency), `${step.title}: missing prerequisite ${dependency}`).toBe(true);
      expect(at.get(dependency), `${step.title}: premature use of ${dependency}`).toBeLessThan(index);
    }
}

describe('school explanation quality', () => {
  it('keeps chord derivations before prism diagonals over dimensions and both origins', () => {
    for (const n of ['4', '6', '8', '12'])
      for (const a of ['1/3', '2', '5'])
        for (const h of ['1', '3'])
          for (const origin of ['vertex', 'center']) {
            const data = input(scene('prism', { n, a, h, origin }), { segment: ['A', `${String.fromCharCode(65 + Number(n) / 2)}1`] });
            const result = solution('segment-length', data);
            orderedDependencies(result);
            const diagonal = result.steps.find((step) => step.group?.code === 'prism-diagonal');
            expect(diagonal?.dependsOn?.length).toBeGreaterThan(0);
            const coordinate = solve('segment-length', { ...data, method: 'coordinate' });
            expect(coordinate.ok).toBe(true);
            if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
          }
  });

  it('avoids circular merges when two homogeneous groups depend on each other through different members', () => {
    const step = (id: string, group: string, dependsOn: string[] = []): SolutionStep => ({
      id,
      title: id,
      lines: [`${id}=2`],
      cues: [],
      dependsOn,
      group: { code: group, computation: '4', plural: group },
    });
    const compacted = compactSchoolSteps([step('a1', 'a'), step('b1', 'b', ['a1']), step('b2', 'b'), step('a2', 'a', ['b2'])]);
    const byId = new Map(compacted.map((value) => [value.id, value]));
    const visit = (id: string, active = new Set<string>()): void => {
      expect(active.has(id), `circular prerequisites at ${id}`).toBe(false);
      for (const dependency of byId.get(id)?.dependsOn ?? []) visit(dependency, new Set([...active, id]));
    };
    for (const value of compacted) visit(value.id);
    expect(compacted.length).toBe(3);
  });

  /*
   * The section of a hexagonal prism through A₁, B₁ and D is argued the textbook's way: the
   * trace on the base meets the continuation of a side, a midline-and-hourglass derivation
   * places the vertices on the lateral edges, and the area comes from the projection of the
   * section on the base — the whole base hexagon — and the angle of the plane with it, not
   * from a slanted rectangle and two triangles. The old decomposition took 34 steps and a
   * median-length formula for every vertex it placed.
   */
  it('uses the trace construction and the area of the projection for the hexagonal-prism section', () => {
    for (const a of ['1/3', '2', '5'])
      for (const h of ['1', '3', '7'])
        for (const origin of ['vertex', 'center']) {
          const data = input(scene('prism', { n: '6', a, h, origin }), { plane: ['A1', 'B1', 'D'] });
          const result = solution('section', data);
          orderedDependencies(result);
          const coordinate = solve('section', { ...data, method: 'coordinate' });
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
          expect(result.steps.some((step) => step.title === 'Проекция сечения на плоскость основания')).toBe(true);
          expect(result.steps.some((step) => step.title === 'Площадь сечения через площадь проекции')).toBe(true);
          expect(result.steps.some((step) => /^Коллинеарные лучи (.+) и \1$/.test(step.title))).toBe(false);
          expect(result.steps.length).toBeLessThanOrEqual(24);
          expect(result.steps.flatMap((step) => step.lines).length).toBeLessThanOrEqual(80);
          expect(
            result.steps.some((step) => step.title.includes('через теорему косинусов') || step.title.startsWith('Коллинеарные лучи')),
          ).toBe(false);
          expect(result.steps.some((step) => /медиан/.test(step.title))).toBe(false);
        }
  });

  it('introduces both volume strategies before their measurements and names only original points', () => {
    const cube = scene('cube', { a: '4' });
    for (const [kind, slots] of [
      ['distance-point-plane', { point: ['A'], plane: ['B', 'D', 'A1'] }],
      ['distance-skew-lines', { l1: ['A', 'B'], l2: ['C', 'C1'] }],
    ] as [TaskKind, Record<string, string[]>][]) {
      const result = solution(kind, input(cube, slots), 'volume');
      expect(result.steps[0].title).toBe('Идея метода объёмов');
      expect(result.steps[0].note).not.toMatch(/[KP]₁|\bK\b/);
    }
  });
});
