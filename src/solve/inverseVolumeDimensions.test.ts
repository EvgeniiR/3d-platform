import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { radToPlain } from '../math/format';
import { computeFigure } from '../model/figure';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { checkedFigureSource } from './rules/figureSources';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));
describe('public inverse-volume length explanations', () => {
  it('normalizes a cubic volume coefficient before using it with the shared linear scale', () => {
    const scene = templateScene('cube', { volumeUnknown: 'a', volume: '27' });
    for (const scale of [SYMBOL_SCALE, unitScale('cm')]) {
      const output = solve('segment-length', {
        ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'B'] } }),
        method: 'coordinate',
        scale,
      });
      expect(output.ok).toBe(true);
      if (!output.ok) throw Error(output.error);
      const step = output.solution.steps.find((step) => step.id === 'template-inverse-volume')!;
      if (scale.kind === 'symbol') {
        expect(step.lines[0]).toBe('V_0=\\dfrac{V}{a^3}=27');
        expect(step.lines.some((line) => line.startsWith('V_0=k'))).toBe(true);
        expect(output.solution.answerTex).toContain('a');
      } else {
        expect(step.lines.some((line) => line.startsWith('V='))).toBe(true);
        expect(output.solution.answerTex).toContain('\\text{см}');
      }
      expect(step.lines.join(' ')).toContain('\\ell');
      step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
    }
  });
  it('derives the missing dimension from the stated volume before placing coordinate vertices', () => {
    for (const [id, unknown, segment, params] of [
      ['cube', 'a', ['A', 'B'], { a: '3' }],
      ['box', 'c', ['A', 'A1'], { a: '2', b: '3', c: '4' }],
      ['prism', 'a', ['A', 'B'], { n: '6', a: '2', h: '3' }],
      ['prism', 'h', ['A', 'A1'], { n: '3', a: '2', h: '3' }],
      ['pyramid', 'a', ['A', 'B'], { n: '4', a: '3', h: '4' }],
      ['pyramid', 'h', ['S', 'O'], { n: '4', a: '3', h: '4', origin: 'center' }],
      ['tetrahedron', 'a', ['A', 'B'], { a: '3' }],
      ['octahedron', 'a', ['A', 'B'], { a: '3' }],
      ['trapezoid-prism', 'a', ['A', 'B'], { a: '6', b: '2', k: '3', h: '5' }],
      ['trapezoid-prism', 'h', ['A', 'A1'], { a: '6', b: '2', k: '3', h: '5' }],
      ['general-prism', 'a', ['A', 'B'], { a: '3', b: '4', h: '5', angle: '45', foot: 'mid-BC' }],
      ['general-triangular-pyramid', 'h', ['S', 'A'], { a: '3', b: '4', h: '5', angle: '60', foot: 'A' }],
    ] as const) {
      const direct = templateScene(id, { ...params }),
        resolved = resolveScene(direct),
        volume = measuresOfPolyhedron(computeFigure(direct, resolved).faces.map((face) => face.positions))!.volume,
        built = sceneFromTemplate(id, {
          ...direct.template!.params,
          volumeUnknown: unknown,
          volume: radToPlain(volume),
          [unknown]: 'invalid inactive dimension',
        });
      if (!built.ok) throw Error(built.error);
      if ((segment as readonly string[]).includes('O')) {
        direct.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
        built.scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
      }
      expect(checkedFigureSource(built.scene)).toBeNull();
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const input = {
            ...assembleSolveInput({ scene: built.scene, taskKind: 'segment-length', slots: { segment: [...segment] } }),
            method: 'coordinate' as const,
          },
          output = solve('segment-length', input),
          baseline = solve('segment-length', {
            ...assembleSolveInput({ scene: direct, taskKind: 'segment-length', slots: { segment: [...segment] } }),
            method: 'coordinate',
          });
        expect(output.ok, `${id}/${unknown}/${locale}: ${!output.ok ? output.error : ''}`).toBe(true);
        if (!output.ok || !baseline.ok) throw Error('Missing coordinate length answer');
        expect(output.solution.answerTex).toBe(baseline.solution.answerTex);
        const inverse = output.solution.steps.findIndex((step) => step.id === 'template-inverse-volume');
        expect(inverse, `${id}/${unknown}`).toBeGreaterThanOrEqual(0);
        const vertexCoordinates = output.solution.steps.findIndex((step) => step.id === 'coordinate-base' || step.id === 'coordinate-box');
        if (vertexCoordinates >= 0) expect(inverse).toBeLessThan(vertexCoordinates);
        const step = output.solution.steps[inverse];
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.length).toBeLessThanOrEqual(9);
        step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
      }
    }
  });
});
