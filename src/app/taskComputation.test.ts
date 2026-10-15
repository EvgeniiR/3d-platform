import { describe, expect, it, vi } from 'vitest';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { getMethodOptions } from '../solve/methods';
import { solve } from '../solve/solvers';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { questionScene } from './questionScene';
import { createTaskComputationCache } from './taskComputation';
import { slotIds, type SlotValue, type SolveInput } from '../solve/types';

function fixture() {
  const task = LIBRARY.find((item) => item.title === 'Куб: угол между AB₁ и BC₁')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { ...loaded.loaded, kind: task.kind };
}
function input(scene: Scene, slots: Record<string, SlotValue>): SolveInput {
  const figure = computeFigure(scene, resolveScene(scene));
  const points = toSolvePoints(figure);
  return {
    scene,
    allPoints: points,
    faces: figure.faces.map((face) => face.positions),
    slots: Object.fromEntries(
      Object.entries(slots).map(([key, ids]) => [key, slotIds(ids).flatMap((id) => points.filter((point) => point.id === id))]),
    ),
  };
}

describe('semantic task computation caching', () => {
  it('does not rebuild proofs for styling, visibility, title, or sketch frames', () => {
    const task = fixture();
    const cache = createTaskComputationCache();
    const compute = vi.fn(() => getMethodOptions(task.kind, input(task.scene, task.slots)));
    const expected = cache.methods(questionScene(task.scene), compute, false);
    expect(expected.find((option) => option.method === 'synthetic')?.available).toBe(true);
    for (let frame = 0; frame < 120; frame++) {
      const styled: Scene = {
        ...task.scene,
        title: `Lesson ${frame}`,
        points: task.scene.points.map((point) => ({ ...point, hidden: true })),
        segments: task.scene.segments.map((segment) => ({ ...segment, hidden: true, bold: frame % 2 === 0 })),
        sketch: { ...task.scene.sketch, points: [{ id: 'ink', x: frame, y: frame, name: 'M' }] },
      };
      expect(cache.methods(questionScene(styled), compute, false)).toBe(expected);
    }
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('freezes availability through a pointer sweep and validates the committed geometry', () => {
    const task = fixture();
    const cache = createTaskComputationCache();
    let current = task.scene;
    const compute = vi.fn(() => getMethodOptions(task.kind, input(current, task.slots)));
    const before = cache.methods(questionScene(current), compute, false);
    for (let frame = 1; frame <= 80; frame++) {
      current = {
        ...task.scene,
        points: task.scene.points.map((point) =>
          point.id === 'A' ? { ...point, def: { kind: 'coords', x: `${frame}/100`, y: '0', z: '0' } } : point,
        ),
      };
      expect(cache.methods(questionScene(current), compute, true)).toBe(before);
    }
    expect(compute).toHaveBeenCalledTimes(1);
    const after = cache.methods(questionScene(current), compute, false);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(after.find((option) => option.method === 'synthetic')?.available).toBe(false);
    expect(after.find((option) => option.method === 'coordinate')?.available).toBe(true);
  });

  it('keys names, provenance, definitions, and targets as mathematical inputs', () => {
    const { scene } = fixture();
    const key = questionScene(scene);
    const variants: Scene[] = [
      { ...scene, template: null },
      { ...scene, template: { ...scene.template!, params: { ...scene.template!.params, a: '5' } } },
      { ...scene, points: scene.points.map((point, index) => (index === 0 ? { ...point, name: 'X' } : point)) },
      { ...scene, points: scene.points.map((point, index) => (index === 0 ? { ...point, role: 'aux' } : point)) },
      {
        ...scene,
        points: scene.points.map((point, index) => (index === 0 ? { ...point, def: { kind: 'coords', x: '1', y: '2', z: '3' } } : point)),
      },
      { ...scene, circles: [{ id: 'circle', kind: 'face-incircle', refs: ['A', 'B', 'C'] }] },
      { ...scene, bodies: [{ id: 'body', kind: 'sphere', center: 'A', radius: { kind: 'expr', value: '2' } }] },
    ];
    for (const changed of variants) expect(questionScene(changed)).not.toBe(key);
  });

  it('rebuilds a cached question and proof when a point is renamed', () => {
    const task = fixture();
    const cache = createTaskComputationCache();
    const before = cache.explanation(questionScene(task.scene), () => solve(task.kind, input(task.scene, task.slots)), true, false);
    const renamed: Scene = {
      ...task.scene,
      points: task.scene.points.map((point) => (point.id === 'A' ? { ...point, name: 'X' } : point)),
    };
    const after = cache.explanation(questionScene(renamed), () => solve(task.kind, input(renamed, task.slots)), true, false);
    expect(before?.ok && after?.ok).toBe(true);
    if (!before?.ok || !after?.ok) throw new Error('Expected complete explanations');
    expect(after.solution.question).not.toBe(before.solution.question);
    expect(after.solution.question).toContain('X');
    expect(after.solution.answerTex).toEqual(before.solution.answerTex);
  });

  it('hides intermediate drag explanations and reuses a cancelled gesture without replaying a proof', () => {
    const task = fixture();
    const cache = createTaskComputationCache();
    const compute = vi.fn(() => solve(task.kind, input(task.scene, task.slots)));
    const before = cache.explanation('exact-task-coordinate-plain', compute, true, false);
    expect(before?.ok).toBe(true);
    for (let frame = 0; frame < 80; frame++) expect(cache.explanation(`drag-${frame}`, compute, true, true)).toBeNull();
    expect(cache.explanation('exact-task-coordinate-plain', compute, true, false)).toBe(before);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(cache.explanation('exact-task-coordinate-plain', compute, false, false)).toBeNull();
    cache.explanation('exact-task-synthetic-plain', compute, true, false);
    cache.explanation('exact-task-synthetic-symbol', compute, true, false);
    expect(compute).toHaveBeenCalledTimes(3);
  });
});
