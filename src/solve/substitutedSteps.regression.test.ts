import { yieldSweep } from '../test/sweep';
/**
 * A step that computes a value out of quantities found earlier writes the substitution.
 *
 * School formulas used to print the rule and the result with nothing in between: «cos φ =
 * (AB₁² + AD₁² − B₁D₁²)/(2·AB₁·AD₁)» and then «cos φ = ½», «S = ½·CA·h» and then «S = √3».
 * The quantities a formula names were derived several steps earlier and stand nowhere near
 * it, so the class is shown a rule and an answer and has no way to check the step between
 * them — while the neighbouring steps of the same solution all substituted their numbers.
 * The line a teacher writes in chalk between the two is what this file is about.
 *
 * The property is read off the printed lines and holds for every step, with no list of
 * titles: whatever the next generator someone writes is called, it is judged the same way.
 * A clause is one side of one equality, and each is one of four things.
 *
 * - A *formula*: it does not evaluate, it relates named quantities, and it carries an
 *   operation. `AB\cdot BB_{1}` and `(1-t)\,AC^2+t\,AC_{1}^2-t(1-t)\,CC_{1}^2` are formulas.
 * - A *value*: a number in the form the solver prints one: `radToTex` collects rational
 *   and radical terms over at most one common denominator in lowest terms; `rootValue`
 *   also wraps a normalized expression in a square root when it cannot be flattened.
 *   `2√6`, `-⅓`, `√936` and `√(4 + 2√2)` are exact values.
 * - A *calculation*: it evaluates, and it is not already a value. `32 − ¼·32`, `16/48` and
 *   `36 − 12` are calculations — the last two have the shape of a number and the radicands
 *   or the common factor of a division, which is exactly what makes them arithmetic the
 *   class can follow.
 * - Anything else: a lone name, a perpendicularity, a membership.
 *
 * A step *derives* when a formula of its is answered by a value — later in the same chain of
 * equalities, or in another chain of the step that starts from the same left-hand side,
 * which is how a substitution written on a line of its own is recognised. A step that
 * derives must calculate.
 *
 * Two kinds of step are outside this, and both are stated in the reading rather than in a
 * list of exceptions. The coordinate method substitutes vectors and coordinates, written by
 * generators of its own, so a step using vector notation is not read here. And a formula
 * that is a bare quotient of two named quantities — `sin φ = B₁H₁/BB₁`, `AH/AC₁ = |t|` —
 * substitutes into a number outright: there is no intermediate line to write, and the
 * number standing where the letters were is the whole of the substitution.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { LIBRARY, type LibraryTask } from '../tasks/library';
import { libraryInput, sampledLibraryPairs, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { DEEP } from '../test/deep.testSupport';
import { solve } from './solvers';
import { type SolutionMethod, type SolutionStep, type TaskKind } from './types';
import { LIBRARY as BOOK } from '../tasks/library';

const TERM = String.raw`(?:\d+|\\sqrt\{\d+\}|\d+\\sqrt\{\d+\})`;
const BODY = String.raw`-?${TERM}(?:[+-]${TERM})*`;
/** The shape `radToTex` prints a number in: a term chain, optionally over one denominator. */
const NUMBER = new RegExp(String.raw`^(?:(?<plain>${BODY})|-?\\dfrac\{(?<over>${BODY})\}\{(?<under>\d+)\})$`);
const ONE_TERM = new RegExp(String.raw`[+-]?(?:(\d+)\\sqrt\{(\d+)\}|\\sqrt\{(\d+)\}|(\d+))`, 'g');
const OPERATOR = /\\cdot|\\dfrac|\\sqrt|\+|(?<=[\dA-Za-z}])-/;
const NAME = /[A-Za-z]+(?:_(?:\{[^{}]*\}|[0-9A-Za-z]))?/g;
/** A quantity of the argument: a segment of two or more letters, or a subscripted symbol. */
const isQuantity = (name: string): boolean => name.replace(/_.*/, '').length >= 2 || name.includes('_');
/** A side of a quotient: a segment, its square, or a directed segment `\overline{CM}` (the share of a point on a line). */
const SIDE = String.raw`(?:\\overline\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[A-Za-z][A-Za-z_{}0-9]*(?:\^\{?2\}?)?)`;
const QUOTIENT = new RegExp(String.raw`^\\dfrac\{${SIDE}\}\{${SIDE}\}$`);
const VECTORS = /\\vec|\\overrightarrow|vmatrix|\\times/;
const SEGMENT = String.raw`[A-Z](?:_\{\d+\})?[A-Z](?:_\{\d+\})?`;
const SEGMENT_RATIO = new RegExp(String.raw`^${SEGMENT}\s*:\s*${SEGMENT}$`);
const POSITIVE_PARTS_RATIO = /^[1-9]\d*\s*:\s*[1-9]\d*$/;

