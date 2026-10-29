import { describe, expect, it } from 'vitest';
import { canonicalLine } from '../../claim/identity';
import { ANGLE_RULES } from '../../angles/registry';
import { prepareAngle } from '../../angles/prepare';
import { solvePreparedAngle } from '../../angles/solve';
import type { PreparedAngleTask } from '../../angles/types';
import type { SolveInput } from '../../types';
import { world } from '../../worlds.testSupport';
import { recipeAlternatives } from '../recipeAlternatives';
import { disabledRecipe, planTier, withDisabledRecipes } from './legacy';
import { TECHNIQUES, registeredTechniques, withTechniques } from './registry';
import { tieringEnabled, TIERING, withTiering } from './tiers';
import { defineGoalTechnique, techniqueRoleKey, TECHNIQUE_LIMITS, type TechniqueRole } from './types';
import { proposeTechniques, techniqueProposalWorlds } from './proposals';
import { withMetricFamilyLegacy } from '../metricFamilyGoals';
const techniquePlanId = (id: string, key: string) => `technique.${id}#${key}`;
interface VertexRole extends TechniqueRole {
  readonly shared: string;
  readonly a: string;
  readonly b: string;
}
const commonVertex = defineGoalTechnique<VertexRole>({
  language: 'goal-graph',
  id: 'test.lines-common-vertex',
  goals: ['angle'],
  argument: 'geometry',
  *roles(goal) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return;
    const first = canonicalLine(goal.target.first),
      second = canonicalLine(goal.target.second);
    for (const shared of first.filter((p) => second.includes(p))) {
      const a = first.find((p) => p !== shared)!,
        b = second.find((p) => p !== shared)!;
      if (a !== b) yield { key: techniqueRoleKey(shared, a, b), constructions: 0, shared, a, b };
    }
  },
  propose(goal, { shared, a, b }) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return null;
    const root = { kind: 'angle' as const, target: goal.target };
    return {
      root,
      auxiliaries: {},
      planes: {},
      metricFrame: [shared, a, b],
      rows: [
        {
          target: root,
          obligation: {
            binding: {
              kind: 'angle.lines',
              first: canonicalLine(goal.target.first),
              second: canonicalLine(goal.target.second),
              at: shared,
              a,
              b,
            },
            premises: [{ kind: 'angle', target: { kind: 'rays', at: shared, first: a, second: b } }],
            conditions: [],
          },
        },
      ],
    };
  },
});
function tetrahedronAngle(first: readonly [string, string], second: readonly [string, string]): SolveInput {
  const w = world('tetrahedron', { a: '2' }, []);
  const pt = (name: string) => w.points.find((p) => p.name === name)!;
  return { ...w.input, method: 'synthetic', chapter: 'perpendicularity', slots: { l1: first.map(pt), l2: second.map(pt) } };
}
function ready(input: SolveInput): PreparedAngleTask {
  const prepared = prepareAngle('angle-lines', input);
  if (prepared.status !== 'ready') throw Error(prepared.status);
  return prepared;
}
const goalOf = (task: PreparedAngleTask) => ({ kind: 'angle' as const, target: task.question.target });
describe('declarative technique registry', () => {
  it('contains only open goal producers and keeps semantic registry identities', () => {
    expect(TECHNIQUES.map((technique) => technique.id).sort()).toEqual([
      'angle.line-plane.foot-projection',
      'angle.lines.parallel-carrier',
      'angle.lines.perpendicular-plane',
      'angle.planes.foot-perpendicular',
      'angle.planes.lateral-faces',
      'angle.planes.opposite-faces',
      'area.triangle.altitude',
      'area.triangle.equilateral',
      'area.triangle.isosceles-median',
      'area.triangle.plane-altitude',
      'area.triangle.right-legs',
      'area.triangle.three-perpendiculars',
      'distance.parallel-transfer',
      'distance.point-line',
      'distance.point-plane',
      'distance.skew',
      'volume.tetra.base-height',
    ]);
    expect(TECHNIQUES.every((technique) => technique.language === 'goal-graph' && !('build' in technique))).toBe(true);
  });
  it('publishes the open common-vertex scheme through the owning family', () => {
    const task = withTechniques([commonVertex], () => withMetricFamilyLegacy(false, () => ready(tetrahedronAngle(['A', 'B'], ['A', 'C']))));
    expect(Object.values(task.incremental!.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.proof.applications.some((app) => app.rule === 'angle.lines')).toBe(true);
    expect(result.proof.applications.some((app) => app.rule === 'angle.equilateral' || app.rule === 'angle.cosine')).toBe(true);
  });
  it('charges role bounds while merging same-world alternatives without local demand ranking', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const many = defineGoalTechnique({
      ...commonVertex,
      id: 'test.many',
      *roles() {
        for (let at = 0; at < 10; at++) yield { key: `role${at}`, constructions: at === 1 ? 4 : 0, shared: 'A', a: 'B', b: 'C' };
      },
    });
    const result = withTechniques([many], () => proposeTechniques(goalOf(task), task.incremental!.source, task.context));
    expect(result.stage).toMatchObject({ examined: 8, capHit: true, reasons: { constructions: 1 } });
    expect(result.proposals).toHaveLength(7);
    expect(techniqueProposalWorlds(result.proposals).worlds).toHaveLength(1);
    const bounded = withTechniques([many], () =>
      proposeTechniques(goalOf(task), task.incremental!.source, task.context, { ...TECHNIQUE_LIMITS, rolesExamined: 1 }),
    );
    expect(bounded.proposals).toHaveLength(1);
    expect(bounded.stage.capHit).toBe(true);
  });
  it('retains a later technique after earlier techniques offer many same-world roles', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const crowded = (id: string) =>
      defineGoalTechnique({
        ...commonVertex,
        id,
        *roles() {
          for (let at = 0; at < 8; at++) yield { key: `${at}`, constructions: 0, shared: 'A', a: 'B', b: 'C' };
        },
      });
    const result = withTechniques([crowded('test.a'), crowded('test.b'), commonVertex], () =>
      proposeTechniques(goalOf(task), task.incremental!.source, task.context),
    );
    const worlds = techniqueProposalWorlds(result.proposals);
    expect(worlds.worlds.map((entry) => entry.technique)).toEqual(['test.a', 'test.b', commonVertex.id]);
    expect(worlds.stage.capHit).toBe(false);
  });
  it('gates proposals by goal, method and original curriculum', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const run = (technique: typeof commonVertex, context = task.context) =>
      withTechniques([technique], () => proposeTechniques(goalOf(task), task.incremental!.source, context).proposals);
    expect(run(commonVertex)).toHaveLength(1);
    expect(run({ ...commonVertex, goals: ['distance-point-line'] })).toEqual([]);
    expect(run({ ...commonVertex, argument: 'volume' })).toEqual([]);
    expect(
      run(
        { ...commonVertex, requiredChapters: ['volumes'] },
        { ...task.context, curriculum: { provenance: 'explicit', chapters: ['polyhedra'] } },
      ),
    ).toEqual([]);
  });
  it('orders the registry canonically and refuses duplicate semantic ids', () => {
    const second = defineGoalTechnique({ ...commonVertex, id: 'test.a' });
    expect(withTechniques([commonVertex, second], () => registeredTechniques().map((t) => t.id))).toEqual(['test.a', commonVertex.id]);
    expect(() => withTechniques([commonVertex, commonVertex], () => registeredTechniques())).toThrow(/Duplicate technique/);
  });
});
describe('disabled recipes', () => {
  const plans = [
    { id: 'lines.reuse', n: 1 },
    { id: 'lines.reuse', n: 2 },
    { id: 'goal.lines-common-vertex', n: 3 },
    { id: 'dihedral.foot', n: 4 },
  ];
  it('removes the named recipe and its alternatives inside the scope only', () => {
    const outside = recipeAlternatives(plans).map((p) => p.id);
    expect(outside).toEqual(['dihedral.foot', 'goal.lines-common-vertex', 'lines.reuse', 'lines.reuse:alternative:2']);
    const inside = withDisabledRecipes(['lines.reuse'], () => recipeAlternatives(plans).map((p) => p.id));
    expect(inside).toEqual(['dihedral.foot', 'goal.lines-common-vertex']);
    expect(
      withDisabledRecipes(['a'], () => withDisabledRecipes(['b'], () => [disabledRecipe('a'), disabledRecipe('b:alternative:2')])),
    ).toEqual([true, true]);
    expect(recipeAlternatives(plans)).toHaveLength(4);
    expect(disabledRecipe('lines.reuse')).toBe(false);
  });
  it('keeps source admission and checked solving independent of disabled recipe names', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    const before = ready(input);
    const after = withDisabledRecipes(['*'], () => ready(input));
    expect(after.incremental!.source).toEqual(before.incremental!.source);
    const result = withDisabledRecipes(['*'], () => solvePreparedAngle(after, { rules: ANGLE_RULES }));
    expect(result.status).toBe('proved');
  });
});

