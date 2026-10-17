import { describe, expect, it } from 'vitest';
import { displayName } from '../math/format';
import { radEq, radSign, radSub } from '../math/rad';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import type { Scene } from '../model/types';
import { vDot, vLenSq, vSub } from '../math/vec3';
import { SchoolProof } from './schoolProof';
import type { Pt, SolutionStep } from './types';
import { templateScene } from '../test/scenes';

/**
 * The length derivations of the geometric method: a segment to a point on a line is two
 * cosine-rule steps, the position of the foot of a perpendicular is a length or a ratio of
 * lengths and never a parameter `t`, and the radius of a triangle, a square and a hexagon is
 * a school formula.
 */

function proofOf(scene: Scene): SchoolProof {
  return new SchoolProof(scene, toSolvePoints(computeFigure(scene, resolveScene(scene))));
}

const name = (point: Pt) => displayName(point.name);
const texts = (steps: readonly SolutionStep[]) => steps.flatMap((step) => [step.title, ...step.lines, step.note ?? '']);

describe('the length of a segment to a point of a line outside the segment, inside it and beyond its start', () => {
  // The apex S of a regular triangular pyramid sees the edge AB at the angle that the cosine rule needs (neither right nor 60°); K runs along AB.
  const shares: [string, 'ray' | 'behind'][] = [
    ['1/3', 'ray'],
    ['3/2', 'ray'],
    ['3', 'ray'],
    ['-1/2', 'behind'],
    ['-2', 'behind'],
  ];
  it.each(shares)('K at %s of AB', (share, where) => {
    const scene = addPoint(templateScene('pyramid', { n: '3', a: '6', h: '5', origin: 'center' }), {
      name: 'K',
      role: 'aux',
      def: { kind: 'on-line', a: 'A', b: 'B', t: share },
    }).scene;
    const proof = proofOf(scene);
    const [c, k] = [proof.point('S'), proof.point('K')];
    const length = proof.length(c, k);
    expect(radEq(length.sq, vLenSq(vSub(c.position, k.position)))).toBe(true);
    const cosine = length.steps.find((step) => step.title.startsWith('Косинус угла'));
    expect(cosine, 'the cosine of the angle at A is found first').toBeDefined();
    expect(cosine!.title).toBe(`Косинус угла A в треугольнике ${name(c)}AB`);
    const rule = length.steps.find((step) => step.title === `Длина ${name(c)}K по теореме косинусов`)!;
    expect(rule).toBeDefined();
    expect(rule.note).toContain(
      where === 'ray'
        ? 'Точка K лежит на луче AB, поэтому ∠SAK = ∠SAB.'
        : 'Точка K лежит на продолжении BA за A, поэтому углы SAK и SAB смежные и cos∠SAK = −cos∠SAB.',
    );
    // The direction of the angle is read from the position of K: the sign of the cosine in the substitution says it too.
    const substituted = rule.lines.join('');
    expect(substituted.includes('\\left(-')).toBe(where === 'behind');
    // The step that places K on the line is another generator's; the two lengths' own steps name no parameter.
    for (const text of texts([cosine!, rule])) expect(text).not.toMatch(/(^|[^A-Za-z\\])t\s*[=<>]|знак t|Стюарт|школьной программе/);
  });
});

describe('the length to a point of a line from a corner of an equilateral triangle takes its 60° from the triangle', () => {
  // The apex C of a regular tetrahedron and K on AB: the triangle CAB is equilateral, so the angle at A or at B is 60° and is never computed from the sides.
  const shares: string[] = ['1/3', '3/2', '3', '-1/2', '-2'];
  it.each(shares)('K at %s of AB', (share) => {
    const scene = addPoint(templateScene('tetrahedron', { a: '6' }), {
      name: 'K',
      role: 'aux',
      def: { kind: 'on-line', a: 'A', b: 'B', t: share },
    }).scene;
    const proof = proofOf(scene);
    const [c, k] = [proof.point('C'), proof.point('K')];
    const length = proof.length(c, k);
    expect(radEq(length.sq, vLenSq(vSub(c.position, k.position)))).toBe(true);
    expect(
      length.steps.some((step) => step.title.startsWith('Косинус угла')),
      'no cosine is computed for the angle of an equilateral triangle',
    ).toBe(false);
    expect(
      length.steps.some((step) => step.lines.some((line) => line.includes('=60^\\circ'))),
      'the angle is stated as 60°',
    ).toBe(true);
  });
});

