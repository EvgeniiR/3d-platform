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
import { describe, expect, it } from 'vitest';
import { addPoint, resolveScene, sceneFromTemplate } from '../model/scene';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { givenPlanes } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { getTaskSpec, type SolutionMethod, type SolutionStep, type TaskKind } from './types';
import { slotIds } from './types';

const TERM = String.raw`(?:\d+|\\sqrt\{\d+\}|\d+\\sqrt\{\d+\})`;
const BODY = String.raw`-?${TERM}(?:[+-]${TERM})*`;
/** The shape `radToTex` prints a number in: a term chain, optionally over one denominator. */
const NUMBER = new RegExp(String.raw`^(?:(?<plain>${BODY})|-?\\dfrac\{(?<over>${BODY})\}\{(?<under>\d+)\})$`);
const ONE_TERM = new RegExp(String.raw`[+-]?(?:(\d+)\\sqrt\{(\d+)\}|\\sqrt\{(\d+)\}|(\d+))`, 'g');
const OPERATOR = /\\cdot|\\dfrac|\\sqrt|\+|(?<=[\dA-Za-z}])-/;
const NAME = /[A-Za-z]+(?:_(?:\{[^{}]*\}|[0-9A-Za-z]))?/g;
/** A quantity of the argument: a segment of two or more letters, or a subscripted symbol. */
const isQuantity = (name: string): boolean => name.replace(/_.*/, '').length >= 2 || name.includes('_');
const SIDE = String.raw`[A-Za-z][A-Za-z_{}0-9]*(?:\^\{?2\}?)?`;
const QUOTIENT = new RegExp(String.raw`^\\dfrac\{${SIDE}\}\{${SIDE}\}$`);
const VECTORS = /\\vec|\\overrightarrow|vmatrix|\\times/;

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
  } catch { /* an absolute value is arithmetic too, and its sign is not what is read here */ }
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
  return new Set(radicands).size === radicands.length && common !== 1n === (shape.groups?.under === undefined);
}

/** The named quantities a clause relates, the TeX commands around them left out. */
function quantities(clause: string): string[] {
  return (clause.replace(/\\[A-Za-z]+/g, ' ').match(NAME) ?? []).filter(isQuantity);
}

function kindOf(clause: string): Kind {
  const seen = readings.get(clause);
  if (seen !== undefined) return seen;
  const read = evaluate(clause);
  const kind: Kind = read !== null
    ? (printedNumber(clause) ? 'value' : 'calculation')
    : OPERATOR.test(clause) && quantities(clause).length > 0 && !QUOTIENT.test(clause) ? 'formula' : 'other';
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
  const chains = step.lines.flatMap(chainsOf);
  const kinds = chains.map((chain) => chain.map(kindOf));
  const calculations: Reading['calculations'] = [];
  const printed: number[] = [];
  chains.forEach((chain, at) => chain.forEach((clause, i) => {
    if (kinds[at][i] === 'value') printed.push(evaluate(clause)!.value);
    if (kinds[at][i] === 'calculation') calculations.push({ clause, ...evaluate(clause)! });
  }));
  // A formula is answered inside its own chain of equalities, or by another chain of the
  // step that starts where it starts — which is a substitution written on its own line.
  const answered = (at: number, i: number): boolean => kinds[at].slice(i + 1).includes('value')
    || chains.some((other, index) => index !== at && other[0] === chains[at][0] && kinds[index].includes('value'));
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
      ? [] : [`${where} [«${clause}» comes out at ${value}, which the step never prints]`];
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
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const scene = loaded.loaded.scene;
  const resolved = resolveScene(scene);
  const figure = computeFigure(scene, resolved);
  const points = toSolvePoints(figure);
  const { slots, planes } = slotsToPoints(loaded.loaded.slots, points);
  const targets: Record<string, string> = {};
  for (const slot of getTaskSpec(task.kind).slots) {
    if (slot.target && slotIds(loaded.loaded.slots[slot.key])[0]) targets[task.kind] = slotIds(loaded.loaded.slots[slot.key])[0];
  }
  const result = solve(task.kind, {
    slots,
    planes: givenPlanes(planes),
    allPoints: points,
    scene,
    method,
    targets,
    faces: figure.faces.map((face) => face.positions),
    bodies: resolveBodies(scene, resolved)
      .flatMap((body) => (body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [])),
    polyhedra: polyhedronSolveInputs(scene, resolvePolyhedra(scene, resolved)),
  });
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

it('substitutes into every school formula of the task book before printing its value', () => {
  const steps: { label: string; step: SolutionStep }[] = [];
  for (const task of LIBRARY) {
    for (const method of task.methods ?? ['coordinate']) {
      for (const step of solution(task, method).steps) steps.push({ label: `${task.id}/${method}`, step });
    }
  }
  const { wrong, checked } = judge(steps);
  expect(wrong.slice(0, 5)).toEqual([]);
  // The reading has to reach a large part of the task book, or the property above passes
  // by finding nothing that derives anything.
  expect(checked).toBeGreaterThan(200);
}, 60000);

it('substitutes into trapezoid-prism measurements for every base definition', () => {
  const original = LIBRARY.find(task => task.id === 'school-trapezoid-prism-volume')!;
  const definitions: Record<string, string>[] = [
    { baseGiven: 'height', k: '4' }, { baseGiven: 'leg', l: '5' },
    ...['30', '45', '60'].map(baseAngle => ({ baseGiven: 'angle', baseAngle })),
  ];
  const steps: { label: string; step: SolutionStep }[] = [];
  for (const definition of definitions) for (const factor of ['1', '1+√2']) {
    const unscaled = { a: '8', b: '2', h: '6', ...definition };
    const params = Object.fromEntries(Object.entries(unscaled).map(([key, value]) => [key,
      key === 'baseGiven' || key === 'baseAngle' ? value : `(${value})*(${factor})`]));
    for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
      const task: LibraryTask = { ...original, id: 'trapezoid-substitution-grid', kind, expected: undefined,
        template: { ...original.template, params } };
      const label = `${definition.baseGiven}/${definition.baseAngle ?? ''}/${factor}/${kind}`;
      steps.push(...solution(task, 'synthetic').steps.map(step => ({ label, step })));
    }
  }
  const { wrong, checked } = judge(steps);
  expect(wrong).toEqual([]);
  expect(checked).toBeGreaterThan(20);
}, 30_000);

