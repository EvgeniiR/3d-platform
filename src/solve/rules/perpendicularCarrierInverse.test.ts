/** Checked carrier membership reuses a plane; exact coplanarity alone does not authorize that reuse. */
import { expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, ClaimPattern } from '../claim/types';
import { projectionFootPlane } from './projection';
import { perpendicularPlanes, perpendicularPlaneSection } from './angleProjection';
import { incrementalPerpendicular } from './perpendicularInverse';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

function fixture() {
  const snapshot = freezeSnapshot({
    points: {
      A: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      B: { origin: 'given', definition: { kind: 'fixed', position: v3int(2, 0, 0) } },
      C: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 2, 0) } },
      D: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 2) } },
      P: { origin: 'given', definition: { kind: 'fixed', position: v3int(1, 1, 0) } },
      H: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'P', line: ['A', 'B'] } },
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, target: { triple: ['A', 'B', 'D'] } },
    sources: {},
    reservedNames: [],
  });
  const facts: Claim[] = [
    ...['P', 'A', 'B'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
    { kind: 'line-in-plane', line: ['A', 'C'], plane: 'base' },
    { kind: 'line-perp-plane', line: ['A', 'C'], plane: 'target' },
  ];
  let ticks = 0;
  const view = (goal: ClaimPattern, claims = facts): IncrementalGeometryView => ({
    goal,
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => claims,
    factsOfKinds: (...kinds) => claims.filter((claim) => kinds.includes(claim.kind)),
    spend: () => ++ticks % 3 !== 0,
  });
  return { snapshot, facts, view };
}
function first(cursor: IncrementalGeometryCursor) {
  let step = cursor.next();
  while (!step.done && step.value.kind === 'checkpoint') step = cursor.next(null);
  return step;
}
it('uses an existing checked carrier before requesting a coordinate-equivalent plane and keeps every original port', () => {
  const f = fixture();
  const step = first(incrementalPerpendicular(f.view({ kind: 'line-perp-plane', line: ['P', 'H'], plane: 'target' })));
  expect(step.done).toBe(false);
  if (step.done || step.value.kind !== 'row') throw Error('Expected an original plane-section obligation without acquisition');
  const { binding, premises } = step.value.obligation;
  expect(binding).toMatchObject({ kind: 'perpendicular.plane-section', first: 'base', second: 'target' });
  const claims = premises as Claim[];
  expect(claims.every((claim) => holds(f.snapshot, claim))).toBe(true);
  expect(perpendicularPlaneSection.check(f.snapshot, binding, claims)?.outputs).toEqual([
    { kind: 'line-perp-plane', line: ['P', 'H'], plane: 'target' },
  ]);
  for (let at = 0; at < claims.length; at++)
    expect(
      perpendicularPlaneSection.check(
        f.snapshot,
        binding,
        claims.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
  const missing = first(
    incrementalPerpendicular(
      f.view(
        { kind: 'line-perp-plane', line: ['P', 'H'], plane: 'target' },
        f.facts.filter((claim) => claim.kind !== 'in-plane' || claim.point !== 'P'),
      ),
    ),
  );
  expect(!missing.done && missing.value.kind).toBe('acquire');
});
it('joins an actual held normal and carrier directly through the original perpendicular-plane criterion', () => {
  const f = fixture();
  const step = first(incrementalPerpendicular(f.view({ kind: 'planes-perpendicular', first: 'base', second: 'target' })));
  if (step.done || step.value.kind !== 'row') throw Error('Expected the original held-normal criterion');
  const { binding, premises } = step.value.obligation;
  expect(binding).toEqual({ kind: 'perpendicular.planes', first: 'base', second: 'target', line: ['A', 'C'] });
  expect(perpendicularPlanes.check(f.snapshot, binding, premises as Claim[])?.outputs).toEqual([
    { kind: 'planes-perpendicular', first: 'base', second: 'target' },
  ]);
  expect(perpendicularPlanes.theorem?.backwardEarly).toBe(true);
  expect(perpendicularPlaneSection.theorem?.backwardEarly).toBe(true);
});

it('opens the original foot reader before generic discovery and keeps both membership and normal authority', () => {
  const f = fixture();
  const goal = { kind: 'foot-plane' as const, point: 'P', foot: 'H', plane: 'target' };
  const row = [
    ...projectionFootPlane.backward!({ snapshot: f.snapshot, goal, points: Object.keys(f.snapshot.points), spend: () => true }),
  ][0];
  expect(projectionFootPlane.theorem?.backwardEarly).toBe(true);
  expect(row.premises).toEqual([
    { kind: 'in-plane', point: 'H', plane: 'target' },
    { kind: 'line-perp-plane', line: ['H', 'P'], plane: 'target' },
  ]);
  const premises = row.premises as Claim[];
  expect(projectionFootPlane.check(f.snapshot, row.binding, premises)?.outputs).toEqual([goal]);
  for (let at = 0; at < premises.length; at++)
    expect(
      projectionFootPlane.check(
        f.snapshot,
        row.binding,
        premises.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
});
