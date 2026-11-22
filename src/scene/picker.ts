/**
 * What is under a screen point: the nearest point, line, circle, section, face or round body, by
 * the rules of what takes a press first (D-073, D-092).
 *
 * A point, a line, a circle and a body outline are searched on screen, within a radius that grows
 * for a finger; a face and a fill are resolved by a ray through invisible pickers (`groups.pick`).
 */

import * as THREE from 'three';

import { pickRadiusPx } from '../input/gesture';
import type { CoordinateAxis } from '../model/coordinateFrame';
import { bodyKey, FIGURE_KEY, polyhedronKey, strictlyContains, type Containment } from '../geometry/containment';
import type { Vec } from '../geometry/vec';
import { pickCircleOnScreen, sectionBoundaryPickTargets } from './circlePicking';
import type { HitKey } from './highlights';
import type { RenderBody, RenderFigure, RenderSegment } from './renderFigure';
import { choosePoint, type ScreenCandidate } from './screenPick';
import { chooseSegment, markTakesPress, type PickSpan } from './segmentPick';
import { gridHit } from './gridPick';
import type { AxisPickSpan } from './axes';
import { faceKey } from '../geometry/sceneVisibility';
import type { BodyPreview } from './renderFigure';
import type { PickKind, Projection } from './view';

/** What a screen point is on, with the place on the object itself. */
export type PickedHit =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; pointIds: string[]; segmentId: string; segmentKind: RenderSegment['kind']; at: [number, number, number] }
  | { kind: 'axis'; axis: CoordinateAxis; at: [number, number, number] }
  | { kind: 'grid'; at: [number, number, number] }
  | { kind: 'circle'; id: string; at: [number, number, number] }
  | { kind: 'section'; id: string; at: [number, number, number] }
  | { kind: 'polygon'; id: string; at: [number, number, number] }
  | { kind: 'mark'; id: string; at: [number, number, number] }
  | { kind: 'polyhedron'; id: string; at: [number, number, number] }
  | { kind: 'polyhedron-face'; polyhedronId: string; pointIds: string[]; at: [number, number, number] }
  | { kind: 'face'; pointIds: string[]; corners: [number, number, number][]; at: [number, number, number] }
  | { kind: 'body'; id: string; at: [number, number, number] };

/** Everything a press can hit at all: this order answers whether the pointer is over emptiness. */
export const ANY_PICK: readonly PickKind[] = [
  'mark',
  'point',
  'segment',
  'axis',
  'circle',
  'section',
  'polygon',
  'polyhedron-face',
  'polyhedron',
  'body',
  'face',
];

/** The object a hit lights while the pointer rests on it; a body only where a press would take a part of its surface. */
export function hoverKey(hit: PickedHit, bodyPreview: BodyPreview | null): HitKey | null {
  switch (hit.kind) {
    case 'point':
    case 'circle':
    case 'section':
    case 'polygon':
    case 'polyhedron':
    case 'mark':
      return { kind: hit.kind, id: hit.id };
    case 'polyhedron-face':
      return { kind: 'polyhedron-face', polyhedronId: hit.polyhedronId, key: faceKey(hit.pointIds) };
    case 'segment':
      return { kind: 'segment', id: hit.segmentId };
    case 'axis':
      return { kind: 'axis', axis: hit.axis };
    case 'grid':
      return null;
    case 'face':
      return { kind: 'face', key: faceKey(hit.pointIds) };
    case 'body':
      return bodyPreview ? { kind: 'body', id: hit.id, surface: bodyPreview.surface } : null;
  }
}

/**
 * Whether a hit of this kind occupies an area of the screen. An area is a fill: a face and the
 * surface of a round body. Such targets compete by depth, and the nearest wins. The rest are
 * thin targets: a point, a line and an outline have their own place on the drawing, and they are
 * aimed at exactly there, whatever the depth it lies at (D-073). A body outline is thin and is
 * therefore found not by a ray but by screen position — `pickBodyOutline`.
 */
