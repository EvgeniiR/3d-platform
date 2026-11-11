import { sweepSize } from '../test/deep.testSupport';
import { yieldSweep } from '../test/sweep';
import { describe, expect, it, vi } from 'vitest';
import { reducer, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { radToPlain } from '../math/format';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/resolveScene';
import type { SceneBody } from '../model/types';
import {
  checkTeacherVariant,
  classVariantFromParams,
  classVariantsBasis,
  classVariantsEligibility,
  classVariantsLengths,
  teacherVariantWarningParts,
  teacherVariantWarningText,
  variantGivens,
  variantStatementText,
} from './classVariants';
import { LIBRARY } from './library';
import { generateClassVariants, variantFixture, run, ownTask } from './classVariants.testSupport';
import { forced } from './classVariants.forced.testSupport';

/** Teacher-entered numbers, stored variants, round bodies and the basis of a set. */
vi.mock('../model/sceneTemplate', async (importOriginal) => {
  const { forced } = await import('./classVariants.forced.testSupport');
  const actual = await importOriginal<typeof import('../model/sceneTemplate')>();
  return {
    ...actual,
    rebuildFromTemplate: (...args: Parameters<typeof actual.rebuildFromTemplate>) =>
      forced.failBuild?.(args[2]) ? { ok: false as const, error: 'forced' } : actual.rebuildFromTemplate(...args),
  };
});
vi.mock('../solve/solvers', async (importOriginal) => {
  const { forced } = await import('./classVariants.forced.testSupport');
  const actual = await importOriginal<typeof import('../solve/solvers')>();
  return {
    ...actual,
    solve: (...args: Parameters<typeof actual.solve>) =>
      forced.refuse?.(args[1]) ? { ok: false as const, error: 'forced' } : actual.solve(...args),
  };
});

describe("a teacher's own numbers", () => {
  const check = (params: Record<string, string>, existing: Record<string, string>[] = [], state: AppState = ownTask()) =>
    checkTeacherVariant(state, params, existing);
  const rawWarnings = (params: Record<string, string>, state: AppState = ownTask()) => {
    const result = check(params, [], state);
    if (!result.ok) throw new Error(`refused by ${result.code}`);
    return result.warnings;
  };
  const warningsOf = (params: Record<string, string>) => rawWarnings(params).map((warning) => warning.kind);
  const textsOf = (params: Record<string, string>, state: AppState = ownTask()) =>
    rawWarnings(params, state).map(teacherVariantWarningText);

  it('names renamed native vertices consistently in input labels, warnings and printed givens', () => {
    const original = ownTask();
    const state = reducer(original, { type: 'rename-point', id: original.scene.points[0].id, name: 'X' });
    expect(classVariantsLengths(state).map((length) => length.label)).toEqual(['XB', 'XD', 'XA₁']);
    const warning = rawWarnings({ a: '3', b: '4', c: '100' }, state).find((item) => item.kind === 'outside-profile');
    expect(warning).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'range', length: 'XA₁' }) });
    const result = classVariantFromParams(state, { a: '4', b: '5', c: '7' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(variantGivens(result.variant).map((given) => given.label)).toEqual(['XB', 'XD', 'XA₁']);
    expect(variantStatementText(result.variant)).toContain('XB = 4');
    expect(variantStatementText(result.variant)).not.toContain('AB =');
  });

  it.each(['ru', 'en'] as const)('preserves mixed-case names in input, warnings and printed givens (%s)', (locale) => {
    setAppLocale(locale);
    const original = ownTask();
    const state = run(original, { type: 'rename-point', id: 'A', name: 'Alpha' }, { type: 'rename-point', id: 'B', name: 'Beta' });
    expect(classVariantsLengths(state).map((length) => length.label)).toEqual(['AlphaBeta', 'AlphaD', 'AlphaA₁']);
    const warning = rawWarnings({ a: '3', b: '4', c: '100' }, state).find((item) => item.kind === 'outside-profile');
    expect(warning).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'range', length: 'AlphaA₁' }) });
    const result = classVariantFromParams(state, { a: '4', b: '5', c: '7' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(variantGivens(result.variant).map((given) => given.label)).toEqual(['AlphaBeta', 'AlphaD', 'AlphaA₁']);
    expect(variantStatementText(result.variant)).toContain('AlphaBeta = 4');
    expect(variantStatementText(result.variant)).not.toContain('alphaBeta');
  });

  it("takes numbers inside the generator's range without a word", () => {
    const result = check({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.warnings).toEqual([]);
    expect(result.ok && result.variant.lengths).toEqual({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.variant.task.scene.template?.params).toMatchObject({ a: '4', b: '5', c: '7' });
    expect(result.ok && result.variant.answerTex).not.toBe('');
  });

  it('reads a decimal and a fraction, and writes them as fractions', () => {
    const result = check({ a: '2.5', b: '9/2', c: '7' });
    expect(result.ok && result.variant.params).toMatchObject({ a: '5/2', b: '9/2', c: '7' });
  });

  it('keeps the lengths it was not told', () => {
    const result = check({ a: '5' });
    expect(result.ok && result.variant.lengths).toEqual({ a: '5', b: '4', c: '6' });
  });

  it.each([
    ['an empty field', ''],
    ['a word', 'abc'],
    ['zero', '0'],
    ['a negative number', '-3'],
    ['a root, which is no length of ours', '√2'],
  ])('refuses %s as a number', (_, value) => {
    expect(check({ a: value, b: '4', c: '6' })).toEqual({ ok: false, code: 'invalid-number' });
  });

  it('warns about an answer of another kind: a whole diagonal where the original has a root', () => {
    expect(warningsOf({ a: '3', b: '4', c: '12' })).toContain('other-answer-kind');
  });

  it('warns about longer numbers in the answer', () => {
    expect(warningsOf({ a: '123', b: '456', c: '789' })).toEqual(expect.arrayContaining(['heavier-answer', 'outside-profile']));
  });

  it('warns about lengths outside what the generator tries', () => {
    expect(warningsOf({ a: '3', b: '4', c: '100' })).toContain('outside-profile');
    // The order of the lengths was a < b < c.
    expect(warningsOf({ a: '5', b: '4', c: '6' })).toContain('outside-profile');
  });

  it('names both answers when the kind of the answer differs', () => {
    // The diagonal of 3 × 4 × 6 is √61; of 3 × 4 × 12 it is 13.
    const texts = textsOf({ a: '3', b: '4', c: '12' });
    expect(texts).toContain('Ответ AC₁ = 13 — целое число, в исходной задаче AC₁ = √61 ≈ 7,8102 — число с корнем.');
    setAppLocale('en');
    expect(textsOf({ a: '3', b: '4', c: '12' })).toContain(
      'Answer AC₁ = 13 is a whole number; in the original problem, AC₁ = √61 ≈ 7.8102 is a number with a root.',
    );
  });

  it('hands the answers over as formulas, with the words of an answer in words before them', () => {
    const warning = rawWarnings({ a: '3', b: '4', c: '12' }).find((candidate) => candidate.kind === 'other-answer-kind');
    if (!warning) throw new Error('a warning about the kind');
    const parts = teacherVariantWarningParts(warning);
    expect(parts.filter((part) => typeof part !== 'string')).toEqual([
      { tex: expect.stringContaining('13') },
      { tex: expect.stringContaining('\\sqrt') },
    ]);
    expect(parts.filter((part) => typeof part === 'string').join('')).not.toMatch(/\u0001/);
  });

  it('names the first step that is harder than the original and what stood there', () => {
    // The diagonal of 3 × 4 × 12 is a whole 13; a box 3 × 4 × 10 has 5√5 from the first line on.
    const warnings = rawWarnings({ a: '3', b: '4', c: '10' }, ownTask('12'));
    const step = warnings.find((warning) => warning.kind === 'heavier-value');
    expect(step, JSON.stringify(warnings)).toBeDefined();
    if (step?.kind !== 'heavier-value') return;
    expect(step.reason).toBe('rational-became-irrational');
    expect(step.original).toMatch(/13/);
    expect(step.fact).toMatch(/\\sqrt/);
    const text = teacherVariantWarningText(step);
    expect(text).toContain('13');
    expect(text).toMatch(/корень/);
  });

  it('says which length leaves the range, and by how much', () => {
    const [range] = rawWarnings({ a: '3', b: '4', c: '100' }).filter((warning) => warning.kind === 'outside-profile');
    expect(range).toEqual({
      kind: 'outside-profile',
      problem: expect.objectContaining({ kind: 'range', length: 'AA₁', value: '100', original: '6' }),
    });
    expect(teacherVariantWarningText(range)).toBe('AA₁ = 100: это значение 6 из исходной задачи, умноженное на 17.');
  });

  it('says that two lengths changed places', () => {
    const [order] = rawWarnings({ a: '5', b: '4', c: '6' }).filter((warning) => warning.kind === 'outside-profile');
    expect(order).toEqual({
      kind: 'outside-profile',
      problem: expect.objectContaining({ kind: 'order', first: 'AB', second: 'AD', was: '<', now: '>' }),
    });
    expect(teacherVariantWarningText(order)).toBe('Теперь AB = 5 > AD = 4, а в исходной задаче AB < AD.');
  });

  it('says that a whole length became a fraction, and that a ratio moved more than twice', () => {
    const whole = rawWarnings({ a: '5/2', b: '4', c: '6' }).find((warning) => warning.kind === 'outside-profile');
    expect(whole).toEqual({
      kind: 'outside-profile',
      problem: expect.objectContaining({ kind: 'whole', length: 'AB', value: '5/2', original: '3' }),
    });
    const ratio = rawWarnings({ a: '3', b: '4', c: '18' }).find((warning) => warning.kind === 'outside-profile');
    expect(ratio).toEqual({ kind: 'outside-profile', problem: expect.objectContaining({ kind: 'ratio', first: 'AB', second: 'AA₁' }) });
    expect(teacherVariantWarningText(ratio!)).toMatch(/изменилось больше чем вдвое/);
  });

  it("warns about an answer that is the original's own", () => {
    expect(warningsOf({ a: '6', b: '3', c: '4' })).toContain('same-answer-as-original');
  });

  it('warns about an answer another variant of the set already has, and only then', () => {
    // Two lengths exchanged: the figure is the same box turned, and the answer is the same number.
    const withNeighbour = check({ a: '5', b: '4', c: '7' }, [{ a: '4', b: '5', c: '7' }]);
    expect(withNeighbour.ok && withNeighbour.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    const alone = check({ a: '5', b: '4', c: '7' });
    expect(alone.ok && alone.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
    const other = check({ a: '4', b: '5', c: '8' }, [{ a: '4', b: '5', c: '7' }]);
    expect(other.ok && other.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
  });

  it('compares with the answers it is handed instead of solving the set again', () => {
    const neighbour = check({ a: '4', b: '5', c: '7' });
    if (!neighbour.ok) throw new Error('the neighbour is a variant');
    const turned = { a: '5', b: '4', c: '7' };
    const same = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }], [neighbour.variant]);
    expect(same.ok && same.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    // Only the answers decide: numbers of the set whose answer is another one give no warning, and an answer that
    // is handed over without its numbers still does.
    const other = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }], [{ answerTex: 'AC_1 = 1' }]);
    expect(other.ok && other.warnings.map((warning) => warning.kind)).not.toContain('same-answer-as-other');
    const bare = checkTeacherVariant(ownTask(), turned, [], [neighbour.variant]);
    expect(bare.ok && bare.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
    // Nothing handed over: the set is solved again, with the same outcome.
    const solved = checkTeacherVariant(ownTask(), turned, [{ a: '4', b: '5', c: '7' }]);
    expect(solved.ok && solved.warnings.map((warning) => warning.kind)).toContain('same-answer-as-other');
  });

  it('warns about a heavier solution: a root where the original has a whole number', () => {
    // The solution of the box 3 × 4 × 12 prints the whole base diagonal AC = 5 and the cosine 5/13; the box 3 × 4 × 10 leaves the cosine over √125, the box 6 × 8 × 24 keeps AC = 10 and the cosine 5/13.
    const state = variantFixture(LIBRARY.find((t) => t.id === 'school-box-diagonal-base')!);
    const result = check({ a: '3', b: '4', c: '10' }, [], state);
    expect(result.ok && result.warnings.map((warning) => warning.kind)).toContain('heavier-value');
    const same = check({ a: '6', b: '8', c: '24' }, [], state);
    expect(same.ok && same.warnings.map((warning) => warning.kind)).not.toContain('heavier-value');
  });

  it("refuses the lengths of the set, and the original's own", () => {
    expect(check({ a: '4', b: '5', c: '7' }, [{ a: '4', b: '5', c: '7' }])).toEqual({ ok: false, code: 'duplicate' });
    // The same numbers written otherwise are the same lengths.
    expect(check({ a: '4', b: '5', c: '7' }, [{ a: '8/2', b: '5.0', c: '7' }])).toEqual({ ok: false, code: 'duplicate' });
    expect(check({ a: '3', b: '4', c: '6' })).toEqual({ ok: false, code: 'duplicate' });
    expect(check({ a: '4', b: '5', c: '8' }, [{ a: '4', b: '5', c: '7' }]).ok).toBe(true);
  });

  it('refuses a figure that does not build', () => {
    forced.failBuild = (params) => params.a === '7';
    expect(check({ a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'does-not-build' });
    expect(check({ a: '5', b: '8', c: '9' }).ok).toBe(true);
  });

  it('refuses numbers that a method of the board does not solve (D-069)', () => {
    forced.refuse = (input) => input.scene?.template?.params.a === '7';
    expect(check({ a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'not-solved' });
    forced.refuse = null;
    expect(check({ a: '5', b: '8', c: '9' }).ok).toBe(true);
  });

  it('refuses a task that cannot have variants, and says which check', () => {
    const plain = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(check({ a: '4', b: '5', c: '7' }, [], plain)).toEqual({ ok: false, code: 'no-variants', reason: 'plain-statement' });
    const independent = variantFixture(LIBRARY.find((t) => t.id === 'prism6-diagonals')!);
    expect(check({ a: '4' }, [], independent)).toMatchObject({ ok: false, code: 'no-variants', reason: 'answer-independent' });
  });
});

describe('a stored variant', () => {
  // The default tier replays two figures (the deep tier all five); the mechanics do not depend on the figure.
  const ids = sweepSize(
    ['school-cone-volume', 'cylinder-volume'],
    [
      'cube-distance-point-plane',
      'school-cone-volume',
      'school-box-altitude-space-triangle',
      'school-prism6-long-diagonal-section',
      'cylinder-volume',
    ],
  );

  // The deep tier includes expensive polyhedral reconstructions in both input forms.
  it.each(ids)(
    '%s: the numbers of every generated variant give it back',
    async (id) => {
      const state = variantFixture(LIBRARY.find((t) => t.id === id)!);
      const result = await generateClassVariants(state, { count: 6 });
      const variants = result.ok ? result.variants : (result.variants ?? []);
      expect(variants.length).toBeGreaterThan(0);
      for (const variant of variants) {
        await yieldSweep();
        const again = classVariantFromParams(state, variant.params);
        expect(again.ok, JSON.stringify(variant.params)).toBe(true);
        if (!again.ok) continue;
        expect(again.variant.params).toEqual(variant.params);
        expect(again.variant.lengths).toEqual(variant.lengths);
        expect(again.variant.answerTex).toBe(variant.answerTex);
        expect(again.variant.balance).toBe(variant.balance);
        expect(variantStatementText(again.variant)).toBe(variantStatementText(variant));
        // Only the stated lengths are needed.
        const lengths = classVariantFromParams(state, variant.lengths);
        expect(lengths.ok && lengths.variant.answerTex).toBe(variant.answerTex);
      }
    },
    sweepSize(60_000, 180_000),
  );

  it("opens a variant a teacher made, outside the generator's balance", () => {
    const result = classVariantFromParams(ownTask(), { a: '3', b: '4', c: '12' });
    expect(result.ok && result.variant.answerTex).toContain('13');
  });

  it('refuses what no longer builds, solves or is a number', () => {
    expect(classVariantFromParams(ownTask(), { a: 'x', b: '4', c: '6' })).toEqual({ ok: false, code: 'invalid-number' });
    forced.failBuild = (params) => params.a === '7';
    expect(classVariantFromParams(ownTask(), { a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'does-not-build' });
    forced.failBuild = null;
    forced.refuse = (input) => input.scene?.template?.params.a === '7';
    expect(classVariantFromParams(ownTask(), { a: '7', b: '8', c: '9' })).toEqual({ ok: false, code: 'not-solved' });
  });

  it('refuses a task that has changed so that it has no variants', () => {
    const plain = run(ownTask(), { type: 'set-statement-mode', mode: 'plain' });
    expect(classVariantFromParams(plain, { a: '4', b: '5', c: '7' })).toMatchObject({
      ok: false,
      code: 'no-variants',
      reason: 'plain-statement',
    });
  });
});

describe('native round bodies and imported body order', () => {
  const cylinder = () => variantFixture(LIBRARY.find((task) => task.id === 'cylinder-volume')!);
  const extraSphere = (state: AppState): SceneBody => ({
    id: 'extra-sphere',
    kind: 'sphere',
    center: state.scene.points[0].id,
    radius: { kind: 'to-point', from: state.scene.points[0].id, to: state.scene.points[1].id },
  });

  it('recognizes native bodies by identity and preserves relative extras in either array order', () => {
    const state = cylinder();
    const native = state.scene.bodies[0];
    const extra = extraSphere(state);
    const normal = { ...state, scene: { ...state.scene, bodies: [native, extra] } };
    const imported = { ...state, scene: { ...state.scene, bodies: [extra, native] } };
    expect(classVariantsEligibility(normal).ok).toBe(true);
    expect(classVariantsEligibility(imported)).toEqual(classVariantsEligibility(normal));
    expect(classVariantsBasis(imported)).toBe(classVariantsBasis(normal));
    for (const task of [normal, imported]) {
      const result = classVariantFromParams(task, { r: '4', h: '7' });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('relative extra must follow the template');
      expect(result.variant.task.scene.bodies.map((body) => body.id).sort()).toEqual(['body-1', 'extra-sphere']);
      expect(result.variant.task.scene.bodies.find((body) => body.id === 'extra-sphere')).toEqual(extra);
      const resolved = resolveBodies(result.variant.task.scene, resolveScene(result.variant.task.scene));
      const sphere = resolved.find((body) => body.id === 'extra-sphere');
      expect(sphere?.error).toBeNull();
      expect(sphere?.geometry ? radToPlain(sphere.geometry.radiusSq) : null).toBe('49');
    }
  });

  it('does not hide a literal extra or an edited extra from validation and the stored question basis', () => {
    const state = cylinder();
    const native = state.scene.bodies[0];
    const extra = extraSphere(state);
    const imported = { ...state, scene: { ...state.scene, bodies: [extra, native] } };
    const literal = { ...extra, radius: { kind: 'expr' as const, value: '2' } };
    for (const bodies of [
      [literal, native],
      [native, literal],
    ]) {
      const task = { ...state, scene: { ...state.scene, bodies } };
      expect(classVariantsEligibility(task)).toEqual({ ok: false, code: 'literal-points' });
      expect(classVariantsBasis(task)).not.toBe(classVariantsBasis(imported));
    }
    const changed = { ...state, scene: { ...state.scene, bodies: [{ ...extra, center: state.scene.points[1].id }, native] } };
    expect(classVariantsBasis(changed)).not.toBe(classVariantsBasis(imported));
  });
});

describe('the basis of a set', () => {
  const library = (id: string) => variantFixture(LIBRARY.find((t) => t.id === id)!);

  it('is the same for the same question, in either language, and for every length of the figure', async () => {
    const state = library('school-box-altitude-space-triangle');
    const basis = classVariantsBasis(state);
    expect(basis).toMatch(/^cv1:[0-9a-f]{14}$/);
    expect(classVariantsBasis(state)).toBe(basis);
    setAppLocale('en');
    expect(classVariantsBasis(library('school-box-altitude-space-triangle'))).toBe(basis);
    expect(classVariantsBasis(state)).toBe(basis);
    setAppLocale('ru');
    const result = await generateClassVariants(state, { count: 6 });
    if (!result.ok) throw new Error('no variants');
    for (const variant of result.variants) expect(classVariantsBasis(variant.task), JSON.stringify(variant.lengths)).toBe(basis);
    // A length changed on the board.
    expect(classVariantsBasis(run(state, { type: 'set-template-param', key: 'c', value: '9' }))).toBe(basis);
    // The same for a task of the teacher's own.
    const own = ownTask();
    expect(classVariantsBasis(run(own, { type: 'set-template-param', key: 'b', value: '5' }))).toBe(classVariantsBasis(own));
  });

  it('differs between tasks, and when the template, the kind, the points or the method change', () => {
    const seen = new Map<string, string>();
    for (const task of LIBRARY) {
      const basis = classVariantsBasis(variantFixture(task));
      expect(seen.has(basis) ? `${task.id} = ${seen.get(basis)}` : '').toBe('');
      seen.set(basis, task.id);
    }
    const own = ownTask();
    const basis = classVariantsBasis(own);
    const named = (name: string) => own.scene.points.find((point) => point.name === name)!.id;
    // The kind of task.
    expect(classVariantsBasis(run(own, { type: 'set-task-kind', kind: 'distance-point-line' }))).not.toBe(basis);
    // A field, by the names of its points.
    expect(
      classVariantsBasis(
        run(own, { type: 'slot-remove-point', key: 'segment', index: 1 }, { type: 'slot-add-point', key: 'segment', id: named('B1') }),
      ),
    ).not.toBe(basis);
    // The template.
    expect(classVariantsBasis(run(own, { type: 'set-template', id: 'cube' }))).not.toBe(basis);
    // A point built on the figure.
    expect(classVariantsBasis(run(own, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' }, name: 'P' }))).not.toBe(
      basis,
    );
    // The method of the solution.
    expect(classVariantsBasis({ ...own, solutionMethod: 'coordinate' })).not.toBe(basis);
  });

  it('differs when a parameter that is not a length changes', () => {
    const state = library('school-prism3-skew-diagonals-angle');
    expect(state.scene.template?.params.n).toBe('3');
    const changed = run(state, { type: 'set-template-param', key: 'n', value: '4' });
    expect(classVariantsBasis(changed)).not.toBe(classVariantsBasis(state));
    const origin = run(state, { type: 'set-template-param', key: 'origin', value: 'center' });
    expect(classVariantsBasis(origin)).not.toBe(classVariantsBasis(state));
  });

  it('differs when the statement is edited, and not with the interface language under an edited one', () => {
    const own = ownTask();
    if (own.statement.mode !== 'scene') throw new Error('scene statement expected');
    const edited: AppState = {
      ...own,
      statement: {
        ...own.statement,
        edited: true,
        nodes: [...own.statement.nodes, { id: 'typed', kind: 'text', text: ' Ответ округлите.' }],
      },
    };
    const basis = classVariantsBasis(edited);
    expect(basis).not.toBe(classVariantsBasis(own));
    setAppLocale('en');
    expect(classVariantsBasis(edited)).toBe(basis);
  });
});
