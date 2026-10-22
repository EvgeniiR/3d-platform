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
import { homotheticSectionCorners } from './homotheticSectionStrategies';
import { extendHomotheticSectionAreaRecipes } from './homotheticSectionAreaStrategies';
import { prepareSection } from './prepare';
import { composeSectionRules, SECTION_RULES } from './registry';
import { positionPlaneDirections } from '../rules/positions';
import { areaRegularFan, areaTrianglePolygon } from '../rules/solidMeasures';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import type { SlotValue } from '../types';
import { sectionTraceCertificate } from './traceCertificate';
import type { SectionPlanner, SectionPlanRecipe } from './types';

const RULES = composeSectionRules(
  SECTION_RULES,
  [positionPlaneDirections, areaRegularFan, areaTrianglePolygon],
  SECTION_AREA_RELATION_RULES,
);
const planner: SectionPlanner = (input) =>
  homotheticSectionCorners(input).flatMap((corner) => extendHomotheticSectionAreaRecipes(input.base, input.context, corner));
type Orbit = 'level4' | 'level6' | 'line' | 'directions' | 'plane';
function input(orbit: Orbit, a = '4', h = '3', reverse = false) {
  let scene = templateScene('pyramid', { n: orbit === 'level4' ? '4' : orbit === 'level6' ? '6' : '3', a, h });
  function division(name: string, first: string, second: string, t: string) {
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: first, b: second, t } }).scene;
  }
  let plane: SlotValue;
  if (orbit === 'level4' || orbit === 'level6') {
    for (const [i, vertex] of ['A', 'B', 'C'].entries())
      division(`M${i}`, reverse ? vertex : 'S', reverse ? 'S' : vertex, reverse ? '2/3' : '1/3');
    plane = reverse ? ['M2', 'M1', 'M0'] : ['M0', 'M1', 'M2'];
  } else if (orbit === 'line') {
    division('M', reverse ? 'S' : 'C', reverse ? 'C' : 'S', '1/2');
    division('N', reverse ? 'B' : 'C', reverse ? 'C' : 'B', '1/2');
    plane = { form: 'parallel-line', refs: reverse ? ['N', 'M', 'A', 'S'] : ['M', 'N', 'S', 'A'] };
  } else if (orbit === 'directions') {
    division('M', reverse ? 'A' : 'S', reverse ? 'S' : 'A', reverse ? '2/3' : '1/3');
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'C' } }).scene;
    plane = { form: 'parallel-lines', refs: reverse ? ['M', 'K', 'B', 'K', 'A'] : ['M', 'A', 'K', 'B', 'K'] };
  } else {
    division('K', reverse ? 'C' : 'S', reverse ? 'S' : 'C', reverse ? '2/3' : '1/3');
    plane = { form: 'parallel-plane', refs: reverse ? ['K', 'B', 'S', 'A'] : ['K', 'S', 'A', 'B'] };
  }
  return { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane } }), chapter: 'polyhedra' as const };
}

/** A bounded unit executor of only declared original proposers, without search,
 * competition, production dispatch or a coordinate answer as a metric premise. */
