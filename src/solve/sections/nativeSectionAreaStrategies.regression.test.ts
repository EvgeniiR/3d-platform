import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, ProofContext, ProofSnapshot } from '../claim/types';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { extendNativeSectionAreaRecipes } from './nativeSectionAreaStrategies';
import { prepareSection } from './prepare';
import { SECTION_RULES } from './registry';
import { sectionTraceCertificate } from './traceCertificate';
import type { SectionPlanner, SectionPlanRecipe } from './types';

const planner: SectionPlanner = (input) =>
  nativeSectionCorners(input).flatMap((corner) => extendNativeSectionAreaRecipes(input.base, input.context, corner));
function input(shape: string, params: Record<string, string>, anchors: readonly string[], midpoint = false) {
  let scene = templateScene(shape, params);
  if (midpoint) scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: [...anchors] } }),
    chapter: 'polyhedra' as const,
  };
}

/** A bounded unit executor of only declared original proposers, without search,
 * competition, production dispatch or a coordinate answer as a metric premise. */
function checkedRecipe(snapshot: ProofSnapshot, recipe: SectionPlanRecipe, context: ProofContext) {
  const ordered = [...SECTION_RULES].sort((a, b) => a.cost - b.cost);
  const rules = focusRules(snapshot, recipe.demands, ordered, recipe.ruleIds);
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  let root: EvidenceRef | undefined,
    charges = 0;
  for (let round = 0; round < 30 && !root; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => ++charges <= 200000 })) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const premises = proposal.premises.map((key) => facts.get(key)!.claim);
        const checked = rule.check(snapshot, proposal.binding, premises);
        expect(checked, key).not.toBeNull();
        applied.add(key);
        if (checked!.outputs.every((claim) => facts.has(factKey(claim)))) continue;
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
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
    if (!progress) break;
  }
  if (!root)
    throw new Error(
      `Unresolved native recipe (${charges} charges): ${recipe.demands
        .filter((d) => !applied.has(stableKey(d.binding)))
        .map((d) => JSON.stringify(d.binding, (_key, value) => (typeof value === 'bigint' ? String(value) : value)))
        .join('\n')}`,
    );
  const used = new Set<string>();
  const visit = (r: EvidenceRef) => {
    if (used.has(r.app)) return;
    used.add(r.app);
    apps.get(r.app)!.premises.forEach(visit);
  };
  visit(root);
  const candidate = { root, applications: [...used] },
    store = Object.fromEntries(apps);
  const answer = replay(snapshot, candidate, store, SECTION_RULES, { auxiliaries: 3, goalCorners: 0 }, SECTION_AUTHORITY, {
    context,
    goalPolicy: sectionGoalPolicy(snapshot, context),
  });
  if (!answer.ok) throw new Error(answer.error);
  const claim = apps.get(root.app)!.outputs[root.output];
  if (claim.kind !== 'section-area-sq') throw new Error('Expected area root');
  return { proof: answer.proof, store, candidate, claim, charges };
}
function run(original: ReturnType<typeof input>, method: 'synthetic' | 'traces' = 'synthetic') {
  const prepared = prepareSection({ ...original, method }, 'section', planner);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(prepared.reason);
  // The planner under test proposes at most two recipes; the open generator adds its own rivals beside them.
  const proposed = prepared.plans.filter((plan) => plan.origin === 'declared' && !plan.goalGraph);
  expect(proposed.length).toBeLessThanOrEqual(2);
  const { recipe, snapshot } = proposed[0];
  expect(recipe.demands.length).toBeLessThanOrEqual(160);
  const checked = checkedRecipe(snapshot, recipe, prepared.context);
  expect(sectionTraceCertificate(snapshot, recipe, checked.proof)?.events).toHaveLength(recipe.cycle.length);
  // Opt-in external unit-proof caches are not common-search candidates or benchmarks.
  const cache = process.env.NATIVE_SECTION_CACHE_DIR;
  if (cache) {
    mkdirSync(cache, { recursive: true });
    const suffix = createHash('sha256').update(snapshot.id).digest('hex').slice(0, 12);
    writeFileSync(join(cache, `${recipe.id}.${suffix}.bin`), serialize({ ...checked, snapshot, recipe, context: prepared.context }));
  }
  return { ...checked, snapshot, recipe, context: prepared.context };
}

function rejectDeletedPremises(result: ReturnType<typeof run>, kinds: readonly string[]) {
  for (const app of result.proof.applications.filter((a) => kinds.includes(a.rule))) {
    const rule = SECTION_RULES.find((r) => r.id === app.rule)!;
    const premises = app.premises.map((p) => result.store[p.app].outputs[p.output]);
    expect(premises.length).toBeGreaterThan(0);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          result.snapshot,
          app.binding,
          premises.filter((_, j) => i !== j),
        ),
        app.rule,
      ).toBeNull();
  }
}

