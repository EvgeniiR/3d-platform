import { describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { compare, factKey, planeId } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { replay, searchLimits } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import { search } from '../claim/search';
import type { Claim, FactEntry, RuleView, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import type { SolveInput } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane, type PreparedPointPlane } from './prepare';
import { focusPointPlaneRules as inferPointPlaneRules } from './ruleDemands';
import { solvePointPlane } from './solve';
import { rulesForPointPlaneStrategy, type PointPlaneArgumentPlan } from './strategies';

// These checks characterize the finite accelerator independently of open theorem discovery.
const focusPointPlaneRules: typeof inferPointPlaneRules = (prepared, rules, registry = rules) =>
  inferPointPlaneRules(prepared, rules, registry, { finiteOnly: true });

/** Half of every additive default budget: the share of one of two competing plans. */
const HALF_LIMITS: Partial<SearchLimits> = Object.fromEntries(
  (['proposals', 'combinations', 'expansions', 'goals'] as const).map((key) => [key, searchLimits()[key] / 2]),
);

function input(id: string, method: 'synthetic' | 'volume', dimensions?: Readonly<Record<string, string>>): SolveInput {
  const original = findLibraryTask(id)!;
  const task = dimensions
    ? {
        ...original,
        template: {
          ...original.template,
          params: Object.fromEntries(Object.entries(original.template.params).map(([key, value]) => [key, dimensions[key] ?? value])),
        },
      }
    : original;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return {
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      slots: loaded.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method,
  };
}
function ready(
  value: SolveInput,
  argumentPlan: PointPlaneArgumentPlan = value.method === 'volume' ? 'volume' : 'geometry',
): PreparedPointPlane {
  const prepared = preparePointPlane(value);
  if (prepared.status !== 'ready') throw new Error(prepared.reason);
  const entry = prepared.plans.find((plan) => plan.argumentPlan === argumentPlan);
  if (!entry) throw new Error(`Missing ${argumentPlan} argument plan`);
  return entry;
}
const registry = (prepared: PreparedPointPlane) =>
  focusPointPlaneRules(
    prepared,
    rulesForPointPlaneStrategy(prepared.strategy, prepared.argumentPlan, POINT_PLANE_RULES, prepared.snapshot.figure),
  );
function prove(prepared: PreparedPointPlane, limits?: Partial<SearchLimits>) {
  const { snapshot, roles, context } = prepared,
    rules = registry(prepared);
  const goalPolicy = pointPlaneMethodPolicy(snapshot, { point: roles.target, plane: roles.targetPlane }, prepared.argumentPlan);
  const found = search({
    snapshot,
    rules,
    context,
    authority: FIGURE_AUTHORITY,
    goalPolicy,
    limits,
    goal: (claim) => claim.kind === 'distance-sq' && claim.point === roles.target && claim.plane === roles.targetPlane,
  });
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  expect(found.stats.caps).toEqual([]);
  expect(found.stats.pruned).toEqual([]);
  expect(replay(snapshot, found.candidate, found.store, POINT_PLANE_RULES, limits, FIGURE_AUTHORITY, { context, goalPolicy }).ok).toBe(
    true,
  );
  return found;
}
/** Compare independently checked mathematical work without using printed grouping as a tie-break. */
function expectRankedRivals(outcome: Extract<ReturnType<typeof solvePointPlane>, { status: 'proved' }>) {
  for (const rival of outcome.planDiagnostics)
    if (rival.argumentPlan !== outcome.argumentPlan && rival.outcome === 'proved') {
      expect(outcome.checkedProof.quality).toBeDefined();
      expect(rival.checkedProof?.quality).toBeDefined();
      expect(outcome.checkedProof.quality!.cost).toBeLessThanOrEqual(rival.checkedProof!.quality!.cost);
    }
}
function facts(claims: readonly Claim[]): readonly FactEntry[] {
  return [...new Map(claims.map((claim) => [factKey(claim), { key: factKey(claim), claim }])).values()].sort((a, b) =>
    compare(a.key, b.key),
  );
}

describe('finite point-plane rule demands', () => {
  it('retains partial-role accelerator descriptors beside independent discovery with the original checker', () => {
    const prepared = ready(input('school-pyramid4-centre-face-distance', 'synthetic'));
    const focused = inferPointPlaneRules(prepared, POINT_PLANE_RULES);
    const metric = focused.find((rule) => rule.id === 'metric.pythagoras')!;
    expect(metric.discovery?.kind).toBe('fact-shapes');
    expect(metric.deferredDiscovery).toBeTypeOf('function');
    expect(metric.check).toBe(POINT_PLANE_RULES.find((rule) => rule.id === metric.id)!.check);
    expect(focused.find((rule) => rule.id === 'source.admit')!.discovery?.kind).toBe('finite-demands');
    const found = search({
      snapshot: prepared.snapshot,
      rules: focused,
      context: prepared.context,
      authority: FIGURE_AUTHORITY,
      goalPolicy: pointPlaneMethodPolicy(
        prepared.snapshot,
        { point: prepared.roles.target, plane: prepared.roles.targetPlane },
        prepared.argumentPlan,
      ),
      goal: (claim) => claim.kind === 'distance-sq' && claim.point === prepared.roles.target && claim.plane === prepared.roles.targetPlane,
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(
      replay(prepared.snapshot, found.candidate, found.store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: pointPlaneMethodPolicy(
          prepared.snapshot,
          { point: prepared.roles.target, plane: prepared.roles.targetPlane },
          prepared.argumentPlan,
        ),
      }).ok,
    ).toBe(true);
  });

  it('selects argument-plan demands while both entries retain the public synthetic context', () => {
    const task = preparePointPlane(input('prism6-distance-plane', 'synthetic'));
    if (task.status !== 'ready') throw new Error(task.reason);
    expect(task.plans.map((plan) => plan.argumentPlan).sort()).toEqual(['geometry', 'volume']);
    for (const prepared of task.plans) {
      expect(prepared.context).toBe(task.context);
      expect(prepared.context.method).toBe('synthetic');
      const seen: string[] = [];
      const probes = POINT_PLANE_RULES.filter((rule) => ['distance.perpendicular', 'volume.base-height'].includes(rule.id)).map((rule) => ({
        ...rule,
        *propose() {
          seen.push(rule.id);
        },
      }));
      for (const rule of focusPointPlaneRules(prepared, probes))
        [...rule.propose({ snapshot: prepared.snapshot, facts: [], spend: () => true })];
      expect(seen).toEqual([prepared.argumentPlan === 'geometry' ? 'distance.perpendicular' : 'volume.base-height']);
      expect(prepared.context).toBe(task.context);
    }
  });

  it.each(['school-prism3-oblique-plane-distance', 'school-pyramid4-edge-height-ratio'])(
    'selects the focused argument plan for %s independently of its public method',
    (id) => {
      const task = preparePointPlane(input(id, 'synthetic'));
      if (task.status !== 'ready') throw new Error(task.reason);
      for (const prepared of task.plans) {
        const rules = focusPointPlaneRules(prepared, POINT_PLANE_RULES);
        expect(rules).not.toBe(POINT_PLANE_RULES);
        expect(prepared.context).toBe(task.context);
        expect(prepared.context.method).toBe('synthetic');
      }
    },
  );

  it.each([
    ['school-box-distance-diagonal-plane', 'synthetic', 'volume', false],
    ['school-box-distance-diagonal-plane', 'volume', 'volume', false],
    ['school-pyramid4-centre-face-distance', 'synthetic', 'geometry', true],
    ['school-pyramid4-centre-face-distance', 'synthetic', 'volume', true],
    ['school-pyramid6-centre-side-face', 'synthetic', 'geometry', true],
    ['school-pyramid6-centre-side-face', 'synthetic', 'volume', true],
    ['school-pyramid4-far-vertex-face-distance', 'synthetic', 'geometry', true],
  ] as const)('completes the remaining bounded plan %s / %s / %s', (id, method, argumentPlan, half) => {
    const prepared = ready(
      { ...input(id, method), ...(id === 'school-pyramid4-far-vertex-face-distance' ? { chapter: 'perpendicularity' as const } : {}) },
      argumentPlan,
    );
    const limits = half ? HALF_LIMITS : undefined;
    const found = prove(prepared, limits);
    expect(found.proof.context).toEqual(prepared.context);
    expect(found.proof.context.method).toBe(method);
  });

  it('retains native stated height when the axial section uses a reflected base carrier', () => {
    const task = assembleSolveInput({
      scene: templateScene('pyramid', { n: '4', a: '6', h: '4' }),
      slots: { point: ['C'], plane: ['S', 'A', 'D'] },
    });
    const outcome = solvePointPlane(task, { rules: POINT_PLANE_RULES });
    expect(outcome.status, JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe('proved');
    if (outcome.status !== 'proved') throw new Error(outcome.status);
    expect(outcome.argumentPlan).toBe('geometry');
    expect(outcome.proofBlocks).toBe(5);
    expectRankedRivals(outcome);
    const height = outcome.checkedProof.applications.find((app) => app.binding.kind === 'pyramid.stated-height')!;
    const direction = outcome.checkedProof.applications.find((app) => app.binding.kind === 'pyramid.height-direction')!;
    expect(height.binding).toMatchObject({ base: planeId(['A', 'B', 'C']) });
    expect(direction.binding).toMatchObject({ base: planeId(['A', 'C', 'D']) });
  });

  it.each([undefined, { a: '8', h: '1/2' }, { a: '1/2', h: '9' }, { a: '5', h: '6' }])(
    'compares the checked perpendicular and independent-volume arguments without a grouping preference for dimensions %j',
    (dimensions) => {
      const task = input('school-pyramid3-vertex-face-distance', 'synthetic', dimensions);
      const outcome = solvePointPlane(task, { rules: POINT_PLANE_RULES });
      expect(outcome.status, JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe('proved');
      if (outcome.status !== 'proved') throw new Error(outcome.status);
      expectRankedRivals(outcome);
      expect(outcome.checkedProof.context).toEqual({ method: 'synthetic', chapter: 'volumes', allowBeyondSyllabus: false });
      const geometry = outcome.planDiagnostics.find((plan) => plan.argumentPlan === 'geometry')!;
      const volume = outcome.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!;
      expect(geometry.outcome).toBe('proved');
      expect(volume.outcome).toBe('proved');
      expect(geometry.checkedProof!.quality!.cost).toBe(volume.checkedProof!.quality!.cost);
      for (const rival of [geometry, volume]) {
        expect(rival.stats.proposals).toBeLessThanOrEqual(rival.allocatedLimits.proposals);
        expect(rival.blocks).toBeLessThanOrEqual(6);
        const centre = rival.checkedProof!.applications.find((app) => app.binding.kind === 'regular.centre')!;
        expect(centre.binding).toMatchObject({ medianMidpoint: expect.any(String) });
      }
      expect(geometry.checkedProof!.applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(true);
      expect(geometry.checkedProof!.applications.flatMap((app) => app.introduces).length).toBeGreaterThan(0);
      expect(volume.checkedProof!.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
      expect(volume.checkedProof!.applications.flatMap((app) => app.introduces).length).toBeGreaterThan(0);
    },
  );

  it('finds the independent oblique volume argument within its synthetic competition quota', () => {
    const prepared = ready(input('school-prism3-oblique-plane-distance', 'synthetic'), 'volume');
    const found = prove(prepared, HALF_LIMITS);
    expect(found.proof.context).toEqual(prepared.context);
    expect(found.proof.context.method).toBe('synthetic');
    // Half of the budget finds the proof the whole competition prices for this argument.
    const competition = solvePointPlane(input('school-prism3-oblique-plane-distance', 'synthetic'), { rules: POINT_PLANE_RULES });
    if (competition.status !== 'proved') throw new Error(competition.status);
    expect(found.proof.cost).toBe(competition.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!.cost);
    const volume = found.proof.applications.find((app) => app.rule === 'volume.base-height')!;
    expect(volume.binding).toMatchObject({
      apex: prepared.strategy.top![2],
      basePlane: planeId([prepared.strategy.base[0], prepared.strategy.top![0], prepared.strategy.base[1]]),
    });
  });

  it.each([
    ['prism6-distance-plane', 'synthetic'],
    ['prism6-distance-plane', 'volume'],
    ['school-prism3-oblique-plane-distance', 'synthetic'],
  ] as const)('retains a checked ordinary proof for %s / %s within the shared budget', (id, method) => {
    prove(ready(input(id, method)));
  });

  it('uses the original height directly and retains only the forward target-volume scaling', () => {
    const prepared = ready(input('school-pyramid4-edge-height-ratio', 'volume'));
    const found = prove(prepared),
      rules = registry(prepared),
      applications = found.proof.applications;
    const rootVolume = applications.find((app) => app.rule === 'volume.base-height')!;
    expect(rootVolume.binding).toMatchObject({ apex: 'S', basePlane: planeId(['A', 'B', 'C']) });
    expect(applications.filter((app) => app.rule === 'volume.affine-scale')).toHaveLength(1);
    expect(applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
    const known = facts(Object.values(found.store).flatMap((app) => app.outputs));
    const view = { snapshot: prepared.snapshot, facts: known, spend: () => true };
    const volumes = [...rules.find((rule) => rule.id === 'volume.base-height')!.propose(view)];
    expect(volumes).toHaveLength(1);
    expect(volumes[0].binding).toEqual(rootVolume.binding);
    const affine = [...rules.find((rule) => rule.id === 'volume.affine-scale')!.propose(view)];
    expect(affine).toHaveLength(1);
    const proposal = affine[0];
    if (proposal.binding.kind !== 'volume.affine-scale') throw new Error('Wrong rule');
    const premise = known.find((entry) => entry.key === proposal.premises.at(-1))!.claim;
    expect(premise.kind).toBe('tetra-volume-sq');
    if (premise.kind !== 'tetra-volume-sq') throw new Error('Missing volume');
    expect(premise.tetra.includes(proposal.binding.point)).toBe(false);
    expect(proposal.binding.point).toBe(prepared.roles.target);
  });

  it.each(['synthetic', 'volume'] as const)('proves each other native lateral carrier for hexagon / %s', (method) => {
    const original = input('prism6-distance-plane', method);
    const prepared = ready(original),
      { base, top } = prepared.strategy;
    const quad = [base[1], base[2], top![1], top![2]];
    for (let omit = 0; omit < quad.length; omit++) {
      const ids = quad.filter((_, i) => i !== omit);
      if (planeId(ids as [string, string, string]) === prepared.roles.targetPlane) continue;
      const face = ids.map((id) => ({ id, name: prepared.snapshot.points[id].name!, position: resolvePoint(prepared.snapshot, id)! }));
      prove(ready({ ...original, slots: { ...original.slots, plane: face }, planeNames: [face] }));
    }
  });

  it('retains the independent volume spine for each other square-base carrier', () => {
    const original = input('school-pyramid4-edge-height-ratio', 'volume'),
      prepared = ready(original);
    const base = prepared.strategy.base;
    for (let omit = 0; omit < base.length; omit++) {
      const ids = base.filter((_, i) => i !== omit);
      if (planeId(ids as [string, string, string]) === prepared.roles.targetPlane) continue;
      const face = ids.map((id) => ({ id, name: prepared.snapshot.points[id].name!, position: resolvePoint(prepared.snapshot, id)! }));
      prove(ready({ ...original, slots: { ...original.slots, plane: face }, planeNames: [face] }));
    }
  });

  it('preserves authority checks, metadata and unrelated strategies', () => {
    const prepared = ready(input('prism6-distance-plane', 'synthetic'));
    const focused = focusPointPlaneRules(prepared, POINT_PLANE_RULES);
    expect(focused).toHaveLength(POINT_PLANE_RULES.length);
    for (let i = 0; i < focused.length; i++) {
      expect(focused[i].check).toBe(POINT_PLANE_RULES[i].check);
      const { propose: _a, discovery: _descriptor, ...actual } = focused[i],
        { propose: _b, ...original } = POINT_PLANE_RULES[i];
      expect(actual).toEqual(original);
    }
    const other = ready(input('school-box-distance-intercepts', 'volume'));
    expect(focusPointPlaneRules(other, POINT_PLANE_RULES)).toBe(POINT_PLANE_RULES);
  });

  it('charges selection and passes only existing requested facts into joins, ignoring equal numerical values', () => {
    const prepared = ready(input('prism6-distance-plane', 'volume'));
    const original = POINT_PLANE_RULES.find((rule) => rule.id === 'area.right-triangle')!;
    let seen: RuleView | undefined;
    const probe = {
      ...original,
      *propose(view: RuleView) {
        seen = view;
      },
    };
    const rule = focusPointPlaneRules(prepared, [probe])[0];
    const { base: b } = prepared.strategy;
    const required: Claim = { kind: 'length-sq', segment: [b[1], b[2]], value: radFromInt(4) };
    const unwanted: Claim = { kind: 'length-sq', segment: [b[4], b[5]], value: radFromInt(4) };
    const entries = facts([required, unwanted]);
    expect([...rule.propose({ snapshot: prepared.snapshot, facts: entries, spend: () => false })]).toEqual([]);
    expect(seen).toBeUndefined();
    let charges = 0;
    [
      ...rule.propose({
        snapshot: prepared.snapshot,
        facts: entries,
        byKey: new Map(entries.map((entry) => [entry.key, entry])),
        byShape: new Map(entries.map((entry) => [factShape(entry.claim), [entry]])),
        factRevision: { added: entries },
        spend: () => {
          charges++;
          return true;
        },
      }),
    ];
    expect(charges).toBeGreaterThanOrEqual(entries.length);
    expect(seen!.facts.map((entry) => entry.claim)).toEqual([required]);
    expect(seen!.facts[0]).toBe(entries.find((entry) => entry.claim === required));
    expect(seen!.byKey).toBeUndefined();
    expect(seen!.byShape).toBeUndefined();
    expect(seen!.factRevision).toBeUndefined();
  });
});
