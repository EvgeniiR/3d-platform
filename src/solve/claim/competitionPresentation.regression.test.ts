/** Actual search and replay verify that rival presentation policies never leak across immutable plans. */
import { expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { compete } from './competition';
import { fixtureAuthority, GOAL, graphRule, R, source, world } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan, renderProof } from './render';
import { replay, searchLimits } from './replay';
import type { RenderPolicy } from './types';

const whole: RenderPolicy = { id: 'printable', split: (block) => [block.applications.map((app) => app.id)] };
const rejected: RenderPolicy = { id: 'unprintable', split: () => [] };
it('keeps an unprintable rival separate and completes the winner using its own policy under unchanged limits', () => {
  const { id: _id, ...data } = world();
  const snapshot = freezeSnapshot({
    ...data,
    points: Object.fromEntries(Object.entries(data.points).map(([id, point]) => [id, { ...point, name: id }])),
  });
  const rules = [source(), graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [R], [GOAL], 3, 'step')];
  const goalPolicy = { id: 'fixture', accept: () => true };
  const common = { snapshot, rules, goalPolicy, goal: (claim: typeof GOAL) => factKey(claim) === factKey(GOAL) };
  const result = compete({
    plans: [
      { ...common, id: 'a-rejected', renderPolicy: rejected },
      { ...common, id: 'b-printable', renderPolicy: whole },
    ],
    context: PILOT_PROOF_CONTEXT,
    authority: fixtureAuthority,
    registry: rules,
    // Leaking this shared fallback into the printable plan would reject both.
    renderPolicy: rejected,
    readValue: (_plan, claim) => (claim.kind === 'distance-sq' ? claim.value : null),
    equalValues: radEq,
  });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.planId).toBe('b-printable');
  expect(result.attempts.map((attempt) => attempt.found.status)).toEqual(['not-found', 'proved']);
  expect(result.attempts[0].found.status === 'not-found' && result.attempts[0].found.reason).toBe('presentation');
  expect(result.attempts.map((attempt) => attempt.allocatedLimits.proposals)).toEqual([
    searchLimits().proposals / 2,
    searchLimits().proposals / 2,
  ]);
  expect(result.stats.proposals).toBeLessThanOrEqual(searchLimits().proposals);
  expect(result.proof.cost).toBe(3);
  expect(result.renderPlan).toEqual(buildRenderPlan(snapshot, result.proof, rules, { policy: whole }));
  expect(() => buildRenderPlan(snapshot, result.proof, rules, { policy: rejected })).toThrow();
  expect(
    replay(snapshot, result.candidate, result.store, rules, undefined, fixtureAuthority, { context: PILOT_PROOF_CONTEXT, goalPolicy }).ok,
  ).toBe(true);
  const completed = renderProof(snapshot, result.proof, result.renderPlan, (block, naming) => ({
    title: `Checked distance ${block.id}`,
    lines: ['d=1'],
    note: 'The independently checked distance is one.',
    cues: [{ kind: 'point', at: naming.point('D').position, label: naming.point('D').name, color: 'a' }],
    uses: ['D'],
  }));
  expect(completed.steps).toHaveLength(result.renderPlan.blocks.length);
  expect(completed.steps.every((step) => step.note && step.cues.length)).toBe(true);
});
