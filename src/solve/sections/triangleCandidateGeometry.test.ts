import { afterEach, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { v3int } from '../../math/vec3';
import * as vectors from '../../math/vec3';
import * as identity from '../claim/identity';
import { freezeSnapshot, immutable } from '../claim/identity';
import * as truth from '../claim/truth';
import type { PointRecord, ProofSnapshot, Triple } from '../claim/types';
import { TriangleCandidateGeometryMemo } from './triangleCandidateGeometry';

const fixed = (x: number, y: number, z = 0): PointRecord => ({ origin: 'given', definition: { kind: 'fixed', position: v3int(x, y, z) } });
const snapshot = (points: Record<string, PointRecord>) => freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
const triangle: Triple = ['A', 'B', 'C'];
const originalResolve = truth.resolvePoint;
afterEach(() => vi.restoreAllMocks());

type XY = readonly [number, number];
const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1];
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0];
const orders: Triple[] = [
  ['A', 'B', 'C'],
  ['A', 'C', 'B'],
  ['B', 'A', 'C'],
  ['B', 'C', 'A'],
  ['C', 'A', 'B'],
  ['C', 'B', 'A'],
];

it('checks 324 planar stage bundles against independent integer arithmetic, retaining raw orders and degenerate cases', () => {
  let stages = 0;
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const t of orders)
        for (const reverse of [false, true]) {
          const xy: Record<string, XY> = { A: [0, 0], B: [2, 0], C: [x, y], H: [1 / 2, 0] };
          const entries = Object.entries(xy).map(
            ([id, [a, b]]) =>
              [
                id,
                {
                  origin: 'given',
                  definition: { kind: 'fixed', position: { x: parseExact(String(a)), y: parseExact(String(b)), z: parseExact('0') } },
                },
              ] as const,
          );
          const base = snapshot(Object.fromEntries(reverse ? entries.reverse() : entries));
          const memo = new TriangleCandidateGeometryMemo(base, 4);
          for (let visit = 0; visit < 2; visit++) {
            const view = memo.triangle(() => base, t);
            expect(view.pointIds()).toEqual(Object.keys(base.points));
            for (const v of t) {
              const [a, b] = t.filter((p) => p !== v);
              expect(view.right(v)).toBe(dot(sub(xy[a], xy[v]), sub(xy[b], xy[v])) === 0);
              for (const h of view.pointIds())
                if (h !== v)
                  expect(view.altitude(v, h)).toBe(
                    cross(sub(xy[h], xy[a]), sub(xy[b], xy[a])) === 0 && dot(sub(xy[v], xy[h]), sub(xy[b], xy[a])) === 0,
                  );
            }
            const sides = t.map((id, i) => dot(sub(xy[id], xy[t[(i + 1) % 3]]), sub(xy[id], xy[t[(i + 1) % 3]])));
            expect(view.equilateral()).toBe(sides.every((value) => value === sides[0]));
          }
          stages += 3;
        }
  expect(stages).toBe(324);
});

it('recognizes an exact radical equilateral triangle and its unequal neighbor', () => {
  for (const [height, expected] of [
    ['sqrt(3)', true],
    ['2', false],
  ] as const) {
    const base = snapshot({
      A: fixed(0, 0),
      B: fixed(2, 0),
      C: { origin: 'given', definition: { kind: 'fixed', position: { x: parseExact('1'), y: parseExact(height), z: parseExact('0') } } },
    });
    expect(new TriangleCandidateGeometryMemo(base, 1).triangle(() => base, triangle).equilateral()).toBe(expected);
  }
});

it('requires owned base and exact ordered record identities, including definitions and origins', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: fixed(0, 2) });
  const memo = new TriangleCandidateGeometryMemo(base, 20),
    resolve = vi.spyOn(truth, 'resolvePoint');
  let current: ProofSnapshot = base;
  const query = () => memo.triangle(() => current, triangle).right('A');
  expect(query()).toBe(true);
  expect(resolve).toHaveBeenCalledTimes(3);
  expect(query()).toBe(true);
  expect(resolve).toHaveBeenCalledTimes(3);
  const variants = [
    { ...base.points, C: immutable(fixed(0, 2)) }, // same content, different owned reference
    { ...base.points, C: immutable({ ...base.points.C, origin: 'auxiliary' as const }) },
    {
      ...base.points,
      C: immutable({ origin: 'given' as const, definition: { kind: 'midpoint' as const, a: 'A', b: 'D' } }),
      D: immutable(fixed(0, 4)),
    },
    Object.fromEntries(Object.entries(base.points).reverse()),
    { ...base.points, D: immutable(fixed(1, 1)) },
  ];
  variants.forEach((points, i) => {
    current = { ...base, points };
    expect(query()).toBe(true);
    expect(resolve).toHaveBeenCalledTimes(6 + 3 * i);
  });
  // Generation owners never share tokens, even for the identical base and records.
  expect(new TriangleCandidateGeometryMemo(base, 1).triangle(() => base, triangle).right('A')).toBe(true);
  expect(resolve).toHaveBeenCalledTimes(21);
  const mutable = { ...base, points: { ...base.points } };
  const foreign = new TriangleCandidateGeometryMemo(mutable, 2);
  foreign.triangle(() => mutable, triangle).right('A');
  foreign.triangle(() => mutable, triangle).right('A');
  expect(resolve).toHaveBeenCalledTimes(27);
});

