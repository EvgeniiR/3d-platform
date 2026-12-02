import { describe, expect, it } from 'vitest';
import { exactValue, lengthAnswer } from '../math/format';
import { parseExact } from '../math/parse';
import { SUPPORTED_NGONS, TEMPLATES } from '../model/templates';
import { kindsAwaitingActivation } from '../solve/kindActivation';
import { solve } from '../solve/solvers';
import { TASK_SPECS } from '../solve/types';
import { DEEP, sweepSize } from '../test/deep.testSupport';
import { LIBRARY, type LibraryTask } from './library';
import { libraryInput, sampledLibraryPairs, supportedLibraryMethods } from './libraryCorpus.testSupport';

describe('the teaching corpus covers supported questions and figures', () => {
  it('offers an authored example for every task kind and every figure template', () => {
    const kinds = new Set(LIBRARY.map((task) => task.kind));
    const figures = new Set(LIBRARY.map((task) => task.template.id));
    // A kind whose family is not activated yet is not offered to teachers; its example arrives with the activation.
    const awaiting = kindsAwaitingActivation();
    expect(TASK_SPECS.filter((spec) => !kinds.has(spec.kind) && !awaiting.includes(spec.kind)).map((spec) => spec.kind)).toEqual([]);
    // An entry with a first step of its own (the coordinate-system lesson) is not a figure a task is about.
    expect(TEMPLATES.filter((template) => !template.firstStep && !figures.has(template.id)).map((template) => template.id)).toEqual([]);
  });

  it('keeps the exact scaled trapezoid-prism volume in every method', () => {
    const task = LIBRARY.find((task) => task.id === 'school-trapezoid-prism-volume')!;
    expect(task.template.params).toEqual({ baseGiven: 'leg', a: '8', b: '2', l: '5', h: '6' });
    expect(task.methods).toEqual(['coordinate']);
    expect(task.expected).toBe('V = 120');
    // The independent 3-4-5 triangle gives base area 20 and volume 120.
    // A common exact scale multiplies volume by its cube.
    for (const scale of ['1', '2', '1/2', '1+√2']) {
      const params = Object.fromEntries(
        Object.entries(task.template.params).map(([key, value]) => [key, key === 'baseGiven' ? value : `(${value})*(${scale})`]),
      );
      const { input } = libraryInput({ ...task, template: { ...task.template, params } });
      for (const method of supportedLibraryMethods(task)) {
        const result = solve(task.kind, { ...input, method });
        expect(result.ok, `${method}/${scale}`).toBe(true);
        if (!result.ok) continue;
        expect(result.solution.answerTex).toBe(`V = ${lengthAnswer(exactValue(parseExact(`120*(${scale})^3`)))}`);
        expect(result.solution.warnings).toEqual([]);
        expect(result.solution.steps.map((step) => step.id)).toEqual([
          'coordinate-trapezoid-height',
          'polyhedron-base-area',
          'polyhedron-volume',
        ]);
        const rows = result.solution.steps.flatMap((step) => step.lines);
        expect(rows).toContain('y_{C}=y_{D}=k');
        expect(rows).toContain('S_{ABCD}=\\dfrac{AB+CD}{2}\\cdot k');
        expect(result.solution.steps[0].cues.filter((cue) => cue.kind === 'angle')).toHaveLength(2);
      }
    }
  });

  // The default tier solves the sampled section pairs (`sampledLibraryPairs`); `DEEP=1` solves every advertised one.
  it(
    'solves every advertised section pair with a distinct id on each step and an answer',
    () => {
      for (const { task, method } of sampledLibraryPairs().filter(({ task: entry }) => entry.kind === 'section'))
        if (supportedLibraryMethods(task).includes(method)) {
          const result = solve(task.kind, { ...libraryInput(task).input, method });
          expect(result.ok, `${task.id}/${method}`).toBe(true);
          if (!result.ok) continue;
          const ids = result.solution.steps.map((step) => step.id);
          expect(new Set(ids).size, `${task.id}/${method}`).toBe(ids.length);
          expect(result.solution.answerTex.length, `${task.id}/${method}`).toBeGreaterThan(0);
        }
    },
    sweepSize(240_000, 900_000),
  );

  it('includes measurement and section examples for every round solid', () => {
    for (const figure of ['cylinder', 'cone', 'sphere']) {
      const kinds = new Set(LIBRARY.filter((task) => task.template.id === figure).map((task) => task.kind));
      for (const kind of ['solid-volume', 'solid-surface-area', 'section'] as const)
        expect(kinds.has(kind), `${figure}/${kind}`).toBe(true);
    }
    for (const figure of ['prism', 'pyramid'])
      for (const n of ['8', '12']) {
        expect(
          LIBRARY.some((task) => task.template.id === figure && task.template.params.n === n && task.kind === 'solid-volume'),
          `${figure}/${n}`,
        ).toBe(true);
      }
  });

  it.each(
    sampledLibraryPairs()
      .filter(({ task, method }) => (method === 'synthetic' || method === 'volume') && supportedLibraryMethods(task).includes(method))
      .map(({ task, method }) => [task.id, method, task] as const),
  )('%s/%s places every prerequisite before its use', (_id, method, task) => {
    const { input } = libraryInput(task);
    const result = solve(task.kind, { ...input, method });
    expect(result.ok, `${task.id}/${method}`).toBe(true);
    if (!result.ok) return;
    const positions = new Map(result.solution.steps.map((step, index) => [step.id, index]));
    for (const [index, step] of result.solution.steps.entries())
      for (const prerequisite of step.dependsOn ?? []) {
        const context = `${task.id}/${method}: ${step.id} needs ${prerequisite}`;
        expect(positions.has(prerequisite), context).toBe(true);
        expect(positions.get(prerequisite), context).toBeLessThan(index);
      }
  });
});

