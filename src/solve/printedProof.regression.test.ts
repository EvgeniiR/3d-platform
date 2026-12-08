/** Check the meaning of emitted arithmetic, independently of a solution's final answer. */
import { libraryInput, retiredLibraryMethod, sampledBook, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { afterAll, expect, it } from 'vitest';
import katex from 'katex';
import { printedArithmetic, printedClauses, printedEqualities } from '../math/printedArithmetic.testSupport';
import { parseExact } from '../math/parse';
import { radToNumber } from '../math/rad';
import { LIBRARY } from '../tasks/library';
import { sweepSize } from '../test/deep.testSupport';

/** The default tier reads the first task of every (kind, figure) cell of the book; `DEEP=1` reads all of it. */
const BOOK = sampledBook();
import type { LibraryTask } from '../tasks/library';
import { solve } from './solvers';
import { type SolutionMethod } from './types';
function solution(task: LibraryTask, method: SolutionMethod) {
  const result = solve(task.kind, { ...libraryInput(task).input, method });
  expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
  if (!result.ok) throw Error(result.error);
  return result.solution;
}
function checkArithmetic(label: string, lines: string[]): number {
  const equalities = printedEqualities(lines);
  for (const { a, b, line } of equalities) {
    expect(Number.isFinite(a) && Number.isFinite(b), `${label}: ${line}`).toBe(true);
    expect(Math.abs(a - b), `${label}: ${line}`).toBeLessThan(1e-8 * Math.max(1, Math.abs(a), Math.abs(b)));
  }
  return equalities.length;
}
let checkedCorpusArithmetic = 0;
afterAll(() => expect(checkedCorpusArithmetic).toBeGreaterThan(sweepSize(60, 200)));
it.each(BOOK.map((task) => [task.id, task] as const))(
  '%s prints true adjacent arithmetic equalities in every advertised method',
  (_id, task) => {
    for (const method of supportedLibraryMethods(task)) {
      const result = solution(task, method);
      for (const step of result.steps) checkedCorpusArithmetic += checkArithmetic(`${task.id}/${method}`, step.lines);
    }
  },
);
/*
 * In the walkthrough the title is the class's only navigation: the counter says «шаг 10
 * из 14» and the title says what that step is. Two steps of one solution under one title
 * leave the counter as the only difference between them, and a solution states a claim
 * once — a second step repeating an earlier one word for word is not a step to read.
 */
it('gives every step of a solution its own identity and title', () => {
  for (const task of BOOK)
    for (const method of supportedLibraryMethods(task)) {
      const steps = solution(task, method).steps;
      expect(new Set(steps.map((step) => step.id)).size, `${task.id}/${method}: step identities`).toBe(steps.length);
      const titles = steps.map((step) => step.title);
      const repeated = titles.filter((title, index) => titles.indexOf(title) !== index);
      expect(repeated, `${task.id}/${method}`).toEqual([]);
    }
});
/*
 * A TeX command that lost its backslash is not an error anywhere downstream. `\\dfrac` typed
 * into a template string as `\dfrac` is the escape sequence for `d`, so the formula carries
 * the word `dfrac`, KaTeX renders it as five upright letters inside the fraction's place,
 * and every width, arithmetic and rendering check still passes. What catches it is the
 * corpus's own vocabulary: a word used as a command anywhere must not appear bare anywhere.
 */
const TEX_COMMANDS = [
  'dfrac',
  'frac',
  'sqrt',
  'cdot',
  'ldots',
  'dots',
  'qquad',
  'quad',
  'left',
  'right',
  'angle',
  'perp',
  'parallel',
  'circ',
  'varphi',
  'approx',
  'notin',
  'subset',
  'times',
  'overrightarrow',
  'vec',
  'begin',
  'end',
  'text',
  'sin',
  'cos',
  'tan',
  'operatorname',
  'mathrm',
  'overline',
  'widehat',
  'triangle',
];
it('writes every TeX command of the advertised corpus as a command', () => {
  const printed: [string, string][] = [];
  for (const task of BOOK)
    for (const method of supportedLibraryMethods(task)) {
      const result = solution(task, method);
      for (const line of [...result.steps.flatMap((step) => step.lines), result.answerTex]) printed.push([`${task.id}/${method}`, line]);
    }
  // The advertised answer is read from the task book before any solution is opened.
  for (const task of LIBRARY) if (task.expected) printed.push([`${task.id}/expected`, task.expected]);
  const vocabulary = new Set(TEX_COMMANDS);
  for (const [, line] of printed) for (const [, name] of line.matchAll(/\\([A-Za-z]{3,})/g)) vocabulary.add(name);
  // A letter or a backslash before the word means a longer command, not a lost one.
  const bare = new RegExp(`(?<![\\\\A-Za-z])(${[...vocabulary].join('|')})(?![A-Za-z])`);
  for (const [label, line] of printed) expect(bare.exec(line)?.[1] ?? null, `${label}: ${line}`).toBe(null);
  expect(vocabulary.size, 'the corpus uses commands beyond the listed ones').toBeGreaterThan(TEX_COMMANDS.length);
});
it('renders every emitted formula of the advertised corpus without TeX parse errors', () => {
  const errors: string[] = [];
  for (const task of BOOK)
    for (const method of supportedLibraryMethods(task)) {
      const result = solution(task, method);
      for (const line of [...result.steps.flatMap((step) => step.lines), result.answerTex]) {
        try {
          katex.renderToString(line, { throwOnError: true, strict: 'ignore' });
        } catch (error) {
          errors.push(`${task.id}/${method}: ${line}: ${String(error)}`);
        }
      }
    }
  expect(errors).toEqual([]);
});
/** Check the Pythagorean square and its positive root where the distance reads the perpendicular. */
function checkTetrahedronHeight(lines: string[], edge: string): void {
  const clauses = lines.flatMap(printedClauses);
  const distance = clauses.find(([left]) => left === 'd(D,(ABC))');
  expect(distance, edge).toHaveLength(3);
  const [, height, distanceValue] = distance!;
  const squaredHeight = clauses.filter(([left]) => left === '\\left(' + height + '\\right)^2').at(-1);
  const heightValue = clauses.find(([left]) => left === height)?.at(-1);
  expect(squaredHeight, edge).toBeDefined();
  expect(heightValue, edge).toBeDefined();
  const expectedSquare = (2 / 3) * radToNumber(parseExact(edge)) ** 2;
  expect(printedArithmetic(squaredHeight!.at(-1)!), edge).toBeCloseTo(expectedSquare, 8);
  expect(printedArithmetic(heightValue!), edge).toBeCloseTo(Math.sqrt(expectedSquare), 8);
  expect(printedArithmetic(distanceValue), edge).toBeCloseTo(Math.sqrt(expectedSquare), 8);
}

/** The equilateral face's median bisects its 60-degree angle for every positive edge. */
function checkTetrahedronMedianAngle(lines: string[], edge: string): void {
  const clauses = lines.flatMap(printedClauses);
  const halving = clauses.find(([left]) => left === '\\angle BAM');
  expect(halving, edge).toHaveLength(3);
  const [, substitution, result] = halving!;
  expect(substitution, edge).toContain('60^\\circ');
  expect(printedArithmetic(substitution.replace('^\\circ', '')), edge).toBe(30);
  expect(result, edge).toBe('30^\\circ');
  expect(clauses.find(([left]) => left === '\\varphi')?.at(-1), edge).toBe(result);
}

/** The numeric equalities checked per task and method over the four dimensions. */
function additiveSweep(ids: string[]): Record<string, number> {
  const checked: Record<string, number> = {};
  for (const id of ids) {
    for (const a of ['3√3', '1+√2', '(1+√2)/3', '3-√2']) {
      const original = LIBRARY.find((task) => task.id === id)!;
      expect(original).toBeDefined();
      const task = { ...original, template: { ...original.template, params: { ...original.template.params, a } } };
      for (const method of supportedLibraryMethods(task)) {
        const output = solution(task, method);
        const count = output.steps.reduce((sum, step) => sum + checkArithmetic(`${id}/${a}/${method}`, step.lines), 0);
        checked[`${id}/${method}`] = (checked[`${id}/${method}`] ?? 0) + count;
        if (id === 'school-tetrahedron-height' && method === 'synthetic') {
          checkTetrahedronHeight(
            output.steps.flatMap((step) => step.lines),
            a,
          );
        }
        if (id === 'school-tetrahedron-face-median' && method === 'synthetic') {
          checkTetrahedronMedianAngle(
            output.steps.flatMap((step) => step.lines),
            a,
          );
        }
      }
    }
  }
  return checked;
}
it('coordinate norms and school substitutions remain true for additive and coefficient-radical dimensions', () => {
  // A floor per task and method: a proof that prints its arithmetic without values drops to zero without lowering a shared total.
  const floors: Record<string, number> = {
    'school-prism3-diagonal-base-edge/coordinate': 8,
    'school-box-oblique-triangle-area/synthetic': 8,
    'school-box-oblique-triangle-area/coordinate': 8,
    'school-box-corner-tetrahedron/synthetic': 8,
    'school-box-corner-tetrahedron/coordinate': 4,
    'school-tetrahedron-height/synthetic': 6,
    'school-pyramid4-centre-face-distance/synthetic': 8,
    'school-pyramid4-centre-face-distance/volume': 20,
    'school-pyramid4-centre-face-distance/coordinate': 4,
    'school-tetrahedron-face-median/coordinate': 12,
  };
  const checked = additiveSweep([...new Set(Object.keys(floors).map((key) => key.split('/')[0]))]);
  for (const [key, floor] of Object.entries(floors)) {
    const [id, method] = key.split('/');
    const task = LIBRARY.find((entry) => entry.id === id)!;
    if (retiredLibraryMethod(task, method as SolutionMethod)) continue;
    expect(checked[key], key).toBeGreaterThanOrEqual(floor);
  }
  expect(Object.values(checked).reduce((sum, n) => sum + n, 0)).toBeGreaterThan(100);
});
// The native proofs of these print their arithmetic as short chains: coverage beyond the sweep above, not part of its total.
it('arithmetic of further school proofs remains true for additive and coefficient-radical dimensions', () => {
  const checked = additiveSweep(['cube-midpoint-angle', 'school-prism3-quarter-edge', 'school-prism6-ratio-diagonal']);
  for (const [key, count] of Object.entries(checked)) expect(count, key).toBeGreaterThan(0);
});
