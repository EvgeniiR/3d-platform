import { describe, expect, it } from 'vitest';
import { freezeSnapshot, immutable } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { sectionOuterCoverage } from '../bench/sectionOuterCoverage';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { createSectionFinitePlanCatalogue } from './finitePlanCatalogue';
import { prepareSectionSource, type PreparedSectionTask } from './prepare';
import { inventoryFixture, sectionInput } from './prepare.testSupport';
import { SECTION_RULES } from './registry';
import { DEFAULT_SECTION_AUXILIARIES } from './types';

/** Existing admission-only fixture; no generator, search, inferred graph or historical archive is run. */
function prepared() {
  const input = { ...sectionInput(), method: 'synthetic' as const };
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.status);
  const construction = inventoryFixture(source)[0];
  const recipe = {
    ...construction,
    ruleIds: ['section.area-goal' as const],
    demands: [
      {
        binding: { kind: 'section.area-goal' as const, plane: source.question.plane, cycle: construction.cycle },
        facts: [
          { kind: 'section-boundary' as const, plane: source.question.plane, cycle: construction.cycle },
          { kind: 'polygon-area-sq' as const, cycle: construction.cycle },
        ],
      },
    ],
  };
  const constructors = freezeConstructorCatalogue(source.base, recipe.auxiliaries, recipe.goalCorners);
  if (!constructors.ok) throw Error(constructors.reason);
  const { id: _id, ...base } = source.base;
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, ...recipe.auxiliaries },
    planes: { ...recipe.planes, ...base.planes },
    section: { ...source.question, goalCorners: recipe.goalCorners },
    constructors: constructors.catalogue,
  });
  const task: PreparedSectionTask = immutable({
    status: 'ready',
    input,
    question: source.question,
    context: source.context,
    capability: source.capability,
    plans: [recipe, { ...recipe, id: `${recipe.id}.other` }].map((own) => ({
      recipe: own,
      snapshot,
      limits: { auxiliaries: DEFAULT_SECTION_AUXILIARIES, goalCorners: recipe.goalCorners.length },
    })),
    generation: [{ id: 'declared-admission-only-inventory', examined: 2, generated: 2, capHit: false, limits: { plans: 2 } }],
  });
  return task;
}

describe('prepared section outer inventory consumer', () => {
  it('retains every prepared recipe and missing source through the actual bench/session path', () => {
    const task = prepared();
    const result = sectionOuterCoverage(task, [], { id: 'two-prepared-plans', profile: 'wide-plans-experiment-v1' });
    expect(result.inventory.map(({ id }) => id)).toEqual(task.plans.map(({ recipe }) => recipe.id));
    expect(result.generation).toBe(task.generation);
    expect(result.publicSolution).toBeUndefined();
    expect(result.result.outerCompletion).toMatchObject({
      verdict: 'inconclusive',
      source: 'incomplete',
      progress: { inventory: 2, openings: 0 },
    });
    expect(result.result.outerCompletion.progress.coverage.every(({ status }) => status === 'missing-source')).toBe(true);
    expect(result.admission.internalWork).toBe('unmeasured');
  });

  it('binds a genuine current source only to its own prepared recipe and keeps the other recipe pending', () => {
    const task = prepared(),
      own = task.plans[0];
    const workspace = createInferenceWorkspace(own.snapshot, task.context, SECTION_RULES, SECTION_AUTHORITY);
    const result = sectionOuterCoverage(
      task,
      [{ id: own.recipe.id, workspace, roots: [], depth: 4, graph: 'captured-prefix', generation: 'prefix' }],
      { id: 'one-declared-source-prefix', profile: 'wide-plans-experiment-v1' },
    );
    expect(result.result.outerCompletion).toMatchObject({
      verdict: 'inconclusive',
      generation: 'incomplete',
      grammar: 'incomplete',
      progress: { openings: 1, evaluated: 0 },
    });
    expect(result.result.outerCompletion.progress.coverage.map(({ status }) => status)).toEqual(['exhausted', 'missing-source']);
  });

  it('keeps source rules outside this exact recipe explicitly unsupported rather than widening its language', () => {
    const task = prepared(),
      own = task.plans[0];
    const workspace = createInferenceWorkspace(own.snapshot, task.context, SECTION_RULES, SECTION_AUTHORITY);
    expect(workspace.intern({ kind: 'definition.box', source: 'figure' }, [])).not.toBeNull();
    const result = sectionOuterCoverage(
      task,
      [{ id: own.recipe.id, workspace, roots: [], depth: 4, graph: 'captured-prefix', generation: 'prefix' }],
      { id: 'foreign-rule-language', profile: 'wide-plans-experiment-v1' },
    );
    expect(result.result.outerCompletion.progress.coverage[0]).toMatchObject({
      status: 'unsupported-source',
      reason: 'Current source graph exceeds this recipe rule language',
    });
    expect(result.result.outerCompletion.progress.openings).toBe(0);
  });

  it('refuses altered names and recipe/construction inventories before creating a public request', () => {
    const task = prepared();
    const actual = task.input!.planes!.plane;
    if (typeof actual === 'string') throw Error('fixture');
    const named = immutable({
      ...task,
      input: { ...task.input!, planes: { ...task.input!.planes, plane: { ...actual, name: { display: 'Wrong plane', tex: 'wrong' } } } },
    });
    expect(() => createSectionFinitePlanCatalogue(named, [], { id: 'wrong-plane-name' })).toThrow('given-plane name');
    const target = immutable({ ...task, input: { ...task.input!, targetSlots: { target: 'foreign-solid' } } });
    expect(() => createSectionFinitePlanCatalogue(target, [], { id: 'wrong-target' })).toThrow('target');
    const scale = immutable({
      ...task,
      input: { ...task.input!, scale: { kind: 'symbol', symbol: 'b' } },
    }) as unknown as PreparedSectionTask;
    expect(() => createSectionFinitePlanCatalogue(scale, [], { id: 'wrong-scale' })).toThrow('length scale');
    const construction = immutable({
      ...task,
      plans: task.plans.map((plan, i) =>
        i
          ? plan
          : {
              ...plan,
              recipe: { ...plan.recipe, auxiliaries: {} },
            },
      ),
    });
    expect(() => createSectionFinitePlanCatalogue(construction, [], { id: 'wrong-recipe' })).toThrow();
  });

  it('refuses an original input/question/context or source recipe outside the admitted inventory', () => {
    const task = prepared();
    const foreign = immutable({ ...task, input: { ...task.input!, method: 'volume' as const } });
    expect(() => createSectionFinitePlanCatalogue(foreign, [], { id: 'wrong-method' })).toThrow('original method');
    const workspace = createInferenceWorkspace(task.plans[0].snapshot, task.context, SECTION_RULES, SECTION_AUTHORITY);
    expect(() =>
      createSectionFinitePlanCatalogue(
        task,
        [{ id: 'foreign-recipe', workspace, roots: [], depth: 1, graph: 'captured-prefix', generation: 'prefix' }],
        { id: 'foreign' },
      ),
    ).toThrow('foreign source');
  });
});
