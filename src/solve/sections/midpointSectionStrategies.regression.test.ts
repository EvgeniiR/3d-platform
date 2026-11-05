import { checkedSectionBoundary } from './boundary.testSupport';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { sectionConstructionGoalPolicy } from './goalPolicy';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { replay } from '../claim/replay';
import type { Claim, GoalProofPolicy } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';

function input(
  a = '4',
  anchors = ['M', 'N', 'K'],
  edges = [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'C1'],
  ],
) {
  let scene = templateScene('cube', { a });
  for (const [i, name] of ['M', 'N', 'K'].entries())
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: edges[i][0], b: edges[i][1] } }).scene;
  return { ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: anchors } }), chapter: 'polyhedra' as const };
}
describe('cube midpoint section boundary and metric obligations', () => {
  it('independently replays all three constructed corners and every side and short diagonal', () => {
    const checked = checkedSectionBoundary(input());
    const { snapshot, recipe, proof } = checked;
    expect(recipe.goalCorners).toHaveLength(3);
    expect(snapshot.figure?.kind).toBe('box');
    if (snapshot.figure?.kind !== 'box') throw Error('Expected midpoint cube');
    for (const point of recipe.goalCorners) {
      const division = proof.applications
        .flatMap((app) => app.outputs)
        .find((claim) => claim.kind === 'division' && claim.point === point.point);
      expect(division).toBeDefined();
      if (division?.kind === 'division') expect(radEq(division.t, radDiv(radFromInt(1), radFromInt(2))!)).toBe(true);
    }
    const edgeSquare = radSquare(snapshot.figure.edges[0]);
    // A proof that introduces a corner of the section spends the allowance of the section's own corners, which the default limits hold at none.
    const limits = { goalCorners: checked.limits.goalCorners };
    for (let i = 0; i < recipe.cycle.length; i++)
      for (const offset of [1, 2]) {
        const a = recipe.cycle[i],
          b = recipe.cycle[(i + offset) % recipe.cycle.length];
        const goal = (claim: Claim) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b);
        const goalPolicy: GoalProofPolicy = {
          id: 'section-side-length',
          accept: (_snapshot, proof) => goal(proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output]),
        };
        const metric = solveOrdinaryFixture({
          snapshot,
          rules: SECTION_RULES,
          authority: SECTION_AUTHORITY,
          context: checked.context,
          root: { kind: 'length-sq', segment: [a, b] },
          goal,
          goalPolicy,
          limits,
        });
        expect(
          metric.status,
          JSON.stringify({
            index: i,
            offset,
            a,
            b,
            reason: 'reason' in metric ? metric.reason : '',
            caps: 'stats' in metric ? metric.stats.caps : [],
          }),
        ).toBe('proved');
        if (metric.status !== 'proved') throw Error(metric.reason);
        const claim = metric.proof.applications.find((app) => app.id === metric.proof.root.app)!.outputs[metric.proof.root.output];
        expect(
          replay(metric.snapshot, metric.candidate, metric.store, SECTION_RULES, limits, SECTION_AUTHORITY, {
            context: checked.context,
            goalPolicy,
          }).ok,
        ).toBe(true);
        expect(claim.kind).toBe('length-sq');
        if (claim.kind === 'length-sq')
          expect(radEq(claim.value, radDiv(offset === 1 ? edgeSquare : radMul(radFromInt(3), edgeSquare), radFromInt(2))!)).toBe(true);
      }
  }, 120000);

  it('sweeps native edge roles, plane orders and exact scales without coordinate aliases', () => {
    for (const a of ['1/3', 'sqrt(2)'])
      for (const edges of [
        [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'C1'],
        ],
        [
          ['D1', 'C1'],
          ['C1', 'B1'],
          ['B1', 'B'],
        ],
        [
          ['A', 'A1'],
          ['A1', 'B1'],
          ['B1', 'C1'],
        ],
      ])
        for (const anchors of [
          ['M', 'N', 'K'],
          ['K', 'N', 'M'],
        ]) {
          const checked = checkedSectionBoundary(input(a, anchors, edges));
          expect(
            replay(checked.snapshot, checked.candidate, checked.store, SECTION_RULES, checked.limits, SECTION_AUTHORITY, {
              context: checked.context,
              goalPolicy: sectionConstructionGoalPolicy(checked.snapshot, checked.context),
            }).ok,
          ).toBe(true);
          expect(checked.proof.applications.some((app) => app.rule.startsWith('metric.'))).toBe(false);
        }
  }, 120000);
});
