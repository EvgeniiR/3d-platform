import { describe, expect, it, vi } from 'vitest';
import type { AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { answerShape } from '../solve/answerShape';
import {
  classVariantsEligibility,
  looseAnswerText,
  MIN_VARIANTS,
  solveVariant,
  variantGivens,
  variantStatementText,
  type ClassVariantsProgress,
} from './classVariants';
import { LIBRARY } from './library';
import { DEEP, sweepSize } from '../test/deep.testSupport';
import { statementText } from './statement';
import {
  generateClassVariants,
  nextClassVariants,
  variantFixture,
  coordinateFixture,
  run,
  solveAnswer,
  SAMPLE_COUNT,
  refusalOf,
  expectWholeValuesStayRational,
  ownTask,
} from './classVariants.testSupport';

/**
 * A search generates and solves a figure's variants one after the other, and a section task spends about ten seconds
 * on each in the school-proof search: a test that searches twice (determinism) or asks for eight to thirty variants runs
 * past the default minute without anything being wrong. The budget is for the cost of the search, not for a hang.
 */
const LONG = sweepSize(300_000, 900_000);
vi.setConfig({ testTimeout: LONG });

/** The generator's behaviour on chosen tasks: determinism, progress, own tasks, balance, range, editing a set. */
/** A sample across the figures and kinds: the search is deterministic and does not depend on the language. */
/** The default tier checks the first two of these; `DEEP=1` checks all of them. */
const FULL_SAMPLE = [
  'cube-distance-point-plane',
  'cube-tetra-volume',
  'school-box-diagonal-edge',
  'school-prism6-long-diagonal-section',
  'school-pyramid4-opposite-lateral-lines',
  'school-cylinder-axial-section',
  'school-cone-volume',
  'school-sphere-great-section',
  'supplement1-box-polyhedron-volume-face-centres',
  'supplement1-parallelepiped-a1d1-midpoint',
  'supplement1-prism-klm',
  'cube-plane-equation',
];

const SAMPLE = FULL_SAMPLE.slice(0, sweepSize(2, FULL_SAMPLE.length));

function paramsOf(result: Awaited<ReturnType<typeof generateClassVariants>>): Record<string, string>[] {
  expect(result.ok).toBe(true);
  return result.ok ? result.variants.map((variant) => variant.params) : [];
}

describe('determinism', () => {
  it(
    'a freshly loaded module finds the same variants',
    async () => {
      const before = new Map<string, Record<string, string>[]>();
      for (const id of SAMPLE)
        before.set(
          id,
          paramsOf(await generateClassVariants(coordinateFixture(LIBRARY.find((t) => t.id === id)!), { count: sweepSize(4, 8) })),
        );
      vi.resetModules();
      const fresh = await import('./classVariants');
      const freshLibrary = (await import('./library')).LIBRARY;
      const freshStore = await import('../app/store');
      for (const id of SAMPLE) {
        const state = freshStore.reducer(freshStore.createInitialState(), {
          type: 'load-library-task',
          task: freshLibrary.find((t) => t.id === id)!,
        });
        const active = freshStore.reducer(state, { type: 'set-solution-method', method: 'coordinate' });
        expect(paramsOf(await fresh.generateClassVariants({ ...active, legacyVariants: true }, { count: sweepSize(4, 8) })), id).toEqual(
          before.get(id),
        );
      }
    },
    LONG,
  );

  it(
    'does not depend on the interface language',
    async () => {
      for (const id of SAMPLE) {
        const task = LIBRARY.find((t) => t.id === id)!;
        setAppLocale('ru');
        const ru = paramsOf(await generateClassVariants(coordinateFixture(task), { count: sweepSize(4, 8) }));
        setAppLocale('en');
        const en = paramsOf(await generateClassVariants(coordinateFixture(task), { count: sweepSize(4, 8) }));
        setAppLocale('ru');
        expect(en, id).toEqual(ru);
      }
    },
    LONG,
  );

  it('asking for more only extends the list', async () => {
    const state = coordinateFixture(LIBRARY.find((t) => t.id === 'school-cone-volume')!);
    const few = paramsOf(await generateClassVariants(state, { count: 4 }));
    const many = paramsOf(await generateClassVariants(state, { count: 10 }));
    expect(many.slice(0, few.length)).toEqual(few);
  });
});

describe('a search in progress', () => {
  // The mechanics of a search (progress, abort, prefix) do not depend on the figure, so a cheap task serves; the deep tier keeps the original expensive one.
  const task = () =>
    DEEP
      ? variantFixture(LIBRARY.find((t) => t.id === 'school-prism12-volume')!)
      : coordinateFixture(LIBRARY.find((t) => t.id === 'school-cone-volume')!);

  it('reports monotone progress and ends on the count found', async () => {
    const events: ClassVariantsProgress[] = [];
    const result = await generateClassVariants(task(), { count: 30, onProgress: (progress) => events.push(progress) });
    expect(events.length).toBeGreaterThan(1);
    for (let index = 1; index < events.length; index += 1) {
      expect(events[index].accepted).toBeGreaterThanOrEqual(events[index - 1].accepted);
      expect(events[index].tried).toBeGreaterThanOrEqual(events[index - 1].tried);
      expect(events[index].target).toBe(30);
    }
    expect(events[0]).toEqual({ accepted: 0, target: 30, tried: 0 });
    expect(result.ok && result.variants.length).toBe(events.at(-1)!.accepted);
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    let seen = 0;
    const result = await generateClassVariants(task(), {
      count: 30,
      signal: controller.signal,
      onProgress: (progress) => {
        seen = progress.accepted;
        if (progress.accepted >= 2) controller.abort();
      },
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.code).toBe('aborted');
    expect(seen).toBeGreaterThanOrEqual(2);
    expect(!result.ok && result.found).toBeLessThan(30);
  });

  it('keeps the variants accepted before an abort, the prefix of a full search', async () => {
    const controller = new AbortController();
    const stopped = await generateClassVariants(task(), {
      count: 30,
      signal: controller.signal,
      onProgress: (progress) => {
        if (progress.accepted >= SAMPLE_COUNT) controller.abort();
      },
    });
    const full = await generateClassVariants(task(), { count: 30 });
    expect(stopped.ok).toBe(false);
    if (stopped.ok || !full.ok) throw new Error('unexpected outcome');
    expect(stopped.variants).toHaveLength(stopped.found);
    expect(stopped.found).toBeGreaterThanOrEqual(SAMPLE_COUNT);
    expect(stopped.variants!.map((variant) => variant.params)).toEqual(
      full.variants.slice(0, stopped.found).map((variant) => variant.params),
    );
    // Two searches of thirty variants: about five seconds alone, which is the default limit, so a loaded machine needs room.
  });

  it('does not start when it is aborted already', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await generateClassVariants(task(), { count: 30, signal: controller.signal });
    expect(!result.ok && result.code).toBe('aborted');
    expect(!result.ok && result.found).toBe(0);
  });
});

describe("a teacher's own task", () => {
  it('gets variants whose statement says the new numbers', async () => {
    const state = ownTask();
    expect(state.provenance.libraryTaskId).toBeNull();
    expect(state.statement.mode).toBe('scene');
    const eligibility = classVariantsEligibility(state);
    expect(eligibility.ok).toBe(true);
    const result = await generateClassVariants(state, { count: 6 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants).toHaveLength(6);
    const original = statementText(state);
    for (const variant of result.variants) {
      expect(variantStatementText(variant)).not.toBe(original);
      const outcome = solveAnswer(variant.task, 'coordinate');
      expect(outcome.ok && outcome.answerTex).toBe(variant.answerTex);
      expect(solveVariant(variant)?.answerTex).toBe(variant.answerTex);
      expect(variantGivens(variant).length).toBeGreaterThan(0);
    }
  });

  it('keeps the quantity of the document: the answer of a variant carries the unit', async () => {
    const state = run(ownTask(), { type: 'set-scale', scale: { kind: 'unit', unit: 'cm' } });
    const result = await generateClassVariants(state, { count: 4 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants.every((variant) => variant.answerTex.includes('cm') || variant.answerTex.includes('см'))).toBe(true);
    expect(variantGivens(result.variants[0])[0].text).toMatch(/cm|см/);
  });

  it('refuses a statement typed as plain text', async () => {
    const state = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(state.statement.mode).toBe('plain');
    expect(await refusalOf(state)).toBe('plain-statement');
  });

  it('refuses a point set by literal coordinates', async () => {
    const state = run(ownTask(), { type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '1', z: '1' }, name: 'P' });
    expect(state.scene.points.some((point) => point.def.kind === 'coords' && point.role === 'aux')).toBe(true);
    expect(await refusalOf(state)).toBe('literal-points');
  });

  it('follows a point built relative to the figure', async () => {
    const state = run(ownTask(), { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, name: 'P' });
    expect(await refusalOf(state)).toBeNull();
  });

  it('takes a document whose negative coordinates were rewritten with the plain minus sign', () => {
    // The template writes −3, a document that went through a draft, a file or a link holds -3: the same figure.
    const state = variantFixture(LIBRARY.find((task) => task.id === 'pyramid4-volume')!);
    expect(JSON.stringify(state.scene.points)).toContain('\u2212');
    const plain = {
      ...state,
      scene: {
        ...state.scene,
        points: state.scene.points.map((point) =>
          point.def.kind === 'coords'
            ? {
                ...point,
                def: { ...point.def, x: point.def.x.replace('−', '-'), y: point.def.y.replace('−', '-'), z: point.def.z.replace('−', '-') },
              }
            : point,
        ),
      },
    };
    expect(plain.scene.points.some((point) => point.def.kind === 'coords' && point.def.x.includes('-'))).toBe(true);
    expect(JSON.stringify(plain.scene.points)).not.toContain('−');
    expect(classVariantsEligibility(plain).ok).toBe(true);
  });

  it('refuses a vertex the teacher retyped', async () => {
    const base = ownTask();
    const vertex = base.scene.points.find((point) => point.name === 'B')!;
    const state = run(base, { type: 'set-point-coord', id: vertex.id, axis: 'x', value: '5' });
    expect(state.scene.points.find((point) => point.id === vertex.id)!.def).not.toEqual(vertex.def);
    expect(await refusalOf(state)).toBe('literal-points');
  });

  it("refuses a figure with no length, and a figure that is no template's", async () => {
    expect(await refusalOf(run(ownTask(), { type: 'set-template', id: 'empty' }))).toBe('no-length');
    const base = ownTask();
    expect(await refusalOf(run(base, { type: 'load-scene', scene: { ...base.scene, template: null } }))).toBe('no-template');
  });

  it('warns about digits typed into the statement, and only then', () => {
    const state = ownTask();
    const plain = classVariantsEligibility(state);
    expect(plain.ok && plain.manualNumbers).toBe(false);
    if (state.statement.mode !== 'scene') throw new Error('scene statement expected');
    const typed: AppState = {
      ...state,
      statement: { ...state.statement, nodes: [...state.statement.nodes, { id: 'typed', kind: 'text', text: ' Угол равен 30°.' }] },
    };
    const warned = classVariantsEligibility(typed);
    expect(warned.ok && warned.manualNumbers).toBe(true);
  });
});

describe('balance of the answers', () => {
  const fineOf = (variant: { answerTex: string; answerText?: string }) => answerShape(variant.answerTex, variant.answerText).fine;

  it('gives a task with a whole answer whole answers only, though a fraction is the same merged class', async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'pyramid4-volume')!);
    const original = solveAnswer(task, task.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    expect(answerShape(original.answerTex).fine).toBe('integer');
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok, result.ok ? '' : `refused by ${result.code}`).toBe(true);
    if (!result.ok) return;
    expect(result.variants.length).toBeGreaterThanOrEqual(SAMPLE_COUNT);
    expect(result.variants.length).toBeLessThanOrEqual(result.requested);
    expect(new Set(result.variants.map(fineOf))).toEqual(new Set(['integer']));
  });

  it('prefers fraction answers and uses other equally hard answers to fill the requested count', async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.variants.length).toBeGreaterThanOrEqual(SAMPLE_COUNT);
    expect(result.variants.length).toBeLessThan(30);
    const firstOther = result.variants.findIndex((variant) => variant.balance === 'loose');
    expect(firstOther).toBeGreaterThanOrEqual(1);
    expect(result.variants.slice(0, firstOther).every((variant) => fineOf(variant) === 'fraction')).toBe(true);
    expect(result.variants.slice(firstOther).every((variant) => variant.balance === 'loose')).toBe(true);
  });

  it("retains other answer forms after the original's own form and explains their difference", async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const original = solveAnswer(task, task.solutionMethod);
    if (!original.ok) throw new Error(original.error);
    const result = await generateClassVariants(task, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const own = answerShape(original.answerTex).fine;
    const classes = result.variants.map(fineOf);
    expect(result.variants.length).toBeGreaterThanOrEqual(SAMPLE_COUNT);
    expect(classes.filter((fine) => fine === own).length).toBeLessThan(SAMPLE_COUNT);
    expect(new Set(classes).size).toBeGreaterThan(1);
    // The flag says which are which: strict ones are of the original's own class, loose ones only of the merged class.
    expect(result.variants.map((variant) => variant.balance === 'strict')).toEqual(classes.map((fine) => fine === own));
    expect(result.variants.some((variant) => variant.balance === 'loose')).toBe(true);
    // A loose variant says in words what differs: its answer's class and the original's.
    for (const variant of result.variants.filter((candidate) => candidate.balance === 'loose')) {
      expect(variant.answerFine.variant).not.toBe(variant.answerFine.original);
      expect(looseAnswerText(variant), JSON.stringify(variant.answerFine)).toMatch(/^ответ — .+, в исходной задаче — .+$/);
      setAppLocale('en');
      expect(looseAnswerText(variant)).toMatch(/^the answer is .+, in the original problem .+$/);
      setAppLocale('ru');
    }
    expect(looseAnswerText({ answerFine: { variant: 'ratio', original: 'pi' } })).toBe('другой вид ответа');
  });

  it('keeps the preferred answer form and completed prefixes for small requested counts', async () => {
    // A fraction answer: strict variants are plentiful. Whatever the count, the set is strict alone and a front of the longer one.
    const task = variantFixture(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!);
    const two = await generateClassVariants(task, { count: 2 });
    const three = await generateClassVariants(task, { count: 3 });
    const six = await generateClassVariants(task, { count: 6 });
    if (!two.ok || !three.ok || !six.ok) throw new Error('no variants');
    expect(two.variants.every((variant) => variant.balance === 'strict')).toBe(true);
    expect(three.variants.map((variant) => variant.params)).toEqual(six.variants.slice(0, 3).map((variant) => variant.params));
    expect(two.variants.map((variant) => variant.params)).toEqual(six.variants.slice(0, 2).map((variant) => variant.params));
  });

  it('keeps completed prefixes when the requested count reaches other eligible answer forms', async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const full = await generateClassVariants(task, { count: 4 });
    if (!full.ok) throw new Error('no variants');
    for (const count of [2, 3]) {
      const result = await generateClassVariants(task, { count });
      if (!result.ok) throw new Error('no variants');
      expect(result.variants.map((variant) => variant.params)).toEqual(full.variants.slice(0, count).map((variant) => variant.params));
    }
    const firstOther = full.variants.findIndex((variant) => variant.balance === 'loose');
    if (firstOther >= 0) expect(full.variants.slice(firstOther).every((variant) => variant.balance === 'loose')).toBe(true);
  });

  it('marks every variant of a set of one kind strict', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'pyramid4-volume')!), { count: 12 });
    expect(result.ok && result.variants.every((variant) => variant.balance === 'strict')).toBe(true);
  });

  it('numbers the variants from 1 in the order of acceptance, whichever are dropped', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'cube-tetra-volume')!), { count: 30 });
    expect(result.ok && result.variants.map((variant) => variant.number)).toEqual(
      result.ok ? result.variants.map((_, index) => index + 1) : [],
    );
  });
});

