import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radDiv, radEq, radIsZero, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { mathematicalSourceIdentity } from '../claim/sourceLifecycle';
import { replay } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { LineRef } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSkew } from './prepare';
import { solvePreparedSkew } from './solve';
import { skewMethodPolicy } from './methodPolicy';
import { SKEW_RULES } from './registry';
import type { SkewQuestion } from './types';

const question = (first: LineRef, second: LineRef): SkewQuestion => ({ kind: 'distance-skew-lines', first, second });
function prepare(scene: Scene, target: SkewQuestion, method: 'synthetic' | 'volume' = 'synthetic') {
  const task = prepareSkew({ ...assembleSolveInput({ scene, slots: { l1: [...target.first], l2: [...target.second] } }), method });
  if (task.status !== 'ready') throw Error(JSON.stringify(task));
  return task;
}
function certify(scene: Scene, target: SkewQuestion, argument: 'geometry' | 'volume' = 'geometry') {
  const task = prepare(scene, target, argument === 'volume' ? 'volume' : 'synthetic');
  const result = solvePreparedSkew(task, { rules: SKEW_RULES });
  expect(result.status, JSON.stringify('stats' in result ? result.stats : result)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(
    replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: skewMethodPolicy(result.snapshot, target, argument),
    }).ok,
  ).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, { validate: () => false }, { context: task.context }).ok,
  ).toBe(false);
  const [a, b, c, d] = [...target.first, ...target.second].map((id) => resolvePoint(result.snapshot, id)!);
  const normal = vCross(vSub(b, a), vSub(d, c));
  expect(radEq(result.squared, radDiv(radSquare(vDot(vSub(c, a), normal)), vLenSq(normal))!)).toBe(true);
  const app = result.store[result.candidate.root.app],
    rule = SKEW_RULES.find((r) => r.id === app.rule)!;
  const premises = app.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
  for (let missing = 0; missing < premises.length; missing++)
    expect(
      rule.check(
        result.snapshot,
        app.binding,
        premises.filter((_, i) => i !== missing),
      ),
    ).toBeNull();
  if (app.rule === 'distance.lines-plane') {
    expect(result.proof.applications.some((a) => a.outputs.some((c) => c.kind === 'angle'))).toBe(false);
    expect(premises.some((c) => c.kind === 'not-parallel-directions')).toBe(true);
    expect(
      rule.check(
        result.snapshot,
        app.binding,
        premises.map((c) => (c.kind === 'not-parallel-directions' ? { ...c, second: c.first } : c)),
      ),
    ).toBeNull();
  }
  // Each searched argument keeps within the allowance it was given; the result sums the owner and its rival.
  for (const attempt of result.attempts)
    for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
      expect(attempt.found.stats[key], `${attempt.id} ${key}`).toBeLessThanOrEqual(attempt.allocatedLimits[key]);
  expect(result.attempts.every((a) => a.allocatedLimits.auxiliaries === 3)).toBe(true);
  return result;
}

