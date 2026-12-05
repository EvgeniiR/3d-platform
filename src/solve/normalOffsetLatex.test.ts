import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../i18n/locale';
import { addPoint, emptyScene } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));

it.each([false, true])(
  'projects literal coordinates with endpoint and exterior parameters, coordinate template=%s',
  (coordinateTemplate) => {
    setAppLocale('en');
    const withPoint = (scene: ReturnType<typeof emptyScene>, name: string, x: number, y: number, z: number) =>
      addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x: String(x), y: String(y), z: String(z) } });
    const scene = coordinateTemplate ? templateScene('coordinate-system') : emptyScene();
    const p = withPoint(scene, 'P', 1, -1, 2);
    const q = withPoint(p.scene, 'Q', 5, 2, 2);
    for (const t of [-2, 0, 1, 2]) {
      const m = withPoint(q.scene, 'M', 1 + 4 * t + 3, -1 + 3 * t - 4, 2);
      const input = assembleSolveInput({
        scene: m.scene,
        taskKind: 'distance-point-line',
        slots: { point: [m.id], line: [p.id, q.id] },
      });
      const result = solve('distance-point-line', { ...input, method: 'coordinate' });
      if (!result.ok) throw new Error(result.error);
      const projection = result.solution.steps.find((step) => step.id === 'point-line-projection');
      expect(projection?.lines.at(-1)).toMatch(new RegExp(`=${t}$`));
      expect(projection?.note).toContain(t < 0 ? 'beyond P' : t > 1 ? 'beyond Q' : 'setting the dot product');
      expect(projection?.note?.includes('beyond')).toBe(t < 0 || t > 1);
      expect(projection?.defines).toBe(t === 0 || t === 1 ? undefined : 'H');
      expect(projection?.cues).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ kind: 'point', label: t === 0 ? 'P' : t === 1 ? 'Q' : 'H' }),
          expect.objectContaining({ kind: 'angle' }),
        ]),
      );
      expect(result.solution.steps.at(-1)?.view?.trueShape).toBe(true);
      expect(result.solution.answerTex).toBe('d = 5');
    }
  },
);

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
