import { beforeAll, describe, expect, it, vi } from 'vitest';
import { application, ref } from '../claim/core.testSupport';
import { immutable } from '../claim/identity';
import type { ApplicationStore, Candidate } from '../claim/types';
import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import { centralBoxDeclaredSnapshot, centralBoxInput, executeDeclaredSectionRecipe } from './centralBoxAreaStrategies.testSupport';
import {
  checkConstructedSectionProgram,
  constructedSectionProgramStats,
  constructedSectionProgramView,
  type CheckedConstructedSectionProgram,
} from './constructedSectionProgram';
import { structuralSectionTask } from './nativeBoxSectionExplanation.testSupport';
import { checkNativeSectionProgram, nativeSectionProgramView, type CheckedSectionProgram } from './nativeSectionProgram';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { SECTION_RULES } from './registry';

/** One bounded declared proposal execution; every theorem and the old ancestor policy are freshly checked. */
function fixture() {
  const input = { ...centralBoxInput(['2', '3', '7']), method: 'synthetic' as const, scale: { kind: 'plain' as const } };
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const [recipe] = centralBoxSectionAreaPlanner(source);
  if (!recipe) throw Error('Missing constructed section recipe');
  const { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe);
  const execution = executeDeclaredSectionRecipe(snapshot, context, recipe, { work: 200_000, applications: 256, demands: 512 });
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    question: source.question,
    context,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: 3, auxiliaries: 1 } }],
  });
  const candidate: Candidate = { root: execution.proof.root, applications: execution.proof.applications.map((app) => app.id) };
  const store: ApplicationStore = Object.fromEntries(execution.proof.applications.map((app) => [app.id, app]));
  return {
    task,
    candidate,
    store,
    execution: {
      proof: execution.proof,
      accountedWork: execution.accountedWork,
      pending: execution.pending,
      replayCheckerCallsReservation: execution.replayCheckerCallsReservation,
    },
  };
}