function filledArea(kind: PickKind): boolean {
  return kind === 'face' || kind === 'body';
}

/** The body an area hit belongs to, as `Containment` names it; a section's fill belongs to none. */
function areaBodyKey(userData: { kind?: unknown; id?: unknown }): string | null {
  switch (userData.kind) {
    case 'face':
      return FIGURE_KEY;
    case 'body':
      return bodyKey(userData.id as string);
    case 'polyhedron':
      return polyhedronKey(userData.id as string);
    default:
      return null;
  }
}

/**
 * The area hits that remain once a body that contains the body of another hit is dropped: what is
 * drawn inside a body is drawn over it, so a press there goes to the inner one (D-073). Identical
 * bodies do not contain each other here, and the order of the hits is kept.
 */
function withoutContainers<T extends { object: { userData: { kind?: unknown; id?: unknown } } }>(
  hits: readonly T[],
  containment: Containment,
): T[] {
  const keys = hits.map((hit) => areaBodyKey(hit.object.userData));
  return hits.filter((_, index) => {
    const own = keys[index];
    return own === null || !keys.some((other) => other !== null && strictlyContains(containment, own, other));
  });
}

/** What fraction of the segment on screen is closest to the pointer: it is also the place on the line itself. */
function shareAlong(a: readonly [number, number], b: readonly [number, number], at: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  if (length < 1e-12) return 0;
  return Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / length));
}

/**
 * How near, in pixels, a press is to the drawn side of a plane's window for the side to take it ahead of the
 * window's own area and of every other window's: the line as drawn (it is 3.6 px thick) and a few pixels of aim.
 */
const WINDOW_EDGE_PX = 6;

export interface PickerHost {
  readonly element: HTMLElement;
  /** The invisible pickers of the figure (`userData.kind` says what each one stands for). */
  readonly pickGroup: THREE.Group;
  figure(): RenderFigure;
  /** Whether the surface fill is on: without it a face is no longer a click area. */
  fillShown(): boolean;
  unit(): number;
  view(): THREE.Camera;
  projection(): Projection;
  eyePosition(): THREE.Vector3;
  bodyOutlines(): readonly { body: RenderBody; spans: readonly (readonly [Vec, Vec])[] }[];
  /** While the figure is unfolded its pickers belong to the folded one, and nothing can be hit. */
  folded(): boolean;
}

export class ScenePicker {
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  /**
   * Every drawn line as it is clicked: the segment itself, or the stretch a continued line is
   * drawn over. Lines have no extent for a ray, so they are searched on screen (`segmentPick`).
   */
  readonly segmentSpans: PickSpan[] = [];
  /** The strokes of the teacher's marks as they are clicked: a mark is found by any of its strokes, on screen, like a line. */
  readonly markSpans: PickSpan[] = [];
  /** The axes as they are clicked: empty while the axes are hidden, so a hidden axis is no active area (D-073). */
  axisSpans: readonly AxisPickSpan[] = [];
  /** The half-side of the grid while it is a target (a figureless scene with the grid drawn), else null: a hidden grid is no active area. */
  gridHalf: { x: number; y: number } | null = null;

  constructor(private readonly host: PickerHost) {}

  /** The ray last aimed. */
  get ray(): THREE.Ray {
    return this.raycaster.ray;
  }

