import { tr } from '../i18n/messages';
/**
 * Library of ready-made “Sketch” configurations — the handful of schematic drawings a
 * stereometry textbook draws over and over (a page of six such problems on "parallel and
 * skew lines" is the reference this library follows). Modelled on `model/templates.ts` in
 * spirit — an id, a Russian title, a short Russian note, and a `build()` — but there is no
 * solver and no parameter: a preset is a fixed illustration, not a body defined by
 * measurements.
 *
 * Every preset is built with the ordinary operations in `model/sketch.ts` (`addSketchPoint`,
 * `addSketchLine`, the mark cyclers) rather than written as an object literal, so a preset's
 * ids and point names come out exactly as if a teacher had placed them by hand — same id
 * prefixes, same "starts again at A" naming rule.
 *
 * A plane cloud is a label, not an opaque sheet: the reference textbook page this library
 * follows draws a segment lying *in* the plane — A₁B₁ in the two-perpendiculars problem,
 * A₁M₁B₁ in the three-parallels problem — solid, exactly like the points A₁, B₁ that sit
 * in the same plane and are drawn as ordinary solid dots. Nothing about lying in a plane
 * makes a segment hidden. Partial hiding is always an explicit line-to-plane relation;
 * mere overlap is never enough (see the header comment on `SketchArtwork.tsx`). So no
 * preset dashes a segment merely for "lying in the cloud" — dashing is reserved for
 * the rare case an object is genuinely drawn behind another (`quad-midpoints`' far side of
 * a non-planar quadrilateral, `square-trapezoid`'s trapezoid base passing behind the square
 * plane). Equal and parallel marks are added only for a relation the configuration's
 * statement actually names (a square's sides, a stated parallelism, a midpoint's two
 * halves) — an unmarked preset would not show what the schematic is *for* (see the stage-3
 * brief).
 */

import {
  addSketchBlob,
  addSketchLine,
  addSketchPoint,
  emptySketch,
  setSketchLineDashed,
  setSketchLineEqualMarks,
  setSketchLineParallelMarks,
  setSketchLinePerpendicularTo,
} from './sketch';
import type { Sketch } from './types';

export interface SketchPresetDef {
  id: string;
  title: string;
  note: string;
  build(): Sketch;
}

/** A builder that names its own points, so a preset can say `b.point('A', x, y)` instead of juggling `{sketch, id}` pairs by hand. */
function pointNamer(): { point: (name: string, x: number, y: number) => void; sketch: () => Sketch; use: (next: Sketch) => void } {
  let sketch = emptySketch();
  return {
    point: (name, x, y) => {
      sketch = addSketchPoint(sketch, x, y, name).sketch;
    },
    sketch: () => sketch,
    use: (next) => {
      sketch = next;
    },
  };
}

interface LineOptions {
  dashed?: boolean;
  equalMarks?: 0 | 1 | 2 | 3;
  parallelMarks?: 0 | 1 | 2;
  perpendicularTo?: { blobId: string; at: 'a' | 'b' };
}

/**
 * Connects two points named by `pointNamer` and applies the marks the configuration
 * states, in one call — by point *name*, not id: a preset reads exactly like the
 * statement it illustrates ("AA₁", not two opaque ids), and a sketch's names are unique
 * within it (`nextSketchPointName`), so the lookup is unambiguous.
 */
function line(sketch: Sketch, nameA: string, nameB: string, opts: LineOptions = {}): Sketch {
  const a = sketch.points.find((point) => point.name === nameA);
  const b = sketch.points.find((point) => point.name === nameB);
  if (!a || !b) throw new Error(`sketchPresets: cannot connect points "${nameA}" and "${nameB}"`);
  const added = addSketchLine(sketch, a.id, b.id);
  if (!added) throw new Error(`sketchPresets: cannot connect points "${nameA}" and "${nameB}"`);
  let next = added.sketch;
  if (opts.dashed) next = setSketchLineDashed(next, added.id, true);
  if (opts.equalMarks) next = setSketchLineEqualMarks(next, added.id, opts.equalMarks);
  if (opts.parallelMarks) next = setSketchLineParallelMarks(next, added.id, opts.parallelMarks);
  if (opts.perpendicularTo) next = setSketchLinePerpendicularTo(next, added.id, opts.perpendicularTo);
  return next;
}

/**
 * A plain closed polygon approximating an ellipse — the textbook "plane cloud" placeholder.
 * `SketchPanel` always smooths a blob's path into a rounded curve (`smoothClosedPathD`)
 * regardless of where the path came from, so this reads as the same soft cloud a
 * freehand-drawn plane does; a preset just does not need the freehand tool's wobble to get
 * there, and this module has no reason to import UI-side drawing code to produce one.
 */
