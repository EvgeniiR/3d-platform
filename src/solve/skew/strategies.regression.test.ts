import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { withCompetitionScope } from '../claim/competitionScope';
import { mathematicalSourceIdentity } from '../claim/sourceLifecycle';
import { replay, searchLimits } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { LineRef, ReplayedProof } from '../claim/types';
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
function certify(
  scene: Scene,
  target: SkewQuestion,
  argument: 'geometry' | 'volume' = 'geometry',
  accept?: (proof: ReplayedProof) => boolean,
) {
  const task = prepare(scene, target, argument === 'volume' ? 'volume' : 'synthetic');
  const result = withCompetitionScope(
    {
      id: `skew-original-${argument}`,
      accept: (_owner, snapshot, proof) =>
        skewMethodPolicy(snapshot, target, argument).accept(snapshot, proof) && (!accept || accept(proof)),
    },
    () => solvePreparedSkew(task, { rules: SKEW_RULES }),
  );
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
  for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
    expect(result.stats[key]).toBeLessThanOrEqual(searchLimits()[key]);
  expect(result.attempts.every((a) => a.allocatedLimits.auxiliaries === 3)).toBe(true);
  return result;
}

describe('open skew family schemes', () => {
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
  for (const [name, dimensions] of [
    ['cube', { a: '4', b: '4', c: '4' }],
    ['box-short', { a: '2', b: '3', c: '5' }],
    ['box-tall', { a: '5', b: '2', c: '3' }],
  ] as const)
    it(`proves the native parallel-plane orbit for ${name}`, () => {
      const result = certify(templateScene('box', dimensions), question(['A', 'B1'], ['B', 'C1']), 'geometry', (proof) =>
        proof.applications.some((app) => app.id === proof.root.app && app.rule === 'distance.lines-plane'),
      );
      expect(Object.values(result.snapshot.points).filter((p) => p.origin === 'auxiliary')).toHaveLength(0);
      expect(result.proof.applications.some((a) => a.rule === 'volume.base-height')).toBe(true);
      expect(result.proof.applications.some((a) => a.rule === 'section.parallelogram')).toBe(true);
    });
  for (const [name, a, h] of [
    ['pyramid-short', '6', '2'],
    ['pyramid-tall', '2', '9'],
    ['pyramid-balanced', '6', '6'],
  ] as const)
    it(`proves the axial common perpendicular for ${name}`, () => {
      const result = certify(templateScene('pyramid', { n: '3', a, h }), question(['B', 'A'], ['S', 'C']));
      expect(Object.values(result.snapshot.points).filter((p) => p.origin === 'auxiliary')).toHaveLength(3);
    });
  for (const a of ['2', '6'])
    it(`proves the two-midpoint tetrahedron argument at edge ${a}`, () => {
      const result = certify(templateScene('tetrahedron', { a }), question(['D', 'C'], ['B', 'A']));
      expect(Object.values(result.snapshot.points).filter((p) => p.origin === 'auxiliary')).toHaveLength(2);
    });
});
describe('independent skew volume competition', () => {
  for (const [name, scene, target] of [
    ['cube', templateScene('cube', { a: '4' }), question(['B1', 'A'], ['C1', 'B'])],
    ['pyramid', templateScene('pyramid', { n: '3', a: '6', h: '6' }), question(['S', 'C'], ['B', 'A'])],
    ['tetrahedron', templateScene('tetrahedron', { a: '6' }), question(['D', 'C'], ['B', 'A'])],
    ['box-rotated', templateScene('box', { a: '2', b: '3', c: '5' }), question(['C', 'A'], ['C1', 'B'])],
    ['pyramid-rotated', templateScene('pyramid', { n: '3', a: '2', h: '9' }), question(['S', 'A'], ['C', 'B'])],
    ['tetrahedron-rotated', templateScene('tetrahedron', { a: '2' }), question(['D', 'B'], ['C', 'A'])],
  ] as const)
    it(`checks the independent argument under the shared budget for ${name}`, () => {
      const result = certify(scene, target, 'volume');
      expect(result.store[result.candidate.root.app].binding.kind).toBe('distance.lines-volume');
      expect(result.proof.applications.some((a) => a.rule === 'volume.base-height')).toBe(true);
      expect(result.attempts.map((attempt) => attempt.id)).toEqual([prepare(scene, target, 'volume').ordinary.owner]);
    });
});
