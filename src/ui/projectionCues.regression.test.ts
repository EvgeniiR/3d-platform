/**
 * The cues of every step of the library, laid out on the orthographic drawing — for the
 * step's own plane and for the drawing's default base — never reach the SVG as NaN or
 * Infinity, on the step's own plane its angles are drawn at their true size, and their
 * words stand beside what they name: an angle's letter just outside its arc, a side's name
 * off the side.
 */
import { uniqueCues } from '../scene/cueStrokes';
import { sweepSize } from '../test/deep.testSupport';
import { describe, expect, it } from 'vitest';
import { defaultBase, project, spaceToFlat, type DrawingBase } from '../geometry/project';
import type { Pt2 } from '../geometry/vec';
import { radIsZero } from '../math/rad';
import { vApprox, vDot, vSub } from '../math/vec3';
import { sampledLibrarySolutionsYielding } from '../tasks/libraryCorpus.testSupport';
import { CHARACTER_WIDTH, cueLabelCentre, projectCues, type NamedPoint, type ProjectionOverlay } from './projectionCues';

const CASES = await sampledLibrarySolutionsYielding();

function coordinates(shape: ProjectionOverlay): Pt2[] {
  switch (shape.kind) {
    case 'point':
      return [shape.at];
    case 'segment':
      return [...shape.at];
    case 'polygon':
      return [...shape.at];
    case 'angle':
      return [...shape.at, ...(shape.sector ?? [])];
    case 'label':
      return [shape.at, shape.away];
    case 'body':
      return [];
  }
}

/**
 * How far a label stands from a point of the drawing: the distance to the nearest edge of its box, not to its
 * centre, so a long name is not penalised for being long.
 */
