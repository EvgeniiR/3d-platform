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
import { parallelFaceSectionCycle, sectionCapability, SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { extendParallelFaceSectionAreaRecipes } from './parallelFaceSectionAreaStrategies';
import { prepareSection } from './prepare';
import { composeSectionRules, SECTION_RULES } from './registry';
import { positionPlaneDirections } from '../rules/positions';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { SECTION_AREA_RELATION_RULES } from '../rules/sectionAreaRelations';
import type { SectionPlanner, SectionPlanRecipe } from './types';

const RULES = composeSectionRules(SECTION_RULES, [positionPlaneDirections], PARALLEL_PROPERTY_RULES, SECTION_AREA_RELATION_RULES);
const planner: SectionPlanner = (input) =>
  parallelFaceSectionCorners(input).flatMap((c) => extendParallelFaceSectionAreaRecipes(input.base, input.context, c));
type Orbit = 'pyramid-half' | 'pyramid-third' | 'box' | 'prism' | 'interior';
function input(orbit: Orbit, scale = '1', reverse = false, u = '1/2', level?: string, frame: Readonly<Record<string, string>> = {}) {
  const pyramid = orbit.startsWith('pyramid');
  let scene = templateScene(
    pyramid ? 'pyramid' : orbit === 'box' ? 'box' : 'prism',
    pyramid
      ? { n: '4', a: `4*(${scale})`, h: `3*(${scale})` }
      : orbit === 'box'
        ? { a: `3*(${scale})`, b: `4*(${scale})`, c: `5*(${scale})` }
        : { n: '3', a: `6*(${scale})`, h: `8*(${scale})` },
  );
  function division(name: string, a: string, b: string, t: string) {
    scene = addPoint(scene, {
      name,
      role: 'aux',
      def: {
        kind: 'on-line',
        a: frame[reverse ? b : a] ?? (reverse ? b : a),
        b: frame[reverse ? a : b] ?? (reverse ? a : b),
        t: reverse ? `1-(${t})` : t,
      },
    }).scene;
  }
  let anchors: string[];
  if (pyramid) {
    division('K', 'S', 'C', level ?? (orbit === 'pyramid-half' ? '1/2' : '1/3'));
    anchors = ['A', 'B', 'K'];
  } else if (orbit === 'box') {
    division('K', 'C', 'C1', level ?? '1/2');
    anchors = ['A1', 'D1', 'K'];
  } else if (orbit === 'prism') {
    division('K', 'A', 'B', level ?? '2/5');
    anchors = ['K', 'B1', 'C1'];
  } else {
    division('K', 'B', 'A', level ?? '2/3');
    division('L', 'B', 'C', level ?? '2/3');
    division('M', 'A1', 'C1', u);
    anchors = ['K', 'L', 'M'];
  }
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'section',
      slots: { plane: (reverse ? anchors.reverse() : anchors).map((p) => frame[p] ?? p) },
    }),
    chapter: 'polyhedra' as const,
  };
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
      `Unresolved parallel-face recipe (${charges} charges): ${recipe.demands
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
  expect(recipe.traceEvents).toHaveLength(4);
  const cap = sectionCapability(snapshot);
  if (cap?.family !== 'parallel-face-section') throw Error('Missing F source');
  expect(factKey({ kind: 'convex-polygon', cycle: checked.claim.cycle })).toBe(
    factKey({ kind: 'convex-polygon', cycle: parallelFaceSectionCycle(cap, recipe.goalCorners)! }),
  );
  expect(checked.claim.plane).toBe(snapshot.section!.plane);
  // Opt-in external unit-proof caches are not common-search candidates or benchmarks.
  const cache = process.env.PARALLEL_FACE_SECTION_CACHE_DIR;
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

describe('parallel-face recipes through actual SOURCE and original proposers', () => {
  it('proves the first five cuts at rational and radical scales and reversed original divisions', () => {
    // Independent trapezoid/rectangle formulas for the explicitly chosen dimensions.

    for (const [orbit, expected, goals, ordinary] of [
      ['pyramid-half', '405/4', 1, 2],
      ['pyramid-third', '6400/81', 1, 2],
      ['box', '244', 1, 0],
      ['prism', '812763/625', 1, 1],
      ['interior', '1675', 0, 1],
    ] as const)
      for (const [scale, reverse] of [
        ['1', false],
        ['1/2', true],
        ['sqrt(2)', false],
      ] as const) {
        const result = run(input(orbit, scale, reverse), reverse ? 'traces' : 'synthetic');
        expect(radEq(result.claim.value, radMul(q(expected), radSquare(radSquare(q(scale)))))).toBe(true);
        expect(result.recipe.goalCorners).toHaveLength(goals);
        expect(Object.keys(result.recipe.auxiliaries).length - goals).toBeLessThanOrEqual(ordinary);
        rejectDeletedPremises(result, [
          'section.area-parallel-bases',
          'metric.foot-line-lengths',
          'section.area-rectangle',
          'section.boundary',
        ]);
        if (orbit !== 'box') {
          const foot = Object.entries(result.recipe.auxiliaries).filter(([, p]) => p.definition.kind === 'foot-line');
          expect(foot).toHaveLength(1);
          expect(result.proof.applications.some((a) => a.rule === 'metric.foot-line-lengths')).toBe(true);
        }
      }
  });
  it('derives continuously varying levels instead of relying on midpoint-only transfer', () => {
    for (const orbit of ['pyramid-half', 'box', 'prism', 'interior'] as const)
      for (const t of ['1/4', '3/4']) {
        const result = run(input(orbit, '1', true, '2/5', t));
        const expression =
          orbit === 'pyramid-half'
            ? `4*(1+(${t}))^2*(4*(1+(${t}))^2+9*(1-(${t}))^2)`
            : orbit === 'box'
              ? `16*(9+25*(1-(${t}))^2)`
              : `9*(1+(${t}))^2*(64+27*(1-(${t}))^2)`;
        expect(radEq(result.claim.value, q(expression))).toBe(true);
        if (orbit === 'box') {
          const point = result.recipe.goalCorners[0].point;
          const share = factKey({ kind: 'division', point, a: 'B', b: 'B1', t: q(t) });
          const producer = result.proof.applications.find((a) => a.outputs.some((c) => factKey(c) === share));
          expect(producer, `The reached edge must retain the original level ${t}`).toBeDefined();
          expect(producer!.rule).not.toBe('source.admit');
          rejectDeletedPremises(result, [producer!.rule]);
        }
      }
  });
  it('retains exact proofs under changed native frames and opposite prism bases', () => {
    const square = { A: 'B', B: 'C', C: 'D', D: 'A', A1: 'B1', B1: 'C1', C1: 'D1', D1: 'A1' };
    const triangle = { A: 'B', B: 'C', C: 'A', A1: 'B1', B1: 'C1', C1: 'A1' };
    const flipped = { A: 'A1', B: 'B1', C: 'C1', A1: 'A', B1: 'B', C1: 'C' };
    for (const [original, expected] of [
      [input('pyramid-third', '1', false, '1/2', undefined, square), '6400/81'],
      [input('box', '1', true, '1/2', '3/4', square), '2529/16'],
      [input('prism', '1', false, '1/2', undefined, triangle), '812763/625'],
      [input('interior', '1', true, '1/5', undefined, flipped), '1675'],
    ] as const)
      expect(radEq(run(original).claim.value, q(expected))).toBe(true);
  });
  it('keeps the box proof under each native axis and all four boundary rotations', () => {
    const labels = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];

    for (const [bottom, top, width, depth, height] of [
      [['A', 'B', 'C', 'D'], ['A1', 'B1', 'C1', 'D1'], 3, 4, 5],
      [['A', 'B', 'B1', 'A1'], ['D', 'C', 'C1', 'D1'], 3, 5, 4],
      [['A', 'D', 'D1', 'A1'], ['B', 'C', 'C1', 'B1'], 4, 5, 3],
    ] as const)
      for (const turn of [0, 1, 2, 3]) {
        const frame = Object.fromEntries(labels.map((p, i) => [p, (i < 4 ? bottom : top)[(i + turn) % 4]]));
        const result = run(input('box', '1', turn % 2 === 1, '1/2', '3/4', frame));
        const [along, across] = turn % 2 === 0 ? [width, depth] : [depth, width];
        expect(radEq(result.claim.value, q(`${across}^2*(${along}^2+${height}^2/16)`))).toBe(true);
        expect(Object.keys(result.recipe.auxiliaries)).toHaveLength(1);
      }
  });
  it('retains an independently varied interior anchor without adding it to the boundary', () => {
    for (const u of ['1/5', '2/3']) {
      const result = run(input('interior', '1', false, u));
      expect(result.recipe.cycle).not.toContain('M');
      expect(result.snapshot.admission?.selected).toContain('M');
      expect(
        result.proof.applications.some((a) => {
          if (a.binding.kind !== 'source.admit') return false;
          const source = result.snapshot.sources[a.binding.source];
          return source.origin.kind === 'point-definition' && source.claim.kind === 'division' && source.claim.point === 'M';
        }),
      ).toBe(true);
      expect(radEq(result.claim.value, q('1675'))).toBe(true);
    }
  });
  it('rejects a crossed cycle and refuses a removed original boundary premise on replay', () => {
    const result = run(input('pyramid-half')),
      cycle = [...result.recipe.cycle];
    [cycle[1], cycle[2]] = [cycle[2], cycle[1]];
    expect(extendParallelFaceSectionAreaRecipes(result.snapshot, result.context, { ...result.recipe, cycle })).toEqual([]);
    const boundary = result.proof.applications.find((a) => a.rule === 'section.boundary')!;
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
