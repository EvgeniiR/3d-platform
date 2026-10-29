import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { incrementalAngleRoots } from '../rules/incrementalAngles';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ANGLE_RULES } from './registry';
import { prepareAngle } from './prepare';
import * as plans from '../planning/goalPlan';
import * as family from '../planning/metricFamilyGoals';
import type { AngleKind } from './types';
import type { SolveInput } from '../types';
import { solveOrdinaryFamily } from '../claim/ordinaryFamily';
import { factShape } from '../claim/factShape';
import { radEq } from '../../math/rad';
import { angleMethodPolicy } from './methodPolicy';
import { createAngleRenderPolicy, renderAngleSolution } from './templates';
import { finalizePresentation, type Finalized } from '../claim/presentationFinalize';
import { replay } from '../claim/replay';
import { solveAngle } from './solve';

const fixtures: { id: string; kind: AngleKind; input(): SolveInput; square: string }[] = [
  {
    id: 'native-common-origin',
    kind: 'angle-lines',
    square: '1/3',
    input() {
      return {
        ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B'], l2: ['A', 'C1'] } }),
        method: 'synthetic',
      };
    },
  },
  {
    id: 'authored-reversed-height',
    kind: 'angle-line-plane',
    square: '4/5',
    input() {
      const scene = templateScene('prism', { n: '3', a: '4', h: '6' });
      scene.points.push({ id: 'HeightShare', name: 'TeacherH', role: 'aux', def: { kind: 'ratio', a: 'A1', b: 'A', m: '2', n: '1' } });
      return { ...assembleSolveInput({ scene, slots: { line: ['HeightShare', 'B'], plane: ['A', 'B', 'C'] } }), method: 'synthetic' };
    },
  },
  {
    id: 'authored-carrier-pair',
    kind: 'angle-line-plane',
    square: '4/5',
    input() {
      const scene = templateScene('cube', { a: '4' });
      for (const [id, a, b] of [
        ['M', 'A', 'A1'],
        ['N', 'B', 'B1'],
        ['K', 'B', 'C'],
      ])
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
      return { ...assembleSolveInput({ scene, slots: { line: ['M', 'N'], plane: ['K', 'D', 'D1'] } }), method: 'synthetic' };
    },
  },
  {
    id: 'native-linear-dihedral',
    kind: 'dihedral-edge',
    square: '1/2',
    input() {
      return {
        ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { edge: ['A', 'B'], p1: ['D'], p2: ['D1'] } }),
        method: 'synthetic',
      };
    },
  },
  {
    id: 'independent-area-projection',
    kind: 'angle-planes',
    square: '1/3',
    input() {
      return {
        ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { plane1: ['A', 'B1', 'D1'], plane2: ['A', 'B', 'C'] } }),
        method: 'synthetic',
      };
    },
  },
  {
    id: 'normal-line-boundary',
    kind: 'angle-line-plane',
    square: '0',
    input() {
      return {
        ...assembleSolveInput({
          scene: templateScene('box', { a: '2', b: '3', c: '5' }),
          slots: { line: ['C', 'C1'], plane: ['A', 'B', 'C'] },
        }),
        method: 'synthetic',
      };
    },
  },
  ...(['box', 'prism'] as const).map((source) => ({
    id: `three-authored-carriers-${source}`,
    kind: 'angle-lines' as const,
    square: '1/4',
    input(): SolveInput {
      const scene =
        source === 'box' ? templateScene('box', { a: '4', b: '6', c: '8' }) : templateScene('prism', { n: '3', a: '4', h: '6' });
      const carriers =
        source === 'box'
          ? [
              ['P', 'A', 'B', '1', '1'],
              ['Q', 'A', 'D', '1', '2'],
              ['R', 'A', 'A1', '1', '3'],
            ]
          : [
              ['P', 'A', 'A1', '1', '2'],
              ['Q', 'B', 'B1', '1', '2'],
              ['R', 'C', 'C1', '1', '2'],
            ];
      for (const [id, a, b, m, n] of carriers) scene.points.push({ id, name: id, role: 'aux', def: { kind: 'ratio', a, b, m, n } });
      return { ...assembleSolveInput({ scene, slots: { l1: ['P', 'Q'], l2: ['P', 'R'] } }), method: 'synthetic' };
    },
  })),
  {
    id: 'authored-shared-carrier',
    kind: 'angle-line-plane',
    square: '1/3',
    input() {
      const scene = templateScene('box', { a: '4', b: '4', c: '2' });
      scene.points.push(
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } },
        { id: 'U', name: 'U', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'D', m: '1', n: '3' } },
      );
      return { ...assembleSolveInput({ scene, slots: { line: ['A', 'A1'], plane: ['T', 'U', 'C1'] } }), method: 'synthetic' };
    },
  },
];

