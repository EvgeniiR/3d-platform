import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, Square } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { pyramidCut, pyramidWholeVolume, pyramidPartitionRatio } from './pyramidParts';

function source() {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '9' }),
    base: Square = ['A', 'B', 'C', 'D'],
    cut: Square = ['E', 'F', 'G', 'H'];
  cut.forEach((id, i) => scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b: base[i], t: '1/3' } }));
  const snapshot = createFigureSnapshot(scene, ['S', ...base, ...cut], {}, {})!;
  const divisions = Object.values(snapshot.sources)
    .map((s) => s.claim)
    .filter((c) => c.kind === 'division');
  return { snapshot, base, cut, divisions };
}
describe('square-pyramid partition theorem hypotheses', () => {
  it('requires every common strict authored share and preserves paired cyclic correspondence', () => {
    const { snapshot, base, cut, divisions } = source(),
      binding = { kind: 'volume.pyramid-cut' as const, apex: 'S', base, cut };
    const checked = pyramidCut.check(snapshot, binding, divisions)!;
    expect(checked.outputs.every((c) => holds(snapshot, c))).toBe(true);
    expect(pyramidCut.check(snapshot, binding, divisions.slice(1))).toBeNull();
    const unequal = divisions.map((c, i) => (i ? c : { ...c, t: parseExact('1/2') }));
    expect(pyramidCut.check(snapshot, binding, unequal)).toBeNull();
    const wrong: Square = [cut[1], cut[0], cut[2], cut[3]];
    expect(pyramidCut.check(snapshot, { ...binding, cut: wrong }, divisions)).toBeNull();
    expect(holds(snapshot, { kind: 'pyramid-partition', apex: 'S', base, cut: wrong })).toBe(false);
    for (const order of [
      [1, 2, 3, 0],
      [3, 2, 1, 0],
    ]) {
      const rotated = {
        ...binding,
        base: order.map((i) => base[i]) as unknown as Square,
        cut: order.map((i) => cut[i]) as unknown as Square,
      };
      const result = pyramidCut.check(
        snapshot,
        rotated,
        order.map((i) => divisions[i]),
      )!;
      expect(result.outputs.map(factKey)).toEqual(checked.outputs.map(factKey));
    }
  });
  it('packages only an independently proved whole volume and requires the explicit partition for subtraction', () => {
    const { snapshot, base, cut, divisions } = source(),
      binding = { kind: 'volume.pyramid-whole' as const, apex: 'S', base };
    expect(pyramidWholeVolume.check(snapshot, binding, [])).toBeNull();
    const sourceOnly = Object.values(snapshot.sources).map((s) => s.claim);
    expect(pyramidWholeVolume.check(snapshot, binding, sourceOnly)).toBeNull();
    const whole: Claim = { kind: 'solid-volume-sq', vertices: ['S', ...base], value: parseExact('11664') };
    expect(pyramidWholeVolume.check(snapshot, binding, [whole])!.outputs[0]).toMatchObject({
      kind: 'polyhedron-volume-sq',
      value: whole.value,
    });
    const result = pyramidCut.check(snapshot, { kind: 'volume.pyramid-cut', apex: 'S', base, cut }, divisions)!;
    const ratioBinding = {
      kind: 'volume.pyramid-partition-ratio' as const,
      apex: 'S',
      base,
      cut,
      numerator: 'small' as const,
      denominator: 'remainder' as const,
    };
    expect(pyramidPartitionRatio.check(snapshot, ratioBinding, result.outputs.slice(1))).toBeNull();
    const quotient = pyramidPartitionRatio.check(snapshot, ratioBinding, result.outputs)!;
    expect(quotient.outputs[0]).toMatchObject({ kind: 'volume-ratio', value: parseExact('1/26') });
    expect(quotient.outputs.every((c) => holds(snapshot, c))).toBe(true);
  });
});
