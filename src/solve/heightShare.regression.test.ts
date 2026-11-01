import { describe, expect, it } from 'vitest';
import { DEEP } from '../test/deep.testSupport';
import { lengthAnswer, rootValue } from '../math/format';
import { parseExact } from '../math/parse';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { slotsToPoints } from '../model/figure';
import type { Scene } from '../model/types';
import { solve } from './solvers';
import { NOTE_BUDGET, type SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { preparePointPlane } from './pointPlane/prepare';

/**
 * The distance from a point of an edge to the base as a share of the height.
 *
 * Swept over the figures with an apex over a base, the lateral edge the point lies on, which end
 * of the edge the ratio counts from, and the share: the line through the point parallel to the
 * height meets the base at a point of the segment from the base end to the foot of the height, and
 * every one of these changes which vertex plays the part of `X` and where `M₁` falls. The geometric
 * method proves the exact distance that the coordinate method gives (or refuses the tetrahedron with
 * the explanation), and every step note stays within the note budget.
 *
 * The plane is the base named by every run of consecutive vertices, not only by the first three.
 */
const FIGURES: [string, string, Record<string, string>, string[], string[]][] = [
  ['tetrahedron', 'tetrahedron', { a: '6' }, ['A', 'B', 'C'], ['D']],
  ['pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4', origin: 'center' }, ['A', 'B', 'C'], ['S']],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, ['A', 'B', 'C', 'D'], ['S']],
  ['pyramid n=6', 'pyramid', { n: '6', a: '2', h: '3', origin: 'center' }, ['A', 'B', 'C', 'D', 'E', 'F'], ['S']],
];
const SHARES: [string, string][] = [
  ['1', '2'],
  ['1', '1'],
  ['2', '1'],
  ['1', '3'],
  ['3', '1'],
];

type Def = { kind: 'ratio'; m: string; n: string } | { kind: 'on-line'; t: string };

function build(id: string, params: Record<string, string>, from: string, to: string, def: Def): { scene: Scene; data: SolveInput } {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const find = (scene: Scene, name: string) => scene.points.find((point) => point.name === name)!.id;
  const a = find(built.scene, from),
    b = find(built.scene, to);
  const scene = addPoint(built.scene, {
    name: 'M',
    role: 'aux',
    def: def.kind === 'ratio' ? { kind: 'ratio', a, b, m: def.m, n: def.n } : { kind: 'on-line', a, b, t: def.t },
  }).scene;
  return { scene, data: assembleSolveInput({ scene, slots: {} }) };
}

/** Every run of three consecutive vertices of the base: the same plane, named from every side. */
function runs(base: string[]): string[][] {
  return base.map((_, i) => [0, 1, 2].map((k) => base[(i + k) % base.length]));
}

// The default tier takes every fourth interior case and every second exterior one (they cycle through figures, planes, vertices and
// directions, so each of those stays represented); `DEEP=1` takes all.
const thin = <T>(cases: T[], every: number): T[] => cases.filter((_case, at) => DEEP || at % every === 0);
const interiorCases = thin(
  FIGURES.flatMap(([label, id, params, base, [apex]]) =>
    runs(base).flatMap((plane) =>
      base.flatMap((vertex) =>
        [
          [apex, vertex],
          [vertex, apex],
        ].flatMap(([from, to]) => SHARES.map(([m, n]) => ({ label, id, params, plane, apex, from, to, m, n }))),
      ),
    ),
  ),
  4,
);
const exteriorCases = thin(
  FIGURES.flatMap(([label, id, params, base, [apex]]) =>
    base.flatMap((vertex) =>
      [
        [apex, vertex],
        [vertex, apex],
      ].flatMap(([from, to]) => ['-1/2', '3/2', '2'].map((t) => ({ label, id, params, plane: runs(base)[0], apex, from, to, t }))),
    ),
  ),
  2,
);

function expectRefusal(error: string): void {
  expect(error).toContain('перпендикуляр');
  expect(error).toContain('координатно-векторный');
}

describe('a point of a lateral edge and the base plane', () => {
  it.each(interiorCases)('$label: $from → $to at $m:$n above $plane', ({ id, params, plane, apex, from, to, m, n }) => {
    const { scene, data } = build(id, params, from, to, { kind: 'ratio', m, n });
    const slots = slotsToPoints({ point: ['M'], plane }, data.allPoints ?? []).slots;
    const where = `${from}${to} ${m}:${n} → (${plane.join('')})`;
    const input = { ...data, scene, slots, method: 'synthetic' as const };
    const school = solve('distance-point-plane', input);
    const reference = solve('distance-point-plane', { ...input, method: 'coordinate' });
    expect(reference.ok, where).toBe(true);
    const share = from === apex ? `${n}/(${m}+${n})` : `${m}/(${m}+${n})`;
    const expected = `d = ${lengthAnswer(rootValue(parseExact(`${id === 'tetrahedron' ? '24' : `(${params.h})^2`}*(${share})^2`)))}`;
    if (reference.ok) expect(reference.solution.answerTex, where).toBe(expected);
    if (id === 'tetrahedron') {
      expect(school.ok, where).toBe(preparePointPlane(input).status === 'ready');
      if (!school.ok) expectRefusal(school.error);
    } else expect(school.ok, `${where}: ${school.ok ? '' : school.error}`).toBe(true);
    if (!school.ok) return;
    expect(school.solution.answerTex, where).toBe(expected);
    for (const step of school.solution.steps) expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
  });

  it.each(exteriorCases)('$label: $from → $to at signed share $t above $plane', ({ id, params, plane, apex, from, to, t }) => {
    const { scene, data } = build(id, params, from, to, { kind: 'on-line', t });
    const slots = slotsToPoints({ point: ['M'], plane }, data.allPoints ?? []).slots;
    const where = `${from}${to} t=${t} → (${plane.join('')})`;
    const input = { ...data, scene, slots, method: 'synthetic' as const };
    const school = solve('distance-point-plane', input);
    const reference = solve('distance-point-plane', { ...input, method: 'coordinate' });
    expect(reference.ok, where).toBe(true);
    const share = from === apex ? `1-(${t})` : t;
    const expected = `d = ${lengthAnswer(rootValue(parseExact(`${id === 'tetrahedron' ? '24' : `(${params.h})^2`}*(${share})^2`)))}`;
    if (reference.ok) expect(reference.solution.answerTex, where).toBe(expected);
    if (id === 'tetrahedron') {
      expect(school.ok, where).toBe(preparePointPlane(input).status === 'ready');
      if (!school.ok) expectRefusal(school.error);
    } else expect(school.ok, `${where}: ${school.ok ? '' : school.error}`).toBe(true);
    if (!school.ok) return;
    expect(school.solution.answerTex, where).toBe(expected);
    for (const step of school.solution.steps) expect((step.note ?? '').length, `${where}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
  });
});