it.each(fixtures)('prepares $id without a plan catalogue and derives its root from open original obligations', (fixture) => {
  const planning = vi.spyOn(plans, 'prepareGoalPlans').mockImplementation(() => {
    throw Error('No prepared plan catalogue');
  });
  const recipes = vi.spyOn(family, 'metricFamilyRecipes').mockImplementation(() => {
    throw Error('No family proof script');
  });
  try {
    const task = prepareAngle(fixture.kind, fixture.input());
    expect(task.status).toBe('ready');
    if (task.status !== 'ready' || !task.incremental) throw Error('Missing admitted source');
    expect(ANGLE_RULES.some((rule) => rule.theorem?.inverse === incrementalAngleRoots)).toBe(true);
    const sourceRules = new Set([
      'source.admit',
      'definition.box',
      'definition.prism',
      'definition.regular-base',
      'definition.octahedron',
      'pyramid.height-direction',
      'pyramid.stated-height',
      'pyramid.apothem-height',
      'pyramid.stated-apothem',
    ]);
    const workspace = createExtensibleInferenceWorkspace(
      task.incremental.source,
      task.context,
      ANGLE_RULES,
      FIGURE_AUTHORITY,
      undefined,
      ANGLE_RULES.filter((rule) => sourceRules.has(rule.id)).map((rule) => rule.check),
    );
    const search = createIncrementalSearch({
      workspace,
      authority: FIGURE_AUTHORITY,
      registry: ANGLE_RULES,
      context: task.context,
      roots: [{ kind: 'angle', target: task.question.target }],
      limits: { work: 12288, auxiliaries: 8 },
      discover: ordinaryDiscovery,
    });
    while (!search.roots().length && search.diagnostics().state === 'running') search.resume(64);
    expect(
      search.roots().length,
      JSON.stringify(search.diagnostics(), (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
    ).toBeGreaterThan(0);
    expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'angle', value: { cosSquared: parseExact(fixture.square) } });
  } finally {
    planning.mockRestore();
    recipes.mockRestore();
  }
});

it.each(fixtures.filter((fixture, index) => index < 3 || fixture.id.startsWith('three-authored-carriers')))(
  'publishes checked semantic rows for $id through the common family runtime',
  (fixture) => {
    const task = prepareAngle(fixture.kind, fixture.input());
    if (task.status !== 'ready' || !task.incremental) throw Error('Missing source-only task');
    const goal = { kind: 'angle' as const, target: task.question.target },
      shape = factShape(goal);
    const result = solveOrdinaryFamily({
      task: { owner: 'ordinary.angle.acyclic-v1', source: task.incremental.source, context: task.context, goal },
      rules: ANGLE_RULES,
      authority: FIGURE_AUTHORITY,
      discovery: ordinaryDiscovery,
      goalPolicy: (snapshot) => angleMethodPolicy(snapshot, task.question, 'geometry'),
      renderPolicy: (snapshot) => createAngleRenderPolicy(snapshot, ANGLE_RULES, task.question),
      finalize: (snapshot, proof, plan) =>
        finalizePresentation(renderAngleSolution(snapshot, proof, ANGLE_RULES, task.question, plan), proof, snapshot),
      readValue: (claim) => (claim.kind === 'angle' && factShape(claim) === shape ? claim.value : null),
      equalValues: (first, second) => first.cosSign === second.cosSign && radEq(first.cosSquared, second.cosSquared),
      limits: { proposals: 12288 },
      teaching: { domain: fixture.kind },
    });
    expect(
      result.status,
      JSON.stringify(result.status === 'proved' ? {} : { reason: result.reason, ordinary: result.ordinary }, (_key, value) =>
        typeof value === 'bigint' ? String(value) : value,
      ),
    ).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.cosSquared).toEqual(parseExact(fixture.square));
    const published = result.finalized as Finalized<ReturnType<typeof renderAngleSolution>>;
    expect(published.rendered.semanticExplanation).toBeDefined();
    expect(published.derivation.gaps).toEqual([]);
    if (fixture.id.startsWith('three-authored-carriers')) {
      const definitions = new Set(
        result.proof.applications.flatMap((application) =>
          application.outputs.flatMap((claim) => (claim.kind === 'division' ? [claim.point] : [])),
        ),
      );
      for (const point of ['P', 'Q', 'R']) expect(definitions.has(point)).toBe(true);
    }
    const root = result.proof.applications.find((application) => application.id === result.proof.root.app)!;
    expect(
      replay(
        result.snapshot,
        result.candidate,
        result.store,
        ANGLE_RULES.map((rule) => (rule.id === root.rule ? { ...rule, check: () => null } : rule)),
        undefined,
        FIGURE_AUTHORITY,
        { context: task.context },
      ).ok,
    ).toBe(false);
  },
);

it.each(fixtures)('solves $id through the public angle adapter with plan discovery disabled', (fixture) => {
  const planning = vi.spyOn(plans, 'prepareGoalPlans').mockImplementation(() => {
    throw Error('No prepared plan catalogue');
  });
  const recipes = vi.spyOn(family, 'metricFamilyRecipes').mockImplementation(() => {
    throw Error('No family proof script');
  });
  try {
    const result = solveAngle(fixture.kind, fixture.input(), { rules: ANGLE_RULES });
    expect(
      result.status,
      result.status === 'proved' ? undefined : JSON.stringify(result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
    ).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.cosSquared).toEqual(parseExact(fixture.square));
    expect(result.incremental?.route).toBe('incremental-tabled-v1');
    expect(result.rendered.semanticExplanation).toBeDefined();
    expect(result.derivation.gaps).toEqual([]);
  } finally {
    planning.mockRestore();
    recipes.mockRestore();
  }
});
