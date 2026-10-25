import { describe, expect, it } from 'vitest';
import { canonicalLine } from '../../claim/identity';
import { searchDiagnostics } from '../../searchDiagnostics';
import { ANGLE_RULES } from '../../angles/registry';
import { prepareAngle } from '../../angles/prepare';
import { solvePreparedAngle } from '../../angles/solve';
import type { PreparedAngleTask } from '../../angles/types';
import type { SolveInput } from '../../types';
import { world } from '../../worlds.testSupport';
import { lengthDemand as length, metricLine as line } from '../metricDemands';
import { recipeAlternatives } from '../recipeAlternatives';
import { disabledRecipe, planTier, withDisabledRecipes } from './legacy';
import { NO_TECHNIQUES, planTechniques, techniquePlanId, techniqueRoleKey } from './plan';
import { TECHNIQUES, registeredTechniques, withTechniques } from './registry';
import { tieringEnabled, TIERING, withTiering } from './tiers';
import { defineTechnique, TECHNIQUE_LIMITS, type TechniqueGoal, type TechniqueRole } from './types';

interface VertexRole extends TechniqueRole {
  readonly shared: string;
  readonly a: string;
  readonly b: string;
}
/** The common-vertex argument of two lines (the law of cosines on their triangle), as a test-only technique. */
const commonVertex = defineTechnique<VertexRole>({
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
  build(goal, { shared, a, b }, s) {
    if (goal.kind !== 'angle' || goal.target.kind !== 'lines') return false;
    const [x, y] = line(a, b);
    if (![line(shared, a), line(shared, b), line(a, b)].every(([p, q]) => s.ensureLength(p, q))) return false;
    s.add({ kind: 'angle.cosine', at: shared, a: x, b: y }, [length(shared, a), length(shared, b), length(a, b)]);
    s.add({ kind: 'angle.lines', first: canonicalLine(goal.target.first), second: canonicalLine(goal.target.second), at: shared, a, b }, [
      { kind: 'angle', target: { kind: 'rays', at: shared, first: a, second: b } },
    ]);
    return true;
  },
});

function tetrahedronAngle(first: readonly [string, string], second: readonly [string, string]): SolveInput {
  const w = world('tetrahedron', { a: '2' }, []);
  const pt = (name: string) => w.points.find((p) => p.name === name)!;
  return { ...w.input, method: 'synthetic', chapter: 'perpendicularity', slots: { l1: first.map(pt), l2: second.map(pt) } };
}
function ready(input: SolveInput): PreparedAngleTask {
  const prepared = prepareAngle('angle-lines', input);
  if (prepared.status !== 'ready') throw new Error(prepared.status);
  return prepared;
}
const ids = (task: PreparedAngleTask) => task.plans.map(({ recipe }) => recipe.id);
const goalOf = (task: PreparedAngleTask) => ({ kind: 'angle' as const, target: task.question.target });

