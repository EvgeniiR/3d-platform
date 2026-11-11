/**
 * The cues of the active step, the statement and the hovered row, laid out on the
 * orthographic drawing.
 *
 * The drawing shows what the spatial scene shows (D-060): every cue the step names is drawn
 * here too, projected through the same basis as the figure, and not only while the drawing
 * stands on the step's own plane — otherwise the three views of one construction would
 * disagree about what the step is talking about. On the step's plane (“Draw in true shape”) the same projection is the flat school drawing: its triangle in true shape,
 * its points lettered, its sides named, its angle marked.
 *
 * Every mark is the parallel projection of the mark the scene draws, never a mark redrawn
 * in the plane of the paper. An angle arc is the projection of the scene's arc: a circular
 * arc where the angle lies across the look and the elliptical arc it really is everywhere
 * else, so a foreshortened angle is never dressed up as its true size (D-069). A right angle
 * is decided exactly, on the step's own coordinates.
 *
 * Pure layout in drawing units; `ProjectionPanel` turns it into SVG and scales the letters.
 */

import { projectedCircle } from '../geometry/circle';
import { projectVisibilitySpans, spaceToFlat, type Projection } from '../geometry/project';
import type { Pt2, Vec } from '../geometry/vec';
import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import { angleMark } from '../scene/cueShapes';
import { ownsCueStroke, uniqueCues } from '../scene/cueStrokes';
import { cssColor, PALETTE } from '../scene/palette';
import type { Cue } from '../solve/types';

/** A cue already translated to the drawing. */
export type ProjectionOverlay =
  | { id: string; kind: 'point'; at: Pt2; color: string }
  | {
      id: string;
      kind: 'segment';
      at: [Pt2, Pt2];
      color: string;
      dashed?: boolean;
      /** The line is covered by the body and follows the global “Dashed” switch. */
      hidden?: boolean;
      /** A vector: an arrowhead at the second end. */
      arrow?: boolean;
    }
  | { id: string; kind: 'polygon'; at: Pt2[]; color: string; filled?: boolean; outlined?: boolean }
  /**
   * An angle mark: the arc, or the corner of a right angle, as a polyline; the light
   * sector under an arc (null under a right-angle corner, which is not filled).
   */
  | { id: string; kind: 'angle'; at: Pt2[]; sector: Pt2[] | null; color: string }
  /**
   * The words a cue carries — a point's letter, a side's name, `φ`. `at` is the anchor —
   * the point, the place on the side, the middle of the arc — and `away` the unit direction
   * the words step off it, in drawing coordinates, so that they stand beside the line or
   * outside the arc rather than on it. How far is `cueLabelCentre`, given the size the
   * drawing writes its words at.
   */
  | { id: string; kind: 'label'; at: Pt2; away: Pt2; text: string; color: string }
  | { id: string; kind: 'body'; bodyId: string; color: string };

/** A point the drawing already names, in space: a cue does not letter it a second time. */
export interface NamedPoint {
  name: string;
  xyz: Vec;
}

/**
 * How wide a written character is, as a share of the size it is written at: the drawing's
 * sans-serif letters, digits and signs average a little over half an em. An estimate — the
 * layout has no font to measure — and a generous one, so a label errs away from its line.
 */
export const CHARACTER_WIDTH = 0.62;

/** The size a cue's words are written at, as a share of the drawing's letter size. */
export const CUE_LABEL_SHARE = 0.9;

/** The clear space between a cue's words and what they name, in label heights. */
const LABEL_GAP = 0.25;

/**
 * The centre of a cue's words on the drawing, written at `size` drawing units.
 *
 * One rule for every cue label, the one the scene places a measured length by
 * (`measureOffsets` in `scene/labelPlacement.ts`): the words step off their anchor along `away` by half their
 * own extent in that direction, and a little more. A name beside a horizontal side steps by
 * half its height, beside a vertical one by half its width, and across a diagonal by most
 * of both — so no corner of it lies on the line it names, and nothing of the line is hidden
 * under it. An angle's letter is anchored at the middle of its arc, so it stands just
 * outside the arc, on the bisector, rather than wherever a share of the arms would put it.
 * The text is drawn centred on this point.
 */
export function cueLabelCentre(label: { at: Pt2; away: Pt2; text: string }, size: number): Pt2 {
  const width = [...label.text].length * CHARACTER_WIDTH * size;
  const reach = (width * Math.abs(label.away[0]) + size * Math.abs(label.away[1])) / 2 + LABEL_GAP * size;
  return [label.at[0] + label.away[0] * reach, label.at[1] + label.away[1] * reach];
}