describe('the range of the lengths', () => {
  it('lets a figure with one stated length take any whole edge from 2 to 30', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'cube-plane-equation')!), { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const edges = result.variants.map((variant) => Number(variant.params.a));
    expect(edges.every((edge) => Number.isInteger(edge) && edge >= 2 && edge <= 30)).toBe(true);
    expect(Math.max(...edges)).toBeGreaterThan(10);
    // Nearest to the original first.
    expect(Math.abs(Math.log(edges[0] / 4))).toBeLessThanOrEqual(Math.abs(Math.log(edges.at(-1)! / 4)));
  });

  it('lets two lengths that were written with the same number part', async () => {
    const task = LIBRARY.find((t) => t.id === 'school-pyramid3-base-dihedral')!;
    expect(task.template.params.a).toBe(task.template.params.h);
    const result = await generateClassVariants(variantFixture(task), { count: 8 });
    expect(result.ok && result.variants.some((variant) => variant.params.a !== variant.params.h)).toBe(true);
  });
});

/** The tasks of the audit whose original sides are a Pythagorean set, so that nearly every other length turns a whole side into a root. */
const PYTHAGOREAN = [
  'school-box-altitude-space-triangle',
  'school-prism3-skew-diagonals-angle',
  'school-prism3-oblique-plane-distance',
  'school-prism3-triangle-two-top-vertices',
  'school-prism3-quarter-edge',
  'school-prism6-triangle-altitude',
  'school-pyramid6-centre-side-face',
  'school-box-triangular-section',
  'school-box-distance-intercepts',
  'school-prism3-point-face-diagonal',
];

