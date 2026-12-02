/**
 * Solid and dashed copies of every drawn line, and which pieces of each are shown from the camera.
 *
 * Each line is built twice, solid and dashed, and visibility is toggled: a material's `dashed` is a
 * define in the shader, and changing it on every camera turn would rebuild the program several times
 * per revolution. The pieces come from the one visibility rule (`geometry/sceneVisibility.ts`) and are
 * recomputed only when the eye has really moved.
 */

import type * as THREE from 'three';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { centroid, type Vec } from '../geometry/vec';
import {
  edgeSpans,
  faceCirclePieces,
  lineSpans,
  pointHidden,
  sceneVisibility,
  shellSideSpans,
  solidOutline,
  surfaceArcHidden,
  surfacePointHidden,
  type SceneVisibility,
  type Span,
} from '../geometry/sceneVisibility';
import type { Eye } from '../geometry/visible';
import type { LineKit } from './lineKit';
import { sameEye } from './parallelCamera';
import type { RenderBody, RenderCircle, RenderFigure, RenderSection, RenderSegment, RenderSolid } from './renderFigure';

/** What the dashing needs of the viewport that owns it. */
export interface DashingHost {
  readonly kit: LineKit;
  figure(): RenderFigure;
  /** Whether lines hidden by the body are drawn dashed (otherwise a drawn-through wireframe). */
  dashed(): boolean;
  eye(): Eye;
  unit(): number;
  /** The outline pieces were recomputed: a highlight that holds on to them follows. */
  outlinesChanged(): void;
}

/** The pieces of one line that go to its solid copy and to its dashed copy. */
export interface LinePieces {
  solid: [Vec, Vec][];
  dashed: [Vec, Vec][];
}

/**
 * Which pieces of a line are drawn solid and which dashed.
 *
 * A line the teacher made dashed is dashed over its whole length, whether or not the body hides
 * it and whether or not the "hidden lines dashed" flag is on: the dash is its own look, not the
 * statement "hidden from here". Every other line is solid when the flag is off and is cut by the
 * visibility spans when it is on; `spans` is asked only then, because working them out is the
 * costly part.
 */
export function routeLinePieces(
  line: { from: Vec; to: Vec; dashed: boolean },
  hiddenLinesDashed: boolean,
  spans: () => readonly Span[],
): LinePieces {
  const whole: [Vec, Vec][] = [[line.from, line.to]];
  if (line.dashed) return { solid: [], dashed: whole };
  if (!hiddenLinesDashed) return { solid: whole, dashed: [] };
  const pairs = (hidden: boolean): [Vec, Vec][] =>
    spans()
      .filter((span) => span.hidden === hidden)
      .map((span) => [span.from, span.to]);
  return { solid: pairs(false), dashed: pairs(true) };
}

export class DashedLines {
  /** Solid and dashed copies of each line: visibility is toggled, not the material. */
  readonly lines: {
    segment: RenderSegment;
    from: Vec;
    to: Vec;
    solid: LineSegments2;
    dashed: LineSegments2;
    arrow: THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial> | null;
  }[] = [];
  /** The sides of the solution's polygons are split into visible and hidden parts. */
  readonly cueLines: { from: Vec; to: Vec; solid: LineSegments2; dashed: LineSegments2 }[] = [];
  /**
   * The outline of round bodies. It depends on where one looks from, so it is recomputed
   * together with the dashing rather than built once with the figure.
   */
  readonly bodyOutlines: {
    body: RenderBody;
    solid: LineSegments2;
    dashed: LineSegments2;
    /** The outline pieces drawn now: they are clicked, and the body is picked through them. */
    spans: [Vec, Vec][];
  }[] = [];

