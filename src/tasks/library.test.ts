import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { resolvePolyhedra } from '../model/polyhedra';
import { polyhedronSolveInputs } from '../model/polyhedronInputs';
import { resolveScene } from '../model/scene';
import { isClaimKind } from '../solve/claims';
import { solve } from '../solve/solvers';
import { getTaskSpec } from '../solve/types';
import { LIBRARY, libraryStatementText, loadLibraryTask, type LibraryTask } from './library';
import { isPlaneSlotValue, slotIds } from '../solve/types';
import { givenPlanes } from './libraryCorpus.testSupport';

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
    const { slots, planes, missing } = slotsToPoints(loaded.loaded.slots, points);
    const bodyIds = new Set([...loaded.loaded.scene.bodies, ...loaded.loaded.scene.polyhedra].map((object) => object.id));
    expect(missing.filter((id) => !bodyIds.has(id))).toEqual([]);

    const spec = getTaskSpec(task.kind);
    const targets: Record<string, string> = {};
    for (const slot of spec.slots) {
      // There is nothing to fill a body-choice slot with: it stores no points, and without a value it means
      // the polyhedron itself — exactly what every taskbook task cuts.
      if (slot.target) {
        const value = slotIds(loaded.loaded.slots[slot.key])[0];
        if (value) targets[task.kind] = value;
        continue;
      }
      // A plane given by parallelism holds fewer or more points than three: the field reads its own form.
      if (isPlaneSlotValue(loaded.loaded.slots[slot.key])) continue;
      expect(slots[slot.key]?.length ?? 0).toBe(slot.count);
    }

    const result = solve(task.kind, {
      slots,
      planes: givenPlanes(planes),
      scene: loaded.loaded.scene,
      method,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
      targets,
      bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
        ? [{ id: body.id, label: body.kind, geometry: body.geometry }]
        : []),
      polyhedra: polyhedronSolveInputs(loaded.loaded.scene, resolvePolyhedra(loaded.loaded.scene, resolved)),
    });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;

    expect(result.solution.steps.length).toBeGreaterThanOrEqual(2);
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeGreaterThan(0);
      // Formulas must contain no Cyrillic: the KaTeX fonts do not have it.
      for (const line of step.lines) expect(line).not.toMatch(/[А-Яа-яЁё]/);
    }
    expect(result.solution.answerTex).not.toMatch(/[А-Яа-яЁё]/);

    if (task.expected) {
      // A proof's formula is the certificate of the argument that printed it — the vector
      // relation of the coordinate proof, the premises of the criterion of the school one — so
      // `expected` pins the formula of the task's own method, and every method the words.
      if (!isClaimKind(task.kind) || method === (task.method ?? 'coordinate')) expect(result.solution.answerTex).toBe(task.expected);
      expect(result.solution.answerText ?? null).toBe(task.expectedText ?? null);
    }
  });
});

describe('a task-book record with a plane given by parallelism', () => {
  const record = (patch: Partial<LibraryTask> = {}): LibraryTask => ({
    id: 'test-parallel-plane',
    title: 'Пирамида: сечение через K и L параллельно SC',
    statement: 'В пирамиде {figure} постройте сечение плоскостью {field:plane}.',
    template: { id: 'pyramid', params: { n: '3', a: '6', h: '4' } },
    extras: [
      { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'S' } },
      { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'S' } },
    ],
    kind: 'section',
    slots: { plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
    ...patch,
  });

  it('loads the field by point ids and keeps the form', () => {
    const loaded = loadLibraryTask(record());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const idOf = (name: string) => loaded.loaded.scene.points.find((point) => point.name === name)?.id;
    expect(loaded.loaded.slots.plane).toEqual({ refs: ['K', 'L', 'S', 'C'].map(idOf), form: 'parallel-line' });
  });

  it('previews the field in its field style', () => {
    expect(libraryStatementText(record())).toContain('плоскостью (K, L ∥ SC)');
  });

  it('refuses a record no document could hold', () => {
    // Structure first: a parallel-line plane is four points.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S'], form: 'parallel-line' } } })).ok).toBe(false);
    // Only a field that accepts the form may hold it.
    expect(loadLibraryTask(record({
      kind: 'angle-line-plane',
      statement: 'Найдите угол между {field:line} и {field:plane}.',
      slots: { line: ['A', 'B'], plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
    })).ok).toBe(false);
    // Names are resolved as in every other field.
    expect(loadLibraryTask(record({ slots: { plane: { refs: ['K', 'L', 'S', 'Z'], form: 'parallel-line' } } })).ok).toBe(false);
  });
});
