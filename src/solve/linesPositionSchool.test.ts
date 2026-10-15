/**
 * “Relative positions of lines” by the geometric method, over every pair of lines a figure
 * has (vertices, and the points the task adds), against the coordinate solution: the verdict is
 * the same sentence and formula, every step owns its cues and fits the note budget, and a pair the
 * school argument cannot reach is a refusal that names the coordinate method — never a wrong step.
 */
import { describe, expect, it } from 'vitest';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Pt } from './types';
import { combos, spread, world, type World } from './worlds.testSupport';

const CAP_PER_FIGURE = 400;

const FIGURES: Record<string, () => World> = {
  cube: () =>
    world('cube', { a: '6' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'N', a: 'C', b: 'C1' },
      { name: 'T', a: 'A', b: 'C1', m: '1', n: '2' },
    ]),
  pyramid: () =>
    world('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }, [
      { name: 'M', a: 'S', b: 'C' },
      { name: 'T', a: 'A', b: 'S', m: '1', n: '2' },
    ]),
  prism: () =>
    world('prism', { n: '3', a: '6', h: '8', origin: 'vertex' }, [
      { name: 'M', a: 'A', b: 'C' },
      { name: 'T', a: 'C', b: 'C1', m: '1', n: '2' },
    ]),
  tetrahedron: () =>
    world('tetrahedron', { a: '6' }, [
      { name: 'M', a: 'A', b: 'B' },
      { name: 'T', a: 'C', b: 'D', m: '1', n: '2' },
    ]),
};

const VERDICT = /совпадают|параллельны|скрещиваются|пересекаются/;