describe('the foot of a perpendicular is placed by a length or a ratio of lengths, never by a parameter', () => {
  const figures: [string, Record<string, string>][] = [
    ['cube', { a: '6' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
    ['pyramid', { n: '4', a: '6', h: '4', origin: 'center' }],
    ['tetrahedron', { a: '6' }],
  ];
  it.each(figures)('%s: every point and line through two vertices', (id, params) => {
    let positions = 0,
      behind = 0,
      beyond = 0;
    const scene = templateScene(id, params);
    const vertices = proofOf(scene).vertices;
    for (const a of vertices)
      for (const b of vertices) {
        if (a.id === b.id) continue;
        for (const point of vertices) {
          if (point.id === a.id || point.id === b.id) continue;
          const proof = proofOf(scene);
          let found;
          try {
            found = proof.footLine(proof.point(point.id), proof.point(a.id), proof.point(b.id));
          } catch {
            continue;
          }
          const along = vDot(vSub(point.position, a.position), vSub(b.position, a.position));
          const squared = vLenSq(vSub(b.position, a.position));
          const step = [...found.steps, ...found.height.steps, ...(found.positionSteps ?? [])].find(
            (candidate) =>
              candidate.title.startsWith('Основание перпендикуляра из') || candidate.title.endsWith('тоже попадает в ' + name(found.foot)),
          );
          if (!step) continue;
          positions += 1;
          expect(step.lines.join(' '), step.note).not.toMatch(/(^|[^A-Za-z\\])t\s*=|\|t\|/);
          const located = step.note ?? '';
          const outside = radSign(along) < 0 ? 'behind' : radSign(radSub(along, squared)) > 0 ? 'beyond' : 'between';
          if (outside === 'behind') {
            behind += 1;
            expect(located).toContain(`лежит на продолжении ${name(a)}${name(b)} за ${name(a)}.`);
          } else if (outside === 'beyond') {
            beyond += 1;
            expect(located).toContain(`лежит на продолжении ${name(a)}${name(b)} за ${name(b)}.`);
          } else expect(located).toContain(`лежит между ${name(a)} и ${name(b)}.`);
          expect(located).not.toMatch(/знак t/);
        }
      }
    // The feet of a regular tetrahedron are all midpoints; the pyramid has feet beyond either end of a lateral edge.
    if (id !== 'tetrahedron') expect(positions).toBeGreaterThan(0);
    if (id === 'pyramid') {
      expect(behind).toBeGreaterThan(0);
      expect(beyond).toBeGreaterThan(0);
    }
  });
});

describe('the radius of the base of a triangle, a square and a hexagon', () => {
  const expected: [string, string, string][] = [
    ['3', 'R=\\dfrac{AB}{\\sqrt{3}}', 'Центр правильного треугольника делит каждую медиану'],
    ['4', 'R=\\dfrac{AB\\sqrt{2}}{2}', 'Центр квадрата'],
    ['6', 'R=AB=', 'Правильный шестиугольник состоит из шести правильных треугольников'],
  ];
  it.each(expected)('n = %s uses a school formula, not the cosine of the central angle', (n, formula, reason) => {
    const proof = proofOf(templateScene('pyramid', { n, a: '6', h: '4', origin: 'center' }));
    const steps = proof.length(proof.point('A'), proof.point('S')).steps;
    const radius = steps.find((step) => step.title === 'Радиус основания' || step.title === 'Радиусы основания')!;
    expect(radius.lines.some((line) => line.startsWith(formula))).toBe(true);
    expect(radius.note).toContain(reason);
    expect(texts(steps).join('\n')).not.toMatch(/\\cos 360|\\cos [0-9]+\^\\circ\)|2\(1-/);
  });

  it('keeps the cosine rule for the other regular bases', () => {
    const proof = proofOf(templateScene('pyramid', { n: '8', a: '6', h: '4', origin: 'center' }));
    const steps = proof.length(proof.point('A'), proof.point('S')).steps;
    expect(steps.some((step) => step.lines.some((line) => line.includes('\\cos 45')))).toBe(true);
  });

  it('derives a radius once when the height needs it: the base radius step is not repeated', () => {
    for (const [n, mode, extra] of [
      ['3', 'lateral-edge', { lateralEdge: '5' }],
      ['4', 'edge-inclination', { edgeInclination: '60' }],
      ['6', 'apothem', { apothem: '6' }],
      ['6', 'lateral-edge', { lateralEdge: '10' }],
    ] as const) {
      const proof = proofOf(templateScene('pyramid', { n, a: '6', heightMode: mode, ...extra, origin: 'center' }));
      const steps = proof.length(proof.point('A'), proof.point('S')).steps;
      // Each step that writes R, or its square, as the left side of a line: one per solution.
      const defining = steps.filter((step) => step.lines.some((line) => /^R(\^2)?=/.test(line)));
      expect(defining.length, `${n} ${mode}: ${defining.map((step) => step.title).join(', ')}`).toBeLessThanOrEqual(1);
    }
  });
});
