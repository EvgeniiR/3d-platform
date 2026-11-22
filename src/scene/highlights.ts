/**
 * What the scene lights up: the halo of the selected objects and the halo of the one under the
 * pointer.
 *
 * Both are the same thing in two moods (`HaloMode`), built by one function per kind of object.
 * A new kind of object is one descriptor here, not a handful of parallel `rebuild…` methods:
 * the descriptor says how its halo is drawn and where the object is anchored on the screen.
 */

import * as THREE from 'three';
import type { Line2 } from 'three/addons/lines/Line2.js';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';

import type { SceneObjectSelection } from '../app/selection';
import { circlePath, pathSpans } from '../geometry/circle';
import { solidExtent } from '../geometry/extent';
import { faceKey } from '../geometry/sceneVisibility';
import type { CoordinateAxis } from '../model/coordinateFrame';
import { polyhedronOfEdgeId } from '../model/polyhedra';
import type { DashedLines } from './dashing';
import type { SceneGroups } from './groups';
import type { LineKit } from './lineKit';
import { fanGeometry, solidMesh, solidSurfaceMesh } from './meshes';
import { PALETTE } from './palette';
import type { BodySurface, RenderFigure, RenderSegment } from './renderFigure';

/**
 * One object of the drawing, named independently of how it was reached: by a press, by the
 * pointer resting on it, or by the inspector's selection.
 */
export type HitKey =
  | { kind: 'point'; id: string }
  /** `id` is the id of the drawn segment (`RenderSegment.id`). */
  | { kind: 'segment'; id: string }
  /** An axis of the coordinate frame, lit along the span it is drawn over. */
  | { kind: 'axis'; axis: CoordinateAxis }
  | { kind: 'polyhedron'; id: string }
  | { kind: 'face'; key: string }
  | { kind: 'polyhedron-face'; polyhedronId: string; key: string }
  | { kind: 'circle'; id: string }
  | { kind: 'section'; id: string }
  | { kind: 'polygon'; id: string }
  | { kind: 'mark'; id: string }
  /** Without a surface the whole body; with one, the part of its surface a press would take. */
  | { kind: 'body'; id: string; surface?: BodySurface };

/** `selection` is the object chosen in the inspector; `hover` the one the pointer rests on. */
type HaloMode = 'selection' | 'hover';

/** A stable text for comparing two keys. */
export function hitKeyText(key: HitKey): string {
  switch (key.kind) {
    case 'polyhedron-face':
      return `polyhedron-face:${JSON.stringify([key.polyhedronId, key.key])}`;
    case 'face':
      return `face:${key.key}`;
    case 'body':
      return `body:${key.id}:${key.surface ?? ''}`;
    case 'axis':
      return `axis:${key.axis}`;
    default:
      return `${key.kind}:${key.id}`;
  }
}

/** The object of the drawing an inspector selection stands for. */
export function selectionKey(selection: Exclude<SceneObjectSelection, { kind: 'figure' }>): HitKey {
  switch (selection.kind) {
    case 'edge':
      return { kind: 'segment', id: `topology-${selection.key}` };
    case 'polyhedron-face':
      return { kind: 'polyhedron-face', polyhedronId: selection.polyhedronId, key: faceKey(selection.ids) };
    case 'face':
      return { kind: 'face', key: faceKey(selection.ids) };
    case 'axis':
      return { kind: 'axis', axis: selection.axis };
    default:
      return { kind: selection.kind, id: selection.id };
  }
}

export interface HighlightHost {
  readonly groups: SceneGroups;
  readonly kit: LineKit;
  readonly dashing: DashedLines;
  figure(): RenderFigure;
  unit(): number;
  drawScale(): number;
  /** Whether the surface fill is on: a body is lit as a surface with it and as an outline without. */
  fillShown(): boolean;
  /** The whole line as the drawing shows it, continuation included. */
  lineSpan(segment: RenderSegment, from: THREE.Vector3, to: THREE.Vector3): [THREE.Vector3, THREE.Vector3];
  /** The span an axis is drawn over, or null while the axes are hidden: nothing is lit that is not drawn (D-073). */
  axisSpan(axis: CoordinateAxis): readonly [readonly [number, number, number], readonly [number, number, number]] | null;
  /** Points marked in the points selection, which the markers already light. */
  pointSelected(id: string): boolean;
}