/**
 * The same property over a grid of figures, dimensions and constructed points.
 *
 * The defect lives in the values a formula is given, not in any one task: a generator that
 * substitutes for a cube of edge 4 and gives up on a radical edge would pass a task book
 * that happens to hold only the first. The grid sweeps the shared scale through an integer
 * and a radical multiple, and the directed share of the constructed point through the
 * midpoint, an inner point and a point beyond the far end — which is also what separates the
 * median of a triangle from the general segment to a point of a line.
 *
 * Dimensions are kept to the ones whose lengths come out exactly, which is the regime the
 * task book and a teacher's own figures live in. Heron's formula over a triangle whose sides
 * multiply into a root that does not come out prints no pair of factors — there is no exact
 * pair to print — and the grid does not ask it to.
 */
describe('a school formula over a grid of figures', () => {
  const steps: { label: string; step: SolutionStep }[] = [];
  const titles = new Set<string>();
  for (const [template, params] of [
    ['cube', { a: '4' }],
    ['cube', { a: '3√3' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['box', { a: '2', b: '3', c: '5' }],
  ] as [string, Record<string, string>][]) {
    for (const t of ['1/2', '1/3', '2']) {
      const built = sceneFromTemplate(template, params);
      if (!built.ok) throw new Error(built.error);
      // Two points divided from one vertex in the same share, so that the sweep reaches
      // the similarity of triangles as well as the median and the segment to a point.
      const first = addPoint(built.scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C1', t } }).scene;
      const scene = addPoint(first, { name: 'N', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } }).scene;
      const resolved = resolveScene(scene);
      const figure = computeFigure(scene, resolved);
      const points = toSolvePoints(figure);
      const ids = points.map((point) => point.id);
      const base = {
        allPoints: points, scene, targets: {}, method: 'synthetic' as const,
        faces: figure.faces.map((face) => face.positions), bodies: [],
      };
      const label = `${template} ${JSON.stringify(params)} t=${t}`;
      const ask = (kind: TaskKind, slots: Record<string, string[]>): void => {
        const result = solve(kind, { ...base, slots: slotsToPoints(slots, points).slots });
        if (!result.ok) return;
        for (const step of result.solution.steps) {
          steps.push({ label, step });
          titles.add(step.title.replace(/\s*—?\s*[A-ZА-Я][₀-₉]?[A-ZА-Я₀-₉]*$/u, '').trim());
        }
      };
      const pairs: string[][] = [];
      for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) {
        pairs.push([ids[i], ids[j]]);
        for (let k = j + 1; k < ids.length; k += 1) ask('triangle-area', { tri: [ids[i], ids[j], ids[k]] });
      }
      // Every first line against a fan of second ones through one vertex, rather than
      // against every other pair: the angle does not depend on which line is named first,
      // and a fan already reaches each branch the angle can take while the full square of
      // pairs only repeats them at several times the cost.
      const fan = pairs.filter((pair) => pair[0] === ids[0]);
      for (const line of pairs) {
        for (const point of ids) ask('distance-point-line', { point: [point], line });
        for (const second of fan) ask('angle-lines', { l1: line, l2: second });
      }
    }
  }

  it('substitutes whatever the quantities come out at', () => {
    const { wrong, checked } = judge(steps);
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(checked).toBeGreaterThan(1000);
  }, 300000);

  it('reaches the school theorems whose formulas the sweep is about', () => {
    // Not a list the property is checked against — a guard that the grid is not degenerate.
    for (const theorem of [
      'Теорема косинусов в треугольнике', 'Теорема о медиане', 'через теорему косинусов',
      'Высота равнобедренного треугольника', 'по формуле Герона', 'Теорема Пифагора',
      'Подобие треугольников', 'Положение основания высоты',
    ]) {
      expect([...titles].some((title) => title.includes(theorem)), `${theorem} is never reached`).toBe(true);
    }
  });
});
