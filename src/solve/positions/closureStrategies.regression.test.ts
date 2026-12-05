import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { preparePosition } from './prepare';
import { POSITION_ADAPTER_RULES } from './registry';
import { solvePosition } from './solve';

function skew(t = '1/2', reverse = false, names = ['TeacherN', 'TeacherM']) {
  const scene = templateScene('tetrahedron', { a: 'sqrt(2)' });
  scene.points.push(
    { id: 'N', name: names[0], role: 'aux', def: { kind: 'on-line', a: 'B', b: 'D', t } },
    { id: 'M', name: names[1], role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '2', n: '1' } },
  );
  return assembleSolveInput({ scene, slots: reverse ? { l1: ['M', 'D'], l2: ['N', 'A'] } : { l1: ['A', 'N'], l2: ['D', 'M'] } });
}

describe('source-owned qualitative roles before common search', () => {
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
          expect(task.source.sources['definition.N'].claim).toMatchObject({ kind: 'division', point: 'N', a: b, b: 'S' });
          const outcome = solvePosition(
            'prove-lines-parallel',
            assembleSolveInput({ scene, slots: exchange ? { l1: opposite.reverse(), l2: ['N', 'M'] } : { l1: ['M', 'N'], l2: opposite } }),
            { rules: POSITION_ADAPTER_RULES },
          );
          expect(outcome.status).toBe('proved');
          if (outcome.status !== 'proved') throw new Error(outcome.status);
          expect(outcome.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
          expect(outcome.proof.applications.some((app) => app.rule === 'section.thales-converse')).toBe(true);
          expect(outcome.proof.applications.some((app) => app.rule === 'position.parallel-lines')).toBe(true);
        }
    for (const t of ['1', '2/3']) {
      const scene = templateScene('pyramid', { n: '4', a: '6', h: '5' });
      scene.points.push(
        { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t } },
        { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'B', t: t === '1' ? '1' : '1/2' } },
      );
      const input = assembleSolveInput({ scene, slots: { l1: ['M', 'N'], l2: ['C', 'D'] } });
      if (t === '2/3') {
        // The false strict goal is refused before discovery.
        expect(preparePosition('prove-lines-parallel', input).status).toBe('outside-framework');
        continue;
      }
      // Share 1 keeps the authored endpoint identities and derives their checked carrier incidences.
      const task = preparePosition('prove-lines-parallel', input);
      if (task.status !== 'ready') throw new Error(task.status);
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
        expect(task.source.sources['definition.N'].origin).toEqual({ kind: 'point-definition', point: 'N' });
        expect(task.source.points.N.name).toBe('TeacherN');
        const outcome = solvePosition('prove-lines-skew', skew(t, reverse), { rules: POSITION_ADAPTER_RULES });
        expect(outcome.status).toBe('proved');
        if (outcome.status !== 'proved') throw new Error(outcome.status);
        expect(outcome.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
        expect(outcome.proof.applications.some((app) => app.rule === 'position.native-outside')).toBe(true);
      }
    expect(preparePosition('prove-lines-skew', skew('1'))).toEqual({ status: 'outside-framework', reason: 'configuration' });
  });
  it('explains why non-intersecting lines in the face witness are skew', () => {
    const outcome = solvePosition('prove-lines-skew', skew('1/2', false, ['N', 'M']), { rules: POSITION_ADAPTER_RULES });
    if (outcome.status !== 'proved') throw new Error(outcome.status);
    const note = outcome.solution.steps.map((step) => step.note).join(' ');
    expect(note).toMatch(/N ∉ (?:DM|MD)/);
    expect(note).toMatch(/Параллель к (?:DM|MD) через N тоже лежит в ней/);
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
        const outcome = solvePosition(
          'lines-position',
          assembleSolveInput({ scene, slots: reverse ? { l1: [...l2].reverse(), l2: [...l1].reverse() } : { l1: [...l1], l2: [...l2] } }),
          { rules: POSITION_ADAPTER_RULES },
        );
        expect(outcome.status).toBe('proved');
        if (outcome.status !== 'proved') throw new Error(outcome.status);
        expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(1);
        expect(outcome.proof.applications.some((app) => app.rule === 'construction.midpoint')).toBe(true);
        expect(outcome.proof.applications.some((app) => app.rule === 'section.diagonal-midpoints')).toBe(true);
        expect(outcome.proof.applications.some((app) => app.rule === 'construction.line-intersection')).toBe(false);
      }
  });
});