describe('tiers', () => {
  it('classifies the general fallbacks and nothing else', () => {
    expect(planTier('goal.skew-common-perpendicular')).toBe('fallback');
    expect(planTier('goal.position.concurrency.1:alternative:2')).toBe('fallback');
    expect(planTier('lines.reuse')).toBe('primary');
    expect(planTier(techniquePlanId('a.b', 'x'))).toBe('primary');
  });
  it('is off in every family and scoped by withTiering', () => {
    expect(Object.values(TIERING).every((on) => !on)).toBe(true);
    expect(tieringEnabled('angles')).toBe(false);
    expect(
      withTiering(
        (family) => family === 'angles',
        () => [tieringEnabled('angles'), tieringEnabled('skew')],
      ),
    ).toEqual([true, false]);
    expect(tieringEnabled('angles')).toBe(false);
  });
  it('keeps original checked mathematical availability independent of technique tiering', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const flat = solvePreparedAngle(task, { rules: ANGLE_RULES });
    const tiered = withTiering(
      () => true,
      () => solvePreparedAngle(task, { rules: ANGLE_RULES }),
    );
    const withoutTechniques = withTechniques([], () => withDisabledRecipes(['*'], () => solvePreparedAngle(task, { rules: ANGLE_RULES })));
    expect(flat.status).toBe('proved');
    expect(tiered.status).toBe('proved');
    expect(withoutTechniques.status).toBe('proved');
    if (flat.status !== 'proved' || tiered.status !== 'proved' || withoutTechniques.status !== 'proved')
      throw Error('Missing ordinary proof');
    expect(tiered.solution.answerTex).toBe(flat.solution.answerTex);
    expect(withoutTechniques.solution.answerTex).toBe(flat.solution.answerTex);
    expect(tiered.proof.context).toEqual(task.context);
  });
});