function checkedRecipe(snapshot: ProofSnapshot, recipe: SectionPlanRecipe, context: ProofContext) {
  const ordered = [...RULES].sort((a, b) => a.cost - b.cost);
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
      `Unresolved homothetic recipe (${charges} charges): ${recipe.demands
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
  const answer = replay(snapshot, candidate, store, RULES, { auxiliaries: 3, goalCorners: recipe.goalCorners.length }, SECTION_AUTHORITY, {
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
  const proposed = prepared.plans.filter((plan) => !plan.recipe.id.includes('.generated.'));
  expect(proposed.length).toBeLessThanOrEqual(2);
  const { recipe, snapshot } = proposed[0];
  expect(recipe.demands.length).toBeLessThanOrEqual(320);
  const checked = checkedRecipe(snapshot, recipe, prepared.context);
  expect(sectionTraceCertificate(snapshot, recipe, checked.proof)?.events).toHaveLength(recipe.cycle.length);
  // Opt-in external unit-proof caches are not common-search candidates or benchmarks.
  const cache = process.env.HOMOTHETIC_SECTION_CACHE_DIR;
  if (cache) {
    mkdirSync(cache, { recursive: true });
    const suffix = createHash('sha256').update(snapshot.id).digest('hex').slice(0, 12);
    writeFileSync(join(cache, `${recipe.id}.${suffix}.bin`), serialize({ ...checked, snapshot, recipe, context: prepared.context }));
  }
  return { ...checked, snapshot, recipe, context: prepared.context };
}

function rejectDeletedPremises(result: ReturnType<typeof run>, kinds: readonly string[]) {
  for (const app of result.proof.applications.filter((a) => kinds.includes(a.rule))) {
    const rule = RULES.find((r) => r.id === app.rule)!;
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

describe('homothetic section recipes with original sources and independent replay', () => {
  it('proves every admitted orbit at rational and radical scales with all actual ray divisions', () => {
    const cases = [
      ['level4', '256/81', 1],
      ['level6', '64/3', 3],
      ['line', '31/12', 1],
      ['directions', '91/243', 2],
      ['plane', '1984/243', 2],
    ] as const;
    for (const [orbit, areaSq, goals] of cases)
      for (const [a, h, scale, reverse] of [
        ['4', '3', '1', false],
        ['2', '3/2', '1/2', true],
        ['4sqrt(2)', '3sqrt(2)', 'sqrt(2)', false],
      ] as const) {
        const result = run(input(orbit, a, h, reverse), reverse ? 'traces' : 'synthetic');
        expect(radEq(result.claim.value, radMul(q(areaSq), radSquare(radSquare(q(scale)))))).toBe(true);
        expect(result.recipe.goalCorners).toHaveLength(goals);
        expect(Object.keys(result.recipe.auxiliaries).length - goals).toBeLessThanOrEqual(3);
        expect(result.proof.applications.some((app) => app.rule === 'section.area-homothety')).toBe(true);
        expect(result.recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(goals);
        const sourceFacts = new Set(Object.values(result.snapshot.sources).map((source) => factKey(source.claim)));
        const homothety = result.proof.applications.find((app) => app.rule === 'section.area-homothety')!;
        const premises = homothety.premises.map((p) => result.store[p.app].outputs[p.output]);
        expect(premises.filter((p) => p.kind === 'division')).toHaveLength(result.recipe.cycle.length);
        for (const goal of result.recipe.goalCorners) {
          const share = premises.find((p) => p.kind === 'division' && p.point === goal.point)!;
          expect(sourceFacts.has(factKey(share))).toBe(false);
        }
        rejectDeletedPremises(result, ['section.area-homothety', 'incidence.convex-triangle', 'section.area-goal']);
      }
  });

  it('derives the native SC share from the authored midpoint instead of admitting the reference share', () => {
    const result = run(input('directions'));
    const nativeGoal = result.recipe.goalCorners.find((g) => g.edge.includes('C'))!.point;
    const division = result.proof.applications
      .flatMap((app) => app.outputs)
      .find((claim) => claim.kind === 'division' && claim.point === nativeGoal && [claim.a, claim.b].includes('C'));
    expect(division?.kind).toBe('division');
    if (division?.kind !== 'division') throw new Error('Missing native carrier division');
    expect(factKey(division)).toBe(factKey({ kind: 'division', point: nativeGoal, a: 'S', b: 'C', t: q('1/6') }));
    expect(result.recipe.cycle).not.toContain('K');
    expect(result.proof.applications.some((app) => app.rule === 'section.division-solve')).toBe(true);
    rejectDeletedPremises(result, ['section.division-solve', 'section.triangle-scale', 'incidence.noncollinear-plane']);
  });

  it('rejects crossed cycles, incorrect ray carriers and replay with a removed boundary premise', () => {
    const result = run(input('level4'));
    const cycle = [...result.recipe.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(extendHomotheticSectionAreaRecipes(result.snapshot, result.context, { ...result.recipe, cycle })).toEqual([]);
    const wrong = { ...result.recipe, goalCorners: [{ ...result.recipe.goalCorners[0], edge: ['A', 'B'] as const }] };
    expect(extendHomotheticSectionAreaRecipes(result.snapshot, result.context, wrong)).toEqual([]);
    const boundary = result.proof.applications.find((app) => app.rule === 'section.boundary')!;
    const broken = { ...result.store, [boundary.id]: { ...boundary, premises: boundary.premises.slice(1) } };
    expect(
      replay(
        result.snapshot,
        result.candidate,
        broken,
        RULES,
        { auxiliaries: 3, goalCorners: result.recipe.goalCorners.length },
        SECTION_AUTHORITY,
        { context: result.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.context) },
      ).ok,
    ).toBe(false);
  });
});