describe('native section area recipes through original sources and independent replay', () => {
  it('derives native box triangle areas at rational and radical scales, never sourcing face diagonals', () => {
    for (const [scale, anchors] of [
      ['1/2', ['B', 'D', 'A1']],
      ['sqrt(2)', ['A', 'C', 'B1']],
      ['3', ['B1', 'D1', 'A']],
    ] as const) {
      const result = run(input('cube', { a: scale }, anchors));
      expect(radEq(result.claim.value, radMul(q('3/4'), radSquare(radSquare(q(scale)))))).toBe(true);
      expect(result.recipe.auxiliaries).toEqual({});
      expect(result.proof.applications.some((a) => a.rule === 'area.equilateral')).toBe(true);
      expect(result.proof.applications.filter((a) => a.rule === 'metric.pythagoras')).toHaveLength(3);
      rejectDeletedPremises(result, ['area.equilateral', 'incidence.noncollinear-plane', 'section.boundary', 'section.area-goal']);
    }
    const unequal = run(input('box', { a: '3', b: '4', c: '5' }, ['A1', 'D', 'B']));
    expect(radEq(unequal.claim.value, q('769/4'))).toBe(true);
    expect(unequal.proof.applications.some((a) => a.rule === 'area.heron')).toBe(true);
  });

  it('offers the median of the base of the isosceles triangle on the authored midpoint beside its three derived lengths', () => {
    const result = run(input('cube', { a: '4' }, ['B', 'D', 'M'], true));
    expect(radEq(result.claim.value, q('96'))).toBe(true);
    // The only auxiliary point is the midpoint of the base BD, whose median is the altitude.
    expect(Object.values(result.recipe.auxiliaries).map((record) => record.definition)).toEqual([{ kind: 'midpoint', a: 'B', b: 'D' }]);
    const kinds = result.recipe.demands.map((demand) => demand.binding.kind);
    expect(kinds).toEqual(expect.arrayContaining(['metric.isosceles-altitude', 'area.base-altitude']));
    expect(kinds).not.toContain('area.heron');
    expect(result.proof.applications.some((a) => a.rule === 'position.division-outside')).toBe(true);
    rejectDeletedPremises(result, ['metric.affine-length', 'position.division-outside', 'area.heron']);
  });

  it('proves the fourth rectangle vertex and derives each adjacent metric with no ordinary auxiliary', () => {
    const fixtures = [
      { original: input('box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']), square: '625' },
      { original: input('cube', { a: '3' }, ['A', 'B', 'C1']), square: '162' },
      { original: input('box', { a: '3', b: '4', c: '5' }, ['A', 'D', 'C1']), square: '544' },
      { original: input('prism', { n: '6', a: '3', h: '4' }, ['A', 'D', 'A1']), square: '576' },
      { original: input('prism', { n: '6', a: '3', h: '4' }, ['A', 'C', 'A1']), square: '432' },
    ];
    for (const { original, square } of fixtures) {
      const result = run(original);
      expect(radEq(result.claim.value, q(square))).toBe(true);
      expect(result.recipe.auxiliaries).toEqual({});
      expect(result.proof.applications.some((a) => a.rule === 'section.parallel-membership')).toBe(true);
      rejectDeletedPremises(result, ['section.parallel-membership', 'section.area-rectangle', 'section.boundary']);
    }
  });

  it('uses the native octahedral central square and one actual centre in the axial dodecagonal pyramid', () => {
    const octa = run(input('octahedron', { a: '3' }, ['C', 'A', 'B']));
    expect(radEq(octa.claim.value, q('81'))).toBe(true);
    expect(octa.recipe.auxiliaries).toEqual({});
    expect(octa.proof.applications.some((a) => a.rule === 'definition.octahedron')).toBe(true);
    const axial = run(input('pyramid', { n: '12', a: '2', h: '3' }, ['S', 'A', 'G']));
    expect(radEq(axial.claim.value, q('72+36sqrt(3)'))).toBe(true);
    expect(Object.keys(axial.recipe.auxiliaries)).toHaveLength(1);
    expect(axial.proof.applications.some((a) => a.rule === 'area.base-altitude')).toBe(true);
    rejectDeletedPremises(axial, ['regular.radius', 'regular.chord', 'area.base-altitude']);
  });

  it('keeps order-independent answers and refuses a changed cycle or deleted evidence on replay', () => {
    const first = run(input('box', { a: '3', b: '4', c: '5' }, ['A', 'C', 'A1']));
    const second = run(input('box', { a: '3', b: '4', c: '5' }, ['A1', 'C', 'A']), 'traces');
    expect(second.proof.context.method).toBe('traces');
    expect(radEq(first.claim.value, second.claim.value)).toBe(true);
    const boundary = first.proof.applications.find((app) => app.binding.kind === 'section.boundary')!;
    const broken = { ...first.store, [boundary.id]: { ...boundary, premises: boundary.premises.slice(1) } };
    expect(
      replay(first.snapshot, first.candidate, broken, SECTION_RULES, { auxiliaries: 3, goalCorners: 0 }, SECTION_AUTHORITY, {
        context: first.context,
        goalPolicy: sectionGoalPolicy(first.snapshot, first.context),
      }).ok,
    ).toBe(false);
    const bad = { ...first.recipe, cycle: ['A', 'C1', 'C', 'A1'] };
    expect(extendNativeSectionAreaRecipes(first.snapshot, first.context, bad)).toEqual([]);
    for (const app of first.proof.applications)
      for (const claim of app.outputs)
        if (claim.kind === 'length-sq' && app.rule === 'source.admit') {
          expect(['A', 'A1', 'B', 'B1', 'C', 'C1', 'D', 'D1'].includes(claim.segment[0])).toBe(true);
          const source = app.binding.kind === 'source.admit' && first.snapshot.sources[app.binding.source];
          expect(source && source.origin.kind).toBe('template');
        }
  });
});
