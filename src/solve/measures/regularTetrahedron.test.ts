import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { regularTetrahedronVolume } from './divisionRecipes';

describe('shared regular tetrahedron volume recipe', () => {
  it('shares the unchanged native regular tetrahedron volume declaration with a bounded consumer', () => {
    const scene = templateScene('tetrahedron', { a: '6' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const base = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'M'], {}, {})!;
    const recipes = regularTetrahedronVolume(base, ['A', 'B', 'C', 'D']);
    expect(recipes).toHaveLength(1);
    const recipe = recipes[0];
    expect(recipe.demands.some((d) => d.binding.kind === 'volume.base-height')).toBe(true);
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(1);
    expect(recipe.demands.find((d) => d.binding.kind === 'regular.centre')?.binding).toMatchObject({ medianMidpoint: 'M' });
    const snapshot = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'M'], recipe.planes, recipe.auxiliaries)!;
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    expect(regularTetrahedronVolume(base, ['A', 'B', 'C', 'M'])).toEqual([]);
    expect(regularTetrahedronVolume({ ...base, admission: undefined }, ['A', 'B', 'C', 'D'])).toEqual([]);
  });
});
