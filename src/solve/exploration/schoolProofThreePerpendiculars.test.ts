import { expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { preparePointLine } from '../pointLine/prepare';
import { pointLineGoalPolicy } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import {
  adoptSchoolProofs,
  createSolutionExploration,
  sameSchoolProofChoice,
  schoolProofSearchJob,
  type SchoolProofTransfer,
} from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import { projectSchoolProof } from './schoolProofProjection';
import { expectOk, walkToCompletion, type SchoolSession } from './schoolProofExploration.testSupport';
import type { ExplorationRequest } from './types';

it('offers and completes the discovered three-perpendiculars strategy beside the original isosceles-triangle argument', async () => {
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
  const complete = walkToCompletion(session, adopted.view, (view) => {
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
});
