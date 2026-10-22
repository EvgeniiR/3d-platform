import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { application, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, Triple } from '../claim/types';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { goalGraphRules } from '../planning/goalGraphRules';
import { MetricSpine } from '../planning/metricDemands';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
import { sourceTraceSectionBoundaryPlans } from './sourceTraceSectionStrategies';
import { compileSectionAreaGoalGraph } from './areaGoalGraph';

function admitted(triple: Triple = ['B', 'D', 'A1']) {
  // The public school-box-triangular-section input, without materializing its metric recipes.
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '12' }),
    taskKind: 'section',
    slots: { target: ['figure'], plane: [...triple] },
  });
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error('Expected admitted box');
  const recipe = sourceTraceSectionBoundaryPlans(source)[0];
  if (!recipe) throw Error('Expected native boundary');
  const audit = freezeConstructorCatalogue(source.base, recipe.auxiliaries, recipe.goalCorners);
  if (!audit.ok) throw Error(audit.reason);
  const { id: _, ...data } = source.base;
  const snapshot = freezeSnapshot({
    ...data,
    points: { ...data.points, ...recipe.auxiliaries },
    planes: { ...data.planes, ...recipe.planes },
    section: { ...recipe.question, goalCorners: recipe.goalCorners },
    constructors: audit.catalogue,
  });
  return { source, recipe, snapshot };
}
function compiled(actual = admitted()) {
  const { source, recipe, snapshot } = actual;
  return compileSectionAreaGoalGraph({
    snapshot,
    context: source.context,
    cycle: recipe.cycle,
    construction: recipe.demands,
    publisher: {
      id: 'experimental-native-area',
      goalPolicy: sectionGoalPolicy(snapshot, source.context).id,
      presentation: 'section-current-profile',
      requiredChapters: [],
    },
    registry: SECTION_RULES,
    expansionDepth: 4,
    // Complete tiny-domain diagnostic; these are explicit compiler limits, not public search overrides.
    limits: { work: 10000, goals: 512, alternatives: 1024 },
  });
}

it('derives and independently replays a public box section without choosing metric siblings', () => {
  const actual = admitted();
  const ensure = vi.spyOn(MetricSpine.prototype, 'ensureLength').mockImplementation(() => {
    throw Error('No imperative metric planning');
  });
  let program;
  try {
    program = compiled(actual);
  } finally {
    ensure.mockRestore();
  }
  expect(program.graph.enumeration).toBe('complete');
  expect(program.graph.constructors).toEqual(actual.snapshot.constructors);
  expect(program.graph.publisher.goalPolicy).toBe(sectionGoalPolicy(actual.snapshot, actual.source.context).id);
  const rules = goalGraphRules(program);
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const used = new Set<string>();
  let work = 0;
  for (let round = 0; round < 12; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot: actual.snapshot, facts: [...facts.values()], spend: () => ++work <= 200000 })) {
        const key = stableKey(proposal.binding);
        if (used.has(key)) continue;
        const checked = rule.check(
          actual.snapshot,
          proposal.binding,
          proposal.premises.map((key) => facts.get(key)!.claim),
        );
        if (!checked) throw Error(`Invalid descriptor ${rule.id}`);
        const app = application(
          actual.snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
          checked.outputs,
          checked.introduces,
        );
        apps.set(app.id, app);
        used.add(key);
        checked.outputs.forEach((claim, output) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, output));
            progress = true;
          }
        });
      }
    if (!progress) break;
  }
  expect(work).toBeLessThan(200000);
  const answer = [...facts.values()].find((entry) => entry.claim.kind === 'section-area-sq');
  expect(answer).toBeDefined();
  if (answer?.claim.kind !== 'section-area-sq') throw Error('Expected area');
  expect(radEq(answer.claim.value, parseExact('936'))).toBe(true);
  const root = evidence.get(answer.key)!,
    reached = new Set<string>();
  const visit = (entry: EvidenceRef) => {
    if (reached.has(entry.app)) return;
    reached.add(entry.app);
    apps.get(entry.app)!.premises.forEach(visit);
  };
  visit(root);
  const checked = replay(
    actual.snapshot,
    { root, applications: [...reached] },
    Object.fromEntries(apps),
    SECTION_RULES,
    { auxiliaries: 8, goalCorners: actual.recipe.goalCorners.length },
    SECTION_AUTHORITY,
    { context: actual.source.context, goalPolicy: sectionGoalPolicy(actual.snapshot, actual.source.context) },
  );
  expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
});

it('packs child metric alternatives and preserves the partition checker co-outputs', () => {
  const actual = admitted(['A', 'B', 'C']);
  const program = compiled(actual);
  const partitions = program.graph.alternatives.filter((a) => a.binding.kind === 'section.polygon-partition');
  expect(partitions).toHaveLength(2);
  const alternative = partitions[0];
  const original = SECTION_RULES.find((r) => r.id === alternative.binding.kind)!;
  const adapted = goalGraphRules(program).find((r) => r.id === original.id)!;
  const premises = [{ kind: 'convex-polygon' as const, cycle: actual.recipe.cycle }];
  const checked = adapted.check(actual.snapshot, alternative.binding, premises);
  expect(adapted.check).toBe(original.check);
  expect(checked?.outputs.map((c) => c.kind)).toEqual(['polygon-partition', 'convex-polygon', 'convex-polygon']);
  expect(program.graph.alternatives.filter((a) => a.binding.kind === 'section.area-partition')).toHaveLength(2);
  expect(new Set(program.graph.nodes.map((n) => n.id)).size).toBe(program.graph.nodes.length);
});

it('rejects measurement tails, foreign contours and source mutations', () => {
  const actual = admitted();
  const request = {
    snapshot: actual.snapshot,
    context: actual.source.context,
    cycle: actual.recipe.cycle,
    construction: actual.recipe.demands,
    publisher: { id: 'owner', goalPolicy: 'goal', presentation: 'profile', requiredChapters: [] },
    registry: SECTION_RULES,
    expansionDepth: 2,
  } as const;
  expect(() =>
    compileSectionAreaGoalGraph({
      ...request,
      construction: [...request.construction, { binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'D' }, facts: [] }],
    }),
  ).toThrow('measurement commitment');
  expect(() => compileSectionAreaGoalGraph({ ...request, cycle: ['A', 'B', 'C'] })).toThrow('contour');
  const forged = freezeSnapshot({ ...actual.snapshot, sources: {} });
  expect(() => compileSectionAreaGoalGraph({ ...request, snapshot: forged })).toThrow('admitted section');
});
