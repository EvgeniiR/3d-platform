import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { v3 } from '../../math/vec3';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot } from '../claim/types';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { incrementalParallelProjection } from './incrementalParallelProjection';
import { projectionParallelDivision } from './parallelProjection';

it('acquires only the images consumed by one original projection theorem and leaves every premise open', () => {
  const fixed = (x: number, y: number, z: number): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(parseExact(String(x)), parseExact(String(y)), parseExact(String(z))) },
  });
  const facts: readonly Claim[] = [
    { kind: 'on-line', point: 'P', line: ['U', 'V'] },
    { kind: 'division', point: 'R', a: 'A', b: 'B', t: parseExact('1/2') },
  ];
  let snapshot: ProofSnapshot = freezeSnapshot({
    points: {
      U: fixed(0, 0, 0),
      V: fixed(0, 0, 1),
      X: fixed(1, 0, 0),
      Y: fixed(0, 1, 0),
      A: fixed(1, 2, 1),
      B: fixed(3, 2, 2),
      P: { origin: 'given', definition: { kind: 'midpoint', a: 'U', b: 'V' } },
      R: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
    },
    planes: { plane: { triple: ['U', 'X', 'Y'] } },
    sources: {},
    reservedNames: [],
  });
  let work = 0,
    acquired = 0;
  const cursor = incrementalParallelProjection({
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => facts,
    goal: { kind: 'length-ratio-sq', numerator: ['R', 'P'], denominator: ['X', 'Y'] },
    spend: () => ++work < 2048,
  });
  let next = cursor.next();
  while (!next.done && next.value.kind === 'acquire') {
    expect(next.value.request.kind).toBe('definition');
    if (next.value.request.kind !== 'definition') throw Error('Expected declared image');
    const definition = next.value.request.definition;
    expect(definition.kind).toBe('parallel-plane-intersection');
    const point = auxiliaryId(definition),
      admitted = admitConstructionWorld(
        snapshot,
        { [point]: { origin: 'auxiliary', definition } },
        { auxiliaries: 3, depth: 2, enumeration: 512 },
      );
    if (!admitted.ok) throw Error(admitted.reason);
    snapshot = admitted.snapshot;
    acquired++;
    next = cursor.next(point);
  }
  expect(acquired).toBe(3);
  expect(next.done).toBe(false);
  if (next.done || next.value.kind !== 'row') throw Error('Expected single local projection obligation');
  const row = next.value.obligation;
  expect(row.binding.kind).toBe('projection.parallel-division');
  expect(row.premises.every((claim) => holds(snapshot, claim as Claim))).toBe(true);
  const checked = projectionParallelDivision.check(snapshot, row.binding, row.premises as readonly Claim[]);
  expect(checked?.outputs[0]).toMatchObject({ kind: 'division', t: parseExact('1/2') });
  row.premises.forEach((_, omitted) =>
    expect(
      projectionParallelDivision.check(snapshot, row.binding, row.premises.filter((_, at) => at !== omitted) as readonly Claim[]),
    ).toBeNull(),
  );
  expect(work).toBeGreaterThan(acquired);
});

