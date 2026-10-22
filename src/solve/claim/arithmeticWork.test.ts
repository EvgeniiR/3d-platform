import { describe, expect, it } from 'vitest';
import { application, fixed, q, ref, world } from './core.testSupport';
import { checkedArithmeticWork } from './arithmeticWork';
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
