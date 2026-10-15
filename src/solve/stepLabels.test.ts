import { describe, expect, it } from 'vitest';
import { buildSolveInput } from '../app/solveInput';
import { createInitialState, reducer } from '../app/store';
import { vEq, type V3 } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { solve } from './solvers';
import type { Cue, Solution } from './types';
import { atLeast, BOOK } from '../tasks/libraryTier.testSupport';

/**
 * A letter the solution names must stand on the drawing wherever the step draws through its point.
 *
 * The defect: «Подобие треугольников FBG и FCT» drew two triangles through built points G and T
 * with only F lettered, and the class could not find G or T on the picture. A point built by a step
 * is lettered where it is built; every later step that draws a corner or an end at it must letter
 * it again, since each step is a picture of its own (D-060).
 */
const corners = (cue: Cue): readonly V3[] => (cue.kind === 'segment' ? [cue.from, cue.to] : cue.kind === 'polygon' ? cue.points : []);

function unlettered(solution: Solution, stored: readonly V3[]): string[] {
  // Where each lettered point stands, and the first step that letters it.
  const standing = new Map<string, { cue: Cue & { kind: 'point' }; first: number }>();
  solution.steps.forEach((step, index) => {
    for (const cue of step.cues) {
      if (cue.kind === 'point' && cue.label && !stored.some((place) => vEq(place, cue.at)) && !standing.has(cue.label))
        standing.set(cue.label, { cue, first: index });
    }
  });
  const found: string[] = [];
  solution.steps.forEach((step, index) => {
    for (const [label, { cue: point, first }] of standing) {
      // A step that comes before the point is built has nothing to name yet.
      if (index <= first) continue;
      const drawn = step.cues.some((cue) => corners(cue).some((corner) => vEq(corner, point.at)));
      const lettered = step.cues.some((cue) => cue.kind === 'point' && vEq(cue.at, point.at));
      if (drawn && !lettered) found.push(`${step.title}: ${label}`);
    }
  });
  return found;
}

describe('the letters of built points', () => {
  it('stand on every step that draws through them, in every route of every method of the task book', () => {
    let solutions = 0;
    const missing: string[] = [];
    for (const task of BOOK) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      for (const method of task.methods ?? (['coordinate'] as const)) {
        const base = { ...buildSolveInput(state), method, scale: state.scale };
        const first = solve(state.taskKind, base);
        if (!first.ok) continue;
        const routes = first.solution.routes ?? [{ code: undefined, label: 'only route' }];
        for (const option of routes) {
          const outcome = option.code ? solve(state.taskKind, { ...base, route: option.code }) : first;
          if (!outcome.ok) continue;
          solutions += 1;
          for (const line of unlettered(
            outcome.solution,
            (base.allPoints ?? []).map((point) => point.position),
          ))
            missing.push(`${task.id}/${method} / ${option.label}: ${line}`);
        }
      }
    }
    expect(solutions, 'the sweep met no solution').toBeGreaterThan(atLeast(200));
    expect(missing).toEqual([]);
  }, 300000);

  it('give the similar triangles of the medians task the letters of G and T', () => {
    const task = LIBRARY.find((candidate) => candidate.id === 'supplement1-tetrahedron-pq-parallel-cm')!;
    const state = reducer(createInitialState(), { type: 'load-library-task', task });
    const outcome = solve(state.taskKind, { ...buildSolveInput(state), method: 'synthetic', scale: state.scale });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const similar = outcome.solution.steps.find((step) => step.title.startsWith('Подобие треугольников'));
    expect(similar, 'the step of the similar triangles').toBeDefined();
    const letters = similar!.cues.flatMap((cue) => (cue.kind === 'point' && cue.label ? [cue.label] : []));
    // The title names FBG and FCT: F, G and T are the points the scene does not carry.
    for (const letter of ['F', 'G', 'T']) expect(letters, `the letter ${letter}`).toContain(letter);
  });
});
