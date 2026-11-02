import { incrementalMeasures } from './incrementalMeasures';
import { SECTION_RULES } from '../sections/registry';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { parseExact } from '../../math/parse';
import { createFigureSnapshot } from './figureSources';
import { regularCentre, regularRadius } from './regularMetric';
import { incrementalSolidGeometry } from './incrementalSolids';
import type { Claim, LineRef } from '../claim/types';

function fixture() {
  let scene = templateScene('cube', { a: '4' });
  const cycle = ['M', 'N', 'K', 'P', 'Q', 'R'];
  const edges: LineRef[] = [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'C1'],
    ['C1', 'D1'],
    ['D1', 'A1'],
    ['A1', 'A'],
  ];
  for (const [index, name] of cycle.entries())
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: edges[index][0], b: edges[index][1] } }).scene;
  scene = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'M', b: 'P' } }).scene;
  const snapshot = createFigureSnapshot(scene, [...cycle, 'O'], {}, {})!;
  if (!snapshot) throw Error('Invalid authored regular-section fixture');
  const polygon: Claim = { kind: 'regular-polygon', cycle };
  const centre: Claim = { kind: 'polygon-centre', point: 'O', cycle };
  return { snapshot, cycle, polygon, centre };
}

it('offers the original centre and fan roles for a checked section outside native figure rings', () => {
  const { snapshot, cycle, polygon } = fixture();
  const cursor = incrementalSolidGeometry({
    goal: { kind: 'polygon-area-sq', cycle },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => [polygon],
    factsOfKinds: () => [polygon],
    spend: () => true,
  });
  let next = cursor.next();
  expect(next.done).toBe(false);
  expect(next.value).toMatchObject({ kind: 'acquire', request: { kind: 'midpoint', a: 'M', b: 'P', structural: true } });
  next = cursor.next('O');
  expect(next.value).toMatchObject({ kind: 'row', obligation: { binding: { kind: 'regular.centre', centre: 'O', cycle } } });
  if (next.done || next.value.kind !== 'row') throw Error('Missing original centre row');
  expect(
    regularCentre.check(snapshot, next.value.obligation.binding, [
      polygon,
      { kind: 'division', point: 'O', a: 'M', b: 'P', t: parseExact('1/2') },
    ]),
  ).not.toBeNull();
  expect(cursor.next(null).value).toMatchObject({ kind: 'row', obligation: { binding: { kind: 'area.equilateral' } } });
  expect(cursor.next(null).value).toMatchObject({ kind: 'row', obligation: { binding: { kind: 'area.regular-fan', centre: 'O' } } });
});

it('resumes the original radius reduction when a nonnative regular ring is learned after the early scan', () => {
  const { snapshot, cycle, polygon, centre } = fixture();
  const rows = [
    ...regularRadius.backward!({
      snapshot,
      goal: { kind: 'length-sq', segment: ['O', 'M'] },
      points: Object.keys(snapshot.points),
      facts: [polygon, centre],
      early: false,
      spend: () => true,
    }),
  ];
  const row = rows.find((row) => row.binding.kind === 'regular.radius' && row.binding.vertex === 'M');
  expect(row).toBeDefined();
  if (!row) throw Error('Missing learned-ring radius role');
  const premises: Claim[] = [polygon, centre, { kind: 'length-sq', segment: [cycle[0], cycle[1]], value: parseExact('8') }];
  expect(regularRadius.check(snapshot, row.binding, premises)?.outputs).toContainEqual({
    kind: 'length-sq',
    segment: ['M', 'O'],
    value: parseExact('8'),
  });
  for (let index = 0; index < premises.length; index++)
    expect(
      regularRadius.check(
        snapshot,
        row.binding,
        premises.filter((_claim, at) => at !== index),
      ),
    ).toBeNull();
});

it('retains the original ratio theorem row before asking for its scaled length', () => {
  const { snapshot } = fixture();
  const events: import('./incrementalGeometry').IncrementalGeometryEvent[] = [];
  const cursor = incrementalMeasures({
    goal: { kind: 'length-sq', segment: ['M', 'N'] },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    rules: SECTION_RULES,
    facts: () => [],
    spend: () => true,
  });
  for (let next = cursor.next(); !next.done; next = cursor.next(null)) events.push(next.value);
  const relation = events.findIndex((event) => event.kind === 'row' && event.obligation.binding.kind === 'section.thales-converse');
  const measure = events.findIndex((event) => event.kind === 'row' && event.obligation.binding.kind === 'section.scale-length');
  expect(relation).toBeGreaterThanOrEqual(0);
  expect(measure).toBeGreaterThan(relation);
  const event = events[relation];
  if (event.kind !== 'row') throw Error('Missing original ratio obligation');
  expect(event.obligation.premises.map((claim) => claim.kind)).toEqual(['noncollinear', 'division', 'division']);
  const rule = SECTION_RULES.find((rule) => rule.id === event.obligation.binding.kind)!;
  const premises = event.obligation.premises as readonly Claim[];
  expect(rule.check(snapshot, event.obligation.binding, premises)).not.toBeNull();
  for (let index = 0; index < premises.length; index++)
    expect(
      rule.check(
        snapshot,
        event.obligation.binding,
        premises.filter((_claim, at) => at !== index),
      ),
    ).toBeNull();
});
