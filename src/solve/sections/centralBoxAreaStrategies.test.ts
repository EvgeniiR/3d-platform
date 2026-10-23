import { beforeAll, describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { application, ref } from '../claim/core.testSupport';
import { checkedTeachingArithmeticWork } from '../claim/arithmeticWork';
import { auxiliaryId, factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { areaTriangleHomothety } from '../rules/triangleHomothety';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import {
  centralBoxDeclaredSnapshot,
  centralBoxInput,
  centralBoxMetricFanRecipes,
  executeDeclaredSectionRecipe,
} from './centralBoxAreaStrategies.testSupport';
import { sectionGoalPolicy } from './goalPolicy';
import { midpointSectionCorners, extendMidpointSectionKindRecipes } from './midpointSectionStrategies';
import { prepareSectionSource } from './prepare';
import { regularMidpointSectionAreaPlanner } from './regularSectionAreaStrategies';
import { SECTION_RULES } from './registry';

function carrier(input = centralBoxInput()) {
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const recipes = centralBoxSectionAreaPlanner(source);
  expect(recipes).toHaveLength(1);
  const recipe = recipes[0],
    { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe);
  return { input, source, recipe, snapshot, context };
}

describe('central rectangular-box area carrier', () => {
  let primary: ReturnType<typeof carrier>;
  let checkedPrimary: ReturnType<typeof executeDeclaredSectionRecipe>;
  beforeAll(() => {
    primary = carrier();
    checkedPrimary = executeDeclaredSectionRecipe(primary.snapshot, primary.context, primary.recipe);
  });
  it('freshly replays the complete source-bound area with one measured carrier and seven explicit homotheties', () => {
    const f = primary,
      result = checkedPrimary;
    expect(result.root).toEqual({ kind: 'section-area-sq', plane: f.recipe.question.plane, cycle: f.recipe.cycle, value: q('2106') });
    expect(result.proof.applications.filter((app) => app.rule === 'area.heron')).toHaveLength(1);
    expect(result.proof.applications.filter((app) => app.rule === 'area.triangle-homothety')).toHaveLength(7);
    expect(result.proof.applications.filter((app) => app.rule === 'section.division-solve')).toHaveLength(3);
    expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(4);
    expect(result.proof.applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
    expect(f.recipe.goalCorners).toHaveLength(3);
    expect(result.accountedWork).toBeLessThanOrEqual(200_000);
    expect(result.proof.applications.length).toBeLessThanOrEqual(256);
    const ledger = checkedTeachingArithmeticWork(f.snapshot, result.proof.applications, result.proof.root);
    expect(ledger.unknown).not.toContain('area.triangle-homothety');
    expect(ledger.unknown).not.toContain('section.area-interior-fan');
    expect(ledger.failure).toBeUndefined();
  });

  it('keeps unequal boxes out of cube regularity continuations and rejects a changed authored half share', () => {
    const f = carrier();
    expect(regularMidpointSectionAreaPlanner(f.source)).toEqual([]);
    const kindSource = prepareSectionSource(f.input, 'section-kind');
    if (kindSource.status !== 'ready') throw Error(kindSource.reason);
    const boundary = midpointSectionCorners(kindSource)[0];
    expect(boundary).toBeDefined();
    expect(extendMidpointSectionKindRecipes(kindSource.base, kindSource.context, boundary)).toEqual([]);
    const changed = prepareSectionSource(centralBoxInput(['3', '4', '12'], { share: '1/3' }), 'section');
    expect(changed.status).toBe('ready');
    if (changed.status === 'ready') expect(centralBoxSectionAreaPlanner(changed)).toEqual([]);
    const cube = prepareSectionSource(centralBoxInput(['6', '6', '6']), 'section');
    if (cube.status !== 'ready') throw Error(cube.reason);
    expect(regularMidpointSectionAreaPlanner(cube)).toHaveLength(1);
  });

  it('does not replace the shared centre by a coincident point without its own midpoint owners', () => {
    const f = primary,
      result = checkedPrimary;
    const fan = result.proof.applications.find((owner) => owner.binding.kind === 'section.area-interior-fan')!;
    if (fan.binding.kind !== 'section.area-interior-fan') throw Error('Missing interior fan');
    const centre = fan.binding.centre;
    const transfer = result.proof.applications.find(
      (app) => app.binding.kind === 'area.triangle-homothety' && app.binding.apex !== centre,
    )!;
    if (transfer.binding.kind !== 'area.triangle-homothety') throw Error('Missing sector transfer');
    if (f.source.capability.family !== 'midpoint-section' || f.source.capability.orbit !== 'box-midpoint-hexagon')
      throw Error('Missing original box roles');
    const { B, D1 } = f.source.capability.roles;
    const definition = { kind: 'midpoint' as const, a: B, b: D1 },
      alias = auxiliaryId(definition);
    const coincident = centralBoxDeclaredSnapshot(f.input, {
      ...f.recipe,
      auxiliaries: { ...f.recipe.auxiliaries, [alias]: { origin: 'auxiliary', definition, preferredName: 'T' } },
    }).snapshot;
    expect(SECTION_AUTHORITY.validate(coincident)).toBe(true);
    const inputs = transfer.premises.map(
      (reference) => result.proof.applications.find((app) => app.id === reference.app)!.outputs[reference.output],
    );
    const changed = { ...transfer.binding, first: [transfer.binding.first[0], transfer.binding.first[1], alias] as const };
    const output = transfer.outputs[0];
    if (output.kind !== 'triangle-area-sq') throw Error('Missing checked sector area');
    expect(holds(coincident, { ...output, triangle: changed.first })).toBe(true);
    expect(areaTriangleHomothety.check(coincident, changed, inputs)).toBeNull();
  });

  it('rejects a wrong output slot and an unused detached carrier at the original replay and goal boundaries', () => {
    const f = primary,
      result = checkedPrimary;
    const proof = result.proof,
      archive = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
    const options = { context: f.context, goalPolicy: sectionGoalPolicy(f.snapshot, f.context) };
    expect(
      replay(
        f.snapshot,
        { root: { ...proof.root, output: 99 }, applications: proof.applications.map((app) => app.id) },
        archive,
        SECTION_RULES,
        { auxiliaries: 1, goalCorners: 3 },
        SECTION_AUTHORITY,
        options,
      ).ok,
    ).toBe(false);
    const parent = proof.applications.find((app) => app.rule === 'area.heron')!;
    if (parent.binding.kind !== 'area.heron') throw Error('Missing carrier');
    const binding = {
      ...parent.binding,
      triangle: [parent.binding.triangle[1], parent.binding.triangle[2], parent.binding.triangle[0]] as const,
    };
    const premises = [parent.premises[1], parent.premises[2], parent.premises[0]];
    const checked = SECTION_RULES.find((rule) => rule.id === 'area.heron')!.check(
      f.snapshot,
      binding,
      premises.map((reference) => archive[reference.app].outputs[reference.output]),
    );
    expect(checked).not.toBeNull();
    const detached = application(f.snapshot, binding, premises, checked!.outputs);
    expect(ref(detached).fact).toBe(factKey(parent.outputs[0]));
    expect(
      replay(
        f.snapshot,
        { root: proof.root, applications: [...proof.applications.map((app) => app.id), detached.id] },
        { ...archive, [detached.id]: detached },
        SECTION_RULES,
        { auxiliaries: 1, goalCorners: 3 },
        SECTION_AUTHORITY,
        options,
      ).ok,
    ).toBe(false);
  });

  it('declares the same-boundary old-rule comparison as six vertex fans with four metric triangles each', () => {
    const recipes = centralBoxMetricFanRecipes(centralBoxInput());
    expect(recipes).toHaveLength(6);
    for (const recipe of recipes) {
      expect(recipe.demands.filter((demand) => demand.binding.kind === 'area.heron')).toHaveLength(4);
      expect(recipe.demands.some((demand) => ['area.triangle-homothety', 'section.area-interior-fan'].includes(demand.binding.kind))).toBe(
        false,
      );
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(4);
    }
  });
  it('retains the checked route over unequal dimensions, exact scales, cycle reflection and renamed or reversed anchors', () => {
    const controls = [
      { input: centralBoxInput(['2', '3', '5']), value: '3249/16' },
      { input: centralBoxInput(['3', '3', '5']), value: '4779/16' },
      { input: centralBoxInput(['6', '6', '6']), value: '2187' },
      { input: centralBoxInput(['1/2', '2/3', '2']), value: '13/8' },
      { input: centralBoxInput(['6', '8', '24']), value: '33696' },
      { input: centralBoxInput(['3', '4', '12'], { reverse: true, names: ['X', 'Y', 'Z'], anchors: ['Z', 'Y', 'X'] }), value: '2106' },
      {
        input: centralBoxInput(['3', '4', '12'], {
          edges: [
            ['B', 'C'],
            ['C', 'D'],
            ['D', 'D1'],
          ],
        }),
        value: '2106',
      },
      {
        input: centralBoxInput(['3', '4', '12'], {
          edges: [
            ['D', 'C'],
            ['C', 'B'],
            ['B', 'B1'],
          ],
        }),
        value: '2106',
      },
      {
        input: centralBoxInput(['3', '4', '12'], {
          edges: [
            ['A1', 'B1'],
            ['B1', 'C1'],
            ['C1', 'C'],
          ],
        }),
        value: '2106',
      },
    ];
    for (const control of controls) {
      const f = carrier(control.input),
        result = executeDeclaredSectionRecipe(f.snapshot, f.context, f.recipe);
      expect(result.root).toMatchObject({ kind: 'section-area-sq', value: q(control.value) });
      expect(result.proof.applications.filter((app) => app.rule === 'area.heron')).toHaveLength(1);
      expect(result.proof.applications.filter((app) => app.rule === 'area.triangle-homothety')).toHaveLength(7);
      expect(Object.keys(f.recipe.auxiliaries)).toHaveLength(4);
    }
  });
});
