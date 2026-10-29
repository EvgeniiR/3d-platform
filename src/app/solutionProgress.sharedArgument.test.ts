import { beforeAll, describe, expect, it, vi } from 'vitest';
import { proofSemanticSignature } from '../solve/claim/proofQuality';
import { incrementalGeometryFixtures } from '../solve/planning/incrementalGeometryFixtures.testSupport';
import * as searchFactory from '../solve/planning/incrementalSearch';
import { expectOk, openSession, walkToCompletion } from '../solve/exploration/schoolProofExploration.testSupport';
import { encodeDocumentPayload } from './documentPayload';
import { createExplorationExecutor } from './explorationExecution';
import type { ExplorationResponse } from './explorationProtocol';
import { MemorySceneRepository } from './memoryRepository';
import { parseDocument } from './persist';
import {
  captureExplorationProgress,
  captureSolutionSource,
  captureWalkthroughProgress,
  restoreWalkthroughProgress,
  SOLUTION_PROGRESS_LIMITS,
  solutionSourceFingerprint,
  validateSolutionProgressCapture,
} from './solutionProgress';
import { decodeSolutionProgress } from './solutionProgressCodec';
import type { StoredSchoolProofExplorationProgress, StoredSolutionProgress } from './solutionProgressTypes';
import { encodeSolutionProgress } from './solutionProgressWire';
import { createInitialState, toDocumentState, type AppState } from './store';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
interface MutablePayload {
  exploration?: Record<string, unknown>;
  walkthrough: { selection: { exploration: Record<string, unknown> } };
}

function cubeProgress() {
  const input = incrementalGeometryFixtures[1].input();
  const request = { kind: 'angle-planes' as const, input, constraints: { method: 'synthetic' as const } };
  const { session, view } = openSession(request);
  let active: StoredSchoolProofExplorationProgress | undefined;
  const done = walkToCompletion(session, view, undefined, (current) => {
    if (!active && current.history.length >= 2) active = captureExplorationProgress(current);
  });
  const completion = expectOk(session.complete(done.state));
  const selected = captureExplorationProgress(done);
  if (!active || !selected.argument || !active.argument) throw Error('The cube must retain both concrete proof seeds');
  const state: AppState = {
    ...createInitialState(),
    scene: input.scene!,
    templateId: 'cube',
    templateParams: { a: '6' },
    taskKind: 'angle-planes',
    solutionMethod: 'synthetic',
    slots: { plane1: ['A', 'B', 'C1'], plane2: ['A', 'B1', 'D'] },
    solved: true,
    walkthrough: 'card',
    revealed: completion.solution.steps.length,
    activeStepId: completion.solution.steps[0].id,
    hideAnswer: false,
  };
  const progress: StoredSolutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'walkthrough',
    exploration: active,
    walkthrough: captureWalkthroughProgress(
      state,
      completion.solution,
      { kind: 'exploration', exploration: selected },
      completion.evidence,
    ),
  };
  session.cancel();
  return { state, progress, request, selected, active, completion };
}

