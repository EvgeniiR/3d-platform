import { expect, it } from 'vitest';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { parseExact } from '../math/parse';
import { radToNumber } from '../math/rad';
import { LIBRARY } from '../tasks/library';
import { solve } from './solvers';
import type { Pt, Solution, TaskKind, SolveInput } from './types';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';

type Triple = [number, number, number];
const components = (point: Pt): Triple => [point.position.x, point.position.y, point.position.z].map(radToNumber) as Triple;
const subtract = (a: Triple, b: Triple): Triple => a.map((value, i) => value - b[i]) as Triple;
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function equal(a: Triple, b: Triple, context: string) {
  for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i]), context).toBeLessThan(1e-8 * Math.max(1, Math.abs(a[i]), Math.abs(b[i])));
}
/** Interpret printed vector assignments in order; a symbol cannot silently acquire another value. */
function readNormals(lines: string[]): Map<string, Triple> {
  const values = new Map<string, Triple>();
  for (const line of lines) {
    const [left, ...right] = line.split('=');
    const symbol = left.trim(),
      expression = right.join('=');
    if (!/^\\vec\{[nw](?:_[12])?\}(?:_\{.*\})?$/.test(symbol) || !right.length) continue;
    const key = (symbol: string) => symbol.replace(/^\\vec\{([nw](?:_[12])?)\}/, '$1');
    const name = key(symbol),
      rhs = expression.split('=').at(-1)!.trim();
    let value: Triple | undefined;
    const tuple = /^\\left\((.*)\\right\)$/.exec(rhs);
    if (tuple) value = tuple[1].split(';').map((component) => printedArithmetic(component.replace(/\\ /g, '').trim())) as Triple;
    const multiple = /^(?:(.*)\\cdot\s*|(-)?)(\\vec\{[nw](?:_[12])?\}(?:_\{.*\})?)$/.exec(rhs);
    if (multiple) {
      const premise = values.get(key(multiple[3]));
      expect(premise, `Missing earlier vector in ${line}`).toBeDefined();
      const factor = multiple[1] ? printedArithmetic(multiple[1]) : multiple[2] ? -1 : 1;
      expect(factor).not.toBe(0);
      value = premise!.map((component) => component * factor) as Triple;
    }
    if (!value) continue;
    expect(value.length).toBe(3);
    const prior = values.get(name);
    if (prior) equal(prior, value, `Contradictory assignment: ${line}`);
    values.set(name, value);
  }
  return values;
}
function checkNormalReadout(solution: Solution, planes: Pt[][]) {
  const lines = solution.steps.flatMap((step) => step.lines),
    values = readNormals(lines);
  let count = 0;
  for (const [index, plane] of planes.entries()) {
    const name = planes.length === 2 ? `n_${index + 1}` : 'n',
      normal = values.get(name);
    if (!normal) continue;
    count++;
    const [p, q, r] = plane.map(components),
      raw = cross(subtract(q, p), subtract(r, p));
    const normalStep = solution.steps.find((step) => step.lines.some((line) => new RegExp(`^\\\\vec\\{${name}\\}\\s*=`).test(line)));
    const coordinatePlane = normalStep?.lines.find((line) => /\)=O(?:xy|zx|yz)$/.test(line));
    if (coordinatePlane) {
      const axis = coordinatePlane.endsWith('Oxy') ? 2 : coordinatePlane.endsWith('Ozx') ? 1 : 0;
      expect(plane.every((point) => components(point)[axis] === 0)).toBe(true);
      equal(normal, [0, 1, 2].map((i) => Number(i === axis)) as Triple, 'Coordinate-plane normal is its positive axis unit vector');
    } else {
      const product = values.get(name.replace('n', 'w')) ?? normal;
      equal(product, raw, 'Printed cross product must retain its actual magnitude and orientation');
    }
    equal(cross(normal, raw), [0, 0, 0], 'Chosen normal must remain proportional to the product');
    expect(Math.hypot(...normal)).toBeGreaterThan(0);
    for (const step of solution.steps)
      for (const cue of step.cues) {
        if (cue.kind === 'vector' && cue.label === name.replace('_1', '₁').replace('_2', '₂')) {
          const from = [cue.from.x, cue.from.y, cue.from.z].map(radToNumber) as Triple,
            to = [cue.to.x, cue.to.y, cue.to.z].map(radToNumber) as Triple;
          // The cue shows the vector the step selected — the same direction, the reversal
          // included. Not the same length: a normal is defined up to a positive factor, and
          // the arrow is drawn at a share of the figure so that a normal whose coordinates
          // would not reduce to integers does not arrive seven times the size of the prism.
          const drawn = subtract(to, from);
          equal(cross(drawn, normal), [0, 0, 0], 'Normal cue must point along the selected vector');
          expect(
            drawn.reduce((sum, value, i) => sum + value * normal[i], 0),
            'Normal cue must point the way the step chose',
          ).toBeGreaterThan(0);
        }
      }
  }
  for (const line of lines) {
    const dot = /^\\vec\{n_1\}\s*\\cdot\s*\\vec\{n_2\}\s*=\s*(.*)$/.exec(line);
    if (dot) {
      const a = values.get('n_1')!,
        b = values.get('n_2')!;
      expect(printedArithmetic(dot[1])).toBeCloseTo(
        a.reduce((sum, value, i) => sum + value * b[i], 0),
        9,
      );
    }
  }
  return count;
}
it('the printed-assignment check detects a silent normal redefinition', () => {
  expect(() => readNormals(['\\vec{n_2} = \\left(16;\\ 16;\\ -16\\right)', '\\vec{n_2} = \\left(1;\\ 1;\\ -1\\right)'])).toThrow();
});
it('all normal consumers preserve product, explicit scaling, selected vector and cue meaning over signs and exact scales', () => {
  let checked = 0;
  for (const scale of ['1', '4', '1/3', '√2', '1+√2'])
    for (const reverse of [false, true]) {
      const point = (name: string, x: string, y: string, z: string): Pt => ({
        id: name,
        name,
        position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) },
      });
      const a = point('A', '0', '0', '0'),
        b = point('B', scale, '0', '0'),
        c = point('C', scale, scale, '0'),
        d = point('D', '0', scale, '0'),
        top = point('A1', '0', '0', scale),
        other = point('C1', scale, scale, scale);
      const base = reverse ? [a, c, b] : [a, b, c],
        oblique = reverse ? [b, other, d] : [b, d, other];
      const equationPlane = reverse ? [a, other, d] : [a, d, other];
      const fixtures: [TaskKind, SolveInput, Pt[][]][] = [
        ['angle-planes', { slots: { plane1: base, plane2: oblique } }, [base, oblique]],
        ['angle-line-plane', { slots: { line: [a, top], plane: oblique } }, [oblique]],
        ['distance-point-plane', { slots: { point: [a], plane: oblique } }, [oblique]],
        ['plane-equation', { slots: { plane: equationPlane } }, [equationPlane]],
      ];
      for (const [kind, input, planes] of fixtures) {
        const result = solve(kind, input);
        expect(result.ok).toBe(true);
        if (result.ok) checked += checkNormalReadout(result.solution, planes);
      }
    }
  expect(checked).toBe(50);
});
it('catalogue normal definitions remain consistent including cutting planes', () => {
  let checked = 0;
  for (const task of LIBRARY) {
    if (
      !['angle-planes', 'angle-line-plane', 'distance-point-plane', 'plane-equation', 'section'].includes(task.kind) ||
      ['cylinder', 'cone', 'sphere'].includes(task.template.id)
    )
      continue;
    const { input } = libraryInput(task);
    const { slots } = input;
    const planes = input.planes ?? {};
    const result = solve(task.kind, input);
    expect(result.ok, task.id).toBe(true);
    if (!result.ok) continue;
    // A plane given by parallelism is not a list of points; its normal is checked where it is defined.
    if (typeof planes[task.kind === 'angle-planes' ? 'plane1' : 'plane'] === 'object') continue;
    try {
      checked += checkNormalReadout(result.solution, task.kind === 'angle-planes' ? [slots.plane1, slots.plane2] : [slots.plane]);
    } catch (error) {
      throw new Error(`${task.id}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
  expect(checked).toBeGreaterThan(25);
});