describe('checked constructed midpoint section program', () => {
  let f: ReturnType<typeof fixture>;
  let program: CheckedConstructedSectionProgram;
  beforeAll(() => {
    f = fixture();
    const checked = checkConstructedSectionProgram(f);
    if (checked.status !== 'checked') throw Error(`${checked.reasonCode}: ${checked.reason}`);
    program = checked.program;
  }, 30_000);

  it('retains the actual original ancestor proof and four owned constructions in a distinct receipt', () => {
    const view = constructedSectionProgramView(program);
    expect(view.language).toBe('full-cooutput-ancestor-v1');
    expect(view.sourceProfile).toBe('native-box-midpoint-area-v1');
    expect(view.quantity.identity).toBe('plain');
    expect(view.proof.applications).toEqual(f.execution.proof.applications);
    expect(view.proof.root).toEqual(f.execution.proof.root);
    expect(view.proof.applications.flatMap((app) => app.introduces)).toHaveLength(4);
    expect(view.snapshot.constructors?.entries).toHaveLength(4);
    expect(view.validationLimits).toMatchObject({ goalCorners: 3, auxiliaries: 1 });
    expect(view.proof.quality).toBeUndefined();
    expect(view.finiteDomainMembership).toBe('not-certified-by-native-replay');
    expect(view.optimization).toBe('not-authorized-by-native-replay');
    expect(view).not.toHaveProperty('publication');
    expect(view.candidate).toEqual(f.candidate);
    expect(view.store).toEqual(f.store);
    expect(Object.isFrozen(view.proof)).toBe(true);
    expect(f.execution.pending).toEqual([]);
    expect(f.execution.accountedWork).toBeLessThanOrEqual(200_000);
    expect(f.execution.replayCheckerCallsReservation).toBe(f.execution.proof.applications.length);
    const stats = constructedSectionProgramStats(program);
    expect(stats.replayOperations).toBeGreaterThan(0);
    expect(stats.applications).toBe(view.proof.applications.length);
  });

  it('refuses copied and cross-profile handles without converting a native receipt', () => {
    expect(() => constructedSectionProgramView({ ...program })).toThrow('Unknown checked');
    expect(() => nativeSectionProgramView(program as unknown as CheckedSectionProgram)).toThrow('Unknown checked');
    expect(checkNativeSectionProgram(f).status).toBe('unsupported');
    const native = structuralSectionTask();
    const request = {
      task: native.task,
      candidate: { root: native.proof.root, applications: native.proof.applications.map((app) => app.id) },
      store: Object.fromEntries(native.proof.applications.map((app) => [app.id, app])),
    };
    const checked = checkNativeSectionProgram(request);
    if (checked.status !== 'checked') throw Error(checked.reason);
    expect(() => constructedSectionProgramView(checked.program as unknown as CheckedConstructedSectionProgram)).toThrow('Unknown checked');
    expect(checkConstructedSectionProgram(request).status).toBe('unsupported');
  });

  it('rejects altered original source records and the exact constructor catalogue', () => {
    const renamed = structuredClone(f.task);
    Object.assign(renamed.input!.allPoints![0], { name: 'Foreign source name' });
    expect(checkConstructedSectionProgram({ ...f, task: renamed }).status).toBe('unsupported');
    const changed = structuredClone(f.task);
    Object.assign(changed.plans[0].snapshot.constructors!, { entries: changed.plans[0].snapshot.constructors!.entries.slice(1) });
    expect(checkConstructedSectionProgram({ ...f, task: changed }).status).toBe('unsupported');
    const context = { ...f.task.context, curriculum: { provenance: 'explicit' as const, chapters: [] } };
    expect(checkConstructedSectionProgram({ ...f, task: { ...f.task, context } }).status).toBe('unsupported');
  });

  it('rechecks introductions, ordered references and complete outputs instead of trusting the supplied proof records', () => {
    const introduced = f.execution.proof.applications.find((app) => app.introduces.length)!;
    expect(
      checkConstructedSectionProgram({ ...f, store: { ...f.store, [introduced.id]: { ...introduced, introduces: [] } } }),
    ).toMatchObject({
      status: 'unsupported',
      reasonCode: 'not-admitted',
    });
    const root = f.store[f.candidate.root.app];
    const substituted = { ...root, premises: [{ ...root.premises[0], fact: 'foreign-raw-fact' }, ...root.premises.slice(1)] };
    expect(checkConstructedSectionProgram({ ...f, store: { ...f.store, [root.id]: substituted } })).toMatchObject({
      status: 'unsupported',
      reason: 'Substituted evidence fact',
    });
    const cyclic = { ...root, premises: [ref(root), ...root.premises.slice(1)] };
    expect(checkConstructedSectionProgram({ ...f, store: { ...f.store, [root.id]: cyclic } })).toMatchObject({
      status: 'unsupported',
      reason: 'Circular application evidence',
    });
    const extra = application(f.task.plans[0].snapshot, root.binding, root.premises, [...root.outputs, root.outputs[0]], root.introduces);
    expect(
      checkConstructedSectionProgram({
        ...f,
        candidate: { root: ref(extra), applications: f.candidate.applications.map((id) => (id === root.id ? extra.id : id)) },
        store: { ...f.store, [extra.id]: extra },
      }),
    ).toMatchObject({ status: 'unsupported', reason: 'Rule hypotheses or outputs do not replay' });
  });

  it('keeps operational cutoffs incomplete and durable receipt validity separate from an expired job', () => {
    expect(checkConstructedSectionProgram({ ...f, replayLimits: { replayOperations: 0 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      stats: { replayOperations: 1 },
    });
    expect(checkConstructedSectionProgram({ ...f, replayLimits: { depth: 1 } })).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
    });
    expect(
      checkConstructedSectionProgram({
        ...f,
        checkpoint(phase) {
          if (phase === 'replay-progress') throw Error('Job stopped');
        },
      }),
    ).toMatchObject({
      status: 'inconclusive',
      reasonCode: 'budget',
      reason: 'Job stopped',
    });
    let expired = false;
    const checked = checkConstructedSectionProgram({
      ...f,
      checkpoint() {
        if (expired) throw Error('Expired job');
      },
    });
    if (checked.status !== 'checked') throw Error(checked.reason);
    expired = true;
    expect(constructedSectionProgramView(checked.program).proof.root).toEqual(f.candidate.root);
    expect(() =>
      constructedSectionProgramView(checked.program, {
        checkpoint() {
          throw Error('New observation stopped');
        },
      }),
    ).toThrow('New observation stopped');
    expect(constructedSectionProgramView(checked.program).proof.root).toEqual(f.candidate.root);
  });

  it('reauthenticates original checkers after caller observations and on later receipt reads', () => {
    const rule = SECTION_RULES.find((rule) => rule.id === 'area.triangle-homothety')!;
    const original = rule.check;
    const wrapped = vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
    try {
      expect(() => constructedSectionProgramView(program)).toThrow('frame changed');
      expect(checkConstructedSectionProgram(f)).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
    } finally {
      wrapped.mockRestore();
    }
    let changed: { mockRestore(): void } | undefined;
    const restore = (spy: { mockRestore(): void } | undefined) => spy?.mockRestore();
    try {
      const result = checkConstructedSectionProgram({
        ...f,
        checkpoint(phase) {
          if (phase === 'after-authentication' && !changed)
            changed = vi.spyOn(rule, 'check').mockImplementation((...args) => original(...args));
        },
      });
      expect(result).toMatchObject({ status: 'unsupported', reasonCode: 'binding-changed' });
    } finally {
      restore(changed);
    }
    expect(constructedSectionProgramView(program).proof.root).toEqual(f.candidate.root);
  });

  it('keeps the named profile synthetic and without an unproved requested method', () => {
    const input = f.task.input!;
    for (const replacement of [
      { ...input, method: 'traces' as const },
      { ...input, route: { kind: 'plane' as const, points: ['A', 'B', 'C'] } },
    ])
      expect(checkConstructedSectionProgram({ ...f, task: { ...f.task, input: replacement } }).status).toBe('unsupported');
    const plan = f.task.plans[0];
    expect(
      checkConstructedSectionProgram({
        ...f,
        task: { ...f.task, plans: [{ ...plan, recipe: { ...plan.recipe, route: { kind: 'plane', points: ['A', 'B', 'C'] } } }] },
      }).status,
    ).toBe('unsupported');
  });
});