const DIAGONAL: Pt2 = [Math.SQRT1_2, Math.SQRT1_2];

function norm(v: Pt2): Pt2 | null {
  const size = Math.hypot(v[0], v[1]);
  return size > 1e-9 && Number.isFinite(size) ? [v[0] / size, v[1] / size] : null;
}

/** Every straight piece the cues draw on the drawing, for letters to keep clear of. */
function flatStrokes(cues: readonly Cue[], flat: (at: Vec) => Pt2): [Pt2, Pt2][] {
  return cues.flatMap((cue): [Pt2, Pt2][] => {
    if (cue.kind === 'segment' || cue.kind === 'vector') return [[flat(vApprox(cue.from)), flat(vApprox(cue.to))]];
    if (cue.kind === 'angle') {
      const at = flat(vApprox(cue.at));
      return [
        [at, flat(vApprox(cue.toward1))],
        [at, flat(vApprox(cue.toward2))],
      ];
    }
    if (cue.kind === 'polygon') {
      const corners = cue.points.map((point) => flat(vApprox(point)));
      return corners.map((corner, index): [Pt2, Pt2] => [corner, corners[(index + 1) % corners.length]]);
    }
    return [];
  });
}

/**
 * Where a point's letter stands: away from every line the cues draw out of that point —
 * into the widest gap is what a person does, and the opposite of their mean direction is
 * the gap for the one, two or three lines a step draws out of one point. With no line, or
 * lines that cancel out, it takes the drawing's usual place, up and to the right.
 */
function clearOfLines(spot: Pt2, strokes: readonly [Pt2, Pt2][], near: number): Pt2 {
  let x = 0;
  let y = 0;
  for (const [a, b] of strokes) {
    for (const [end, other] of [
      [a, b],
      [b, a],
    ] as const) {
      if (Math.hypot(end[0] - spot[0], end[1] - spot[1]) > near) continue;
      const out = norm([other[0] - end[0], other[1] - end[1]]);
      if (out) {
        x += out[0];
        y += out[1];
      }
    }
  }
  return norm([-x, -y]) ?? DIAGONAL;
}

/** The side of a stroke the letter stands on: across it, and upwards where there is a choice. */
function across(from: Pt2, to: Pt2): Pt2 {
  const along = norm([to[0] - from[0], to[1] - from[1]]);
  if (!along) return DIAGONAL;
  const normal: Pt2 = [-along[1], along[0]];
  return normal[1] < 0 || (normal[1] === 0 && normal[0] < 0) ? [-normal[0], -normal[1]] : normal;
}

/**
 * Lay out the cues on the drawing.
 *
 * `named` are the figure's points the drawing already letters: a cue naming one of them at
 * its own place draws no second letter there, as in the scene.
 */