/** Their search for eight variants takes 20 to 55 seconds, so the default tier leaves them to `DEEP=1`; the other eight stand for the rule. */
const SLOW_PYTHAGOREAN = new Set(['school-prism3-skew-diagonals-angle', 'school-box-triangular-section']);

let wholeChecked = 0;
describe('the difficulty of the solution, not only of the answer', () => {
  it.each(PYTHAGOREAN.filter((id) => DEEP || !SLOW_PYTHAGOREAN.has(id)))(
    '%s keeps its whole intermediate values whole in every variant',
    async (id) => {
      const task = LIBRARY.find((t) => t.id === id)!;
      const state = variantFixture(task);
      const original = solveAnswer(state, state.solutionMethod);
      if (!original.ok) throw new Error(original.error);
      // The default tier asks for 8 variants of each task (a section task costs seconds per variant); `DEEP=1` asks for 30.
      const result = await generateClassVariants(state, { count: sweepSize(8, 30) });
      const variants = result.ok ? result.variants : (result.variants ?? []);
      let checked = 0;
      for (const variant of variants) {
        const outcome = solveAnswer(variant.task, state.solutionMethod);
        if (!outcome.ok) throw new Error(outcome.error);
        checked += expectWholeValuesStayRational(original.stepLines, outcome.stepLines, `${id} ${JSON.stringify(variant.lengths)}`);
      }
      wholeChecked += checked;
    },
  );

  // A proof that prints no whole value on a line compares nothing; the sweep as a whole must still have compared some.
  it('compares whole values somewhere in the sweep', () => {
    expect(wholeChecked).toBeGreaterThan(0);
  });

  it('gives a box a whole space diagonal in every variant', async () => {
    const state = variantFixture(LIBRARY.find((t) => t.id === 'school-box-diagonal-edge')!);
    const result = await generateClassVariants(state, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const sides = result.variants.map((variant) => ['a', 'b', 'c'].map((key) => Number(variant.params[key])));
    for (const [a, b, c] of sides) expect(Number.isInteger(Math.sqrt(a * a + b * b + c * c)), `${a}, ${b}, ${c}`).toBe(true);
  });

  it('looks beyond the first sweep for a figure with several lengths, and only then', async () => {
    const state = variantFixture(LIBRARY.find((t) => t.id === 'school-box-diagonal-edge')!);
    const result = await generateClassVariants(state, { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.secondSweepTried).toBeGreaterThan(0);
    // Whole numbers go up to 20 in the first sweep and to 30 in the second.
    expect(Math.max(...result.variants.map((variant) => Number(variant.params.c)))).toBeGreaterThan(20);
    // A figure whose first sweep covers the requested number does not search again.
    const cone = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'school-cone-volume')!), { count: 4 });
    expect(cone.stats.secondSweepTried).toBe(0);
    // The sequence is one: a smaller count takes the front of it.
    const few = await generateClassVariants(state, { count: 6 });
    const params = (r: typeof few) => (r.ok ? r.variants : (r.variants ?? [])).map((variant) => variant.params);
    expect(params(result).slice(0, params(few).length)).toEqual(params(few));
  });

  it('does not search a second time for a figure with one stated length', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'cube-distance-point-plane')!), { count: 30 });
    expect(result.stats.secondSweepTried).toBe(0);
  });

  it('shows how much of the solutions it looked at', async () => {
    let compared = 0;
    let skipped = 0;
    // The two cubes print no whole value to compare, so the box whose diagonal is whole joins the default sample.
    for (const id of new Set([...SAMPLE, 'school-box-diagonal-edge'])) {
      // The box needs a wider search to find its few variants with a whole space diagonal.
      const count = id === 'school-box-diagonal-edge' ? 30 : sweepSize(4, 8);
      const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === id)!), { count });
      compared += result.stats.stepValuesCompared;
      skipped += result.stats.stepValuesSkipped;
    }
    expect(compared).toBeGreaterThan(0);
    // Lines it cannot align or read are counted, never judged: they stay a small part of what is looked at.
    expect(skipped / (compared + skipped)).toBeLessThan(0.3);
    // The altitude of the box's space triangle prints whole sides, which the gate holds the variants to.
    const diagonal = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'school-box-altitude-space-triangle')!), {
      count: 30,
    });
    expect(diagonal.stats.rejectedByStepGate).toBeGreaterThan(0);
  });
});

