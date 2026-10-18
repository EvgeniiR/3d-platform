import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { vCross, vSub, vIsZero } from '../../math/vec3';
import { radEq } from '../../math/rad';
import { auxiliaryId, factKey } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, LineRef } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { regularTransversalDirection, regularTransversalDivision, regularTransversalShare } from './regularTransversal';

it.each([3, 4, 6, 12])('sweeps directed regular %i-gon side transversals against independent exact truth', (n) => {
  const base = createFigureSnapshot(templateScene('prism', { n: String(n), a: '2', h: '3' }), [], {}, {})!;
  if (base.figure?.kind !== 'regular-prism') throw Error('Expected prism');
  const cycle = base.figure.bottom;
  for (const order of [cycle, [...cycle].reverse()])
    for (let i = 0; i < n; i++)
      for (let k = 0; k < n; k++) {
        const first: LineRef = [order[i], order[(i + 1) % n]],
          second: LineRef = [order[k], order[(k + 1) % n]];
        const positions = [...first, ...second].map((p) => resolvePoint(base, p)!);
        const parallel = vIsZero(vCross(vSub(positions[1], positions[0]), vSub(positions[3], positions[2])));
        const t = regularTransversalShare(order, first, second);
        expect(t === null).toBe(parallel);
        const regular: Claim = { kind: 'regular-polygon', cycle: order };
        const direction = { kind: 'regular.transversal-direction' as const, cycle: order, first, second };
        const checked = regularTransversalDirection.check(base, direction, [regular]);
        if (parallel) {
          expect(checked).toBeNull();
          continue;
        }
        expect(checked).not.toBeNull();
        for (const claim of checked!.outputs) expect(holds(base, claim), factKey(claim)).toBe(true);
        // Shared vertices need no auxiliary alias; all other intersections are independently resolved.
        if (first.some((p) => second.includes(p))) continue;
        const definition = { kind: 'line-intersection' as const, first, second },
          point = auxiliaryId(definition);
        const snapshot = { ...base, points: { ...base.points, [point]: { origin: 'auxiliary' as const, definition } } };
        const binding = { ...direction, kind: 'regular.transversal-division' as const, point };
        const premises: Claim[] = [regular, { kind: 'on-line', point, line: first }, { kind: 'on-line', point, line: second }];
        const division = regularTransversalDivision.check(snapshot, binding, premises);
        expect(division).not.toBeNull();
        for (const claim of division!.outputs) {
          expect(holds(snapshot, claim), factKey(claim)).toBe(true);
          if (claim.kind === 'division') expect(radEq(claim.t, t!)).toBe(true);
        }
        expect(regularTransversalDivision.check(snapshot, binding, premises.slice(1))).toBeNull();
      }
});
