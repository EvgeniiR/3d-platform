/**
 * “Relative positions of lines” decides one of five things about every pair of lines, and
 * the decision lives in the configuration, not in an example: which vertices the lines pass
 * through, which of them a midpoint or a point dividing an edge one to two adds. So the
 * verdict is checked over every pair of lines a figure has (a spread of the whole space, not
 * its first rows) against plain float algebra written here, without the solver's exact
 * arithmetic.
 */
import { describe, expect, it } from 'vitest';
import { vCross, vEq, vIsZero, vSub } from '../math/vec3';
import { solve } from './solvers';
import type { Pt } from './types';
import { at, combos, cross, dot, len, spread, sub, world, type World } from './worlds.testSupport';

const CAP_PER_FIGURE = 400;

const FIGURES = (): World[] => [
  world('cube', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'N', a: 'C', b: 'C1' },
    { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
  ]),
  world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [
    { name: 'M', a: 'S', b: 'C' },
    { name: 'T', a: 'A', b: 'S', m: '1', n: '2' },
  ]),
  world('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [
    { name: 'M', a: 'A', b: 'C' },
    { name: 'T', a: 'C', b: 'C1', m: '1', n: '2' },
  ]),
  world('tetrahedron', { a: '6' }, [
    { name: 'M', a: 'A', b: 'B' },
    { name: 'T', a: 'C', b: 'D', m: '1', n: '2' },
  ]),
];

type Truth = 'parallel' | 'coincident' | 'skew' | 'intersect';

/** The float verdict from the coordinates alone. */
function truthOf(a: [number, number, number][], c: [number, number, number][]): Truth {
  const u = sub(a[1], a[0]);
  const v = sub(c[1], c[0]);
  const ac = sub(c[0], a[0]);
  if (len(cross(u, v)) < 1e-9) return len(cross(ac, u)) < 1e-9 ? 'coincident' : 'parallel';
  return Math.abs(dot(ac, cross(u, v))) < 1e-9 ? 'intersect' : 'skew';
}

function verdictOf(text: string): Truth {
  if (text.includes('параллельны')) return 'parallel';
  if (text.includes('совпадают')) return 'coincident';
  if (text.includes('скрещиваются')) return 'skew';
  if (text.includes('пересекаются')) return 'intersect';
  throw new Error(`no verdict in «${text}»`);
}

describe('the mutual position of two lines, over every pair a figure has', () => {
  const seen: Record<Truth, number> = { parallel: 0, coincident: 0, skew: 0, intersect: 0 };
  const failures: string[] = [];

  for (const w of FIGURES()) {
    const byName = new Map(w.points.map((point) => [point.name, point]));
    const pairs = combos(
      w.points.map((point) => point.name),
      2,
    );
    for (const [l1, l2] of spread(combos(pairs, 2), CAP_PER_FIGURE)) {
      const where = `${w.label} ${l1.join('')} / ${l2.join('')}`;
      const chosen = { l1: l1.map((name) => byName.get(name)!), l2: l2.map((name) => byName.get(name)!) };
      const outcome = solve('lines-position', { ...w.input, slots: chosen });
      if (!outcome.ok) {
        failures.push(`${where}: refused «${outcome.error}»`);
        continue;
      }
      const { solution } = outcome;
      const expected = truthOf(chosen.l1.map(at), chosen.l2.map(at));
      seen[expected] += 1;
      if (solution.answerText === undefined) {
        failures.push(`${where}: no words`);
        continue;
      }
      if (verdictOf(solution.answerText) !== expected) {
        failures.push(`${where}: said «${solution.answerText}», truth ${expected}`);
        continue;
      }
      if (solution.steps.some((step) => step.cues.length === 0) || solution.warnings.length > 0)
        failures.push(`${where}: an empty step or a warning`);

      if (expected !== 'intersect') continue;
      // The common point lies exactly on both lines, and is named for a scene point iff one is there.
      const cue = solution.cues.find((candidate) => candidate.kind === 'point' && candidate.color === 'result');
      if (cue?.kind !== 'point') {
        failures.push(`${where}: no point in the answer's drawing`);
        continue;
      }
      const onLine = (through: Pt, other: Pt) => vIsZero(vCross(vSub(cue.at, through.position), vSub(other.position, through.position)));
      if (!onLine(chosen.l1[0], chosen.l1[1]) || !onLine(chosen.l2[0], chosen.l2[1])) failures.push(`${where}: the point is off a line`);
      const sceneName = w.points.find((point) => vEq(point.position, cue.at))?.name;
      const built = solution.answerTex.includes('\\quad');
      if ((sceneName === undefined) !== built)
        failures.push(`${where}: the point is ${sceneName ?? 'new'} but the answer is ${built ? 'a fresh letter' : 'a scene point'}`);
      if (built && w.points.some((point) => solution.answerText!.includes(`точке ${point.name} `)))
        failures.push(`${where}: a fresh letter took a scene name`);
    }
  }

  it('says what the coordinates say, and shows a common point that is on both lines', () => {
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('meets every kind of position, often', () => {
    // Floors a third below what the grid reaches today (26 / 21 / 458 / 588).
    expect(seen.parallel).toBeGreaterThan(17);
    expect(seen.coincident).toBeGreaterThan(13);
    expect(seen.skew).toBeGreaterThan(300);
    expect(seen.intersect).toBeGreaterThan(390);
  });
});
