/**
 * A shared description of everything that can move from the spatial scene to the
 * common net sheet. Polyhedron faces and developable round surfaces use different
 * motions, but the UI owns one progress value and one lifecycle for the whole plan.
 */

import type { NetSurfacePosition, SolidNet } from './solidNet';
import { solidNetAngle, solidNetPoint } from './solidNet';
import type { SurfaceCircle, SurfaceMark, SurfaceSegment, Unfolding, Vec } from './unfold';
import { add, cross, scale, sub, unit } from './vec';

interface FoldPolyhedronSurface {
  marks: readonly SurfaceMark[];
  segments: readonly SurfaceSegment[];
  circles: readonly SurfaceCircle[];
}

export interface ConeFoldMark {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  position: NetSurfacePosition;
}

interface ConeFoldSegment {
  id: string;
  first: NetSurfacePosition;
  second: NetSurfacePosition;
}

/** Preserve semantic identity even when two constructed points occupy one location. */
export function mergeConeFoldMarks(anchors: readonly ConeFoldMark[], surfaceMarks: readonly ConeFoldMark[]): ConeFoldMark[] {
  const merged: ConeFoldMark[] = [];
  const ids = new Set<string>();
  for (const mark of [...anchors, ...surfaceMarks]) {
    if (ids.has(mark.id)) continue;
    ids.add(mark.id);
    merged.push(mark);
  }
  return merged;
}

/**
 * A developable cone, or a frustum of one. A frustum folds as the part of its whole cone between two arcs: `apex`
 * is then the apex of the whole cone, the net's sector has an `innerRadius`, and the upper base is a second rigid
 * disk of `topRadius` hinged at the middle of the inner arc.
 */
export interface ConeFoldComponent {
  id: string;
  apex: Vec;
  base: Vec;
  radius: number;
  /** The upper base's radius, for a frustum only. */
  topRadius?: number;
  net: SolidNet;
  color: number;
  marks: readonly ConeFoldMark[];
  segments: readonly ConeFoldSegment[];
}

export interface FoldPlan {
  /** Geometry identity. A new key always starts a closed, fully folded lifecycle. */
  key: string;
  unfolding: Unfolding;
  polyhedron: FoldPolyhedronSurface;
  cones: readonly ConeFoldComponent[];
}

export interface ConeFoldPlacement {
  origin: Vec;
  ex: Vec;
  ey: Vec;
  ez: Vec;
}

