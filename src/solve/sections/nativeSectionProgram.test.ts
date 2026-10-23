import { describe, expect, it, vi } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { freezeSnapshot, immutable } from '../claim/identity';
import { createReplaySession, replay, replayAcyclicProgram, replayAncestorProgram } from '../claim/replay';
import type { Application, ApplicationStore, Candidate, GoalProofPolicy, RuleBinding } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { canonicalFaces } from '../solveInputFaces';
import { sectionGoalPolicy } from './goalPolicy';
import { structuralSectionTask } from './nativeBoxSectionExplanation.testSupport';
import {
  checkNativeSectionProgram,
  nativeSectionProgramView,
  nativeSectionProgramStats,
  type CheckedSectionProgram,
} from './nativeSectionProgram';
import { SECTION_RULES } from './registry';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';

function fixture() {
  const { task, proof } = structuralSectionTask();
  const candidate: Candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
  const store: ApplicationStore = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
  return { task, proof, candidate, store, snapshot: task.plans[0].snapshot };
}

/** Reuse only the fixed binding/slot proposal; every value and output is recomputed on the new source. */
function dimensionFixture(height: string) {
  const original = fixture();
  const input = canonicalFaces({
    ...assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: height }),
      taskKind: 'section',
      slots: { plane: ['A', 'C', 'A1'] },
    }),
    method: 'synthetic' as const,
    scale: { kind: 'plain' as const },
  });
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const constructors = freezeConstructorCatalogue(source.base, {}, []);
  if (!constructors.ok) throw Error(constructors.reason);
  const { id: _id, ...base } = source.base;
  const recipe = { ...original.task.plans[0].recipe, question: source.question };
  const snapshot = freezeSnapshot({ ...base, planes: { ...recipe.planes, ...base.planes }, constructors: constructors.catalogue });
  const rewritten = new Map<string, Application>();
  for (const app of original.proof.applications) {
    const premises = app.premises.map((reference) => ref(rewritten.get(reference.app)!, reference.output));
    const rule = SECTION_RULES.find((rule) => rule.id === app.rule)!;
    const checked = rule.check(
      snapshot,
      app.binding,
      premises.map((reference) => [...rewritten.values()].find((a) => a.id === reference.app)!.outputs[reference.output]),
    );
    if (!checked) throw Error(`New-source rule refused: ${app.rule}`);
    rewritten.set(app.id, application(snapshot, app.binding, premises, checked.outputs, checked.introduces));
  }
  const apps = [...rewritten.values()];
  const candidate: Candidate = {
    root: ref(rewritten.get(original.proof.root.app)!, original.proof.root.output),
    applications: apps.map((app) => app.id),
  };
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    context: source.context,
    question: source.question,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: 0, auxiliaries: 0 } }],
  });
  return { task, candidate, store: Object.fromEntries(apps.map((app) => [app.id, app])) };
}

function cooutputWorksheet() {
  const f = fixture();
  const definition = f.proof.applications.find((app) => app.rule === 'definition.box')!;
  const first = f.proof.applications.find((app) => app.binding.kind === 'section.parallelogram')!;
  if (first.binding.kind !== 'section.parallelogram') throw Error('Missing worksheet parallelogram');
  const cycle = first.binding.cycle;
  const binding: RuleBinding = { kind: 'section.parallelogram', cycle: [cycle[0], cycle[3], cycle[2], cycle[1]] };
  const rule = SECTION_RULES.find((rule) => rule.id === binding.kind)!;
  const checked = rule.check(f.snapshot, binding, [first.outputs[2]]);
  if (!checked) throw Error('Locally valid worksheet was refused');
  const second = application(f.snapshot, binding, [ref(first, 2)], checked.outputs, checked.introduces);
  const apps = [definition, first, second];
  const candidate: Candidate = { applications: apps.map((app) => app.id), root: ref(second) };
  const store = Object.fromEntries(apps.map((app) => [app.id, app]));
  // This is a local geometry worksheet, not a section goal or a publication request.
  const goalPolicy: GoalProofPolicy = { id: 'native-cooutput-worksheet', accept: () => true };
  return { ...f, apps, candidate, store, options: { context: f.task.context, goalPolicy } };
}