  /** Aim the ray by the pointer position. */
  aim(event: Pick<PointerEvent, 'clientX' | 'clientY'>): void {
    const rect = this.host.element.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.host.view());
  }

  pick(event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>, kinds: readonly PickKind[], pickRoutes = true): PickedHit | null {
    // While the figure is unfolded, its transformed copy is on screen, and the pickers remain
    // from the folded one. They cannot be clicked: you would hit not where you aimed.
    if (this.host.folded()) return null;

    this.aim(event);
    const rays = this.raycaster.intersectObjects(this.host.pickGroup.children, false);
    // The fill is off — the surface has left the drawing and stopped being a click area:
    // lines and points become reachable behind it, and it no longer accepts a point itself.
    const hits = rays.filter((hit) => {
      const kind = hit.object.userData.kind as PickKind;
      const window = kind === 'section' && hit.object.userData.window === true && kinds.includes('window');
      if (!kinds.includes(kind) && !window && !(kind === 'polyhedron' && kinds.includes('polyhedron-face'))) return false;
      // «Surface fill» removes the body's surface from the drawing, not the section: it is
      // drawn in both cases and therefore remains a target in both (D-073).
      if (kind === 'section') return true;
      // The fill of a polyhedron on points is a region: without "Fill surfaces" it is not drawn.
      if (kind === 'polyhedron') return this.host.fillShown();
      return this.host.fillShown() || !filledArea(kind);
    });

    // A point is searched on screen: its zone must not shrink as the figure recedes.
    // The rest is resolved by the raycast — an edge and a face have real extent.
    if (kinds.includes('point')) {
      const id = this.pickPointOnScreen(event, rays);
      if (id !== null) return { kind: 'point', id };
    }

    const rect = this.host.element.getBoundingClientRect();
    const view = this.host.view();
    const onScreen = (point: Vec): [number, number] | null => {
      const projected = new THREE.Vector3(...point).project(view);
      return projected.z > 1 ? null : [rect.left + ((projected.x + 1) * rect.width) / 2, rect.top + ((1 - projected.y) * rect.height) / 2];
    };
    // A finger's wider reach finds a line that a mouse would miss, but not across the area of a plane's window: a press
    // on that area takes the plane, and a line takes it only within the mouse's reach, as drawn.
    const overWindow = hits.some(
      (hit) => hit.object.userData.kind === 'section' && hit.object.userData.area === true && hit.object.userData.window === true,
    );
    // (Read field by field: a real PointerEvent keeps its coordinates on the prototype, and a spread would drop them.)
    const lineEvent = overWindow ? { clientX: event.clientX, clientY: event.clientY, pointerType: 'mouse' } : event;
    const figure = this.host.figure();
    const circleTargets = kinds.includes('window') ? [...figure.circles, ...sectionBoundaryPickTargets(figure.sections)] : figure.circles;
    const circleHit = kinds.includes('circle')
      ? pickCircleOnScreen(circleTargets, [event.clientX, event.clientY], onScreen, pickRadiusPx(lineEvent.pointerType))
      : null;

    // First the thin targets, in kind order and at any depth: their place on the screen
    // is a drawn line, and a click on it is unambiguous even if the line passes
    // inside the body or behind a face.
    for (const kind of kinds) {
      if (kind === 'body') {
        const outline = this.pickBodyOutline(lineEvent);
        if (outline) return outline;
      }
      if (kind === 'circle') {
        if (circleHit) return { kind: 'circle', id: circleHit.id, at: circleHit.at };
        continue;
      }
      if (kind === 'mark') {
        const mark = this.pickMarkOnScreen(lineEvent);
        if (mark) {
          const line = kinds.includes('segment')
            ? this.pickSegmentOnScreen({ clientX: event.clientX, clientY: event.clientY, pointerType: 'mouse' })
            : null;
          if (markTakesPress(line?.distance ?? null)) return mark;
        }
        continue;
      }
      if (kind === 'section' || kind === 'window' || kind === 'polygon') {
        const target = kind === 'polygon' ? 'polygon' : 'section';
        // The section outline is a thin target with line priority; its fill competes
        // by depth below, together with the faces and the bodies.
        const outline = hits.find(
          (h) => h.object.userData.kind === target && h.object.userData.area !== true && h.object.userData.window !== true,
        );
        if (outline) {
          return {
            kind: target,
            id: outline.object.userData.id as string,
            at: [outline.point.x, outline.point.y, outline.point.z],
          };
        }
        // The side of a plane's window takes a press only on its drawn line; anywhere else the area under the press decides.
        const edge = target === 'section' ? this.pickWindowEdge(event, kinds, WINDOW_EDGE_PX) : null;
        if (edge) return edge;
        continue;
      }
      if (filledArea(kind)) continue;
      if (kind === 'axis') {
        const axis = this.pickAxisOnScreen(lineEvent);
        if (axis) return { kind: 'axis', axis: axis.id, at: axis.at };
        continue;
      }
      if (kind === 'point') {
        const hit = hits.find((h) => h.object.userData.kind === kind);
        if (hit) return { kind: 'point', id: hit.object.userData.id as string };
        continue;
      }
      if (kind !== 'segment') continue;
      const chosen = this.pickSegmentOnScreen(lineEvent, pickRoutes);
      if (!chosen) continue;
      // A round body's circle that is nearer to the pointer than this line takes the press.
      if (circleHit && circleHit.distance + 0.01 < chosen.distance) return { kind: 'circle', id: circleHit.id, at: circleHit.at };
      if (chosen.segment.routePoint !== undefined) return { kind: 'point', id: chosen.segment.routePoint };
      return {
        kind: 'segment',
        pointIds: [chosen.segment.aId, chosen.segment.bId],
        segmentId: chosen.segment.id,
        segmentKind: chosen.segment.kind,
        at: chosen.at,
      };
    }

    /*
     * A construction stands over the figure, and the press goes to it.
     *
     * Fills otherwise compete by depth — the nearest covers the rest and takes the press —
     * but a section can never win that contest: the cut lies inside the body, so a near
     * face is always in front of it. It is nonetheless drawn *over* that face: a
     * translucent surface hides no polygon, the class is looking at the cut, and not one
     * press inside the drawn section ever reached it. So the order here is by kind and not
     * by depth: the nearest section fill first, the figure's own surfaces after it. The
     * face stays available outside the cut — where it is the thing on view (D-092).
     *
     * A face turned away from a convex body has no screen area of its own, so a press into
     * it is ambiguous by construction.
     *
     * The fill of a polyhedron on points comes right after the section's: an inner body is
     * always behind a near face of the figure, so by depth it could never win, yet it is
     * drawn over that face. Ordinary selection names its nearest face; body captures retain the whole object.
     *
     * One rule for every nesting: a body that contains the body of another hit is out of the contest
     * (`withoutContainers`), since the inner one is drawn over it — a sphere in a cube takes the press
     * inside its outline, the cube face outside it; a cube in a sphere, the other way round.
     */
    const areas = withoutContainers(hits, this.host.figure().containment);
    // Beside a body the area of a plane's window is no cover over it (D-103): every tool reaches the fill only where no area
    // of a body is under the press (a filled surface is a region, D-073), and over a body the window is reached by its drawn side.
    const beside = figure.faces.length > 0 || figure.bodies.length > 0 || figure.polyhedra.length > 0;
    const windowArea = (hit: { object: { userData: Record<string, unknown> } }): boolean =>
      hit.object.userData.kind === 'section' && hit.object.userData.window === true && hit.object.userData.area === true;
    const sectionArea = areas.find((hit) => hit.object.userData.area === true && !(beside && windowArea(hit)));
    const shellArea = areas.find((hit) => hit.object.userData.kind === 'polyhedron');
    const surface =
      sectionArea ??
      shellArea ??
      areas.find((hit) => filledArea(hit.object.userData.kind as PickKind)) ??
      (beside ? areas.find(windowArea) : undefined);
    if (!surface) {
      // Under no area: the side of a window nearest to the press, within the reach of the pointer.
      return this.pickWindowEdge(event, kinds, pickRadiusPx(event.pointerType)) ?? this.pickGrid(kinds);
    }
    const at: [number, number, number] = [surface.point.x, surface.point.y, surface.point.z];
    if (surface.object.userData.kind === 'body') {
      return { kind: 'body', id: surface.object.userData.id as string, at };
    }
    const planarKind = surface.object.userData.kind;
    if (planarKind === 'section' || planarKind === 'polygon') {
      return { kind: planarKind, id: surface.object.userData.id as string, at };
    }
    if (surface.object.userData.kind === 'polyhedron') {
      if (kinds.includes('polyhedron-face') && surface.object.userData.ids)
        return {
          kind: 'polyhedron-face',
          polyhedronId: surface.object.userData.id as string,
          pointIds: surface.object.userData.ids as string[],
          at,
        };
      return { kind: 'polyhedron', id: surface.object.userData.id as string, at };
    }
    return {
      kind: 'face',
      pointIds: surface.object.userData.ids as string[],
      corners: surface.object.userData.corners as [number, number, number][],
      at,
    };
  }

  /**
   * The nearest side of a plane's window within `radius` pixels of the press, searched on the screen like a line:
   * a side is a drawn line, and its strip must not reach over the area of another window (two windows crossing at
   * a shallow angle lie within a few pixels of each other's sides all along).
   */
  private pickWindowEdge(event: Pick<PointerEvent, 'clientX' | 'clientY'>, kinds: readonly PickKind[], radius: number): PickedHit | null {
    if (!kinds.includes('section') && !kinds.includes('window')) return null;
    const rect = this.host.element.getBoundingClientRect();
    const view = this.host.view();
    const onScreen = (point: Vec): [number, number] | null => {
      const projected = new THREE.Vector3(...point).project(view);
      return projected.z > 1 ? null : [rect.left + ((projected.x + 1) * rect.width) / 2, rect.top + ((1 - projected.y) * rect.height) / 2];
    };
    const press: [number, number] = [event.clientX, event.clientY];
    let best: { id: string; at: [number, number, number]; distance: number } | null = null;
    for (const object of this.host.pickGroup.children) {
      const data = object.userData as { kind?: unknown; id?: unknown; window?: unknown; area?: unknown; span?: readonly [Vec, Vec] };
      if (data.kind !== 'section' || data.window !== true || data.area === true || !data.span) continue;
      const a = onScreen(data.span[0]);
      const b = onScreen(data.span[1]);
      if (!a || !b) continue;
      const share = shareAlong(a, b, press);
      const distance = Math.hypot(a[0] + (b[0] - a[0]) * share - press[0], a[1] + (b[1] - a[1]) * share - press[1]);
      if (distance > radius || (best && distance >= best.distance)) continue;
      const [from, to] = data.span;
      best = {
        id: data.id as string,
        at: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share],
        distance,
      };
    }
    return best ? { kind: 'section', id: best.id, at: best.at } : null;
  }

  /** The grid under the pointer: the last target, asked only by the tools that place a point. */
  private pickGrid(kinds: readonly PickKind[]): PickedHit | null {
    if (this.gridHalf === null || !kinds.includes('grid')) return null;
    const { origin, direction } = this.raycaster.ray;
    const at = gridHit({ origin: [origin.x, origin.y, origin.z], direction: [direction.x, direction.y, direction.z] }, this.gridHalf);
    return at ? { kind: 'grid', at } : null;
  }

  /** The axis under the pointer by screen distance, like a drawn line; only the axes shown now are candidates. */
  private pickAxisOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { id: CoordinateAxis; at: [number, number, number] } | null {
    if (this.axisSpans.length === 0) return null;
    const rect = this.host.element.getBoundingClientRect();
    const view = this.host.view();
    const world = new THREE.Vector3();
    const chosen = chooseSegment(
      this.axisSpans,
      (point) => {
        world.set(...point);
        const projected = world.clone().project(view);
        if (projected.z > 1) return null;
        return {
          x: ((projected.x + 1) / 2) * rect.width,
          y: ((1 - projected.y) / 2) * rect.height,
          depth: this.depthOf(world),
        };
      },
      [event.clientX - rect.left, event.clientY - rect.top],
      pickRadiusPx(event.pointerType),
    );
    const span = chosen ? this.axisSpans.find((item) => item.id === chosen.id) : undefined;
    if (!chosen || !span) return null;
    const onLine = new THREE.Vector3();
    this.raycaster.ray.distanceSqToSegment(new THREE.Vector3(...span.a), new THREE.Vector3(...span.b), undefined, onLine);
    return { id: span.id, at: [onLine.x, onLine.y, onLine.z] };
  }

  /**
   * The drawn line under the pointer, solid or dashed, by screen distance (`chooseSegment`).
   *
   * The pointer's own ray was aimed in `pick`; it gives the place on the line itself — the point
   * of the line nearest to the ray — which a screen distance alone does not.
   */
  private pickSegmentOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
    pickRoutes = true,
  ): { segment: RenderSegment; distance: number; at: [number, number, number] } | null {
    if (this.segmentSpans.length === 0) return null;
    const rect = this.host.element.getBoundingClientRect();
    const view = this.host.view();
    const world = new THREE.Vector3();
    const chosen = chooseSegment(
      pickRoutes ? this.segmentSpans : this.segmentSpans.filter((span) => !span.route),
      (point) => {
        world.set(...point);
        const projected = world.clone().project(view);
        if (projected.z > 1) return null;
        return {
          x: ((projected.x + 1) / 2) * rect.width,
          y: ((1 - projected.y) / 2) * rect.height,
          depth: this.depthOf(world),
        };
      },
      [event.clientX - rect.left, event.clientY - rect.top],
      pickRadiusPx(event.pointerType),
    );
    if (!chosen) return null;
    const segment = this.host.figure().segments.find((item) => item.id === chosen.id);
    const span = this.segmentSpans.find((item) => item.id === chosen.id);
    if (!segment || !span) return null;
    const onLine = new THREE.Vector3();
    this.raycaster.ray.distanceSqToSegment(new THREE.Vector3(...span.a), new THREE.Vector3(...span.b), undefined, onLine);
    return { segment, distance: chosen.distance, at: [onLine.x, onLine.y, onLine.z] };
  }

  /** A stroke of a mark under the pointer, by screen distance (`chooseSegment`), with the place on that stroke. */
  private pickMarkOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { kind: 'mark'; id: string; at: [number, number, number] } | null {
    if (this.markSpans.length === 0) return null;
    const rect = this.host.element.getBoundingClientRect();
    const view = this.host.view();
    const world = new THREE.Vector3();
    const chosen = chooseSegment(
      this.markSpans,
      (point) => {
        world.set(...point);
        const projected = world.clone().project(view);
        if (projected.z > 1) return null;
        return { x: ((projected.x + 1) / 2) * rect.width, y: ((1 - projected.y) / 2) * rect.height, depth: this.depthOf(world) };
      },
      [event.clientX - rect.left, event.clientY - rect.top],
      pickRadiusPx(event.pointerType),
    );
    if (!chosen) return null;
    const mark = this.host.figure().marks.find((item) => item.id === chosen.id);
    return mark ? { kind: 'mark', id: mark.id, at: mark.anchor } : null;
  }

  /**
   * The outline of a round body under the pointer.
   *
   * The outline is a line, not a surface: it has no extent for a ray to hit, so it is
   * searched on screen with the same radius as a point — 10 px for a mouse, 20 px for a finger.
   * It is searched over the very pieces that are drawn now: both solid and dashed ones,
   * because a dashed line exists on the drawing (D-073).
   */
  private pickBodyOutline(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { kind: 'body'; id: string; at: [number, number, number] } | null {
    const rect = this.host.element.getBoundingClientRect();
    const at: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
    const radius = pickRadiusPx(event.pointerType);
    const view = this.host.view();
    // There are hundreds of outline pieces, and every mouse move recomputes them. So
    // the canvas size is taken once, not through `toScreen` for every end.
    const onScreen = (point: Vec): [number, number] | null => {
      const projected = new THREE.Vector3(...point).project(view);
      if (projected.z > 1) return null;
      return [((projected.x + 1) / 2) * rect.width, ((1 - projected.y) / 2) * rect.height];
    };
    let best: { id: string; at: [number, number, number]; distance: number } | null = null;

    for (const outline of this.host.bodyOutlines()) {
      for (const [from, to] of outline.spans) {
        const a = onScreen(from);
        const b = onScreen(to);
        if (!a || !b) continue;
        const share = shareAlong(a, b, at);
        const distance = Math.hypot(a[0] + (b[0] - a[0]) * share - at[0], a[1] + (b[1] - a[1]) * share - at[1]);
        if (distance > radius || (best && distance >= best.distance)) continue;
        best = {
          id: outline.body.id,
          at: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share],
          distance,
        };
      }
    }

    return best ? { kind: 'body', id: best.id, at: best.at } : null;
  }

  /**
   * The point under the pointer by screen distance.
   *
   * Occlusion is determined by the same raycast: if the nearest fill — a face or the surface
   * of a round body — lies between the viewer and the point, the point is hidden and yields to
   * the open ones. We do not remove it entirely though — otherwise in the wireframe view and
   * see-through one could not pick a vertex at all. All fills are counted, not only the kinds
   * the current mode catches: in «Перенести точку» the ray resolves points alone, but the near
   * vertex of a cube must still win over the far one.
   */
  private pickPointOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
    hits: readonly THREE.Intersection[],
  ): string | null {
    const rect = this.host.element.getBoundingClientRect();
    const at: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
    const nearestFill = this.host.fillShown()
      ? (hits.find((hit) => filledArea(hit.object.userData.kind as PickKind))?.distance ?? Infinity)
      : Infinity;

    const candidates: ScreenCandidate[] = [];
    const view = this.host.view();
    for (const point of this.host.figure().points) {
      const position = new THREE.Vector3(...point.xyz);
      const screen = this.toScreen(position, view);
      // Behind the camera and outside the frame no points are picked: there is no hit zone there either.
      if (!screen) continue;
      const x = screen.x - rect.left;
      const y = screen.y - rect.top;
      if (Math.abs(x - rect.width / 2) > rect.width * 0.6) continue;
      if (Math.abs(y - rect.height / 2) > rect.height * 0.6) continue;
      const distance = this.depthOf(position);
      candidates.push({
        id: point.id,
        x,
        y,
        depth: distance,
        occluded: distance > nearestFill + this.host.unit() * 0.02,
      });
    }

    return choosePoint(candidates, at, pickRadiusPx(event.pointerType));
  }

  /**
   * Where a drawing point lands on screen, in window coordinates.
   *
   * One conversion for everyone: it picks the vertex under a finger and it is also how the
   * keyboard-opened menu finds the selected object. Behind the camera there is no screen
   * place — there `null`, not a meaningless point on the opposite side of the frame.
   *
   * A caller converting many points passes the camera it took from `view()` once.
   */
  toScreen(position: THREE.Vector3, view: THREE.Camera = this.host.view()): { x: number; y: number } | null {
    const projected = position.clone().project(view);
    if (projected.z > 1) return null;
    const rect = this.host.element.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - projected.y) / 2) * rect.height,
    };
  }

  /**
   * How deep `position` lies along the ray last aimed (`aim`), in the units a ray-cast hit's
   * `distance` is measured in — so the two can be compared.
   *
   * In perspective the ray starts at the rig and the distance to it is that depth. In
   * parallel projection the ray starts on the derived camera's near plane, far behind the
   * rig, and a hit's distance runs from there: compared with a distance to the rig, no
   * vertex behind a face would ever count as covered. There the depth is measured from the
   * ray's own origin along its direction.
   */
  depthOf(position: THREE.Vector3): number {
    if (this.host.projection() === 'perspective') return this.host.eyePosition().distanceTo(position);
    const { origin, direction } = this.raycaster.ray;
    return position.clone().sub(origin).dot(direction);
  }
}
