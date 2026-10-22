import { finalizeCachedCompetition } from '../claim/competition.testSupport';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radFromInt } from '../../math/rad';
import { replay } from '../claim/replay';
import { sectionGoalPolicy } from './goalPolicy';
import { createSectionRenderPolicy } from './renderPolicy';
import { factKey } from '../claim/identity';
import type { CompetitionCertificate, CompetitionRequest, CompetitionResult } from '../claim/competition';
import type { Rad } from '../../math/rad';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from '../claim/schoolRenderPlanTypes';
import * as competition from '../claim/competition';
import * as templates from './templates';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { sectionInput, inventoryFixture } from './prepare.testSupport';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { sectionAreaValue, solvePreparedSection } from './solve';

const stats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
} as const;
afterEach(() => vi.restoreAllMocks());
function prepared(method: 'synthetic' | 'traces' = 'synthetic', family: 'cube' | 'pyramid' = 'cube') {
  const task = prepareSection({ ...sectionInput(family), method }, 'section', SECTION_AREA_PLANNERS);
  if (task.status !== 'ready') throw new Error(task.reason);
  return task;
}
function capture() {
  let request: CompetitionRequest<Rad> | undefined;
  vi.spyOn(competition, 'compete').mockImplementation(
    <V>(value: CompetitionRequest<V, SchoolContinuationPolicy | undefined>): CompetitionResult<V, SchoolRenderPlan> => {
      request = value as unknown as CompetitionRequest<Rad>;
      return { status: 'not-found', reason: 'budget', attempts: [], stats };
    },
  );
  return () => {
    if (!request) throw new Error('Missing competition');
    return request;
  };
}
describe('section competition adapter', () => {
  it('retains the complete school argument for a six-corner section', () => {
    const found = solvePreparedSection(prepared());
    expect(found.status, 'reason' in found ? found.reason : found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.some((app) => app.rule === 'section.boundary')).toBe(true);
    expect(found.solution.steps.every((step) => (step.note ?? '').length > 0 && step.cues.length > 0)).toBe(true);
  });

  it('derives section metric and area theorems omitted from every planner demand', () => {
    const input = assembleSolveInput({
      scene: templateScene('cube', { a: '6' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    });
    const task = prepareSection(input, 'section', SECTION_AREA_PLANNERS);
    if (task.status !== 'ready') throw new Error(task.reason);
    const independent = new Set([
      ...SECTION_RULES.filter((rule) => rule.id === 'source.admit' || rule.id.startsWith('definition.')).map((rule) => rule.id),
      'metric.pythagoras',
      'area.right-triangle',
      'area.equilateral',
      'area.heron',
      'section.area-fan',
    ]);
    const discovered = {
      ...task,
      plans: task.plans.map((plan) => ({
        ...plan,
        recipe: {
          ...plan.recipe,
          demands: plan.recipe.demands.filter((demand) => !independent.has(demand.binding.kind)),
          ruleIds: plan.recipe.ruleIds.filter((id) => !independent.has(id)),
        },
      })),
    };
    expect(discovered.plans.every((plan) => plan.recipe.demands.every((demand) => !independent.has(demand.binding.kind)))).toBe(true);
    const found = solvePreparedSection(discovered);
    expect(found.status, 'reason' in found ? found.reason : found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.some((app) => app.rule === 'source.admit')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'definition.box')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'section.area-fan')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule.startsWith('area.'))).toBe(true);
    expect(found.solution.steps.length).toBeGreaterThan(0);
    expect(found.attempts.every((attempt) => attempt.execution?.producers === 'first-then-all')).toBe(true);
    // Independent quality gate: compare actual printable archived goal DAGs, without an expected
    // task-specific winner, previous measurement or fixed step count.
    const policy = createSectionRenderPolicy([found.snapshot]);
    let rivals = 0;
    for (const app of Object.values(found.store))
      for (const [output, claim] of app.outputs.entries()) {
        if (claim.kind !== 'section-area-sq') continue;
        const reached = new Set<string>();
        const visit = (id: string) => {
          if (reached.has(id)) return;
          reached.add(id);
          found.store[id].premises.forEach((ref) => visit(ref.app));
        };
        visit(app.id);
        const checked = replay(
          found.snapshot,
          { root: { app: app.id, output, fact: factKey(claim) }, applications: [...reached] },
          found.store,
          SECTION_RULES,
          found.attempts[0].allocatedLimits,
          SECTION_AUTHORITY,
          { context: found.proof.context, goalPolicy: sectionGoalPolicy(found.snapshot, found.proof.context) },
        );
        if (!checked.ok) continue;
        templates.renderSectionSolution(found.snapshot, checked.proof, SECTION_RULES, discovered.plans[0].recipe, policy);
        rivals++;
        expect(found.proof.quality!.cost).toBeLessThanOrEqual(checked.proof.quality!.cost);
      }
    expect(rivals).toBeGreaterThan(1);
  });

  it.each([
    ['cube', 'synthetic'],
    ['cube', 'traces'],
    ['pyramid', 'synthetic'],
    ['pyramid', 'traces'],
  ] as const)('passes original %s/%s context, authority, checks and role limits to competition', (family, method) => {
    const task = prepared(method, family),
      read = capture();
    expect(solvePreparedSection(task, { limits: { proposals: 17, auxiliaries: 99, goalCorners: 99 } })).toMatchObject({
      status: 'not-found',
      reason: 'budget',
    });
    const request = read();
    expect(request.context).toBe(task.context);
    expect(request.context.method).toBe(method);
    expect(request.authority).toBe(SECTION_AUTHORITY);
    expect(request.registry).toBe(SECTION_RULES);
    expect(request.limits).toMatchObject({ proposals: 17, auxiliaries: 99, goalCorners: family === 'cube' ? 5 : 2 });
    expect(request.plans).toHaveLength(task.plans.length);
    for (const plan of request.plans) {
      expect(plan.auxiliaryAllowance).toBeUndefined();
      expect(plan.producers).toBe('first-then-all');
      expect(plan.rules.find((rule) => rule.id === 'metric.pythagoras')!.discovery).toMatchObject({ kind: 'finite-demands' });
      for (const rule of plan.rules) expect(rule.check).toBe(SECTION_RULES.find((r) => r.id === rule.id)!.check);
    }
    const recipe = task.plans[0].recipe;
    const root = { kind: 'section-area-sq' as const, plane: recipe.question.plane, cycle: recipe.cycle, value: radFromInt(2028) };
    expect(request.plans[0].goal(root)).toBe(true);
    expect(request.readValue(request.plans[0], root)).toEqual(root.value);
    expect(request.readValue(request.plans[0], { ...root, plane: 'foreign' })).toBeNull();
    expect(request.readValue(request.plans[0], { ...root, cycle: root.cycle.slice(1) })).toBeNull();
    expect(sectionAreaValue(recipe, { kind: 'polygon-area-sq', cycle: root.cycle, value: root.value })).toBeNull();
    vi.restoreAllMocks();
  });
  it('preserves lower execution caps and generates goals independently of supplied accelerators', () => {
    const task = prepared(),
      read = capture();
    solvePreparedSection(task, { limits: { auxiliaries: 1, goalCorners: 2 } });
    expect(read().limits).toMatchObject({ auxiliaries: 1, goalCorners: 2 });
    vi.restoreAllMocks();
    const kind = prepareSection(sectionInput(), 'section-kind', []);
    expect(kind.status).toBe('ready');
    const boundary = prepareSection(sectionInput(), 'section', inventoryFixture);
    if (boundary.status !== 'ready') throw new Error(boundary.reason);
    expect(boundary.plans.some(({ recipe }) => recipe.ruleIds.includes('section.area-goal'))).toBe(true);
  });
  it('rejects request/cycle disagreement and duplicate plans without searching', () => {
    const task = prepared(),
      spy = vi.spyOn(competition, 'compete'),
      first = task.plans[0];
    expect(
      solvePreparedSection({
        ...task,
        plans: [first, { ...first, recipe: { ...first.recipe, id: 'other', cycle: first.recipe.cycle.slice(1) } }],
      }),
    ).toMatchObject({ status: 'invalid-input' });
    expect(solvePreparedSection({ ...task, plans: [first, first, first] })).toMatchObject({ status: 'invalid-input' });
    expect(spy).not.toHaveBeenCalled();
  });
  it('retains a selected certificate on rendering failure and passes the same policy and selected plan to rendering', () => {
    // This mock isolates certificate transport; it makes no assertion of mathematical replay acceptance.
    const task = prepared('traces'),
      { snapshot, recipe } = task.plans[0];
    const claim = { kind: 'section-area-sq' as const, plane: recipe.question.plane, cycle: recipe.cycle, value: radFromInt(2028) };
    const cert: CompetitionCertificate<Rad> = {
      planId: recipe.id,
      snapshot,
      candidate: { root: { app: 'transport-only', output: 0, fact: factKey(claim) }, applications: [] },
      store: {},
      proof: {
        context: task.context,
        snapshot: snapshot.id,
        root: { app: 'transport-only', output: 0, fact: factKey(claim) },
        applications: [],
        points: {},
        cost: 41,
      },
      renderPlan: { blocks: [], cost: 41 },
      value: claim.value,
      attempts: [],
      stats,
      search: 'bounded',
    };
    let policy: CompetitionRequest<Rad>['renderPolicy'] | undefined;
    vi.spyOn(competition, 'compete').mockImplementation(<V>(request: CompetitionRequest<V, SchoolContinuationPolicy | undefined>) => {
      policy = request.renderPolicy;
      return finalizeCachedCompetition(request, { ...cert, status: 'proved' } as unknown as CompetitionResult<V>);
    });
    const render = vi.spyOn(templates, 'renderSectionSolution').mockImplementation(() => {
      throw new Error('Missing checked fragment');
    });
    const outcome = solvePreparedSection(task);
    expect(outcome).toMatchObject({ status: 'not-found', reason: 'presentation' });
    expect(render.mock.calls[0][4]).toBe(policy);
    expect(render.mock.calls[0][5]).toBe(cert.renderPlan);
    expect(outcome.status === 'not-found' && outcome.finalizationRejected?.[0].root).toBe(cert.proof.root);
  });
});