  /** The circles of faces, in chords: each chord is solid or dashed by the shared rule. */
  readonly circleLines: {
    circle: RenderCircle;
    spans: [Vec, Vec][];
    solid: LineSegments2;
    dashed: LineSegments2;
  }[] = [];
  /**
   * The section sides: each is cut by the general visibility rule, like a drawn segment.
   *
   * The section lies inside the body, so its far half is hidden — exactly as for a diagonal —
   * and it becomes dashed by the same code, not by a second rule.
   */
  readonly sectionLines: {
    from: Vec;
    to: Vec;
    solid: LineSegments2;
    dashed: LineSegments2;
    /** A piece of the circle of a round section: it has its own visibility rule. */
    arc?: RenderSection['circle'];
    /** A span of the curve of an oblique section, with a point of the curve at its middle: the same rule. */
    surface?: { solid: RenderSolid; bodyId: string; mid: Vec };
  }[] = [];
  /**
   * The eye the dashing was last worked out for (`sameEye` decides when it is stale);
   * `null` asks for it to be worked out again.
   */
  private dashedEye: Eye | null = null;
  /** The eye a round body's outline was last worked out for while dashing is off. */
  private outlineEye: Eye | null = null;

  constructor(private readonly host: DashingHost) {}

  /** The figure is rebuilt: its lines are gone. The cue lines are the cue layer's own. */
  clearFigureLines(): void {
    this.lines.length = 0;
    this.bodyOutlines.length = 0;
    this.sectionLines.length = 0;
    this.circleLines.length = 0;
  }

  /** The next `apply` works the pieces out again, whatever the eye. */
  invalidate(): void {
    this.dashedEye = null;
  }

  /** Work everything out again now. */
  refresh(): void {
    this.dashedEye = null;
    this.apply();
  }

  outline(bodyId: string): (typeof this.bodyOutlines)[number] | undefined {
    return this.bodyOutlines.find((candidate) => candidate.body.id === bodyId);
  }

  /**
   * What is hidden by the body and what is visible. The rule is shared with the callout drawing
   * (`geometry/visible.ts`), so an edge that is dashed on the drawing does not turn out
   * solid in the scene next to it.
   *
   * Recomputed only when the camera has really moved: for edges the facing of the faces is
   * enough, while arbitrary lines are cut at the occlusion boundaries.
   */
  apply(): void {
    if (
      this.lines.length === 0 &&
      this.cueLines.length === 0 &&
      this.circleLines.length === 0 &&
      this.sectionLines.length === 0 &&
      this.bodyOutlines.length === 0
    )
      return;

    if (!this.host.dashed()) {
      for (const line of this.lines) {
        const pieces = routeLinePieces({ from: line.from, to: line.to, dashed: line.segment.dashed === true }, false, () => []);
        this.host.kit.setLineSegments(line.solid, pieces.solid);
        this.host.kit.setLineSegments(line.dashed, pieces.dashed);
        if (line.arrow) line.arrow.material.opacity = 1;
      }
      for (const line of this.cueLines) {
        this.host.kit.setLineSegments(line.solid, [[line.from, line.to]]);
        line.dashed.visible = false;
      }
      for (const circle of this.circleLines) {
        this.host.kit.setLineSegments(circle.solid, circle.spans);
        circle.dashed.visible = false;
      }
      for (const side of this.sectionLines) {
        this.host.kit.setLineSegments(side.solid, [[side.from, side.to]]);
        side.dashed.visible = false;
      }
      // The body's outline depends on the camera even without dashing: there will be no dotted
      // line, but the outline itself must stay in place, so it is computed by the same code.
      this.updateBodyOutlines(false);
      this.dashedEye = null;
      return;
    }

    const eye = this.host.eye();
    if (sameEye(this.dashedEye, eye, this.host.unit() * 1e-3)) return;
    this.dashedEye = eye;

    const visibility = this.visibility(eye);
    const toPairs = (spans: readonly Span[], hidden: boolean): [Vec, Vec][] =>
      spans.filter((span) => span.hidden === hidden).map((span) => [span.from, span.to]);

    for (const line of this.lines) {
      const { segment } = line;
      // A polyhedron's own edge is decided by the facing of its faces, but a round body
      // nearby may hide it too — then the edge is cut by the general rule, like a construction.
      const pieces = routeLinePieces({ from: line.from, to: line.to, dashed: segment.dashed === true }, true, () =>
        segment.kind === 'edge'
          ? edgeSpans(visibility, segment.aId, segment.bId, line.from, line.to)
          : segment.polyhedron !== undefined
            ? shellSideSpans(visibility, segment.polyhedron, segment.aId, segment.bId, line.from, line.to)
            : lineSpans(visibility, line.from, line.to),
      );
      this.host.kit.setLineSegments(line.solid, pieces.solid);
      this.host.kit.setLineSegments(line.dashed, pieces.dashed);
      if (line.arrow) line.arrow.material.opacity = pointHidden(visibility, segment.b) ? 0.45 : 1;
    }

    for (const line of this.cueLines) {
      const spans = lineSpans(visibility, line.from, line.to);
      this.host.kit.setLineSegments(line.solid, toPairs(spans, false));
      this.host.kit.setLineSegments(line.dashed, toPairs(spans, true));
    }

    // A section side is an ordinary line inside the body, and it is cut by the same rule as
    // a drawn segment: the half going behind the far faces becomes dashed. A side of a round
    // section lies on the surface of its own body, so that body hides half of it by itself.
    for (const side of this.sectionLines) {
      const spans = side.surface
        ? [
            {
              from: side.from,
              to: side.to,
              hidden: surfacePointHidden(visibility, side.surface.solid, side.surface.mid, side.surface.bodyId),
            },
          ]
        : side.arc
          ? [
              {
                from: side.from,
                to: side.to,
                hidden: surfaceArcHidden(visibility, side.arc.solid, side.arc, side.from, side.to, side.arc.bodyId),
              },
            ]
          : lineSpans(visibility, side.from, side.to);
      this.host.kit.setLineSegments(side.solid, toPairs(spans, false));
      this.host.kit.setLineSegments(side.dashed, toPairs(spans, true));
    }

    for (const { circle, solid, dashed } of this.circleLines) {
      const pieces = faceCirclePieces(visibility, circle);
      this.host.kit.setLineSegments(solid, toPairs(pieces, false));
      this.host.kit.setLineSegments(dashed, toPairs(pieces, true));
    }

    this.updateBodyOutlines(true);
  }

