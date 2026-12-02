/**
 * A midline parallel to the third side of its triangle: the strict separation of the two parallel lines comes from the
 * triangle's noncollinearity (the midline's end on a side is not on the third side), because both lines lie in the
 * plane of the triangle and no plane through the third side excludes a point of the midline. The family is every
 * triangle of vertices (apex P, sides to X and Y) of each figure, with equal shares on the two sides, so the third
 * side is a face edge, a base diagonal or a diagonal of a lateral face. Nearby counterexamples change one share or
 * the target line; the verdict must follow the float truth and an unproved case is a refusal, never a wrong word.
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { solve } from '../solvers';

import { at, combos, cross, len, spread, sub, world, type Extra, type Vec, type World } from '../worlds.testSupport';

const CAP = 160;
/** The grid of a figure and share runs as this many tests: 160 full solves in one test would own the whole time limit. */
const PARTS = 4;
type Template = readonly [template: string, params: Record<string, string>];
const FIGURES: readonly Template[] = [
  ['cube', { a: '6' }],
  ['box', { a: '3', b: '4', c: '5' }],
  ['pyramid', { n: '4', a: '6', h: '4', origin: 'vertex' }],
  ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
  ['prism', { n: '6', a: '4', h: '8', origin: 'vertex' }],
  ['tetrahedron', { a: '6' }],
];
const SHARES: readonly (readonly [string, Pick<Extra, 'm' | 'n'>])[] = [
  ['midpoint', {}],
  ['1:2', { m: '1', n: '2' }],
];
const parallelLines = (a: Vec[], c: Vec[]): boolean => len(cross(sub(a[1], a[0]), sub(c[1], c[0]))) < 1e-9;
/** The three points lie on one native face of the figure. */
function inOneFace(w: World, names: readonly string[]): boolean {
  const points = names.map((name) => w.points.find((point) => point.name === name)!);
  return (w.input.faces ?? []).some((face) => points.every((point) => face.some((corner) => vEq(corner, point.position))));
}
const verdict = (text: string): 'parallel' | 'other' => (text.includes('параллельны') ? 'parallel' : 'other');

describe('a midline of a triangle in one face whose third side is any segment of that face', () => {
  setAppLocale('ru');
  for (const [template, params] of FIGURES) {
    const base = world(template, params, []);
    const names = base.points.map((point) => point.name);
    const triples = combos(names, 3).flatMap(([p, x, y]) => [
      [p, x, y],
      [x, p, y],
      [y, p, x],
    ]);
    const grid = spread(triples, CAP);
    for (const [label, share] of SHARES) {
      const parts = Array.from({ length: PARTS }, (_, part) => part + 1);
      it.each(parts)(
        `${template} ${JSON.stringify(params)}, ${label}, part %i: every in-face triangle is proved, nothing is claimed falsely`,
        (part) => {
          const failures: string[] = [];
          let proved = 0,
            inFace = 0;
          for (const [apex, x, y] of grid.filter((_, at) => at % PARTS === part - 1)) {
            const w = world(template, params, [
              { name: 'M', a: apex, b: x, ...share },
              { name: 'N', a: apex, b: y, ...share },
            ]);
            const byName = new Map(w.points.map((point) => [point.name, point]));
            const slots = { l1: [byName.get('M')!, byName.get('N')!], l2: [byName.get(x)!, byName.get(y)!] };
            const where = `${apex}${x}${y}`;
            const outcome = solve('lines-position', { ...w.input, method: 'synthetic', slots });
            const face = inOneFace(w, [apex, x, y]);
            if (face) inFace += 1;
            if (!outcome.ok) {
              if (face) failures.push(`${where}: in a face but refused`);
              continue;
            }
            proved += 1;
            if (verdict(outcome.solution.answerText ?? '') !== 'parallel') failures.push(`${where}: said «${outcome.solution.answerText}»`);
            if (!parallelLines(slots.l1.map(at), slots.l2.map(at))) failures.push(`${where}: claimed parallel against the floats`);
            if (outcome.solution.steps.some((step) => step.cues.length === 0) || outcome.solution.warnings.length)
              failures.push(`${where}: empty cue or warning`);
          }
          expect(failures.slice(0, 8)).toEqual([]);
          expect(inFace).toBeGreaterThan(0);
          expect(proved).toBeGreaterThanOrEqual(inFace);
        },
      );
    }
  }

  // One test per figure, for the same reason as the parts above.
  it.each(FIGURES)(
    'does not call the lines parallel in a %s %o when one share differs or the target is another segment',
    (template, params) => {
      const failures: string[] = [];
      const base = world(template, params, []);
      const names = base.points.map((point) => point.name);
      for (const [apex, x, y] of spread(combos(names, 3), 40)) {
        const worldOf = (extras: Extra[]) => world(template, params, extras);
        const cases: [string, World, [string, string], [string, string]][] = [
          [
            'unequal shares',
            worldOf([
              { name: 'M', a: apex, b: x },
              { name: 'N', a: apex, b: y, m: '1', n: '2' },
            ]),
            ['M', 'N'],
            [x, y],
          ],
          [
            'other target',
            worldOf([
              { name: 'M', a: apex, b: x },
              { name: 'N', a: apex, b: y },
            ]),
            ['M', 'N'],
            [apex, y],
          ],
        ];
        for (const [label, w, first, second] of cases) {
          const byName = new Map(w.points.map((point) => [point.name, point]));
          const lines = { l1: first.map((n) => byName.get(n)!), l2: second.map((n) => byName.get(n)!) };
          const truth = parallelLines(lines.l1.map(at), lines.l2.map(at));
          const outcome = solve('lines-position', { ...w.input, method: 'synthetic', slots: lines });
          if (!outcome.ok) continue;
          if ((verdict(outcome.solution.answerText ?? '') === 'parallel') !== truth)
            failures.push(`${template} ${label} ${apex}${x}${y}: said «${outcome.solution.answerText}», parallel is ${truth}`);
        }
      }
      expect(failures.slice(0, 8)).toEqual([]);
    },
  );
});