it('bypasses non-owned auxiliaries and reads their live replacement without freezing caller data', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: fixed(0, 2) });
  let current = { ...base, points: { ...base.points, H: fixed(0, 0) } };
  const memo = new TriangleCandidateGeometryMemo(base, 2),
    resolve = vi.spyOn(truth, 'resolvePoint');
  const view = memo.triangle(() => current, triangle);
  expect(view.altitude('C', 'H')).toBe(true);
  current.points.H = fixed(1, 0);
  expect(view.altitude('C', 'H')).toBe(false);
  expect(Object.isFrozen(current.points.H)).toBe(false);
  expect(resolve).toHaveBeenCalledTimes(8);
  // A fresh reached invocation recaptures changed inventories, including owned replacements.
  current = { ...base, points: { ...base.points, H: immutable(fixed(1, 0)) } };
  expect(memo.triangle(() => current, triangle).altitude('C', 'H')).toBe(false);
  current.points.H = immutable(fixed(0, 0));
  expect(memo.triangle(() => current, triangle).altitude('C', 'H')).toBe(true);
});

it('memoizes completed null roots for absent parents, cycles and inadmissible face centres', () => {
  for (const record of [
    { origin: 'given', definition: { kind: 'midpoint', a: 'missing', b: 'A' } },
    { origin: 'given', definition: { kind: 'midpoint', a: 'C', b: 'A' } },
    { origin: 'auxiliary', definition: { kind: 'face-center', definition: 'triangle-medians', refs: triangle } },
  ] as PointRecord[]) {
    const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: record });
    expect(originalResolve(base, 'C')).toBeNull();
    const memo = new TriangleCandidateGeometryMemo(base, 1),
      resolve = vi.spyOn(truth, 'resolvePoint');
    const view = memo.triangle(() => base, triangle);
    expect(view.right('A')).toBe(false);
    expect(view.equilateral()).toBe(false);
    expect(memo.triangle(() => base, triangle).right('A')).toBe(false);
    expect(resolve).toHaveBeenCalledTimes(3);
    resolve.mockRestore();
  }
});

// Inspect private storage only in tests; production has no diagnostic hook or public selector.
interface TestNode {
  next: Map<string, Map<PointRecord, TestNode>>;
  inventory?: {
    roots: Map<string, unknown>;
    triangles: Map<string, { right: Map<string, boolean>; altitude: Map<string, Map<string, boolean>>; equilateral?: boolean }>;
  };
}
function storage(memo: TriangleCandidateGeometryMemo) {
  const counts = { nodes: 0, tokens: 0, roots: 0, triangles: 0, slots: 0 };
  const visit = (n: TestNode) => {
    counts.nodes++;
    if (n.inventory) {
      counts.tokens++;
      counts.roots += n.inventory.roots.size;
      counts.triangles += n.inventory.triangles.size;
      for (const s of n.inventory.triangles.values())
        counts.slots += s.right.size + [...s.altitude.values()].reduce((n, m) => n + m.size, 0) + Number(s.equilateral !== undefined);
    }
    for (const m of n.next.values()) for (const child of m.values()) visit(child);
  };
  visit((memo as unknown as { inventories: TestNode }).inventories);
  return counts;
}

it('bounds all retained structures at B-1/B/B+1 contexts, preserving existing hits after saturation', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: fixed(0, 2) }),
    memo = new TriangleCandidateGeometryMemo(base, 2);
  const fill = (s: ProofSnapshot, t: Triple) => {
    const view = memo.triangle(() => s, t);
    for (const v of t) {
      view.right(v);
      for (const h of view.pointIds()) view.altitude(v, h);
    }
    view.equilateral();
  };
  fill(base, triangle);
  expect(storage(memo)).toEqual({ nodes: 4, tokens: 1, roots: 3, triangles: 1, slots: 13 });
  const second = { ...base, points: { ...base.points, D: immutable(fixed(1, 1)) } };
  fill(second, orders[1]);
  const full = storage(memo);
  expect(full).toEqual({ nodes: 5, tokens: 2, roots: 7, triangles: 2, slots: 29 });
  for (let i = 0; i < 8; i++) {
    const overflow = { ...base, points: { ...base.points, D: immutable(fixed(i, i)) } };
    fill(overflow, orders[2]);
    expect(storage(memo)).toEqual(full);
  }
  const resolve = vi.spyOn(truth, 'resolvePoint');
  fill(base, triangle);
  expect(resolve).not.toHaveBeenCalled();
});