interface Descriptor<K extends HitKey> {
  /** The meshes and lines that light the object, or nothing when it is no longer on the drawing. */
  halo(host: HighlightHost, key: K, mode: HaloMode): THREE.Object3D[];
  /** The place on the drawing the object is about: the menu and the measure find their place from it. */
  anchor(host: HighlightHost, key: K): THREE.Vector3 | null;
  /** A hover over the object that is selected adds nothing to the selection's own halo. */
  coveredBySelection(host: HighlightHost, key: K, selected: ReadonlySet<string>): boolean;
}

const COLOR: Record<HaloMode, number> = { selection: PALETTE.selection, hover: PALETTE.hover };

/** A line of the halo; `opacity` of null keeps the line's own. */
function lineHalo(host: HighlightHost, points: THREE.Vector3[], bold: boolean | undefined, mode: HaloMode, opacity: number | null): Line2 {
  const width = mode === 'selection' ? (bold ? 8 : 6.5) : bold ? 6 : 5;
  const line = host.kit.fatLine(points, COLOR[mode], width, false, true);
  if (opacity !== null) {
    line.material.opacity = opacity;
    line.material.transparent = true;
  }
  return line;
}

/** How far past its window a chosen plane is hinted at, as a share of the window's half-side. */
const PLANE_BEYOND = 0.6;

/**
 * A plane has no edge, so the chosen one says so: its fill dissolves past the window and its sides
 * run on in dashes. This is a hint on the drawing only, and it takes no press.
 */
function planeBeyond(host: HighlightHost, corners: readonly THREE.Vector3[], colorHex: number): THREE.Object3D[] {
  const centre = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(corners.length);
  const outer = corners.map((corner) =>
    corner
      .clone()
      .sub(centre)
      .multiplyScalar(1 + PLANE_BEYOND)
      .add(centre),
  );
  const { r, g, b } = new THREE.Color(colorHex);
  const positions: number[] = [];
  const colors: number[] = [];
  const put = (at: THREE.Vector3, alpha: number): void => {
    positions.push(at.x, at.y, at.z);
    colors.push(r, g, b, alpha);
  };
  const spans: [THREE.Vector3, THREE.Vector3][] = [];
  corners.forEach((corner, index) => {
    const next = corners[(index + 1) % corners.length];
    const nextOuter = outer[(index + 1) % corners.length];
    put(corner, 0.1);
    put(next, 0.1);
    put(nextOuter, 0);
    put(corner, 0.1);
    put(nextOuter, 0);
    put(outer[index], 0);
    const run = next
      .clone()
      .sub(corner)
      .multiplyScalar(PLANE_BEYOND / 2);
    spans.push([corner.clone().sub(run), corner], [next, next.clone().add(run)]);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  const fade = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
  );
  return [fade, host.kit.fatSegments(spans, colorHex, 3, true, false, 1.65)];
}

/** The translucent fill: over everything for a selection, behind the depth for a hover. */
function fillHalo(geometry: THREE.BufferGeometry, mode: HaloMode, selectionOpacity: number, hoverOpacity: number): THREE.Mesh {
  const fill = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial(
      mode === 'selection'
        ? { color: COLOR.selection, transparent: true, opacity: selectionOpacity, side: THREE.DoubleSide, depthTest: false }
        : { color: COLOR.hover, transparent: true, opacity: hoverOpacity, side: THREE.DoubleSide, depthWrite: false },
    ),
  );
  if (mode === 'selection') fill.renderOrder = 11;
  return fill;
}

const vectors = (corners: readonly (readonly [number, number, number])[]): THREE.Vector3[] =>
  corners.map((corner) => new THREE.Vector3(...corner));

function centreOf(corners: readonly (readonly [number, number, number])[]): THREE.Vector3 | null {
  if (corners.length === 0) return null;
  const centre = new THREE.Vector3();
  for (const corner of corners) centre.add(new THREE.Vector3(...corner));
  return centre.multiplyScalar(1 / corners.length);
}

/** The halo along the outline of a round body — on the same pieces that are drawn now. */
function outlineHalo(host: HighlightHost, id: string, mode: HaloMode): LineSegments2 | null {
  const outline = host.dashing.outline(id);
  if (!outline || outline.spans.length === 0) return null;
  const halo = host.kit.fatSegments(
    outline.spans.map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const),
    COLOR[mode],
    (mode === 'selection' ? 8 : 6) * (outline.body.bold ? 1.3 : 1),
    false,
    true,
  );
  halo.material.opacity = mode === 'selection' ? 0.5 : 0.55;
  halo.material.transparent = true;
  return halo;
}