describe('technique registry and planning', () => {
  it('serves only the goals it names, so a family without a technique reports exactly what it did before', () => {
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
      'distance.point-line',
      'distance.point-plane',
      'distance.skew',
      'volume.tetra.base-height',
    ]);
    // No registered technique serves a position question: the family reports no plan and no stage.
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const unserved = { kind: 'position' as const, question: {} as Extract<TechniqueGoal, { kind: 'position' }>['question'] };
    expect(planTechniques(unserved, task.plans[0].snapshot, task.context, ANGLE_RULES)).toBe(NO_TECHNIQUES);
    expect(withTechniques([], () => planTechniques(goalOf(task), task.plans[0].snapshot, task.context, ANGLE_RULES))).toBe(NO_TECHNIQUES);
  });

  it('names a registered technique plan by technique and role, in the family pool and in the generation stages', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    const task = withTechniques([commonVertex], () => ready(input));
    const plan = task.plans.find(({ recipe }) => recipe.id.startsWith('technique.'));
    // The same content as the general fallback keeps the fallback's id, the smaller one (migration rule 6).
    expect(plan).toBeUndefined();
    const own = withTechniques([commonVertex], () => planTechniques(goalOf(task), task.plans[0].snapshot, task.context, ANGLE_RULES));
    expect(own.plans.map((p) => p.id)).toEqual([techniquePlanId('test.lines-common-vertex', techniqueRoleKey('A', 'B', 'C'))]);
    expect(own.plans[0].technique).toBe('test.lines-common-vertex');
    expect(own.stage).toMatchObject({ id: 'techniques', examined: 1, generated: 1, capHit: false });
    expect(task.generation?.some((stage) => stage.id === 'techniques')).toBe(true);
  });

  it('returns the technique plan when it is the only one, and the diagnostics name it', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    const technique = techniquePlanId('test.lines-common-vertex', techniqueRoleKey('A', 'B', 'C'));
    const outcome = withTechniques([commonVertex], () => {
      // Plans of equal content collapse to the smallest id, so disabling one recipe can bring a duplicate forward.
      const disabled: string[] = [];
      for (;;) {
        const rest = withDisabledRecipes(disabled, () => ids(ready(input))).filter((id) => id !== technique);
        if (!rest.length) break;
        disabled.push(...rest);
      }
      return withDisabledRecipes(disabled, () => {
        const task = ready(input);
        expect(ids(task)).toEqual([technique]);
        return solvePreparedAngle(task, { rules: ANGLE_RULES });
      });
    });
    expect(outcome.status).toBe('proved');
    if (outcome.status !== 'proved') return;
    expect(outcome.planId).toBe(technique);
    const diagnostics = searchDiagnostics('angles', outcome);
    if (diagnostics.status !== 'searched') throw new Error(diagnostics.status);
    expect(diagnostics.winner).toBe(technique);
    expect(diagnostics.attempts.map((attempt) => attempt.id)).toEqual([technique]);
    expect(diagnostics.generation?.map((stage) => stage.id)).toContain('techniques');
  });

  it('keeps every bound: eight roles, two cheapest plans per technique, constructions, unsupported rules', () => {
    const w = world('tetrahedron', { a: '2' }, []);
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const base = task.plans[0].snapshot;
    const goal = goalOf(task);
    const names = ['A', 'B', 'C', 'D'];
    const pairs = names.flatMap((p, i) => names.slice(i + 1).map((q) => [p, q] as const));
    const many = defineTechnique({
      id: 'test.many',
      goals: ['angle'],
      argument: 'geometry',
      *roles() {
        for (let i = 0; i < 10; i += 1) yield { key: `r${String(i).padStart(2, '0')}`, constructions: i === 1 ? 4 : 0 };
      },
      // The later roles measure more segments: cost grows with the index.
      build(_goal, role, s) {
        const n = Number(role.key.slice(1));
        return pairs.slice(0, 1 + (n % 5)).every(([p, q]) => s.ensureLength(p, q));
      },
    });
    const result = withTechniques([many], () => planTechniques(goal, base, task.context, ANGLE_RULES));
    expect(w.points).toHaveLength(4);
    expect(result.stage).toMatchObject({ id: 'techniques', examined: 8, capHit: true });
    expect(result.stage?.reasons).toEqual({ constructions: 1 });
    expect(result.plans.map((p) => p.id)).toEqual(['technique.test.many#r00', 'technique.test.many#r05']);
    expect(result.plans.every((p) => p.technique === 'test.many')).toBe(true);
    // A rule the family registry lacks is unsupported, and nothing else is dropped.
    const poor = withTechniques([many], () => planTechniques(goal, base, task.context, []));
    expect(poor.plans).toHaveLength(0);
    expect(poor.stage?.reasons?.unsupported).toBeGreaterThan(0);
    // A smaller limit applies as given.
    const one = withTechniques([many], () =>
      planTechniques(goal, base, task.context, ANGLE_RULES, { ...TECHNIQUE_LIMITS, rolesExamined: 1, plansPerTechnique: 1 }),
    );
    expect(one.plans.map((p) => p.id)).toEqual(['technique.test.many#r00']);
    expect(one.stage?.capHit).toBe(true);
  });

  it('offers a technique only to the goal kinds, argument and curriculum it declares', () => {
    const task = ready(tetrahedronAngle(['A', 'B'], ['A', 'C']));
    const base = task.plans[0].snapshot;
    const make = (patch: object) =>
      defineTechnique({ ...commonVertex, id: 'test.gated', ...patch } as unknown as Parameters<typeof defineTechnique>[0]);
    const plan = (technique: ReturnType<typeof make>, context = task.context) =>
      withTechniques([technique], () => planTechniques(goalOf(task), base, context, ANGLE_RULES));
    expect(plan(make({})).plans).toHaveLength(1);
    expect(plan(make({ goals: ['distance-point-line'] }))).toBe(NO_TECHNIQUES);
    expect(plan(make({ argument: 'volume' }))).toBe(NO_TECHNIQUES);
    expect(
      plan(make({ requiredChapters: ['volumes'] }), { ...task.context, curriculum: { provenance: 'explicit', chapters: ['polyhedra'] } }),
    ).toBe(NO_TECHNIQUES);
    expect(plan(make({ requiredChapters: ['volumes'] })).plans).toHaveLength(1);
  });

  it('orders the registry canonically and refuses duplicate ids', () => {
    const second = defineTechnique({ ...commonVertex, id: 'test.a' });
    expect(withTechniques([commonVertex, second], () => registeredTechniques().map((t) => t.id))).toEqual([
      'test.a',
      'test.lines-common-vertex',
    ]);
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
  it('removes a recipe from a prepared family pool', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    const before = ids(ready(input));
    expect(before.length).toBeGreaterThan(1);
    const [victim] = before;
    const after = withDisabledRecipes([victim], () => ids(ready(input)));
    expect(after).toEqual(before.filter((id) => id !== victim));
    expect(ids(ready(input))).toEqual(before);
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
  it('searches the fallbacks only when no primary plan proves', () => {
    const input = tetrahedronAngle(['A', 'B'], ['A', 'C']);
    const task = ready(input);
    expect(ids(task).some((id) => id.startsWith('goal.'))).toBe(true);
    const flat = solvePreparedAngle(task, { rules: ANGLE_RULES });
    const tiered = withTiering(
      () => true,
      () => solvePreparedAngle(task, { rules: ANGLE_RULES }),
    );
    expect(flat.status).toBe('proved');
    expect(tiered.status).toBe('proved');
    if (flat.status !== 'proved' || tiered.status !== 'proved') return;
    expect(flat.attempts.some((attempt) => attempt.id.startsWith('goal.'))).toBe(true);
    expect(tiered.attempts.some((attempt) => attempt.id.startsWith('goal.'))).toBe(false);
    expect(tiered.solution.answerTex).toBe(flat.solution.answerTex);
    // Without a primary proof the fallback publishes.
    const primaries: string[] = [];
    for (;;) {
      const more = withDisabledRecipes(primaries, () => ids(ready(input))).filter((id) => planTier(id) === 'primary');
      if (!more.length) break;
      primaries.push(...more);
    }
    const onlyFallback = withDisabledRecipes(primaries, () => ready(input));
    expect(ids(onlyFallback).every((id) => id.startsWith('goal.'))).toBe(true);
    expect(
      withTiering(
        () => true,
        () => solvePreparedAngle(onlyFallback, { rules: ANGLE_RULES }),
      ).status,
    ).toBe('proved');
  });
});
