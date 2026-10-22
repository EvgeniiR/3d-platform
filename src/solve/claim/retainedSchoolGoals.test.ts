import { afterEach, describe, expect, it, vi } from 'vitest';
import { radEq } from '../../math/rad';
import { compete } from './competition';
import { fixtureAuthority as authority, GOAL, graphRule, R, source, world } from './core.testSupport';
import { factKey, freezeSnapshot, isImmutableData } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay } from './replay';
import * as rendering from './render';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { search } from './search';
import type { Claim, RenderPolicy } from './types';

const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const schoolPresentation: SchoolContinuationPolicy = {
  id: 'retained-source-continuation',
  select: (_snapshot, proof) => ({
    mode: 'canonical',
    expandOwners: [proof.applications.find((app) => app.rule === 'source.admit')!.id],
  }),
};
const renderPolicy: RenderPolicy = { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] };
function fixture(section = false) {
  const snapshot = freezeSnapshot({
    ...world(),
    points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
    ...(section ? { section: { kind: 'section' as const, plane: 'base', goalCorners: [] } } : {}),
  });
  const rules = [
    source(),
    graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [R], [GOAL], 6),
    graphRule({ kind: 'distance.zero', point: 'D', plane: 'base' }, [R], [GOAL], 2),
  ];
  return { snapshot, rules, goal, authority, context, renderPolicy, goalPolicy: { id: 'fixture', accept: () => true } };
}
afterEach(() => vi.restoreAllMocks());

describe('retained school continuation goals', () => {
  it.each(['legacy', 'compact'] as const)('preserves checked plan identity and immutable proof records in %s search', (engine) => {
    const request = fixture(),
      planned = vi.spyOn(rendering, 'buildSchoolRenderPlan'),
      workspace = () =>
        engine === 'compact' ? { workspace: createInferenceWorkspace(request.snapshot, context, request.rules, authority) } : {};
    const ordinary = search({ ...request, ...workspace(), retainGoals: true }),
      direct = search({ ...request, ...workspace(), schoolPresentation }),
      retained = search({ ...request, ...workspace(), schoolPresentation, retainGoals: true });
    for (const result of [ordinary, direct, retained]) expect(result.status).toBe('proved');
    if (ordinary.status !== 'proved' || direct.status !== 'proved' || retained.status !== 'proved') throw Error('Expected tiny proofs');
    expect(retained.candidate).toEqual(direct.candidate);
    expect(retained.candidate).toEqual(ordinary.candidate);
    expect(retained.proof.quality).toEqual(ordinary.proof.quality);
    expect(direct.completedGoals).toBeUndefined();
    expect(retained.completedGoals).toHaveLength(2);
    expect(Object.isFrozen(retained.completedGoals)).toBe(true);
    expect(Boolean(retained.agenda?.inference)).toBe(engine === 'compact');
    const plans = planned.mock.results.filter((result) => result.type === 'return').map((result) => result.value);
    for (const saved of retained.completedGoals!) {
      expect(Object.isFrozen(saved)).toBe(true);
      expect(isImmutableData(saved.candidate)).toBe(true);
      expect(isImmutableData(saved.proof)).toBe(true);
      expect(plans).toContain(saved.renderPlan);
      expect(isSchoolContinuationPlan(saved.renderPlan)).toBe(true);
      if (!isSchoolContinuationPlan(saved.renderPlan)) throw Error('Expected school continuation');
      expect(saved.renderPlan.presentation.metadata).toBeInstanceOf(Map);
      expect(saved.renderPlan.presentation.proof).toBe(saved.proof);
      expect(schoolPlanRootBlock(saved.renderPlan, saved.candidate.root)).toBeDefined();
      expect(replay(request.snapshot, saved.candidate, retained.store, request.rules, {}, authority, { context }).ok).toBe(true);
    }
  });

  it.each([false, true])('publishes the actual continuation through competition without changing its winner (section=%s)', (section) => {
    const request = fixture(section),
      rendered: SchoolRenderPlan[] = [];
    const common = {
      plans: [{ id: 'tiny', ...request }],
      context,
      authority,
      registry: request.rules,
      renderPolicy,
      readValue: (_plan: unknown, claim: Claim) => (claim.kind === 'distance-sq' && goal(claim) ? claim.value : null),
      equalValues: radEq,
      gaps: () => [],
    };
    const ordinary = compete({ ...common, finalize: (_plan, _proof, plan) => plan });
    const expanded = compete({
      ...common,
      schoolPresentation,
      finalize: (_plan, proof, plan) => {
        expect(isSchoolContinuationPlan(plan)).toBe(true);
        expect(schoolPlanRootBlock(plan, proof.root)).toBeDefined();
        rendered.push(plan);
        return plan;
      },
    });
    expect(ordinary.status).toBe('proved');
    expect(expanded.status).toBe('proved');
    if (ordinary.status !== 'proved' || expanded.status !== 'proved') throw Error('Expected public tiny competition');
    expect(expanded.proof.root).toEqual(ordinary.proof.root);
    expect(expanded.selection?.score).toBe(ordinary.selection?.score);
    expect(Boolean(expanded.attempts[0].found.agenda?.inference)).toBe(section);
    expect(rendered).toContain(expanded.renderPlan);
    expect(expanded.finalized).toBe(expanded.renderPlan);
  });
});
