import { expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

it('reads the checked bases and parts of a crossed diagonal as lengths in a section ratio', () => {
  for (const [share, method, reverse, answer, baseRatio, inverse] of [
    ['1/3', 'synthetic', false, '3:1', '\\dfrac{1}{3}', '3'],
    ['2/3', 'traces', true, '2:3', '\\dfrac{2}{3}', '\\dfrac{3}{2}'],
  ] as const) {
    const scene = addPoint(templateScene('box', { a: '2', b: '3', c: '5' }), {
      name: 'U',
      role: 'aux',
      def: { kind: 'on-line', a: 'C', b: 'D', t: share },
    }).scene;
    const taskKind = 'segment-plane-ratio';
    const input = assembleSolveInput({
      scene,
      taskKind,
      slots: {
        plane: { form: 'parallel-line', refs: reverse ? ['U', 'C1', 'D1', 'B'] : ['C1', 'U', 'B', 'D1'] },
        from: [reverse ? 'C' : 'B'],
        to: [reverse ? 'B' : 'C'],
      },
    });
    const outcome = solve(taskKind, { ...input, method });
    if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof')
      throw Error(`Expected a checked section ratio (${method}): ${JSON.stringify(outcome.search)}`);
    expect(outcome.solution.answerTex.endsWith(`= ${answer}`)).toBe(true);
    expect(outcome.diagnostics.derivation?.gaps).toEqual([]);
    const step = outcome.solution.steps.find(({ lines }) =>
      lines.some((line) => line.includes('\\dfrac{CU}{D_{1}C_{1}}') || line.includes('\\dfrac{D_{1}C_{1}}{CU}')),
    );
    const lines = step?.lines ?? [];
    expect(lines.some((line) => line.startsWith('\\triangle') && line.includes('\\sim'))).toBe(true);
    expect(lines.some((line) => line.endsWith(`=${baseRatio}`) || line.endsWith(`=${inverse}`))).toBe(true);
    expect(lines.join(' ')).not.toContain('\\overrightarrow');
  }
});
