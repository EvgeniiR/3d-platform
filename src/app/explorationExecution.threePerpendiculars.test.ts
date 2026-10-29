import { expect, it } from 'vitest';
import { createExplorationExecutor } from './explorationExecution';
import { captureExplorationProgress } from './solutionProgressIntent';
import { captureCompletedExplorationIntent } from './explorationIntent';
import { isStoredSchoolProofExplorationProgress, type StoredSchoolProofExplorationProgress } from './solutionProgressTypes';
import type { ExplorationClientRequest } from './explorationProtocol';
import { yieldSweep } from '../test/sweep';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { parseExact } from '../math/parse';
import { replay } from '../solve/claim/replay';
import { FIGURE_AUTHORITY } from '../solve/rules/figureSources';
import { preparePointLine } from '../solve/pointLine/prepare';
import { pointLineGoalPolicy } from '../solve/pointLine/solve';
import { POINT_LINE_RULES } from '../solve/pointLine/registry';
import {
  adoptSchoolProofs,
  createSolutionExploration,
  createSolutionExplorationRecovery,
  sameSchoolProofChoice,
  schoolProofSearchJob,
  type SchoolProofTransfer,
} from '../solve/exploration/index';
import { searchStateOf, searchWave } from '../solve/exploration/schoolProofSearch';
import { projectSchoolProof } from '../solve/exploration/schoolProofProjection';
import { expectOk, walkToCompletion, type SchoolSession } from '../solve/exploration/schoolProofExploration.testSupport';
import type { ExplorationRequest } from '../solve/exploration/types';

