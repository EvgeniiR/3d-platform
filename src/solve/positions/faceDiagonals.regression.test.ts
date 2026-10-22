/**
 * The diagonals of every quadrilateral face of a box or prism cross at a point. The face's parallelogram theorem adds only
 * the shape, because the figure definition already gives the edge equalities of a native face. Nearby counterexamples are
 * the diagonals of two different faces, whose verdict must follow the float truth (never "intersect" for skew lines).
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { solve } from '../solvers';
import type { Pt } from '../types';
import { at, combos, cross, dot, len, spread, sub, world, type World } from '../worlds.testSupport';

const FIGURES: readonly (readonly [string, Record<string, string>])[] = [
  ['cube', { a: '6' }],
  ['box', { a: '3', b: '4', c: '5' }],
  ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
  ['prism', { n: '4', a: '6', h: '8', origin: 'vertex' }],
  ['prism', { n: '6', a: '4', h: '8', origin: 'vertex' }],
];
const nameOf = (w: World, corner: { x: unknown }): Pt => w.points.find((point) => vEq(point.position, corner as Pt['position']))!;
const relation = (a: Pt[], c: Pt[]): 'intersect' | 'parallel' | 'skew' => {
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

describe('diagonals of the quadrilateral faces of a box or prism', () => {
  setAppLocale('ru');
  for (const [template, params] of FIGURES) {
    const w = world(template, params, []);
    const quads = (w.input.faces ?? []).filter((face) => face.length === 4).map((face) => face.map((corner) => nameOf(w, corner as never)));
    const diagonals = quads.map((face) => [
      [face[0], face[2]],
      [face[1], face[3]],
    ]);
    it(`${template} ${JSON.stringify(params)}: the two diagonals of each face are proved to cross`, () => {
      expect(quads.length).toBeGreaterThan(0);
      const failures: string[] = [];
      for (const [first, second] of diagonals) {
        const outcome = solve('lines-position', { ...w.input, method: 'synthetic', slots: { l1: first, l2: second } });
        const where = `${first.map((p) => p.name).join('')}/${second.map((p) => p.name).join('')}`;
        if (!outcome.ok) failures.push(`${where}: refused`);
        else if (word(outcome.solution.answerText ?? '') !== 'intersect') failures.push(`${where}: said «${outcome.solution.answerText}»`);
      }
      expect(failures).toEqual([]);
    });
    it(`${template} ${JSON.stringify(params)}: a base diagonal and its translate to the opposite base are proved parallel`, () => {
      const names = w.points.map((point) => point.name);
      const top = (name: string) => w.points.find((point) => point.name === `${name}1`);
      const bottom = w.points.filter((point) => names.includes(`${point.name}1`));
      const failures: string[] = [];
      let asked = 0;
      for (const [p, q] of combos(bottom, 2)) {
        const [p1, q1] = [top(p.name), top(q.name)];
        if (!p1 || !q1) continue;
        asked += 1;
        const outcome = solve('lines-position', { ...w.input, method: 'synthetic', slots: { l1: [p, q], l2: [p1, q1] } });
        const where = `${p.name}${q.name}/${p1.name}${q1.name}`;
        if (!outcome.ok) failures.push(`${where}: refused`);
        else if (word(outcome.solution.answerText ?? '') !== 'parallel') failures.push(`${where}: said «${outcome.solution.answerText}»`);
      }
      expect(asked).toBeGreaterThan(0);
      expect(failures).toEqual([]);
    });
    it(`${template} ${JSON.stringify(params)}: diagonals of different faces never get a false verdict`, () => {
      const lines = diagonals.flat();
      const failures: string[] = [];
      for (const [first, second] of spread(combos(lines, 2), 60)) {
        const outcome = solve('lines-position', { ...w.input, method: 'synthetic', slots: { l1: first, l2: second } });
        if (!outcome.ok) continue;
        const truth = relation(first, second);
        if (word(outcome.solution.answerText ?? '') !== truth)
          failures.push(
            `${first.map((p) => p.name).join('')}/${second.map((p) => p.name).join('')}: said «${outcome.solution.answerText}», truth ${truth}`,
          );
      }
      expect(failures).toEqual([]);
    });
  }
});
