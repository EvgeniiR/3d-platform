/**
 * Opposite edges of a regular tetrahedron are perpendicular: the median of one face to the common base and the same
 * median of the other face span a plane perpendicular to that base. Adjacent edges meet at 60 degrees, so a proof
 * of their perpendicularity must never be produced, in either order of the requested lines.
 */
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { solve } from '../solvers';
import { at, combos, dot, sub, world } from '../worlds.testSupport';

describe('perpendicularity of two edges of a regular tetrahedron', () => {
  setAppLocale('ru');
  for (const a of ['6', '4']) {
    it(`edge ${a}: opposite edges are proved perpendicular, adjacent edges are never claimed, in both orders`, () => {
      const w = world('tetrahedron', { a }, []);
      const byName = new Map(w.points.map((point) => [point.name, point]));
      const edges = combos(
        w.points.map((point) => point.name),
        2,
      );
      const failures: string[] = [];
      let proved = 0;
      for (const [i, first] of edges.entries())
        for (const second of edges.slice(i + 1)) {
          const share = first.filter((name) => second.includes(name)).length;
          if (share === 2) continue;
          for (const [one, two] of [
            [first, second],
            [second, first],
            [first, [...second].reverse()],
          ]) {
            const slots = { l1: one.map((name) => byName.get(name)!), l2: two.map((name) => byName.get(name)!) };
            const truth = Math.abs(dot(sub(at(slots.l1[1]), at(slots.l1[0])), sub(at(slots.l2[1]), at(slots.l2[0])))) < 1e-9;
            const outcome = solve('prove-lines-perpendicular', { ...w.input, method: 'synthetic', slots });
            const where = `${one.join('')}-${two.join('')}`;
            if (!outcome.ok) {
              if (truth && share === 0) failures.push(`${where}: opposite edges refused`);
              continue;
            }
            proved += 1;
            if (!truth) failures.push(`${where}: proved a perpendicularity that does not hold`);
            if (outcome.solution.steps.some((step) => step.cues.length === 0) || outcome.solution.warnings.length)
              failures.push(`${where}: empty cue or warning`);
          }
        }
      expect(failures.slice(0, 8)).toEqual([]);
      expect(proved).toBe(9);
    });
  }
});
