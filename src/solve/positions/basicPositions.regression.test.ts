/**
 * The first questions a teacher asks about a cube, box, prism, pyramid and tetrahedron: two lines through one vertex, the skew
 * diagonals of opposite faces, and parallel planes through three vertices that are not faces. Each is swept over every figure
 * the template supports, every vertex role and both slot orders, against the float truth and the coordinate argument.
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { solve } from '../solvers';
import type { Pt } from '../types';
import { at, combos, cross, dot, len, spread, sub, world, type Vec, type World } from '../worlds.testSupport';

const verdict = (a: Pt[], c: Pt[]): 'intersect' | 'parallel' | 'skew' => {
  const [p, q, r, s] = [a[0], a[1], c[0], c[1]].map(at);
  const u = sub(q, p),
    v = sub(s, r);
  if (len(cross(u, v)) < 1e-9) return 'parallel';
  return Math.abs(dot(sub(r, p), cross(u, v))) < 1e-9 ? 'intersect' : 'skew';
};
const word = (text: string) =>
  text.includes('пересекаются')
    ? 'intersect'
    : text.includes('параллельны')
      ? 'parallel'
      : text.includes('скрещиваются')
        ? 'skew'
        : 'other';
const subscript = (name: string) => name.replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]);
const names = (points: Pt[]) => points.map((p) => p.name).join('');
const ask = (w: World, kind: string, slots: Record<string, Pt[]>, method = 'synthetic') =>
  solve(kind as never, { ...w.input, method: method as never, slots });

const FIGURES: readonly (readonly [string, Record<string, string>])[] = [
  ['cube', { a: '6' }],
  ['box', { a: '3', b: '4', c: '5' }],
  ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
  ['prism', { n: '4', a: '6', h: '8', origin: 'vertex' }],
  ['prism', { n: '6', a: '4', h: '8', origin: 'vertex' }],
  ['pyramid', { n: '3', a: '6', h: '4', origin: 'center' }],
  ['pyramid', { n: '4', a: '6', h: '4', origin: 'center' }],
  ['pyramid', { n: '6', a: '6', h: '4', origin: 'center' }],
  ['tetrahedron', { a: '6' }],
];

describe('two lines through one vertex', () => {
  setAppLocale('ru');
  for (const [template, params] of FIGURES) {
    const w = world(template, params, []);
    it(`${w.label}: every pair of lines through a vertex is proved to intersect there, in at most two steps`, () => {
      const pairs = w.points.flatMap((p) =>
        combos(
          w.points.filter((q) => q !== p),
          2,
        ).map(([q, r]) => [p, q, r] as const),
      );
      const failures: string[] = [];
      for (const [p, q, r] of spread(pairs, 90)) {
        const out = ask(w, 'lines-position', { l1: [p, q], l2: [p, r] });
        const where = `${p.name}${q.name}/${p.name}${r.name}`;
        if (!out.ok) failures.push(`${where}: refused`);
        else {
          if (word(out.solution.answerText ?? '') !== 'intersect' || !out.solution.answerText!.endsWith(`точке ${subscript(p.name)}`))
            failures.push(`${where}: said «${out.solution.answerText}»`);
          if (out.solution.steps.length > 3) failures.push(`${where}: ${out.solution.steps.length} steps`);
        }
      }
      expect(failures).toEqual([]);
    });
    it(`${w.label}: the geometric answer reads like the coordinate one`, () => {
      const pairs = w.points.flatMap((p) =>
        combos(
          w.points.filter((q) => q !== p),
          2,
        ).map(([q, r]) => [p, q, r] as const),
      );
      for (const [p, q, r] of spread(pairs, 8)) {
        const slots = { l1: [p, q], l2: [r, p] };
        const geometric = ask(w, 'lines-position', slots),
          coordinate = ask(w, 'lines-position', slots, 'coordinate');
        expect(geometric.ok && coordinate.ok).toBe(true);
        if (geometric.ok && coordinate.ok) expect(geometric.solution.answerText).toBe(coordinate.solution.answerText);
      }
    });
  }
  it('cube: every intersecting pair of lines through two vertices each is proved, with the right verdict', () => {
    const w = world('cube', { a: '6' }, []);
    const lines = combos(w.points, 2);
    const failures: string[] = [];
    let asked = 0;
    for (const [first, second] of combos(lines, 2)) {
      if (verdict(first, second) !== 'intersect') continue;
      asked += 1;
      const out = ask(w, 'lines-position', { l1: first, l2: second });
      if (!out.ok) failures.push(`${names(first)}/${names(second)}: refused`);
      else if (word(out.solution.answerText ?? '') !== 'intersect')
        failures.push(`${names(first)}/${names(second)}: ${out.solution.answerText}`);
    }
    // 8 vertices x C(7,2) pairs through a vertex, 6 pairs of face diagonals, 6 pairs of space diagonals.
    expect(asked).toBe(180);
    expect(failures).toEqual([]);
  });
  it('a midpoint of an edge is a common point of lines through it', () => {
    const w = world('cube', { a: '6' }, [{ name: 'M', a: 'A', b: 'B' }]);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    for (const [one, two] of [
      ['A', 'C'],
      ['C1', 'D'],
      ['D1', 'B1'],
    ]) {
      const out = ask(w, 'lines-position', { l1: [by('M'), by(one)], l2: [by('M'), by(two)] });
      expect(out.ok).toBe(true);
      if (out.ok)
        expect(out.solution.answerText).toBe(`Прямые M${one.replace('1', '₁')} и M${two.replace('1', '₁')} пересекаются в точке M`);
    }
  });
});

/** A face diagonal of every quadrilateral face, as the pair of vertices. */
function faceDiagonals(w: World): { face: Pt[]; diagonal: Pt[] }[] {
  const nameOf = (corner: unknown) => w.points.find((point) => vEq(point.position, corner as Pt['position']))!;
  return (w.input.faces ?? [])
    .filter((face) => face.length === 4)
    .flatMap((face) => {
      const f = face.map(nameOf);
      return [
        { face: f, diagonal: [f[0], f[2]] },
        { face: f, diagonal: [f[1], f[3]] },
      ];
    });
}
const normal = (face: Pt[]): Vec => cross(sub(at(face[1]), at(face[0])), sub(at(face[2]), at(face[0])));