it('cold-restores a completed three-perpendiculars lesson and its independent focused partial prefix with one discovery session', async () => {
  const request: ExplorationRequest = {
    kind: 'distance-point-line',
    input: {
      ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A1'], line: ['B', 'D'] } }),
      method: 'synthetic',
    },
    constraints: { method: 'synthetic' },
  };
  const admission = createSolutionExploration(request);
  if (admission.status !== 'ready') throw Error('Distance exploration was refused');
  const session = admission.session as SchoolSession;
  const initial = expectOk(session.view());
  expect(initial.choices.some(({ presentation }) => presentation?.title.includes('равнобедренного'))).toBe(true);
  const job = expectOk(schoolProofSearchJob(session, initial.state));
  const state = searchStateOf(job);
  let transfer: SchoolProofTransfer | undefined;
  for (let slice = 1; slice <= 20_000; slice++) {
    const found = searchWave(request, job, state, slice);
    transfer = found.found.find((candidate) => Object.values(candidate.store).some(({ rule }) => rule === 'perpendicular.three'));
    if (transfer || found.end) break;
    if (slice % 16 === 0) await yieldSweep();
  }
  expect(transfer).toBeDefined();
  if (!transfer?.snapshot) throw Error('Search did not retain the existing three-perpendiculars argument');
  const prepared = preparePointLine(request.input);
  if (prepared.status !== 'ready') throw Error('Source preparation changed');
  const donor = replay(transfer.snapshot, transfer.candidate, transfer.store, POINT_LINE_RULES, transfer.limits, FIGURE_AUTHORITY, {
    context: prepared.context,
    goalPolicy: pointLineGoalPolicy(transfer.snapshot, prepared.question),
  });
  if (!donor.ok) throw Error(donor.error);
  expect(donor.proof.applications.some(({ binding }) => binding.kind === 'metric.isosceles-altitude' && binding.vertex === 'A')).toBe(true);
  expect(donor.proof.applications.some(({ rule }) => rule === 'perpendicular.three')).toBe(true);
  const projected = projectSchoolProof({ proof: donor.proof, snapshot: transfer.snapshot, rules: POINT_LINE_RULES, maxMacros: 128 });
  if (projected.status !== 'projected') throw Error(projected.reason);
  const adopted = expectOk(adoptSchoolProofs(session, initial.state, [structuredClone(transfer)]));
  expect(adopted.adoption).toMatchObject({ adopted: 1, refused: [] });
  let visibleThree = false;
  let partial: StoredSchoolProofExplorationProgress | undefined;
  const complete = walkToCompletion(session, adopted.view, (view) => {
    if (
      !partial &&
      view.history.some(({ kind, action }) => kind === 'perform' && action.rule.startsWith('construction.')) &&
      view.openGoals.length
    ) {
      const goal = view.openGoals.find(({ quantity }) => quantity.claim.kind === 'foot-line') ?? view.openGoals[0];
      partial = captureExplorationProgress(expectOk(session.view(view.state, goal.ref)));
    }
    const chosen = view.choices.findIndex(({ action }) =>
      projected.macros.some((macro) => sameSchoolProofChoice(session, action, macro.action)),
    );
    expect(chosen).toBeGreaterThanOrEqual(0);
    visibleThree ||= view.choices.some(
      ({ action, presentation }) => action.rule === 'perpendicular.three' && !!presentation?.title.includes('трёх перпендикулярах'),
    );
    return chosen;
  });
  expect(visibleThree).toBe(true);
  expect(complete.history.some(({ kind, action }) => kind === 'perform' && action.rule === 'perpendicular.three')).toBe(true);
  const final = expectOk(session.complete(complete.state));
  expect(final.evidence.proof.applications.some(({ rule }) => rule === 'perpendicular.three')).toBe(true);
  expect(final.evidence.proof.applications.some(({ rule }) => rule === 'metric.pythagoras')).toBe(true);
  const root = final.evidence.proof.applications.find(({ id }) => id === final.evidence.proof.root.app)!;
  expect(root.outputs[final.evidence.proof.root.output]).toMatchObject({
    kind: 'distance-to-line-sq',
    point: 'A1',
    value: parseExact('24'),
  });
  const selected = captureCompletedExplorationIntent(complete, final);
  if (!selected || !isStoredSchoolProofExplorationProgress(selected) || !partial || !isStoredSchoolProofExplorationProgress(partial))
    throw Error('Missing genuine lesson and partial prefix');
  expect(partial.history.length).toBeLessThan(selected.history.length);
  expect(partial.activeGoal).toBeDefined();
  let sourceCreations = 0;
  const execute = createExplorationExecutor((input, recovery) => {
    sourceCreations++;
    return recovery ? createSolutionExplorationRecovery(input) : createSolutionExploration(input);
  });
  const client: ExplorationClientRequest = { ...structuredClone(request), key: 'dual-real-three-perpendiculars', locale: 'ru' };
  const envelope = { key: client.key, epoch: 1 };
  let sequence = 1;
  let response = execute({
    ...envelope,
    sequence,
    type: 'create',
    request: client,
    selected,
    resume: partial.history,
    focus: partial.activeGoal,
  });
  let discoveryStarts = 0;
  for (let round = 0; round < 8; round++) {
    if (response.type !== 'view' && response.type !== 'adopted') throw Error(`Unexpected restore response: ${response.type}`);
    if (!response.restoring) break;
    expect(response.restoredSelection).toBeUndefined();
    const job = response.search;
    if (!job || !response.view) throw Error('Restoration has no real discovery job');
    const sourceView = response.view;
    const search = searchStateOf(job);
    discoveryStarts++;
    let proofs: SchoolProofTransfer[] = [];
    for (let slice = 1; slice <= 20_000; slice++) {
      const result = searchWave(request, job, search, slice);
      proofs.push(...result.found);
      if (proofs.some((proof) => Object.values(proof.store).some(({ rule }) => rule === 'perpendicular.three')) || result.end) break;
      if (slice % 16 === 0) await yieldSweep();
    }
    expect(proofs.some((proof) => Object.values(proof.store).some(({ rule }) => rule === 'perpendicular.three'))).toBe(true);
    response = execute({
      ...envelope,
      sequence: ++sequence,
      type: 'adopt',
      session: sourceView.binding.session,
      state: sourceView.state.id,
      job: round + 1,
      proofs,
    });
  }
  if ((response.type !== 'view' && response.type !== 'adopted') || !response.view) throw Error('Missing restored dual view');
  expect(response.restoring).toBe(false);
  expect(sourceCreations).toBe(1);
  expect(discoveryStarts).toBe(1);
  expect(captureExplorationProgress(response.view)).toEqual(partial);
  const restored = response.restoredSelection;
  expect(restored).toBeDefined();
  expect(restored?.solution.answerTex).toBe(final.solution.answerTex);
  expect(restored?.evidence.proof.applications.some(({ rule }) => rule === 'perpendicular.three')).toBe(true);
  expect(restored?.evidence.derivation?.gaps).toEqual([]);
  expect(restored?.evidence.derivation).toEqual(final.evidence.derivation);
});
