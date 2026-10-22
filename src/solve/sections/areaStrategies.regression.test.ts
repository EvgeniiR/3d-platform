import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { projectionDivision } from '../rules/projectionDivision';
import { positionNativeOutside, positionDivisionOutside } from '../rules/positions';
import { metricIsoscelesAltitude } from '../rules/elementaryMetric';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { factKey, stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, FactEntry, ProofContext, RuleBinding, RuleId, RuleRegistry } from '../claim/types';
import { focusRules } from '../planning/focus';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { ANGLE_PROJECTION_RULES } from '../rules/angleProjection';
import { LINEAR_ANGLE_RULES } from '../rules/linearAngle';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { sectionGoalPolicy } from './goalPolicy';
import { cubeCornerInventory, sectionTraceCertificate } from './traceCertificate';
import { extendCubeAreaRecipe, extendPyramidAreaRecipe, extendPyramidAreaRecipes } from './areaStrategies';
import { prepareSection } from './prepare';
import { inventoryFixture, sectionBase, sectionInput } from './prepare.testSupport';
import type { SectionPlanRecipe } from './types';

const context: ProofContext = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false };
const registry: RuleRegistry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      ...ANGLE_METRIC_RULES,
      ...ANGLE_PROJECTION_RULES,
      ...LINEAR_ANGLE_RULES,
      ...SECTION_INCIDENCE_RULES,
      ...SECTION_RATIO_RULES,
      ...SECTION_SHAPE_RULES,
      ...SECTION_AREA_RULES,
      metricIsoscelesAltitude,
      incidenceNoncollinearPlane,
      projectionDivision,
      positionNativeOutside,
      positionDivisionOutside,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
function admitRecipe(input: ReturnType<typeof sectionInput>, recipe: SectionPlanRecipe) {
  const prepared = prepareSection({ ...input, method: 'synthetic', chapter: context.chapter }, 'section', () => [recipe]);
  if (prepared.status !== 'ready') throw new Error(`Area fixture admission failed: ${prepared.reason}`);
  return prepared.plans[0];
}
function fixture(input = sectionInput(), actualCorners = false) {
  const base = sectionBase(input),
    pyramid = sectionCapability(base)?.family === 'pyramid-midpoint-diagonal',
    corners = (actualCorners ? (pyramid ? pyramidMidpointDiagonalCorners : cubeParallelReferenceCorners) : inventoryFixture)({
      base,
      context,
      question: { kind: base.section!.kind, plane: base.section!.plane },
    })[0];
  const recipe = (pyramid ? extendPyramidAreaRecipe : extendCubeAreaRecipe)(base, context, corners)!;
  expect(recipe).not.toBeNull();
  // Use the public admission contract, including explicit constructor incidences
  // requested by the boundary. Demands enumerate facts; they never assert them.
  const { snapshot } = admitRecipe(input, recipe);
  expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
  return { input, base, corners, recipe, snapshot };
}

/** Corner theorem outputs are explicit contract assumptions, never admitted snapshot sources. */
function cornerContract(f: ReturnType<typeof fixture>): Claim[] {
  const cap = sectionCapability(f.base);
  if (cap?.family !== 'cube-parallel-triangle') throw new Error('Cube expected');
  const { A, B, C, A1, C1, D1, K } = cap.roles,
    [P, Q, R, U, V] = f.corners.goalCorners.map((p) => p.point);
  const kd = f.base.points[K].definition;
  if (kd.kind !== 'division') throw new Error('Authored division expected');
  const t = kd.a === A ? kd.t : radSub(RAD_ONE, kd.t),
    other = radSub(RAD_ONE, t);
  return [
    ...f.corners.goalCorners.map((p): Claim => ({ kind: 'on-line', point: p.point, line: p.edge })),
    { kind: 'division', point: P, a: A, b: B, t },
    { kind: 'division', point: Q, a: B, b: C, t: other },
    { kind: 'division', point: R, a: C, b: C1, t },
    { kind: 'division', point: U, a: C1, b: D1, t: other },
    { kind: 'division', point: V, a: D1, b: A1, t },
    { kind: 'convex-polygon', cycle: f.corners.cycle },
    { kind: 'section-boundary', plane: f.recipe.question.plane, cycle: f.corners.cycle },
    ...f.corners.cycle.map((point): Claim => ({ kind: 'in-plane', point, plane: f.recipe.question.plane })),
  ];
}

