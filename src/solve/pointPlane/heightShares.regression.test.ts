import { describe, expect, it } from 'vitest';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePointPlane } from './solve';
import { heightShareInput } from './heightShares.testSupport';

const cases = [3, 4, 7].flatMap((height) =>
  Array.from({ length: 5 }, (_, index) => index + 2).flatMap((denominator) =>
    Array.from({ length: denominator - 1 }, (_, index) => ({ height, denominator, numerator: index + 1 })),
  ),
);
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
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(method === 'synthetic' ? 3 : 5);
      const apps = outcome.checkedProof.applications;
      expect(apps.some((app) => app.rule === 'similarity.parallel-division')).toBe(method === 'synthetic');
      expect(apps.some((app) => app.rule === 'distance.from-volume')).toBe(method === 'volume');
      expect(apps.flatMap((app) => app.introduces)).toHaveLength(method === 'synthetic' ? 2 : 1);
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
        const similarity = apps.find((app) => app.rule === 'similarity.parallel-division')!;
        expect(similarity.outputs.some((claim) => claim.kind === 'length-sq' && radEq(claim.value, expected))).toBe(true);
      }
    }
  });

  it.each(['apothem', 'lateral-edge'] as const)('retains the lateral-volume witnesses for a %s-derived height', (heightMode) => {
    const task = preparePointPlane({ ...heightShareInput({ heightMode }), method: 'volume' });
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    const outcome = solvePointPlane({ ...heightShareInput({ heightMode }), method: 'volume' }, { rules: POINT_PLANE_RULES });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.snapshot.figure?.kind).toBe('regular-pyramid');
    expect('height' in outcome.snapshot.figure!).toBe(false);
    const auxiliary = Object.values(outcome.snapshot.points).filter((point) => point.origin === 'auxiliary');
    expect(auxiliary).toHaveLength(3);
    expect(auxiliary.filter((point) => point.definition.kind === 'foot-line')).toHaveLength(1);
  });
});
