import { withTechniques } from '../planning/techniques/registry';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { compare, factKey, planeId } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { replay, searchLimits } from '../claim/replay';
import { resolvePoint, holds } from '../claim/truth';
import type { Claim, FactEntry, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pyramidHeightDirection } from '../rules/definitionRegular';
import { createFigureSnapshot } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane as prepareOrdinaryPointPlane, type PreparedPointPlaneTask } from './prepare';
import { withCompetitionScope } from '../claim/competitionScope';
import { compileGoalGraph } from '../planning/goalGraph';
import { goalGraphRules } from '../planning/goalGraphRules';
import { solvePointPlane, solvePreparedPointPlane } from './solve';
import type { PointPlaneArgumentPlan } from './strategies';

const preparePointPlane = (input: SolveInput) => withTechniques([], () => prepareOrdinaryPointPlane(input));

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
type SourceQuestion = PreparedPointPlaneTask & { readonly argumentPlan: PointPlaneArgumentPlan };
function ready(
  value: SolveInput,
  argumentPlan: PointPlaneArgumentPlan = value.method === 'volume' ? 'volume' : 'geometry',
): SourceQuestion {
  const prepared = preparePointPlane(value);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return { ...prepared, argumentPlan };
}
function sourceRings(prepared: SourceQuestion) {
  const figure = prepared.figure;
  if (figure.kind === 'box' || figure.kind === 'regular-prism') return { base: figure.bottom, top: figure.top };
  if (figure.kind === 'regular-pyramid') return { base: figure.base, top: undefined };
  throw Error('This source does not have a native cyclic base');
}
function prove(prepared: SourceQuestion, limits?: Partial<SearchLimits>) {
  const found = withCompetitionScope(
    {
      id: `native-question-${prepared.argumentPlan}`,
      accept: (_owner, _snapshot, proof) =>
        proof.applications.some((application) => application.rule === 'distance.from-volume') === (prepared.argumentPlan === 'volume'),
    },
    () => solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES, limits }),
  );
  expect(found.status, JSON.stringify('stats' in found ? found.stats : found)).toBe('proved');
  if (found.status !== 'proved') throw Error(found.status);
  const policy = pointPlaneMethodPolicy(found.snapshot, prepared.question, prepared.argumentPlan);
  expect(
    replay(found.snapshot, found.proof, found.applications, POINT_PLANE_RULES, limits, FIGURE_AUTHORITY, {
      context: prepared.context,
      goalPolicy: policy,
    }).ok,
  ).toBe(true);
  for (const key of ['proposals', 'combinations', 'expansions', 'goals', 'facts', 'applications'] as const)
    expect(found.stats[key]).toBeLessThanOrEqual(searchLimits(limits, found.snapshot)[key]);
  return { ...found, candidate: found.proof, store: found.applications, proof: found.checkedProof, renderPlan: found.plan };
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

