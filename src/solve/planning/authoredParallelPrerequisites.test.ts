import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { ANGLE_RULES } from '../angles/registry';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { createFigureSnapshot } from '../rules/figureSources';
import { compileMetricGoalGraph } from './metricGoalGraph';
import { goalGraphInitialReadiness } from './goalGraph';

const source = (share: string, reversed: boolean, nested = false) => {
  const scene = templateScene('box', { a: '3/2', b: '2sqrt(3)', c: '7' });
  for (const [point, a, b] of [
    ['M', 'A', 'A1'],
    ['N', 'B', 'B1'],
  ]) {
    if (nested) {
      scene.points.push({ id: `${point}P`, name: `${point}P`, role: 'aux', def: { kind: 'midpoint', a, b } });
      scene.points.push({ id: point, name: point, role: 'aux', def: { kind: 'midpoint', a, b: `${point}P` } });
    } else
      scene.points.push({
        id: point,
        name: point,
        role: 'aux',
        def: {
          kind: 'on-line',
          a: reversed ? b : a,
          b: reversed ? a : b,
          t: share,
        },
      });
  }
  return createFigureSnapshot(scene, ['M', 'N'], {}, {})!;
};
const compile = (snapshot: ReturnType<typeof source>, first: readonly [string, string], rules = ANGLE_RULES) =>
  compileMetricGoalGraph(
    snapshot,
    PILOT_PROOF_CONTEXT,
    {
      roots: [{ kind: 'parallel-directions', first, second: ['D', 'C'] }],
      publisher: { id: 'parallel-test', goalPolicy: 'parallel', presentation: 'test', requiredChapters: [] },
      domain: { id: 'parallel-test', expansionDepth: 4 },
    },
    rules,
  );

it('opens the direct native carrier parallel premise from the original source declaration', () => {
  const graph = compile(source('1/2', false), ['A', 'B']).graph;
  expect(goalGraphInitialReadiness(graph).deferred).toBe(false);
  expect(graph.alternatives.some(({ target, binding }) => target === graph.roots[0] && binding.kind === 'definition.box')).toBe(true);
});

it.each([
  ['1/2', false, 'parallel.midpoint-transfer'],
  ['1/4', false, 'section.parallel-division-transfer'],
  ['3/4', true, 'section.parallel-division-transfer'],
] as const)('opens transported and native carrier obligations at share %s', (share, reversed, rule) => {
  const snapshot = source(share, reversed);
  const graph = compile(snapshot, ['N', 'M']).graph;
  expect(goalGraphInitialReadiness(graph).deferred).toBe(false);
  expect(graph.alternatives.some(({ binding }) => binding.kind === rule)).toBe(true);
  expect(graph.alternatives.some(({ target, binding }) => target === graph.roots[0] && binding.kind === 'parallel.transitive')).toBe(true);
  expect(
    compile(
      snapshot,
      ['N', 'M'],
      ANGLE_RULES.filter(({ id }) => id !== rule),
    ).graph.alternatives.some(({ binding }) => binding.kind === rule),
  ).toBe(false);
  expect(
    goalGraphInitialReadiness(
      compile(
        snapshot,
        ['N', 'M'],
        ANGLE_RULES.filter(({ id }) => id !== rule),
      ).graph,
    ).deferred,
  ).toBe(true);
});

it('retains checked nested division normalization before equal-share transport', () => {
  const graph = compile(source('1/2', false, true), ['M', 'N']).graph;
  expect(goalGraphInitialReadiness(graph).deferred).toBe(false);
  expect(graph.alternatives.some(({ binding }) => binding.kind === 'section.division-solve')).toBe(true);
  expect(graph.alternatives.some(({ binding }) => binding.kind === 'section.parallel-division-transfer')).toBe(true);
});

it('does not treat unequal shares as a parallel carrier', () => {
  const changed = templateScene('box', { a: '3/2', b: '2sqrt(3)', c: '7' });
  changed.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/4' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'B1', t: '1/3' } },
  );
  const graph = compile(createFigureSnapshot(changed, ['M', 'N'], {}, {})!, ['M', 'N']).graph;
  expect(goalGraphInitialReadiness(graph).deferred).toBe(true);
  expect(
    graph.alternatives.some(
      ({ binding }) => binding.kind === 'parallel.midpoint-transfer' || binding.kind === 'section.parallel-division-transfer',
    ),
  ).toBe(false);
});
