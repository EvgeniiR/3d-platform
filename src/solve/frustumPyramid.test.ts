/** The truncated pyramid is an ordinary hull figure: the coordinate method answers it, the template-bound geometric methods refuse. */
import { describe, expect, it } from 'vitest';
import { radAdd } from '../math/rad';
import type { V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import { answerKey, type SolveInput } from './types';

function inputFor(a = '6', b = '2', h = '4'): SolveInput {
  const scene = templateScene('frustum-pyramid', { n: '4', a, b, h });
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
    if (!answered.ok) return;
    expect(answerKey(answered.solution)).toContain('208');
    expect(answered.solution.steps.map((step) => step.id)).toEqual([
      'polyhedron-frustum-bases',
      'polyhedron-frustum-apex',
      'polyhedron-frustum-volume',
    ]);
    expect(answered.solution.steps[1].lines.some((line) => line.includes('\\dfrac{H-h}{H}=\\dfrac{s_2}{s_1}'))).toBe(true);
    expect(answered.solution.steps[1].lines).toContain('H=\\dfrac{h}{1-\\frac{s_2}{s_1}}=6,\\qquad H-h=2');
    expect(answered.solution.steps[1].definedPoints).toEqual(['P']);
    for (const step of answered.solution.steps.slice(1))
      expect(step.cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label] : []))).toEqual(expect.arrayContaining(['H', 'H − h']));
  });
  it('measures one congruent lateral trapezoid using its slant height', () => {
    const answered = solve('solid-surface-area', { ...inputFor('10', '4'), method: 'coordinate' });
    if (!answered.ok) throw Error(answered.error);
    expect(answerKey(answered.solution)).toContain('256');
    const slant = answered.solution.steps.find((step) => step.id === 'polyhedron-frustum-slant')!;
    expect(slant.lines).toContain('l^2=h^2+d^2=4^2+3^2=25,\\quad l=5');
    expect(slant.cues.filter((cue) => cue.kind === 'segment').map((cue) => cue.label)).toEqual(['l', 'h', 'd']);
  });

  it('keeps the general surface path for offset homothetic bases', () => {
    const { faces, allPoints } = inputFor('10', '4');
    const shear = ({ x, y, z }: V3): V3 => ({ x: radAdd(x, z), y, z });
    const answered = solve('solid-surface-area', {
      method: 'coordinate',
      slots: {},
      faces: faces?.map((face) => face.map(shear)),
      allPoints: allPoints?.map((point) => ({ ...point, position: shear(point.position) })),
    });
    if (!answered.ok) throw Error(answered.error);
    expect(answered.solution.steps.some((step) => step.id === 'polyhedron-frustum-slant')).toBe(false);
  });
});

describe('the parallel traces of a triangular truncated pyramid', () => {
  it.each([
    ['1', '2', '8'],
    ['1', '1', '7'],
    ['2', '1', '6'],
  ])('uses the common share %s:%s to find side %s without vertex coordinates', (m, n, side) => {
    let scene = templateScene('frustum-pyramid', { n: '3', a: '10', b: '4', h: '9' });
    for (const [name, base, top, reversed] of [
      ['M', 'A', 'A1', true],
      ['N', 'B', 'B1', false],
      ['P', 'C', 'C1', false],
    ] as const) {
      scene = addPoint(scene, {
        name,
        role: 'aux',
        def: reversed ? { kind: 'ratio', a: top, b: base, m: n, n: m } : { kind: 'ratio', a: base, b: top, m, n },
      }).scene;
    }
    const data = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['N', 'M', 'P'] } });
    const traced = solve('section', { ...data, method: 'traces' });
    const coordinate = solve('section', { ...data, method: 'coordinate' });
    if (!traced.ok) throw Error(traced.error);
    if (!coordinate.ok) throw Error(coordinate.error);
    expect(traced.solution.answerTex).toBe(coordinate.solution.answerTex);
    expect(traced.solution.steps.slice(-2).map((step) => step.id)).toEqual(['traces-frustum-section-side', 'section-area']);
    expect(traced.solution.steps.at(-1)?.lines[0]).toContain(`=${side}`);
  });
});
