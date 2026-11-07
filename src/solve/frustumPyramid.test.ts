/** The truncated pyramid is an ordinary hull figure: the coordinate method answers it, the template-bound geometric methods refuse. */
import { describe, expect, it } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { templateScene } from '../test/scenes';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import { answerKey, type SolveInput } from './types';

function inputFor(): SolveInput {
  const scene = templateScene('frustum-pyramid', { n: '4', a: '6', b: '2', h: '4' });
  const geometry = computeFigure(scene, resolveScene(scene));
  return { slots: {}, scene, faces: geometry.faces.map((face) => face.positions), allPoints: toSolvePoints(geometry), targets: {} };
}

describe('volume and surface of a truncated pyramid', () => {
  it('are answered by the coordinate method and refused, in words, by the geometric ones', () => {
    for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
      const available = getMethodOptions(kind, inputFor())
        .filter((option) => option.available)
        .map((option) => option.method);
      expect(available, kind).toEqual(['coordinate']);
      expect(solve(kind, { ...inputFor(), method: 'synthetic' }).ok, kind).toBe(false);
    }
  });

  it('gives V = 208/3 for the edges 6 and 2 at the height 4', () => {
    const answered = solve('solid-volume', { ...inputFor(), method: 'coordinate' });
    expect(answered.ok).toBe(true);
    if (answered.ok) expect(answerKey(answered.solution)).toContain('208');
  });
});
