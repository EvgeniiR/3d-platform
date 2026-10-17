import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { prepareSection } from './prepare';
import { sectionBase } from './prepare.testSupport';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';

function pyramid(t: string, reverse = false, turn = 0) {
  let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
  const vertices = ['A', 'B', 'C', 'D'],
    [a, b, c] = [0, 1, 2].map((i) => vertices[(i + turn) % 4]);
  scene = addPoint(scene, {
    name: 'K',
    role: 'aux',
    def: { kind: 'on-line', a: reverse ? c : 'S', b: reverse ? 'S' : c, t: reverse ? `1-(${t})` : t },
  }).scene;
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: reverse ? ['K', b, a] : [a, b, 'K'] } }),
    chapter: 'polyhedra' as const,
  };
}
describe('finite parallel-face corner inventories', () => {
  it('keeps one genuine meet and no ordinary point across strict shares and native relabellings', () => {
    for (const t of ['1/4', '1/2', '2/3'])
      for (const turn of [0, 1, 2, 3]) {
        const original = pyramid(t, turn % 2 === 1, turn),
          base = sectionBase(original),
          before = stableKey(base);
        const prepared = prepareSection(original, 'section', parallelFaceSectionCorners);
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        const { recipe } = prepared.plans[0];
        expect(recipe.goalCorners).toHaveLength(1);
        expect(Object.keys(recipe.auxiliaries)).toHaveLength(1);
        expect(recipe.cycle).toHaveLength(4);
        expect(recipe.traceEvents).toHaveLength(4);
        expect(recipe.traceEvents.filter((e) => e.kind === 'parallel')).toHaveLength(1);
        expect(recipe.ruleIds).toContain('section.thales');
        expect(recipe.ruleIds).toContain('incidence.noncollinear-plane');
        expect(recipe.demands.length).toBeLessThanOrEqual(240);
        expect(stableKey(base)).toBe(before);
      }
  });
  it('rejects endpoint and exterior topology without inventing a boundary point', () => {
    for (const t of ['0', '1', '-1/3', '4/3'])
      expect(prepareSection(pyramid(t), 'section', parallelFaceSectionCorners).status).not.toBe('ready');
    const base = sectionBase(pyramid('1/2')),
      context = { chapter: 'polyhedra', method: 'volume', allowBeyondSyllabus: false } as const;
    expect(parallelFaceSectionCorners({ base, context, question: base.section! })).toEqual([]);
  });
});
