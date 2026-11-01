import { stepDefinedLabels } from './solutionLabels';
import { describe, expect, it } from 'vitest';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput, retiredLibraryMethod, sampledLibraryPairs } from '../tasks/libraryCorpus.testSupport';
import { DEEP, sweepSize } from '../test/deep.testSupport';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import type { Solution, SolutionMethod } from './types';

/**
 * A geometric solution names every fact it uses and introduces every quantity before it uses it.
 *
 * Each check sweeps the task book, not one task: a sentence that leaves the angle unnamed, a
 * given unsaid or a length before its dimension is written once in a generator and shows up in
 * dozens of solutions.
 */

const solved = new Map<string, Solution>();
const key = (task: LibraryTask, method: SolutionMethod): string => `${task.id}/${method}`;

// The default tier prepares the advertised pairs that are the first or the last entry of a (kind, method, body) cell of the book,
// plus the entries the checks below address by id. `DEEP=1` prepares every method the workspace offers for every entry
// (`getMethodOptions`, which also attempts the methods an entry does not advertise). Every check reads what was prepared.
const PAIRS = sampledLibraryPairs(['school-pyramid4-edge-base', 'cube-midpoint-angle', 'pyramid-lateral-edge-angle']).map(
  ({ task, method }) => [`${task.id} / ${method}`, task, method] as const,
);

if (DEEP)
  it.each(LIBRARY.map((task) => [task.id, task] as const))('%s prepares its available arguments for naming checks', (_id, task) => {
    const { input } = libraryInput(task);
    for (const option of getMethodOptions(task.kind, input)) {
      if (!option.available) continue;
      const result = solve(task.kind, { ...input, method: option.method, scale: null });
      expect(result.ok, `${task.id}/${option.method}: ${result.ok ? '' : result.error}`).toBe(true);
      if (result.ok) solved.set(key(task, option.method), result.solution);
    }
  });
else
  it.each(PAIRS)('%s prepares its argument for naming checks', (_id, task, method) => {
    if (retiredLibraryMethod(task, method)) return;
    const result = solve(task.kind, { ...libraryInput(task).input, method, scale: null });
    expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
    if (result.ok) solved.set(key(task, method), result.solution);
  });

describe('an angle is named before it is measured', () => {
  /**
   * The angle of the triangle the argument reads is written as `φ = ∠XYZ` (or `θ = ∠XYZ` where φ is its complement); an
   * angle read from a distance to the plane, with no foot named, is written as `φ = ∠(ℓ, (α))`.
   */
  const namesAngle = (solution: Solution): boolean =>
    solution.steps.some((step) => step.lines.some((line) => /\\(?:varphi|theta)=\\angle[ (]/.test(line)));
  /** The answers that a perpendicular or a shared line gives without any triangle. */
  const withoutTriangle = (solution: Solution): boolean => /\\varphi = (?:90|0)\^\\circ/.test(solution.answerTex);

  for (const kind of ['angle-line-plane', 'angle-lines'] as const) {
    it(`every geometric ${kind} solution of the book writes the angle it reads`, () => {
      let swept = 0;
      for (const task of LIBRARY.filter((candidate) => candidate.kind === kind)) {
        const solution = solved.get(key(task, 'synthetic'));
        if (!solution) continue;
        swept += 1;
        expect(namesAngle(solution) || withoutTriangle(solution), `${task.id}: ${solution.steps.at(-1)?.lines.join(' | ')}`).toBe(true);
      }
      expect(swept).toBeGreaterThan(sweepSize(2, 5));
    });
  }
});

describe('no step only repeats what was written', () => {
  it('in every step of every geometric and volume solution of the book, at least one formula is new', () => {
    for (const [id, solution] of solved) {
      if (!/\/(?:synthetic|volume)$/.test(id)) continue;
      const written = new Set<string>();
      solution.steps.forEach((step, index) => {
        const last = index === solution.steps.length - 1;
        const restated = step.lines.length > 0 && step.lines.every((line) => written.has(line));
        expect(
          restated && !last && !stepDefinedLabels(step).length,
          `${id}, step ${index + 1} «${step.title}» only repeats earlier formulas`,
        ).toBe(false);
        step.lines.forEach((line) => written.add(line));
      });
    }
  });
});

describe('a quantity is introduced before it is used', () => {
  it('an angle symbol (not φ, not the Greek letters that name planes) is defined by an earlier line of the solution before a formula uses it', () => {
    const symbols = ['theta', 'psi', 'delta', 'omega'];
    const usage = new RegExp(`\\\\(${symbols.join('|')})(?![a-zA-Z])`, 'g');
    /** `θ=∠ABC`, `θ=60^\\circ`: the symbol opens a clause of the line. */
    const defines = (line: string, symbol: string): boolean => new RegExp(`(?:^|,\\\\q?quad\\s*)\\\\${symbol}\\s*=`).test(line);
    const offenders: string[] = [];
    let swept = 0;
    for (const [id, solution] of solved) {
      const defined = new Set<string>();
      solution.steps.forEach((step) =>
        step.lines.forEach((line) => {
          const used = new Set([...line.matchAll(usage)].map((match) => match[1]));
          for (const symbol of used) {
            swept += 1;
            if (!defined.has(symbol) && !defines(line, symbol)) offenders.push(`${id} / ${step.title}: ${line}  (${symbol})`);
          }
          for (const symbol of symbols) if (defines(line, symbol)) defined.add(symbol);
        }),
      );
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
    // The angles other than φ are named by their points (cos ∠AMC) rather than by θ, so few θ symbols remain to be defined.
    expect(swept).toBeGreaterThan(30);
  });
});
