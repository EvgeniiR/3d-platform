/** A fixed-language probe separates scheduling from the separately tested object acquisition capability. */
import { expect, it } from 'vitest';
import { incrementalGeometryFixtures } from './incrementalGeometryFixtures.testSupport';
import { withIncrementalAngles } from '../angles/incrementalCapability';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { createAngleRenderPolicy, renderAngleSolution } from '../angles/templates';
import { ANGLE_RENDER_POLICY } from '../angles/renderPolicy';
import { createExtensibleInferenceWorkspace, createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createIncrementalSearch } from './incrementalSearch';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { factShape } from '../claim/factShape';
import { compileGoalGraph } from './goalGraph';
import { goalGraphRules } from './goalGraphRules';
import { extractInference, extractionStats } from '../claim/inferenceExtraction';
import { replay, searchLimits } from '../claim/replay';
import { search } from '../claim/search';
import { buildSchoolRenderPlan } from '../claim/render';
import { finalizeCompetition, createCompetitionObjective } from '../claim/competitionPolicy';
import { ordinaryRenderPlan, type CompetitionPlan, type CompetitionRequest } from '../claim/competition';
import { finalizePresentation, presentationGaps } from '../claim/presentationFinalize';
import { radEq } from '../../math/rad';
import type { AngleValue, Claim, CompletedGoal, SearchResult, SearchStats } from '../claim/types';