/** The drawn sides of one polyhedron on points, found by the id they were given. */
function polyhedronSides(host: HighlightHost, id: string): RenderSegment[] {
  return host.figure().segments.filter((segment) => polyhedronOfEdgeId(segment.id) === id);
}

const segmentById = (host: HighlightHost, id: string): RenderSegment | undefined =>
  host.figure().segments.find((candidate) => candidate.id === id);

const faceOf = (host: HighlightHost, key: string) => host.figure().faces.find((candidate) => faceKey(candidate.ids) === key);

const KINDS: { [K in HitKey['kind']]: Descriptor<Extract<HitKey, { kind: K }>> } = {
  point: {
    halo(host, key, mode) {
      const figure = host.figure();
      const routeHalo = figure.segments
        .filter((segment) => segment.routePoint === key.id)
        .map((leg) => lineHalo(host, [new THREE.Vector3(...leg.a), new THREE.Vector3(...leg.b)], leg.bold, mode, 0.36));
      const point = figure.points.find((candidate) => candidate.id === key.id);
      if (!point) return routeHalo;
      if (mode === 'hover') {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(host.unit() * 0.032 * host.drawScale(), 20, 14),
          new THREE.MeshBasicMaterial({ color: PALETTE.hover, transparent: true, opacity: 0.45, depthWrite: false }),
        );
        mesh.position.set(...point.xyz);
        // Above the selection and drag markers, which are placed in the same frame.
        mesh.renderOrder = 3;
        return [...routeHalo, mesh];
      }
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(host.unit() * 0.045 * host.drawScale(), 20, 14),
        new THREE.MeshBasicMaterial({ color: PALETTE.selection, wireframe: true, depthTest: false }),
      );
      halo.position.set(...point.xyz);
      halo.renderOrder = 12;
      return [...routeHalo, halo];
    },
    anchor(host, key) {
      const figure = host.figure();
      const point = figure.points.find((candidate) => candidate.id === key.id);
      if (point) return new THREE.Vector3(...point.xyz);
      const leg = figure.segments.find((segment) => segment.routePoint === key.id);
      return leg ? new THREE.Vector3(...(leg.aId === key.id ? leg.a : leg.b)) : null;
    },
    coveredBySelection: (host, key) => host.pointSelected(key.id),
  },

  segment: {
    halo(host, key, mode) {
      const segment = segmentById(host, key.id);
      if (!segment) return [];
      const from = new THREE.Vector3(...segment.a);
      const to = new THREE.Vector3(...segment.b);
      if (from.distanceToSquared(to) < 1e-12) return [];
      // A line is lit, so the whole line is lit: the dashes included, as the picker covers them.
      const [tail, beyond] = host.lineSpan(segment, from, to);
      return [lineHalo(host, [tail, beyond], segment.bold, mode, mode === 'selection' ? 0.36 : 0.4)];
    },
    anchor(host, key) {
      const segment = segmentById(host, key.id);
      if (!segment) return null;
      return new THREE.Vector3(...segment.a).add(new THREE.Vector3(...segment.b)).multiplyScalar(0.5);
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  axis: {
    halo(host, key, mode) {
      const span = host.axisSpan(key.axis);
      if (!span) return [];
      return [
        lineHalo(host, [new THREE.Vector3(...span[0]), new THREE.Vector3(...span[1])], false, mode, mode === 'selection' ? 0.36 : 0.4),
      ];
    },
    anchor(host, key) {
      const span = host.axisSpan(key.axis);
      return span ? new THREE.Vector3(...span[0]).add(new THREE.Vector3(...span[1])).multiplyScalar(0.5) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  polyhedron: {
    halo(host, key, mode) {
      // Every side is lit, exactly as a lit section lights its whole outline.
      return polyhedronSides(host, key.id).map((side) =>
        lineHalo(host, [new THREE.Vector3(...side.a), new THREE.Vector3(...side.b)], side.bold, mode, 0.36),
      );
    },
    anchor(host, key) {
      const sides = polyhedronSides(host, key.id);
      if (sides.length === 0) return null;
      const centre = new THREE.Vector3();
      for (const side of sides) centre.add(new THREE.Vector3(...side.a)).add(new THREE.Vector3(...side.b));
      return centre.multiplyScalar(1 / (2 * sides.length));
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  'polyhedron-face': {
    halo(host, key, mode) {
      const face = host
        .figure()
        .polyhedra.find((body) => body.id === key.polyhedronId)
        ?.faces.find((face) => faceKey(face.ids) === key.key);
      if (!face || face.corners.length < 3) return [];
      const fill = fillHalo(fanGeometry(face.corners), mode, 0.16, 0.3);
      if (mode === 'hover') return [fill];
      const corners = vectors(face.corners);
      return [fill, host.kit.fatLine([...corners, corners[0]], PALETTE.selection, 5, false, true)];
    },
    anchor(host, key) {
      const face = host
        .figure()
        .polyhedra.find((body) => body.id === key.polyhedronId)
        ?.faces.find((face) => faceKey(face.ids) === key.key);
      return face ? centreOf(face.corners) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },
  face: {
    halo(host, key, mode) {
      const face = faceOf(host, key.key);
      if (!face || face.corners.length < 3) return [];
      const fill = fillHalo(fanGeometry(face.corners), mode, 0.16, 0.3);
      if (mode === 'hover') return [fill];
      // The ordinary fill nearly merges with the background, so hover is the fill alone and
      // a selection also gets the outline.
      const corners = vectors(face.corners);
      return [fill, host.kit.fatLine([...corners, corners[0]], PALETTE.selection, 5, false, true)];
    },
    anchor(host, key) {
      const face = faceOf(host, key.key);
      return face ? centreOf(face.corners) : null;
    },
    coveredBySelection: () => false,
  },

  circle: {
    halo(host, key, mode) {
      const circle = host.figure().circles.find((candidate) => candidate.id === key.id);
      if (!circle) return [];
      const spans = pathSpans(circlePath(circle.center, circle.normal, circle.radius));
      const width = mode === 'selection' ? (circle.bold ? 8 : 6.5) : circle.bold ? 6 : 5;
      const halo = host.kit.fatSegments(
        spans.map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const),
        COLOR[mode],
        width,
        false,
        true,
      );
      halo.material.opacity = mode === 'selection' ? 0.42 : 0.4;
      halo.material.transparent = true;
      return [halo];
    },
    anchor(host, key) {
      const circle = host.figure().circles.find((candidate) => candidate.id === key.id);
      return circle ? new THREE.Vector3(...circle.center) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  polygon: {
    halo(host, key, mode) {
      const polygon = host.figure().polygons?.find((candidate) => candidate.id === key.id);
      if (!polygon) return [];
      const corners = vectors(polygon.corners);
      return [
        fillHalo(fanGeometry(polygon.corners), mode, 0.16, 0.22),
        lineHalo(host, [...corners, corners[0]], polygon.bold, mode, mode === 'selection' ? null : 0.4),
      ];
    },
    anchor(host, key) {
      const polygon = host.figure().polygons?.find((candidate) => candidate.id === key.id);
      return polygon ? centreOf(polygon.corners) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  section: {
    halo(host, key, mode) {
      // A section has two drawn parts, and the halo repeats both: the outline and the fill. The
      // fill stays on the drawing when «Surface fill» is off, so the halo lights exactly what is drawn.
      const section = host.figure().sections.find((candidate) => candidate.id === key.id);
      if (!section || section.corners.length < 2) return [];
      const parts: THREE.Object3D[] = [];
      if (section.corners.length >= 3) parts.push(fillHalo(fanGeometry(section.corners), mode, 0.16, 0.22));
      // The outline goes round the whole polygon, including a side left to somebody else's
      // line: what is lit is the section, and a gap in its outline would read as another shape.
      const corners = vectors(section.corners);
      parts.push(lineHalo(host, [...corners, corners[0]], section.bold, mode, mode === 'selection' ? null : 0.4));
      if (section.window && mode === 'selection') parts.push(...planeBeyond(host, corners, section.color));
      return parts;
    },
    anchor(host, key) {
      const section = host.figure().sections.find((candidate) => candidate.id === key.id);
      return section ? centreOf(section.corners) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  mark: {
    halo(host, key, mode) {
      // Every stroke of the mark is lit, and nothing else: the lines it speaks of keep their own look.
      const mark = host.figure().marks.find((candidate) => candidate.id === key.id);
      if (!mark) return [];
      return mark.strokes
        .filter((stroke) => stroke.length >= 2)
        .map((stroke) => lineHalo(host, vectors(stroke), false, mode, mode === 'selection' ? 0.4 : 0.45));
    },
    anchor(host, key) {
      const mark = host.figure().marks.find((candidate) => candidate.id === key.id);
      return mark ? new THREE.Vector3(...mark.anchor) : null;
    },
    coveredBySelection: (_host, key, selected) => selected.has(hitKeyText(key)),
  },

  body: {
    halo(host, key, mode) {
      // With the surface fill off there is no surface on the drawing and nothing to light but the
      // outline — the very one by which a body in wireframe view is also picked. A part of the
      // surface (a base, the lateral surface) is not told apart there, because it is not drawn.
      if (!host.fillShown()) {
        const outline = outlineHalo(host, key.id, mode);
        return outline ? [outline] : [];
      }
      const body = host.figure().bodies.find((candidate) => candidate.id === key.id);
      const mesh = body ? (key.surface ? solidSurfaceMesh(body.solid, key.surface) : solidMesh(body.solid)) : null;
      if (!mesh) return [];
      mesh.material = new THREE.MeshBasicMaterial(
        mode === 'selection'
          ? { color: COLOR.selection, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthTest: false }
          : { color: COLOR.hover, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false },
      );
      if (mode === 'selection') mesh.renderOrder = 11;
      return [mesh];
    },
    anchor(host, key) {
      const body = host.figure().bodies.find((candidate) => candidate.id === key.id);
      if (!body) return null;
      const box = new THREE.Box3();
      for (const at of solidExtent(body.solid)) box.expandByPoint(new THREE.Vector3(...at));
      return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
    },
    coveredBySelection: () => false,
  },
};

/** The one place the descriptors are called through: the union of keys does not narrow by itself. */
function descriptor(key: HitKey): Descriptor<HitKey> {
  return KINDS[key.kind] as unknown as Descriptor<HitKey>;
}

export class Highlights {
  /** The object the pointer rests on, or the point a finger holds; one at a time. */
  hovered: HitKey | null = null;
  private selected: HitKey[] = [];

  constructor(private readonly host: HighlightHost) {}

  /** The first selected object, or null. */
  get primary(): HitKey | null {
    return this.selected[0] ?? null;
  }

  /** The inspector's selection changed. */
  setSelection(selections: readonly SceneObjectSelection[]): void {
    this.selected = selections.flatMap((selection) => (selection.kind === 'figure' ? [] : [selectionKey(selection)]));
    this.rebuild();
  }

  /** Moves the hover; false when it already was there. */
  setHovered(next: HitKey | null): boolean {
    const was = this.hovered ? hitKeyText(this.hovered) : '';
    if (was === (next ? hitKeyText(next) : '')) return false;
    this.hovered = next;
    this.rebuildHover();
    return true;
  }

  /** The figure or the camera-independent settings changed: both halos are drawn again. */
  rebuild(): void {
    this.rebuildSelection();
    this.rebuildHover();
  }

  /** The halo of an unfilled body holds on to its outline and follows it when it is recomputed. */
  refreshOutline(): void {
    if (this.host.fillShown()) return;
    if (this.hovered?.kind === 'body') this.rebuildHover();
    if (this.selected.some((key) => key.kind === 'body')) this.rebuildSelection();
  }

  /** The place on the drawing the object is about (`null` when it is gone). */
  anchorOf(key: HitKey): THREE.Vector3 | null {
    return descriptor(key).anchor(this.host, key);
  }

  private addHalo(group: THREE.Group, key: HitKey, mode: HaloMode): void {
    // A selection or hover may outlive its render object; an empty halo is normal.
    for (const part of descriptor(key).halo(this.host, key, mode)) group.add(part);
  }

  private rebuildSelection(): void {
    const { groups, kit } = this.host;
    kit.clear(groups.selection);
    for (const key of this.selected) this.addHalo(groups.selection, key, 'selection');
  }

  private rebuildHover(): void {
    const { groups, kit } = this.host;
    kit.clear(groups.hover);
    const key = this.hovered;
    if (!key) return;
    const chosen = new Set(this.selected.map(hitKeyText));
    if (descriptor(key).coveredBySelection(this.host, key, chosen)) return;
    this.addHalo(groups.hover, key, 'hover');
  }
}
