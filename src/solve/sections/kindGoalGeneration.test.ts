import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, Triple } from '../claim/types';
import { focusRules } from '../planning/focus';
import { createFigureSnapshot } from '../rules/figureSources';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { generateSectionKindProposals } from './kindGoalGeneration';
import { SECTION_RULES } from './registry';
import { sourceTraceSectionBoundaryPlans } from './sourceTraceSectionStrategies';

const fixtures = [
  { shape: 'prism', params: { n: '6', a: '2', h: '3' }, anchors: ['A1', 'B1', 'D'], value: 'polygon' },
  { shape: 'box', params: { a: '3', b: '4', c: '6' }, anchors: ['A', 'C', 'A1'], value: 'rectangle' },
  { shape: 'box', params: { a: '3', b: '4', c: '5' }, anchors: ['A', 'C', 'A1'], value: 'square' },
  { shape: 'cube', params: { a: '4' }, anchors: ['B', 'D', 'A1'], value: 'equilateral-triangle' },
  { shape: 'prism', params: { n: '4', a: '3', h: '5' }, anchors: ['A', 'B', 'A1'], value: 'rectangle' },
  {
    shape: 'general-prism',
    params: { a: '3', b: '3', angle: '60', h: '5', foot: 'A' },
    anchors: ['A', 'B', 'C'],
    value: 'equilateral-triangle',
  },
  {
    shape: 'general-prism',
    params: { a: '3', b: '3', angle: '90', h: '5', foot: 'A' },
    anchors: ['A', 'B', 'C'],
    value: 'isosceles-right-triangle',
  },
  { shape: 'general-prism', params: { a: '3', b: '4', angle: '60', h: '5', foot: 'A' }, anchors: ['A', 'B', 'A1'], value: 'rectangle' },
  { shape: 'parallelepiped', params: { a: '3', b: '4', angle: '60', h: '5', foot: 'A' }, anchors: ['A', 'B', 'C'], value: 'parallelogram' },
  { shape: 'box', params: { a: '4', b: '4', c: '5' }, anchors: ['B', 'D', 'A1'], value: 'isosceles-triangle' },
  { shape: 'parallelepiped', params: { a: '4', b: '4', angle: '60', h: '5', foot: 'A' }, anchors: ['A', 'B', 'C'], value: 'rhombus' },
  {
    shape: 'general-prism',
    params: { baseMode: 'sss', a: '3', b: '3', c: '4', h: '5', foot: 'A' },
    anchors: ['A', 'B', 'C'],
    value: 'isosceles-triangle',
  },
  { shape: 'prism', params: { n: '6', a: '2', h: '3' }, anchors: ['A', 'B', 'C'], value: 'regular-polygon' },
] as const;

function prepare(shape: string, params: Record<string, string>, anchors: Triple) {
  const scene = templateScene(shape, params);
  const record = { triple: anchors },
    plane = semanticPlaneId(record);
  const original = createFigureSnapshot(scene, anchors, { [plane]: record }, {})!;
  const { id: _, ...data } = original;
  const base = freezeSnapshot({
    ...data,
    admission: { ...original.admission!, question: { kind: 'section-kind', plane: { refs: anchors } } },
    section: { kind: 'section-kind', plane, goalCorners: [] },
  });
  const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
  const boundary = sourceTraceSectionBoundaryPlans({ base, context, question: { kind: 'section-kind', plane } })[0];
  expect(boundary).toBeDefined();
  return { base, boundary, context, plane };
}

it.each(fixtures)('independently proves strongest $value from generic $shape boundary', ({ shape, params, anchors, value }) => {
  const { base, boundary, context, plane } = prepare(shape, params, anchors);
  const generation = generateSectionKindProposals(base, boundary, { plans: 4 });
  const recipe = generation.plans[0];
  expect(recipe, generation.unsupportedKind).toBeDefined();
  expect(recipe.demands.filter((demand) => demand.binding.kind === 'section.kind-goal').map((demand) => demand.binding)).toEqual([
    { kind: 'section.kind-goal', plane, cycle: recipe.cycle, value },
  ]);
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, ...recipe.auxiliaries },
    planes: recipe.planes,
    section: { kind: 'section-kind', plane, goalCorners: recipe.goalCorners },
  });
  const rules = focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds, { finiteOnly: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>(),
    applied = new Set<string>();
  for (let round = 0; round < 30; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => true })) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const checked = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.get(key)!.claim),
        );
        if (!checked) throw Error(`Unchecked ${rule.id}`);
        applied.add(key);
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          checked.outputs,
          checked.introduces,
        );
        apps.set(app.id, app);
        checked.outputs.forEach((claim, at) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, at));
            progress = true;
          }
        });
      }
    if (!progress || [...facts.values()].some(({ claim }) => claim.kind === 'section-kind')) break;
  }
  const rootFact = [...facts.values()].find(({ claim }) => claim.kind === 'section-kind');
  expect(
    rootFact,
    recipe.demands
      .filter((demand) => !applied.has(stableKey(demand.binding)))
      .map((demand) => stableKey(demand.binding))
      .join('\n'),
  ).toBeDefined();
  expect(rootFact!.claim).toMatchObject({ kind: 'section-kind', value });
  const root = evidence.get(rootFact!.key)!,
    reached = new Set<string>();
  const visit = (entry: EvidenceRef) => {
    if (reached.has(entry.app)) return;
    reached.add(entry.app);
    apps.get(entry.app)!.premises.forEach(visit);
  };
  visit(root);
  const checked = replay(
    snapshot,
    { root, applications: [...reached] },
    Object.fromEntries(apps),
    SECTION_RULES,
    { auxiliaries: 8, goalCorners: recipe.goalCorners.length },
    SECTION_AUTHORITY,
    { context, goalPolicy: sectionGoalPolicy(snapshot, context) },
  );
  if (!checked.ok && checked.error === 'Conclusion depends on itself') {
    const ancestorKeys = (app: Application, seen = new Set<string>()): Set<string> => {
      const result = new Set<string>();
      for (const premise of app.premises) {
        if (seen.has(premise.app)) continue;
        seen.add(premise.app);
        const parent = apps.get(premise.app)!;
        parent.outputs.forEach((claim) => result.add(factKey(claim)));
        ancestorKeys(parent, seen).forEach((key) => result.add(key));
      }
      return result;
    };
    for (const id of reached) {
      const app = apps.get(id)!,
        ancestors = ancestorKeys(app);
      const duplicate = app.outputs.find((claim) => ancestors.has(factKey(claim)));
      if (duplicate) throw Error(`${stableKey(app.binding)} reemits ancestor ${stableKey(duplicate)}`);
    }
  }
  expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
});

it('does not replace an unsupported strongest triangle label with an isosceles or generic label', () => {
  const { base, boundary } = prepare('general-prism', { a: '3', b: '4', angle: '90', h: '5', foot: 'A' }, ['A', 'B', 'C']);
  const generated = generateSectionKindProposals(base, boundary);
  expect(generated.plans).toEqual([]);
  expect(generated.unsupportedKind).toBe('right-triangle');
});