/** A construction states two segment parts in a ratio; it does not ask for their quotient as a scalar. */
function statedProportion(chain: readonly string[]): boolean {
  return chain.length === 2 && SEGMENT_RATIO.test(chain[0]) && POSITIVE_PARTS_RATIO.test(chain[1]);
}

/** A row that continues a sum of the row above (`\qquad{}+8\cdot 6`) is one formula with it, not a formula of its own. */
function withContinuations(lines: readonly string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    const continued = /^\\qquad\{\}\s*[+-]/.test(line) && !line.includes('=') && joined.length > 0;
    if (continued) joined[joined.length - 1] += line.replace(/^\\qquad\{\}\s*/, '');
    else joined.push(line);
  }
  return joined;
}

/** The sides of every equality a line prints, grouped by the chain each belongs to. */
function chainsOf(line: string): string[][] {
  const flat = line.replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}|\\,|\\;/g, '');
  // A colon that labels — «B:\ 4+0−0−4 = 0» — separates chains; a colon that divides is
  // part of one, and the platform writes a quotient of two fractions that way.
  return flat.split(/,?\\(?:qquad|quad)|:\\ /).map((part) => part.split('=').map((clause) => clause.trim()));
}

type Kind = 'formula' | 'value' | 'calculation' | 'other';

/**
 * One clause is read once.
 *
 * Every reading goes through KaTeX, and the sweep prints the same `AB=4` and `\dfrac{1}{2}`
 * tens of thousands of times over; without this the reading costs six times the solving.
 */
const readings = new Map<string, Kind>();
const values = new Map<string, { value: number; signed: boolean } | null>();

/** The value a clause denotes, and whether reading it needed an absolute value ignored. */
function evaluate(clause: string): { value: number; signed: boolean } | null {
  const seen = values.get(clause);
  if (seen !== undefined) return seen;
  const read = evaluateOnce(clause);
  values.set(clause, read);
  return read;
}

function evaluateOnce(clause: string): { value: number; signed: boolean } | null {
  try {
    return { value: printedArithmetic(clause), signed: true };
  } catch {
    /* an absolute value is arithmetic too, and its sign is not what is read here */
  }
  if (!/\\left\|/.test(clause)) return null;
  const bars = clause.replace(/\\left\|/g, '\\left(').replace(/\\right\|/g, '\\right)');
  try {
    return { value: printedArithmetic(bars), signed: false };
  } catch {
    return null;
  }
}

/**
 * Is this clause a number as the solver prints one, rather than arithmetic?
 *
 * `radToTex` collects equal radicands and reduces the common denominator before it writes
 * anything, so `36−12` and `16/48` have the shape of a number and could not have come out
 * of it: they are a subtraction and a division the class is meant to carry out.
 */