// These elementary regular-polygon identities are independent of hull triangulation
// and of the school proof's apothem construction.
const baseFactor: Record<number, string> = {
  3: '√3/4',
  4: '1',
  6: '3√3/2',
  8: '2+2√2',
  12: '6+3√3',
};

describe('regular-solid explanations across the supported base sizes', () => {
  for (const figure of ['prism', 'pyramid'] as const)
    for (const n of SUPPORTED_NGONS) {
      it.each(
        ['3/2', '3'].flatMap((a, ai) =>
          ['2', '5'].flatMap((h, hi) =>
            ['vertex', 'center']
              // The default tier pairs each origin with half of the (side, height) pairs; `DEEP=1` takes all sixteen combinations.
              .filter((_, oi) => DEEP || (ai + hi) % 2 === oi)
              .flatMap((origin) => (['coordinate', 'synthetic'] as const).map((method) => [a, h, origin, method] as const)),
          ),
        ),
      )(`${figure} with ${n} base sides derives volume for side %s, height %s, origin %s, %s`, (a, h, origin, method) => {
        const task: LibraryTask = {
          id: 'regular-volume-grid',
          title: 'Regular solid',
          statement: 'Find the volume.',
          template: { id: figure, params: { n: String(n), a, h, origin } },
          kind: 'solid-volume',
          slots: {},
        };
        const expected = lengthAnswer(exactValue(parseExact(`(${baseFactor[n]})*(${a})^2*${h}/${figure === 'pyramid' ? 3 : 1}`)));
        const { input } = libraryInput(task);
        const result = solve(task.kind, { ...input, method });
        expect(result.ok, `${method}/${a}/${h}/${origin}: ${result.ok ? '' : result.error}`).toBe(true);
        if (!result.ok) return;
        expect(result.solution.answerTex).toBe(`V = ${expected}`);
        expect(result.solution.warnings).toEqual([]);
        expect(new Set(result.solution.steps.map((step) => step.id)).size).toBe(result.solution.steps.length);
        for (const step of result.solution.steps) {
          expect(step.note?.trim(), step.title).toBeTruthy();
          expect(step.cues.length, step.title).toBeGreaterThan(0);
        }
      });
    }
});
