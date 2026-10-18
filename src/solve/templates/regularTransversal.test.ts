import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { RAD_ONE, radDiv, radEq, radIsZero, radMul, radSign, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { auxiliaryId } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { Claim, LineRef } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { regularTransversalDirection, regularTransversalDivision, regularTransversalFactors } from '../rules/regularTransversal';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createRegularTransversalTemplate, regularTransversalProfile } from './regularTransversal';

afterEach(() => setAppLocale('ru'));

it.each([3, 4, 6, 12])('checks the displayed oriented sine ratio independently over regular %i-gon chord directions', (n) => {
  const snapshot = createFigureSnapshot(templateScene('prism', { n: String(n), a: '2', h: '3' }), [], {}, {})!;
  if (snapshot.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
  const cycle = snapshot.figure.bottom;
  const at = (point: string) => resolvePoint(snapshot, point)!;
  const normal = vCross(vSub(at(cycle[1]), at(cycle[0])), vSub(at(cycle[2]), at(cycle[0])));
  for (const order of [cycle, [...cycle].reverse()])
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) {
        const first: LineRef = [order[i], order[(i + 1) % n]],
          second: LineRef = [order[k], order[(k + 1) % n]];
        const factors = regularTransversalFactors(order, first, second);
        if (!factors || first.some((point) => second.includes(point))) continue;
        const ca = vSub(at(first[0]), at(second[0])),
          ab = vSub(at(first[1]), at(first[0])),
          cd = vSub(at(second[1]), at(second[0]));
        // Oriented sines are cross products divided by positive lengths. Compare
        // their signs and squares separately so this oracle needs no radical extension.
        const crossRatio = radDiv(vDot(vCross(ca, ab), normal), vDot(vCross(cd, ab), normal))!;
        const sineSquared = radMul(radSquare(crossRatio), radDiv(vLenSq(cd), vLenSq(ca))!);
        const [u, v, r, s] = factors.sines;
        const orientation = radSign(radDiv(u, r)!);
        // Only the sign of u/r enters: the chord magnitudes are supplied separately.
        const signedRatio = radDiv(v, s)!;
        expect(radEq(sineSquared, radSquare(signedRatio))).toBe(true);
        expect(radSign(crossRatio)).toBe(orientation * radSign(signedRatio));
      }
});

it.each([
  [0, 1, 2, 3], // exterior intersection
  [0, 2, 1, 3], // interior diagonal intersection
  [0, 1, 1, 2], // shared endpoint
] as const)('prints a checked chord intersection %j without hiding its sign or using a degenerate triangle', (i, j, k, l) => {
  const base = createFigureSnapshot(templateScene('prism', { n: '6', a: '2', h: '3' }), [], {}, {})!;
  if (base.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
  const cycle = base.figure.bottom,
    first: LineRef = [cycle[i], cycle[j]],
    second: LineRef = [cycle[k], cycle[l]];
  const definition = { kind: 'line-intersection' as const, first, second },
    auxiliary = auxiliaryId(definition);
  const position = resolvePoint({ ...base, points: { ...base.points, [auxiliary]: { origin: 'auxiliary', definition } } }, auxiliary)!;
  const snapshot = {
    ...base,
    points: { ...base.points, X: { origin: 'given' as const, name: 'X', definition: { kind: 'fixed' as const, position } } },
  };
  const inputs: Claim[] = [
    { kind: 'regular-polygon', cycle },
    { kind: 'on-line', point: 'X', line: first },
    { kind: 'on-line', point: 'X', line: second },
  ];
  const binding = { kind: 'regular.transversal-division' as const, cycle, first, second, point: 'X' };
  const f = fragmentFixture(snapshot, inputs, binding, regularTransversalDivision);
  const direction = fragmentFixture(
    snapshot,
    [inputs[0]],
    { ...binding, kind: 'regular.transversal-direction' },
    regularTransversalDirection,
  );
  const factors = regularTransversalFactors(cycle, first, second)!;
  const endpoint = radIsZero(factors.t) || radEq(factors.t, RAD_ONE);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    for (const fixture of [f, direction]) {
      const fragment = createRegularTransversalTemplate(fixture.snapshot, fixture.proof, fixture.math)(fixture.root, fixture.context)!;
      expect(fragment.lines.length).toBeLessThanOrEqual(regularTransversalProfile(fixture.root)!);
      fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      if (locale === 'en') expect(fragment.notes.join(' ')).not.toMatch(/[А-Яа-я]/);
      if (fixture === f) {
        expect(fragment.lines.some((line) => line.includes('operatorname{sgn}'))).toBe(!endpoint);
        if (endpoint) expect(fragment.lines.join('')).not.toContain('\\angle');
      }
    }
  }
});