function printedNumber(clause: string): boolean {
  const shape = NUMBER.exec(clause);
  if (!shape) {
    // An exact root need not flatten into Rad. Its normalized radicand is already a
    // value: asking for a decimal after sqrt(4 + 2 sqrt(2)) would discard exactness.
    // Arithmetic under the root, such as sqrt(36 - 12), remains a calculation.
    const root = /^\\sqrt\{(.+)\}$/.exec(clause);
    return Boolean(root && printedNumber(root[1]));
  }
  const body = shape.groups?.plain ?? shape.groups?.over ?? '';
  const radicands: string[] = [];
  let common = shape.groups?.under === undefined ? 0n : BigInt(shape.groups.under);
  for (const term of body.matchAll(ONE_TERM)) {
    radicands.push(term[2] ?? term[3] ?? '1');
    if (common) {
      let [a, b] = [common, BigInt(term[1] ?? term[4] ?? '1')];
      while (b) [a, b] = [b, a % b];
      common = a;
    }
  }
  return new Set(radicands).size === radicands.length && (common !== 1n) === (shape.groups?.under === undefined);
}

/** The named quantities a clause relates, the TeX commands around them left out. */
function quantities(clause: string): string[] {
  return (clause.replace(/\\[A-Za-z]+/g, ' ').match(NAME) ?? []).filter(isQuantity);
}

function kindOf(clause: string): Kind {
  const seen = readings.get(clause);
  if (seen !== undefined) return seen;
  const read = evaluate(clause);
  const kind: Kind =
    read !== null
      ? printedNumber(clause)
        ? 'value'
        : 'calculation'
      : OPERATOR.test(clause) && quantities(clause).length > 0 && !QUOTIENT.test(clause)
        ? 'formula'
        : 'other';
  readings.set(clause, kind);
  return kind;
}

interface Reading {
  derives: boolean;
  calculations: { clause: string; value: number; signed: boolean }[];
  values: number[];
}

function read(step: SolutionStep): Reading | null {
  if (step.lines.some((line) => VECTORS.test(line))) return null;
  const chains = withContinuations(step.lines)
    .flatMap(chainsOf)
    .filter((chain) => !statedProportion(chain));
  const kinds = chains.map((chain) => chain.map(kindOf));
  const calculations: Reading['calculations'] = [];
  const printed: number[] = [];
  chains.forEach((chain, at) =>
    chain.forEach((clause, i) => {
      if (kinds[at][i] === 'value') printed.push(evaluate(clause)!.value);
      if (kinds[at][i] === 'calculation') calculations.push({ clause, ...evaluate(clause)! });
    }),
  );
  // A formula is answered inside its own chain of equalities, or by another chain of the
  // step that starts where it starts — which is a substitution written on its own line.
  const answered = (at: number, i: number): boolean =>
    kinds[at].slice(i + 1).includes('value') ||
    chains.some((other, index) => index !== at && other[0] === chains[at][0] && kinds[index].includes('value'));
  const derives = kinds.some((kind, at) => kind.some((k, i) => k === 'formula' && answered(at, i)));
  return { derives, calculations, values: printed };
}

/** What one step is missing, said in words rather than as a line number. */
function missing(label: string, step: SolutionStep): string[] {
  const reading = read(step);
  if (reading === null || !reading.derives) return [];
  const where = `${label}: ${step.title} — ${step.lines.join(' | ')}`;
  if (reading.calculations.length === 0) return [`${where} [derives a value without substituting anything]`];
  // What the substitution comes out at has to be a number the step itself prints: two
  // factors written side by side once read as one longer number, and `360` and `4` printed
  // as `3604` under a root whose value was 1440.
  return reading.calculations.flatMap(({ clause, value, signed }) => {
    if (!signed) return [];
    const scale = Math.max(1, Math.abs(value));
    return reading.values.some((printed) => Math.abs(printed - value) < 1e-8 * scale)
      ? []
      : [`${where} [«${clause}» comes out at ${value}, which the step never prints]`];
  });
}

function judge(steps: { label: string; step: SolutionStep }[]): { wrong: string[]; checked: number } {
  const wrong: string[] = [];
  let checked = 0;
  for (const { label, step } of steps) {
    if (read(step)?.derives) checked += 1;
    wrong.push(...missing(label, step));
  }
  return { wrong, checked };
}

