/** Exact visual promises at the public solver boundary, independent of printed block identities. */
import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq, radIsZero } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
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

  it('shows the measured angle of a line and a plane in true shape', () => {
    const { input, solution } = result('cube-line-plane', 'synthetic');
    const step = solution.steps.at(-1)!;
    const view = step.view;
    expect(view?.trueShape).toBe(true);
    if (!view?.trueShape) throw Error('The measuring triangle needs a face-on view');
    const [a, b] = input.slots.line.map(({ position }) => position);
    const [p, q, r] = input.slots.plane.map(({ position }) => position);
    const normal = vCross(vSub(q, p), vSub(r, p));
    expect(vIsZero(view.direction)).toBe(false);
    expect(vIsZero(vCross(view.direction, vCross(vSub(b, a), normal)))).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'angle' && cue.color === 'result')).toBe(true);
    for (const cue of step.cues) {
      const figure = cue.kind === 'angle' ? [cue.at, cue.toward1, cue.toward2] : cue.kind === 'polygon' ? cue.points : [];
      for (const endpoint of figure.slice(1)) expect(radIsZero(vDot(vSub(endpoint, figure[0]), view.direction))).toBe(true);
    }
  });

  it('draws the certified skew distance across both line directions at its exact length', () => {
    const { input, solution } = result('cube-distance-skew', 'synthetic');
    const step = solution.steps.at(-1)!;
    const [first, second] = ['l1', 'l2'].map((key) => vSub(input.slots[key][1].position, input.slots[key][0].position));
    expect(step.view).toBeDefined();
    expect(vIsZero(vCross(step.view!.direction, first))).toBe(true);
    const onFirst = (point: V3) => vIsZero(vCross(vSub(point, input.slots.l1[0].position), first));
    const onSecond = (point: V3) => vIsZero(vCross(vSub(point, input.slots.l2[0].position), second));
    expect(
      step.cues.some((cue) => {
        if (cue.kind !== 'segment') return false;
        const stroke = vSub(cue.to, cue.from);
        return (
          ((onFirst(cue.from) && onSecond(cue.to)) || (onFirst(cue.to) && onSecond(cue.from))) &&
          radIsZero(vDot(stroke, first)) &&
          radIsZero(vDot(stroke, second)) &&
          radEq(vLenSq(stroke), parseExact('16/3'))
        );
      }),
    ).toBe(true);
  });

  it('shows the measured linear angle of two planes in true shape', () => {
    const { input, solution } = result('cube-planes-angle', 'synthetic');
    const step = solution.steps.at(-1)!;
    const view = step.view;
    expect(view?.trueShape).toBe(true);
    if (!view?.trueShape) throw Error('The linear angle needs a face-on view');
    const normal = (slot: 'plane1' | 'plane2') => {
      const [a, b, c] = input.slots[slot].map(({ position }) => position);
      return vCross(vSub(b, a), vSub(c, a));
    };
    expect(vIsZero(view.direction)).toBe(false);
    expect(vIsZero(vCross(view.direction, vCross(normal('plane1'), normal('plane2'))))).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'angle' && cue.color === 'result')).toBe(true);
    for (const cue of step.cues) {
      const figure = cue.kind === 'angle' ? [cue.at, cue.toward1, cue.toward2] : cue.kind === 'polygon' ? cue.points : [];
      for (const endpoint of figure.slice(1)) expect(radIsZero(vDot(vSub(endpoint, figure[0]), view.direction))).toBe(true);
    }
  });

  it('reads the final measured quadrilateral section face-on, in the section plane', () => {
    const { input, solution } = result('supplement1-box-a1d1k', 'synthetic');
    const step = solution.steps.at(-1)!;
    const view = step.view;
    expect(view?.trueShape).toBe(true);
    if (!view?.trueShape) throw Error('The measured section needs a face-on view');
    const [p, q, r] = input.slots.plane.map((point) => point.position);
    expect(vIsZero(vCross(view.direction, vCross(vSub(q, p), vSub(r, p))))).toBe(true);
    expect(step.cues.some((cue) => cue.kind === 'polygon' && cue.points.length === 4)).toBe(true);
    for (const cue of step.cues) {
      const points = cue.kind === 'polygon' ? cue.points : cue.kind === 'angle' ? [cue.at, cue.toward1, cue.toward2] : [];
      for (const point of points) expect(radIsZero(vDot(vSub(point, view.plane.through), view.direction))).toBe(true);
    }
  });
});
