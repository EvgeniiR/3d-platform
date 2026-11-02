/** Focused stages retain the finite figures needed when opened without preceding steps. */
import { anglePlanes } from '../rules/linearAngle';
import { angleRightRatio, angleScaledRays } from '../rules/angleMetric';
import { holds } from '../claim/truth';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { expect, it } from 'vitest';
import { application, fixed, ref, world } from '../claim/core.testSupport';
import { canonicalLine, freezeSnapshot, stableKey } from '../claim/identity';
import type { Claim, LineRef, ReplayedProof, RuleBinding } from '../claim/types';
import { completeTeachingWitnesses, rootAngleWitness, sameWitnessRays } from './witnesses';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { parseExact } from '../../math/parse';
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

it('matches shortened checked rays throughout positive scales and rejects reversed, zero or merely equal-angle arms', () => {
  const at = v3int(2, -1, 3),
    u = v3int(1, 2, 0),
    v = v3int(0, 3, 1);
  const target = { at, first: vAdd(at, u), second: vAdd(at, v) };
  for (const a of ['-3', '-1/3', '0', '1/1000', '1/3', '1', '7', '1000'])
    for (const b of ['-5', '-1/7', '0', '1/1000', '1/3', '1', '11', '1000']) {
      const first = vAdd(at, vScale(u, parseExact(a))),
        second = vAdd(at, vScale(v, parseExact(b)));
      const expected = !a.startsWith('-') && a !== '0' && !b.startsWith('-') && b !== '0';
      expect(sameWitnessRays({ at, first, second }, target), `${a},${b}`).toBe(expected);
      expect(sameWitnessRays({ at, first: second, second: first }, target), `swapped ${a},${b}`).toBe(expected);
    }
  const origin = v3int(0, 0, 0);
  expect(
    sameWitnessRays(
      { at: origin, first: v3int(1, 1, 0), second: v3int(-1, 1, 0) },
      { at: origin, first: v3int(1, 0, 0), second: v3int(0, 1, 0) },
    ),
  ).toBe(false);
  expect(sameWitnessRays({ ...target, at: v3int(3, -1, 3) }, target)).toBe(false);
});

it('selects the original reversed-ray theorem conclusion instead of its supplementary predecessor', () => {
  const snapshot = freezeSnapshot({
    points: { O: fixed(0, 0, 0), A: fixed(1, 0, 0), B: fixed(1, 1, 0), R: fixed(-1, 0, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const metric: RuleBinding = { kind: 'angle.right-ratio', at: 'O', a: 'A', b: 'B', right: 'A' };
  const checked = angleRightRatio.check(snapshot, metric, [
    { kind: 'orthogonal-directions', first: ['A', 'O'], second: ['A', 'B'] },
    { kind: 'length-sq', segment: ['O', 'A'], value: parseExact('1') },
    { kind: 'length-sq', segment: ['O', 'B'], value: parseExact('2') },
  ]);
  expect(checked).not.toBeNull();
  const scale: Claim = { kind: 'directed-scale', first: ['O', 'R'], second: ['O', 'A'], scale: parseExact('-1') };
  expect(holds(snapshot, scale)).toBe(true);
  const binding: RuleBinding = { kind: 'angle.scaled-rays', at: 'O', a: 'R', b: 'B', reference: ['O', 'A', 'B'] };
  const transferred = angleScaledRays.check(snapshot, binding, [checked!.outputs[0], scale]);
  expect(transferred).not.toBeNull();
  expect(holds(snapshot, transferred!.outputs[0])).toBe(true);
  expect(checked!.outputs[0].kind === 'angle' && checked!.outputs[0].value.cosSign).toBe(1);
  expect(transferred!.outputs[0].kind === 'angle' && transferred!.outputs[0].value.cosSign).toBe(-1);
  const source = application(snapshot, metric, [], checked!.outputs);
  const result = application(snapshot, binding, [ref(source)], transferred!.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [source, result],
    root: ref(result),
    context: PILOT_PROOF_CONTEXT,
    cost: 0,
    points: { O: v3int(0, 0, 0), A: v3int(1, 0, 0), B: v3int(1, 1, 0), R: v3int(-1, 0, 0) },
  };
  expect(rootAngleWitness(proof)).toEqual({ kind: 'rays', at: 'O', first: 'R', second: 'B', color: 'result' });
  expect(
    sameWitnessRays(
      { at: proof.points.O, first: proof.points.A, second: proof.points.B },
      { at: proof.points.O, first: proof.points.R, second: proof.points.B },
    ),
  ).toBe(false);
});

it('identifies the checked acute-plane fold without misidentifying its obtuse predecessor rays', () => {
  const snapshot = freezeSnapshot({
    points: { A: fixed(-1, 0, 0), B: fixed(1, 0, 0), S: fixed(0, 1, 2), T: fixed(0, 1, -2) },
    planes: { first: { triple: ['A', 'B', 'S'] }, second: { triple: ['A', 'B', 'T'] } },
    sources: {},
    reservedNames: [],
  });
  const measured: Claim = {
    kind: 'angle',
    target: { kind: 'dihedral', edge: ['A', 'B'], first: 'S', second: 'T' },
    value: { cosSquared: parseExact('9/25'), cosSign: -1 },
  };
  const premises: Claim[] = [
    { kind: 'in-plane', point: 'A', plane: 'first' },
    { kind: 'in-plane', point: 'B', plane: 'first' },
    { kind: 'in-plane', point: 'A', plane: 'second' },
    { kind: 'in-plane', point: 'B', plane: 'second' },
    { kind: 'in-plane', point: 'S', plane: 'first' },
    { kind: 'in-plane', point: 'T', plane: 'second' },
    measured,
  ];
  for (const premise of premises) expect(holds(snapshot, premise)).toBe(true);
  const binding: RuleBinding = {
    kind: 'angle.planes',
    first: 'first',
    second: 'second',
    edge: ['A', 'B'],
    firstSide: 'S',
    secondSide: 'T',
  };
  const checked = anglePlanes.check(snapshot, binding, premises);
  expect(checked).not.toBeNull();
  expect(holds(snapshot, checked!.outputs[0])).toBe(true);
  const source = application(snapshot, { kind: 'source.admit', source: 'fixture' }, [], premises);
  const result = application(
    snapshot,
    binding,
    premises.map((_, at) => ref(source, at)),
    checked!.outputs,
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [source, result],
    root: ref(result),
    context: PILOT_PROOF_CONTEXT,
    cost: 0,
    points: { A: v3int(-1, 0, 0), B: v3int(1, 0, 0), S: v3int(0, 1, 2), T: v3int(0, 1, -2) },
  };
  expect(rootAngleWitness(proof)).toEqual({ kind: 'supplement' });
});
