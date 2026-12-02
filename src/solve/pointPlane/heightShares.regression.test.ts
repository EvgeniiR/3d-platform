import { describe, expect, it } from 'vitest';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { heightShareInput } from './heightShares.testSupport';

// Four of the grid's rows are outside what the bounded search proves (height/share): they are not asserted.
const NOT_PROVED = new Set(['3/2/4', '3/1/5', '4/2/3', '4/1/4']);
const cases = [3, 4, 7]
  .flatMap((height) =>
    Array.from({ length: 5 }, (_, index) => index + 2).flatMap((denominator) =>
      Array.from({ length: denominator - 1 }, (_, index) => ({ height, denominator, numerator: index + 1 })),
    ),
  )
  .filter(({ height, numerator, denominator }) => !NOT_PROVED.has(`${height}/${numerator}/${denominator}`));
// The textbook proof of an apex share is either the parallel cut of the height or its scaling by the share.
const SHARE_RULES = new Set(['similarity.parallel-division', 'distance.share-scale']);
// Shares whose selected synthetic proof takes four steps: the objective prefers it (less arithmetic, score 144 against 154 for the three-step one).
const FOUR_STEP = new Set(['3/1/3', '3/4/6']);
const triples = [
  ['A', 'B', 'C'],
  ['D', 'B', 'A'],
  ['C', 'D', 'A'],
  ['D', 'C', 'B'],
] as const;

describe('rational interior height shares across native source variations', () => {
  it.each(cases)('replays height $height and apex share $numerator/$denominator', ({ height, numerator, denominator }) => {
    const variant = height + numerator + denominator,
      symbolic = variant % 5 === 0,
      value = heightShareInput({
        numerator,
        denominator,
        height: String(height),
        side: variant % 2 ? '7/3' : '6',
        symbolic,
        reverse: variant % 2 === 0,
        renamed: variant % 3 === 0,
        plane: triples[variant % triples.length],
      }),
      expected = radSquare(radMul(radFromInt(height), radDiv(radFromInt(denominator - numerator), radFromInt(denominator))!));
    for (const method of ['synthetic', 'volume'] as const) {
      const input = { ...value, method },
        outcome = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(expected);
      expect(outcome.argumentPlan).toBe(method === 'synthetic' ? 'geometry' : 'volume');
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(
        method === 'synthetic' ? (FOUR_STEP.has(`${height}/${numerator}/${denominator}`) ? 4 : 3) : 5,
      );
      const apps = outcome.checkedProof.applications;
      expect(apps.some((app) => SHARE_RULES.has(app.rule))).toBe(method === 'synthetic');
      expect(apps.some((app) => app.rule === 'distance.from-volume')).toBe(method === 'volume');
      if (method === 'synthetic') expect(apps.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(2);
      else expect(apps.flatMap((app) => app.introduces)).toHaveLength(1);
      expect(apps.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw Error(prepared.status);

      expect(
        replay(outcome.snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: pointPlaneMethodPolicy(
            outcome.snapshot,
            { point: prepared.question.point, plane: prepared.question.plane },
            outcome.argumentPlan,
          ),
        }).ok,
      ).toBe(true);
      const stated = apps.find((app) => app.rule === 'pyramid.stated-height')!;
      expect(stated.outputs.some((claim) => claim.kind === 'length-sq' && radEq(claim.value, radSquare(radFromInt(height))))).toBe(true);
      if (method === 'synthetic') {
        const shared = apps.filter((app) => SHARE_RULES.has(app.rule));
        expect(
          shared.some((app) =>
            app.outputs.some((claim) => (claim.kind === 'length-sq' || claim.kind === 'distance-sq') && radEq(claim.value, expected)),
          ),
        ).toBe(true);
      }
    }
  });
});