function planeCloud(cx: number, cy: number, rx: number, ry: number, steps = 16): [number, number][] {
  const path: [number, number][] = [];
  for (let i = 0; i < steps; i += 1) {
    const t = (i / steps) * Math.PI * 2;
    path.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return path;
}

/**
 * 1. Two perpendiculars dropped to a plane: `AA₁⊥α`, `BB₁⊥α`, find `AB`.
 *
 * `A` and `B` sit above the cloud; their feet `A₁`, `B₁` sit inside it. `AA₁` and `BB₁`
 * reach down from outside the plane; `A₁B₁` lies in the plane itself, exactly like the
 * feet that end it. All three stay solid — nothing here is behind anything else.
 */
function buildPerpendicularsToPlane(): Sketch {
  const b = pointNamer();
  const plane = addSketchBlob(b.sketch(), planeCloud(0, -3, 5, 1.8));
  b.use(plane.sketch);
  b.point('A', -2.6, 3);
  b.point('B', 2.8, 2.2);
  b.point('A1', -2, -2.6);
  b.point('B1', 2.4, -3.3);
  let sketch = b.sketch();
  sketch = line(sketch, 'A', 'A1', { perpendicularTo: { blobId: plane.id, at: 'b' } });
  sketch = line(sketch, 'B', 'B1', { perpendicularTo: { blobId: plane.id, at: 'b' } });
  sketch = line(sketch, 'A1', 'B1');
  sketch = line(sketch, 'A', 'B');
  return sketch;
}

/**
 * 2. A triangle cut by a line parallel to a side: `AE=9`, `AB=15`, `EF∥BC`.
 *
 * `E` on `AB` and `F` on `AC` sit at the same ratio from `A` (0.6, matching `AE/AB=9/15`),
 * so `EF` is genuinely parallel to `BC` in the drawing, not just by the chevrons that mark
 * the stated relation.
 */
function buildTriangleParallelCut(): Sketch {
  const b = pointNamer();
  const apex: [number, number] = [0, 4];
  const left: [number, number] = [-4, -3];
  const right: [number, number] = [4, -3];
  const ratio = 0.6;
  const on = (from: [number, number], to: [number, number]): [number, number] => [
    from[0] + ratio * (to[0] - from[0]),
    from[1] + ratio * (to[1] - from[1]),
  ];
  b.point('A', ...apex);
  b.point('B', ...left);
  b.point('C', ...right);
  b.point('E', ...on(apex, left));
  b.point('F', ...on(apex, right));
  let sketch = b.sketch();
  sketch = line(sketch, 'A', 'B');
  sketch = line(sketch, 'A', 'C');
  sketch = line(sketch, 'B', 'C', { parallelMarks: 1 });
  sketch = line(sketch, 'E', 'F', { parallelMarks: 1 });
  return sketch;
}

/**
 * 3. A line crossing a plane with a parallel pair: `CC₁∥BB₁`; `A`, `C₁`, `B₁` collinear.
 *
 * `A`, `C₁` and `B₁` sit exactly on one straight line inside the cloud (both segments
 * `C1–A` and `A–B1` share slope 0.12) — the plane's trace, solid like everything else that
 * lies in the plane. `BB₁` and `CC₁` share one direction vector, so the chevrons on them
 * mark a relation that is also literally true of the coordinates.
 *
 * The trace sits well below the cloud's own centre, not through it: `SketchArtwork` writes
 * a blob's Greek label at the centroid of its outline, and an earlier version of this
 * preset put `A` almost exactly there — the label and the point name sat on top of each
 * other, found only by looking at the rendered preview (see the stage-3 walkthrough).
 */
function buildPlaneCrossingLine(): Sketch {
  const b = pointNamer();
  b.use(addSketchBlob(b.sketch(), planeCloud(0, -2.2, 5.5, 2.6)).sketch);
  const c1: [number, number] = [-3, -4];
  const a: [number, number] = [-0.5, -3.7];
  const b1: [number, number] = [2, -3.4];
  const dir: [number, number] = [0.15, 1];
  const along = (p: [number, number], k: number): [number, number] => [p[0] + k * dir[0], p[1] + k * dir[1]];
  b.point('C1', ...c1);
  b.point('A', ...a);
  b.point('B1', ...b1);
  b.point('B', ...along(b1, 6));
  b.point('C', ...along(c1, 6.5));
  let sketch = b.sketch();
  sketch = line(sketch, 'C1', 'A');
  sketch = line(sketch, 'A', 'B1');
  sketch = line(sketch, 'B', 'B1', { parallelMarks: 1 });
  sketch = line(sketch, 'C', 'C1', { parallelMarks: 1 });
  return sketch;
}

/**
 * 4. A square and a trapezoid not in one plane: `MKLN` square, `ABCD` trapezoid, `AD∥KL`;
 * find `KL` given `AD=13`, `KN=9`.
 *
 * The reference draws these as one spatial configuration, not two unrelated pictures: the
 * trapezoid's legs `AB`, `DC` run up from its wide base `AD` into the square's own
 * footprint, where the square's near side `M`, `N` sits, and `BC` — the trapezoid's short
 * base — lands inside that footprint, between `MN` and `KL`, rather than the two shapes
 * simply stacked with a gap between them. `MKLN` is drawn as a parallelogram, not an
 * axis-aligned square: one pair of sides (`MN`, `KL`) keeps its true screen length, the
 * other (`MK`, `NL`) is drawn shorter and at an angle — the ordinary oblique-projection
 * convention for "a square lying in a plane that is not parallel to the page," which is
 * exactly what the statement says `MKLN` does. `BC`, landing inside the square's own
 * footprint, is dashed — it is the one genuinely hidden edge in this configuration, unlike
 * `A₁B₁` in presets 1/3/5 (see the header comment): here something really does sit in
 * front of something else.
 *
 * `MKLN`'s four sides still get one equal-length tick each (true of the real square, even
 * though the oblique projection does not draw all four sides the same length on screen —
 * the ticks state the 3D fact, not a pixel measurement) and `AD`/`KL` get one parallel
 * chevron each, genuinely horizontal in the drawing like every other "stated, not just
 * marked" parallelism in this library.
 */
function buildSquareAndTrapezoid(): Sketch {
  const b = pointNamer();
  // MKLN: M and N form the square's near side, full length; K and L sit up and to the
  // right of them, foreshortened — an oblique projection of a square whose own plane
  // leans away from the viewer, per the statement.
  b.point('M', -2, -1);
  b.point('N', 2, -1);
  b.point('K', -0.8, 2.6);
  b.point('L', 3.2, 2.6);
  // ABCD: AD is the long base at the bottom of the page; BC, the short base, sits inside
  // the square's own footprint — above M/N, below K/L — so the two figures read as one
  // configuration sharing that region rather than two shapes stacked with a gap.
  b.point('A', -5, -5);
  b.point('B', -1.4, 0);
  b.point('C', 2.1, 0);
  b.point('D', 5, -5);
  let sketch = b.sketch();
  sketch = line(sketch, 'M', 'K', { equalMarks: 1 });
  sketch = line(sketch, 'K', 'L', { equalMarks: 1, parallelMarks: 1 });
  sketch = line(sketch, 'L', 'N', { equalMarks: 1 });
  sketch = line(sketch, 'N', 'M', { equalMarks: 1 });
  sketch = line(sketch, 'A', 'B');
  // BC falls behind the square's plane — the one edge in this configuration that is
  // genuinely hidden rather than merely lying in an unmarked plane (see the header note).
  sketch = line(sketch, 'B', 'C', { dashed: true });
  sketch = line(sketch, 'C', 'D');
  // Created as `A, D` (not `D, A`) so its chevron points the same screen direction as
  // `K, L`'s — two marks for one stated parallelism should not visually point apart.
  sketch = line(sketch, 'A', 'D', { parallelMarks: 1 });
  return sketch;
}

/**
 * 5. Three parallel segments through a plane: `AA₁∥MM₁∥BB₁`; `A₁`, `M₁`, `B₁` collinear.
 *
 * All three feet sit on one line inside the cloud (solid, split at `M₁`, like everything
 * else lying in the plane); all three segments to their upper points share one direction
 * vector and carry the same single chevron, reading as one family of mutually parallel
 * segments rather than three independent pairs. As in preset 3, the trace sits below the
 * cloud's centroid so `M₁` (the middle foot, closest to centre) does not collide with the
 * blob's own Greek label.
 */
function buildThreeParallels(): Sketch {
  const b = pointNamer();
  b.use(addSketchBlob(b.sketch(), planeCloud(0, -1.8, 6, 3)).sketch);
  const a1: [number, number] = [-3.5, -3.75];
  const m1: [number, number] = [0, -3.4];
  const b1: [number, number] = [3.5, -3.05];
  const dir: [number, number] = [0.2, 1];
  const along = (p: [number, number], k: number): [number, number] => [p[0] + k * dir[0], p[1] + k * dir[1]];
  b.point('A1', ...a1);
  b.point('M1', ...m1);
  b.point('B1', ...b1);
  b.point('A', ...along(a1, 6));
  b.point('M', ...along(m1, 6.3));
  b.point('B', ...along(b1, 5.7));
  let sketch = b.sketch();
  sketch = line(sketch, 'A1', 'M1');
  sketch = line(sketch, 'M1', 'B1');
  sketch = line(sketch, 'A', 'A1', { parallelMarks: 1 });
  sketch = line(sketch, 'M', 'M1', { parallelMarks: 1 });
  sketch = line(sketch, 'B', 'B1', { parallelMarks: 1 });
  return sketch;
}

/**
 * 6. A quadrilateral with the midpoints of its sides: `E`, `M`, `F`, `N` midpoints of `AD`,
 * `DC`, `CB`, `BA`; `EMFN` a parallelogram.
 *
 * Each side of `ABCD` is drawn as two half-segments meeting at its midpoint, each half
 * carrying one equal-length tick — the textbook's usual way to mark "this point is the
 * midpoint" without writing it in words. `DC`'s two halves are dashed to read the
 * quadrilateral as spatial (`ABCD` is explicitly not required to be planar) rather than a
 * flat quadrilateral like the trapezoid in preset 4. `EMFN` itself — the parallelogram the
 * configuration is about proving — is left unmarked: it is the conclusion, not a given.
 */
function buildQuadMidpoints(): Sketch {
  const b = pointNamer();
  const a: [number, number] = [-4, 1];
  const bb: [number, number] = [0, -4];
  const c: [number, number] = [4, 0];
  const d: [number, number] = [1, 4];
  const mid = (p: [number, number], q: [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  b.point('A', ...a);
  b.point('B', ...bb);
  b.point('C', ...c);
  b.point('D', ...d);
  b.point('E', ...mid(a, d));
  b.point('M', ...mid(d, c));
  b.point('F', ...mid(c, bb));
  b.point('N', ...mid(bb, a));
  let sketch = b.sketch();
  sketch = line(sketch, 'A', 'E', { equalMarks: 1 });
  sketch = line(sketch, 'E', 'D', { equalMarks: 1 });
  sketch = line(sketch, 'D', 'M', { dashed: true, equalMarks: 1 });
  sketch = line(sketch, 'M', 'C', { dashed: true, equalMarks: 1 });
  sketch = line(sketch, 'C', 'F', { equalMarks: 1 });
  sketch = line(sketch, 'F', 'B', { equalMarks: 1 });
  sketch = line(sketch, 'B', 'N', { equalMarks: 1 });
  sketch = line(sketch, 'N', 'A', { equalMarks: 1 });
  sketch = line(sketch, 'E', 'M');
  sketch = line(sketch, 'M', 'F');
  sketch = line(sketch, 'F', 'N');
  sketch = line(sketch, 'N', 'E');
  return sketch;
}

export const SKETCH_PRESETS: SketchPresetDef[] = [
  {
    id: 'plane-perpendiculars',
    title: tr('Два перпендикуляра к плоскости'),
    note: tr('AA₁⊥α, BB₁⊥α — найти AB'),
    build: buildPerpendicularsToPlane,
  },
  {
    id: 'triangle-parallel-cut',
    title: tr('Треугольник и отрезок, параллельный стороне'),
    note: 'AE=9, AB=15, EF∥BC',
    build: buildTriangleParallelCut,
  },
  {
    id: 'plane-crossing-line',
    title: tr('Прямая и плоскость с параллельной парой'),
    note: tr('CC₁∥BB₁; A, C₁, B₁ на одной прямой'),
    build: buildPlaneCrossingLine,
  },
  {
    id: 'square-trapezoid',
    title: tr('Квадрат и трапеция в разных плоскостях'),
    note: tr('MKLN — квадрат, ABCD — трапеция, AD∥KL'),
    build: buildSquareAndTrapezoid,
  },
  {
    id: 'three-parallels',
    title: tr('Три параллельных отрезка'),
    note: tr('AA₁∥MM₁∥BB₁; A₁, M₁, B₁ на одной прямой'),
    build: buildThreeParallels,
  },
  {
    id: 'quad-midpoints',
    title: tr('Средние линии четырёхугольника'),
    note: tr('E, M, F, N — середины сторон AD, DC, CB, BA'),
    build: buildQuadMidpoints,
  },
];

export function getSketchPreset(id: string): SketchPresetDef | undefined {
  return SKETCH_PRESETS.find((preset) => preset.id === id);
}
