import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { LIBRARY, loadLibraryTask } from './library';

describe('задачник', () => {
  it('содержит задачи с уникальными идентификаторами', () => {
    const ids = LIBRARY.map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(15);
  });

  it.each(LIBRARY.map((task) => [task.id, task] as const))('решается: %s', (_id, task) => {
    const loaded = loadLibraryTask(task);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const resolved = resolveScene(loaded.loaded.scene);
    expect(resolved.errors).toEqual([]);

    const geometry = computeFigure(loaded.loaded.scene, resolved);
    const points = toSolvePoints(geometry);
    const { slots, missing } = slotsToPoints(loaded.loaded.slots, points);
    expect(missing).toEqual([]);

    const spec = getTaskSpec(task.kind);
    for (const slot of spec.slots) {
      // Слот выбора тела заполнять нечем: точек он не хранит, а без значения означает
      // сам многогранник — именно то, что и сечёт всякая задача задачника.
      if (slot.target) continue;
      expect(slots[slot.key]?.length ?? 0).toBe(slot.count);
    }

    const result = solve(task.kind, {
      slots,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
    });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    expect(result.solution.steps.length).toBeGreaterThanOrEqual(3);
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeGreaterThan(0);
      // В формулах не должно быть кириллицы: шрифты KaTeX её не содержат.
      for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(result.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);

    if (task.expected) {
      expect(result.solution.answerTex).toBe(task.expected);
    }
  });
});
