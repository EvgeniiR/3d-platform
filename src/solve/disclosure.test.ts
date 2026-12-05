import { describe, expect, it } from 'vitest';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { parseExact } from '../math/parse';
import { LIBRARY } from '../tasks/library';
import { solve } from './solvers';
import { type Pt, type TaskKind } from './types';

const point = (name: string, x: string, y: string, z = '0'): Pt => ({
  id: name,
  name,
  position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) },
});
const a = point('A', '0', '0'),
  b = point('B', '4', '0'),
  c = point('C', '4', '4'),
  d = point('D', '0', '4'),
  m = point('M', '2', '0');
describe('solution conclusions follow step disclosure', () => {
  it.each([
    ['distance-point-plane', { point: [d], plane: [a, b, c] }, 'расстояние равно нулю'],
    ['distance-skew-lines', { l1: [a, c], l2: [b, d] }, 'пересекаются'],
    ['triangle-area', { tri: [a, m, b] }, 'одной прямой'],
    ['tetrahedron-volume', { tetra: [a, b, c, d] }, 'одной плоскости'],
    // The plane y = z passes through the start of the segment: the length is zero, and the step says so.
    ['segment-plane-length', { plane: [a, b, point('H', '0', '1', '1')], from: [a], to: [point('E', '0', '0', '4')] }, 'длина равна нулю'],
  ] as [TaskKind, Record<string, Pt[]>, string][])('keeps the zero-result conclusion for %s in its proof', (kind, slots, conclusion) => {
    const result = solve(kind, { slots });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.warnings).toEqual([]);
    expect(result.solution.steps.map((step) => step.note).join(' ')).toContain(conclusion);
    expect(result.solution.answerTex).toMatch(/= 0$/);
  });
  it.each([
    ['parallel', { l1: [a, b], l2: [d, c] }, 'parallel-or-same', 'параллельны и различны'],
    ['coincident', { l1: [a, b], l2: [a, m] }, 'parallel-or-same', 'совпадают'],
    ['skew', { l1: [a, b], l2: [c, point('C1', '4', '4', '4')] }, 'mixed-product', 'скрещиваются'],
  ] as [string, Record<string, Pt[]>, string, string][])(
    'keeps the %s conclusion of two lines in a revealed step and out of the warnings',
    (_name, slots, stepId, conclusion) => {
      const result = solve('lines-position', { slots });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.solution.warnings).toEqual([]);
      expect(result.solution.steps.find(({ id }) => id === stepId)?.note).toContain(conclusion);
    },
  );
  it('reveals the unique common point in the line intersection step', () => {
    const result = solve('lines-position', { slots: { l1: [a, c], l2: [b, d] } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.warnings).toEqual([]);
    const meeting = result.solution.steps.find(({ id }) => id === 'meeting-point');
    expect(meeting?.note).toContain('K — их единственная общая точка');
    const coordinates = '\\left(2;\\ 2;\\ 0\\right)';
    expect(meeting?.lines.slice(-2)).toEqual([expect.stringContaining(coordinates), expect.stringContaining(coordinates)]);
    expect(meeting?.cues).toContainEqual({
      kind: 'point',
      at: point('K', '2', '2').position,
      label: 'K',
      color: 'result',
    });
  });
  it.each([
    ['prove-lines-parallel', { l1: [a, b], l2: [d, c] }, 'параллельны'],
    ['prove-lines-skew', { l1: [a, b], l2: [c, point('C1', '4', '4', '4')] }, 'скрещиваются'],
  ] as [TaskKind, Record<string, Pt[]>, string][])(
    'keeps the conclusion of %s in a revealed step and out of the warnings',
    (kind, slots, conclusion) => {
      const result = solve(kind, { slots });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.solution.warnings).toEqual([]);
      expect(result.solution.steps.map((step) => step.note).join(' ')).toContain(conclusion);
    },
  );
  it('keeps catalogue section classifications in revealed construction steps', () => {
    for (const task of LIBRARY.filter((task) => task.kind === 'section')) {
      const result = solve(task.kind, libraryInput(task).input);
      expect(result.ok, task.id).toBe(true);
      if (!result.ok) continue;
      expect(result.solution.warnings, task.id).toEqual([]);
      expect(
        result.solution.steps.some((step) => /сечени/i.test(step.title) && step.note),
        task.id,
      ).toBe(true);
    }
  });
});
