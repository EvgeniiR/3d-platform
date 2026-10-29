import { readablePayload } from '../test/documentPayload';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unitScale } from '../math/dimension';
import { setAppLocale } from '../i18n/locale';
import { argumentIntentIdentity, argumentSelectionKey } from '../solve/argumentSelection/codec';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { publicationPayload, DOCUMENT_VERSION } from './document';
import { parseDocument, readDocumentFile } from './persist';
import { decodeSolutionProgress } from './solutionProgressCodec';
import { argumentProgressTask } from './solutionProgress.argument.testSupport';
import { createInitialState, reducer, toDocumentState } from './store';
import { executeSolverCommand } from './solverExecution';
import { createSolverService, type SolverWorker } from './solverService';
import type { SolverRequest, SolverCommand, SolverResponse } from './solverProtocol';
import { MemorySceneRepository } from './memoryRepository';
import { CloudSync } from './cloud';
import { MemoryCloudBackend, cloudDraft, emptyMemoryCloudAccount } from '../testing/memoryCloud';
import { shareRecord } from './share';
import * as solvers from '../solve/solvers';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
function request(state: ReturnType<typeof argumentProgressTask>['state'], check: 'restore' | 'recheck' = 'restore'): SolverRequest {
  const selected = state.solutionProgress!.walkthrough!.selection;
  if (selected.kind !== 'argument') throw Error('Missing argument');
  const input = { ...assembleSolveInput(state), method: state.solutionMethod, scale: state.scale };
  return {
    key: JSON.stringify([state.documentId, input, argumentSelectionKey(selected.argument)], (_, v) =>
      typeof v === 'bigint' ? String(v) : v,
    ),
    kind: state.taskKind,
    input,
    locale: 'ru',
    selection: { ...selected, check },
  };
}
function run(asked: SolverRequest) {
  const responses: SolverResponse[] = [];
  executeSolverCommand(structuredClone({ id: 1, request: asked }), (response) => responses.push(structuredClone(response)));
  return responses;
}