it('opens an intersection only for a consumed projected endpoint with checked nonparallel carriers', async () => {
  const { constructionLineIntersection } = await import('./sectionIncidence');
  const fixed = (x: number, y: number, z: number): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(parseExact(String(x)), parseExact(String(y)), parseExact(String(z))) },
  });
  const axis = ['U', 'V'] as const,
    plane = ['U', 'X', 'Y'] as const;
  const image = (through: string) => ({ kind: 'parallel-plane-intersection' as const, through, direction: axis, plane });
  const a = auxiliaryId(image('A')),
    b = auxiliaryId(image('B')),
    r = auxiliaryId(image('R'));
  const facts: readonly Claim[] = [
    { kind: 'on-line', point: 'P', line: axis },
    { kind: 'on-line', point: r, line: [a, b] },
    { kind: 'not-parallel-directions', first: [a, b], second: ['X', 'Y'] },
  ];
  const snapshot = freezeSnapshot({
    points: {
      U: fixed(0, 0, 0),
      V: fixed(0, 0, 1),
      X: fixed(1, 0, 0),
      Y: fixed(0, 1, 0),
      A: fixed(1, 2, 1),
      B: fixed(3, 2, 2),
      P: { origin: 'given', definition: { kind: 'midpoint', a: 'U', b: 'V' } },
      R: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      [a]: { origin: 'auxiliary', definition: image('A') },
      [b]: { origin: 'auxiliary', definition: image('B') },
      [r]: { origin: 'auxiliary', definition: image('R') },
    },
    planes: { plane: { triple: plane } },
    sources: {},
    reservedNames: [],
  });
  const view = {
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => facts,
    goal: { kind: 'length-ratio-sq' as const, numerator: ['R', 'P'] as const, denominator: ['X', 'Y'] as const },
    spend: () => true,
  };
  const cursor = incrementalParallelProjection(view),
    next = cursor.next();
  expect(next.done).toBe(false);
  if (next.done || next.value.kind !== 'acquire' || next.value.request.kind !== 'definition')
    throw Error('Expected local intersection request');
  const definition = next.value.request.definition;
  expect(definition).toEqual({ kind: 'line-intersection', first: [a, b], second: ['X', 'Y'] });
  const point = auxiliaryId(definition),
    admitted = admitConstructionWorld(
      snapshot,
      { [point]: { origin: 'auxiliary', definition } },
      { auxiliaries: 4, depth: 3, enumeration: 512 },
    );
  if (!admitted.ok) throw Error(admitted.reason);
  if (definition.kind !== 'line-intersection') throw Error('Expected line definition');
  const binding = {
    kind: 'construction.line-intersection' as const,
    point,
    first: definition.first,
    second: definition.second,
    plane: 'plane',
  };
  const premises: Claim[] = [
    { kind: 'line-in-plane', line: definition.first, plane: 'plane' },
    { kind: 'line-in-plane', line: definition.second, plane: 'plane' },
    facts[2],
  ];
  expect(constructionLineIntersection.check(admitted.snapshot, binding, premises)?.introduces).toEqual([point]);
  expect(constructionLineIntersection.check(admitted.snapshot, binding, premises.slice(0, 2))).toBeNull();
  const refused = incrementalParallelProjection({ ...view, facts: () => facts.slice(0, 2) });
  let event = refused.next(),
    lineRequests = 0;
  for (let at = 0; !event.done && at < 128; at++) {
    if (
      event.value.kind === 'acquire' &&
      event.value.request.kind === 'definition' &&
      event.value.request.definition.kind === 'line-intersection'
    )
      lineRequests++;
    event = refused.next(null);
  }
  expect(lineRequests).toBe(0);
});

it('proposes original incidence replacements from checked carriers in every edge orientation', async () => {
  const { PARALLEL_PROJECTION_RULES, incidenceReplaceCarrier } = await import('./parallelProjection');
  const { factKey } = await import('../claim/identity');
  const fixed = (x: string, y: string): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: v3(parseExact(x), parseExact(y), parseExact('0')) },
  });
  const snapshot = freezeSnapshot({
    points: { A: fixed('0', '0'), B: fixed('2', '0'), C: fixed('0', '2'), F: fixed('1/2', '0'), T: fixed('1', '0') },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const facts: Claim[] = [
    { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
    { kind: 'on-line', point: 'F', line: ['B', 'A'] },
    { kind: 'on-line', point: 'T', line: ['A', 'B'] },
  ];
  const view = { snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true };
  const collinear = PARALLEL_PROJECTION_RULES.find((rule) => rule.id === 'incidence.replace-collinear')!;
  const rows = [...collinear.propose(view)];
  const row = rows.find(
    (row) => row.binding.kind === 'incidence.replace-collinear' && row.binding.point === 'F' && row.binding.triangle[0] === 'B',
  );
  expect(row).toBeDefined();
  const premises = row!.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);
  expect(collinear.check(snapshot, row!.binding, premises)?.outputs[0]).toMatchObject({ kind: 'noncollinear' });
  expect(collinear.check(snapshot, row!.binding, premises.slice(0, 1))).toBeNull();
  const carrier = [...incidenceReplaceCarrier.propose(view)].find(
    (row) => row.binding.kind === 'incidence.replace-carrier' && row.binding.point === 'F' && row.binding.line.includes('T'),
  );
  expect(carrier).toBeDefined();
  const support = carrier!.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);
  expect(incidenceReplaceCarrier.check(snapshot, carrier!.binding, support)?.outputs[0]).toMatchObject({ kind: 'on-line', point: 'F' });
  expect(incidenceReplaceCarrier.check(snapshot, carrier!.binding, [])).toBeNull();
  expect([...collinear.propose({ ...view, spend: () => false })]).toEqual([]);
  expect([...incidenceReplaceCarrier.propose({ ...view, spend: () => false })]).toEqual([]);
});
