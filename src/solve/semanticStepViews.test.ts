/** Exact visual promises at the public solver boundary, independent of printed block identities. */
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq, radIsZero } from '../math/rad';
import { vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import type { SolutionMethod } from './types';

function result(id: string, method: SolutionMethod) {
  const task = LIBRARY.find((task) => task.id === id)!;
  const input = { ...libraryInput(task).input, method };
  const outcome = solve(task.kind, input);
  if (!outcome.ok) throw Error(outcome.error);
  return { input, solution: outcome.solution };
}

describe('the actual figure promised by a step view', () => {
  it('keeps every highlighted base point in the base plane of a general tetrahedron', () => {
    const { solution } = result('supplement1-tetrahedron-mnk', 'coordinate');
    const step = solution.steps.find((step) => step.id === 'coordinate-base')!;
    const view = step.view;
    expect(view?.trueShape).toBe(true);
    if (!view?.trueShape) throw Error('The base needs its own plane');
    const points = step.cues.filter((cue) => cue.kind === 'point');
    expect(points).toHaveLength(3);
    for (const point of points) expect(radIsZero(vDot(vSub(point.at, view.plane.through), view.direction))).toBe(true);
  });

  it('draws the certified skew distance across both line directions at its exact length', () => {
    const { input, solution } = result('cube-distance-skew', 'synthetic');
    const step = solution.steps.at(-1)!;
    const [first, second] = ['l1', 'l2'].map((key) => vSub(input.slots[key][1].position, input.slots[key][0].position));
    expect(step.view).toBeDefined();
    expect(vIsZero(vCross(step.view!.direction, first))).toBe(true);
    expect(
      step.cues.some((cue) => {
        if (cue.kind !== 'segment') return false;
        const stroke = vSub(cue.to, cue.from);
        return radIsZero(vDot(stroke, first)) && radIsZero(vDot(stroke, second)) && radEq(vLenSq(stroke), parseExact('16/3'));
      }),
    ).toBe(true);
  });

  it('reads the final trapezoid and its altitude in the section plane within the existing five stages', () => {
    const { input, solution } = result('school-pyramid4-trapezoid-section', 'synthetic');
    expect(solution.steps).toHaveLength(5);
    const step = solution.steps.at(-1)!;
    const view = step.view;
    expect(view?.trueShape).toBe(true);
    if (!view?.trueShape) throw Error('The measured trapezoid needs a face-on view');
    const [p, q, r] = input.slots.plane.map((point) => point.position);
    expect(vIsZero(vCross(view.direction, vCross(vSub(q, p), vSub(r, p))))).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'polygon' && cue.points.length === 4)).toBe(true);
    for (const cue of step.cues) {
      const points = cue.kind === 'polygon' ? cue.points : cue.kind === 'angle' ? [cue.at, cue.toward1, cue.toward2] : [];
      for (const point of points) expect(radIsZero(vDot(vSub(point, view.plane.through), view.direction))).toBe(true);
    }
  });
});
