import { renderToString } from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE } from '../math/dimension';
import { v3int } from '../math/vec3';
import { aux } from '../model/polyhedra.testSupport';
import { resolveScene } from '../model/resolveScene';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { coordinateTetrahedronFraction } from './coordinateTetrahedronFractions';
import { solve } from './solvers';
import { NOTE_BUDGET, type SolveInput } from './types';

const prism = 'supplement1-parallelepiped-tetrahedron-volume';
const centroids = 'supplement1-tetrahedron-face-centres-volume';
const taskInput = (id: string): SolveInput => ({ ...libraryInput(findLibraryTask(id)!).input, method: 'coordinate' });
afterEach(() => setAppLocale('ru'));

describe('source-bound tetrahedron volume fractions', () => {
  it.each([
    [prism, 'alternating-corner-fraction', '\\dfrac13', '10\\sqrt{3}'],
    [centroids, 'centroid-volume-fraction', '\\dfrac1{27}', '\\dfrac{4}{3}'],
  ])('publishes the exact fraction and scaled volume for %s in both languages', (id, stage, fraction, answer) => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const input = taskInput(id);
      const solved = solve('tetrahedron-volume', input);
      if (!solved.ok) throw Error(solved.error);
      expect(solved.solution.answerTex).toContain(answer);
      expect(solved.solution.steps.find(({ id }) => id === stage)?.lines.join('')).toContain(fraction);
      if (id === prism) expect(solved.solution.steps.find(({ id }) => id === stage)?.lines[0]).toContain('=-1-1=-2');
      expect(solved.solution.steps).toHaveLength(4);
      for (const step of solved.solution.steps) {
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.title + step.note).not.toMatch(/[\u0400-\u04ff]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
      }
      const scaled = solve('tetrahedron-volume', { ...input, scale: SYMBOL_SCALE });
      expect(scaled.ok && scaled.solution.answerTex).toContain('a^{3}');
    }
  });

  it('accepts the opposite parity class in any order and leaves neighbouring tetrahedra to the ordinary determinant', () => {
    const input = taskInput(prism);
    const pick = (...ids: string[]) => ids.map((id) => input.allPoints!.find((point) => point.id === id)!);
    const opposite = solve('tetrahedron-volume', { ...input, slots: { tetra: pick('C1', 'B', 'A1', 'D') } });
    expect(opposite.ok && opposite.solution.steps.some(({ id }) => id === 'alternating-corner-fraction')).toBe(true);
    const neighbouring = solve('tetrahedron-volume', { ...input, slots: { tetra: pick('B', 'A', 'A1', 'D') } });
    expect(neighbouring.ok && neighbouring.solution.steps.some(({ id }) => id === 'triple-product')).toBe(true);
  });

  it.each([
    ['K', 'L', '2', '3', 'L', '8', '15'],
    ['L', 'K', '3', '2', 'L', '8', '15'],
    ['M', 'K', '1', '2', 'K', '4', '9'],
  ])('uses a division along a source-centroid edge in either orientation (%s, %s)', (a, b, m, n, replaced, x, y) => {
    const input = taskInput(centroids);
    const scene = aux(input.scene!, 'P', { kind: 'ratio', a, b, m, n });
    const position = resolveScene(scene).byId.get('P')?.position;
    if (!position) throw Error('The division point did not resolve');
    const point = { id: 'P', name: 'P', position };
    const solved = solve('tetrahedron-volume', {
      ...input,
      scene,
      allPoints: [...input.allPoints!, point],
      slots: { tetra: input.slots.tetra.map((selected) => (selected.id === replaced ? point : selected)) },
    });
    if (!solved.ok) throw Error(solved.error);
    expect(solved.solution.answerTex).toContain(`\\dfrac{${x}}{${y}}`);
    expect(solved.solution.steps.map(({ id }) => id)).toEqual([
      'centroid-edge-vectors',
      'centroid-volume-fraction',
      'source-volume',
      'volume',
    ]);
    const fraction = solved.solution.steps[1];
    expect(fraction.cues.some((cue) => cue.kind === 'vector' && cue.label === (replaced === 'K' ? 'MP' : 'KP'))).toBe(true);
    for (const line of fraction.lines) expect(() => renderToString(line, { throwOnError: true, strict: 'error' })).not.toThrow();
  });

  it('uses the current names and refuses an authored coordinate in place of a centroid', () => {
    const input = taskInput(centroids);
    const renamed = (point: SolveInput['slots'][string][number]) => (point.id === 'K' ? { ...point, name: 'P' } : point);
    const scene = structuredClone(input.scene!);
    scene.points.find(({ id }) => id === 'K')!.name = 'P';
    const renamedInput = {
      ...input,
      scene,
      allPoints: input.allPoints!.map(renamed),
      slots: { tetra: input.slots.tetra.map(renamed).reverse() },
    };
    const solved = coordinateTetrahedronFraction(renamedInput);
    expect(solved?.ok && solved.solution.steps[0].lines.join(' ')).toContain('P=\\dfrac');
    expect(solved?.ok && solved.solution.steps[0].cues.some((cue) => cue.kind === 'point' && cue.label === 'P')).toBe(true);
    const stale = {
      ...renamedInput,
      slots: { tetra: renamedInput.slots.tetra.map((point) => (point.id === 'K' ? { ...point, position: v3int(1, 1, 1) } : point)) },
    };
    expect(coordinateTetrahedronFraction(stale)).toBeNull();
    scene.points.find(({ id }) => id === 'K')!.def = { kind: 'coords', x: '2', y: '4/3', z: '3' };
    expect(coordinateTetrahedronFraction(renamedInput)).toBeNull();
  });
});
