/**
 * The cues of every step of the library, laid out on the orthographic drawing — for the
 * step's own plane and for the drawing's default base — never reach the SVG as NaN or
 * Infinity, and on the step's own plane its angles are drawn at their true size.
 */
import { describe, expect, it } from 'vitest';
import { defaultBase, project, type DrawingBase } from '../geometry/project';
import type { Pt2 } from '../geometry/vec';
import { radIsZero } from '../math/rad';
import { vApprox, vDot, vSub } from '../math/vec3';
import { librarySolutions } from '../tasks/libraryCorpus.testSupport';
import { projectCues, type NamedPoint, type ProjectionOverlay } from './projectionCues';

const CASES = librarySolutions();

function coordinates(shape: ProjectionOverlay): Pt2[] {
  switch (shape.kind) {
    case 'point': return [shape.at];
    case 'segment': return [...shape.at];
    case 'polygon': return [...shape.at];
    case 'angle': return [...shape.at, ...(shape.sector ?? [])];
    case 'label': return [shape.at, shape.away];
    case 'body': return [];
  }
}

const angleOf = (vertex: Pt2, a: Pt2, b: Pt2): number => {
  const u: Pt2 = [a[0] - vertex[0], a[1] - vertex[1]];
  const v: Pt2 = [b[0] - vertex[0], b[1] - vertex[1]];
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v)))));
};

describe('step cues on the orthographic drawing', () => {
  it('lay out to finite coordinates for every step, on its own plane and on the default base', () => {
    let layouts = 0;
    for (const { task, method, drawing, solution } of CASES) {
      const fallback = defaultBase(drawing);
      const named: NamedPoint[] = drawing.points.map((point) => ({ name: point.name, xyz: point.xyz }));
      for (const step of [...solution.steps, { id: 'final', cues: solution.cues, view: undefined }]) {
        const bases: DrawingBase[] = [
          ...(fallback ? [fallback] : []),
          ...(step.view?.trueShape ? [{ kind: 'direction' as const, direction: step.view.direction, through: step.view.plane.through }] : []),
        ];
        for (const base of bases) {
          const projection = project(drawing, base);
          for (const shape of projectCues(projection, step.cues, named)) {
            for (const point of coordinates(shape)) {
              expect(point.every(Number.isFinite), `${task.id} / ${method} / ${step.id} / ${base.kind}: ${shape.kind}`).toBe(true);
            }
          }
          layouts += 1;
        }
      }
    }
    expect(layouts).toBeGreaterThan(1000);
  });

  it('draws a step angle at its true size, and a right angle as a corner, on the step plane', () => {
    let angles = 0;
    for (const { task, method, drawing, solution } of CASES) {
      for (const step of solution.steps) {
        if (!step.view?.trueShape) continue;
        const projection = project(drawing, { kind: 'direction', direction: step.view.direction, through: step.view.plane.through });
        const shapes = projectCues(projection, step.cues);
        const cueAngles = step.cues.flatMap((cue) => cue.kind === 'angle' ? [cue] : []);
        const marks = shapes.filter((shape) => shape.kind === 'angle');
        expect(marks.length, `${task.id} / ${method} / ${step.id}`).toBe(cueAngles.length);
        for (const [index, cue] of cueAngles.entries()) {
          const mark = marks[index];
          if (mark.kind !== 'angle') continue;
          const a = vApprox(vSub(cue.toward1, cue.at));
          const b = vApprox(vSub(cue.toward2, cue.at));
          const truth = Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))));
          if (radIsZero(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at)))) {
            expect(mark.sector, 'a right angle is a corner, not a sector').toBeNull();
            expect(angleOf(mark.at[1], mark.at[0], mark.at[2])).toBeCloseTo(Math.PI / 2, 9);
          } else {
            expect(mark.sector).not.toBeNull();
            const vertex = mark.sector![0];
            expect(angleOf(vertex, mark.at[0], mark.at[mark.at.length - 1]), `${task.id} / ${step.id}`).toBeCloseTo(truth, 9);
            // A circular arc: every point of it at one distance from the vertex.
            const radius = Math.hypot(mark.at[0][0] - vertex[0], mark.at[0][1] - vertex[1]);
            for (const point of mark.at) expect(Math.hypot(point[0] - vertex[0], point[1] - vertex[1])).toBeCloseTo(radius, 9);
          }
          angles += 1;
        }
      }
    }
    expect(angles).toBeGreaterThan(40);
  });

  it('writes every word a cue carries, except a letter the figure already writes in that place', () => {
    for (const { task, drawing, solution } of CASES) {
      const named: NamedPoint[] = drawing.points.map((point) => ({ name: point.name, xyz: point.xyz }));
      const base = defaultBase(drawing);
      if (!base) continue;
      const projection = project(drawing, base);
      for (const step of solution.steps) {
        const words = projectCues(projection, step.cues, named).flatMap((shape) => shape.kind === 'label' ? [shape.text] : []);
        const expected = step.cues.flatMap((cue) => {
          if (!('label' in cue) || !cue.label || cue.kind === 'line' || cue.kind === 'plane') return [];
          if (cue.kind === 'point') {
            const at = vApprox(cue.at);
            if (named.some((point) => point.name === cue.label && Math.hypot(point.xyz[0] - at[0], point.xyz[1] - at[1], point.xyz[2] - at[2]) < 1e-9)) return [];
          }
          return [cue.label];
        });
        expect(words.sort(), `${task.id} / ${step.id}`).toEqual(expected.sort());
      }
    }
  });
});