function sweep(w: World, pairs: [string[], string[]][]) {
  const byName = new Map(w.points.map((point) => [point.name, point]));
  const reached: Record<string, number> = { совпадают: 0, параллельны: 0, скрещиваются: 0, пересекаются: 0 };
  const failures: string[] = [];
  let refused = 0;
  for (const [l1, l2] of pairs) {
    const where = `${w.label} ${l1.join('')} / ${l2.join('')}`;
    const slots: Record<string, Pt[]> = { l1: l1.map((name) => byName.get(name)!), l2: l2.map((name) => byName.get(name)!) };
    const exact = solve('lines-position', { ...w.input, slots, method: 'coordinate' });
    const school = solve('lines-position', { ...w.input, slots, method: 'synthetic' });
    if (!exact.ok) {
      failures.push(`${where}: the coordinate method refused`);
      continue;
    }
    if (!school.ok) {
      refused += 1;
      if (!school.error.includes('координатно-векторный'))
        failures.push(`${where}: the refusal does not name the other method: «${school.error}»`);
      continue;
    }
    const { solution } = school;
    // The certificate of skew lines is each argument's own: the geometric one prints the criterion it applied, the coordinate one the mixed product it computed. The sentence is the same.
    const skewVerdict = /скрещиваются/.test(solution.answerText ?? '');
    const key = (s: typeof solution): string => (skewVerdict ? (s.answerText ?? '') : answerKey(s));
    if (key(solution) !== key(exact.solution)) {
      failures.push(`${where}: answer «${answerKey(solution)}» against «${answerKey(exact.solution)}»`);
      continue;
    }
    if (skewVerdict && /\\left\(\\overrightarrow/.test(solution.answerTex))
      failures.push(`${where}: the geometric certificate is a mixed product it never computed`);
    reached[VERDICT.exec(solution.answerText ?? '')![0]] += 1;
    if (solution.steps.length === 0) failures.push(`${where}: no steps`);
    for (const step of solution.steps) {
      if (step.cues.length === 0) failures.push(`${where}: step «${step.title}» has no cues`);
      if (!step.note || step.note.length > NOTE_BUDGET)
        failures.push(`${where}: step «${step.title}» note of ${step.note?.length ?? 0} characters`);
    }
    if (new Set(solution.steps.map((step) => step.id)).size !== solution.steps.length) failures.push(`${where}: repeated step ids`);
    if (solution.warnings.length > 0) failures.push(`${where}: a warning`);
  }
  return { reached, failures, refused, total: pairs.length };
}

describe('the geometric solution of the mutual position of two lines, over every pair a figure has', () => {
  for (const [label, make] of Object.entries(FIGURES)) {
    const w = make();
    const pairs = spread(
      combos(
        combos(
          w.points.map((point) => point.name),
          2,
        ),
        2,
      ),
      CAP_PER_FIGURE,
    ) as [string[], string[]][];
    it(`${label}: agrees with the coordinate answer and explains each step`, () => {
      const { failures } = sweep(w, pairs);
      expect(failures.slice(0, 10)).toEqual([]);
    });
  }

  it('reaches every verdict on the vertices of a cube and a prism', () => {
    const total: Record<string, number> = { совпадают: 0, параллельны: 0, скрещиваются: 0, пересекаются: 0 };
    for (const key of ['cube', 'prism'] as const) {
      const w = FIGURES[key]();
      const vertices = w.points
        .filter((point) => /^[A-Z]1?$/.test(point.name) && !['M', 'N', 'T'].includes(point.name))
        .map((point) => point.name);
      const { reached, failures } = sweep(w, spread(combos(combos(vertices, 2), 2), 600) as [string[], string[]][]);
      expect(failures.slice(0, 10)).toEqual([]);
      for (const verdict of Object.keys(total)) total[verdict] += reached[verdict];
    }
    expect(total['параллельны']).toBeGreaterThan(20);
    expect(total['скрещиваются']).toBeGreaterThan(100);
    expect(total['пересекаются']).toBeGreaterThan(100);
  });

  describe('the arguments each verdict is proved by', () => {
    const cube = FIGURES.cube();
    const prove = (w: World, l1: string[], l2: string[]) => {
      const byName = new Map(w.points.map((point) => [point.name, point]));
      const outcome = solve('lines-position', {
        ...w.input,
        slots: { l1: l1.map((n) => byName.get(n)!), l2: l2.map((n) => byName.get(n)!) },
        method: 'synthetic',
      });
      if (!outcome.ok) throw new Error(outcome.error);
      return outcome.solution;
    };
    const ids = (steps: { id: string }[]) => steps.map((step) => step.id);

    it('proves the meeting of two diagonals of a section by the parallelogram that bears them', () => {
      const solution = prove(cube, ['A', 'C1'], ['B', 'D1']);
      expect(ids(solution.steps)).toEqual(expect.arrayContaining(['lines-coplanar', 'lines-bisect', 'lines-meet']));
      expect(solution.steps[0].title).toContain('диагональном сечении ABC₁D₁');
      expect(solution.answerText).toBe('Прямые AC₁ и BD₁ пересекаются в точке K — на отрезке AC₁');
    });

    it('proves the meeting of the two diagonals of a face by the parallelogram that is the face', () => {
      const solution = prove(world('prism', { n: '3', a: '6', h: '6', origin: 'vertex' }, []), ['A', 'B1'], ['A1', 'B']);
      expect(solution.steps[0].title).toContain('грани AA₁B₁B');
      expect(ids(solution.steps)).toContain('lines-bisect');
    });

    it('proves a meeting at a point of the task by the point being on both lines', () => {
      const solution = prove(cube, ['A', 'B'], ['M', 'C']);
      expect(ids(solution.steps)).toEqual(expect.arrayContaining(['lines-coplanar', 'lines-not-parallel', 'lines-meet']));
      expect(solution.answerText).toBe('Прямые AB и MC пересекаются в точке M');
    });

    it('proves that two lines through a hand point and a vertex of one line are the same line', () => {
      const solution = prove(cube, ['A', 'C1'], ['A', 'T']);
      expect(ids(solution.steps)).toContain('lines-coincide');
      expect(solution.answerText).toBe('Прямые AC₁ и AT совпадают');
    });

    it('says that two parallel lines are distinct as well as parallel', () => {
      const solution = prove(cube, ['A', 'B'], ['D1', 'C1']);
      expect(ids(solution.steps)).toContain('lines-distinct');
      expect(solution.answerText).toBe('Прямые AB и D₁C₁ параллельны');
    });

    it('proves the diagonals of two opposite faces skew by the parallel planes they lie in', () => {
      const solution = prove(cube, ['A', 'C'], ['B1', 'D1']);
      expect(solution.steps.at(-1)?.id).toBe('skew-criterion');
      expect(solution.steps.at(-1)?.title).toBe('Скрещивающиеся прямые в параллельных плоскостях');
      expect(solution.answerText).toBe('Прямые AC и B₁D₁ скрещиваются');
    });

    it('still refuses a skew pair in no pair of parallel planes that the skew criterion does not reach, and names the coordinate method', () => {
      const hexagonal = world('prism', { n: '6', a: '2', h: '5', origin: 'vertex' }, []);
      const byName = new Map(hexagonal.points.map((point) => [point.name, point]));
      const outcome = solve('lines-position', {
        ...hexagonal.input,
        slots: { l1: ['A', 'C1'].map((n) => byName.get(n)!), l2: ['B', 'D1'].map((n) => byName.get(n)!) },
        method: 'synthetic',
      });
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.error).toContain('координатно-векторный');
    });
  });
});