/** Fixed theorem worksheet for the tail only: no search, candidate ranking or repeated closure. */
function worksheet(f: ReturnType<typeof fixture>, assumptions = cornerContract(f)) {
  const facts = new Map(assumptions.map((claim) => [factKey(claim), claim]));
  for (const claim of assumptions) expect(holds(f.snapshot, claim)).toBe(true);
  const introduced = new Set<string>(),
    used = new Set<RuleId>();
  const applied: { kind: RuleId; binding: RuleBinding; premises: readonly Claim[]; outputs: readonly Claim[] }[] = [];
  const checkedBindings = new Set<string>();
  const focused = focusRules(f.snapshot, f.recipe.demands, registry, f.recipe.ruleIds);
  function step(kind: RuleId) {
    const rule = focused.find((r) => r.id === kind)!;
    expect(rule, kind).toBeDefined();
    const entries = [...facts].map(([key, claim]) => ({ key, claim }));
    for (const proposal of rule.propose({ snapshot: f.snapshot, facts: entries, spend: () => true })) {
      const key = stableKey(proposal.binding);
      if (checkedBindings.has(key)) continue;
      const premises = proposal.premises.map((key) => facts.get(key)!);
      const checked = rule.check(f.snapshot, proposal.binding, premises);
      expect(checked, `${kind} ${key}`).not.toBeNull();
      for (const claim of checked!.outputs) facts.set(factKey(claim), claim);
      for (const point of checked!.introduces) introduced.add(point);
      applied.push({ kind, binding: proposal.binding, premises, outputs: checked!.outputs });
      checkedBindings.add(key);
      used.add(kind);
    }
  }
  // Native definitions and carrier incidences; the feet retain their own paid constructions.
  step('definition.box');
  step('source.admit');
  step('section.native-face');
  step('incidence.definition');
  step('incidence.affine');
  step('construction.foot-line');
  step('incidence.definition');
  step('incidence.line-in-plane');
  step('incidence.point-on-contained-line');
  step('incidence.line-in-plane');
  step('incidence.point-on-contained-line');
  step('incidence.line-in-plane');
  step('perpendicular.planes');
  step('perpendicular.plane-section');
  step('parallel.on-line');
  step('parallel.perpendicular-transfer');
  step('parallel.perpendicular-transfer');
  step('perpendicular.two-directions');
  step('projection.foot-plane');
  step('projection.division');
  // Proved projected shares and right triangles supply the remaining foot height.
  step('perpendicular.plane-direction');
  step('metric.pythagoras');
  step('metric.division-length');
  step('metric.pythagoras');
  step('metric.foot-line-lengths');
  step('metric.division-length');
  step('area.right-triangle');
  step('perpendicular.three');
  step('angle.right-ratio');
  step('angle.linear-dihedral');
  step('angle.planes');
  step('section.shape');
  step('section.shape');
  step('section.area-rectangle');
  step('section.area-corner-cuts');
  step('section.area-projection');
  step('section.area-goal');
  return { facts: [...facts.values()], introduced, used, applied };
}

