import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq, radSquare } from '../../math/rad';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, ProofSnapshot } from '../claim/types';
import { prepareSolid } from '../solids/prepare';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';
import { pyramidApothemHeight } from './pyramidAltitude';

function fixture(n: 3 | 4 | 6, a: string, h: string) {
  const source = inverseVolumeFixture(n, a, h),
    task = prepareSolid('solid-volume', source.input);
  if (task.status !== 'ready') throw Error(task.status);
  const { snapshot, recipe } = task.plans[0],
    binding = recipe.demands.find((d) => d.binding.kind === 'pyramid.apothem-height')!.binding;
  if (binding.kind !== 'pyramid.apothem-height' || snapshot.figure?.kind !== 'regular-pyramid') throw Error('Missing source altitude');
  const facts: Claim[] = [
    { kind: 'regular-polygon', cycle: snapshot.figure.base },
    { kind: 'polygon-centre', cycle: snapshot.figure.base, point: binding.centre },
    { kind: 'line-perp-plane', line: [binding.apex, binding.centre], plane: binding.base },
    { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(parseExact(a)) },
  ];
  return { snapshot, binding, facts };
}
function refreeze(snapshot: ProofSnapshot, patch: Partial<Omit<ProofSnapshot, 'id'>>) {
  const { id: _id, ...input } = snapshot;
  return freezeSnapshot({ ...input, ...patch });
}
describe('regular-pyramid apothem altitude theorem', () => {
  it('checks every typed hypothesis across the triangular, square and hexagonal metric domains', () => {
    for (const n of [3, 4, 6] as const)
      for (const a of ['2', '3/2', 'sqrt(2)'])
        for (const h of ['3/2', '4', 'sqrt(5)']) {
          const f = fixture(n, a, h),
            checked = pyramidApothemHeight.check(f.snapshot, f.binding, f.facts);
          expect(checked?.introduces).toEqual([]);
          const claim = checked?.outputs[0];
          expect(claim?.kind === 'length-sq' && radEq(claim.value, radSquare(parseExact(h)))).toBe(true);
          expect(checked?.outputs.every((c) => holds(f.snapshot, c))).toBe(true);
          for (let slot = 0; slot < f.facts.length; slot++)
            expect(
              pyramidApothemHeight.check(
                f.snapshot,
                f.binding,
                f.facts.filter((_, at) => at !== slot),
              ),
            ).toBeNull();
          expect(pyramidApothemHeight.check(f.snapshot, { ...f.binding, centre: 'A' }, f.facts)).toBeNull();
          expect(pyramidApothemHeight.check(f.snapshot, { ...f.binding, base: 'missing' }, f.facts)).toBeNull();
        }
  });
  it('rejects freshly rehashed original-apothem forgeries, inactive-height promotion and nonpositive altitudes', () => {
    const f = fixture(4, '6', '4');
    if (f.snapshot.figure?.kind !== 'regular-pyramid' || f.snapshot.figure.mode !== 'side-apothem') throw Error('Missing apothem');
    for (const value of ['0', '3', '2', '6']) {
      const forged = refreeze(f.snapshot, { figure: { ...f.snapshot.figure, apothem: parseExact(value) } });
      expect(pyramidApothemHeight.check(forged, f.binding, f.facts)).toBeNull();
    }
    const direct = inverseVolumeFixture(4).scene;
    direct.template!.params.heightMode = 'height';
    direct.template!.params.h = '4';
    expect(
      pyramidApothemHeight.check(refreeze(f.snapshot, { admission: { ...f.snapshot.admission!, scene: direct } }), f.binding, f.facts),
    ).toBeNull();
    for (const apothem of ['0', '2', '3']) {
      const scene = inverseVolumeFixture(4).scene;
      scene.template!.params.apothem = apothem;
      expect(prepareSolid('solid-volume', { scene, slots: {}, method: 'synthetic' }).status).not.toBe('ready');
    }
  });
});
