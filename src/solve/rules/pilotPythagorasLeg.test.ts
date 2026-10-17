import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radAdd, radMul } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { line, orthogonal } from './pilotIncidence';
import { metricPythagorasLeg } from './pilotMetric';
const square = (text: string) => radMul(parseExact(text), parseExact(text));
function fixture(x = '3', y = '4') {
  const snapshot = createFigureSnapshot(templateScene('box', { a: x, b: y, c: '5' }), ['A', 'B', 'D'], {}, {})!;
  const angle = orthogonal(line('A', 'B'), line('A', 'D'));
  const xLeg: Claim = { kind: 'length-sq', segment: line('A', 'B'), value: square(x) };
  const yLeg: Claim = { kind: 'length-sq', segment: line('A', 'D'), value: square(y) };
  const hypotenuse: Claim = { kind: 'length-sq', segment: line('B', 'D'), value: radAdd(square(x), square(y)) };
  return { snapshot, angle, xLeg, yLeg, hypotenuse };
}
describe('Pythagoras leg from typed right-angle evidence', () => {
  it('derives either missing leg over a rational and radical dimension grid', () => {
    for (const x of ['1/3', '1', '2', '5', 'sqrt(2)', 'sqrt(3)'])
      for (const y of ['1/2', '1', '3', '7', 'sqrt(2)', '2*sqrt(3)']) {
        const f = fixture(x, y);
        expect(
          metricPythagorasLeg.check(f.snapshot, { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'D' }, [
            f.angle,
            f.xLeg,
            f.hypotenuse,
          ]),
        ).toEqual({ outputs: [f.yLeg], introduces: [] });
        expect(
          metricPythagorasLeg.check(f.snapshot, { kind: 'metric.pythagoras-leg', at: 'A', a: 'D', b: 'B' }, [
            f.angle,
            f.yLeg,
            f.hypotenuse,
          ]),
        ).toEqual({ outputs: [f.xLeg], introduces: [] });
      }
  });
  it('rejects each missing hypothesis despite a coordinate-true answer', () => {
    const f = fixture(),
      premises = [f.angle, f.xLeg, f.hypotenuse];
    const binding: RuleBinding = { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'D' };
    for (let omitted = 0; omitted < premises.length; omitted++)
      expect(
        metricPythagorasLeg.check(
          f.snapshot,
          binding,
          premises.filter((_claim, at) => at !== omitted),
        ),
      ).toBeNull();
    expect(metricPythagorasLeg.check(f.snapshot, binding, [f.xLeg, f.yLeg, f.hypotenuse])).toBeNull();
  });
  it('rejects nonpositive remainders, false lengths and coincident carriers', () => {
    const f = fixture(),
      binding: RuleBinding = { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'D' };
    for (const value of ['-1', '0', '8', '9', '10']) {
      const falseHypotenuse: Claim = { kind: 'length-sq', segment: line('B', 'D'), value: parseExact(value) };
      expect(metricPythagorasLeg.check(f.snapshot, binding, [f.angle, f.xLeg, falseHypotenuse])).toBeNull();
    }
    expect(
      metricPythagorasLeg.check(f.snapshot, { kind: 'metric.pythagoras-leg', at: 'A', a: 'A', b: 'D' }, [f.angle, f.xLeg, f.hypotenuse]),
    ).toBeNull();
  });
  it('proposes both orientations deterministically and stops at the shared budget', () => {
    const f = fixture(),
      facts = [f.angle, f.xLeg, f.yLeg, f.hypotenuse].map((claim) => ({ key: factKey(claim), claim }));
    const proposals = [...metricPythagorasLeg.propose({ snapshot: f.snapshot, facts, spend: () => true })];
    expect(proposals.map((proposal) => proposal.binding)).toEqual([
      { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'D' },
      { kind: 'metric.pythagoras-leg', at: 'A', a: 'D', b: 'B' },
    ]);
    let spent = 0;
    expect([...metricPythagorasLeg.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= 2 })]).toHaveLength(1);
  });
});