describe('exact sibling argument packaging', () => {
  let fixture: ReturnType<typeof cubeProgress>;
  beforeAll(() => {
    fixture = cubeProgress();
  });

  it('saves the actual cube selection and a different active history, then freshly reconstructs both without rediscovery', async () => {
    const { state, progress, selected, active, completion } = fixture;
    expect(active.history).not.toEqual(selected.history);
    expect(active.argument).toEqual(selected.argument);
    const wire = encodeSolutionProgress(progress);
    expect(wire.walkthrough?.selection).toMatchObject({ exploration: { argumentFromActive: true } });
    const duplicated = JSON.parse(JSON.stringify(wire));
    delete duplicated.walkthrough.selection.exploration.argumentFromActive;
    duplicated.walkthrough.selection.exploration.argument = selected.argument;
    expect(bytes(duplicated)).toBeGreaterThan(SOLUTION_PROGRESS_LIMITS.bytes);
    expect(bytes(wire)).toBeLessThan(SOLUTION_PROGRESS_LIMITS.bytes);
    expect(encodeSolutionProgress(wire)).toEqual(wire);
    const captured = validateSolutionProgressCapture(progress, state);
    expect(captured).toEqual({ status: 'ready', progress });
    if (captured.status !== 'ready') throw Error(captured.reason);
    const document = toDocumentState({ ...state, solutionProgress: captured.progress });
    const repository = new MemorySceneRepository();
    await repository.saveDraft(document);
    const draft = await repository.getDraft();
    if (!draft || draft.incompatible) throw Error('The selected cube must have a readable saved draft');
    const payload = encodeDocumentPayload(draft.payload);
    const parsed = parseDocument(JSON.parse(JSON.stringify(payload)));
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.warnings).toEqual([]);
    expect(parsed.document.solutionProgress).toEqual(progress);
    const restored = parsed.document.solutionProgress!;
    const restoredSelected = restored.walkthrough!.selection;
    if (restoredSelected.kind !== 'exploration' || restoredSelected.exploration.profile !== 'checked-school-proof-v1')
      throw Error('The selected school intent must survive');
    if (restored.exploration?.profile !== 'checked-school-proof-v1') throw Error('The independent active intent must survive');
    expect(restoredSelected.exploration.argument).not.toBe(restored.exploration.argument);
    expect(restoredSelected.exploration.argument?.nodes).not.toBe(restored.exploration.argument?.nodes);

    const rediscover = vi.spyOn(searchFactory, 'createIncrementalSearch').mockImplementation(() => {
      throw Error('Saved concrete arguments must reconstruct before automatic search');
    });
    try {
      const execute = createExplorationExecutor();
      const binding = { key: 'durable-cube', epoch: 1 };
      let response: ExplorationResponse = execute({
        type: 'create',
        ...binding,
        sequence: 1,
        request: { ...fixture.request, key: binding.key, locale: 'en' },
        selected: restoredSelected.exploration,
        resume: restored.exploration.history,
        focus: restored.exploration.activeGoal,
        argument: restored.exploration.argument,
      });
      for (let slice = 0; slice < 8 && response.type === 'view' && response.restoring; slice++)
        response = execute({ type: 'advance', ...binding, sequence: slice + 2, session: response.view.binding.session });
      if (response.type !== 'view' || !response.restoredSelection) throw Error(JSON.stringify(response));
      expect(response.restoring).toBe(false);
      expect(captureExplorationProgress(response.view)).toEqual(active);
      expect(response.restoredSelection.solution).toEqual(completion.solution);
      expect(proofSemanticSignature(response.restoredSelection.evidence.proof)).toBe(proofSemanticSignature(completion.evidence.proof));
      const disclosure = restoreWalkthroughProgress(
        restored.walkthrough!,
        response.restoredSelection.solution,
        response.restoredSelection.evidence,
      );
      expect(disclosure.status).toBe('ready');
      if (disclosure.status === 'ready') expect(disclosure.reveal).toMatchObject({ revealed: state.revealed, hideAnswer: false });
      expect(rediscover).not.toHaveBeenCalled();
    } finally {
      rediscover.mockRestore();
    }
  });

  it('rejects dangling, malformed, recursive and conflicting aliases rather than losing either argument', () => {
    const wire = encodeSolutionProgress(fixture.progress);
    const points = new Set(fixture.state.scene.points.map(({ id }) => id));
    for (const alias of [false, null, 0, 'active', { argumentFromActive: true }]) {
      const malformed = JSON.parse(JSON.stringify(wire));
      malformed.walkthrough.selection.exploration.argumentFromActive = alias;
      expect(decodeSolutionProgress(malformed, points)).toMatchObject({ status: 'refused', reason: 'invalid' });
    }
    for (const mutate of [
      (raw: MutablePayload) => delete raw.exploration,
      (raw: MutablePayload) => delete raw.exploration!.argument,
      (raw: MutablePayload) => (raw.exploration!.argumentFromActive = true),
      (raw: MutablePayload) => (raw.walkthrough.selection.exploration.argument = fixture.selected.argument),
      (raw: MutablePayload) => (raw.walkthrough.selection.exploration.actions = 'school-proof-steps-v1'),
      (raw: MutablePayload) => (raw.walkthrough.selection.exploration.argumentFromSelected = true),
    ]) {
      const malformed = JSON.parse(JSON.stringify(wire));
      mutate(malformed);
      expect(decodeSolutionProgress(malformed, points)).toMatchObject({ status: 'refused', reason: 'invalid' });
    }
  });

  it('shares an exact argument independently of whether the two histories have a common prefix', () => {
    for (const history of [fixture.selected.history, []]) {
      const progress = { ...fixture.progress, exploration: { ...fixture.active, history } };
      const wire = encodeSolutionProgress(progress);
      expect(wire.walkthrough?.selection).toMatchObject({ exploration: { argumentFromActive: true } });
      expect(decodeSolutionProgress(JSON.parse(JSON.stringify(wire)), new Set(fixture.state.scene.points.map(({ id }) => id)))).toEqual({
        status: 'ready',
        progress,
      });
    }
  });

  it('compares the entire selector and honestly refuses two distinct over-budget arguments', () => {
    const progress = structuredClone(fixture.progress);
    const selection = progress.walkthrough!.selection;
    if (selection.kind !== 'exploration' || selection.exploration.profile !== 'checked-school-proof-v1' || !selection.exploration.argument)
      throw Error('Expected the real selected angle argument');
    selection.exploration.argument = {
      ...selection.exploration.argument,
      owner: {
        ...selection.exploration.argument.owner,
        names: selection.exploration.argument.owner.names!.map((entry, index) => (index === 0 ? { ...entry, name: 'W' } : entry)),
      },
    };
    expect(selection.exploration.argument.sourceFingerprint).toBe(fixture.active.argument!.sourceFingerprint);
    const wire = encodeSolutionProgress(progress);
    expect(wire.walkthrough?.selection).not.toHaveProperty('exploration.argumentFromActive');
    expect(bytes(wire)).toBeGreaterThan(SOLUTION_PROGRESS_LIMITS.bytes);
    expect(validateSolutionProgressCapture(progress, fixture.state)).toEqual({ status: 'refused', reason: 'capacity' });
  });

  it('advances version32 lessons by identity and protects the extended wire grammar with the new version', () => {
    const document = toDocumentState(fixture.state);
    const parsed = parseDocument({ ...document, version: 32 });
    if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
    expect(parsed.document).toEqual({ ...document, version: 34 });
    expect(parseDocument({ ...document, version: 35 }).ok).toBe(false);
  });
});
