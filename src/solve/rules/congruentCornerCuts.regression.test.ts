import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { congruentCornerCutObligation, congruentCornerCuts } from './congruentCornerCuts';
import { solve } from '../solvers';
import type { LineRef } from '../claim/types';
import { sectionSnapshot } from '../sections/prepare.testSupport';

afterEach(() => setAppLocale('ru'));

it('declines a corner candidate whose proposed point has not been acquired yet', () => {
  expect(
    congruentCornerCutObligation(
      sectionSnapshot('pyramid'),
      [
        ['M', 'unresolved'],
        ['N', 'K'],
      ],
      () => true,
    ),
  ).toBeNull();
});

it.each([
  { k: '3/4', midline: '1/2', edge: '6', reversed: false, answer: '\\dfrac{5\\sqrt{51}}{4}', legSquared: '13' },
  { k: '3/5', midline: '1/2', edge: '6', reversed: true, answer: '6\\sqrt{2}', legSquared: '19' },
  { k: '4/5', midline: '3/5', edge: '10', reversed: false, answer: '\\dfrac{11\\sqrt{83}}{4}', legSquared: '21' },
])(
  'measures two congruent section legs from their edge shares $k and $midline',
  ({ k, midline, edge, reversed, answer, legSquared }) => {
    let scene = templateScene('tetrahedron', { a: edge });
    const add = (name: string, a: string, b: string, t: string) => {
      const result = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } });
      scene = result.scene;
      return result.scene.points.find((point) => point.name === name)!.id;
    };
    const anchor = add('L', 'D', 'C', midline);
    const direction = add('K', 'A', 'D', k);
    const refs = reversed ? [anchor, direction, 'B', 'C', 'A'] : [anchor, 'A', 'C', 'B', direction];
    if (reversed) {
      scene.points.reverse();
      scene.points.forEach((point, i) => {
        point.name = 'W' + i;
      });
      setAppLocale('en');
    }
    const result = solve('section', {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { form: 'parallel-lines', refs } } }),
      method: 'traces',
    });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace proof');
    expect(result.solution.answerTex.split(' \\approx ')[0]).toBe(`S = ${answer}`);
    const { proof, snapshot } = result.diagnostics;
    if (!snapshot) throw Error('Expected the replay snapshot');
    expect(proof.applications.some(({ rule }) => rule === 'metric.isosceles-trapezoid-altitude')).toBe(true);
    expect(proof.applications.some(({ rule }) => rule === 'metric.equilateral-cevians' || rule === 'metric.affine-length')).toBe(false);
    const application = proof.applications.find(({ rule }) => rule === 'metric.congruent-corner-cuts');
    if (application?.binding.kind !== 'metric.congruent-corner-cuts') throw Error('Expected the shared cosine calculation');
    expect(application.outputs.map((claim) => claim.kind === 'length-sq' && radEq(claim.value, parseExact(legSquared)))).toEqual([
      true,
      true,
    ]);
    const premises = application.premises.map((ref) => proof.applications.find(({ id }) => id === ref.app)!.outputs[ref.output]);
    expect(congruentCornerCuts.check(snapshot, application.binding, premises)).not.toBeNull();
    expect(congruentCornerCuts.check(snapshot, application.binding, premises.slice(1))).toBeNull();
    const [first, second] = application.binding.chords;
    const reversedChord: LineRef = [second[1], second[0]];
    expect(congruentCornerCuts.check(snapshot, { ...application.binding, chords: [first, reversedChord] }, premises)).toBeNull();
    const steps = result.solution.steps;
    const cosine = steps.find(({ lines }) => lines.some((line) => line.includes('\\cos 60^\\circ')))!;
    expect(steps.flatMap(({ lines }) => lines).filter((line) => line.includes('\\cos 60^\\circ'))).toHaveLength(1);
    expect(cosine.cues.filter(({ kind }) => kind === 'angle')).toHaveLength(2);
    expect(cosine.note).toContain(reversed ? 'side–angle–side' : 'по двум сторонам и углу между ними');
    if (!reversed && midline === '1/2')
      expect(steps.some(({ note }) => note?.includes('BP₂P₁') && note.includes('BAC') && note.includes('подобны'))).toBe(true);
  },
  30_000,
);

it.each([
  ['2/5', '\\dfrac{9\\sqrt{59}}{20}', true],
  ['1/2', '\\dfrac{9\\sqrt{3}}{4}', false],
] as const)(
  'uses the shared leg length in the triangle at edge share %s',
  (share, answer, useCongruence) => {
    let scene = templateScene('tetrahedron', { a: '6' });
    const triangle = (
      [
        ['M', 'B'],
        ['N', 'C'],
        ['K', 'D'],
      ] as const
    ).map(([name, end]) => {
      const added = addPoint(scene, {
        name,
        role: 'aux',
        def: {
          kind: 'on-line',
          a: 'A',
          b: end,
          t: end === 'B' ? share : '1/2',
        },
      });
      scene = added.scene;
      return scene.points.find((point) => point.name === name)!.id;
    });
    const input = assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: triangle } });
    const result = solve('triangle-area', { ...input, method: 'synthetic' });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked area proof');
    expect(result.solution.answerTex.split(' \\approx ')[0]).toBe(`S = ${answer}`);
    const applications = result.diagnostics.proof.applications;
    expect(applications.some(({ rule }) => rule === 'metric.congruent-corner-cuts')).toBe(useCongruence);
    if (useCongruence) {
      expect(applications.at(-1)?.rule).toBe('area.isosceles');
      expect(applications.some(({ rule }) => rule === 'area.heron' || rule === 'metric.affine-length')).toBe(false);
      expect(result.diagnostics.derivation?.gaps).toEqual([]);
    }
  },
  30_000,
);
