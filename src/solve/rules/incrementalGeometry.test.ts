import { expect, it } from 'vitest';
import { planeId } from '../claim/identity';
import { factShape } from '../claim/factShape';
import type { Claim, ClaimPattern, PlaneRecord, ProofSnapshot, Triple } from '../claim/types';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { constructionCandidates, admitConstructionWorld } from '../planning/constructionRequests';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { createFigureSnapshot } from './figureSources';
import { perpendicularTwoDirections } from './pilotIncidence';
import { definitionBox } from './definitionBoxPrism';
import { sectionParallelMembership } from './sectionIncidence';
import { incrementalGeometry, type IncrementalGeometryCursor, type IncrementalGeometryEvent } from './incrementalGeometry';

it.each(incrementalGeometryFixtures)('discovers the edge foot only when the linear-angle obligation opens for $id', (fixture) => {
  const input = fixture.input();
  const first = input.slots.plane1.map(({ id }) => id) as unknown as Triple;
  const second = input.slots.plane2.map(({ id }) => id) as unknown as Triple;
  const planes: Record<string, PlaneRecord> = { [planeId(first)]: { triple: first }, [planeId(second)]: { triple: second } };
  let snapshot = declareMetricSourcePlanes(createFigureSnapshot(input.scene!, [...first, ...second], planes, {})!);
  const requests: Extract<IncrementalGeometryEvent, { kind: 'acquire' }>[] = [];
  const open = (goal: ClaimPattern) =>
    incrementalGeometry({ goal, snapshot: () => snapshot, points: () => Object.keys(snapshot.points), spend: () => true });
  function acquire(cursor: IncrementalGeometryCursor, initial?: IteratorResult<IncrementalGeometryEvent>) {
    let event = initial ?? cursor.next(null);
    while (!event.done && event.value.kind === 'acquire') {
      requests.push(event.value);
      const candidate = [...constructionCandidates(snapshot, event.value.request)][0];
      expect(candidate).toBeDefined();
      const admitted = admitConstructionWorld(
        snapshot,
        { [candidate.point]: { origin: 'auxiliary', definition: candidate.definition, preferredName: candidate.preferredName } },
        { auxiliaries: 3, depth: 3, enumeration: 32 },
      );
      if (!admitted.ok) throw Error(admitted.reason);
      snapshot = admitted.snapshot;
      event = cursor.next(candidate.point);
    }
    if (event.done || event.value.kind !== 'row') throw Error('Missing theorem alternative');
    return event.value.obligation;
  }
  const root = acquire(open({ kind: 'angle', target: { kind: 'planes', first: planeId(first), second: planeId(second) } }));
  expect(root.binding.kind).toBe('angle.planes');
  if (root.binding.kind !== 'angle.planes') throw Error('Missing plane-angle consumer');
  expect(requests).toHaveLength(1);
  expect(requests[0].request).toMatchObject({ kind: 'definition', definition: { kind: 'midpoint' } });
  expect(Object.values(snapshot.points).filter(({ origin }) => origin === 'auxiliary')).toHaveLength(1);
  const normal = open({ kind: 'line-perp-plane', line: [root.binding.firstSide, root.binding.secondSide], plane: root.binding.second });
  const directionWitness = normal.next(null);
  expect(directionWitness.done).toBe(false);
  if (
    directionWitness.done ||
    directionWitness.value.kind !== 'row' ||
    directionWitness.value.obligation.binding.kind !== 'perpendicular.two-directions'
  )
    throw Error('Missing independent normal directions');
  const { binding, premises } = directionWitness.value.obligation;
  expect(snapshot.points[binding.intersection]).toBeDefined();
  expect(premises).toHaveLength(6);
  expect(perpendicularTwoDirections.check(snapshot, binding, premises as Claim[])?.outputs).toEqual([
    { kind: 'line-perp-plane', line: binding.line, plane: binding.plane },
  ]);
  for (let missing = 0; missing < premises.length; missing++)
    expect(
      perpendicularTwoDirections.check(snapshot, binding, premises.filter((_premise, index) => index !== missing) as Claim[]),
    ).toBeNull();
  const dihedral = root.premises.find((premise) => premise.kind === 'angle')!;
  const linear = acquire(open(dihedral));
  expect(linear.binding.kind).toBe('angle.linear-dihedral');
  expect(requests).toHaveLength(2);
  expect(requests[1].request.kind).toBe('foot-line');
  if (requests[1].request.kind !== 'foot-line') throw Error('Missing foot request');
  expect(snapshot.points[requests[1].request.point].definition.kind).toBe('midpoint');
  expect(linear.premises).toHaveLength(5);
  expect(linear.premises[0]).toEqual(linear.premises[2]);
});

it('keeps a refused projection request outside the mathematical obligation language', () => {
  const input = incrementalGeometryFixtures[0].input();
  const first = input.slots.plane1.map(({ id }) => id) as unknown as Triple;
  const second = input.slots.plane2.map(({ id }) => id) as unknown as Triple;
  const snapshot: ProofSnapshot = createFigureSnapshot(
    input.scene!,
    [...first, ...second],
    { [planeId(first)]: { triple: first }, [planeId(second)]: { triple: second } },
    {},
  )!;
  const cursor = incrementalGeometry({
    goal: { kind: 'angle', target: { kind: 'planes', first: planeId(first), second: planeId(second) } },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    spend: () => true,
  });
  let event = cursor.next(null),
    requests = 0;
  while (!event.done) {
    expect(event.value.kind).toBe('acquire');
    requests++;
    event = cursor.next(null);
  }
  expect(requests).toBeGreaterThan(0);
  expect(Object.values(snapshot.points).every(({ origin }) => origin === 'given')).toBe(true);
});

it('opens a parallel-line membership for native points outside a plane defining triple', () => {
  const input = incrementalGeometryFixtures[1].input();
  const first = input.slots.plane1.map(({ id }) => id) as unknown as Triple;
  const second = input.slots.plane2.map(({ id }) => id) as unknown as Triple;
  const snapshot = createFigureSnapshot(
    input.scene!,
    [...first, ...second],
    {
      [planeId(first)]: { triple: first },
      [planeId(second)]: { triple: second },
    },
    {},
  )!;
  const native = definitionBox.check(snapshot, { kind: 'definition.box', source: 'figure' }, [])!;
  for (const [point, plane] of [
    ['C1', planeId(second)],
    ['D1', planeId(first)],
  ]) {
    const goal = { kind: 'in-plane' as const, point, plane };
    const cursor = incrementalGeometry({ goal, snapshot: () => snapshot, points: () => Object.keys(snapshot.points), spend: () => true });
    let event = cursor.next(null),
      verified = false;
    while (!event.done) {
      if (event.value.kind === 'row' && event.value.obligation.binding.kind === 'section.parallel-membership') {
        const { binding, premises } = event.value.obligation;
        const parallel = premises.find((premise) => premise.kind === 'parallel-directions')!;
        const checked = sectionParallelMembership.check(snapshot, binding, premises as import('../claim/types').Claim[]);
        expect(checked?.outputs.some((output) => factShape(output) === factShape(goal))).toBe(true);
        if (native.outputs.some((output) => factShape(output) === factShape(parallel))) verified = true;
      }
      event = cursor.next(null);
    }
    expect(verified).toBe(true);
  }
});
