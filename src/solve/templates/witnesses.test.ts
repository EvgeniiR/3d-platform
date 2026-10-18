/** Focused stages retain the finite figures needed when opened without preceding steps. */
import { expect, it } from 'vitest';
import { application, world } from '../claim/core.testSupport';
import { canonicalLine, stableKey } from '../claim/identity';
import type { LineRef, RuleBinding } from '../claim/types';
import { completeTeachingWitnesses } from './witnesses';
const app = (binding: RuleBinding) => application(world(), binding, [], []);
const key = (line: LineRef) => stableKey(canonicalLine(line));
const lines = (bindings: readonly RuleBinding[]) => new Set(completeTeachingWitnesses(bindings.map(app)).segments!.map((s) => key(s.line)));

it('completes every side and the exterior altitude of a finite triangle', () => {
  const actual = lines([{ kind: 'area.base-altitude', triangle: ['A', 'B', 'C'], vertex: 'A', foot: 'H' }]);
  for (const line of [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
    ['A', 'H'],
    ['B', 'H'],
    ['C', 'H'],
  ] as const)
    expect(actual.has(key(line))).toBe(true);
});

it('keeps both congruent right triangles in their declared comparison roles', () => {
  const binding: RuleBinding = { kind: 'metric.congruent-right-triangles', first: ['A', 'B', 'C'], second: ['D', 'E', 'F'] };
  const drawing = completeTeachingWitnesses([app(binding)], {
    segments: [
      { line: ['A', 'B'], color: 'a' },
      { line: ['A', 'B'], color: 'b' },
    ],
  });
  expect(drawing.segments!.filter(({ line }) => key(line) === key(['A', 'B'])).map((s) => s.color)).toEqual(['a', 'b']);
  for (const triangle of [binding.first, binding.second])
    for (let i = 0; i < 3; i++)
      expect(drawing.segments!.some(({ line }) => key(line) === key([triangle[i], triangle[(i + 1) % 3]]))).toBe(true);
});

it('retains complete triangle, trapezoid and hexagon area partitions without a scenario lookup', () => {
  for (const cycle of [
    ['A', 'B', 'C'],
    ['A', 'B', 'C', 'D'],
    ['A', 'B', 'C', 'D', 'E', 'F'],
  ]) {
    const triangles = cycle.slice(1, -1).map((p, i) => [cycle[0], p, cycle[i + 2]] as const);
    const drawing = lines([{ kind: 'section.area-fan', cycle, triangles }]);
    for (let i = 0; i < cycle.length; i++) expect(drawing.has(key([cycle[i], cycle[(i + 1) % cycle.length]]))).toBe(true);
    for (const triangle of triangles) for (let i = 0; i < 3; i++) expect(drawing.has(key([triangle[i], triangle[(i + 1) % 3]]))).toBe(true);
  }
});

it('shows the common base, both full pyramids and both heights in a bipyramid comparison', () => {
  const equator = ['A', 'B', 'C', 'D'] as const,
    poles = ['S', 'T'] as const;
  const actual = lines([{ kind: 'volume.bipyramid-sum', equator, poles, centre: 'O', plane: 'base' }]);
  for (const pole of poles) {
    for (const vertex of equator) expect(actual.has(key([pole, vertex]))).toBe(true);
    expect(actual.has(key([pole, 'O']))).toBe(true);
  }
  for (let i = 0; i < 4; i++) expect(actual.has(key([equator[i], equator[(i + 1) % 4]]))).toBe(true);
});