export function projectCues(projection: Projection, cues: readonly Cue[], named: readonly NamedPoint[] = []): ProjectionOverlay[] {
  cues = uniqueCues(cues);
  const flat = (at: Vec): Pt2 => spaceToFlat(projection, at);
  const shapes: ProjectionOverlay[] = [];
  const span = Math.max(projection.bounds.max[0] - projection.bounds.min[0], projection.bounds.max[1] - projection.bounds.min[1], 1e-6);
  const near = (span * 0.01) ** 2;
  const alreadyNamed = (text: string, at: Vec): boolean =>
    named.some(
      (point) => point.name === text && (point.xyz[0] - at[0]) ** 2 + (point.xyz[1] - at[1]) ** 2 + (point.xyz[2] - at[2]) ** 2 <= near,
    );
  const strokes = flatStrokes(cues, flat);

  for (const [index, cue] of cues.entries()) {
    const id = `cue-${index}`;
    const color = cssColor(PALETTE.cue[cue.color]);
    const label = (text: string | undefined, at: Pt2, away: Pt2) => {
      if (text) shapes.push({ id: `${id}-label`, kind: 'label', at, away, text, color });
    };
    switch (cue.kind) {
      case 'body':
        shapes.push({ id, kind: 'body', bodyId: cue.id, color });
        break;
      case 'circle': {
        // The circle of a round section: its projection is an ellipse exactly.
        const radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        const ellipse = projectedCircle(vApprox(cue.center), vApprox(cue.normal), radius, flat);
        if (!ellipse) break;
        const points: Pt2[] = [];
        const cos = Math.cos(ellipse.angle);
        const sin = Math.sin(ellipse.angle);
        for (let step = 0; step < 96; step += 1) {
          const t = (2 * Math.PI * step) / 96;
          const x = ellipse.rx * Math.cos(t);
          const y = ellipse.ry * Math.sin(t);
          points.push([ellipse.center[0] + x * cos - y * sin, ellipse.center[1] + x * sin + y * cos]);
        }
        shapes.push({ id, kind: 'polygon', at: points, color, outlined: true });
        label(cue.label, ellipse.center, DIAGONAL);
        break;
      }
      case 'point': {
        const at = vApprox(cue.at);
        const spot = flat(at);
        shapes.push({ id, kind: 'point', at: spot, color });
        if (cue.label && !alreadyNamed(cue.label, at)) label(cue.label, spot, clearOfLines(spot, strokes, span * 1e-6));
        break;
      }
      case 'segment':
      case 'vector': {
        const from = flat(vApprox(cue.from));
        const to = flat(vApprox(cue.to));
        if (ownsCueStroke(cues, index, cue.from, cue.to, false))
          shapes.push({
            id,
            kind: 'segment',
            at: [from, to],
            color,
            ...(cue.kind === 'segment' && cue.dashed ? { dashed: true } : {}),
            ...(cue.kind === 'vector' ? { arrow: true } : {}),
          });
        // A vector is named past its middle, towards the arrow, as in the scene. A segment seen
        // end-on is a point of the drawing: its name would print over that vertex's letter.
        const share = cue.kind === 'vector' ? 0.55 : 0.5;
        const endOn = (to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2 <= near;
        if (!endOn && (cue.kind !== 'vector' || ownsCueStroke(cues, index, cue.from, cue.to, false)))
          label(cue.label, [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share], across(from, to));
        break;
      }
      case 'polygon': {
        const corners = cue.points.map((point) => vApprox(point));
        shapes.push({ id, kind: 'polygon', at: corners.map(flat), color, filled: cue.filled });
        // The outline follows the shared visibility rule, like the section's own sides.
        for (let side = 0; side < corners.length; side += 1) {
          if (!ownsCueStroke(cues, index, cue.points[side], cue.points[(side + 1) % corners.length], false)) continue;
          const spans = projectVisibilitySpans(projection, corners[side], corners[(side + 1) % corners.length]);
          for (const [piece, part] of spans.entries()) {
            shapes.push({ id: `${id}-side-${side}-${piece}`, kind: 'segment', at: [part.a, part.b], color, hidden: part.hidden });
          }
        }
        if (cue.label && corners.length > 0) {
          const centre = corners
            .map(flat)
            .reduce<Pt2>((sum, p) => [sum[0] + p[0] / corners.length, sum[1] + p[1] / corners.length], [0, 0]);
          label(cue.label, centre, DIAGONAL);
        }
        break;
      }
      case 'angle':
        angleMarkOverlay(shapes, id, cue, color, flat, projection.radius);
        break;
      // An infinite line and an unbounded plane have no finite mark to project: on the
      // flat drawing the plane of the step is the paper itself, and the scene beside the
      // drawing shows both.
      case 'line':
      case 'plane':
        break;
    }
  }
  return shapes;
}

/** The projection of the scene's angle mark (`cueShapes.ts`), and its letter outside it. */
function angleMarkOverlay(
  shapes: ProjectionOverlay[],
  id: string,
  cue: Extract<Cue, { kind: 'angle' }>,
  color: string,
  flat: (at: Vec) => Pt2,
  sceneRadius: number,
): void {
  const mark = angleMark(cue, sceneRadius);
  if (!mark) return;
  const vertex = flat(mark.vertex);
  // An angle whose plane is seen edge-on flattens into a stroke along its arms: no mark at all
  // says less than one that reads as an angle of zero.
  const arm1 = flat(vApprox(cue.toward1));
  const arm2 = flat(vApprox(cue.toward2));
  const u: Pt2 = [arm1[0] - vertex[0], arm1[1] - vertex[1]];
  const w: Pt2 = [arm2[0] - vertex[0], arm2[1] - vertex[1]];
  if (Math.abs(u[0] * w[1] - u[1] * w[0]) <= 1e-3 * Math.hypot(...u) * Math.hypot(...w)) return;
  shapes.push({ id, kind: 'angle', at: mark.stroke.map(flat), sector: mark.sector ? [vertex, ...mark.sector.map(flat)] : null, color });
  if (cue.label) {
    // Anchored on the mark itself, and stepped outwards, away from the vertex: the letter stands just
    // outside the arc it names (`cueLabelCentre`).
    const anchor = flat(mark.label.anchor);
    const away = norm([anchor[0] - vertex[0], anchor[1] - vertex[1]]) ?? DIAGONAL;
    shapes.push({ id: `${id}-label`, kind: 'label', at: anchor, away, text: cue.label, color });
  }
}
