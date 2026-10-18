import { describe, expect, it } from 'vitest';
import { exactValue, lengthAnswer } from '../math/format';
import { parseExact } from '../math/parse';
import { SUPPORTED_NGONS, TEMPLATES } from '../model/templates';
import { kindsAwaitingActivation } from '../solve/kindActivation';
import { solve } from '../solve/solvers';
import { TASK_SPECS } from '../solve/types';
import { LIBRARY, type LibraryTask } from './library';
import { libraryInput, supportedLibraryMethods } from './libraryCorpus.testSupport';

describe('the teaching corpus covers supported questions and figures', () => {
  it('offers an authored example for every task kind and every figure template', () => {
    const kinds = new Set(LIBRARY.map((task) => task.kind));
    const figures = new Set(LIBRARY.map((task) => task.template.id));
    // A kind whose family is not activated yet is not offered to teachers; its example arrives with the activation.
    const awaiting = kindsAwaitingActivation();
    expect(TASK_SPECS.filter((spec) => !kinds.has(spec.kind) && !awaiting.includes(spec.kind)).map((spec) => spec.kind)).toEqual([]);
    expect(TEMPLATES.filter((template) => !figures.has(template.id)).map((template) => template.id)).toEqual([]);
  });

  it('keeps the exact scaled trapezoid-prism volume in every method', () => {
    const task = LIBRARY.find((task) => task.id === 'school-trapezoid-prism-volume')!;
    expect(task.template.params).toEqual({ baseGiven: 'leg', a: '8', b: '2', l: '5', h: '6' });
    expect(task.methods).toEqual(['synthetic', 'coordinate']);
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
      }
    }
  });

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

  it('places every explicit school-proof prerequisite before its use throughout the library', () => {
    for (const task of LIBRARY)
      for (const method of supportedLibraryMethods(task)) {
        if (method !== 'synthetic' && method !== 'volume') continue;
        const { input } = libraryInput(task);
        const result = solve(task.kind, { ...input, method });
        expect(result.ok, `${task.id}/${method}`).toBe(true);
        if (!result.ok) continue;
        const positions = new Map(result.solution.steps.map((step, index) => [step.id, index]));
        for (const [index, step] of result.solution.steps.entries())
          for (const prerequisite of step.dependsOn ?? []) {
            const context = `${task.id}/${method}: ${step.id} needs ${prerequisite}`;
            expect(positions.has(prerequisite), context).toBe(true);
            expect(positions.get(prerequisite), context).toBeLessThan(index);
          }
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
      it(`${figure} with ${n} base sides derives its volume across side lengths, heights and origins`, () => {
        for (const a of ['3/2', '3'])
          for (const h of ['2', '5'])
            for (const origin of ['vertex', 'center']) {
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
              for (const method of ['coordinate', 'synthetic'] as const) {
                const result = solve(task.kind, { ...input, method });
                expect(result.ok, `${method}/${a}/${h}/${origin}: ${result.ok ? '' : result.error}`).toBe(true);
                if (!result.ok) continue;
                expect(result.solution.answerTex).toBe(`V = ${expected}`);
                expect(result.solution.warnings).toEqual([]);
                expect(new Set(result.solution.steps.map((step) => step.id)).size).toBe(result.solution.steps.length);
                for (const step of result.solution.steps) {
                  expect(step.note?.trim(), step.title).toBeTruthy();
                  expect(step.cues.length, step.title).toBeGreaterThan(0);
                }
              }
            }
      });
    }
});
