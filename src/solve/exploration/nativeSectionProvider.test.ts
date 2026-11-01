/** A bounded real staged path. No saved proof, candidate table or test-only native issuer is imported. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { canonicalFaces } from '../solveInputFaces';
import { SECTION_EXTENSIONS } from '../sections/presentationContract';
import {
  nativeSectionGoalKey,
  type NativeSectionAreaMethod,
  type NativeSectionExplorationLanguage,
} from '../sections/nativeSectionExplorationVocabulary';
import {
  createNativeSectionExplorationJob,
  createNativeSectionExplorationOperation,
  nativeSectionExplorationOperationView,
  nativeSectionExplorationOperationAccounting,
  type NativeSectionExplorationJob,
  type NativeSectionExplorationOperation,
} from './nativeSectionFacade';
import type { ExplorationRequest, ExplorationResult, ExplorationView } from './types';
import { createNativeSectionProvider, nativeSectionProviderControl, ownNativeSectionExplorationRequest } from './nativeSectionProvider';
import {
  acquireResourceOptimizationNativeSectionExplorationSource,
  createQualifiedNativeSectionExecutionRun,
  resourceOptimizationNativeSectionProgramView,
  resourceOptimizationQualifiedNativeSectionProgramView,
  runQualifiedNativeSectionContinuation,
} from '../runtime/resourceOptimization';

type View = ExplorationView<NativeSectionExplorationLanguage>;
function request(): ExplorationRequest {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  return {
    kind: 'section',
    input: canonicalFaces({
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
      method: 'synthetic',
      scale: { kind: 'plain' },
    }),
    constraints: { method: 'synthetic' },
  };
}
const value = <T>(result: ExplorationResult<T>): T => {
  if (!result.ok) throw Error(result.reason);
  return result.value;
};
function operation(sequence: number, wallMilliseconds = 30_000, signal?: AbortSignal) {
  const made = createNativeSectionExplorationOperation({
    binding: { requestKey: 'fresh-box-section', workerEpoch: 1, sequence, locale: 'ru' },
    wallMilliseconds,
    deadlineAt: performance.timeOrigin + performance.now() + wallMilliseconds,
    signal,
  });
  if (made.status !== 'ready') throw Error(made.reason);
  return made.operation;
}
function abortDuringInstallation(operation: NativeSectionExplorationOperation, abort: AbortController): () => boolean {
  const realNow = performance.now.bind(performance),
    before = nativeSectionExplorationOperationView(operation).phases.publication.calls;
  let observing = false,
    stopped = false;
  vi.spyOn(performance, 'now').mockImplementation(() => {
    const now = realNow();
    if (observing) return now;
    observing = true;
    try {
      if (nativeSectionExplorationOperationView(operation).phases.publication.calls > before) {
        stopped = true;
        abort.abort();
      }
    } finally {
      observing = false;
    }
    return now;
  });
  return () => stopped;
}
function operationDiagnostic(phase: string, operation: NativeSectionExplorationOperation, result?: unknown): string {
  return JSON.stringify({ phase, result, accounting: nativeSectionExplorationOperationAccounting(operation) });
}
function paidValue<T>(phase: string, operation: NativeSectionExplorationOperation, result: ExplorationResult<T>): T {
  expect(result.ok, operationDiagnostic(phase, operation, result.ok ? 'ready' : result)).toBe(true);
  return value(result);
}
async function onePerformed(
  job: NativeSectionExplorationJob,
  initial: View,
  nextSequence: () => number,
  report: typeof paidValue,
): Promise<View> {
  let view = initial;
  const before = view.history.filter((event) => event.kind === 'perform').length;
  for (let turn = 0; turn < 32; turn++) {
    const choice = view.choices[0];
    if (!choice) throw Error('A checked native obligation has no staged choice');
    const performedOperation = operation(nextSequence());
    view = report('perform-premise', performedOperation, await job.choose(performedOperation, view.state, choice.ref));
    if (view.history.filter((event) => event.kind === 'perform').length > before) return view;
  }
  throw Error('The bounded native path did not reach one performed action');
}

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe('checked native section Explorer enrollment', () => {
  it('keeps the native capability distinct from generic checked ordinary continuation', async () => {
    const admitted = await createNativeSectionExplorationJob({ request: request(), operation: operation(1) });
    expect(admitted.status).toBe('ready');
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    const view = value(admitted.job.session.view());
    expect(view.capabilities.generativeContinuation).toBe('unsupported');
    expect(view.capabilities.construction).toBe('unsupported');
    expect(view.capabilities.arbitraryTheorem).toBe('unsupported');
    admitted.job.session.cancel();
  });

  it('stages real rectangle and fan methods, performs an actual later premise, backtracks and publishes the same native witness', async () => {
    const original = request(),
      firstOperation = operation(1),
      admitted = await createNativeSectionExplorationJob({ request: original, operation: firstOperation });
    let reportedOperation = firstOperation,
      reportedPhase = 'admission';
    const check = <T>(actual: T, message?: string) => expect(actual, message ?? operationDiagnostic(reportedPhase, reportedOperation));
    const report: typeof paidValue = (phase, operation, result) => {
      reportedPhase = phase;
      reportedOperation = operation;
      return paidValue(phase, operation, result);
    };
    check(admitted.status, operationDiagnostic('admission', firstOperation, admitted.status !== 'ready' ? admitted.reason : 'ready')).toBe(
      'ready',
    );
    if (admitted.status !== 'ready') return;
    const { job } = admitted;
    let view = report('initial-session-view', firstOperation, job.session.view());
    check(view.status).toBe('pending');
    check(view.givens).toHaveLength(3);
    check(view.proven).toEqual([]);
    check(view.choices).toEqual([]);
    for (let turn = 0; turn < 3 && view.status === 'pending'; turn++)
      view = report('initial-advance', firstOperation, await job.advance(firstOperation));
    check(view.status).toBe('ready');
    check(view.choices.map((choice) => (choice.action.kind === 'section-area-method' ? choice.action.method : ''))).toEqual(
      expect.arrayContaining(['rectangle', 'fan']),
    );
    check(view.capabilities.optimality).toBe('not-claimed');
    check(JSON.stringify(view.choices)).not.toContain('"value"');
    check(JSON.stringify(view.choices)).not.toContain('section.area-rectangle');
    check(view.openGoals[0].presentation?.title).toContain('плоскостью');
    // Titles open with a lower-case word like the generic provider's; a goal says whether it calculates or establishes.
    check(view.openGoals[0].presentation).toMatchObject({ operation: 'calculate', title: expect.stringMatching(/^площадь /) });
    check(view.choices.every((choice) => choice.presentation?.operation === 'calculate')).toBe(true);
    check(new Set(view.choices.map((choice) => choice.way)).size).toBe(view.choices.length);
    check(view.choices.map((choice) => choice.requiresKnown.length)).toEqual(view.choices.map((choice) => choice.requires.length));
    check(view.outline?.nodes.map((node) => node.status)).toEqual(['choose-method']);
    const root = view.state,
      staleRootChoice = view.choices[0].ref;
    let sequence = 1;
    const nextSequence = () => ++sequence;

    // The admission run can expire while a teacher reads; its long-lived source/session remains valid.
    const later = performance.now() + 31_000,
      clock = vi.spyOn(performance, 'now').mockReturnValue(later);
    check(nativeSectionExplorationOperationView(firstOperation).status).toBe('deadline');
    check(value(job.session.view()).status).toBe('ready');
    clock.mockRestore();

    const answers: string[] = [];
    for (const method of ['rectangle', 'fan'] as const satisfies readonly NativeSectionAreaMethod[]) {
      view = value(job.session.view(root));
      const choice = view.choices.find(
        (candidate) => candidate.action.kind === 'section-area-method' && candidate.action.method === method,
      );
      if (!choice) throw Error('Missing actual checked native method ' + method);
      const choiceOperation = operation(nextSequence());
      view = report(method + ':choose', choiceOperation, await job.choose(choiceOperation, view.state, choice.ref));
      check(view.proven).toEqual([]);
      check(view.openGoals.some((goal) => goal.quantity.kind === 'section-boundary')).toBe(true);
      check(view.openGoals[0].status).toBe('waiting-premises');
      view = await onePerformed(job, view, nextSequence, report);
      const first = view.history.find((event) => event.kind === 'perform');
      if (!first || first.kind !== 'perform') throw Error('No actual native performed action');
      check(first.explanation.note).not.toBe('');
      check(first.explanation.lines.length).toBeGreaterThan(0);
      check(view.proven).toHaveLength(1);
      const prefix = view;
      if (method === 'rectangle') {
        if (!prefix.activeGoal) throw Error('The native prefix has no remaining open goal');
        const acquisitionOperation = operation(nextSequence()),
          acquired = await job.acquire(acquisitionOperation, prefix.state, prefix.activeGoal, {
            kind: 'section-area',
            areaMethod: method,
          });
        check(acquired.ok, operationDiagnostic(method + ':acquire', acquisitionOperation, acquired.ok ? 'ready' : acquired)).toBe(true);
        const continued = value(acquired);
        check(continued.state).toBe(prefix.state);
        check(continued.history).toEqual(prefix.history);
        check(continued.proven).toEqual(prefix.proven);
        check(continued.continuation.status).toBe('verified');
      }
      const completionOperation = operation(nextSequence()),
        completion = await job.complete(completionOperation, prefix.state);
      const completed = report(method + ':complete', completionOperation, completion);
      check(completed.evidence).toMatchObject({
        replayLanguage: 'acyclic-program-v1',
        explanationProfile: 'native-section-active-ports-v1',
      });
      // The native profile explains its own active ports; the ordinary audit applies only to evidence that carries the ordinary explanation.
      if (completed.evidence.semanticExplanation)
        check(auditPublishedSolution(completed.solution, completed.evidence, SECTION_EXTENSIONS).gaps).toEqual([]);
      const applications = new Map(completed.evidence.proof.applications.map((application) => [application.id, application])),
        goal = applications.get(completed.evidence.proof.root.app)!;
      check(goal.rule).toBe('section.area-goal');
      const consumedArea = goal.premises.find(
        (reference) => applications.get(reference.app)!.outputs[reference.output].kind === 'polygon-area-sq',
      );
      check(consumedArea).toBeDefined();
      check(applications.get(consumedArea!.app)!.rule).toBe('section.area-' + method);
      check(
        completed.automatic.some(
          (event) =>
            event.kind === 'perform' &&
            event.action.requires.some((requirement) => nativeSectionGoalKey(requirement) === nativeSectionGoalKey(first.target)),
        ),
      ).toBe(true);
      answers.push(completed.solution.answerTex ?? '');
      const prefixOperation = operation(nextSequence());
      view = report(method + ':backtrack-prefix', prefixOperation, await job.backtrack(prefixOperation, completed.state, prefix.state));
      check(view.history).toEqual(prefix.history);
      check(view.proven).toEqual(prefix.proven);
      const rootOperation = operation(nextSequence());
      view = report(method + ':backtrack-root', rootOperation, await job.backtrack(rootOperation, view.state, root));
      check(view.proven).toEqual([]);
      check(view.history).toEqual([]);
    }
    check(answers).toEqual(['S = 25', 'S = 25']);
    const staleOperation = operation(nextSequence()),
      staleResult = await job.choose(staleOperation, root, staleRootChoice);
    reportedOperation = staleOperation;
    reportedPhase = 'stale-choice';
    check(staleResult, operationDiagnostic('stale-choice', staleOperation, staleResult)).toEqual({ ok: false, reason: 'stale-choice' });
    const abort = new AbortController(),
      lateOperation = operation(nextSequence(), 30_000, abort.signal),
      stoppedInInstallation = abortDuringInstallation(lateOperation, abort);
    const cancelledDelivery = await job.acquire(lateOperation, root, view.openGoals[0].ref, {
      kind: 'section-area',
      areaMethod: 'rectangle',
    });
    reportedOperation = lateOperation;
    reportedPhase = 'cancel-delivery';
    check(stoppedInInstallation(), operationDiagnostic('cancel-installation', lateOperation, cancelledDelivery)).toBe(true);
    check(cancelledDelivery, operationDiagnostic('cancel-delivery', lateOperation, cancelledDelivery)).toEqual({
      ok: false,
      reason: 'cancelled',
    });
    check(cancelledDelivery).not.toHaveProperty('value');
    check(job.session.view()).toEqual({ ok: false, reason: 'cancelled' });
    job.cancel();
  });

  it('keeps an explicit Known frontier in the proof without reopening its historical support as new goals', async () => {
    const original = request(),
      made = createQualifiedNativeSectionExecutionRun({
        binding: { requestKey: 'known-native-frontier', workerEpoch: 1, sequence: 1, locale: 'ru' },
        wallMilliseconds: 30_000,
        deadlineAt: performance.timeOrigin + performance.now() + 30_000,
      });
    if (made.status !== 'ready') throw Error(made.reason);
    const acquired = await acquireResourceOptimizationNativeSectionExplorationSource(made.run, original.input);
    if (acquired.status !== 'ready') throw Error(acquired.reason);
    const provider = createNativeSectionProvider(ownNativeSectionExplorationRequest(original), acquired.source, made.run),
      control = nativeSectionProviderControl(provider),
      intent = { kind: 'section-area' as const, areaMethod: 'rectangle' as const },
      query = control.query(control.initial, intent, undefined, made.run);
    if (query.status !== 'ready') throw Error(query.reason);
    const first = await runQualifiedNativeSectionContinuation(made.run, query.domain);
    if (first.status !== 'checked') throw Error(first.reason);
    control.install(query, first.program, made.run);
    const initial = provider.witnesses[0],
      performed = initial.projection.macros.find((macro) => provider.prefix.ready(control.initial, initial, macro));
    if (!performed) throw Error('A genuine ready native action is required');
    const known = control.run(made.run, () => provider.prefix.extend(control.initial, initial, performed));
    if (!known) throw Error('The original checked action could not enter the explicit Known prefix');
    const next = control.query(known, intent, undefined, made.run);
    if (next.status !== 'ready') throw Error(next.reason);
    const result = await runQualifiedNativeSectionContinuation(made.run, next.domain);
    if (result.status !== 'checked') throw Error(result.reason);
    control.install(next, result.program, made.run);
    const current = provider.witnesses.at(-1)!;
    expect(current).not.toBe(initial);
    expect(current.id).not.toBe(initial.id);
    expect(current.projection.macros.some((macro) => macro.semanticKey === performed.semanticKey)).toBe(false);
    expect(provider.prefix.compatible(known, current)).toBe(true);
    const program = resourceOptimizationQualifiedNativeSectionProgramView(made.run, result.program),
      native = resourceOptimizationNativeSectionProgramView(made.run, program.finalProgram),
      evidence = performed.selectedOutput;
    expect(native.proof.applications.find((app) => app.id === evidence.app)?.outputs[evidence.output]).toEqual(performed.produces[0].claim);
    expect(current.projection.valuefreegoals[performed.target]).toEqual(provider.goalOf(performed.produces[0].claim));
  });

  it('reports an explicitly exhausted source allowance as capacity without changing source identity', async () => {
    const admitted = await createNativeSectionExplorationJob({ request: request(), operation: operation(1) });
    expect(admitted.status, admitted.status === 'ready' ? '' : admitted.reason).toBe('ready');
    if (admitted.status !== 'ready') return;
    const limited = createNativeSectionExplorationOperation({
      binding: { requestKey: 'fresh-box-section', workerEpoch: 1, sequence: 2, locale: 'ru' },
      wallMilliseconds: 30_000,
      deadlineAt: performance.timeOrigin + performance.now() + 30_000,
      limits: { source: { work: 0 } },
    });
    expect(limited.status).toBe('ready');
    if (limited.status !== 'ready') {
      admitted.job.cancel();
      return;
    }
    try {
      expect(await admitted.job.view(limited.operation)).toEqual({ ok: false, reason: 'capacity' });
      expect(admitted.job.session.view()).toEqual({ ok: false, reason: 'cancelled' });
    } finally {
      admitted.job.cancel();
    }
  });

  it('reports an exhausted capture allowance as capacity but lets cancellation outrank it', async () => {
    const exhausted = (sequence: number, signal?: AbortSignal) => {
      const limited = createNativeSectionExplorationOperation({
        binding: { requestKey: 'fresh-box-section', workerEpoch: 1, sequence, locale: 'ru' },
        wallMilliseconds: 30_000,
        deadlineAt: performance.timeOrigin + performance.now() + 30_000,
        limits: { qualification: { capture: { work: 0, bytes: 0 } } },
        signal,
      });
      if (limited.status !== 'ready') throw Error(limited.reason);
      return limited.operation;
    };
    for (const cancelled of [false, true]) {
      const abort = new AbortController(),
        admitted = await createNativeSectionExplorationJob({ request: request(), operation: operation(1) });
      expect(admitted.status, admitted.status === 'ready' ? '' : admitted.reason).toBe('ready');
      if (admitted.status !== 'ready') return;
      try {
        const limited = exhausted(2, abort.signal);
        if (cancelled) abort.abort();
        expect(await admitted.job.advance(limited)).toEqual({ ok: false, reason: cancelled ? 'cancelled' : 'capacity' });
      } finally {
        admitted.job.cancel();
      }
    }
  });

  it('suppresses an initial continuation cancelled during its checked installation', async () => {
    const abort = new AbortController(),
      initialOperation = operation(1, 30_000, abort.signal),
      admitted = await createNativeSectionExplorationJob({ request: request(), operation: initialOperation });
    expect(admitted.status, admitted.status !== 'ready' ? admitted.reason : '').toBe('ready');
    if (admitted.status !== 'ready') return;
    const stopped = abortDuringInstallation(initialOperation, abort),
      result = await admitted.job.advance(initialOperation);
    expect(stopped()).toBe(true);
    expect(result).toEqual({ ok: false, reason: 'cancelled' });
    expect(result).not.toHaveProperty('value');
    expect(admitted.job.session.view()).toEqual({ ok: false, reason: 'cancelled' });
    admitted.job.cancel();
  });

  it('invalidates the captured source when an authored name changes', () => {
    const original = request(),
      owned = ownNativeSectionExplorationRequest(original);
    original.input.scene!.points[0].name = 'Changed';
    expect(() => owned.assertCurrent()).toThrow('Native exploration source changed');
  });

  it('keeps zero-budget admission inconclusive before any native branch is issued', async () => {
    const admitted = await createNativeSectionExplorationJob({ request: request(), operation: operation(0, 0) });
    expect(admitted.status).toBe('inconclusive');
  });
});
