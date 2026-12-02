import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { prepareOrdinarySection as prepareSection } from './ordinary';
import { sectionBase } from './prepare.testSupport';
import { checkedSectionBoundary } from './boundary.testSupport';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { solveSection } from './solve';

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
        const prepared = prepareSection(original, 'section');
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') throw Error(prepared.reason);
        const { recipe } = checkedSectionBoundary(original);
        expect(recipe.goalCorners).toHaveLength(1);
        expect(Object.keys(recipe.auxiliaries)).toHaveLength(1);
        expect(recipe.cycle).toHaveLength(4);
        // One parallel for the constructed corner and one join for each of the four sides of the boundary.
        expect(recipe.traceEvents).toHaveLength(5);
        expect(recipe.traceEvents.filter((e) => e.kind === 'join')).toHaveLength(4);
        expect(recipe.traceEvents.filter((e) => e.kind === 'parallel')).toHaveLength(1);
        expect(recipe.ruleIds).toContain('section.thales');
        expect(recipe.ruleIds).toContain('incidence.noncollinear');
        expect(recipe.demands.length).toBeLessThanOrEqual(240);
        expect(stableKey(base)).toBe(before);
      }
  });
  it('identifies an endpoint share with the native vertex, and rejects exterior topology without inventing a boundary point', () => {
    // K = S at share 0 gives the lateral face ABS (2*sqrt 13); K = C at share 1 gives the base ABCD (16).
    for (const [t, squared] of [
      ['0', '52'],
      ['1', '256'],
    ] as const) {
      const solved = solveSection(pyramid(t), 'section');
      expect(solved.status, t).toBe('proved');
      if (solved.status !== 'proved' || solved.kind !== 'section') throw Error(`Expected a face at share ${t}`);
      expect(radEq(solved.squaredArea, parseExact(squared)), t).toBe(true);
      expect(solved.derivation.gaps).toEqual([]);
      expect(
        replay(solved.snapshot, solved.candidate, solved.store, SECTION_RULES, { auxiliaries: 8, goalCorners: 3 }, SECTION_AUTHORITY, {
          context: solved.proof.context,
          goalPolicy: sectionGoalPolicy(solved.snapshot, solved.proof.context),
        }).ok,
        t,
      ).toBe(true);
    }
    for (const t of ['-1/3', '4/3']) expect(prepareSection(pyramid(t), 'section').status).not.toBe('ready');
    expect(prepareSection({ ...pyramid('1/2'), method: 'volume' }, 'section').status).toBe('outside-framework');
  });
});