describe('the lengths of the figure keep their aspect', () => {
  it('lets no two lengths of a box 3 × 4 × 12 drift further than 6 : 1', async () => {
    // The aspect is a property of the generator, read here on the cheapest task of this figure.
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'school-box-diagonal-edge')!), {
      count: 30,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const variant of result.variants) {
      const sides = ['a', 'b', 'c'].map((key) => Number(variant.params[key]));
      expect(Math.max(...sides) / Math.min(...sides), JSON.stringify(variant.lengths)).toBeLessThanOrEqual(6 + 1e-9);
    }
  });

  it('keeps the original ratio of a pair when it is above 6 already', async () => {
    const state = run(
      ownTask(),
      { type: 'set-template-param', key: 'a', value: '2' },
      { type: 'set-template-param', key: 'c', value: '14' },
    );
    const result = await generateClassVariants(state, { count: 8 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const variant of result.variants) {
      const a = Number(variant.params.a);
      const c = Number(variant.params.c);
      expect(c / a, JSON.stringify(variant.lengths)).toBeLessThanOrEqual(7 + 1e-9);
    }
  });
});

describe('too few variants', () => {
  it('carries the variants that were found when there is one, with their numbers and answers', async () => {
    // A sphere of radius 1 has one variant: a whole multiple of π needs a radius no longer than one more digit.
    const sphere = LIBRARY.find((t) => t.id === 'sphere-volume')!;
    const unit = { ...sphere, template: { ...sphere.template, params: { ...sphere.template.params, r: '1' } } };
    const result = await generateClassVariants(variantFixture(unit), { count: 30 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('too-few');
    expect(result.variants).toBeDefined();
    expect(result.variants!.length).toBe(result.found);
    expect(result.found).toBe(1);
    expect(result.found).toBeLessThan(MIN_VARIANTS);
    expect(result.variants!.map((variant) => variant.number)).toEqual(result.variants!.map((_, index) => index + 1));
    for (const variant of result.variants!) expect(variant.answerTex).not.toBe('');
  });

  it('carries an empty list when nothing was found', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'pyramid-lateral-edge-angle')!), { count: 30 });
    expect(!result.ok && result.code).toBe('too-few');
    expect(!result.ok && result.variants).toEqual([]);
  });

  it('is a result, not a refusal, from two variants: fewer than asked for, with the count that was asked', async () => {
    const result = await generateClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'cone-surface-area')!), { count: 30 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.requested).toBe(30);
    expect(result.variants.length).toBeGreaterThanOrEqual(MIN_VARIANTS);
    expect(result.variants.length).toBeLessThan(30);
  });
});

