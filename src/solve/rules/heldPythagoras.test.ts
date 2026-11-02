import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { radAdd, radSquare } from '../../math/rad';
import { createFigureSnapshot } from './figureSources';
import { heldPythagoras } from './heldPythagoras';
import { metricPythagoras, metricPythagorasLeg } from './pilotMetric';
import type { BackwardObligation, Claim, ClaimPattern } from '../claim/types';

it.each(['1/3', '2', 'sqrt(2)'])('joins only held original Pythagorean ports over scale %s', (a) => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a }), [], {}, {})!;
  const squared = radSquare(parseExact(a));
  const right: Claim = { kind: 'orthogonal-directions', first: ['C', 'B'], second: ['C', 'C1'] };
  for (const leg of [false, true]) {
    const root: ClaimPattern = { kind: 'length-sq', segment: leg ? ['B', 'C'] : ['B', 'C1'] };
    const claims: Claim[] = [
      right,
      { kind: 'length-sq', segment: ['C', 'C1'], value: squared },
      { kind: 'length-sq', segment: leg ? ['B', 'C1'] : ['B', 'C'], value: leg ? radAdd(squared, squared) : squared },
    ];
    const collect = (facts: readonly Claim[], initial = 1024) => {
      let allowance = initial;
      const cursor = heldPythagoras({
        goal: root,
        snapshot: () => snapshot,
        points: () => Object.keys(snapshot.points),
        facts: () => facts,
        spend: () => (allowance > 0 ? (--allowance, true) : false),
      });
      const rows: BackwardObligation[] = [];
      let next = cursor.next(null);
      while (!next.done) {
        if (next.value.kind === 'checkpoint') allowance = 1024;
        else if (next.value.kind === 'row') rows.push(next.value.obligation);
        else throw Error('A closed numeric join must not acquire geometry');
        next = cursor.next(null);
      }
      return rows;
    };
    const rows = collect(claims);
    expect(rows).toHaveLength(1);
    const rule = leg ? metricPythagorasLeg : metricPythagoras;
    const backward = {
      goal: root,
      snapshot,
      points: Object.keys(snapshot.points),
      facts: claims,
      spend: () => true,
      geometricScreening: true as const,
    };
    expect(rule.theorem?.backwardEarly).toBe(true);
    const early = [...rule.backward!({ ...backward, early: true })];
    expect(early).toHaveLength(1);
    expect(early[0].premises.slice(1).map((claim) => claim.kind)).toEqual(['length-sq', 'length-sq']);
    expect(early[0].premises.slice(1).every((claim) => 'value' in claim)).toBe(true);
    expect([...rule.backward!({ ...backward, facts: claims.filter((claim) => claim.kind === 'length-sq'), early: true })]).toEqual(early);
    expect([...rule.backward!({ ...backward, facts: [], early: true })]).toEqual([]);
    for (const metric of claims.filter((claim) => claim.kind === 'length-sq'))
      expect([...rule.backward!({ ...backward, facts: claims.filter((claim) => claim !== metric), early: true })]).toEqual([]);
    expect([...rule.backward!(backward)].length).toBeGreaterThan(0);
    const output = rule.check(snapshot, rows[0].binding, rows[0].premises as Claim[])?.outputs[0];
    expect(output).toMatchObject({ kind: 'length-sq', value: leg ? squared : radAdd(squared, squared) });
    for (let missing = 0; missing < claims.length; missing++) {
      expect(collect(claims.filter((_, at) => at !== missing))).toEqual([]);
      expect(
        rule.check(
          snapshot,
          rows[0].binding,
          (rows[0].premises as Claim[]).filter((_, at) => at !== missing),
        ),
      ).toBeNull();
    }
    for (let work = 0; work < 10; work++) expect(collect(claims, work)).toEqual(rows);
  }
});
