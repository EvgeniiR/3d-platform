import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radFromInt, radIsZero, radSqrt, type Rad } from '../math/rad';
import { V3_ZERO, v3, v3int, vAdd, vCross, vDot, vEq, vIsZero, vScaleRat, vSub, type V3 } from '../math/vec3';
import { rat } from '../math/rational';
import { computeFigure } from './figure';
import { COORDINATE_AXES, COORDINATE_PLANES, axisDirection } from './coordinateFrame';
import {
  COORDINATE_PLANE_FORMS,
  PLANE_FORMS,
  formatPlane,
  planeParallelThrough,
  planeRefKey,
  readPlaneRef,
  resolvePlaneDef,
  samePlaneRef,
  type PlaneDef,
  type PlaneNames,
  type PlaneRef,
  type PointPlaneRef,
} from './planeRef';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';

const SAMPLES: PlaneRef[] = [
  { refs: ['A', 'B', 'C'] },
  { refs: ['A', 'B', 'C', 'D'] },
  { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
  { refs: ['M', 'S', 'C', 'A', 'B'], form: 'parallel-lines' },
  { refs: ['M', 'A', 'B', 'S'], form: 'parallel-plane' },
  { refs: ['M', 'A', 'B', 'C', 'D'], form: 'parallel-plane' },
  { refs: ['M', 'A', 'B'], form: 'perpendicular-line' },
];

describe('readPlaneRef', () => {
  it('reads every form', () => {
    for (const ref of SAMPLES) expect(typeof readPlaneRef(ref)).not.toBe('string');
    expect(new Set(SAMPLES.map((r) => r.form)).size).toBe(PLANE_FORMS.length + 1);
  });

  it('reads the roles of each layout', () => {
    expect(readPlaneRef({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' })).toEqual({
      form: 'parallel-line',
      points: ['K', 'L'],
      line: ['S', 'C'],
    });
    expect(readPlaneRef({ refs: ['M', 'S', 'C', 'A', 'B'], form: 'parallel-lines' })).toEqual({
      form: 'parallel-lines',
      point: 'M',
      lines: [
        ['S', 'C'],
        ['A', 'B'],
      ],
    });
    expect(readPlaneRef({ refs: ['M', 'A', 'B', 'S'], form: 'parallel-plane' })).toEqual({
      form: 'parallel-plane',
      point: 'M',
      plane: ['A', 'B', 'S'],
    });
  });

  it('refuses structurally broken planes', () => {
    const bad: [PlaneRef, { exactlyThree?: boolean }?][] = [
      [{ refs: ['A', 'B'] }],
      [{ refs: ['A', 'B', 'A'] }],
      [{ refs: ['A', 'B', 'C', 'D'] }, { exactlyThree: true }],
      [{ refs: ['K', 'L', 'S'], form: 'parallel-line' }],
      [{ refs: ['K', 'L', 'S', 'C', 'D'], form: 'parallel-line' }],
      [{ refs: ['K', 'K', 'S', 'C'], form: 'parallel-line' }],
      [{ refs: ['K', 'L', 'S', 'S'], form: 'parallel-line' }],
      [{ refs: ['M', 'S', 'C', 'A'], form: 'parallel-lines' }],
      [{ refs: ['M', 'S', 'S', 'A', 'B'], form: 'parallel-lines' }],
      [{ refs: ['M', 'S', 'C', 'A', 'A'], form: 'parallel-lines' }],
      [{ refs: ['M', 'S', 'C', 'C', 'S'], form: 'parallel-lines' }],
      [{ refs: ['M', 'S', 'C', 'S', 'C'], form: 'parallel-lines' }],
      [{ refs: ['M', 'A', 'B'], form: 'parallel-plane' }],
      [{ refs: ['M', 'A', 'B', 'A'], form: 'parallel-plane' }],
      [{ refs: ['M', 'A', 'B', 'M'], form: 'parallel-plane' }],
      [{ refs: ['A', 'B', 'C'], form: 'nonsense' as never }],
    ];
    for (const [ref, options] of bad) expect(readPlaneRef(ref, options), JSON.stringify(ref)).toEqual(expect.any(String));
    expect(readPlaneRef({ refs: ['A', 'B', 'C'] }, { exactlyThree: true })).toEqual({ form: 'points', points: ['A', 'B', 'C'] });
  });
});

describe('planeRefKey and samePlaneRef', () => {
  const key = (refs: string[], form?: PlaneRef['form']) => planeRefKey({ refs, form });

  it('keeps the sorted-ids key for through-points', () => {
    expect(key(['C', 'A', 'B'])).toBe(['C', 'A', 'B'].sort().join('|'));
    expect(key(['D', 'B', 'A', 'C'])).toBe('A|B|C|D');
  });

  it('parallel-line ignores the order inside each pair, not the roles of the pairs', () => {
    expect(key(['K', 'L', 'S', 'C'], 'parallel-line')).toBe(key(['L', 'K', 'C', 'S'], 'parallel-line'));
    expect(key(['K', 'L', 'S', 'C'], 'parallel-line')).not.toBe(key(['S', 'C', 'K', 'L'], 'parallel-line'));
    expect(key(['K', 'L', 'S', 'C'], 'parallel-line')).toBe('K|L//C|S');
  });

  it('parallel-lines ignores line order and end order, not which point is M', () => {
    const base = key(['M', 'S', 'C', 'A', 'B'], 'parallel-lines');
    expect(key(['M', 'A', 'B', 'S', 'C'], 'parallel-lines')).toBe(base);
    expect(key(['M', 'C', 'S', 'B', 'A'], 'parallel-lines')).toBe(base);
    expect(key(['S', 'M', 'C', 'A', 'B'], 'parallel-lines')).not.toBe(base);
    expect(base).toBe('M//A|B&C|S');
  });

  it('parallel-plane ignores the order of the plane refs, not which point is M', () => {
    const base = key(['M', 'A', 'B', 'S'], 'parallel-plane');
    expect(key(['M', 'S', 'A', 'B'], 'parallel-plane')).toBe(base);
    expect(key(['A', 'M', 'B', 'S'], 'parallel-plane')).not.toBe(base);
    expect(base).toBe('M//A|B|S');
  });

  it('samePlaneRef needs equal keys and equal forms', () => {
    expect(samePlaneRef({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' }, { refs: ['L', 'K', 'C', 'S'], form: 'parallel-line' })).toBe(
      true,
    );
    expect(samePlaneRef({ refs: ['A', 'B', 'C'] }, { refs: ['C', 'B', 'A'] })).toBe(true);
    expect(samePlaneRef({ refs: ['A', 'B', 'C'] }, { refs: ['A', 'B', 'C'], form: 'parallel-plane' })).toBe(false);
    expect(samePlaneRef({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' }, { refs: ['K', 'L', 'S', 'D'], form: 'parallel-line' })).toBe(
      false,
    );
  });
});

// ---------------------------------------------------------------------------------------
// Exact resolution
// ---------------------------------------------------------------------------------------

interface World {
  name: string;
  /** Every id the sweep uses, with its exact position. */
  positions: Map<string, V3>;
  vertices: string[];
  /** Vertices, edge midpoints and edge third-points. */
  grid: string[];
  faces: string[][];
}

function world(name: string, id: string, params: Record<string, string>): World {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const resolved = resolveScene(built.scene);
  const figure = computeFigure(built.scene, resolved);
  const positions = new Map<string, V3>();
  const vertices: string[] = [];
  const edges = new Map<string, [string, string]>();
  for (const face of figure.faces) {
    face.ids.forEach((v, i) => {
      if (!positions.has(v)) {
        positions.set(v, face.positions[i]);
        vertices.push(v);
      }
      const w = face.ids[(i + 1) % face.ids.length];
      edges.set([v, w].sort().join('|'), [v, w]);
    });
  }
  const grid = [...vertices];
  for (const [a, b] of edges.values()) {
    const d = vSub(positions.get(b) as V3, positions.get(a) as V3);
    const from = positions.get(a) as V3;
    (['1/3', '1/2', '2/3'] as const).forEach((share) => {
      const [n, m] = share.split('/').map(BigInt);
      const id = `${a}${b}@${share}`;
      positions.set(id, vAdd(from, vScaleRat(d, rat(n, m))));
      grid.push(id);
    });
  }
  return { name, positions, vertices, grid, faces: figure.faces.map((f) => f.ids) };
}

const WORLDS = [world('cube a=6', 'cube', { a: '6' }), world('regular 4-pyramid a=6 h=6', 'pyramid', { n: '4', a: '6', h: '6' })];

const atOf = (w: World) => (id: string) => {
  const position = w.positions.get(id);
  return position ? { position } : { error: `точка ${id} задана неверно` };
};
const nameOf = (id: string) => id;
const join = (...ids: string[]) => ids.join('');

function resolveRef(w: World, ref: PlaneRef) {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') throw new Error(def);
  return resolvePlaneDef(def, atOf(w), nameOf);
}

function expectPlaneThrough(w: World, plane: { point: V3; normal: V3 }, ids: string[]) {
  expect(vIsZero(plane.normal)).toBe(false);
  for (const id of ids) {
    expect(radIsZero(vDot(plane.normal, vSub(w.positions.get(id) as V3, plane.point))), `${id} on the plane`).toBe(true);
  }
}

/** Every `stride`-th cell of an enumeration that is longer than the cap; deterministic. */
function capped<T>(cells: T[], cap: number): T[] {
  if (cells.length <= cap) return cells;
  const primes = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
  const need = Math.ceil(cells.length / cap);
  const stride = primes.find((p) => p >= need) as number;
  return cells.filter((_, i) => i % stride === 0);
}

describe('resolvePlaneDef', () => {
  const cube = WORLDS[0];

  it('through points is the plane of the first three, and the collinear refusal is the existing one', () => {
    const ok = resolveRef(cube, { refs: ['A', 'B', 'C1'] });
    expect(ok.ok).toBe(true);
    if (ok.ok) expectPlaneThrough(cube, ok.plane, ['A', 'B', 'C1', 'D1']);
    const bad = resolveRef(cube, { refs: ['A', 'AB@1/2', 'B'] });
    expect(bad).toEqual({ ok: false, reason: 'Три точки плоскости лежат на одной прямой' });
  });

  it('returns a dependency error as it is, in the order of the ids', () => {
    const at = (id: string) => (id === 'X' ? { error: 'точка X задана неверно' } : { position: v3int(1, 2, 3) });
    for (const ref of [
      { refs: ['A', 'B', 'X'] },
      { refs: ['A', 'X', 'B', 'C'], form: 'parallel-line' as const },
      { refs: ['X', 'A', 'B', 'C', 'D'], form: 'parallel-lines' as const },
      { refs: ['M', 'A', 'B', 'X'], form: 'parallel-plane' as const },
    ]) {
      expect(resolvePlaneDef(readPlaneRef(ref) as PlaneDef, at, nameOf)).toEqual({ ok: false, reason: 'точка X задана неверно' });
    }
  });

  it('names the refusals as the plan words them', () => {
    // the cube: A(0,0,0) B(6,0,0) D(0,6,0) A1(0,0,6) — the base is z = 0
    const r = (refs: string[], form: PlaneRef['form']) => resolveRef(cube, { refs, form });
    const reason = (x: ReturnType<typeof r>) => (x.ok ? 'ok' : x.reason);
    expect(reason(r(['A', 'B', 'D', 'C1'], 'parallel-line'))).toBe('ok');
    expect(reason(r(['A', 'B', 'D', 'A'], 'parallel-line'))).toBe(
      'Прямая DA лежит в плоскости через A и B, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку',
    );
    expect(reason(r(['A', 'B', 'A1', 'B1'], 'parallel-line'))).toBe(
      'Прямые AB и A1B1 параллельны: через A и B проходит много плоскостей, параллельных A1B1',
    );
    expect(reason(r(['A', 'B', 'D', 'A1'], 'parallel-line'))).toBe('ok');
    expect(reason(r(['C1', 'A', 'B', 'D', 'A1'], 'parallel-lines'))).toBe('ok');
    expect(reason(r(['C', 'A', 'B', 'D1', 'C1'], 'parallel-lines'))).toBe(
      'Прямые AB и D1C1 параллельны: точка и одно направление не задают плоскость',
    );
    expect(reason(r(['A', 'A', 'B', 'D', 'A1'], 'parallel-lines'))).toBe(
      'Прямая AB проходит через A, поэтому лежит в плоскости через A параллельно AB и DA1, а не параллельна ей',
    );
    expect(reason(r(['C1', 'A', 'B', 'C', 'D'], 'parallel-plane'))).toBe('ok');
    expect(reason(r(['A1', 'A', 'B', 'C', 'D'], 'parallel-plane'))).toBe('ok');
    expect(reason(r(['C', 'A', 'B', 'D'], 'parallel-plane'))).toBe(
      'Точка C лежит в плоскости ABD: параллельная ей плоскость через C — сама эта плоскость',
    );
    expect(reason(r(['C1', 'A', 'AB@1/2', 'B'], 'parallel-plane'))).toBe('Точки A, AB@1/2, B лежат на одной прямой: плоскость не задана');
    expect(reason(r(['C1', 'A', 'B', 'C', 'D1'], 'parallel-plane'))).toBe('Точки ABCD1 не лежат в одной плоскости');
  });

  it('refuses coincident points by position, with the plan sentences', () => {
    const at = (id: string) => ({
      position: id === 'K' || id === 'L' ? v3int(1, 1, 1) : id === 'S' || id === 'C' ? v3int(2, 0, 0) : v3int(0, 0, id.length),
    });
    const line = resolvePlaneDef({ form: 'parallel-line', points: ['K', 'L'], line: ['A', 'B'] }, at, nameOf);
    expect(line).toEqual({ ok: false, reason: 'Точки K и L совпадают: плоскость через них не задана' });
    const ends = resolvePlaneDef({ form: 'parallel-line', points: ['K', 'A'], line: ['S', 'C'] }, at, nameOf);
    expect(ends).toEqual({ ok: false, reason: 'Точки S и C совпадают: прямая SC не задана' });
    const lines = resolvePlaneDef(
      {
        form: 'parallel-lines',
        point: 'A',
        lines: [
          ['S', 'C'],
          ['A', 'B'],
        ],
      },
      at,
      nameOf,
    );
    expect(lines).toEqual({ ok: false, reason: 'Точки S и C совпадают: прямая SC не задана' });
  });
});

describe('resolvePlaneDef swept over the figure grids', () => {
  const dirs = (w: World) => {
    const out: [string, string][] = [];
    w.vertices.forEach((a, i) => w.vertices.slice(i + 1).forEach((b) => out.push([a, b])));
    return out;
  };
  const vec = (w: World, [a, b]: [string, string]) => vSub(w.positions.get(b) as V3, w.positions.get(a) as V3);
  const pos = (w: World, id: string) => w.positions.get(id) as V3;

  for (const w of WORLDS) {
    it(`parallel-line on ${w.name}: a plane through P, Q parallel to d, refused exactly when d ∥ PQ or d lies in it`, () => {
      const cells: { p: string; q: string; d: [string, string] }[] = [];
      for (const p of w.grid) for (const q of w.grid) if (p !== q) for (const d of dirs(w)) cells.push({ p, q, d });
      const picked = capped(cells, 3000);
      const causes = { ok: 0, parallel: 0, inside: 0 };
      for (const { p, q, d } of picked) {
        const pq = vSub(pos(w, q), pos(w, p));
        const dv = vec(w, d);
        const n = vCross(pq, dv);
        const result = resolveRef(w, { refs: [p, q, ...d], form: 'parallel-line' });
        const label = `${p} ${q} ∥ ${d.join('')}`;
        if (vIsZero(n)) {
          causes.parallel++;
          expect(result, label).toEqual({
            ok: false,
            reason: `Прямые ${join(p, q)} и ${join(...d)} параллельны: через ${p} и ${q} проходит много плоскостей, параллельных ${join(...d)}`,
          });
        } else if (radIsZero(vDot(n, vSub(pos(w, d[0]), pos(w, p))))) {
          causes.inside++;
          expect(result, label).toEqual({
            ok: false,
            reason: `Прямая ${join(...d)} лежит в плоскости через ${p} и ${q}, а не параллельна ей: задайте эту плоскость тремя точками или через прямую и точку`,
          });
        } else {
          causes.ok++;
          expect(result.ok, label).toBe(true);
          if (result.ok) {
            expect(radIsZero(vDot(result.plane.normal, pq)), label).toBe(true);
            expect(radIsZero(vDot(result.plane.normal, dv)), label).toBe(true);
            expect(vEq(result.plane.point, pos(w, p)), label).toBe(true);
            expectPlaneThrough(w, result.plane, [p, q]);
          }
        }
      }
      expect(picked.length).toBeLessThanOrEqual(3000);
      expect(causes.ok).toBeGreaterThan(0);
      expect(causes.parallel).toBeGreaterThan(0);
      expect(causes.inside).toBeGreaterThan(0);
    });

    it(`parallel-lines on ${w.name}: a plane through M parallel to two lines, refused exactly when they are parallel or one lies in it`, () => {
      const cells: { m: string; l1: [string, string]; l2: [string, string] }[] = [];
      const ds = dirs(w);
      for (const m of w.grid) for (const l1 of ds) for (const l2 of ds) if (l1.join() !== l2.join()) cells.push({ m, l1, l2 });
      const picked = capped(cells, 3000);
      const causes = { ok: 0, parallel: 0, inside: 0, offLine: 0 };
      for (const { m, l1, l2 } of picked) {
        const d1 = vec(w, l1);
        const d2 = vec(w, l2);
        const n = vCross(d1, d2);
        const result = resolveRef(w, { refs: [m, ...l1, ...l2], form: 'parallel-lines' });
        const label = `${m} ∥ ${l1.join('')}, ${l2.join('')}`;
        const inside = [l1, l2].find((l) => radIsZero(vDot(n, vSub(pos(w, l[0]), pos(w, m)))));
        if (vIsZero(n)) {
          causes.parallel++;
          expect(result, label).toEqual({
            ok: false,
            reason: `Прямые ${join(...l1)} и ${join(...l2)} параллельны: точка и одно направление не задают плоскость`,
          });
        } else if (inside) {
          causes.inside++;
          if (!vIsZero(vCross(vSub(pos(w, m), pos(w, inside[0])), vec(w, inside)))) causes.offLine++;
          expect(result, label).toEqual({
            ok: false,
            reason: `Прямая ${join(...inside)} ${
              vIsZero(vCross(vSub(pos(w, m), pos(w, inside[0])), vec(w, inside))) ? `проходит через ${m}, поэтому лежит` : 'лежит'
            } в плоскости через ${m} параллельно ${join(...l1)} и ${join(...l2)}, а не параллельна ей`,
          });
        } else {
          causes.ok++;
          expect(result.ok, label).toBe(true);
          if (result.ok) {
            expect(radIsZero(vDot(result.plane.normal, d1)), label).toBe(true);
            expect(radIsZero(vDot(result.plane.normal, d2)), label).toBe(true);
            expect(vEq(result.plane.point, pos(w, m)), label).toBe(true);
          }
        }
      }
      expect(picked.length).toBeLessThanOrEqual(3000);
      expect(causes.ok).toBeGreaterThan(0);
      expect(causes.parallel).toBeGreaterThan(0);
      expect(causes.inside).toBeGreaterThan(0);
      expect(causes.offLine).toBeGreaterThan(0);
    });

    it(`parallel-plane on ${w.name}: the plane through M has the face's normal, refused exactly when M is on the face`, () => {
      let refused = 0;
      let built = 0;
      for (const m of w.grid) {
        for (const face of w.faces) {
          if (face.includes(m)) continue;
          const result = resolveRef(w, { refs: [m, ...face], form: 'parallel-plane' });
          const [r1, r2, r3] = face.map((id) => pos(w, id));
          const faceNormal = vCross(vSub(r2, r1), vSub(r3, r1));
          const onFace = radIsZero(vDot(faceNormal, vSub(pos(w, m), r1)));
          const label = `${m} ∥ ${face.join('')}`;
          if (onFace) {
            refused++;
            expect(result, label).toEqual({
              ok: false,
              reason: `Точка ${m} лежит в плоскости ${face.join('')}: параллельная ей плоскость через ${m} — сама эта плоскость`,
            });
          } else {
            built++;
            expect(result.ok, label).toBe(true);
            if (result.ok) {
              expect(vIsZero(vCross(result.plane.normal, faceNormal)), label).toBe(true);
              expect(vEq(result.plane.point, pos(w, m)), label).toBe(true);
              expectPlaneThrough(w, result.plane, [m]);
            }
          }
        }
      }
      expect(refused).toBeGreaterThan(0);
      expect(built).toBeGreaterThan(0);
    });
  }
});

// ---------------------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------------------

describe('formatPlane', () => {
  const names: PlaneNames = {
    point: (id) => id,
    line: (a, b) => `${a}${b}`,
    plane: (refs) => refs.join(''),
  };
  const read = (ref: PlaneRef) => readPlaneRef(ref) as PlaneDef;
  const forms: [PlaneRef, string, string, string, string][] = [
    [{ refs: ['M', 'N', 'K'] }, 'MNK', 'MNK', 'MNK', 'MNK'],
    [
      { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
      '(K, L ∥ SC)',
      'через K и L ∥ SC',
      '(K, L \\parallel SC)',
      'через K и L \\parallel SC',
    ],
    [
      { refs: ['M', 'S', 'C', 'A', 'B'], form: 'parallel-lines' },
      '(M ∥ SC, AB)',
      'через M ∥ SC и AB',
      '(M \\parallel SC, AB)',
      'через M \\parallel SC и AB',
    ],
    [
      { refs: ['M', 'A', 'B', 'S'], form: 'parallel-plane' },
      '(M ∥ ABS)',
      'через M ∥ (ABS)',
      '(M \\parallel ABS)',
      'через M \\parallel (ABS)',
    ],
  ];
  it.each(forms)('%j', (ref, field, phrase, texField, texPhrase) => {
    expect(formatPlane(read(ref), names, 'field')).toBe(field);
    expect(formatPlane(read(ref), names, 'bare')).toBe(field.replace(/^\((.*)\)$/, '$1'));
    expect(formatPlane(read(ref), names, 'phrase')).toBe(phrase);
    expect(formatPlane(read(ref), names, 'field', '\\parallel ')).toBe(texField);
    expect(formatPlane(read(ref), names, 'phrase', '\\parallel ')).toBe(texPhrase);
  });

  it('asks the callbacks for the display names, not the ids', () => {
    const shown: PlaneNames = { point: (id) => id.toLowerCase(), line: (a, b) => `${a}-${b}`, plane: (r) => r.join('+') };
    expect(formatPlane(read({ refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' }), shown, 'field')).toBe('(k, l ∥ S-C)');
  });
});

describe('planeParallelThrough', () => {
  it('rewrites each form without nesting', () => {
    expect(planeParallelThrough({ refs: ['A', 'B', 'C'] }, 'M')).toEqual({ refs: ['M', 'A', 'B', 'C'], form: 'parallel-plane' });
    expect(planeParallelThrough({ refs: ['K', 'L', 'A', 'B'], form: 'parallel-line' }, 'M')).toEqual({
      refs: ['M', 'K', 'L', 'A', 'B'],
      form: 'parallel-lines',
    });
    expect(planeParallelThrough({ refs: ['N', 'S', 'C', 'A', 'B'], form: 'parallel-lines' }, 'M')).toEqual({
      refs: ['M', 'S', 'C', 'A', 'B'],
      form: 'parallel-lines',
    });
    expect(planeParallelThrough({ refs: ['N', 'R1', 'R2', 'R3'], form: 'parallel-plane' }, 'M')).toEqual({
      refs: ['M', 'R1', 'R2', 'R3'],
      form: 'parallel-plane',
    });
  });

  it('refuses a point that is already one of the refs, and a broken plane', () => {
    for (const [ref, point] of [
      [{ refs: ['A', 'B', 'C'] }, 'B'],
      [{ refs: ['K', 'L', 'A', 'B'], form: 'parallel-line' as const }, 'A'],
      [{ refs: ['N', 'S', 'C', 'A', 'B'], form: 'parallel-lines' as const }, 'C'],
      [{ refs: ['N', 'R1', 'R2', 'R3'], form: 'parallel-plane' as const }, 'R2'],
      [{ refs: ['A', 'B'] }, 'M'],
    ] as [PlaneRef, string][]) {
      expect(planeParallelThrough(ref, point), JSON.stringify(ref)).toEqual(expect.any(String));
    }
    // A point already in the plane is refused in one sentence, whichever form it came in.
    for (const [ref, point] of [
      [{ refs: ['A', 'B', 'C'] }, 'B'],
      [{ refs: ['K', 'L', 'A', 'B'], form: 'parallel-line' as const }, 'K'],
      [{ refs: ['N', 'R1', 'R2', 'R3'], form: 'parallel-plane' as const }, 'R2'],
    ] as [PlaneRef, string][]) {
      expect(planeParallelThrough(ref, point)).toBe('Точка уже участвует в задании этой плоскости');
    }
  });

  it('the rewritten plane always reads back', () => {
    for (const ref of SAMPLES) {
      const out = planeParallelThrough(ref, 'Z');
      expect(typeof out).not.toBe('string');
      expect(typeof readPlaneRef(out as PlaneRef)).not.toBe('string');
    }
  });

  it('keeps a plane perpendicular to a line perpendicular to it, through the new point', () => {
    expect(planeParallelThrough({ refs: ['N', 'A', 'B'], form: 'perpendicular-line' }, 'M')).toEqual({
      refs: ['M', 'A', 'B'],
      form: 'perpendicular-line',
    });
  });

  it('turns a coordinate plane into the plane through the point perpendicular to its axis', () => {
    expect(planeParallelThrough({ refs: [], form: 'coordinate-xy' }, 'M')).toEqual({ refs: ['M'], form: 'axis-perpendicular-z' });
    expect(planeParallelThrough({ refs: [], form: 'coordinate-yz' }, 'M')).toEqual({ refs: ['M'], form: 'axis-perpendicular-x' });
    expect(planeParallelThrough({ refs: [], form: 'coordinate-zx' }, 'M')).toEqual({ refs: ['M'], form: 'axis-perpendicular-y' });
  });

  it('keeps the axis of a plane perpendicular to it and takes the new point, without nesting', () => {
    for (const axis of COORDINATE_AXES) {
      const form = `axis-perpendicular-${axis}` as const;
      expect(planeParallelThrough({ refs: ['N'], form }, 'M')).toEqual({ refs: ['M'], form });
      expect(planeParallelThrough({ refs: ['N'], form }, 'N')).toBe('Точка уже участвует в задании этой плоскости');
    }
  });

  it('gives a plane that reads back for every frame form', () => {
    for (const form of COORDINATE_PLANE_FORMS) {
      const ref: PointPlaneRef = { refs: form.startsWith('axis') ? ['N'] : [], form };
      const out = planeParallelThrough(ref, 'Z');
      expect(typeof out, form).not.toBe('string');
      expect(typeof readPlaneRef(out as PointPlaneRef), form).not.toBe('string');
    }
  });
});

describe('the planes of the coordinate frame', () => {
  const rad = (n: number) => radFromInt(n);
  const sqrt2 = radSqrt(rad(2)) as Rad;
  const A = v3(rad(1), sqrt2, rad(-3));
  const at = (id: string) => (id === 'A' ? { position: A } : { error: `точка ${id} задана неверно` });
  const resolve = (ref: PointPlaneRef) => {
    const def = readPlaneRef(ref);
    if (typeof def === 'string') throw new Error(def);
    return resolvePlaneDef(def, at, nameOf);
  };

  it('reads a coordinate plane from no points and a perpendicular plane from one', () => {
    expect(readPlaneRef({ refs: [], form: 'coordinate-xy' })).toEqual({ form: 'coordinate', plane: 'xy' });
    expect(readPlaneRef({ refs: [], form: 'coordinate-zx' })).toEqual({ form: 'coordinate', plane: 'zx' });
    expect(readPlaneRef({ refs: ['A'], form: 'axis-perpendicular-y' })).toEqual({ form: 'axis-perpendicular', axis: 'y', point: 'A' });
    expect(COORDINATE_PLANE_FORMS).toHaveLength(6);
    for (const form of COORDINATE_PLANE_FORMS) {
      const refs = form.startsWith('coordinate') ? [] : ['A'];
      expect(typeof readPlaneRef({ refs, form }), form).not.toBe('string');
    }
  });

  it('refuses a wrong number of points in words', () => {
    expect(readPlaneRef({ refs: ['A'], form: 'coordinate-yz' })).toBe('Координатная плоскость не задаётся точками');
    expect(readPlaneRef({ refs: [], form: 'axis-perpendicular-z' })).toBe('Плоскость, перпендикулярная оси, задаётся одной точкой');
    expect(readPlaneRef({ refs: ['A', 'B'], form: 'axis-perpendicular-z' })).toBe('Плоскость, перпендикулярная оси, задаётся одной точкой');
  });

  it('keeps different forms and different points apart', () => {
    const keys = [
      ...COORDINATE_PLANE_FORMS.map((form) => ({ refs: form.startsWith('coordinate') ? [] : ['A'], form })),
      { refs: ['B'], form: 'axis-perpendicular-z' as const },
      { refs: ['A', 'B', 'C'] },
    ].map((ref) => planeRefKey(ref));
    expect(new Set(keys).size).toBe(keys.length);
    expect(planeRefKey({ refs: [], form: 'coordinate-xy' })).toBe('Oxy');
    expect(planeRefKey({ refs: ['A'], form: 'axis-perpendicular-z' })).toBe('A⊥z');
    expect(samePlaneRef({ refs: ['A'], form: 'axis-perpendicular-z' }, { refs: ['A'], form: 'axis-perpendicular-z' })).toBe(true);
    expect(samePlaneRef({ refs: ['A'], form: 'axis-perpendicular-z' }, { refs: ['A'], form: 'axis-perpendicular-x' })).toBe(false);
    expect(samePlaneRef({ refs: [], form: 'coordinate-xy' }, { refs: [], form: 'coordinate-yz' })).toBe(false);
  });

  it('resolves a coordinate plane through the origin with the unit normal of its axis', () => {
    const expected = { xy: 'z', yz: 'x', zx: 'y' } as const;
    for (const plane of COORDINATE_PLANES) {
      const got = resolve({ refs: [], form: `coordinate-${plane}` });
      expect(got.ok).toBe(true);
      if (!got.ok) continue;
      expect(vEq(got.plane.point, V3_ZERO)).toBe(true);
      expect(vEq(got.plane.normal, axisDirection(expected[plane]))).toBe(true);
    }
  });

  it('resolves the plane through a point perpendicular to an axis exactly, radicals included', () => {
    for (const axis of COORDINATE_AXES) {
      const got = resolve({ refs: ['A'], form: `axis-perpendicular-${axis}` });
      expect(got.ok).toBe(true);
      if (!got.ok) continue;
      expect(vEq(got.plane.point, A)).toBe(true);
      expect(vEq(got.plane.normal, axisDirection(axis))).toBe(true);
    }
    expect(resolve({ refs: ['X'], form: 'axis-perpendicular-x' })).toEqual({ ok: false, reason: 'точка X задана неверно' });
  });

  it('never fails for a point lying in the coordinate plane', () => {
    const inPlane = () => ({ position: v3(rad(2), rad(-1), RAD_ZERO) });
    const def = readPlaneRef({ refs: ['P'], form: 'axis-perpendicular-z' }) as PlaneDef;
    expect(resolvePlaneDef(def, inPlane, nameOf).ok).toBe(true);
  });

  it('spells the plane in both styles', () => {
    const names: PlaneNames = { point: (id) => id, line: (a, b) => `${a}${b}`, plane: (refs) => refs.join('') };
    const coordinate = readPlaneRef({ refs: [], form: 'coordinate-zx' }) as PlaneDef;
    expect(formatPlane(coordinate, names, 'field')).toBe('Ozx');
    expect(formatPlane(coordinate, names, 'phrase')).toBe('Ozx');
    const perpendicular = readPlaneRef({ refs: ['A'], form: 'axis-perpendicular-z' }) as PlaneDef;
    // The plane perpendicular to Oz is spoken as it was built: parallel to Oxy (the stored form is unchanged, D-102).
    expect(formatPlane(perpendicular, names, 'field')).toBe('(A ∥ Oxy)');
    expect(formatPlane(perpendicular, names, 'phrase')).toBe('через A параллельно Oxy');
    expect(formatPlane(perpendicular, names, 'field', '\\parallel ')).toBe('(A \\parallel Oxy)');
    for (const [axis, plane] of [
      ['x', 'Oyz'],
      ['y', 'Ozx'],
      ['z', 'Oxy'],
    ] as const) {
      const def = readPlaneRef({ refs: ['A'], form: `axis-perpendicular-${axis}` }) as PlaneDef;
      expect(formatPlane(def, names, 'phrase')).toBe(`через A параллельно ${plane}`);
    }
  });
});
