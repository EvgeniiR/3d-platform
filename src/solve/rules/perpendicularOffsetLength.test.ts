import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';
import { createPerpendicularOffsetLengthTemplate } from '../templates/perpendicularOffsetLength';
import { parseExact as q } from '../../math/parse';
import { RAD_ZERO, radAdd, radEq, radFromInt, radMul, radNeg, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, PointRecord } from '../claim/types';
import { perpendicularOffsetLength } from './perpendicularOffsetLength';
afterEach(() => setAppLocale('ru'));
const binding = {
  kind: 'metric.perpendicular-offset-length',
  corner: 'A',
  firstEnd: 'B',
  secondEnd: 'C',
  first: 'U',
  second: 'V',
  point: 'N',
} as const;
for (const x of ['-3', '2', '5/3'])
  for (const tV of ['1/4', '1/2', '3/2'])
    for (const tN of ['1/4', '1/2', '3/2'])
      for (const reversed of [false, true])
        it(`offset ${x},${tV},${tN}, reversed ${reversed}`, () => {
          const across = q(x),
            vertical = radMul(radFromInt(4), q(tV)),
            shift = radMul(radFromInt(4), q(tN));
          const fixed = (x: ReturnType<typeof q>, y = RAD_ZERO): PointRecord => ({
            origin: 'given',
            definition: { kind: 'fixed', position: v3(x, y, RAD_ZERO) },
          });
          const snapshot = freezeSnapshot({
            points: {
              A: fixed(RAD_ZERO),
              B: fixed(q('6')),
              C: fixed(RAD_ZERO, q('4')),
              U: fixed(across),
              V: fixed(RAD_ZERO, vertical),
              N: fixed(across, shift),
            },
            sources: {},
            planes: {},
            reservedNames: [],
          });
          const claims: Claim[] = [
            { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
            { kind: 'foot-line', point: 'N', line: ['A', 'B'], foot: 'U' },
            { kind: 'division', point: 'V', a: reversed ? 'C' : 'A', b: reversed ? 'A' : 'C', t: reversed ? radSub(q('1'), q(tV)) : q(tV) },
            { kind: 'directed-scale', first: reversed ? ['N', 'U'] : ['U', 'N'], second: reversed ? ['C', 'A'] : ['A', 'C'], scale: q(tN) },
            { kind: 'length-sq', segment: ['A', 'U'], value: radSquare(across) },
            { kind: 'length-sq', segment: ['A', 'V'], value: radSquare(vertical) },
            { kind: 'length-sq', segment: ['U', 'N'], value: radSquare(shift) },
          ];
          const fragment = fragmentFixture(snapshot, claims, binding, perpendicularOffsetLength),
            render = createPerpendicularOffsetLengthTemplate(fragment.snapshot, fragment.proof, fragment.math);
          for (const locale of ['ru', 'en'] as const) {
            setAppLocale(locale);
            const printed = render(fragment.root, fragment.context)!;
            expect(printed.lines).toHaveLength(3);
            expect(printed.notes.join(' ').length).toBeLessThanOrEqual(280);
            if (locale === 'en') {
              expect(printed.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
              if (tV === tN) expect(printed.notes.join(' ')).not.toContain('triangle');
            }
          }
          const result = perpendicularOffsetLength.check(snapshot, binding, claims);
          expect(result).not.toBeNull();
          const output = result!.outputs[0];
          if (output.kind !== 'length-sq') throw Error('Length required');
          expect(radEq(output.value, radAdd(radSquare(across), radSquare(radSub(vertical, shift))))).toBe(true);
          for (let i = 0; i < claims.length; i++)
            expect(
              perpendicularOffsetLength.check(
                snapshot,
                binding,
                claims.filter((_, j) => j !== i),
              ),
            ).toBeNull();
          const { id: _id, ...original } = snapshot;
          const opposite = freezeSnapshot({ ...original, points: { ...snapshot.points, N: fixed(across, radNeg(shift)) } });
          const reversedClaim = {
            ...claims[3],
            kind: 'directed-scale',
            first: ['U', 'N'],
            second: ['A', 'C'],
            scale: radNeg(q(tN)),
          } as const;
          expect(
            perpendicularOffsetLength.check(
              opposite,
              binding,
              claims.map((c, i) => (i === 3 ? reversedClaim : c)),
            ),
          ).toBeNull();
        });