describe('editing a set', () => {
  const cone = () => variantFixture(LIBRARY.find((t) => t.id === 'school-cone-volume')!);
  const paramsOf = (variants: { params: Record<string, string> }[]) => variants.map((variant) => variant.params);

  it('continues the same sequence without the variants excluded', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    const next = await nextClassVariants(cone(), { count: 3, setSize: 12, exclude: paramsOf(full.variants.slice(0, 3)) });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(paramsOf(next.variants)).toEqual(paramsOf(full.variants.slice(3, 6)));
    expect(next.variants.map((variant) => variant.number)).toEqual([1, 2, 3]);
    expect(next.exhausted).toBe(false);
  });

  it('replaces one variant by the next of the sequence', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    // The set holds the first five (the teacher removed none of them but asks for a replacement of the second):
    // the replacement is the sixth, never the second again, since the removed one stays excluded.
    const held = full.variants.slice(0, 5);
    const next = await nextClassVariants(cone(), { count: 1, setSize: 12, exclude: paramsOf(held) });
    expect(next.ok && paramsOf(next.variants)).toEqual([full.variants[5].params]);
    const again = await nextClassVariants(cone(), { count: 1, setSize: 12, exclude: paramsOf([...held, full.variants[5]]) });
    expect(again.ok && paramsOf(again.variants)).toEqual([full.variants[6].params]);
  });

  it('excludes nothing by default: the front of the sequence', async () => {
    const full = await generateClassVariants(cone(), { count: 6 });
    const next = await nextClassVariants(cone(), { count: 6, setSize: 6, exclude: [] });
    expect(full.ok && next.ok && paramsOf(next.variants)).toEqual(full.ok ? paramsOf(full.variants) : []);
  });

  it('continues the preference order after excluding a variant from a mixed set', async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const full = await generateClassVariants(task, { count: 30 });
    if (!full.ok) throw new Error('no variants');
    const next = await nextClassVariants(task, { count: 1, setSize: 30, exclude: paramsOf(full.variants.slice(0, 1)) });
    expect(next.ok && paramsOf(next.variants)).toEqual([full.variants[1].params]);
  });

  it('returns what is left, and says the candidates ran out', async () => {
    const full = await generateClassVariants(cone(), { count: 200 });
    if (!full.ok) throw new Error('no variants');
    const held = full.variants.slice(0, full.variants.length - 2);
    const next = await nextClassVariants(cone(), { count: 10, setSize: 200, exclude: paramsOf(held) });
    expect(next.ok && next.exhausted).toBe(true);
    expect(next.ok && paramsOf(next.variants)).toEqual(paramsOf(full.variants.slice(-2)));
  });

  it('does not give the answer of a variant the teacher holds to another one', async () => {
    const full = await generateClassVariants(cone(), { count: 12 });
    if (!full.ok) throw new Error('no variants');
    const taken = full.variants[0];
    const next = await nextClassVariants(cone(), { count: 12, setSize: 12, exclude: [taken.params] });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.variants.map((variant) => variant.answerTex)).not.toContain(taken.answerTex);
  });

  it('continues the same preference order when filling an existing set', async () => {
    const task = variantFixture(LIBRARY.find((t) => t.id === 'school-pyramid4-apothem-distance')!);
    const full = await generateClassVariants(task, { count: 6 });
    if (!full.ok) throw new Error('no variants');
    const one = await nextClassVariants(task, { count: 1, setSize: 6, exclude: paramsOf(full.variants.slice(0, 2)) });
    expect(one.ok && paramsOf(one.variants)).toEqual([full.variants[2].params]);
  });

  it('refuses a task that cannot have variants, with the code of the checks', async () => {
    const result = await nextClassVariants(variantFixture(LIBRARY.find((t) => t.id === 'cube-diagonals-perpendicular')!), {
      count: 1,
      setSize: 4,
      exclude: [],
    });
    expect(!result.ok && result.code).toBe('scale-only');
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await nextClassVariants(cone(), { count: 3, setSize: 3, exclude: [], signal: controller.signal });
    expect(!result.ok && result.code).toBe('aborted');
  });
});