/** The deterministic rigid frame that maps the canonical closed cone to its source body. */
export function coneFoldSourcePlacement(component: Pick<ConeFoldComponent, 'apex' | 'base' | 'net'>): ConeFoldPlacement | null {
  const sector = component.net.sectors[0];
  // This is the model chart's axis (base → apex). The canonical closed cone uses
  // negative z towards its base, preserving the chart's increasing angular direction.
  const axis = unit(sub(component.apex, component.base));
  if (!sector || !axis) return null;
  const components = axis.map((value) => Math.abs(value));
  const candidates: Vec[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const first = unit(cross(axis, candidates[components.indexOf(Math.min(...components))]));
  if (!first) return null;
  const second = cross(axis, first);
  const ex = add(scale(first, Math.cos(sector.from)), scale(second, -Math.sin(sector.from)));
  const ey = add(scale(first, Math.sin(sector.from)), scale(second, Math.cos(sector.from)));
  return {
    origin: add(component.apex, add(scale(ex, -sector.center[0]), scale(ey, -sector.center[1]))),
    ex,
    ey,
    ez: axis,
  };
}

export function placeConeFoldPoint(placement: ConeFoldPlacement, point: Vec): Vec {
  return add(placement.origin, add(scale(placement.ex, point[0]), add(scale(placement.ey, point[1]), scale(placement.ez, point[2]))));
}

function clampProgress(progress: number): number {
  return Math.max(0, Math.min(1, progress));
}

/** A point on the cone side in the canonical frame used by its existing net. */
export function coneFoldSidePoint(
  component: Pick<ConeFoldComponent, 'radius' | 'net'>,
  around: number,
  along: number,
  progress: number,
): Vec | null {
  const sector = component.net.sectors[0];
  if (!sector || sector.radius <= 0 || component.radius <= 0) return null;
  const sine = component.radius / sector.radius;
  if (!(sine > 0 && sine <= 1 + 1e-9)) return null;

  const beta = Math.asin(Math.min(1, sine));
  const opened = beta + clampProgress(progress) * (Math.PI / 2 - beta);
  const openedSine = Math.sin(opened);
  const theta = Math.max(0, Math.min(2 * Math.PI, around));
  const phi = sector.from + (theta * sine) / openedSine;
  // The distance from the apex is linear along a ruling: the whole slant at the base, the inner arc at the top of a frustum.
  const distance = sector.radius - (sector.radius - (sector.innerRadius ?? 0)) * Math.max(0, Math.min(1, along));
  return [
    sector.center[0] + distance * openedSine * Math.cos(phi),
    sector.center[1] + distance * openedSine * Math.sin(phi),
    -distance * Math.cos(opened),
  ];
}

/**
 * A persisted surface point in the same canonical moving surface. Each base disk is
 * rigid: only its centre and in-plane orientation change before the global rigid frame
 * is applied by the renderer.
 */
export function coneFoldSurfacePoint(
  component: Pick<ConeFoldComponent, 'radius' | 'net'>,
  position: NetSurfacePosition,
  progress: number,
): Vec | null {
  const amount = clampProgress(progress);
  if (position.surface === 'side') {
    if (position.t === undefined) return null;
    return coneFoldSidePoint(component, solidNetAngle(position), position.t, amount);
  }
  const top = position.surface === 'top';
  if (position.surface !== 'base' && !top) return null;

  const sector = component.net.sectors[0];
  const circle = component.net.circles[top ? 1 : 0];
  if (!sector || !circle) return null;
  const diskRadius = top ? circle.radius : component.radius;
  const middle = (sector.from + sector.to) / 2;
  // The material point opposite the net circle's centre is the hinge point. Its cone
  // chart angle moves from the same resolved source point to the sector's middle while
  // the disk frame turns into the net chart. Thus the very same disk point, rather than
  // merely some point of its outline, remains on the moving sector rim.
  // The lower disk's hinge point is the one at the chart angle 3π/2 (opposite the net circle's centre); the upper
  // disk's, facing away from the apex, is the one at π/2. Both end on the sector's middle ray, the chart angle π.
  const contactAround = top ? Math.PI / 2 + (amount * Math.PI) / 2 : (3 * Math.PI) / 2 - (amount * Math.PI) / 2;
  // The lower disk lies beyond the outer arc, so its hinge is the point of its rim facing the apex; the upper disk
  // lies inside the inner arc, so its hinge is the point of its rim facing away from the apex.
  const contact = coneFoldSidePoint(component, contactAround, top ? 1 : 0, amount);
  if (!contact) return null;
  const angle = sector.from * (1 - amount);
  const hinge = top ? middle : middle + Math.PI;
  const contactU = Math.cos(hinge);
  const contactV = Math.sin(hinge);
  const contactX = diskRadius * (contactU * Math.cos(angle) - contactV * Math.sin(angle));
  const contactY = diskRadius * (contactU * Math.sin(angle) + contactV * Math.cos(angle));
  const centre: Vec = [contact[0] - contactX, contact[1] - contactY, contact[2]];
  const x = diskRadius * (position.u * Math.cos(angle) - position.v * Math.sin(angle));
  const y = diskRadius * (position.u * Math.sin(angle) + position.v * Math.cos(angle));
  return [centre[0] + x, centre[1] + y, centre[2]];
}

/** The endpoint is deliberately delegated to `solidNet`, the source of truth for the sheet. */
export function coneFoldEndpoint(component: Pick<ConeFoldComponent, 'radius' | 'net'>, position: NetSurfacePosition): Vec | null {
  const at = solidNetPoint(component.net, { kind: 'cone', radius: component.radius, height: 1 }, position);
  return at ? [at[0], at[1], 0] : null;
}