function solution(task: LibraryTask, method: SolutionMethod) {
  const result = solve(task.kind, { ...libraryInput(task).input, method });
  expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

it('accepts exact nested-root values while still requiring arithmetic under a root to finish', () => {
  for (const value of [String.raw`\sqrt{4+2\sqrt{2}}`, String.raw`\sqrt{\dfrac{3+\sqrt{2}}{2}}`]) {
    expect(kindOf(value), value).toBe('value');
  }
  for (const calculation of [String.raw`\sqrt{36-12}`, String.raw`\sqrt{\dfrac{16}{48}}`]) {
    expect(kindOf(calculation), calculation).toBe('calculation');
  }
});

it('reads a sum continued on the next row as one calculation', () => {
  const step = (lines: string[]): SolutionStep => ({ id: 'surface', title: 'Surface', lines, cues: [] });
  const formula = String.raw`S=2\cdot S_{base}+8\cdot S_{side}`;
  const sum = String.raw`S=2\cdot 8+2\cdot 8\sqrt{2}`;
  const total = String.raw`S=64+16\sqrt{2}`;
  expect(missing('continued', step([formula, sum, String.raw`\qquad{}+8\cdot 6`, total]))).toEqual([]);
  // Taken alone the first row is a different sum, and the value printed below is not its value.
  expect(missing('continued', step([formula, sum, total]))).not.toEqual([]);
});

it('reads a stated segment proportion separately from calculations in the same paragraph', () => {
  const step = (lines: string[]): SolutionStep => ({ id: 'ratio-and-radius', title: 'Radius', lines, cues: [] });
  const proportion = String.raw`AO : OH=2 : 1`;
  const formula = String.raw`OH^{2}=\dfrac19\left(BC^{2}-\dfrac{BC^{2}}4\right)`;
  const substitution = String.raw`OH^{2}=\dfrac19\left(36-\dfrac{36}{4}\right)=3`;
  const result = String.raw`OH=\sqrt{3}`;
  expect(missing('grouped', step([proportion, formula, substitution, result]))).toEqual([]);
  expect(missing('grouped', step([proportion, formula, 'OH^{2}=3', result]))).toEqual([
    expect.stringContaining('[derives a value without substituting anything]'),
  ]);
  // A scalar calculation using the same colon still needs its result, even beside the construction ratio.
  expect(missing('grouped', step([proportion, String.raw`AO=BC\cdot OH`, 'AO=4 : 2', 'AO=3']))).toEqual([
    expect.stringContaining('[«4 : 2» comes out at 2, which the step never prints]'),
  ]);
  expect(missing('grouped', step([proportion, String.raw`AO=BC\cdot OH`, 'AO=4 : 2=2']))).toEqual([]);
});

const bookSteps: { label: string; step: SolutionStep }[] = [];
// The pinned entries below are always read. Beyond them the default tier reads the first and the last entry of every
// (kind, method, body) cell of the book and pins what they cover; `DEEP=1` reads every pair and pins the coverage of the whole book.
const PINNED = ['cube-section-triangle', 'school-box-triangular-section', 'supplement1-cube-kind-a1bc1'];
const SAMPLED = new Map<string, SolutionMethod[]>();
for (const { task, method } of sampledLibraryPairs(PINNED)) SAMPLED.set(task.id, [...(SAMPLED.get(task.id) ?? []), method]);
it.each(BOOK.filter((task) => SAMPLED.has(task.id)))('$id substitutes every school formula before printing its value', (task) => {
  const steps: { label: string; step: SolutionStep }[] = [];
  const methods = SAMPLED.get(task.id)!;
  for (const method of supportedLibraryMethods(task).filter((candidate) => methods.includes(candidate))) {
    for (const step of solution(task, method).steps) steps.push({ label: `${task.id}/${method}`, step });
  }
  bookSteps.push(...steps);
  const checked = judge(steps);
  expect(checked.wrong, checked.wrong.join('\n')).toEqual([]);
});
afterAll(() => {
  const { checked } = judge(bookSteps);
  // Native corner traces contribute their side calculations and, for area questions, the area calculation.
  for (const [label, count] of Object.entries({
    'cube-section-triangle/traces': 2,
    'school-box-triangular-section/traces': 2,
    'supplement1-cube-kind-a1bc1/traces': 1,
  })) {
    expect(judge(bookSteps.filter((entry) => entry.label === label)).checked, label).toBe(count);
  }
  // Pin the parsed substitution coverage of the supported corpus, now including the geometric proofs of every activated family;
  // the angle winners ranked by the teaching objective shift it by their printed calculations, and none lacks a substitution.
  if (DEEP) expect(checked).toBe(487);
  else expect(checked).toBe(295);
});

it('substitutes into trapezoid-prism measurements for every base definition', () => {
  const original = LIBRARY.find((task) => task.id === 'school-trapezoid-prism-volume')!;
  const definitions: Record<string, string>[] = [
    { baseGiven: 'height', k: '4' },
    { baseGiven: 'leg', l: '5' },
    ...['30', '45', '60'].map((baseAngle) => ({ baseGiven: 'angle', baseAngle })),
  ];
  const steps: { label: string; step: SolutionStep }[] = [];
  for (const definition of definitions)
    for (const factor of ['1', '1+√2']) {
      const unscaled = { a: '8', b: '2', h: '6', ...definition };
      const params = Object.fromEntries(
        Object.entries(unscaled).map(([key, value]) => [
          key,
          key === 'baseGiven' || key === 'baseAngle' ? value : `(${value})*(${factor})`,
        ]),
      );
      for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
        const task: LibraryTask = {
          ...original,
          id: 'trapezoid-substitution-grid',
          kind,
          expected: undefined,
          template: { ...original.template, params },
        };
        const label = `${definition.baseGiven}/${definition.baseAngle ?? ''}/${factor}/${kind}`;
        steps.push(...solution(task, 'coordinate').steps.map((step) => ({ label, step })));
      }
    }
  const { wrong, checked } = judge(steps);
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(20);
});

