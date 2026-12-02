import { describe, expect, it } from 'vitest';
import { application, fixed, q, ref, world } from './core.testSupport';
import { checkedArithmeticWork, schoolArithmeticExplanation } from './arithmeticWork';
import { freezeSnapshot } from './identity';
import type { Claim } from './types';

const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) });
const build = (first: string, second: string) => {
  const snapshot = freezeSnapshot({ ...world(), sources: {} });
  const given = application(snapshot, { kind: 'source.admit', source: 'fixture' }, [], [length('B', 'C', first), length('A', 'B', second)]);
  const computed = application(
    snapshot,
    { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'C' },
    [ref(given, 0), ref(given, 1)],
    [length('A', 'C', '1')],
  );
  return { snapshot, given, computed };
};

describe('school arithmetic operand DAG', () => {
  it('retains radical and rational operand work when the answer cancels to one', () => {
    // These isolated accounting fixtures exercise exact expressions, not theorem admission.
    const simple = build('2', '1');
    const radical = build('1+sqrt(2)', 'sqrt(2)');
    const fractional = build('4/3', '1/3');
    const inspect = (x: ReturnType<typeof build>) => checkedArithmeticWork(x.snapshot, [x.given, x.computed], ref(x.computed));
    expect(inspect(simple).operations).toBe(2); // subtraction and final answer root
    expect(inspect(radical).radicals).toBeGreaterThan(inspect(simple).radicals);
    expect(inspect(fractional).fractions).toBeGreaterThan(inspect(simple).fractions);
    expect(inspect(radical).unknown).toEqual([]);
  });

  it('keeps squares through an altitude without inventing intermediate root evaluations', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const given = application(
      snapshot,
      { kind: 'source.admit', source: 'fixture' },
      [],
      [length('A', 'B', '4'), length('A', 'C', '9'), length('B', 'C', '13')],
    );
    const altitude = application(
      snapshot,
      { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'C', foot: 'D' },
      [ref(given, 0), ref(given, 1), ref(given, 2)],
      [length('A', 'D', '36/13')],
    );
    expect(checkedArithmeticWork(snapshot, [given, altitude], ref(altitude))).toMatchObject({ operations: 3, radicals: 1, unknown: [] });
  });

  it('shares the same commutative operation once through multiple consumers and opaque provenance ids', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const given = application(snapshot, { kind: 'source.admit', source: 'fixture' }, [], [length('A', 'B', '4'), length('A', 'C', '9')]);
    const a = application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
      [ref(given, 0), ref(given, 1)],
      [length('B', 'C', '13')],
    );
    const b = application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'B' },
      [ref(given, 1), ref(given, 0)],
      [length('C', 'B', '13')],
    );
    const reversedGiven = application(snapshot, { kind: 'source.admit', source: 'fixture' }, [], [...given.outputs].reverse());
    const reversed = application(snapshot, b.binding, [ref(reversedGiven, 0), ref(reversedGiven, 1)], b.outputs);
    const operandQuantities = (apps: (typeof a)[], root: typeof a) => {
      const explanation = schoolArithmeticExplanation(snapshot, apps, ref(root));
      const sum = explanation.expressions.find((expression) => expression.kind === 'operation' && expression.operation === 'add');
      if (sum?.kind !== 'operation') throw Error('Expected the checked Pythagoras sum');
      return sum.operands.map((id) => {
        const operand = explanation.expressions.find((expression) => expression.id === id);
        if (operand?.kind !== 'quantity') throw Error('Expected the original checked leg quantity');
        return operand.quantity;
      });
    };
    expect(operandQuantities([reversedGiven, reversed], reversed)).toEqual(operandQuantities([given, a], a));
    expect(operandQuantities([given, b], b)).toEqual(operandQuantities([given, a], a));
    expect(checkedArithmeticWork(snapshot, [reversedGiven, reversed], ref(reversed))).toEqual(
      checkedArithmeticWork(snapshot, [given, a], ref(a)),
    );
    const done = application(
      snapshot,
      { kind: 'metric.equal-segment', first: ['B', 'C'], second: ['C', 'B'] },
      [ref(a), ref(b)],
      [length('C', 'B', '13')],
    );
    const apps = [given, a, b, done];
    const work = checkedArithmeticWork(snapshot, apps, ref(done));
    expect(work).toMatchObject({ operations: 2, unknown: [] });
    const renamed = apps.map((app, index) => ({
      ...app,
      id: `opaque-${index}`,
      premises: app.premises.map((p) => ({ ...p, app: `opaque-${apps.findIndex((x) => x.id === p.app)}` })),
    }));
    expect(checkedArithmeticWork(snapshot, renamed, { ...ref(done), app: 'opaque-3' })).toEqual(work);
  });

  it('keeps nested commutative display operands stable without reordering a quotient', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const inspect = (reverse: boolean) => {
      const lengths = [length('A', 'B', '4'), length('C', 'D', '16'), length('A', 'D', '9')];
      const given = application(snapshot, { kind: 'source.admit', source: 'fixture' }, [], reverse ? [...lengths].reverse() : lengths);
      const area = application(
        snapshot,
        {
          kind: 'section.area-parallel-bases',
          cycle: ['A', 'B', 'C', 'D'],
          bases: reverse
            ? [
                ['C', 'D'],
                ['A', 'B'],
              ]
            : [
                ['A', 'B'],
                ['C', 'D'],
              ],
          vertex: 'A',
          foot: 'D',
        },
        given.outputs.map((_claim, at) => ref(given, at)),
        [{ kind: 'section-area-sq', plane: 'fixture', cycle: ['A', 'B', 'C', 'D'], value: q('81') }],
      );
      const explanation = schoolArithmeticExplanation(snapshot, [given, area], ref(area));
      expect(explanation.unsupported).toEqual([]);
      const result = explanation.applications.find((entry) => entry.owner === area.id)!.results[0].expression;
      const shape = (id: number): unknown => {
        const expression = explanation.expressions.find((entry) => entry.id === id)!;
        return expression.kind === 'quantity' ? expression.quantity : [expression.operation, ...expression.operands.map(shape)];
      };
      return { shape: shape(result), work: checkedArithmeticWork(snapshot, [given, area], ref(area)) };
    };
    const original = inspect(false),
      reversed = inspect(true);
    expect(reversed).toEqual(original);
    expect(original.shape).toMatchObject(['divide', expect.any(Array), 'constant:2']);
    expect(JSON.stringify(original.shape)).toContain('add');
    expect(JSON.stringify(original.shape)).toContain('multiply');
  });

  it('writes a number before what it multiplies', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const given = application(
      snapshot,
      { kind: 'source.admit', source: 'fixture' },
      [],
      [length('A', 'B', '9'), length('B', 'C', '16'), length('C', 'A', '25')],
    );
    const area = application(
      snapshot,
      { kind: 'area.heron', triangle: ['A', 'B', 'C'] },
      given.outputs.map((_claim, at) => ref(given, at)),
      [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('36') }],
    );
    const { expressions, unsupported } = schoolArithmeticExplanation(snapshot, [given, area], ref(area));
    expect(unsupported).toEqual([]);
    const number = (id: number) => {
      const entry = expressions.find((expression) => expression.id === id)!;
      return entry.kind === 'quantity' && entry.quantity.startsWith('constant:');
    };
    const scaled = expressions.flatMap((entry) =>
      entry.kind === 'operation' && entry.operation === 'multiply' && entry.operands.some(number) ? [entry.operands] : [],
    );
    // The factored form of Heron's identity has one multiplier in the numerator.
    expect(scaled).toHaveLength(1);
    for (const [first] of scaled) expect(number(first)).toBe(true);
  });

  it('shares a division evaluation across cooutputs without merging equal-valued unrelated lengths', () => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const given = application(
      snapshot,
      { kind: 'source.admit', source: 'fixture' },
      [],
      [length('A', 'B', '16'), { kind: 'division', point: 'D', a: 'A', b: 'B', t: q('1/2') }],
    );
    const divided = application(
      snapshot,
      { kind: 'metric.division-length', point: 'D', a: 'A', b: 'B' },
      [ref(given, 0), ref(given, 1)],
      [length('A', 'D', '4'), length('D', 'B', '4')],
    );
    const consume = application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'D', a: 'A', b: 'B' },
      [ref(divided, 0), ref(divided, 1)],
      [length('A', 'B', '8')],
    );
    const shared = checkedArithmeticWork(snapshot, [given, divided, consume], ref(consume));
    expect(shared.unknown).toEqual([]);
    // The t and 1-t factors are distinct actual expressions, despite their equal values.
    expect(shared.operations).toBeGreaterThan(4);
    const repeated = { ...divided, id: 'second-producer' };
    expect(checkedArithmeticWork(snapshot, [given, divided, repeated, consume], ref(consume))).toEqual(shared);
  });

  it('audits deep exact Pythagorean chains without expanding operand identities into expression trees', () => {
    for (const depth of [1, 2, 4, 8, 12, 18, 30, 36]) {
      // Each new leg is a right-angle rotation of the previous hypotenuse.
      const points: Record<string, ReturnType<typeof fixed>> = { O: fixed(0, 0, 0), P0: fixed(1, 0, 0) };
      let x = 1,
        y = 0;
      for (let i = 0; i < depth; i++) {
        [x, y] = [x - y, x + y];
        points[`P${i + 1}`] = fixed(x, y, 0);
      }
      const snapshot = freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
      const given = application(
        snapshot,
        { kind: 'source.admit', source: 'fixture' },
        [],
        [length('O', 'P0', '1'), ...Array.from({ length: depth }, (_, i) => length(`P${i}`, `P${i + 1}`, String(2 ** i)))],
      );
      const apps = [given];
      let previous = ref(given, 0);
      for (let i = 0; i < depth; i++) {
        const next = application(
          snapshot,
          { kind: 'metric.pythagoras', at: `P${i}`, a: 'O', b: `P${i + 1}` },
          [previous, ref(given, i + 1)],
          [length('O', `P${i + 1}`, String(2 ** (i + 1)))],
        );
        apps.push(next);
        previous = ref(next);
      }
      expect(checkedArithmeticWork(snapshot, apps, previous), `depth ${depth}`).toMatchObject({
        operations: depth + 1,
        fractions: 0,
        radicals: depth % 2,
        unknown: [],
      });
    }
  });

  it.each([
    ['1/3', '1'],
    ['3/2', '81/4'],
    ['-1/2', '9/4'],
    ['-2', '36'],
  ])('explains a parallel-division length at the directed share %s through its absolute value', (share, squared) => {
    const snapshot = freezeSnapshot({ ...world(), sources: {} });
    const division = (point: string, end: string): Claim => ({ kind: 'division', point, a: 'A', b: end, t: q(share) });
    const given = application(
      snapshot,
      { kind: 'source.admit', source: 'fixture' },
      [],
      [division('K', 'B'), division('N', 'D'), length('B', 'D', '9')],
    );
    const cut = application(
      snapshot,
      { kind: 'similarity.parallel-division', vertex: 'A', first: 'B', second: 'D', point: 'K', image: 'N' },
      [ref(given, 0), ref(given, 1), ref(given, 2)],
      [length('K', 'N', squared)],
    );
    expect(checkedArithmeticWork(snapshot, [given, cut], ref(cut)).unknown).toEqual([]);
  });

  it('reports missing decomposition instead of assigning a free evaluation', () => {
    const x = build('2', '1');
    const unsupported = {
      ...x.computed,
      rule: 'metric.affine-length' as const,
      binding: { kind: 'metric.affine-length' as const, point: 'D', a: 'A', b: 'B', vertex: 'C' },
    };
    expect(checkedArithmeticWork(x.snapshot, [x.given, unsupported], ref(unsupported)).unknown).toEqual(['metric.affine-length']);
  });
});