describe('native point-plane open goal programs', () => {
  it('keeps an authored alias of a native base outside the original height-direction source checker', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const base = planeId(['A', 'B', 'C']),
      alias = planeId(['A', 'B', 'O']),
      snapshot = createFigureSnapshot(
        scene,
        ['S', 'A', 'B', 'C', 'O'],
        {
          [base]: { triple: ['A', 'B', 'C'] },
          [alias]: { triple: ['A', 'B', 'O'] },
        },
        {},
      )!;
    const binding = { kind: 'pyramid.height-direction' as const, apex: 'S', centre: 'O', base },
      centre = { kind: 'polygon-centre' as const, point: 'O', cycle: ['A', 'B', 'C', 'D'] as const };
    expect(pyramidHeightDirection.check(snapshot, binding, [centre])).not.toBeNull();
    expect(holds(snapshot, { kind: 'line-perp-plane', line: ['S', 'O'], plane: alias })).toBe(true);
    expect(pyramidHeightDirection.check(snapshot, { ...binding, base: alias }, [centre])).toBeNull();
  });
  it('uses the original theorem declarations and a source-only question without prepared proof programs', () => {
    const task = ready(input('school-pyramid4-centre-face-distance', 'synthetic'));
    expect(task.ordinary.source).toBe(task.source);
    expect(POINT_PLANE_RULES.some((rule) => rule.theorem?.inverse)).toBe(true);
    prove(task);
  });
  it('retains independently checked geometry and volume roots under the same public synthetic context', () => {
    const value = input('prism6-distance-plane', 'synthetic');
    for (const argument of ['geometry', 'volume'] as const) {
      const task = ready(value, argument),
        found = prove(task);
      expect(found.proof.context).toEqual(task.context);
      expect(found.proof.context.method).toBe('synthetic');
      expect(found.proof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(argument === 'volume');
      if (argument === 'volume') expect(found.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
    }
  });
  it.each(['school-prism3-oblique-plane-distance', 'school-pyramid4-edge-height-ratio'])(
    'retains the original source independently of the requested method for %s',
    (id) => {
      const task = ready(input(id, 'synthetic'));
      expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
      expect(task.context.method).toBe('synthetic');
      expect(task.ordinary.context).toBe(task.context);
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
    const prepared = preparePointPlane(task);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = withCompetitionScope(
      {
        id: 'native-reflected-geometry',
        accept: (_owner, _snapshot, proof) => !proof.applications.some((app) => app.rule === 'distance.from-volume'),
      },
      () => solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES }),
    );
    expect(outcome.status, JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe('proved');
    if (outcome.status !== 'proved') throw new Error(outcome.status);
    expect(outcome.argumentPlan).toBe('geometry');
    expect(outcome.proofBlocks).toBe(5);
    expectRankedRivals(outcome);
    const height = outcome.checkedProof.applications.find((app) => app.binding.kind === 'pyramid.stated-height')!;
    const direction = outcome.checkedProof.applications.find((app) => app.binding.kind === 'pyramid.height-direction')!;
    expect(height.binding).toMatchObject({ base: planeId(['A', 'B', 'C']) });
    expect(direction.binding).toMatchObject({
      apex: height.binding.kind === 'pyramid.stated-height' ? height.binding.apex : '',
      centre: height.binding.kind === 'pyramid.stated-height' ? height.binding.centre : '',
    });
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
      const geometry = prove(ready(task, 'geometry')),
        volume = prove(ready(task, 'volume'));
      expect(geometry.checkedProof.quality!.cost).toBe(volume.checkedProof.quality!.cost);
      for (const rival of [geometry, volume]) {
        expect(rival.proofBlocks).toBeLessThanOrEqual(6);
        const centre = rival.checkedProof.applications.find((app) => app.binding.kind === 'regular.centre')!;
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
    expect(found.proof.cost).toBe(prove(ready(input('school-prism3-oblique-plane-distance', 'synthetic'), 'volume')).proof.cost);
    const volume = found.proof.applications.find((app) => app.rule === 'volume.base-height')!;
    expect(volume.binding).toMatchObject({
      apex: sourceRings(prepared).top![2],
      basePlane: planeId([sourceRings(prepared).base[0], sourceRings(prepared).top![0], sourceRings(prepared).base[1]]),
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
      applications = found.proof.applications;
    const rootVolume = applications.find((app) => app.rule === 'volume.base-height')!;
    expect(rootVolume.binding).toMatchObject({ apex: 'S', basePlane: planeId(['A', 'B', 'C']) });
    expect(applications.filter((app) => app.rule === 'volume.affine-scale')).toHaveLength(1);
    expect(applications.some((app) => app.rule === 'metric.right-triangle-altitude')).toBe(false);
    const forward = applications.filter((application) => application.binding.kind === 'volume.affine-scale');
    expect(forward.length).toBeGreaterThan(0);
    for (const application of forward) {
      if (application.binding.kind !== 'volume.affine-scale') throw Error('Wrong scaling role');
      const reference = application.premises.at(-1)!,
        parent = found.store[reference.app].outputs[reference.output];
      expect(parent.kind).toBe('tetra-volume-sq');
      if (parent.kind !== 'tetra-volume-sq') throw Error('Missing independent parent volume');
      expect(parent.tetra.includes(application.binding.point)).toBe(false);
      expect(application.binding.point).toBe(prepared.question.point);
    }
  });

  it.each(['synthetic', 'volume'] as const)('proves each other native lateral carrier for hexagon / %s', (method) => {
    const original = input('prism6-distance-plane', method);
    const prepared = ready(original),
      { base, top } = sourceRings(prepared);
    const quad = [base[1], base[2], top![1], top![2]];
    for (let omit = 0; omit < quad.length; omit++) {
      const ids = quad.filter((_, i) => i !== omit);
      if (planeId(ids as [string, string, string]) === prepared.question.plane) continue;
      const face = ids.map((id) => ({ id, name: prepared.source.points[id].name!, position: resolvePoint(prepared.source, id)! }));
      prove(ready({ ...original, slots: { ...original.slots, plane: face }, planeNames: [face] }));
    }
  });

  it('retains the independent volume spine for each other square-base carrier', () => {
    const original = input('school-pyramid4-edge-height-ratio', 'volume'),
      prepared = ready(original);
    const base = sourceRings(prepared).base;
    for (let omit = 0; omit < base.length; omit++) {
      const ids = base.filter((_, i) => i !== omit);
      if (planeId(ids as [string, string, string]) === prepared.question.plane) continue;
      const face = ids.map((id) => ({ id, name: prepared.source.points[id].name!, position: resolvePoint(prepared.source, id)! }));
      prove(ready({ ...original, slots: { ...original.slots, plane: face }, planeNames: [face] }));
    }
  });

  it('keeps original checkers and publication ownership independent of native source recipes', () => {
    for (const id of ['prism6-distance-plane', 'school-box-distance-intercepts']) {
      const prepared = ready(input(id, id === 'prism6-distance-plane' ? 'synthetic' : 'volume'));
      const found = prove(prepared);
      expect(found.rendered.semanticExplanation).toBeDefined();
      expect(found.derivation.gaps).toEqual([]);
      for (const application of found.proof.applications) {
        const original = POINT_PLANE_RULES.find((rule) => rule.id === application.rule)!;
        const premises = application.premises.map((port) => found.store[port.app].outputs[port.output]);
        expect(original.check(found.snapshot, application.binding, premises)).toEqual({
          outputs: application.outputs,
          introduces: application.introduces,
        });
      }
    }
  });

  it('charges exact-port selection and passes only established requested facts to the original checker', () => {
    const prepared = ready(input('prism6-distance-plane', 'volume')),
      found = prove(prepared),
      application = found.proof.applications.find(
        (app) => app.rule === 'area.base-altitude' || app.rule === 'area.right-triangle' || app.rule === 'area.equilateral',
      )!;
    expect(application).toBeDefined();
    const original = POINT_PLANE_RULES.find((rule) => rule.id === application.rule)!;
    const required = application.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
    const metric = required.find((claim) => claim.kind === 'length-sq')!;
    if (metric.kind !== 'length-sq') throw Error('Missing measured leg');
    const unwanted: Claim = { ...metric, segment: [sourceRings(prepared).base[4], sourceRings(prepared).base[5]] };
    const entries = facts([...required, unwanted]),
      seen: (readonly Claim[])[] = [];
    const probe = {
      ...original,
      check(snapshot: Parameters<typeof original.check>[0], binding: Parameters<typeof original.check>[1], premises: readonly Claim[]) {
        seen.push(premises);
        return original.check(snapshot, binding, premises);
      },
    };
    // One explicitly finite request is reconstructed from a freshly checked application, independently of family discovery.
    const root = application.outputs[0],
      rootGoal = (
        'value' in root ? Object.fromEntries(Object.entries(root).filter(([key]) => key !== 'value')) : root
      ) as import('../claim/types').ClaimPattern;
    const compiled = compileGoalGraph({
      snapshot: found.snapshot,
      context: found.proof.context,
      registry: [probe],
      publisher: { id: 'exact-port-contract', goalPolicy: 'original-checker', presentation: 'finite-contract', requiredChapters: [] },
      domain: { id: 'actual-application', points: Object.keys(found.snapshot.points), ruleIds: [probe.id], expansionDepth: 1 },
      roots: [rootGoal],
      expand: () => [{ binding: application.binding, premises: required, conditions: [] }],
    });
    const rule = goalGraphRules(compiled, { gated: true, boundRequests: true })[0],
      descriptor = rule.discovery;
    if (descriptor?.kind !== 'finite-demands') throw Error('Missing exact graph jobs');
    expect([...descriptor.propose({ snapshot: found.snapshot, facts: entries, spend: () => false }, application.binding)]).toEqual([]);
    expect(seen).toEqual([]);
    let charges = 0;
    const proposals = [
      ...descriptor.propose(
        {
          snapshot: found.snapshot,
          facts: entries,
          byKey: new Map(entries.map((entry) => [entry.key, entry])),
          byShape: new Map(entries.map((entry) => [factShape(entry.claim), [entry]])),
          factRevision: { added: entries },
          spend: () => {
            charges++;
            return true;
          },
        },
        application.binding,
      ),
    ];
    expect(charges).toBeGreaterThanOrEqual(entries.length);
    expect(proposals.length).toBeGreaterThan(0);
    for (const proposal of proposals) expect(proposal.premises).toEqual(required.map(factKey));
    for (const premises of seen) {
      expect(premises).toEqual(required);
      expect(premises).not.toContain(unwanted);
      expect(premises.every((claim) => entries.some((entry) => entry.claim === claim))).toBe(true);
    }
  });
});
