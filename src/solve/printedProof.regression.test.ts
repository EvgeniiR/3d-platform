/** Check the meaning of emitted arithmetic, independently of a solution's final answer. */
import { libraryInput, retiredLibraryMethod, sampledBook, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { afterAll, expect, it } from 'vitest';
import katex from 'katex';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { parseExact } from '../math/parse';
import { radToTex, rootValue } from '../math/format';
import { radAdd, radDiv, radFromInt, radMul, radSquare } from '../math/rad';
import { LIBRARY } from '../tasks/library';
import { sweepSize } from '../test/deep.testSupport';

/** The default tier reads the first task of every (kind, figure) cell of the book; `DEEP=1` reads all of it. */
const BOOK = sampledBook();
import type { LibraryTask } from '../tasks/library';
import { solve } from './solvers';
import { type Solution, type SolutionMethod } from './types';
function solution(task: LibraryTask, method: SolutionMethod) {
  const result = solve(task.kind, { ...libraryInput(task).input, method });
  expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
  if (!result.ok) throw Error(result.error);
  return result.solution;
}
function checkArithmetic(label: string, lines: string[]): number {
  let checked = 0;
  for (const line of lines) {
    // A row that opens with `\quad` continues the expression above it.
    const arithmetic = line.replace(/\\\\&\\quad/g, '').replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}/g, '');
    const clauses = arithmetic.split(/,?\\(?:qquad|quad)/);
    for (const clause of clauses) {
      const values = clause.split('=').map((part) => {
        try {
          return printedArithmetic(part.trim());
        } catch {
          return null;
        }
      });
      for (let i = 1; i < values.length; i++) {
        const a = values[i - 1],
          b = values[i];
        if (a === null || b === null) continue;
        expect(Number.isFinite(a) && Number.isFinite(b), `${label}: ${line}`).toBe(true);
        expect(Math.abs(a - b), `${label}: ${line}`).toBeLessThan(1e-8 * Math.max(1, Math.abs(a), Math.abs(b)));
        checked++;
      }
    }
  }
  return checked;
}
let checkedCorpusArithmetic = 0;
afterAll(() => expect(checkedCorpusArithmetic).toBeGreaterThan(sweepSize(60, 200)));
it.each(BOOK.map((task) => [task.id, task] as const))(
  '%s prints true adjacent arithmetic equalities in every advertised method',
  (_id, task) => {
    for (const method of supportedLibraryMethods(task)) {
      const result = solution(task, method);
      checkedCorpusArithmetic += checkArithmetic(
        `${task.id}/${method}`,
        result.steps.flatMap((step) => step.lines),
      );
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
/** The adjacent equalities checked per task and method over the four dimensions. */
function additiveSweep(
  ids: string[],
  inspect?: (task: LibraryTask, method: SolutionMethod, output: Solution) => void,
): Record<string, number> {
  const checked: Record<string, number> = {};
  for (const id of ids) {
    for (const a of ['3√3', '1+√2', '(1+√2)/3', '3-√2']) {
      const original = LIBRARY.find((task) => task.id === id)!;
      expect(original).toBeDefined();
      const task = { ...original, template: { ...original.template, params: { ...original.template.params, a } } };
      for (const method of supportedLibraryMethods(task)) {
        const output = solution(task, method);
        inspect?.(task, method, output);
        checked[`${id}/${method}`] =
          (checked[`${id}/${method}`] ?? 0) +
          checkArithmetic(
            `${id}/${a}/${method}`,
            output.steps.flatMap((step) => step.lines),
          );
      }
    }
  }
  return checked;
}
/** The two equal face diagonals share one Pythagorean calculation, with both conclusions retained. */
function sharedPrismDiagonalCoverage(task: LibraryTask, method: SolutionMethod, output: Solution): void {
  if (task.id !== 'school-prism3-diagonal-base-edge' || method !== 'synthetic') return;
  const sideSquared = radSquare(parseExact(task.template.params.a)),
    heightSquared = radSquare(parseExact(task.template.params.h)),
    diagonalSquared = radAdd(sideSquared, heightSquared),
    cosineSquared = radDiv(sideSquared, radMul(radFromInt(4), diagonalSquared))!;
  const lines = output.steps.flatMap((step) => step.lines),
    label = `${task.id}/${task.template.params.a}/${method}`;
  expect(lines, label).toContain(`AB=${rootValue(sideSquared).tex}`);
  expect(lines, label).toContain(`AA_{1}=${rootValue(heightSquared).tex}`);
  expect(lines, label).toContain('AB_{1}^{2}=BA^{2}+BB_{1}^{2}');
  const substitution = lines.find(
    (line) =>
      line.startsWith('AB_{1}^{2}=') &&
      line.includes(`${radToTex(sideSquared)}+${radToTex(heightSquared)}`) &&
      line.endsWith(`=${radToTex(diagonalSquared)}`),
  );
  expect(substitution, `${label}: the shared diagonal calculation substitutes both source squares`).toBeDefined();
  expect(lines, label).toContain(`AB_{1}=AC_{1}=${rootValue(diagonalSquared).tex}`);
  expect(
    lines.some((line) => line.includes('\\cos\\theta') && line.includes(radToTex(diagonalSquared)) && line.includes(radToTex(sideSquared))),
    `${label}: the cosine calculation uses the derived diagonal and source side`,
  ).toBe(true);
  expect(lines, label).toContain(`\\cos\\varphi=|\\cos\\theta|=${rootValue(cosineSquared).tex}`);
}
it('coordinate norms and school substitutions remain true for additive and coefficient-radical dimensions', () => {
  // A floor per task and method: a proof that prints its arithmetic without values drops to zero without lowering a shared total.
  const floors: Record<string, number> = {
    'school-prism3-diagonal-base-edge/coordinate': 8,
    'school-box-oblique-triangle-area/synthetic': 8,
    'school-box-oblique-triangle-area/coordinate': 8,
    'school-box-corner-tetrahedron/synthetic': 8,
    'school-box-corner-tetrahedron/coordinate': 4,
    'school-tetrahedron-height/synthetic': 8,
    'school-pyramid4-centre-face-distance/synthetic': 11,
    'school-pyramid4-centre-face-distance/volume': 30,
    'school-pyramid4-centre-face-distance/coordinate': 4,
    'school-tetrahedron-face-median/synthetic': 8,
    'school-tetrahedron-face-median/coordinate': 12,
  };
  const checked = additiveSweep([...new Set(Object.keys(floors).map((key) => key.split('/')[0]))], sharedPrismDiagonalCoverage);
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
  const checked = additiveSweep([
    'school-pyramid4-far-vertex-face-distance',
    'cube-midpoint-angle',
    'school-prism3-quarter-edge',
    'school-prism6-ratio-diagonal',
  ]);
  for (const [key, count] of Object.entries(checked)) expect(count, key).toBeGreaterThan(0);
});