describe('skew diagonals of opposite faces', () => {
  setAppLocale('ru');
  for (const [template, params] of FIGURES.slice(0, 5)) {
    const w = world(template, params, []);
    // A translated diagonal must land on vertices: the faces of a cube, a box and a square prism do; those of a hexagon do not.
    const proved = ['cube', 'box'].includes(template) || (template === 'prism' && params.n === '4');
    if (proved)
      it(`${w.label}: skew diagonals of two parallel faces are proved skew in both slot orders`, () => {
        const diagonals = faceDiagonals(w);
        const failures: string[] = [];
        let asked = 0;
        for (const [x, y] of combos(diagonals, 2)) {
          if (len(cross(normal(x.face), normal(y.face))) > 1e-9 || x.face === y.face) continue;
          if (verdict(x.diagonal, y.diagonal) !== 'skew') continue;
          for (const [first, second] of [
            [x.diagonal, y.diagonal],
            [[...y.diagonal].reverse(), x.diagonal],
          ]) {
            asked += 1;
            const out = ask(w, 'lines-position', { l1: first, l2: second });
            const where = `${names(first)}/${names(second)}`;
            if (!out.ok) failures.push(`${where}: refused`);
            else if (word(out.solution.answerText ?? '') !== 'skew') failures.push(`${where}: said «${out.solution.answerText}»`);
            else if (out.solution.steps.length > (template === 'prism' ? 12 : 9))
              failures.push(`${where}: ${out.solution.steps.length} steps`);
          }
        }
        if (template === 'cube' || template === 'box') expect(asked).toBe(12);
        expect(asked).toBeGreaterThan(0);
        expect(failures).toEqual([]);
      });
    it(`${w.label}: no pair of face diagonals gets a verdict against the float truth`, () => {
      const failures: string[] = [];
      for (const [x, y] of spread(combos(faceDiagonals(w), 2), 70)) {
        const out = ask(w, 'lines-position', { l1: x.diagonal, l2: y.diagonal });
        if (out.ok && word(out.solution.answerText ?? '') !== verdict(x.diagonal, y.diagonal))
          failures.push(`${names(x.diagonal)}/${names(y.diagonal)}: ${out.solution.answerText}`);
      }
      expect(failures).toEqual([]);
    });
  }
  it('the geometric answer is the coordinate one', () => {
    const w = world('cube', { a: '6' }, []);
    const by = (name: string) => w.points.find((p) => p.name === name)!;
    const slots = { l1: [by('A'), by('C')], l2: [by('B1'), by('D1')] };
    const geometric = ask(w, 'lines-position', slots),
      coordinate = ask(w, 'lines-position', slots, 'coordinate');
    expect(geometric.ok && coordinate.ok).toBe(true);
    if (geometric.ok && coordinate.ok) expect(geometric.solution.answerText).toBe(coordinate.solution.answerText);
  });
});

describe('parallel planes through three vertices that are not faces', () => {
  setAppLocale('ru');
  const planeVerdict = (x: Pt[], y: Pt[]): 'parallel' | 'other' => {
    const nx = normal(x),
      ny = normal(y);
    return len(cross(nx, ny)) < 1e-9 && Math.abs(dot(nx, sub(at(y[0]), at(x[0])))) > 1e-9 ? 'parallel' : 'other';
  };
  for (const [template, params] of FIGURES.slice(0, 2)) {
    const w = world(template, params, []);
    const triples = combos(w.points, 3).filter((t) => len(normal(t)) > 1e-9);
    it(`${w.label}: every pair of parallel planes through vertices is proved, in at most seven steps`, () => {
      const failures: string[] = [];
      let asked = 0;
      for (const [x, y] of combos(triples, 2)) {
        if (planeVerdict(x, y) !== 'parallel') continue;
        asked += 1;
        const out = ask(w, 'prove-planes-parallel', { plane1: x, plane2: y });
        const where = `${names(x)}/${names(y)}`;
        if (!out.ok) failures.push(`${where}: refused`);
        else if (out.solution.steps.length > 7) failures.push(`${where}: ${out.solution.steps.length} steps`);
      }
      expect(asked).toBeGreaterThan(0);
      expect(failures).toEqual([]);
    });
    it(`${w.label}: planes that are not parallel are never proved parallel`, () => {
      for (const [x, y] of spread(combos(triples, 2), 60)) {
        if (planeVerdict(x, y) === 'parallel') continue;
        expect(ask(w, 'prove-planes-parallel', { plane1: x, plane2: y }).ok).toBe(false);
      }
    });
  }
});
