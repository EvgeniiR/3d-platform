import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { boundaryAreaSq, checkedSectionBoundary } from './boundary.testSupport';
import { solveSection } from './solve';

function sectionInput(t: string) {
  let scene = templateScene('prism', { n: '3', a: '8', h: '5' });
  scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'on-line', a: 'A1', b: 'C1', t } }).scene;
  scene = addPoint(scene, { name: 'V', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t } }).scene;
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'section',
      slots: { plane: { form: 'parallel-lines', refs: ['V', 'B1', 'U', 'C', 'A1'] } },
    }),
    method: 'traces' as const,
  };
}

describe('section directions through corresponding divisions', () => {
  it.each([
    ['1/3', '9712/81', 'section.parallel-division-transfer'],
    ['1/2', '267', 'parallel.midpoint-transfer'],
    ['2/3', '38848/81', 'section.parallel-division-transfer'],
  ])('reaches the opposite base vertex at share %s without an exterior point', (share, areaSquared, transfer) => {
    const result = checkedSectionBoundary(sectionInput(share));
    const { recipe, proof } = result;
    expect(recipe.cycle).toHaveLength(3);
    expect(recipe.cycle).toEqual(expect.arrayContaining(['B', 'V']));
    expect(recipe.goalCorners).toHaveLength(1);
    expect([...recipe.goalCorners[0].edge].sort()).toEqual(['A', 'C']);
    expect(proof.applications.flatMap(({ introduces }) => introduces)).toEqual([recipe.goalCorners[0].point]);
    expect(recipe.ruleIds).toContain(transfer);
    expect(radEq(boundaryAreaSq(result), parseExact(areaSquared))).toBe(true);
  });

  it('selects the translated boundary and the median altitude in the complete area proof', () => {
    const result = solveSection({ ...sectionInput('1/2'), chapter: 'polyhedra' }, 'section');
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const rules = result.proof.applications.map(({ rule }) => rule);
    expect(rules).toContain('parallel.midpoint-transfer');
    expect(rules).toContain('section.parallelogram');
    expect(rules).toContain('area.right-triangle');
    expect(rules).not.toContain('metric.pythagoras-converse');
    expect(rules.some((rule) => rule === 'metric.isosceles-altitude' || rule === 'regular.side-altitude')).toBe(true);
    expect(result.proof.applications.flatMap(({ introduces }) => introduces)).toHaveLength(1);
    expect(radEq(result.squaredArea, parseExact('267'))).toBe(true);
    expect(result.derivation.gaps).toEqual([]);
  }, 60_000);
});
