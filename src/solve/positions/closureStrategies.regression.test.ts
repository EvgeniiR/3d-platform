import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { preparePosition } from './prepare';
import { POSITION_ADAPTER_RULES } from './registry';
import { solvePosition } from './solve';

function skew(t = '1/2', reverse = false) {
  const scene = templateScene('tetrahedron', { a: 'sqrt(2)' });
  scene.points.push(
    { id: 'N', name: 'TeacherN', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'D', t } },
    { id: 'M', name: 'TeacherM', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '2', n: '1' } },
  );
  return assembleSolveInput({ scene, slots: reverse ? { l1: ['M', 'D'], l2: ['N', 'A'] } : { l1: ['A', 'N'], l2: ['D', 'M'] } });
}

describe('finite P1 position recipes before search', () => {
  it('matches equal signed pyramid shares and opposite base edges with actual reversed source definitions', () => {
    for (const [t, reversedT] of [
      ['1/3', '2/3'],
      ['2', '-1'],
      ['-1', '2'],
    ])
      for (let at = 0; at < 4; at++)
        for (const exchange of [false, true]) {
          const scene = templateScene('pyramid', { n: '4', a: 'sqrt(2)', h: '7/3' }),
            cycle = ['A', 'B', 'C', 'D'],
            a = cycle[at],
            b = cycle[(at + 1) % 4],
            opposite = [cycle[(at + 2) % 4], cycle[(at + 3) % 4]];
          scene.points.push(
            { id: 'M', name: 'TeacherM', role: 'aux', def: { kind: 'on-line', a: 'S', b: a, t } },
            { id: 'N', name: 'TeacherN', role: 'aux', def: { kind: 'on-line', a: b, b: 'S', t: reversedT } },
          );
          const task = preparePosition(
            'prove-lines-parallel',
            assembleSolveInput({ scene, slots: exchange ? { l1: opposite.reverse(), l2: ['N', 'M'] } : { l1: ['M', 'N'], l2: opposite } }),
          );
          expect(task.status).toBe('ready');
          if (task.status !== 'ready') throw new Error(task.status);
          const { recipe, snapshot } = task.plans[0];
          expect(recipe.id).toBe('position.division-parallel');
          expect(recipe.auxiliaries).toEqual({});
          expect(recipe.ruleIds).toEqual(
            expect.arrayContaining([
              'section.thales-converse',
              'regular.parallel-chords',
              'parallel.transitive',
              'position.division-outside',
            ]),
          );
          expect(snapshot.sources['definition.N'].claim).toMatchObject({ kind: 'division', point: 'N', a: b, b: 'S' });
        }
    for (const t of ['1', '2/3']) {
      const scene = templateScene('pyramid', { n: '4', a: '6', h: '5' });
      scene.points.push(
        { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t } },
        { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'B', t: t === '1' ? '1' : '1/2' } },
      );
      const input = assembleSolveInput({ scene, slots: { l1: ['M', 'N'], l2: ['C', 'D'] } });
      if (t === '2/3') {
        // MN is not parallel to CD: no recipe applies.
        expect(preparePosition('prove-lines-parallel', input).status).toBe('outside-framework');
        continue;
      }
      // Share 1 puts M, N on the base vertices A, B: the native division recipe does not apply to this endpoint
      // identity, and only the goal-driven position proof serves AB parallel to CD.
      const task = preparePosition('prove-lines-parallel', input);
      if (task.status !== 'ready') throw new Error(task.status);
      expect(task.plans.every((plan) => plan.recipe.id.startsWith('goal.position.'))).toBe(true);
      const outcome = solvePosition('prove-lines-parallel', input, { rules: POSITION_ADAPTER_RULES });
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw new Error(outcome.status);
      expect(outcome.solution.answerTex).toBe('MN\\parallel CD');
    }
  });
  it('keeps authored signed division witnesses and endpoint roles in the skew orbit', () => {
    for (const t of ['1/3', '2', '0'])
      for (const reverse of [false, true]) {
        const task = preparePosition('prove-lines-skew', skew(t, reverse));
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw new Error(task.status);
        expect(task.plans[0].recipe.id).toBe('position.division-skew');
        expect(task.plans[0].recipe.auxiliaries).toEqual({});
        expect(task.plans[0].snapshot.sources['definition.N'].origin).toEqual({ kind: 'point-definition', point: 'N' });
        expect(task.plans[0].snapshot.points.N.name).toBe('TeacherN');
        expect(task.plans[0].recipe.ruleIds).toContain('section.noncollinear-transfer');
        expect(task.plans[0].recipe.ruleIds).toContain('position.native-outside');
      }
    expect(preparePosition('prove-lines-skew', skew('1'))).toEqual({ status: 'outside-framework', reason: 'configuration' });
  });
  it('uses one midpoint for native box and prism crossing diagonals, without an intersection oracle', () => {
    for (const [shape, params, l1, l2] of [
      ['box', { a: '2/3', b: '7', c: 'sqrt(2)' }, ['A', 'C1'], ['B', 'D1']],
      ['prism', { n: '3', a: '5', h: '1/3' }, ['A', 'B1'], ['A1', 'B']],
    ] as const)
      for (const reverse of [false, true]) {
        const scene = templateScene(shape, params),
          task = preparePosition(
            'lines-position',
            assembleSolveInput({ scene, slots: reverse ? { l1: [...l2].reverse(), l2: [...l1].reverse() } : { l1: [...l1], l2: [...l2] } }),
          );
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw new Error(task.status);
        const { recipe } = task.plans[0];
        expect(recipe.id).toBe('position.crossing-diagonals');
        expect(Object.values(recipe.auxiliaries)).toHaveLength(1);
        expect(Object.values(recipe.auxiliaries)[0].definition.kind).toBe('midpoint');
        expect(recipe.ruleIds).toContain('section.diagonal-midpoints');
        expect(recipe.ruleIds).not.toContain('construction.line-intersection');
      }
  });
});
