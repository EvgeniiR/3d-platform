import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/scene';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { LIBRARY, loadLibraryTask } from './library';

describe('authored task collection', () => {
  it('keeps stable unique identifiers', () => {
    const ids = LIBRARY.map((task) => task.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LIBRARY.length).toBeGreaterThanOrEqual(15);
  });

  it.each(LIBRARY.flatMap((task) => (task.methods ?? ['coordinate'] as const).map((method) => [`${task.id} / ${method}`, task, method] as const)))('solves the independent fixture: %s', (_id, task, method) => {
    const loaded = loadLibraryTask(task);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    const resolved = resolveScene(loaded.loaded.scene);
    expect(resolved.errors).toEqual([]);

    const geometry = computeFigure(loaded.loaded.scene, resolved);
    const points = toSolvePoints(geometry);
    const { slots, missing } = slotsToPoints(loaded.loaded.slots, points);
    const bodyIds = new Set(loaded.loaded.scene.bodies.map((body) => body.id));
    expect(missing.filter((id) => !bodyIds.has(id))).toEqual([]);

    const spec = getTaskSpec(task.kind);
    const targets: Record<string, string> = {};
    for (const slot of spec.slots) {
      // Слот выбора тела заполнять нечем: точек он не хранит, а без значения означает
      // сам многогранник — именно то, что и сечёт всякая задача задачника.
      if (slot.target) {
        const value = loaded.loaded.slots[slot.key]?.[0];
        if (value) targets[task.kind] = value;
        continue;
      }
      expect(slots[slot.key]?.length ?? 0).toBe(slot.count);
    }

    const result = solve(task.kind, {
      slots,
      scene: loaded.loaded.scene,
      method,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
      targets,
      bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
        ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
        : []),
    });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    expect(result.solution.steps.length).toBeGreaterThanOrEqual(2);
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
