/** Preparation contracts only: these fixtures do not assert a found or accepted proof. */
import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import type { SolidKind } from './types';

function prepared(family: string, kind: SolidKind, n = 8) {
  const input = assembleSolveInput({
    scene: templateScene(family, { n: String(n), a: '2', b: '3', c: '5', h: '3' }),
    taskKind: kind,
    slots: {},
  });
  const before = structuredClone(input),
    task = prepareSolid(kind, input);
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(task.reason);
  expect(input).toEqual(before);
  // Goal-driven constructions compete beside the declared native recipes and obey the same structural contracts.
  const native = task.plans.filter(({ recipe }) => !recipe.id.startsWith('goal.'));
  expect(native.length).toBeLessThanOrEqual(2);
  for (const { recipe, snapshot } of task.plans) {
    expect(recipe.ruleIds.every((id) => SOLID_RULES.some((rule) => rule.id === id))).toBe(true);
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
    expect(recipe.demands.flatMap((demand) => demand.facts).some((fact) => 'value' in fact || 'terms' in fact)).toBe(false);
  }
  return { ...task, plans: native };
}

describe('native solid quality recipe contracts', () => {
  it('uses the native rectangle property with independently demanded adjacent sides', () => {
    for (const [family, n] of [
      ['cube', 4],
      ['box', 4],
      ['prism', 3],
      ['prism', 4],
      ['prism', 6],
      ['prism', 8],
      ['prism', 12],
    ] as const) {
      const task = prepared(family, 'solid-surface-area', n);
      for (const { recipe } of task.plans) {
        const rectangles = recipe.demands.filter((demand) => demand.binding.kind === 'definition.native-rectangle');
        expect(rectangles).toHaveLength(family === 'box' ? 3 : 1);
        expect(
          recipe.demands.some((demand) => demand.binding.kind === 'section.shape' || demand.binding.kind === 'section.native-face'),
        ).toBe(false);
        for (const { binding } of rectangles) {
          if (binding.kind !== 'definition.native-rectangle') throw Error('Expected rectangle binding');
          const area = recipe.demands.find(
            (demand) => demand.binding.kind === 'section.area-rectangle' && stableKey(demand.binding.cycle) === stableKey(binding.cycle),
          );
          expect(area?.facts.map((fact) => fact.kind)).toEqual(['shape', 'length-sq', 'length-sq']);
        }
        if (family === 'cube') {
          const orbit = recipe.demands.find((demand) => demand.binding.kind === 'area.native-congruent-faces')!;
          expect(orbit.facts.filter((fact) => fact.kind === 'length-sq')).toHaveLength(3);
        }
      }
    }
    // M1 does not rewrite the accepted S0 base-height spine.
    const s0 = prepared('box', 'solid-volume');
    expect(s0.plans).toHaveLength(1);
    expect(s0.plans[0].recipe.ruleIds).toContain('section.shape');
    expect(s0.plans[0].recipe.ruleIds).not.toContain('definition.native-rectangle');
  });

  it.each([3, 8])('offers the direct apothem alternative with two actual typed feet for a %s-sided base', (n) => {
    const task = prepared('pyramid', 'solid-surface-area', n),
      original = task.plans.find(({ recipe }) => !recipe.id.endsWith(':apothem-altitude'))!,
      alternative = task.plans.find(({ recipe }) => recipe.id.endsWith(':apothem-altitude'))!;
    expect(task.plans).toHaveLength(2);
    expect(original.recipe.ruleIds).toContain('metric.isosceles-altitude');
    expect(alternative.recipe.ruleIds).not.toContain('metric.isosceles-altitude');
    expect(Object.keys(alternative.recipe.auxiliaries)).toHaveLength(2);
    expect(Object.keys(alternative.recipe.auxiliaries).sort()).toEqual(Object.keys(original.recipe.auxiliaries).sort());
    const demands = alternative.recipe.demands,
      three = demands.find((demand) => demand.binding.kind === 'perpendicular.three')!;
    expect(three.facts.map((fact) => fact.kind)).toEqual(['foot-plane', 'in-plane', 'line-in-plane', 'foot-line']);
    if (three.binding.kind !== 'perpendicular.three') throw Error('Expected three-perpendicular binding');
    const { point, projection, foot, plane } = three.binding;
    expect(demands.find((demand) => demand.binding.kind === 'projection.foot-plane')?.binding).toEqual({
      kind: 'projection.foot-plane',
      point,
      foot: projection,
      plane,
    });
    expect(demands.find((demand) => demand.binding.kind === 'projection.foot-line')?.binding).toEqual({
      kind: 'projection.foot-line',
      point: projection,
      foot,
      line: three.binding.line,
    });
    const heights = demands.filter((demand) => demand.binding.kind === 'metric.pythagoras');
    expect(heights).toHaveLength(2);
    for (const { binding } of heights) {
      if (binding.kind !== 'metric.pythagoras') throw Error('Expected Pythagoras binding');
      expect(binding.at).toBe(projection);
      expect([binding.a, binding.b].sort()).toEqual([point, foot].sort());
    }
    expect(demands.some((demand) => demand.binding.kind === 'pyramid.stated-height')).toBe(true);
    for (const n of [4, 6, 12])
      expect(prepared('pyramid', 'solid-surface-area', n).plans.some(({ recipe }) => recipe.id.endsWith(':apothem-altitude'))).toBe(false);
  });

  it('keeps both pole metrics on the lemma-proved common central square', () => {
    const task = prepared('octahedron', 'solid-volume'),
      original = task.plans.find(({ recipe }) => recipe.id.endsWith(':equator'))!,
      alternative = task.plans.find(({ recipe }) => recipe.id.endsWith(':central-axes'))!;
    expect(task.plans).toHaveLength(2);
    expect(original.recipe.ruleIds).toContain('perpendicular.two-directions');
    expect(alternative.recipe.ruleIds).not.toContain('regular.centre');
    expect(alternative.recipe.ruleIds).not.toContain('metric.isosceles-altitude');
    expect(Object.keys(alternative.recipe.auxiliaries)).toHaveLength(1);
    const axes = alternative.recipe.demands.find((demand) => demand.binding.kind === 'octahedron.central-axes')!;
    expect(axes.facts.map((fact) => fact.kind)).toEqual([
      'square',
      'square',
      'square',
      'division',
      'in-plane',
      'in-plane',
      'in-plane',
      'in-plane',
    ]);
    if (axes.binding.kind !== 'octahedron.central-axes') throw Error('Expected central-axis binding');
    const { centre, equator, poles, plane } = axes.binding,
      radii = alternative.recipe.demands.filter((demand) => demand.binding.kind === 'regular.radius');
    expect(radii).toHaveLength(2);
    expect(alternative.snapshot.planes[plane]).toEqual(original.snapshot.planes[plane]);
    for (const { binding, facts } of radii) {
      if (binding.kind !== 'regular.radius') throw Error('Expected radius binding');
      expect(binding.centre).toBe(centre);
      expect(poles).toContain(binding.vertex);
      expect(binding.cycle).toEqual([poles[0], equator[0], poles[1], equator[2]]);
      expect(facts.map((fact) => fact.kind)).toEqual(['regular-polygon', 'polygon-centre', 'length-sq']);
    }
    expect(radii.map(({ binding }) => binding.kind === 'regular.radius' && binding.vertex).sort()).toEqual([...poles].sort());
    expect(alternative.recipe.demands.some((demand) => demand.binding.kind === 'solid.octahedron-volume')).toBe(true);
  });
});
