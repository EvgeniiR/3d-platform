import { stableKey } from '../claim/identity';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { SOLID_RULES } from './registry';
import { prepareSolid, prepareSolidSource } from './prepare';
import { solidGoalPolicy } from './solve';
import { extractInference, extractionStats, type InferenceSupportRef } from '../claim/inferenceExtraction';
import { replay } from '../claim/replay';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

it.each([
  ['solid-volume', 'cube', { a: '6' }, '46656'],
  ['solid-volume', 'box', { a: '3', b: '4', c: '12' }, '20736'],
] as const)('discovers %s of a %s from individual theorem obligations without a prepared plan', (kind, family, dimensions, squared) => {
  const source = prepareSolidSource(kind, {
    ...assembleSolveInput({ scene: templateScene(family, dimensions), slots: {} }),
    method: 'synthetic',
  });
  if (source.status !== 'ready') throw Error(source.reason);
  const workspace = createExtensibleInferenceWorkspace(
    source.base,
    source.context,
    SOLID_RULES,
    FIGURE_AUTHORITY,
    undefined,
    ordinarySourceChecks(SOLID_RULES),
  );
  const search = createIncrementalSearch({
    workspace,
    context: source.context,
    registry: SOLID_RULES,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'solid-volume-sq', vertices: source.question.vertices }],
    discover: ordinaryDiscovery,
  });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(search.roots().length, stableKey(search.diagnostics())).toBeGreaterThan(0);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'solid-volume-sq', value: parseExact(squared) });
  let extractionWork = 0;
  let support: InferenceSupportRef | undefined;
  for (const next of extractInference(workspace, [search.roots()[0]], {
    depth: 32,
    queueLimit: 2048,
    stats: extractionStats(),
    spend: () => ++extractionWork <= 16384,
  }))
    if (next) {
      support = next;
      break;
    }
  expect(support).toBeDefined();
  if (!support) throw Error('No concrete original support');
  const candidate = workspace.materialize(support);
  const checked = replay(workspace.snapshot, candidate.candidate, candidate.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
    context: source.context,
    goalPolicy: solidGoalPolicy(workspace.snapshot, source.question),
  });
  expect(checked.ok).toBe(true);
  const disabled = SOLID_RULES.map((rule) => (rule.id === 'solid.prism-volume' ? { ...rule, check: () => null } : rule));
  expect(
    replay(workspace.snapshot, candidate.candidate, candidate.store, disabled, undefined, FIGURE_AUTHORITY, {
      context: source.context,
      goalPolicy: solidGoalPolicy(workspace.snapshot, source.question),
    }).ok,
  ).toBe(false);
});

it('admits source while a supplied obsolete planner throws', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('pyramid', { n: '4', a: '6', h: '4' }), slots: {} }),
    method: 'synthetic' as const,
  };
  const obsolete = () => {
    throw Error('A prepared theorem sequence cannot authorize the source');
  };
  expect(prepareSolid('solid-volume', input, [obsolete]).status).toBe('ready');
});

it('keeps the octagonal radius central angle in the original inverse declaration', async () => {
  const { regularRadius } = await import('../rules/regularMetric');
  const { regularCentralAngleClaim } = await import('../rules/regularPolygon');
  const { admitConstructionWorld } = await import('../planning/constructionRequests');
  const { centreId } = await import('../planning/structure/virtualPoints');
  const { factShape } = await import('../claim/factShape');
  const source = prepareSolidSource('solid-volume', {
    ...assembleSolveInput({ scene: templateScene('prism', { n: '8', a: '2', h: '3' }), slots: {} }),
    method: 'synthetic',
  });
  if (source.status !== 'ready' || source.base.figure?.kind !== 'regular-prism') throw Error('Expected native prism source');
  const cycle = source.base.figure.bottom,
    point = centreId(cycle)!;
  const admitted = admitConstructionWorld(
    source.base,
    { [point]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: cycle[0], b: cycle[4] }, preferredName: 'O' } },
    source.base.constructors!.limits,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const facts = [
    { kind: 'regular-polygon' as const, cycle },
    { kind: 'polygon-centre' as const, cycle, point },
    regularCentralAngleClaim(cycle, point, cycle[0], cycle[1])!,
    { kind: 'length-sq' as const, segment: [cycle[0], cycle[1]] as const, value: parseExact('4') },
  ];
  const rows = [
    ...regularRadius.backward!({
      snapshot: admitted.snapshot,
      goal: { kind: 'length-sq', segment: [point, cycle[0]] },
      points: Object.keys(admitted.snapshot.points),
      facts,
      spend: () => true,
      // A radius of a polygon of four or more sides is proposed in the early scan of the search.
      early: true,
    }),
  ];
  expect(rows).toHaveLength(1);
  expect(rows[0].premises.map((claim) => claim.kind)).toEqual(['regular-polygon', 'polygon-centre', 'angle', 'length-sq']);
  const premises = rows[0].premises.map((pattern) => facts.find((claim) => factShape(claim) === factShape(pattern))!);
  expect(regularRadius.check(admitted.snapshot, rows[0].binding, premises)?.outputs[0]).toMatchObject({ value: parseExact('4+2*sqrt(2)') });
  expect(
    regularRadius.check(
      admitted.snapshot,
      rows[0].binding,
      premises.filter((claim) => claim.kind !== 'angle'),
    ),
  ).toBeNull();
});