/** Active angle and point-to-line families over every dimension/share of a bounded source grid. */
describe('a checked school formula over dimensions and directed shares', () => {
  const steps: { label: string; step: SolutionStep }[] = [];
  const kinds = new Set<TaskKind>();
  beforeAll(async () => {
    for (const [template, params] of [
      ['cube', { a: '4' }],
      ['cube', { a: '3√3' }],
      ['box', { a: '3', b: '4', c: '12' }],
      ['box', { a: '2', b: '3', c: '5' }],
    ] as [string, Record<string, string>][]) {
      for (const t of ['1/2', '1/3', '2']) {
        const built = sceneFromTemplate(template, params);
        if (!built.ok) throw new Error(built.error);
        const scene = addPoint(built.scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C1', t } }).scene;
        const figure = computeFigure(scene, resolveScene(scene));
        const points = toSolvePoints(figure);
        const label = `${template} ${JSON.stringify(params)} t=${t}`;
        for (const [kind, slots] of [
          ['distance-point-line', { point: ['M'], line: ['A', 'B'] }],
          ['angle-lines', { l1: ['A', 'M'], l2: ['A', 'B'] }],
        ] as [TaskKind, Record<string, string[]>][]) {
          await yieldSweep();
          const result = solve(kind, {
            scene,
            allPoints: points,
            faces: figure.faces.map((face) => face.positions),
            method: 'synthetic',
            slots: slotsToPoints(slots, points).slots,
          });
          expect(result.ok, result.ok ? label : `${label}/${kind}: ${result.error}`).toBe(true);
          if (!result.ok) throw new Error(result.error);
          kinds.add(kind);
          for (const step of result.solution.steps) steps.push({ label: `${label}/${kind}`, step });
        }
      }
    }
  }, 120_000);

  it('substitutes every derived value in both active families', () => {
    const { wrong, checked } = judge(steps);
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(checked).toBeGreaterThan(0);
    expect(kinds).toEqual(new Set(['distance-point-line', 'angle-lines']));
  });
});