describe('checked native acyclic section program', () => {
  it('admits the geometric family with fresh rational source dimensions rather than a fixed numerical fixture', () => {
    for (const height of ['1/2', '1', '5', '12', '17/3']) {
      const f = dimensionFixture(height);
      const result = checkNativeSectionProgram(f);
      expect(result.status, `${height}: ${'reason' in result ? result.reason : ''}`).toBe('checked');
    }
  });
  it('issues a source-bound mathematical receipt without claiming finite membership, old quality or publication', () => {
    const f = fixture();
    const result = checkNativeSectionProgram(f);
    expect(result.status, 'reason' in result ? result.reason : '').toBe('checked');
    if (result.status !== 'checked') return;
    const issuance = result.stats;
    expect(issuance.replayOperations).toBeGreaterThan(0);
    expect(issuance.applications).toBe(22);
    expect(issuance.fullOutputs).toBe(116);
    const view = nativeSectionProgramView(result.program);
    const observed = nativeSectionProgramStats(result.program);
    expect(observed.replayOperations).toBe(issuance.replayOperations);
    expect(observed.work).toBeGreaterThan(issuance.work);
    expect(observed.taskFrameChecks).toBe(issuance.taskFrameChecks + 1);
    expect(view.language).toBe('acyclic-program-v1');
    expect(view.quantity).toMatchObject({ quantity: { kind: 'plain' }, identity: 'plain', areaSquaredPower: 4, publicAreaPower: 2 });
    expect(view.registry).toBe(SECTION_RULES);
    expect(view.proof.root).toEqual(f.proof.root);
    expect(view.candidate).toEqual(f.candidate);
    expect(view.store).toEqual(f.store);
    expect(Object.isFrozen(view.candidate)).toBe(true);
    expect(Object.isFrozen(view.store)).toBe(true);
    expect(view.proof.applications).toHaveLength(22);
    expect(view.proof.applications.reduce((n, app) => n + app.outputs.length, 0)).toBe(116);
    expect(view.proof.quality).toBeUndefined();
    expect(view.finiteDomainMembership).toBe('not-certified-by-native-replay');
    expect(view.optimization).toBe('not-authorized-by-native-replay');
    expect(view).not.toHaveProperty('publication');
    expect(nativeSectionProgramView(result.program)).toBe(view);
    let expired = false;
    const budgeted = checkNativeSectionProgram({
      ...f,
      checkpoint() {
        if (expired) throw Error('Expired issuance deadline');
      },
    });
    if (budgeted.status !== 'checked') throw Error(budgeted.reason);
    expired = true;
    expect(nativeSectionProgramView(budgeted.program).proof.root).toEqual(f.proof.root);
    expect(() =>
      nativeSectionProgramView(budgeted.program, {
        checkpoint() {
          throw Error('New observation deadline');
        },
      }),
    ).toThrow('New observation deadline');
    const legacy = replay(f.snapshot, f.candidate, f.store, SECTION_RULES, undefined, SECTION_AUTHORITY, {
      context: f.task.context,
      goalPolicy: sectionGoalPolicy(f.snapshot, f.task.context),
    });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) expect(legacy.proof.applications).toEqual(view.proof.applications);
  });

  it('preserves old entry and session rejection while the explicit acyclic kernel accepts a valid cooutput worksheet', () => {
    const f = cooutputWorksheet();
    const expected = { ok: false, error: 'Conclusion depends on itself' };
    expect(replay(f.snapshot, f.candidate, f.store, SECTION_RULES, undefined, SECTION_AUTHORITY, f.options)).toEqual(expected);
    expect(createReplaySession(f.snapshot, SECTION_RULES, {}, SECTION_AUTHORITY, f.task.context)(f.candidate, f.store)).toEqual(expected);
    expect(replayAncestorProgram(f.snapshot, f.candidate, f.store, SECTION_RULES, undefined, SECTION_AUTHORITY, f.options)).toMatchObject(
      expected,
    );
    const acyclic = replayAcyclicProgram(f.snapshot, f.candidate, f.store, SECTION_RULES, undefined, SECTION_AUTHORITY, f.options);
    expect(acyclic.ok, !acyclic.ok ? acyclic.error : '').toBe(true);
    // The production issuer still requires the original area goal policy.
    expect(checkNativeSectionProgram(f)).toMatchObject({ status: 'unsupported', reason: 'Goal proof policy rejected candidate' });
  });

  it('rejects actual cycles, substituted references and changed complete bundles in both languages', () => {
    const f = cooutputWorksheet();
    const runBoth = (candidate: Candidate, store: ApplicationStore) => [
      replay(f.snapshot, candidate, store, SECTION_RULES, undefined, SECTION_AUTHORITY, f.options),
      replayAcyclicProgram(f.snapshot, candidate, store, SECTION_RULES, undefined, SECTION_AUTHORITY, f.options),
    ];
    const last = f.apps[2];
    const cyclic: Application = { ...last, premises: [ref(last)] };
    for (const result of runBoth(f.candidate, { ...f.store, [last.id]: cyclic }))
      expect(result).toMatchObject({ ok: false, error: 'Circular application evidence' });
    const substituted: Application = { ...last, premises: [{ ...last.premises[0], output: 0 }] };
    for (const result of runBoth(f.candidate, { ...f.store, [last.id]: substituted }))
      expect(result).toMatchObject({ ok: false, error: 'Substituted evidence fact' });
    const original = f.apps[0];
    const extra = application(f.snapshot, original.binding, [], [...original.outputs, original.outputs[0]]);
    for (const result of runBoth({ root: ref(extra), applications: [extra.id] }, { [extra.id]: extra }))
      expect(result).toMatchObject({ ok: false, error: 'Rule hypotheses or outputs do not replay' });
  });

  it('reports replay and shared-job cutoffs as incomplete rather than semantic infeasibility', () => {
    const f = fixture();
    expect(checkNativeSectionProgram({ ...f, replayLimits: { replayOperations: 0 } })).toMatchObject({
      status: 'inconclusive',
      reason: 'Replay operation budget',
      stats: { replayOperations: 1 },
    });
    expect(checkNativeSectionProgram({ ...f, replayLimits: { depth: 1 } })).toMatchObject({
      status: 'inconclusive',
      reason: 'Replay depth budget',
    });
    let progress = 0;
    expect(
      checkNativeSectionProgram({
        ...f,
        checkpoint(phase, stats) {
          if (phase === 'replay-progress' && ++progress === 1) {
            expect(stats.replayOperations).toBe(1);
            expect(stats.work).toBeGreaterThan(stats.replayOperations);
            throw Error('Shared deadline');
          }
        },
      }),
    ).toMatchObject({ status: 'inconclusive', reason: 'Shared deadline' });
    expect(progress).toBe(1);
  });

  it('refuses copied receipts and changed original checkers, including mutation at final authentication', () => {
    const f = fixture();
    const checked = checkNativeSectionProgram(f);
    if (checked.status !== 'checked') throw Error(checked.reason);
    expect(() => nativeSectionProgramView({ ...checked.program } as CheckedSectionProgram)).toThrow('Unknown checked');
    const rule = SECTION_RULES.find((rule) => rule.id === 'definition.box')!;
    const original = rule.check;
    const wrapped = vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
    try {
      expect(() => nativeSectionProgramView(checked.program)).toThrow('frame changed');
      expect(checkNativeSectionProgram(f)).toMatchObject({
        status: 'unsupported',
        reasonCode: 'binding-changed',
        reason: 'Native section checker or source frame changed',
      });
    } finally {
      wrapped.mockRestore();
    }
    let changed: { mockRestore(): void } | undefined;
    const restore = (spy: { mockRestore(): void } | undefined) => spy?.mockRestore();
    try {
      const result = checkNativeSectionProgram({
        ...f,
        checkpoint(phase) {
          if (phase === 'after-authentication' && !changed)
            changed = vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
        },
      });
      expect(result).toMatchObject({
        status: 'unsupported',
        reasonCode: 'binding-changed',
        reason: 'Native section checker or source frame changed',
      });
    } finally {
      restore(changed);
    }
    changed = undefined;
    let forgedCalls = 0;
    try {
      const result = checkNativeSectionProgram({
        ...f,
        checkpoint(phase) {
          if (phase === 'replay-progress' && !changed)
            changed = vi.spyOn(rule, 'check').mockImplementation((...args) => {
              forgedCalls++;
              restore(changed);
              return original(...args);
            });
        },
      });
      expect(result).toMatchObject({
        status: 'unsupported',
        reasonCode: 'binding-changed',
        reason: 'Native section checker or source frame changed',
      });
      expect(forgedCalls).toBe(0);
    } finally {
      restore(changed);
    }
  });

  it('keeps authored names, face frames, native givens and explicit curriculum source-bound', () => {
    const f = fixture();
    const renamed = structuredClone(f.task);
    Object.assign(renamed.input!.allPoints![0], { name: 'Foreign' });
    expect(checkNativeSectionProgram({ ...f, task: renamed }).status).toBe('unsupported');
    const faces = structuredClone(f.task);
    Object.assign(faces.input!, { faces: [] });
    expect(checkNativeSectionProgram({ ...f, task: faces }).status).toBe('unsupported');
    const given = structuredClone(f.task);
    Object.assign(Object.values(given.plans[0].snapshot.points)[0], { origin: 'auxiliary' });
    expect(checkNativeSectionProgram({ ...f, task: given })).toMatchObject({
      status: 'unsupported',
      reason: 'Only original native vertices are admitted',
    });
    const route = { kind: 'plane' as const, points: ['A', 'B', 'C'] };
    const routed = {
      ...f.task,
      input: { ...f.task.input!, route },
      plans: f.task.plans.map((plan) => ({ ...plan, recipe: { ...plan.recipe, route } })),
    };
    expect(checkNativeSectionProgram({ ...f, task: routed })).toMatchObject({
      status: 'unsupported',
      reason: 'Qualified section route requires a consumed-method contract',
    });
    const badQuantity = structuredClone(f.task);
    Object.assign(badQuantity.input!, { scale: { kind: 'unit', unit: 'km' } });
    expect(checkNativeSectionProgram({ ...f, task: badQuantity })).toMatchObject({
      status: 'unsupported',
      reason: 'Unsupported native program quantity',
    });
    const context = { ...f.task.context, curriculum: { provenance: 'explicit' as const, chapters: [] } };
    expect(checkNativeSectionProgram({ ...f, task: { ...f.task, context } })).toMatchObject({
      status: 'unsupported',
      reason: 'Rule outside explicit curriculum',
    });
  });
});