it('publishes both schedulers in one captured source, original checker language, goal and publication policy', () => {
  const fixture = incrementalGeometryFixtures[0];
  const task = withIncrementalAngles(true, () => prepareAngle('angle-planes', fixture.input()));
  if (task.status !== 'ready' || !task.incremental) throw Error('Missing production source capability');
  const context = task.context;
  const root = { kind: 'angle' as const, target: task.question.target };
  const stable = new Set(['source.admit', 'definition.regular-base', 'pyramid.height-direction', 'pyramid.stated-height']);
  const arena = createExtensibleInferenceWorkspace(
    task.incremental.source,
    task.context,
    ANGLE_RULES,
    FIGURE_AUTHORITY,
    undefined,
    ANGLE_RULES.filter((rule) => stable.has(rule.id)).map((rule) => rule.check),
  );
  const acquisition = createIncrementalSearch({
    workspace: arena,
    roots: [root],
    registry: ANGLE_RULES,
    context: task.context,
    authority: FIGURE_AUTHORITY,
  });
  while (!acquisition.roots().length && acquisition.diagnostics().state === 'running') acquisition.resume(1);
  expect(acquisition.roots().length).toBeGreaterThan(0);
  const snapshot = arena.snapshot,
    syntax = acquisition.obligations();
  let phase: 'old' | 'tabled' = 'old';
  const checks = { old: 0, tabled: 0 };
  const checkedRegistry = ANGLE_RULES.map((rule) => ({
    ...rule,
    check: ((...args: Parameters<typeof rule.check>) => {
      checks[phase]++;
      return rule.check(...args);
    }) as typeof rule.check,
  }));
  // This probe uses one explicit common research allowance. Production keeps its own unchanged caps.
  const limits = searchLimits({ proposals: 32768, expansions: 32768, goals: 4 });
  const goal = (claim: Claim) => claim.kind === 'angle' && factShape(claim) === factShape(root);
  const plan: CompetitionPlan = {
    id: 'fixed-language-angle',
    snapshot,
    rules: checkedRegistry,
    goal,
    goalPolicy: angleMethodPolicy(snapshot, task.question, 'geometry'),
    renderPolicy: createAngleRenderPolicy(snapshot, checkedRegistry, task.question),
  };
  const request: CompetitionRequest<AngleValue> = {
    plans: [plan],
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: checkedRegistry,
    renderPolicy: ANGLE_RENDER_POLICY,
    teaching: { domain: 'angle-planes' },
    limits,
    readValue: (_plan, claim) => (claim.kind === 'angle' && goal(claim) ? claim.value : null),
    equalValues: (a, b) => a.cosSign === b.cosSign && radEq(a.cosSquared, b.cosSquared),
    finalize: (owner, proof, rendering) =>
      finalizePresentation(
        renderAngleSolution(owner.snapshot, proof, checkedRegistry, task.question, ordinaryRenderPlan(rendering)),
        proof,
        owner.snapshot,
      ),
    gaps: presentationGaps,
  };
  function publish(found: SearchResult) {
    return finalizeCompetition(request, {
      plans: [plan],
      context,
      attempts: [{ id: plan.id, allocatedLimits: limits, found }],
      completeObjective: createCompetitionObjective(request, [plan], context),
      candidates: { available: 1, attempted: 1, completed: 1, batchSize: 1, budget: 1, capHit: true, unsearchedPlanIds: [] },
    });
  }
  const oldStart = performance.now();
  const registry = checkedRegistry.map((rule) => ({ ...rule, backward: undefined, backwardKinds: undefined }));
  const compiled = compileGoalGraph({
    snapshot,
    registry,
    context: task.context,
    publisher: { id: 'fixed-angle', goalPolicy: plan.goalPolicy.id, presentation: 'angle', requiredChapters: [] },
    domain: {
      id: 'captured-incremental-prefix',
      points: Object.keys(snapshot.points),
      ruleIds: registry.map((rule) => rule.id),
      expansionDepth: 10,
    },
    roots: [root],
    limits: { work: 32768, goals: 1024, alternatives: 2048 },
    *expand(view) {
      for (const entry of syntax) if (entry.targets.some((target) => factShape(target) === factShape(view.goal))) yield entry.obligation;
    },
  });
  const oldWorkspace = createInferenceWorkspace(snapshot, task.context, checkedRegistry, FIGURE_AUTHORITY);
  const old = search({
    snapshot,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    rules: goalGraphRules(compiled, { boundRequests: true }),
    workspace: oldWorkspace,
    goal,
    goalPolicy: plan.goalPolicy,
    renderPolicy: plan.renderPolicy,
    limits,
    retainGoals: true,
  });
  const oldPublished = publish(old),
    oldMs = performance.now() - oldStart;
  phase = 'tabled';
  const newStart = performance.now();
  const fixed = createExtensibleInferenceWorkspace(snapshot, task.context, checkedRegistry, FIGURE_AUTHORITY);
  const tabled = createIncrementalSearch({
    workspace: fixed,
    roots: [root],
    registry: checkedRegistry,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    acquire: false,
    inheritedDiscovery: false,
    *discover(view) {
      for (const entry of syntax)
        if (entry.targets.some((target) => factShape(target) === factShape(view.goal))) yield { kind: 'row', obligation: entry.obligation };
    },
  });
  while (tabled.diagnostics().state === 'running') tabled.resume(64);
  const extracted = extractionStats(),
    goals: CompletedGoal[] = [];
  let extractionWork = 0;
  for (const support of extractInference(fixed, tabled.roots(), {
    depth: limits.depth,
    queueLimit: limits.combinations,
    spend: () => ++extractionWork <= limits.expansions,
    stats: extracted,
  })) {
    if (!support) continue;
    const materialized = fixed.materialize(support);
    const checked = replay(snapshot, materialized.candidate, materialized.store, checkedRegistry, limits, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: plan.goalPolicy,
    });
    if (!checked.ok) continue;
    goals.push({
      ...materialized,
      proof: checked.proof,
      renderPlan: buildSchoolRenderPlan(snapshot, checked.proof, checkedRegistry, { policy: plan.renderPolicy }),
    });
    if (goals.length >= limits.goals) break;
  }
  const diagnostics = tabled.diagnostics();
  const stats: SearchStats = {
    proposals: diagnostics.work,
    combinations: diagnostics.checkedTuples,
    expansions: extractionWork,
    goals: goals.length,
    facts: fixed.facts.length,
    applications: fixed.edges.length,
    discarded: 0,
    caps: ['expansions'],
    pruned: [],
  };
  const first = goals[0];
  const freshPublished = publish(
    first
      ? { status: 'proved', ...first, store: first.store!, completedGoals: goals, stats, search: 'bounded' }
      : { status: 'not-found', reason: 'budget', store: {}, stats },
  );
  const newMs = performance.now() - newStart;
  expect(oldPublished.status).toBe('proved');
  expect(freshPublished.status).toBe('proved');
  if (oldPublished.status !== 'proved' || freshPublished.status !== 'proved') throw Error('No common published comparison');
  expect(oldPublished.snapshot).toBe(snapshot);
  expect(freshPublished.snapshot).toBe(snapshot);
  expect(oldPublished.value).toEqual(freshPublished.value);
  expect(freshPublished.value.cosSquared).toEqual(fixture.cosineSquared);
  expect(tabled.diagnostics().acquisitions).toEqual([]);
  expect(presentationGaps(oldPublished.finalized)).toEqual([]);
  expect(presentationGaps(freshPublished.finalized)).toEqual([]);
  console.log(
    'fixed-language scheduling observation',
    JSON.stringify({
      old: { ms: oldMs, registeredChecks: checks.old, stats: old.stats },
      tabled: {
        ms: newMs,
        registeredChecks: checks.tabled,
        checked: diagnostics.checkedTuples,
        reuses: diagnostics.checkedReuses,
        storageBytes: fixed.statistics().encodedBytes,
        work: diagnostics.work,
        sourceWork: diagnostics.sourceWork,
        extractionWork,
      },
      scope: 'one captured pyramid prefix; ancestor normalization; no optimality or general speed claim',
    }),
  );
});