const gapToLabel = (label: { at: Pt2; away: Pt2; text: string }, size: number, point: Pt2): number => {
  const centre = cueLabelCentre(label, size);
  const halfWidth = ([...label.text].length * CHARACTER_WIDTH * size) / 2;
  return Math.hypot(Math.max(Math.abs(centre[0] - point[0]) - halfWidth, 0), Math.max(Math.abs(centre[1] - point[1]) - size / 2, 0));
};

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
          ...(step.view?.trueShape
            ? [{ kind: 'direction' as const, direction: step.view.direction, through: step.view.plane.through }]
            : []),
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
    expect(layouts).toBeGreaterThan(sweepSize(250, 1000));
  });

  it('draws a step angle at its true size, and a right angle as a corner, on the step plane', () => {
    let angles = 0;
    for (const { task, method, drawing, solution } of CASES) {
      for (const step of solution.steps) {
        if (!step.view?.trueShape) continue;
        const projection = project(drawing, { kind: 'direction', direction: step.view.direction, through: step.view.plane.through });
        const shapes = projectCues(projection, step.cues);
        const cueAngles = uniqueCues(step.cues).flatMap((cue) => (cue.kind === 'angle' ? [cue] : []));
        const marks = shapes.filter((shape) => shape.kind === 'angle');
        expect(marks.length, `${task.id} / ${method} / ${step.id}`).toBe(cueAngles.length);
        for (const [index, cue] of cueAngles.entries()) {
          const mark = marks[index];
          if (mark.kind !== 'angle') continue;
          const a = vApprox(vSub(cue.toward1, cue.at));
          const b = vApprox(vSub(cue.toward2, cue.at));
          const truth = Math.acos(
            Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))),
          );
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
    expect(angles).toBeGreaterThan(sweepSize(10, 40));
  });

  it('writes every word a cue carries, except a letter the figure already writes in that place, a segment seen end-on or an angle seen edge-on', () => {
    for (const { task, drawing, solution } of CASES) {
      const named: NamedPoint[] = drawing.points.map((point) => ({ name: point.name, xyz: point.xyz }));
      const base = defaultBase(drawing);
      if (!base) continue;
      const projection = project(drawing, base);
      const span = Math.max(projection.bounds.max[0] - projection.bounds.min[0], projection.bounds.max[1] - projection.bounds.min[1], 1e-6);
      for (const step of solution.steps) {
        const words = projectCues(projection, step.cues, named).flatMap((shape) => (shape.kind === 'label' ? [shape.text] : []));
        const expected = step.cues.flatMap((cue) => {
          if (!('label' in cue) || !cue.label || cue.kind === 'line' || cue.kind === 'plane') return [];
          if (cue.kind === 'point') {
            const at = vApprox(cue.at);
            if (
              named.some(
                (point) => point.name === cue.label && Math.hypot(point.xyz[0] - at[0], point.xyz[1] - at[1], point.xyz[2] - at[2]) < 1e-9,
              )
            )
              return [];
          }
          if (cue.kind === 'segment' || cue.kind === 'vector') {
            const from = spaceToFlat(projection, vApprox(cue.from));
            const to = spaceToFlat(projection, vApprox(cue.to));
            if (Math.hypot(to[0] - from[0], to[1] - from[1]) <= span * 0.01) return [];
          }
          if (cue.kind === 'angle') {
            const [vertex, arm1, arm2] = [cue.at, cue.toward1, cue.toward2].map((at) => spaceToFlat(projection, vApprox(at)));
            const u = [arm1[0] - vertex[0], arm1[1] - vertex[1]];
            const w = [arm2[0] - vertex[0], arm2[1] - vertex[1]];
            // An angle whose plane is seen edge-on is not drawn, and neither is its letter.
            if (Math.abs(u[0] * w[1] - u[1] * w[0]) <= 1e-3 * Math.hypot(u[0], u[1]) * Math.hypot(w[0], w[1])) return [];
          }
          return [cue.label];
        });
        // Two cues of a step may carry one word (the same vector drawn twice); the drawing writes it once.
        expect([...new Set(words)].sort(), `${task.id} / ${step.id}`).toEqual([...new Set(expected)].sort());
      }
    }
  });

  it('measures the stand-off of a label to its nearest edge: a long name beside its arc passes, one set far away fails', () => {
    const size = 0.08;
    const beside = { at: [0, 0] as Pt2, away: [Math.SQRT1_2, -Math.SQRT1_2] as Pt2, text: '∠B₁AD₁' };
    expect(gapToLabel(beside, size, [0, 0])).toBeGreaterThan(0);
    expect(gapToLabel(beside, size, [0, 0]) / size).toBeLessThanOrEqual(1.5);
    const far = { ...beside, at: [3 * size, 0] as Pt2 };
    expect(gapToLabel(far, size, [0, 0]) / size).toBeGreaterThan(1.5);
  });

  it('stands an angle letter just outside its arc and a side name off its side, at any size, over the corpus', () => {
    let angles = 0;
    let sides = 0;
    for (const { task, method, drawing, solution } of CASES) {
      const fallback = defaultBase(drawing);
      for (const step of solution.steps) {
        const bases: DrawingBase[] = [
          ...(fallback ? [fallback] : []),
          ...(step.view?.trueShape
            ? [{ kind: 'direction' as const, direction: step.view.direction, through: step.view.plane.through }]
            : []),
        ];
        for (const base of bases) {
          const projection = project(drawing, base);
          const span = Math.max(projection.bounds.max[0] - projection.bounds.min[0], projection.bounds.max[1] - projection.bounds.min[1]);
          const shapes = projectCues(projection, step.cues);
          const byId = new Map(shapes.map((shape) => [shape.id, shape]));
          // The drawing's letters are a share of its size, and the size step multiplies them.
          for (const size of [0.02, 0.038, 0.076].map((share) => share * span)) {
            for (const label of shapes) {
              if (label.kind !== 'label' || !label.id.endsWith('-label')) continue;
              const owner = byId.get(label.id.slice(0, -'-label'.length));
              const where = `${task.id} / ${method} / ${step.id} / ${base.kind} / «${label.text}» at ${size.toFixed(3)}`;
              const centre = cueLabelCentre(label, size);
              if (owner?.kind === 'angle') {
                // The arc's middle, or the corner of a right angle.
                const middle = owner.sector ? owner.at[Math.floor(owner.at.length / 2)] : owner.at[1];
                expect(gapToLabel(label, size, middle) / size, where).toBeLessThanOrEqual(1.5);
                angles += 1;
              }
              if (owner?.kind === 'segment') {
                const [from, to] = owner.at;
                const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
                // A side seen end-on is a point, and has no line to stand off.
                if (length < span * 1e-6) continue;
                const off = Math.abs((to[0] - from[0]) * (centre[1] - from[1]) - (to[1] - from[1]) * (centre[0] - from[0])) / length;
                expect(off / size, where).toBeGreaterThanOrEqual(0.5);
                sides += 1;
              }
            }
          }
        }
      }
    }
    expect(angles).toBeGreaterThan(sweepSize(25, 100));
    expect(sides).toBeGreaterThan(sweepSize(25, 100));
  });
});
