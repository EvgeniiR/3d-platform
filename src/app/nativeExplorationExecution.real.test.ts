/** Real source and proof authority: this consumer control uses no mocked issuer or stored proof. */
import { expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { canonicalFaces } from '../solve/solveInputFaces';
import type { ExplorationCompletion, ExplorationResult, ExplorationView } from '../solve/exploration/types';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import * as nativeFacade from '../solve/exploration/nativeSectionFacade';
import type { NativeSectionExplorationJob, NativeSectionExplorationOperation } from '../solve/exploration/nativeSectionFacade';
import { captureCompletedExplorationIntent } from './explorationIntent';
import type { ExplorationClientRequest, NativeExplorationCommand } from './explorationProtocol';
import { createNativeExplorationExecutor } from './nativeExplorationExecution';
import { captureNativeExplorationProgress } from './solutionProgressIntent';
import { solutionProofFingerprint } from './solutionProgress';
import { isStoredNativeExplorationProgress } from './solutionProgressTypes';

type Language = NativeSectionExplorationLanguage;
type View = ExplorationView<Language>;
const checked = <T>(result: ExplorationResult<T>): T => {
  if (!result.ok) throw Error(result.reason);
  return result.value;
};
function request(): ExplorationClientRequest {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  return {
    key: 'real-native-restoration',
    locale: 'ru',
    kind: 'section',
    input: canonicalFaces({
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
      method: 'synthetic',
      scale: { kind: 'plain' },
    }),
    constraints: { method: 'synthetic' },
  };
}
const budget = () => ({ wallMilliseconds: 30_000, deadlineAt: performance.timeOrigin + performance.now() + 30_000 });
function operation(sequence: number): NativeSectionExplorationOperation {
  const made = nativeFacade.createNativeSectionExplorationOperation({
    binding: { requestKey: 'real-native-restoration', workerEpoch: 1, sequence, locale: 'ru' },
    ...budget(),
  });
  if (made.status !== 'ready') throw Error(made.reason);
  return made.operation;
}
async function twoFacts(job: NativeSectionExplorationJob, view: View, next: () => NativeSectionExplorationOperation): Promise<View> {
  for (let turn = 0; turn < 64 && view.proven.length < 2; turn++) {
    const choice = view.choices[0];
    if (!choice) throw Error('A real remaining native obligation has no issued action');
    view = checked(await job.choose(next(), view.state, choice.ref));
  }
  expect(view.proven).toHaveLength(2);
  expect(view.history.filter((event) => event.kind === 'perform' && !event.automatic)).toHaveLength(2);
  return view;
}
function areaRule(completion: ExplorationCompletion<Language>): string {
  const proof = completion.evidence.proof,
    applications = new Map(proof.applications.map((app) => [app.id, app])),
    root = applications.get(proof.root.app)!;
  const area = root.premises.find((ref) => applications.get(ref.app)!.outputs[ref.output].kind === 'polygon-area-sq');
  if (!area) throw Error('The checked native publication has no actual area premise');
  return applications.get(area.app)!.rule;
}

it('restores two genuine multi-step native histories in one command and continues under a fresh operation', async () => {
  setAppLocale('ru');
  const original = request(),
    initial = operation(1);
  let oldJob: NativeSectionExplorationJob | undefined;
  const freshJobs: NativeSectionExplorationJob[] = [];
  try {
    const admitted = await nativeFacade.createNativeSectionExplorationJob({ request: original, operation: initial });
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    oldJob = admitted.job;
    let view = checked(await oldJob.view(initial));
    for (let turn = 0; turn < 3 && view.status === 'pending'; turn++) view = checked(await oldJob.advance(initial));
    expect(view.status).toBe('ready');
    let sequence = 1;
    const next = () => operation(++sequence);
    const rectangle = view.choices.find((choice) => choice.action.kind === 'section-area-method' && choice.action.method === 'rectangle');
    if (!rectangle) throw Error('No genuine rectangle approach was retained');
    view = checked(await oldJob.choose(next(), view.state, rectangle.ref));
    view = await twoFacts(oldJob, view, next);
    const selectedPrefix = view,
      completion = checked(await oldJob.complete(next(), view.state));
    expect(completion.solution.answerTex).toBe('S = 25');
    expect(areaRule(completion)).toBe('section.area-rectangle');
    const selected = captureCompletedExplorationIntent(selectedPrefix, completion);
    if (!selected || !isStoredNativeExplorationProgress(selected)) throw Error('The real native selection did not produce durable intent');
    expect(selected.history.some((event) => event.automatic)).toBe(true);
    view = checked(await oldJob.backtrack(next(), completion.state, oldJob.session.root));
    const fan = view.choices.find((choice) => choice.action.kind === 'section-area-method' && choice.action.method === 'fan');
    if (!fan) throw Error('No genuine fan approach was retained');
    view = checked(await oldJob.choose(next(), view.state, fan.ref));
    view = await twoFacts(oldJob, view, next);
    const active = captureNativeExplorationProgress(view),
      oldSession = view.binding.session,
      oldState = view.state;
    oldJob.cancel();

    const operations: NativeSectionExplorationOperation[] = [];
    // Transparent observation of actual factories: no module replacement or new authority.
    const execute = createNativeExplorationExecutor({
      createNativeSectionExplorationOperation(options) {
        const made = nativeFacade.createNativeSectionExplorationOperation(options);
        if (made.status === 'ready') operations.push(made.operation);
        return made;
      },
      async createNativeSectionExplorationJob(options) {
        const made = await nativeFacade.createNativeSectionExplorationJob(options);
        if (made.status === 'ready') freshJobs.push(made.job);
        return made;
      },
    });
    const restore = { kind: 'native' as const, selected, active },
      saved = structuredClone(restore);
    const restored = await execute({
      type: 'native-create',
      key: original.key,
      epoch: 2,
      sequence: 1,
      request: original,
      budget: budget(),
      restore,
    });
    expect(
      restored.type,
      JSON.stringify({
        phase: 'restore-independent-native-histories',
        result: restored.type === 'rejected' ? restored : { type: restored.type },
        accounting: operations.map(nativeFacade.nativeSectionExplorationOperationAccounting),
      }),
    ).toBe('native-restored');
    if (restored.type !== 'native-restored' || !restored.selected) throw Error('The genuine compound native recovery was refused');
    expect(operations).toHaveLength(1);
    expect(freshJobs).toHaveLength(1);
    expect(restored.view.binding.session).not.toBe(oldSession);
    expect(restored.view.state).not.toBe(oldState);
    expect(captureNativeExplorationProgress(restored.view)).toEqual(active);
    expect(restored.selected.solution.answerTex).toBe('S = 25');
    expect(areaRule(restored.selected)).toBe('section.area-rectangle');
    expect(solutionProofFingerprint(restored.selected.solution, restored.selected.evidence)).toBe(
      solutionProofFingerprint(completion.solution, completion.evidence),
    );
    const semantic = ({ kind, target, action, automatic }: (typeof restored.selected.automatic)[number]) => ({
      kind,
      target,
      action,
      automatic,
    });
    expect(restored.selected.automatic.map(semantic)).toEqual(selected.history.filter((event) => event.automatic));
    expect(restore).toEqual(saved);
    const allowance = nativeFacade.nativeSectionExplorationOperationAccounting(operations[0]);
    if (!allowance.context || !allowance.source) throw Error('The owned restore operation has no context or source accounting');
    expect(allowance.context.phases.native.calls).toBeGreaterThan(0);
    expect(allowance.context.phases.publication.calls).toBeGreaterThan(0);
    expect(allowance.source.work).toBeGreaterThan(0);
    expect(allowance.source.guardWork).toBeGreaterThan(0);
    expect(allowance.qualificationAttempts?.compilations).toBeLessThanOrEqual(3);
    expect(allowance.qualificationAttempts?.continuations).toBeLessThanOrEqual(3);
    console.log(
      'NATIVE_RESTORE_ACCOUNTING ' +
        JSON.stringify({
          source: allowance.source,
          qualificationAttempts: allowance.qualificationAttempts,
          publication: allowance.publication,
        }),
    );

    let current = restored.view,
      commandSequence = 1;
    for (let turn = 0; turn < 16 && current.proven.length === 2; turn++) {
      const choice = current.choices[0];
      if (!choice) throw Error('The freshly restored active prefix cannot continue');
      const command: NativeExplorationCommand = {
        type: 'native-action',
        key: original.key,
        epoch: 2,
        sequence: ++commandSequence,
        session: current.binding.session,
        budget: budget(),
        operation: { type: 'choose', state: current.state.id, choice: choice.ref.id },
      };
      const response = await execute(command);
      if (response.type !== 'native-view') throw Error('A fresh teacher action could not continue the restored prefix');
      current = response.view;
    }
    expect(current.proven).toHaveLength(3);
    expect(current.history.slice(0, active.history.length).map(semantic)).toEqual(active.history);
    expect(operations.length).toBeGreaterThan(1);
    expect(new Set(operations).size).toBe(operations.length);
  } finally {
    oldJob?.cancel();
    freshJobs.forEach((job) => job.cancel());
    setAppLocale('ru');
  }
}, 180_000);

it('freshly restores an identical completed fan selection and active history in one command', async () => {
  setAppLocale('ru');
  const original = request(),
    initial = operation(1),
    freshJobs: NativeSectionExplorationJob[] = [];
  let oldJob: NativeSectionExplorationJob | undefined;
  try {
    const admitted = await nativeFacade.createNativeSectionExplorationJob({ request: original, operation: initial });
    if (admitted.status !== 'ready') throw Error(admitted.reason);
    oldJob = admitted.job;
    let view = checked(await oldJob.view(initial));
    for (let turn = 0; turn < 3 && view.status === 'pending'; turn++) view = checked(await oldJob.advance(initial));
    const fan = view.choices.find((choice) => choice.action.kind === 'section-area-method' && choice.action.method === 'fan');
    if (!fan) throw Error('The real source has no checked fan argument');
    let sequence = 1;
    const next = () => operation(++sequence);
    view = checked(await oldJob.choose(next(), view.state, fan.ref));
    view = await twoFacts(oldJob, view, next);
    const prefix = view,
      manualActive = captureNativeExplorationProgress(prefix),
      completionOperation = next(),
      completionResult = await oldJob.complete(completionOperation, view.state);
    expect(
      completionResult.ok,
      JSON.stringify({
        phase: 'prepare-completed-fan',
        result: completionResult.ok ? 'ready' : completionResult,
        accounting: nativeFacade.nativeSectionExplorationOperationAccounting(completionOperation),
      }),
    ).toBe(true);
    const completion = checked(completionResult),
      selected = captureCompletedExplorationIntent(prefix, completion);
    if (!selected || !isStoredNativeExplorationProgress(selected)) throw Error('The real completed fan has no durable native intent');
    view = checked(await oldJob.view(next(), completion.state));
    const completedActive = captureNativeExplorationProgress(view),
      oldSession = view.binding.session,
      oldState = view.state;
    expect(completedActive).toEqual(selected);
    expect(completedActive.history.some((event) => event.automatic)).toBe(true);
    expect(view.status).toBe('complete');
    expect(completion.solution.answerTex).toBe('S = 25');
    expect(areaRule(completion)).toBe('section.area-fan');
    oldJob.cancel();

    // The ordinary UI keeps its manual prefix; the complete identical record is a separate valid intent.
    for (const variant of [
      { name: 'original-manual-prefix', active: manualActive, status: 'ready' },
      { name: 'identical-completed-history', active: completedActive, status: 'complete' },
    ] as const) {
      const operations: NativeSectionExplorationOperation[] = [],
        jobsBefore = freshJobs.length;
      const execute = createNativeExplorationExecutor({
        createNativeSectionExplorationOperation(options) {
          const made = nativeFacade.createNativeSectionExplorationOperation(options);
          if (made.status === 'ready') operations.push(made.operation);
          return made;
        },
        async createNativeSectionExplorationJob(options) {
          const made = await nativeFacade.createNativeSectionExplorationJob(options);
          if (made.status === 'ready') freshJobs.push(made.job);
          return made;
        },
      });
      const restore = { kind: 'native' as const, selected, active: variant.active },
        saved = structuredClone(restore),
        restored = await execute({
          type: 'native-create',
          key: original.key,
          epoch: 2,
          sequence: 1,
          request: original,
          budget: budget(),
          restore,
        });
      expect(
        restored.type,
        JSON.stringify({
          phase: 'restore-completed-fan',
          variant: variant.name,
          result: restored.type === 'rejected' ? restored : { type: restored.type },
          accounting: operations.map(nativeFacade.nativeSectionExplorationOperationAccounting),
        }),
      ).toBe('native-restored');
      if (restored.type !== 'native-restored' || !restored.selected)
        throw Error('The real completed fan restore was refused: ' + variant.name);
      expect(operations).toHaveLength(1);
      expect(freshJobs.length - jobsBefore).toBe(1);
      expect(restored.view.binding.session).not.toBe(oldSession);
      expect(restored.view.state).not.toBe(oldState);
      expect(restored.view.state).not.toBe(prefix.state);
      expect(restored.view.status).toBe(variant.status);
      expect(captureNativeExplorationProgress(restored.view)).toEqual(variant.active);
      if (variant.status === 'ready') expect(restored.view.proven).toHaveLength(2);
      expect(restored.selected.solution).not.toBe(completion.solution);
      expect(restored.selected.evidence).not.toBe(completion.evidence);
      expect(restored.selected.solution.answerTex).toBe('S = 25');
      expect(areaRule(restored.selected)).toBe('section.area-fan');
      expect(solutionProofFingerprint(restored.selected.solution, restored.selected.evidence)).toBe(
        solutionProofFingerprint(completion.solution, completion.evidence),
      );
      expect(restore).toEqual(saved);
      console.log(
        'NATIVE_COMPLETED_FAN_RESTORE_ACCOUNTING ' +
          JSON.stringify({ variant: variant.name, accounting: nativeFacade.nativeSectionExplorationOperationAccounting(operations[0]) }),
      );
    }
  } finally {
    oldJob?.cancel();
    freshJobs.forEach((job) => job.cancel());
    setAppLocale('ru');
  }
}, 180_000);
