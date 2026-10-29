import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../i18n/locale';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

it.each([
  { edge: '4', names: ['N', 'M', 'F', 'M1'], typed: false, opposite: false },
  { edge: '3/2', names: ['P', 'Q', 'R', 'T'], typed: false, opposite: true },
  { edge: '3/2', names: ['U', 'V', 'W', 'X'], typed: true, opposite: false },
])('preserves normal-lift LaTeX for edge $edge, typed=$typed, opposite=$opposite', ({ edge, names, typed, opposite }) => {
  let scene = templateScene('cube', { a: edge });
  const center = addPoint(scene, {
    name: names[0],
    role: 'aux',
    def: { kind: 'face-center', refs: ['A', 'A1', 'B1', 'B'], definition: 'parallelogram-diagonals' },
  });
  scene = center.scene;
  const midpoint = addPoint(scene, { name: names[1], role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
  scene = midpoint.scene;
  const toward = addPoint(scene, { name: names[2], role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
  scene = toward.scene;
  const lifted = addPoint(scene, {
    name: names[3],
    role: 'aux',
    def: {
      kind: 'normal-offset',
      point: center.id,
      refs: ['A', midpoint.id, center.id],
      toward: toward.id,
      length: typed ? { kind: 'expr', value: '3/4' } : { kind: 'to-point', from: 'A', to: midpoint.id },
      ...(opposite ? { opposite: true as const } : {}),
    },
  });
  const input = assembleSolveInput({
    scene: lifted.scene,
    taskKind: 'distance-point-line',
    slots: { point: [lifted.id], line: ['B1', 'C1'] },
  });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const result = solve('distance-point-line', { ...input, method: 'coordinate' });
    if (!result.ok) throw new Error(result.error);
    if (edge === '4') expect(result.solution.answerTex).toMatch(/^d = 2\\sqrt\{2\}(?: |$)/);
    const step = result.solution.steps.find((candidate) => candidate.id === `derive-${lifted.id}`);
    expect(step).toBeDefined();
    const lines = step!.lines;
    expect(lines[0]).toContain('\\quad h^2=');
    if (!typed) expect(lines[0]).toContain('\\overrightarrow{');
    expect(lines[1]).toContain('\\dfrac{h}{|\\vec n|}');
    expect(lines[1]).toContain('\\sqrt{\\dfrac{h^2}{|\\vec n|^2}}');
    expect(lines[2]).toContain('\\vec n\\cdot\\overrightarrow{');
    expect(lines[3]).toContain('k\\vec n=');
    for (const line of result.solution.steps.flatMap((candidate) => candidate.lines)) {
      expect(line).not.toMatch(/[\u0000-\u001f\u007f]/);
      expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    }
  }
});
