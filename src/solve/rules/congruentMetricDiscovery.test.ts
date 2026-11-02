import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionBox } from './definitionBoxPrism';
import { sourceAdmit } from './pilotSources';
import { metricCongruentRightTriangles } from './elementaryMetric';
import { congruentMetricInverse } from './congruentMetricInverse';

it.each(['1/7', '4', 'sqrt(3)'])(
  'discovers equal hypotenuses from proved legs and right angles without measuring them at scale %s',
  (a) => {
    const snapshot = createFigureSnapshot(templateScene('cube', { a }), ['B', 'D', 'A1'], {}, {})!;
    const context = proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false });
    const registry = [sourceAdmit, definitionBox, metricCongruentRightTriangles];
    const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
    const search = createIncrementalSearch({
      workspace,
      context,
      registry,
      authority: FIGURE_AUTHORITY,
      roots: [{ kind: 'equal-length', first: ['B', 'D'], second: ['B', 'A1'] }],
      discover: congruentMetricInverse,
    });
    while (search.state() === 'running') search.resume(16);
    expect(search.roots()).toHaveLength(1);
    const support = liveFixtureSupports(workspace, search.roots(), { depth: 16 }).next().value;
    expect(support).toBeDefined();
    if (!support) throw Error('Missing checked congruent-triangle support');
    const concrete = workspace.materialize(support);
    const result = replay(snapshot, concrete.candidate, concrete.store, registry, undefined, FIGURE_AUTHORITY, { context });
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.proof.applications.some(({ rule }) => rule === 'metric.congruent-right-triangles')).toBe(true);
    // The equal diagonals are a relation, derived before any hypotenuse computation exists.
    expect(
      result.proof.applications
        .flatMap(({ outputs }) => outputs)
        .filter((claim) => claim.kind === 'length-sq')
        .every(
          (claim) =>
            claim.kind !== 'length-sq' ||
            ![
              ['B', 'D'],
              ['A1', 'B'],
            ].some((ends) => ends.every((point) => claim.segment.includes(point))),
        ),
    ).toBe(true);
    const withoutTheorem = registry.map((rule) => (rule.id === metricCongruentRightTriangles.id ? { ...rule, check: () => null } : rule));
    expect(replay(snapshot, concrete.candidate, concrete.store, withoutTheorem, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
    const application = result.proof.applications.find(({ rule }) => rule === metricCongruentRightTriangles.id)!;
    const premises = application.premises.map((ref) => concrete.store[ref.app].outputs[ref.output]);
    for (let omitted = 0; omitted < premises.length; omitted++)
      expect(
        metricCongruentRightTriangles.check(
          snapshot,
          application.binding,
          premises.filter((_, index) => index !== omitted),
        ),
      ).toBeNull();
  },
);

it('transfers a held directed equality before either equivalent carrier is measured', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const relation = { kind: 'equal-directed-segments' as const, first: ['A', 'B'] as const, second: ['D', 'C'] as const };
  const cursor = congruentMetricInverse({
    goal: { kind: 'length-sq', segment: ['C', 'D'] },
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    facts: () => [relation],
    spend: () => true,
  });
  expect(cursor.next(null).value).toMatchObject({
    kind: 'row',
    obligation: {
      binding: { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['C', 'D'] },
      premises: [relation, { kind: 'length-sq', segment: ['A', 'B'] }],
    },
  });
});