describe('durable selected arguments', () => {
  it.each([
    ['cube-distance-point-plane', 'synthetic'],
    ['pyramid4-volume', 'synthetic'],
    ['prism6-distance-plane', 'volume'],
  ] as const)(
    'round trips %s through the document codec and fresh ordinary worker without optimizing the selected method',
    async (id, method) => {
      const { state, publication } = argumentProgressTask(id, method);
      const saved = toDocumentState(state);
      const file = await readDocumentFile(new File([JSON.stringify(saved)], 'lesson.json'));
      expect(file.kind).toBe('document');
      if (file.kind !== 'document') throw Error('Failed file import');
      const reopened = reducer(createInitialState(), { type: 'apply-document', document: file.document });
      expect(reopened).toMatchObject({ solved: false, revealed: 0, hideAnswer: true });
      expect(reopened.solutionProgress).toEqual(saved.solutionProgress);
      const selectedSolve = vi.spyOn(solvers, 'solve');
      const selectedAmong = vi.spyOn(solvers, 'solveAmong');
      const responses = run(request(reopened)),
        selected = responses[0];
      expect(selected.type).toBe('selected');
      if (selected.type !== 'selected' || !selected.outcome.ok) throw Error('Argument restore failed');
      expect(selected.outcome.solution).toEqual(publication.solution);
      expect(selected.argument?.intent).toEqual(publication.intent);
      expect(selectedSolve.mock.calls.every(([, input]) => input.method !== method)).toBe(true);
      expect(selectedAmong.mock.calls.every(([, input]) => input.method !== method)).toBe(true);
      expect(responses[1].type).toBe('methods');
      if (responses[1].type === 'methods') expect(responses[1].methods.find((option) => option.method === method)?.available).toBe(true);
      expect(publicationPayload(saved).solutionProgress).toBeUndefined();
      expect(shareRecord(saved, saved.scene.title).payload.solutionProgress).toEqual(saved.solutionProgress);
    },
  );

  it('retains intent across a dimension range until an explicit same-argument recheck succeeds', () => {
    const { state, publication } = argumentProgressTask();
    const solve = vi.spyOn(solvers, 'solve'),
      fallback = vi.spyOn(solvers, 'solveAmong');
    for (const edge of ['2', '3', '7', '11']) {
      const changed = reducer(state, { type: 'set-template-param', key: 'a', value: edge });
      expect(changed.solutionProgress).toEqual(state.solutionProgress);
      expect(changed.solved).toBe(false);
      solve.mockClear();
      fallback.mockClear();
      expect(run(request(changed))).toMatchObject([{ type: 'argument-refused', argument: { status: 'stale' } }]);
      expect(solve).not.toHaveBeenCalled();
      expect(fallback).not.toHaveBeenCalled();
      const selected = run(request(changed, 'recheck'))[0];
      if (selected.type !== 'selected' || !selected.argument) throw Error('Fresh recheck failed');
      expect(argumentIntentIdentity(selected.argument.intent)).toBe(argumentIntentIdentity(publication.intent));
      expect(argumentSelectionKey(selected.argument.intent)).not.toBe(argumentSelectionKey(publication.intent));
      expect(changed.solutionProgress).toEqual(state.solutionProgress);
      const undo = reducer(changed, { type: 'undo' });
      expect(run(request(undo))[0].type).toBe('selected');
    }
  });

  it('publishes current point names, language and units without rebinding the mathematical source', () => {
    const { state, publication } = argumentProgressTask();
    const renamed = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const selected = run({ ...request({ ...renamed, scale: unitScale('cm') }), locale })[0];
      if (selected.type !== 'selected' || !selected.outcome.ok) throw Error('Named argument failed');
      expect(selected.argument?.intent.sourceFingerprint).toBe(publication.intent.sourceFingerprint);
      expect(selected.outcome.solution.question).toContain('X');
      expect(selected.outcome.solution.question).not.toBe(publication.solution.question);
      expect(selected.outcome.solution.steps.map((step) => step.title).join()).not.toBe('');
      expect(selected.outcome.solution.answerTex).toContain(locale === 'ru' ? 'см' : 'cm');
    }
  });

  it('recovers unknown revisions without fallback and rejects malformed new records through unreadable-document handling', () => {
    const { state, publication } = argumentProgressTask();
    const saved = toDocumentState(state),
      original = publication.intent;
    const future = structuredClone(original);
    (future.nodes[0] as { revision: number }).revision = 65535;
    const progress = {
      ...saved.solutionProgress!,
      walkthrough: { ...saved.solutionProgress!.walkthrough!, selection: { kind: 'argument', argument: future } },
    };
    const parsed = parseDocument({ ...saved, solutionProgress: progress });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw Error('Recoverable intent rejected');
    const reopened = reducer(createInitialState(), { type: 'apply-document', document: parsed.document });
    const solve = vi.spyOn(solvers, 'solve'),
      fallback = vi.spyOn(solvers, 'solveAmong');
    expect(run(request(reopened))).toMatchObject([{ type: 'argument-refused', argument: { status: 'unsupported' } }]);
    expect(solve).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
    expect(reopened.solutionProgress?.walkthrough?.selection).toEqual(progress.walkthrough.selection);
    for (const selection of [
      { kind: 'future' },
      { kind: 'argument', argument: { ...original, profile: 'future' } },
      { kind: 'argument', argument: { ...original, proof: 'untrusted' } },
    ]) {
      const invalid = parseDocument({
        ...saved,
        solutionProgress: { ...saved.solutionProgress, walkthrough: { ...saved.solutionProgress!.walkthrough, selection } },
      });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) expect(invalid.errors.some(({ path }) => path === 'solutionProgress')).toBe(true);
    }
    const oversized = {
      ...saved.solutionProgress!,
      source: { ...saved.solutionProgress!.source, segments: Array.from({ length: 500 }, (_, n) => `${n}-${'я'.repeat(70)}`) },
    };
    expect(decodeSolutionProgress(oversized, new Set(state.scene.points.map((p) => p.id)))).toEqual({
      status: 'refused',
      reason: 'capacity',
    });
    expect(parseDocument({ ...saved, solutionProgress: oversized }).ok).toBe(false);
    expect(parseDocument({ ...saved, version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
    expect(parseDocument({ ...saved, version: 27, solutionProgress: undefined }).ok).toBe(true);
  });

  it('retains a concrete selected argument when a goal edit automatically normalizes the method', () => {
    const { state } = argumentProgressTask('prism6-distance-plane', 'volume');
    const saved = structuredClone(state.solutionProgress);
    const changed = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    expect(changed.solutionMethod).not.toBe(state.solutionMethod);
    expect(changed.solutionProgress).toEqual(saved);
    const solve = vi.spyOn(solvers, 'solve'),
      fallback = vi.spyOn(solvers, 'solveAmong');
    expect(run(request(changed))).toMatchObject([{ type: 'argument-refused', argument: { status: 'stale' } }]);
    expect(solve).not.toHaveBeenCalled();
    expect(fallback).not.toHaveBeenCalled();
    expect(changed.solutionProgress).toEqual(saved);
    expect(reducer(changed, { type: 'automatic-solution-choice' }).solutionProgress).toBeNull();
  });

  it('stores the chosen argument through local and cloud draft/named payloads', async () => {
    const { state } = argumentProgressTask('pyramid4-volume');
    const saved = toDocumentState({ ...state, scene: { ...state.scene, title: 'Prepared argument' } }),
      repository = new MemorySceneRepository().inScope('account:teacher');
    const account = emptyMemoryCloudAccount(),
      backend = new MemoryCloudBackend('teacher', account, new Map());
    await repository.saveDraft(saved);
    await repository.saveScene(saved, null);
    await new CloudSync(repository, backend, () => {}).run();
    expect(cloudDraft(account)?.payload.solutionProgress).toEqual(saved.solutionProgress);
    const second = new MemorySceneRepository().inScope('account:teacher');
    await new CloudSync(second, backend, () => {}).run();
    expect(readablePayload(await second.getScene(saved.documentId)).solutionProgress).toEqual(saved.solutionProgress);
  });

  it('makes Automatic an explicit disclosure reset and preserves the independent Explorer prefix', () => {
    const { state } = argumentProgressTask();
    const active = {
      version: 'guided-solution-exploration-v1',
      profile: 'native-section-area-exploration-v1',
      actions: 'native-section-school-actions-v1',
      method: 'synthetic',
      history: [],
    } as const;
    const prepared = {
      ...state,
      solved: true,
      revealed: 1,
      hideAnswer: false,
      solutionProgress: { ...state.solutionProgress!, exploration: { ...active, history: [] } },
    };
    const next = reducer(prepared, { type: 'automatic-solution-choice' });
    expect(next).toMatchObject({ solved: false, revealed: 0, activeStepId: null, stepPlaneId: null, hideAnswer: true });
    expect(next.solutionProgress?.walkthrough).toBeUndefined();
    expect(next.solutionProgress?.exploration).toEqual(active);
    expect(next.history).toBe(prepared.history);
    expect(reducer(state, { type: 'set-solution-method', method: 'coordinate' }).solutionProgress).toBeNull();
  });
});

it('rejects stale, cancelled and different exact-selector responses at the ordinary transport boundary', () => {
  const { state, publication } = argumentProgressTask(),
    asked = request(state);
  const workers: (SolverWorker & { commands: SolverCommand[] })[] = [];
  const service = createSolverService(() => {
    const worker = {
      onmessage: null,
      onerror: null,
      onmessageerror: null,
      commands: [] as SolverCommand[],
      postMessage(command: SolverCommand) {
        this.commands.push(command);
      },
      terminate() {},
    };
    workers.push(worker);
    return worker;
  });
  service.request(asked);
  const first = workers[0],
    deliver = first.onmessage!,
    command = first.commands[0];
  const good = {
    id: command.id,
    key: asked.key,
    type: 'selected' as const,
    outcome: { ok: true as const, solution: publication.solution, diagnostics: publication.diagnostics },
    argument: { status: 'published' as const, selectionKey: argumentSelectionKey(publication.intent), intent: publication.intent },
  };
  deliver({
    data: { ...good, argument: { ...good.argument, selectionKey: `${good.argument.selectionKey}x` } },
  } as MessageEvent<SolverResponse>);
  expect(service.getSnapshot().outcome).toBeNull();
  service.cancel();
  service.request({ ...asked, key: `${asked.key}:new-epoch`, locale: 'en' });
  deliver({ data: good } as MessageEvent<SolverResponse>);
  expect(service.getSnapshot().outcome).toBeNull();
  expect(service.getSnapshot().key).toBe(`${asked.key}:new-epoch`);
  service.dispose();
});