/** Finite unit declarations with real sources and default public replay limits. */
function replayArea(f: ReturnType<typeof fixture>, goalCorners: number, expected: string) {
  // Development replay of the finite declarations, matching the corner lane's unit harness.
  // No common search, candidate competition, presentation gate or production activation.
  const admitted = admitRecipe(f.input, f.recipe);
  expect(admitted.snapshot.id).toBe(f.snapshot.id);
  const rules = focusRules(f.snapshot, admitted.recipe.demands, registry, admitted.recipe.ruleIds, { finiteOnly: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  let root: EvidenceRef | undefined,
    charges = 0;
  for (let round = 0; round < f.recipe.demands.length && !root; round++) {
    let progress = false;
    for (const rule of rules) {
      for (const proposal of rule.propose({ snapshot: f.snapshot, facts: [...facts.values()], spend: () => ++charges < 250000 })) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const checked = rule.check(
          f.snapshot,
          proposal.binding,
          proposal.premises.map((k) => facts.get(k)!.claim),
        );
        expect(checked, key).not.toBeNull();
        applied.add(key);
        if (checked!.outputs.every((c) => facts.has(factKey(c)))) continue;
        const app = application(
          f.snapshot,
          proposal.binding,
          proposal.premises.map((k) => evidence.get(k)!),
          checked!.outputs,
          checked!.introduces,
        );
        apps.set(app.id, app);
        checked!.outputs.forEach((claim, i) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, i));
          }
          if (claim.kind === 'section-area-sq') root = ref(app, i);
        });
        progress = true;
      }
    }
    if (!progress) break;
  }
  expect(
    root,
    `Unresolved declarations: ${f.recipe.demands
      .filter((d) => !applied.has(stableKey(d.binding)))
      .map((d) => stableKey(d.binding))
      .join('\n')}`,
  ).toBeDefined();
  expect(charges).toBeLessThan(250000);
  const used = new Set<string>();
  const visit = (r: EvidenceRef) => {
    if (used.has(r.app)) return;
    used.add(r.app);
    apps.get(r.app)!.premises.forEach(visit);
  };
  visit(root!);
  const candidate = { root: root!, applications: [...used] },
    store = Object.fromEntries(apps);
  const result = replay(f.snapshot, candidate, store, registry, { auxiliaries: 3, goalCorners }, SECTION_AUTHORITY, {
    context,
    goalPolicy: sectionGoalPolicy(f.snapshot, context),
  });
  expect(result, result.ok ? undefined : result.error).toMatchObject({ ok: true });
  if (!result.ok) throw new Error(result.error);
  const boundary = result.proof.applications.find((app) => app.rule === 'section.boundary')!;
  const boundaryRule = registry.find((rule) => rule.id === boundary.rule)!;
  const boundaryPremises = boundary.premises.map((r) => store[r.app].outputs[r.output]);
  for (const goal of f.recipe.goalCorners) {
    const key = factKey({ kind: 'on-line', point: goal.point, line: goal.edge });
    const at = boundaryPremises.findIndex((claim) => factKey(claim) === key);
    expect(at, 'The boundary consumes the constructed corner incidence').toBeGreaterThanOrEqual(0);
    expect(store[boundary.premises[at].app].introduces).toContain(goal.point);
    expect(
      boundaryRule.check(
        f.snapshot,
        boundary.binding,
        boundaryPremises.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
  }
  expect(result.proof.applications.flatMap((a) => a.introduces).sort()).toEqual(Object.keys(f.recipe.auxiliaries).sort());
  expect(sectionTraceCertificate(f.snapshot, f.recipe, result.proof)?.events).toHaveLength(goalCorners === 5 ? 6 : 2);
  const value = result.proof.applications.find((a) => a.id === result.proof.root.app)!.outputs[result.proof.root.output];
  expect(value.kind === 'section-area-sq' && radEq(value.value, q(expected))).toBe(true);
  for (const [limits, error] of [
    [{ auxiliaries: 2, goalCorners }, 'Auxiliary point budget'],
    [{ auxiliaries: 3, goalCorners: goalCorners - 1 }, 'Goal corner budget'],
  ] as const)
    expect(
      replay(f.snapshot, candidate, store, registry, limits, SECTION_AUTHORITY, {
        context,
        goalPolicy: sectionGoalPolicy(f.snapshot, context),
      }),
    ).toMatchObject({ ok: false, error });
  for (const app of result.proof.applications.filter((a) => a.introduces.length || a.rule === 'section.boundary')) {
    const removed = { ...store };
    delete removed[app.id];
    expect(
      replay(f.snapshot, candidate, removed, registry, { auxiliaries: 3, goalCorners }, SECTION_AUTHORITY, {
        context,
        goalPolicy: sectionGoalPolicy(f.snapshot, context),
      }).ok,
    ).toBe(false);
  }
  // Explicit external diagnostic capture: these finite unit proofs are never search results.
  const cache = process.env.SECTION_RECIPE_CACHE_DIR;
  if (cache && ['2028', '216'].includes(expected)) {
    mkdirSync(cache, { recursive: true });
    const name = `headline-quality-${goalCorners === 5 ? 'cube' : 'pyramid'}-${f.recipe.id.split('.area-')[1]}`;
    writeFileSync(
      join(cache, `${name}.bin`),
      serialize({ snapshot: f.snapshot, recipe: f.recipe, proof: result.proof, candidate, store, charges, context }),
    );
  }
  return { proof: result.proof, candidate, store, charges };
}

describe('cube area recipe extension', () => {
  it('composes the actual corner recipe and replays the complete root under paired original source authority', () => {
    const f = fixture(sectionInput(), true),
      cap = sectionCapability(f.base);
    if (cap?.family !== 'cube-parallel-triangle' || f.base.figure?.kind !== 'box') throw new Error('Cube expected');
    const inventory = cubeCornerInventory(cap.roles, f.base.figure);
    expect(Object.keys(f.recipe.auxiliaries).sort()).toEqual(
      [...Object.keys(f.corners.auxiliaries), ...Object.values(inventory.areaTail.points)].sort(),
    );
    expect(f.recipe.cycle).toEqual(f.corners.cycle);
    for (const demand of f.corners.demands)
      expect(f.recipe.demands.find((d) => stableKey(d.binding) === stableKey(demand.binding))?.facts).toEqual(
        expect.arrayContaining([...demand.facts]),
      );
    replayArea(f, 5, '2028');
  });
  it('requires every checked tail hypothesis even when all coordinates and the final numeric answer stay correct', () => {
    const f = fixture(),
      result = worksheet(f);
    const critical: readonly RuleId[] = [
      'projection.division',
      'metric.foot-line-lengths',
      'perpendicular.plane-section',
      'projection.foot-plane',
      'angle.right-ratio',
      'angle.linear-dihedral',
      'angle.planes',
      'area.right-triangle',
      'section.area-corner-cuts',
      'section.area-projection',
      'section.area-goal',
    ];
    for (const id of critical) expect(result.used.has(id), id).toBe(true);
    for (const app of result.applied.filter((a) => critical.includes(a.kind)))
      for (let i = 0; i < app.premises.length; i++)
        expect(
          registry
            .find((r) => r.id === app.kind)!
            .check(
              f.snapshot,
              app.binding,
              app.premises.filter((_, j) => i !== j),
            ),
          `${app.kind} missing ${i}`,
        ).toBeNull();
  });

  it('retains each projection role and rejects exchanged endpoint feet', () => {
    const f = fixture(),
      result = worksheet(f);
    const applications = result.applied.filter((a) => a.binding.kind === 'projection.division');
    expect(applications).toHaveLength(2);
    for (const app of applications) {
      const binding = app.binding;
      if (binding.kind !== 'projection.division') throw new Error('Projection division expected');
      expect(
        projectionDivision.check(f.snapshot, { ...binding, firstFoot: binding.secondFoot, secondFoot: binding.firstFoot }, app.premises),
      ).toBeNull();
      expect(app.premises.filter((c) => c.kind === 'foot-plane')).toHaveLength(3);
      expect(app.outputs).toHaveLength(1);
      expect(app.outputs[0].kind).toBe('division');
    }
  });

  it('preserves the corner contract, reserves exactly three foot-line points, and requests no numeric conclusions', () => {
    const { base, corners, recipe } = fixture();
    const original = structuredClone(corners);
    expect(extendCubeAreaRecipe(base, { ...context, method: 'traces' }, corners)).toEqual(recipe);
    expect(corners).toEqual(original);
    expect(recipe.cycle).toEqual(corners.cycle);
    expect(recipe.goalCorners).toEqual(corners.goalCorners);
    expect(recipe.traceEvents).toEqual(corners.traceEvents);
    expect(Object.values(recipe.auxiliaries).filter((p) => p.definition.kind === 'foot-line')).toHaveLength(3);
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(8);
    expect(Object.isFrozen(recipe.demands)).toBe(true);
    expect(recipe.demands.flatMap((d) => d.facts).every((fact) => !('value' in fact))).toBe(true);
    expect(recipe.ruleIds.every((id) => registry.some((r) => r.id === id))).toBe(true);
    // Every new plane is an actual native face carrier, never a fabricated triangle trigger.
    const native = new Set(base.figure?.kind === 'box' ? [...base.figure.bottom, ...base.figure.top] : []);
    expect(Object.values(recipe.planes).every((p) => !('triple' in p) || p.triple.every((id) => native.has(id)))).toBe(true);
    const dihedral = recipe.demands.find((d) => d.binding.kind === 'angle.linear-dihedral')!.binding;
    expect(dihedral.kind).toBe('angle.linear-dihedral');
    if (dihedral.kind === 'angle.linear-dihedral') {
      expect(dihedral.firstFoot).toBe(dihedral.secondFoot);
      expect(dihedral.translated).toBe(dihedral.second);
      expect(dihedral.first).not.toBe(dihedral.second);
    }
  });
  it('retains incoming demands and maps rotated/reversed cycles vertexwise', () => {
    const f = fixture(),
      rotated = [...f.corners.cycle.slice(2), ...f.corners.cycle.slice(0, 2)].reverse();
    const extra = { binding: { kind: 'section.area-goal' as const, plane: f.corners.question.plane, cycle: rotated }, facts: [] };
    const input: SectionPlanRecipe = {
      ...f.corners,
      cycle: rotated,
      route: { kind: 'traces', sections: [] },
      demands: [extra],
      ruleIds: ['section.area-goal'],
    };
    const recipe = extendCubeAreaRecipe(f.base, context, input)!;
    expect(recipe.cycle).toEqual(rotated);
    expect(recipe.route).toEqual(input.route);
    expect(recipe.demands.filter((d) => stableKey(d.binding) === stableKey(extra.binding))).toHaveLength(1);
    const projection = recipe.demands.find((d) => d.binding.kind === 'section.area-projection')!.binding;
    if (projection.kind !== 'section.area-projection') throw new Error('Projection expected');
    for (let i = 0; i < projection.cycle.length; i++) {
      const point = projection.cycle[i],
        foot = projection.projected[i];
      if (point !== foot)
        expect(
          recipe.demands.some((d) => d.binding.kind === 'projection.foot-plane' && d.binding.point === point && d.binding.foot === foot),
        ).toBe(true);
    }
  });
  it('rejects incompatible goals, incomplete or reordered boundaries and an upstream fourth ordinary point', () => {
    const f = fixture();
    expect(extendCubeAreaRecipe(f.base, { ...context, method: 'volume' }, f.corners)).toBeNull();
    expect(extendCubeAreaRecipe(f.base, context, { ...f.corners, question: { ...f.corners.question, kind: 'section-kind' } })).toBeNull();
    expect(extendCubeAreaRecipe(f.base, context, { ...f.corners, goalCorners: f.corners.goalCorners.slice(1) })).toBeNull();
    const cycle = [...f.corners.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(extendCubeAreaRecipe(f.base, context, { ...f.corners, cycle })).toBeNull();
    expect(extendCubeAreaRecipe(f.base, context, { ...f.corners, auxiliaries: f.recipe.auxiliaries })).toBeNull();
    const pyramid = sectionBase(sectionInput('pyramid'));
    expect(extendCubeAreaRecipe(pyramid, context, inventoryFixture({ base: pyramid, context, question: pyramid.section! })[0])).toBeNull();
  });
  it('normalizes a reversed authored share and derives all tail metrics from the corner contract', () => {
    const input = sectionInput(),
      scene = structuredClone(input.scene!);
    scene.points.find((p) => p.id === 'K')!.def = { kind: 'on-line', a: 'A1', b: 'A', t: '2/3' };
    const f = fixture(assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } } }));
    const result = worksheet(f);
    expect(result.introduced.size).toBe(3);
    const root = result.facts.find((c) => c.kind === 'section-area-sq');
    expect(root, `Missing tail output; used: ${[...result.used].join(',')}`).toBeDefined();
    if (root?.kind !== 'section-area-sq') throw new Error('Section area expected');
    expect(radEq(root.value, q('2028'))).toBe(true);
    expect(result.applied.filter((a) => a.kind === 'metric.foot-line-lengths')).toHaveLength(1);
    expect(result.applied.filter((a) => a.kind === 'projection.division')).toHaveLength(2);
    expect(f.recipe.ruleIds).not.toContain('metric.affine-length');
    const angle = result.facts.find((c) => c.kind === 'angle' && c.target.kind === 'planes');
    expect(angle).toMatchObject({ value: { cosSign: 1 } });
    if (angle?.kind === 'angle') expect(radEq(angle.value.cosSquared, q('1/3'))).toBe(true);
    const h = Object.entries(f.recipe.auxiliaries).find(([, p]) => p.preferredName === 'H')![0];
    const hd = result.facts.find((c) => c.kind === 'division' && c.point === h);
    expect(hd?.kind === 'division' && (radEq(hd.t, q('5/4')) || radEq(hd.t, q('-1/4')))).toBe(true);
  });
  it('uses the native role frame when the cutting plane is specified from a different cube edge', () => {
    const scene = structuredClone(sectionInput().scene!);
    scene.points.find((p) => p.id === 'K')!.def = { kind: 'on-line', a: 'A', b: 'B', t: '1/3' };
    const input = assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'B', 'D', 'C1'] } } });
    const f = fixture(input, true),
      result = worksheet(f),
      root = result.facts.find((c) => c.kind === 'section-area-sq');
    expect(root?.kind === 'section-area-sq' && radEq(root.value, q('2028'))).toBe(true);
    expect(result.introduced.size).toBe(3);
  });
  it('keeps the symbolic scaled formula as an oracle only, with no expected area in the recipe', () => {
    const f = fixture(sectionInput('cube', '2/5', '5/2'));
    const result = worksheet(f),
      root = result.facts.find((c) => c.kind === 'section-area-sq');
    const a = q('5/2'),
      t = q('2/5'),
      projectedFactor = radSub(radAdd(q('1/2'), t), radSquare(t));
    expect(
      root?.kind === 'section-area-sq' && radEq(root.value, radMul(q('3'), radMul(radSquare(radSquare(a)), radSquare(projectedFactor)))),
    ).toBe(true);
    expect(result.facts.some((c) => c.kind === 'foot-plane')).toBe(true);
  });
  it('cannot recover deleted corner divisions or a boundary from correct geometric coordinates', () => {
    const f = fixture();
    for (const point of f.corners.goalCorners.map((p) => p.point).filter((_p, i) => i !== 2)) {
      const result = worksheet(
        f,
        cornerContract(f).filter((c) => c.kind !== 'division' || c.point !== point),
      );
      expect(result.facts.some((c) => c.kind === 'section-area-sq')).toBe(false);
    }
    const result = worksheet(
      f,
      cornerContract(f).filter((c) => c.kind !== 'section-boundary'),
    );
    expect(result.facts.some((c) => c.kind === 'polygon-area-sq' && c.cycle.length === 6)).toBe(true);
    expect(result.facts.some((c) => c.kind === 'section-area-sq')).toBe(false);
  });
});

