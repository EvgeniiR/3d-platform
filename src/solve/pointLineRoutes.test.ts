import { describe, expect, it } from 'vitest';
import { argumentShape, routeCost } from './routes';
import { solveSchoolTraced } from './school';
import type { RouteEvent } from './schoolChoose';

import type { SolutionStep, SolveInput } from './types';
import { combos, world, type World } from './worlds.testSupport';

/**
 * The distance from a point to a line is argued by the three perpendiculars or by the foot of a
 * perpendicular, and the shortest correct argument is printed, as for every other question of the school
 * method (D-100). Two properties are swept over every point and every line through two points of a
 * figure, not over the tasks of a book: the choice is the cheapest of the arguments that were built (a tie
 * goes to the three perpendiculars, which are listed first), and the perpendicular the answer is the
 * length of is argued by a step before the answer uses it, without proving an angle from a side that
 * was itself found by that angle.
 */

const WORLDS: World[] = [
  world('cube', { a: '4' }, [{ name: 'M', a: 'A', b: 'B' }]),
  world('box', { a: '3', b: '4', c: '12' }, [{ name: 'M', a: 'B', b: 'B1' }]),
  world('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'C' }]),
  world('prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'B' }]),
  world('pyramid', { n: '3', a: '6', h: '6', origin: 'center' }, [{ name: 'M', a: 'A', b: 'B' }]),
  world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [
    { name: 'M', a: 'S', b: 'C' },
    { name: 'O', a: 'A', b: 'C' },
  ]),
  world('pyramid', { n: '6', a: '4', h: '3', origin: 'center' }, [{ name: 'O', a: 'A', b: 'D' }]),
  world('tetrahedron', { a: '6' }, [{ name: 'M', a: 'A', b: 'B' }]),
];
const THREE = 'point-line.three-perpendiculars',
  FOOT = 'point-line.foot';

interface Case {
  where: string;
  steps: SolutionStep[];
  events: RouteEvent[];
  won: string;
}
function* cases(): Generator<Case> {
  for (const figure of WORLDS)
    for (const point of figure.points)
      for (const [a, b] of combos(figure.points, 2)) {
        const input: SolveInput = {
          ...figure.input,
          slots: { point: [point], line: [a, b] },
          targets: {},
          method: 'synthetic',
          scale: null,
        };
        const { outcome, events } = solveSchoolTraced('distance-point-line', input, 'synthetic');
        const where = `${figure.label} ${point.name} to ${a.name}${b.name}`;
        expect(outcome.ok, where).toBe(true);
        if (!outcome.ok) continue;
        yield { where, steps: outcome.solution.steps, events, won: events.find((event) => event.outcome === 'won')!.route };
      }
}
const cost = (event: RouteEvent): number => routeCost(argumentShape(event.printed!, event.constructed!));

describe('the distance from a point to a line', () => {
  const all = [...cases()];

  it('prints the cheapest argument that was built, and the three perpendiculars on a tie', () => {
    let contested = 0;
    for (const { where, events, won } of all) {
      const built = events.filter((event) => event.printed !== undefined);
      if (built.length < 2) continue;
      contested += 1;
      const best = Math.min(...built.map(cost));
      const winner = built.find((event) => event.route === won)!;
      expect(cost(winner), `${where}: ${built.map((event) => `${event.route} ${event.printed}+${event.constructed}`).join(', ')}`).toBe(
        best,
      );
      // The tie is the textbook order: the theorem comes first.
      if (built.every((event) => cost(event) === best)) expect(won, where).toBe(THREE);
    }
    expect(contested).toBeGreaterThan(100);
  });

  it('is won by each route somewhere, the foot of a perpendicular strictly shorter and the three perpendiculars strictly shorter', () => {
    const strict = (route: string): number =>
      all.filter(({ events, won }) => {
        const built = events.filter((event) => event.printed !== undefined);
        return (
          won === route &&
          built.length > 1 &&
          built.filter((event) => cost(event) === cost(built.find((item) => item.route === won)!)).length === 1
        );
      }).length;
    expect(strict(FOOT), 'the foot of a perpendicular is strictly cheaper somewhere').toBeGreaterThan(0);
    expect(strict(THREE), 'the three perpendiculars are strictly cheaper somewhere').toBeGreaterThan(0);
  });

  it('argues the perpendicular in a step before the answer is the length of it', () => {
    const tokens = (tex: string): string[] => tex.match(/[A-Z](?:_\{\d\})?/g) ?? [];
    for (const { where, steps } of all) {
      const last = steps.at(-1)!;
      if (last.lines.some((line) => line.startsWith('d=0')) || last.lines.some((line) => /\\in /.test(line))) continue;
      // The last step either converts the segment into `d`, or is the step that found the perpendicular and ends on its length.
      const converts = /^d=(\S+?)=/.exec(last.lines[0])?.[1];
      const segment = converts ?? /^(\S+?)=[^=]+$/.exec(last.lines.at(-1)!)?.[1];
      expect(segment, `${where}: the answer names the perpendicular`).toBeDefined();
      const [from, to] = tokens(segment!);
      const argues = (converts ? steps.slice(0, -1) : steps).some((step) => {
        const says = /перпендикуляр|⊥|высот|прям(?:ой|ым|ого)/i.test(`${step.title} ${step.note}`);
        return says && step.lines.some((line) => line.includes(`${from}${to}`) || line.includes(`${to}${from}`));
      });
      expect(
        argues,
        `${where}: ${segment} is argued before the answer\n${steps.map((step) => `${step.title} :: ${step.lines.join(' ; ')}`).join('\n')}`,
      ).toBe(true);
    }
  });

  it('never proves a right angle by the converse Pythagorean theorem from a side found with that very angle', () => {
    const name = /[A-Z][₁₂₃]?/g;
    for (const { where, steps } of all)
      steps.forEach((step, index) => {
        const converse = /^(\S+) ⊥ (\S+)$/.exec(step.title);
        if (!converse) return;
        const first = converse[1].match(name)!,
          second = converse[2].match(name)!;
        const apex = first.filter((letter) => second.includes(letter))[0];
        const triangle = new Set([...first, ...second]);
        // The median of an isosceles triangle is its altitude: when the step that found the perpendicular's length is that median on the very line asked about (the line's other point stands in it), the angle was stated there.
        const texName = (letter: string): string => letter.replace('₁', '_{1}').replace('₂', '_{2}').replace('₃', '_{3}');
        const perpendicular = first.map(texName).join(''),
          other = texName(second.find((letter) => letter !== apex)!);
        for (const earlier of steps.slice(0, index)) {
          if (/^Высота равнобедренного/.test(earlier.title) && earlier.lines.some((line) => line.includes(`${perpendicular}^2`))) {
            expect(
              earlier.lines.some((line) => new RegExp(`${other.replace(/[{}]/g, '\\$&')}(?![_{\\d])`).test(line)),
              `${where}: ${step.title} after ${earlier.title}`,
            ).toBe(false);
          }
          const used = /^Теорема Пифагора в треугольнике (\S+)$/.exec(earlier.title);
          if (!used || !earlier.note?.includes(`прямым углом при ${apex}`)) continue;
          const sides = new Set(used[1].match(name)!);
          expect(
            [...triangle].every((letter) => sides.has(letter)),
            `${where}: ${step.title} after ${earlier.title}`,
          ).toBe(false);
        }
      });
  });
});