  /** The occluders of the figure drawn now, seen from `eye`. */
  private visibility(eye: Eye): SceneVisibility {
    const faces = this.host.figure().faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] }));
    const centre = centroid(
      this.host
        .figure()
        .points.filter((p) => p.role === 'vertex')
        .map((p) => p.xyz as Vec),
    );
    const { bodies, polyhedra } = this.host.figure();
    return sceneVisibility({ faces, centre, solids: bodies.map((body) => body.solid) }, eye, {
      bodyIds: bodies.map((body) => body.id),
      shells: polyhedra,
      containment: this.host.figure().containment,
    });
  }

  /**
   * A round body's outline depends on where the camera looks from even when nothing is
   * dashed, so with dashing off the frame loop still recomputes it when the eye moves.
   */
  follow(): void {
    if (this.bodyOutlines.length === 0) return;
    const eye = this.host.eye();
    if (sameEye(this.outlineEye, eye, this.host.unit() * 1e-3)) return;
    this.outlineEye = eye;
    this.updateBodyOutlines(false);
  }

  /**
   * The outline of round bodies for the current camera.
   *
   * The silhouette generators are the body's edge: visible unless a body in front of this one, that
   * does not contain it, covers them. The base circles are half hidden by the body itself, and there is
   * no way to split them analytically: the boundary passes where the circle touches the silhouette. So
   * the circle goes as a polyline, and each of its pieces asks the shared visibility rule.
   */
  private updateBodyOutlines(dashed: boolean): void {
    if (this.bodyOutlines.length === 0) return;
    const visibility = this.visibility(this.host.eye());

    for (const outline of this.bodyOutlines) {
      const { segments, rings } = solidOutline(visibility, outline.body.solid, outline.body.id);
      const pieces = [...segments, ...rings.flat()];
      const visible: [Vec, Vec][] = pieces.filter((piece) => !piece.hidden).map((piece): [Vec, Vec] => [piece.from, piece.to]);
      const covered: [Vec, Vec][] = pieces.filter((piece) => piece.hidden).map((piece): [Vec, Vec] => [piece.from, piece.to]);

      this.host.kit.setLineSegments(outline.solid, dashed ? visible : [...visible, ...covered]);
      this.host.kit.setLineSegments(outline.dashed, dashed ? covered : []);
      outline.spans = [...visible, ...covered];
    }

    this.host.outlinesChanged();
  }
}
