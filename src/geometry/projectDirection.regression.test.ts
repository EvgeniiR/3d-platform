/**
 * The orthographic drawing built along a solution step's own direction (“Draw in true shape”), checked over every step of the library that promises a plane in true shape.
 */
import { sweepSize } from '../test/deep.testSupport';
import { describe, expect, it } from 'vitest';
import { vApprox, type V3 } from '../math/vec3';
import { projectionLabels } from '../model/projection';
import { sampledLibrarySolutionsYielding } from '../tasks/libraryCorpus.testSupport';
import type { Cue } from '../solve/types';
import { project, spaceToFlat, type DirectionBase } from './project';
import { cross, dot, length, sub, type Vec } from './vec';

const CASES = await sampledLibrarySolutionsYielding();

/** The points of the figures a step draws in its own plane: its angles and its polygons. */
function figurePoints(cues: readonly Cue[]): V3[][] {
  return cues.flatMap((cue): V3[][] =>
    cue.kind === 'angle' ? [[cue.at, cue.toward1, cue.toward2]] : cue.kind === 'polygon' ? [[...cue.points]] : [],
  );
}

describe('the drawing along a step direction', () => {
  it('has an orthonormal, unmirrored basis that keeps the vertical up and the step figure in true shape', () => {
    let steps = 0;
    for (const { task, method, drawing, solution } of CASES) {
      for (const step of solution.steps) {
        const view = step.view;
        if (!view?.trueShape) continue;
        const where = `${task.id} / ${method} / ${step.id}`;
        const base: DirectionBase = { kind: 'direction', direction: view.direction, through: view.plane.through };
        const projection = project(drawing, base);
        expect(projection.warning, where).toBeNull();
        const { ex, ey } = projection.frame;
        const look = projection.view;
        expect(length(ex), where).toBeCloseTo(1, 12);
        expect(length(ey), where).toBeCloseTo(1, 12);
        expect(dot(ex, ey), where).toBeCloseTo(0, 12);
        expect(dot(ex, look), where).toBeCloseTo(0, 12);
        expect(dot(ey, look), where).toBeCloseTo(0, 12);
        // (ex, ey, −view) is right-handed: the drawing is the picture, not its mirror image.
        const handed = cross(ex, ey);
        for (let i = 0; i < 3; i += 1) expect(handed[i] + look[i], where).toBeCloseTo(0, 12);
        const d = vApprox(view.direction);
        const along = length(d);
        for (let i = 0; i < 3; i += 1) expect(look[i], where).toBeCloseTo(d[i] / along, 12);
        // The world vertical stays up wherever it has an image.
        if (Math.hypot(look[0], look[1]) > 1e-6) expect(ey[2], where).toBeGreaterThan(0);

        // Distances between points of the step's figure are the same on the paper.
        for (const figure of figurePoints(step.cues)) {
          const flatOf = (p: V3) => spaceToFlat(projection, vApprox(p) as Vec);
          for (const [i, a] of figure.entries())
            for (const b of figure.slice(i + 1)) {
              const space = length(sub(vApprox(a) as Vec, vApprox(b) as Vec));
              const [fa, fb] = [flatOf(a), flatOf(b)];
              expect(Math.hypot(fa[0] - fb[0], fa[1] - fb[1]), where).toBeCloseTo(space, 9);
            }
        }
        steps += 1;
      }
    }
    expect(steps).toBeGreaterThan(sweepSize(20, 80));
  });

  it('labels exactly as a face base does: lines in the plane keep their length, points in it have no height', () => {
    let checked = 0;
    for (const { task, method, geometry, input, solution } of CASES) {
      if (task.kind !== 'triangle-area' && task.kind !== 'section') continue;
      const named = task.kind === 'section' ? input.slots.plane : input.slots.tri;
      for (const step of solution.steps) {
        const view = step.view;
        if (!view?.trueShape || !view.plane.name.startsWith(task.kind === 'section' ? 'сечение' : 'треугольник')) continue;
        const labels = projectionLabels(geometry, { kind: 'direction', direction: view.direction, through: view.plane.through });
        expect(labels, task.id).not.toBeNull();
        for (const [i, a] of named.entries()) {
          expect(labels!.heightOf(a.id), `${task.id} / ${method}: ${a.name} lies in the plane`).toBeNull();
          for (const b of named.slice(i + 1)) expect(labels!.undistorted(a.id, b.id), `${task.id}: ${a.name}${b.name}`).toBe(true);
        }
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(sweepSize(5, 20));
  });
});