describe('pyramid area recipe extension', () => {
  it.each([
    { a: '6', h: '6', midpoint: 'M', expected: '216' },
    { a: '2', h: '5', midpoint: '0', expected: '22/3' },
    { a: 'sqrt(2)', h: '3/2', midpoint: 'M', expected: '25/36' },
  ])('replays the complete pyramid area for $a/$h with authored midpoint $midpoint', ({ a, h, midpoint, expected }) => {
    const scene = templateScene('pyramid', { n: '4', a, h });
    scene.points.push({ id: midpoint, name: 'Authored midpoint', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'B' } });
    const f = fixture(assembleSolveInput({ scene, slots: { plane: { form: 'parallel-line', refs: [midpoint, 'C', 'B', 'D'] } } }), true);
    expect(f.recipe.auxiliaries).toEqual(f.corners.auxiliaries);
    expect(f.recipe.planes).toEqual(f.corners.planes);
    expect(f.recipe.traceEvents).toEqual(f.corners.traceEvents);
    for (const demand of f.corners.demands)
      expect(f.recipe.demands.find((d) => stableKey(d.binding) === stableKey(demand.binding))?.facts).toEqual(
        expect.arrayContaining([...demand.facts]),
      );
    expect(f.recipe.demands.flatMap((d) => d.facts).every((fact) => !('value' in fact))).toBe(true);
    const { proof, store } = replayArea(f, 2, expected);
    const areaApps = proof.applications.filter(
      (a) =>
        a.rule === 'area.base-altitude' &&
        a.outputs.some((c) => c.kind === 'triangle-area-sq' && c.triangle.every((p) => f.recipe.cycle.includes(p))),
    );
    expect(areaApps).toHaveLength(2);
    const upstream = f.corners.demands.filter((d) => d.binding.kind === 'area.base-altitude').map((d) => stableKey(d.binding));
    expect(areaApps.filter((a) => upstream.includes(stableKey(a.binding)))).toHaveLength(0);
    for (const app of proof.applications.filter((a) =>
      [
        'section.collinear-directions',
        'parallel.perpendicular-transfer',
        'area.base-altitude',
        'section.area-fan',
        'section.area-goal',
      ].includes(a.rule),
    )) {
      const premises = app.premises.map((r) => store[r.app].outputs[r.output]);
      const rule = registry.find((r) => r.id === app.rule)!;
      for (let i = 0; i < premises.length; i++)
        expect(
          rule.check(
            f.snapshot,
            app.binding,
            premises.filter((_p, j) => i !== j),
          ),
        ).toBeNull();
    }
    const fan = proof.applications.find((a) => a.rule === 'section.area-fan')!;
    if (fan.binding.kind !== 'section.area-fan') throw new Error('Fan expected');
    // Equal headline half-areas do not certify covering the polygon twice with the same triangle.
    expect(
      registry
        .find((r) => r.id === fan.rule)!
        .check(
          f.snapshot,
          { ...fan.binding, triangles: [fan.binding.triangles[0], fan.binding.triangles[0]] },
          fan.premises.map((r) => store[r.app].outputs[r.output]),
        ),
    ).toBeNull();
  });
  it('offers two complete area competitors with one canonical cycle and the same paid point inventory', () => {
    const f = fixture(sectionInput('pyramid'), true);
    const recipes = extendPyramidAreaRecipes(f.base, context, f.corners);
    expect(recipes).toHaveLength(2);
    const [fan, diagonal] = recipes;
    expect(fan).toEqual(f.recipe);
    expect(diagonal.cycle).toEqual(fan.cycle);
    expect(diagonal.auxiliaries).toEqual(fan.auxiliaries);
    expect(diagonal.goalCorners).toEqual(fan.goalCorners);
    expect(diagonal.traceEvents).toEqual(fan.traceEvents);
    expect(diagonal.ruleIds).toContain('section.area-perpendicular-diagonals');
    expect(diagonal.ruleIds).not.toContain('area.base-altitude');
    expect(diagonal.ruleIds).not.toContain('section.area-fan');
    const { proof, store } = replayArea({ ...f, recipe: diagonal }, 2, '216');
    const app = proof.applications.find((a) => a.rule === 'section.area-perpendicular-diagonals')!;
    const rule = registry.find((r) => r.id === app.rule)!;
    const premises = app.premises.map((r) => store[r.app].outputs[r.output]);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          f.snapshot,
          app.binding,
          premises.filter((_, j) => j !== i),
        ),
      ).toBeNull();
    expect(extendPyramidAreaRecipes(f.base, { ...context, method: 'volume' }, f.corners)).toEqual([]);
    expect(extendPyramidAreaRecipes(f.base, context, { ...f.corners, goalCorners: [] })).toEqual([]);
  });
  it('requires the boundary contract and refuses incompatible goals or inventories', () => {
    const f = fixture(sectionInput('pyramid'), true),
      original = structuredClone(f.corners);
    expect(extendPyramidAreaRecipe(f.base, context, f.corners)).toEqual(f.recipe);
    expect(f.corners).toEqual(original);
    expect(Object.isFrozen(f.recipe.demands)).toBe(true);
    expect(extendPyramidAreaRecipe(f.base, { ...context, method: 'volume' }, f.corners)).toBeNull();
    expect(
      extendPyramidAreaRecipe(f.base, context, { ...f.corners, question: { ...f.corners.question, kind: 'section-kind' } }),
    ).toBeNull();
    expect(extendPyramidAreaRecipe(f.base, context, { ...f.corners, goalCorners: [] })).toBeNull();
    expect(
      extendPyramidAreaRecipe(f.base, context, {
        ...f.corners,
        auxiliaries: { ...f.corners.auxiliaries, extra: Object.values(f.corners.auxiliaries)[0] },
      }),
    ).toBeNull();
    const cycle = [...f.corners.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(extendPyramidAreaRecipe(f.base, context, { ...f.corners, cycle })).toBeNull();
    expect(
      extendPyramidAreaRecipe(f.base, context, {
        ...f.corners,
        demands: f.corners.demands.filter((d) => d.binding.kind !== 'section.boundary'),
      }),
    ).toBeNull();
    expect(
      extendPyramidAreaRecipe(f.base, context, {
        ...f.corners,
        planes: { ...f.corners.planes, [f.corners.question.plane]: { triple: ['S', 'A', 'B'] } },
      }),
    ).toBeNull();
  });
});
