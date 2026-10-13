import { describe, expect, it } from 'vitest';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { resolveScene } from '../model/scene';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { solve } from './solvers';
import { getTaskSpec, slotIds } from './types';
import { givenPlanes } from '../tasks/libraryCorpus.testSupport';

/**
 * Area and kind-of-section tasks share construction steps. These snapshots guard the
 * library explanations for every offered method, including coordinate-frame choices and
 * the order in which coordinates and section measurements are derived.
 */
describe('the section task output is stable', () => {
  const rows = LIBRARY.filter((task) => task.kind === 'section')
    .flatMap((task) => (task.methods ?? ['coordinate'] as const).map((method) => [`${task.id} / ${method}`, task, method] as const));

  it('has section tasks to guard', () => expect(rows.length).toBeGreaterThan(10));

  it.each(rows)('%s', (_id, task, method) => {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error('library task does not load');
    const resolved = resolveScene(loaded.loaded.scene);
    const geometry = computeFigure(loaded.loaded.scene, resolved);
    const points = toSolvePoints(geometry);
    const { slots, planes } = slotsToPoints(loaded.loaded.slots, points);
    const targets: Record<string, string> = {};
    for (const slot of getTaskSpec(task.kind).slots) {
      const value = slot.target ? slotIds(loaded.loaded.slots[slot.key])[0] : undefined;
      if (value) targets[task.kind] = value;
    }
    const result = solve(task.kind, {
      slots, planes: givenPlanes(planes), scene: loaded.loaded.scene, method,
      faces: geometry.faces.map((face) => face.positions), allPoints: points, targets,
      bodies: resolveBodies(loaded.loaded.scene, resolved).flatMap((body) => body.geometry
        ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : []),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { steps, answerTex, question, warnings } = result.solution;
    expect({
      question, answerTex, warnings,
      steps: steps.map((step) => ({ id: step.id, title: step.title, lines: step.lines, note: step.note })),
    }).toMatchSnapshot();
  });
});
