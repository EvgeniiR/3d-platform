import { afterEach, describe, expect, it, vi } from 'vitest';
import { radFromInt } from '../../math/rad';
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
import { sectionAreaValue, solvePreparedSection, solveSection } from './solve';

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
  it('passes original context, exact authority, focused checks and bounded role limits to common competition', () => {
    for (const family of ['cube', 'pyramid'] as const)
      for (const method of ['synthetic', 'traces'] as const) {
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
        expect(request.limits).toEqual({ proposals: 17, auxiliaries: 3, goalCorners: family === 'cube' ? 5 : 2 });
        // The pyramid offers its two corner-area recipes (fan and perpendicular diagonals) to one competition.
        expect(request.plans).toHaveLength(family === 'cube' ? 1 : 2);
        for (const plan of request.plans) {
          expect(plan.auxiliaryAllowance).toBeUndefined();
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
      }
  });
  it('preserves lower caps and declines boundary-only and kind requests before competition', () => {
    const task = prepared(),
      read = capture();
    solvePreparedSection(task, { limits: { auxiliaries: 1, goalCorners: 2 } });
    expect(read().limits).toEqual({ auxiliaries: 1, goalCorners: 2 });
    vi.restoreAllMocks();
    const spy = vi.spyOn(competition, 'compete');
    expect(solveSection(sectionInput(), 'section-kind', { planners: SECTION_AREA_PLANNERS })).toMatchObject({
      status: 'outside-framework',
      reason: 'kind',
    });
    const boundary = prepareSection(sectionInput(), 'section', inventoryFixture);
    if (boundary.status !== 'ready') throw new Error(boundary.reason);
    expect(solvePreparedSection(boundary)).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
    expect(spy).not.toHaveBeenCalled();
  });
  it('rejects request/cycle disagreement and more than two plans without searching', () => {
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
      return { ...cert, status: 'proved' } as unknown as CompetitionResult<V>;
    });
    const render = vi.spyOn(templates, 'renderSectionSolution').mockImplementation(() => {
      throw new Error('Missing checked fragment');
    });
    const outcome = solvePreparedSection(task);
    expect(outcome).toMatchObject({ ...cert, status: 'render-error', reason: 'presentation', squaredArea: claim.value });
    expect(render.mock.calls[0][4]).toBe(policy);
    expect(render.mock.calls[0][5]).toBe(cert.renderPlan);
    expect(outcome.status === 'render-error' && outcome.proof).toBe(cert.proof);
  });
});
