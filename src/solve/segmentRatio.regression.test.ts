/**
 * The ratio of two lengths decides between two arguments — a factor between collinear
 * vectors, or a quotient of two lengths — and the decision must follow the geometry, over
 * every pair of segments a figure has, not the pairs one thought of.
 */
import { describe, expect, it } from 'vitest';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { solve } from './solvers';
import { CAP, at, combos, cross, len, spread, sub, world } from './worlds.testSupport';

describe('the ratio of two segments', () => {
  const figures = [
    world('cube', { a: '4' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
    ]),
    world('prism', { n: '6', a: '2', h: '3', origin: 'vertex' }, [{ name: 'M', a: 'A', b: 'B' }]),
    world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [{ name: 'M', a: 'S', b: 'C' }]),
    world('tetrahedron', { a: '6' }, [{ name: 'M', a: 'A', b: 'B' }]),
  ];

  it('takes the collinear branch exactly when the segments are parallel, and prints the true value', () => {
    let parallel = 0;
    let general = 0;
    for (const w of figures) {
      const positions = Object.fromEntries(w.points.map((point) => [point.name, at(point)]));
      const pairs = combos(
        w.points.map((point) => point.name),
        2,
      );
      for (const [s1, s2] of spread(combos(pairs, 2), CAP * 4)) {
        const outcome = solve('segment-ratio', {
          ...w.input,
          slots: {
            s1: s1.map((name) => w.points.find((p) => p.name === name)!),
            s2: s2.map((name) => w.points.find((p) => p.name === name)!),
          },
        });
        if (!outcome.ok) throw new Error(outcome.error);
        const u = sub(positions[s1[1]], positions[s1[0]]);
        const v = sub(positions[s2[1]], positions[s2[0]]);
        const collinear = len(cross(u, v)) < 1e-9;
        const ids = outcome.solution.steps.map((step) => step.id);
        const where = `${w.label} ${s1.join('')} / ${s2.join('')}`;
        // Inside the affine slice the factor is derived in the figure's independent basis (`affine-collinear-vectors`).
        const factor = ids.includes('affine-collinear-vectors') ? 'affine-collinear-vectors' : 'collinear-vectors';
        expect(ids.includes(factor), where).toBe(collinear);
        expect(ids.includes(factor === 'collinear-vectors' ? 'affine-collinear-vectors' : 'collinear-vectors'), where).toBe(false);
        if (collinear && factor === 'affine-collinear-vectors') {
          const printed = outcome.solution.steps
            .find((step) => step.id === factor)!
            .lines.at(-1)!
            .split('=')
            .pop()!;
          const expected = len(u) / len(v);
          expect(Math.abs(printedArithmetic(printed) - expected), `${where}: printed ratio`).toBeLessThan(1e-8 * Math.max(1, expected));
        }
        expect(ids.includes('lengths-ratio'), where).toBe(!collinear);
        if (collinear) parallel += 1;
        else general += 1;
        for (const step of outcome.solution.steps) expect(step.cues.length, `${where}: ${step.id}`).toBeGreaterThan(0);
      }
    }
    expect(parallel).toBeGreaterThan(20);
    expect(general).toBeGreaterThan(200);
  });
});
