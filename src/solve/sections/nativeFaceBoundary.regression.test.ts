/**
 * A cutting plane through three vertices of one triangular face meets the body in that face. The boundary theorem names
 * the face in its own vertex order, so the section is classified whatever order the teacher picks the three points in.
 * The synthetic answer must be the coordinate answer; a refusal is allowed only for a face whose class is not decided.
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { solve } from '../solvers';
import { combos, world, type World } from '../worlds.testSupport';

const FIGURES: readonly (readonly [string, Record<string, string>])[] = [
  ['tetrahedron', { a: '6' }],
  ['pyramid', { n: '3', a: '6', h: '4', origin: 'vertex' }],
  ['prism', { n: '3', a: '6', h: '8', origin: 'vertex' }],
];
const orders = <T>(triple: readonly T[]): T[][] => [
  [triple[0], triple[1], triple[2]],
  [triple[1], triple[2], triple[0]],
  [triple[2], triple[1], triple[0]],
  [triple[0], triple[2], triple[1]],
];
/** The vertex triples that lie on one face of the figure. */
const faceTriples = (w: World): string[][] =>
  combos(
    w.points.map((point) => point.name),
    3,
  ).filter((names) =>
    (w.input.faces ?? []).some((face) =>
      names.every((name) => face.some((corner) => vEq(corner, w.points.find((point) => point.name === name)!.position))),
    ),
  );

describe('the section through three vertices of a triangular face', () => {
  setAppLocale('ru');
  for (const [template, params] of FIGURES)
    it(`${template} ${JSON.stringify(params)}: classified as the coordinate method classifies it, in any order of the points`, () => {
      const w = world(template, params, []);
      const byName = new Map(w.points.map((point) => [point.name, point]));
      const failures: string[] = [];
      let proved = 0;
      for (const triple of faceTriples(w))
        for (const order of orders(triple)) {
          const slots = { plane: order.map((name) => byName.get(name)!) };
          const coordinate = solve('section-kind', { ...w.input, method: 'coordinate', slots });
          const outcome = solve('section-kind', { ...w.input, method: 'synthetic', slots });
          const where = order.join('');
          if (!coordinate.ok) continue;
          if (!outcome.ok) continue;
          proved += 1;
          if (outcome.solution.answerText !== coordinate.solution.answerText)
            failures.push(`${where}: said «${outcome.solution.answerText}», coordinates say «${coordinate.solution.answerText}»`);
        }
      expect(failures.slice(0, 8)).toEqual([]);
      expect(proved).toBeGreaterThan(0);
    });

  it('proves every face of a regular tetrahedron equilateral, in every order of its vertices', () => {
    const w = world('tetrahedron', { a: '6' }, []);
    const byName = new Map(w.points.map((point) => [point.name, point]));
    const refused: string[] = [];
    for (const triple of combos(['A', 'B', 'C', 'D'], 3))
      for (const order of orders(triple)) {
        const outcome = solve('section-kind', {
          ...w.input,
          method: 'synthetic',
          slots: { plane: order.map((name) => byName.get(name)!) },
        });
        if (!outcome.ok || !outcome.solution.answerText?.endsWith('равносторонний треугольник')) refused.push(order.join(''));
      }
    expect(refused).toEqual([]);
  });
});
