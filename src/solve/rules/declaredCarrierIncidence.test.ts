/** Existing definition carriers supply requests, never model-certified plane membership. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3 } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointDefinition, PointRecord, ProofSnapshot } from '../claim/types';
import { incrementalGeometry, type IncrementalGeometryView, type IncrementalGeometryEvent } from './incrementalGeometry';
import { incidencePointOnContainedLine } from './pilotIncidence';

const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3(q(x), q(y), q(z)) },
});
const definitions: PointDefinition[] = [
  { kind: 'foot-line', point: 'T', line: ['D', 'E'] },
  { kind: 'parallel-intersection', through: 'P', direction: ['A', 'B'], carrier: ['D', 'E'] },
  { kind: 'line-intersection', first: ['P', 'Q'], second: ['D', 'E'] },
];
function fixture(definition: PointDefinition) {
  return freezeSnapshot({
    points: {
      A: fixed('0', '0'),
      B: fixed('1', '0'),
      C: fixed('0', '1'),
      D: { origin: 'given', definition: { kind: 'midpoint', a: 'D0', b: 'D1' } },
      D0: fixed('2', '0'),
      D1: fixed('2', '2'),
      E: fixed('2', '2'),
      P: fixed('3', '3/2'),
      Q: fixed('1', '3/2'),
      T: fixed('3', '3/2', '1'),
      X: { origin: 'auxiliary', definition },
    },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
  });
}
function carrierRows(snapshot: ProofSnapshot, spend = () => true) {
  const view: IncrementalGeometryView = {
    goal: { kind: 'in-plane', point: 'X', plane: 'base' },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    spend,
  };
  const cursor = incrementalGeometry(view),
    events: IncrementalGeometryEvent[] = [];
  let step = cursor.next();
  while (!step.done) {
    events.push(step.value);
    step = cursor.next(null);
  }
  return events.filter(
    (event): event is Extract<IncrementalGeometryEvent, { kind: 'row' }> =>
      event.kind === 'row' && event.obligation.binding.kind === 'incidence.point-on-contained-line',
  );
}
it.each(definitions)('retains the declared $kind carrier beyond the plane triple with both original ports', (definition) => {
  const snapshot = fixture(definition);
  const rows = carrierRows(snapshot);
  expect(rows).toHaveLength(definition.kind === 'line-intersection' ? 2 : 1);
  const { binding, premises } = rows.find(
    (event) => event.obligation.binding.kind === 'incidence.point-on-contained-line' && event.obligation.binding.line.includes('D'),
  )!.obligation;
  expect(binding).toEqual({ kind: 'incidence.point-on-contained-line', point: 'X', line: ['D', 'E'], plane: 'base' });
  expect(premises).toEqual([
    { kind: 'on-line', point: 'X', line: ['D', 'E'] },
    { kind: 'line-in-plane', line: ['D', 'E'], plane: 'base' },
  ]);
  expect((premises as Claim[]).every((claim) => holds(snapshot, claim))).toBe(true);
  expect(incidencePointOnContainedLine.check(snapshot, binding, premises as Claim[])?.outputs).toEqual([
    { kind: 'in-plane', point: 'X', plane: 'base' },
  ]);
  for (let at = 0; at < premises.length; at++)
    expect(
      incidencePointOnContainedLine.check(
        snapshot,
        binding,
        (premises as Claim[]).filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
});
it('does not replace a missing declared carrier by coincident coordinates and rejects cyclic parent definitions', () => {
  const original = fixture(definitions[1]);
  const fixedAlias = freezeSnapshot({ ...original, points: { ...original.points, X: fixed('2', '3/2') } });
  expect(carrierRows(fixedAlias)).toEqual([]);
  const cycle = freezeSnapshot({
    ...original,
    points: { ...original.points, D: { origin: 'given', definition: { kind: 'midpoint', a: 'X', b: 'E' } } },
  });
  expect(carrierRows(cycle)).toEqual([]);
});

it('retains both actual intersection carriers across a work pause', () => {
  const snapshot = fixture(definitions[2]);
  let ticks = 0;
  expect(carrierRows(snapshot, () => ++ticks % 2 !== 0)).toEqual(carrierRows(snapshot));
});