it('keeps slots lazy and reduces physical computations on repeated owned queries', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: fixed(0, 2) }),
    memo = new TriangleCandidateGeometryMemo(base, 3);
  const resolve = vi.spyOn(truth, 'resolvePoint'),
    predicate = vi.spyOn(vectors, 'vDot');
  const scans = vi.spyOn(Object, 'entries'),
    captures = vi.spyOn(Object, 'fromEntries'),
    serialize = vi.spyOn(identity, 'stableKey'),
    copy = vi.spyOn(identity, 'immutable');
  for (let i = 0; i < 3; i++) expect(memo.triangle(() => base, triangle).right('A')).toBe(true);
  expect(scans.mock.calls.filter(([value]) => value === base.points)).toHaveLength(3);
  expect(captures).toHaveBeenCalledTimes(1);
  expect(serialize).not.toHaveBeenCalled();
  expect(copy).not.toHaveBeenCalled();
  expect(predicate).toHaveBeenCalledTimes(1);
  expect(resolve).toHaveBeenCalledTimes(3); // Original branch performs 3 roots on each visit: 9 total.
  expect(storage(memo)).toEqual({ nodes: 4, tokens: 1, roots: 3, triangles: 1, slots: 1 });
});

it('preserves each original root depth guard at 31/32/33, even after its children resolve', () => {
  for (const depth of [31, 32, 33]) {
    const points: Record<string, PointRecord> = { A: fixed(0, 0), B: fixed(2, 0), P0: fixed(0, 2) };
    for (let i = 1; i <= depth; i++) points[`P${i}`] = { origin: 'given', definition: { kind: 'midpoint', a: `P${i - 1}`, b: 'P0' } };
    const base = snapshot(points),
      t: Triple = ['A', 'B', `P${depth}`],
      memo = new TriangleCandidateGeometryMemo(base, 2);
    expect(originalResolve(base, t[2]) !== null).toBe(depth <= 32);
    // Resolving another root cannot seed the recursive cache of this root.
    memo.triangle(() => base, ['A', 'B', `P${depth - 1}`]).right('A');
    const view = memo.triangle(() => base, t);
    expect(view.right('A')).toBe(depth <= 32);
    expect(view.right('A')).toBe(depth <= 32);
  }
});

it('preserves root work immediately below, at and above 512 visits', () => {
  for (const visits of [511, 512, 513]) {
    let index = 0;
    const points: Record<string, PointRecord> = { A: fixed(0, 0), B: fixed(2, 0) };
    const tree = (leaves: number, x: number, y: number): string => {
      const id = `P${index++}`;
      points[id] =
        leaves === 1
          ? fixed(x, y)
          : {
              origin: 'given',
              definition: { kind: 'midpoint', a: tree(Math.floor(leaves / 2), x, y), b: tree(Math.ceil(leaves / 2), x, y) },
            };
      return id;
    };
    if (visits === 512)
      points.C = {
        origin: 'given',
        definition: { kind: 'translation', origin: tree(128, 0, 0), from: tree(128, 0, 1), to: tree(1, 0, 3) },
      };
    else points.C = { origin: 'given', definition: { kind: 'midpoint', a: tree(128, 0, 2), b: tree(visits === 511 ? 128 : 129, 0, 2) } };
    const base = snapshot(points);
    expect(originalResolve(base, 'C') !== null).toBe(visits <= 512);
    const view = new TriangleCandidateGeometryMemo(base, 1).triangle(() => base, triangle);
    expect(view.right('A')).toBe(visits <= 512);
    expect(view.right('A')).toBe(visits <= 512);
  }
});

it('never retains foreign root queries and captures retained ordered triangle roles', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0), C: fixed(0, 2), D: fixed(1, 1) });
  const memo = new TriangleCandidateGeometryMemo(base, 1);
  const t: [string, string, string] = ['A', 'B', 'C'];
  const view = memo.triangle(() => base, t);
  t[2] = 'D';
  expect(view.right('A')).toBe(true);
  const before = storage(memo);
  for (let i = 0; i < 8; i++) expect(view.altitude('A', `foreign-${i}`)).toBe(false);
  expect(storage(memo)).toEqual(before);
  expect(memo.triangle(() => base, triangle).right('A')).toBe(true);
});

it('preserves repeated raw vertices and their missing filtered endpoints', () => {
  const base = snapshot({ A: fixed(0, 0), B: fixed(2, 0) });
  const memo = new TriangleCandidateGeometryMemo(base, 2);
  for (const [t, equilateral] of [
    [['A', 'A', 'B'], false],
    [['A', 'A', 'A'], true],
  ] as const) {
    const view = memo.triangle(() => base, t);
    for (const v of t) {
      expect(view.right(v)).toBe(false);
      // In AAB, the opposite carrier at B has zero direction: the original exact predicate accepts every resolved foot.
      for (const foot of view.pointIds()) expect(view.altitude(v, foot)).toBe(v === 'B');
    }
    expect(view.equilateral()).toBe(equilateral);
  }
});
