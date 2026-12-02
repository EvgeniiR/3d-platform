/** Original projection/subtraction checks are independent of source route selection and numeric search. */
import { expect, it } from 'vitest';
import { RAD_ZERO, radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { v3, vAdd, vCross, vDot, vLenSq } from '../../math/vec3';
import { factKey, stableKey } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, ClaimPattern, Cycle } from '../claim/types';
import { sectionBase, sectionInput, rebuild } from '../sections/prepare.testSupport';
import { cubeCornerInventory } from '../sections/traceCertificate.testSupport';
import { sectionCapability } from './sectionSources';
import { polygonAreaProjectionInverse } from './polygonAreaProjectionInverse';
import { polygonCornerCutsInverse } from './polygonCornerCutsInverse';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { planeNormal } from './pilotIncidence';
import { sectionAreaCornerCuts, sectionAreaProjection } from './sectionAreas';
import { polygonProjectionConvex } from './polygonProjection';

function fixture(size: string, t: string) {
  const base = sectionBase(sectionInput('cube', t, size));
  const capability = sectionCapability(base)!;
  if (capability.family !== 'cube-parallel-triangle' || base.figure?.kind !== 'box') throw Error('Expected cube fixture');
  const inventory = cubeCornerInventory(capability.roles, base.figure);
  const snapshot = rebuild(base, {
    points: { ...base.points, ...inventory.auxiliaries, ...inventory.areaTail.auxiliaries },
    planes: { ...base.planes, ...inventory.planes },
  });
  const facts: Claim[] = [
    { kind: 'convex-polygon', cycle: inventory.cycle },
    ...inventory.cycle.map((point): Claim => ({ kind: 'in-plane', point, plane: base.section!.plane })),
    ...inventory.faces.map((cycle): Claim => ({ kind: 'square', cycle: cycle as [string, string, string, string] })),
  ];
  const point = (id: string) => resolvePoint(snapshot, id)!;
  const area = (cycle: Cycle) => {
    let cross = v3(RAD_ZERO, RAD_ZERO, RAD_ZERO);
    for (let at = 0; at < cycle.length; at++) cross = vAdd(cross, vCross(point(cycle[at]), point(cycle[(at + 1) % cycle.length])));
    return radDiv(vLenSq(cross), radFromInt(4))!;
  };
  const materialize = (pattern: ClaimPattern): Claim => {
    if (pattern.kind === 'polygon-area-sq') return { ...pattern, value: area(pattern.cycle) };
    if (pattern.kind === 'triangle-area-sq') return { ...pattern, value: area(pattern.triangle) };
    if (pattern.kind === 'angle' && pattern.target.kind === 'planes') {
      const a = planeNormal(snapshot, pattern.target.first)!,
        b = planeNormal(snapshot, pattern.target.second)!;
      return { ...pattern, value: { cosSign: 1, cosSquared: radDiv(radSquare(vDot(a, b)), radMul(vDot(a, a), vDot(b, b)))! } };
    }
    return pattern as Claim;
  };
  return { snapshot, facts, inventory, area, materialize };
}
function rows(cursor: IncrementalGeometryCursor) {
  const result: Extract<ReturnType<IncrementalGeometryCursor['next']>, { done?: false }>['value'][] = [];
  let next = cursor.next(),
    pauses = 0;
  while (!next.done) {
    if (next.value.kind === 'acquire') throw Error('This independent fixture already owns every projection definition');
    if (next.value.kind === 'checkpoint') pauses++;
    else result.push(next.value);
    next = cursor.next(null);
  }
  return { rows: result.filter((event) => event.kind === 'row'), pauses };
}
it.each([
  ['6', '1/3'],
  ['5/2', '2/5'],
  ['sqrt(2)', '3/4'],
])('proposes original projection and corner-cut obligations with no asserted metric value at scale %s and share %s', (size, t) => {
  const f = fixture(size, t);
  let ticks = 0;
  const view: IncrementalGeometryView = {
    goal: { kind: 'polygon-area-sq', cycle: f.inventory.cycle },
    snapshot: () => f.snapshot,
    points: () => Object.keys(f.snapshot.points),
    facts: () => f.facts,
    factsOfKinds: (...kinds) => f.facts.filter((claim) => kinds.includes(claim.kind)),
    spend: () => ++ticks % 4 !== 0,
  };
  const projected = rows(polygonAreaProjectionInverse(view));
  expect(projected.pauses).toBeGreaterThan(0);
  expect(projected.rows).toHaveLength(2);
  const projection = projected.rows.find((row) => row.obligation.binding.kind === 'section.area-projection')!.obligation;
  if (projection.binding.kind !== 'section.area-projection') throw Error('Missing original projection');
  const cut = rows(polygonCornerCutsInverse({ ...view, goal: { kind: 'polygon-area-sq', cycle: projection.binding.projected } }));
  expect(cut.rows).toHaveLength(1);
  for (const obligation of [...projected.rows.map((row) => row.obligation), ...cut.rows.map((row) => row.obligation)]) {
    expect(obligation.premises.every((claim) => !('value' in claim))).toBe(true);
    const rule = [polygonProjectionConvex, sectionAreaProjection, sectionAreaCornerCuts].find(
      (rule) => rule.id === obligation.binding.kind,
    )!;
    const premises = obligation.premises.map(f.materialize);
    expect(
      premises.every((claim) => holds(f.snapshot, claim)),
      stableKey(obligation.binding),
    ).toBe(true);
    const checked = rule.check(f.snapshot, obligation.binding, premises);
    expect(checked).not.toBeNull();
    expect(checked!.outputs.every((claim) => holds(f.snapshot, claim))).toBe(true);
    for (let at = 0; at < premises.length; at++)
      expect(
        rule.check(
          f.snapshot,
          obligation.binding,
          premises.filter((_claim, index) => index !== at),
        ),
        `missing port ${at}`,
      ).toBeNull();
  }
  const uninterrupted = rows(polygonAreaProjectionInverse({ ...view, spend: () => true }));
  expect(projected.rows.map((row) => stableKey(row.obligation))).toEqual(uninterrupted.rows.map((row) => stableKey(row.obligation)));
  expect(radEq(f.area(f.inventory.cycle), f.area([...f.inventory.cycle].reverse()))).toBe(true);
  expect(factKey({ kind: 'convex-polygon', cycle: projection.binding.projected })).not.toBe(
    factKey({ kind: 'convex-polygon', cycle: f.inventory.cycle }),
  );
});