describe('open skew family schemes', () => {
  afterEach(() => setAppLocale('ru'));
  it('measures the full regular tetrahedron independently for the distance between opposite edges', () => {
    const result = certify(templateScene('tetrahedron', { a: '6' }), question(['A', 'B'], ['C', 'D']), 'volume');
    expect(result.store[result.candidate.root.app].rule).toBe('distance.lines-volume');
    const volume = result.proof.applications.find(({ binding }) => binding.kind === 'volume.base-height');
    expect(volume?.binding).toMatchObject({ tetra: expect.arrayContaining(['A', 'B', 'C', 'D']) });
    expect(result.proof.quality!.cost).toBeLessThanOrEqual(28);
    expect(result.solution.steps.length).toBeLessThanOrEqual(4);
    expect(result.derivation.gaps).toEqual([]);
  });
  it('keeps native reversal and line exchange in one deterministic source program', () => {
    for (const [scene, first, second] of [
      [templateScene('cube', { a: '4' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('box', { a: '2', b: '3', c: '5' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('box', { a: '5', b: '2', c: '3' }), ['A', 'B1'], ['B', 'C1']],
      [templateScene('pyramid', { n: '3', a: '6', h: '9' }), ['A', 'B'], ['C', 'S']],
      [templateScene('pyramid', { n: '3', a: '6', h: '2' }), ['B', 'C'], ['A', 'S']],
      [templateScene('pyramid', { n: '3', a: '2', h: '9' }), ['A', 'C'], ['B', 'S']],
      [templateScene('tetrahedron', { a: '6' }), ['A', 'B'], ['C', 'D']],
    ] as const) {
      for (const method of ['synthetic', 'volume'] as const) {
        const expected = prepare(scene, question(first, second), method);
        for (const reverseFirst of [false, true])
          for (const reverseSecond of [false, true])
            for (const exchange of [false, true]) {
              const a: LineRef = reverseFirst ? [first[1], first[0]] : first,
                b: LineRef = reverseSecond ? [second[1], second[0]] : second;
              const task = prepare(scene, question(...((exchange ? [b, a] : [a, b]) as [LineRef, LineRef])), method);
              expect(task.ordinary.goal).toEqual(expected.ordinary.goal);
              expect(task.context).toEqual(expected.context);
              expect(mathematicalSourceIdentity(task.source)).toBe(mathematicalSourceIdentity(expected.source));
              expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
            }
      }
    }
  });
  it('keeps intersecting, parallel and pinned routes outside before search', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const target of [question(['A', 'B'], ['A', 'D']), question(['A', 'B'], ['D', 'C'])])
      expect(
        prepareSkew({ ...assembleSolveInput({ scene, slots: { l1: [...target.first], l2: [...target.second] } }), method: 'synthetic' }),
      ).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    expect(
      prepareSkew({
        ...assembleSolveInput({ scene, slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } }),
        route: { kind: 'plane', points: ['A', 'B', 'C'] },
      }),
    ).toMatchObject({ status: 'outside-framework', reason: 'route' });
  });
  it('uses the full edge for a named skew subsegment and marks the common perpendicular', () => {
    const { scene, id } = addPoint(templateScene('tetrahedron', { a: '6' }), {
      name: 'K',
      role: 'aux',
      def: { kind: 'ratio', a: 'A', b: 'B', m: '2', n: '3' },
    });
    const target = question(['A', id], ['C', 'D']);
    const result = certify(scene, target);
    expect(result.proof.applications.some(({ rule }) => rule === 'section.division-solve')).toBe(false);
    const angles = result.solution.steps.at(-1)!.cues.filter((cue) => cue.kind === 'angle');
    expect(angles.filter(({ at, toward1, toward2 }) => radIsZero(vDot(vSub(toward1, at), vSub(toward2, at))))).toHaveLength(2);
    const volume = certify(scene, target, 'volume');
    expect(volume.store[volume.candidate.root.app].rule).toBe('distance.lines-volume');
  });
  for (const [a, locale] of [
    ['2', 'ru'],
    ['6', 'en'],
  ] as const)
    it(`proves the two-midpoint tetrahedron argument at edge ${a} in ${locale}`, () => {
      setAppLocale(locale);
      const result = certify(templateScene('tetrahedron', { a }), question(['D', 'C'], ['B', 'A']));
      // The workspace may hold constructions the search proposed and no step reads; the argument itself introduces two points.
      const introduced = result.proof.applications.flatMap((app) => app.introduces);
      expect(introduced).toHaveLength(2);
      expect(result.proof.quality!.auxiliaryPoints).toBe(2);
      expect(result.proof.applications.filter((app) => app.introduces.length).map((app) => app.rule)).toEqual([
        'construction.midpoint',
        'construction.midpoint',
      ]);
      const notes = result.solution.steps.map((step) => step.note).join(' ');
      expect(notes).toMatch(locale === 'ru' ? /равносторонн/ : /equilateral/);
      expect(notes).toContain('ACD');
      expect(notes).toContain('BCD');
      expect(notes).toContain('AN = BN');
      expect(notes).toMatch(locale === 'ru' ? /медиана MN служит высотой к AB/ : /median MN is an altitude to AB/);
    });
});
