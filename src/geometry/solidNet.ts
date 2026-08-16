/**
 * Nets of round solids: a cylinder and a cone laid flat, a sphere refused.
 *
 * This is the counterpart of `unfold.ts` for smooth surfaces. A polyhedron is unfolded
 * face by face, each hinged around an edge it shares with its parent; a round solid has
 * no faces to hinge, so its net follows from a single fact instead — the lateral surface
 * of a cylinder and of a cone is developable, and rolling it out keeps lengths. That one
 * fact fixes every number here: the rectangle is as wide as the base circumference, and
 * the sector has the slant for its radius and exactly as much angle as it takes for its
 * arc to come out the base circumference again.
 *
 * A sphere is refused rather than approximated. Its Gaussian curvature is not zero, and
 * by Gauss's theorema egregium curvature survives any isometry — so no piece of a sphere
 * is congruent to a piece of the plane, and there is nothing to draw. Something
 * sphere-like on a sheet would be a lie about what a net is.
 *
 * The layout is numeric, exactly as `unfold.ts` explains about itself: circumferences and
 * slants are not in general expressible in the Σcᵢ√rᵢ values of `src/math`, while the
 * mathematical content — every piece is congruent to a piece of the surface — is exact by
 * construction. The module knows about neither three.js nor React, only numbers.
 */

import type { Pt2 } from './vec';

export type { Pt2 };

/** A round solid as the net sees it: numbers. */
export type NetSolid =
  | { kind: 'cylinder'; radius: number; height: number }
  | { kind: 'cone'; radius: number; height: number }
  | { kind: 'sphere'; radius: number };

export interface NetCircle { center: Pt2; radius: number }
/** `at` is the corner with the smallest coordinates; the rectangle grows right and up. */
export interface NetRect { at: Pt2; width: number; height: number }
/** Angles in radians, counter-clockwise, `from` < `to`. */
export interface NetSector { center: Pt2; radius: number; from: number; to: number }

/** A measurement the drawing labels; the words are chosen by the panel, not here. */
export interface NetMeasure {
  key: 'circumference' | 'height' | 'slant' | 'angle';
  /** Length in the units of the drawing; for `angle`, radians. */
  value: number;
  at: Pt2;
}

export interface SolidNet {
  rects: NetRect[];
  sectors: NetSector[];
  circles: NetCircle[];
  measures: NetMeasure[];
  bounds: { min: Pt2; max: Pt2 };
}

export type SolidNetOutcome = { ok: true; net: SolidNet } | { ok: false; reason: string };

const TAU = 2 * Math.PI;

const SPHERE_REASON =
  'Сферу нельзя развернуть на плоскость без искажений: её кривизна не равна нулю (теорема Гаусса)';

const DEGENERATE_REASON =
  'Развернуть нечего: радиус и высота должны быть положительными числами';

// ───────────────────────────── bounds ─────────────────────────────

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function addPoint(box: Box, at: Pt2): void {
  box.minX = Math.min(box.minX, at[0]);
  box.minY = Math.min(box.minY, at[1]);
  box.maxX = Math.max(box.maxX, at[0]);
  box.maxY = Math.max(box.maxY, at[1]);
}

/**
 * An arc bulges past the chord between its ends: it reaches its extreme in x or in y
 * where it crosses an axis direction, and that crossing is usually not an endpoint.
 * Bounding the endpoints alone would cut a wide arc off, so every quarter-turn inside
 * the span is probed as well.
 */
function addArc(box: Box, center: Pt2, radius: number, from: number, to: number): void {
  const probe = (angle: number) =>
    addPoint(box, [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]);
  probe(from);
  probe(to);
  const quarter = Math.PI / 2;
  for (let step = Math.ceil(from / quarter); step * quarter <= to; step += 1) probe(step * quarter);
}

/**
 * The box around everything drawn. It is computed from the shapes themselves rather than
 * assembled alongside them, so a layout change cannot leave the bounds behind.
 */
function boundsOf(
  rects: readonly NetRect[],
  sectors: readonly NetSector[],
  circles: readonly NetCircle[],
): { min: Pt2; max: Pt2 } {
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const rect of rects) {
    addPoint(box, rect.at);
    addPoint(box, [rect.at[0] + rect.width, rect.at[1] + rect.height]);
  }
  for (const sector of sectors) {
    // The apex belongs to the sector too, and for a narrow one it is the far end of it.
    addPoint(box, sector.center);
    addArc(box, sector.center, sector.radius, sector.from, sector.to);
  }
  for (const circle of circles) {
    addPoint(box, [circle.center[0] - circle.radius, circle.center[1] - circle.radius]);
    addPoint(box, [circle.center[0] + circle.radius, circle.center[1] + circle.radius]);
  }
  return { min: [box.minX, box.minY], max: [box.maxX, box.maxY] };
}

// ───────────────────────────── the solids ─────────────────────────────

function cylinderNet(radius: number, height: number): SolidNet {
  const circumference = TAU * radius;

  // Cut along one generatrix and roll the side out: the cut stays h long and each base
  // circle straightens into an edge of its own length, so the side is exactly 2πr × h.
  const rect: NetRect = { at: [0, 0], width: circumference, height };

  // A base meets the side along its whole circle, so on the net it may be hinged at any
  // point of the matching edge. The middle of the edge is chosen: it keeps the drawing
  // symmetric, and it is what a cut-out net looks like — a circle rolled up to the edge
  // it will be glued to, touching it, never crossing into the side or into its twin.
  const touch = circumference / 2;
  const bottom: NetCircle = { center: [touch, -radius], radius };
  const top: NetCircle = { center: [touch, height + radius], radius };

  const measures: NetMeasure[] = [
    // A quarter along the edge, because the middle of it is where the base circle sits.
    { key: 'circumference', value: circumference, at: [circumference / 4, height] },
    { key: 'height', value: height, at: [0, height / 2] },
  ];

  const rects = [rect];
  const circles = [bottom, top];
  return { rects, sectors: [], circles, measures, bounds: boundsOf(rects, [], circles) };
}

function coneNet(radius: number, height: number): SolidNet {
  // Rolling the side out keeps the distance from the apex, so the sector's radius is the
  // slant. Its arc is the base circle straightened, and an arc of a sector measures α·l —
  // hence α = 2πr/l, and it is short of a full turn for any positive height, which is why
  // a cone's net has a gap and a cylinder's does not.
  const slant = Math.hypot(radius, height);
  const angle = (TAU * radius) / slant;

  const apex: Pt2 = [0, 0];
  // The sector opens upwards, so the base circle has the whole upper half-plane to itself.
  const middle = Math.PI / 2;
  const sector: NetSector = {
    center: apex,
    radius: slant,
    from: middle - angle / 2,
    to: middle + angle / 2,
  };

  // The base is hinged at the middle of the arc: its centre goes out along the mid-arc ray
  // to l + r, so the circle lies wholly beyond distance l from the apex — outside the
  // sector's disk — and touches the arc at that one point.
  const base: NetCircle = {
    center: [
      apex[0] + (slant + radius) * Math.cos(middle),
      apex[1] + (slant + radius) * Math.sin(middle),
    ],
    radius,
  };

  // A quarter along the arc, because its middle is where the base circle sits.
  const labelled = sector.from + angle / 4;
  const measures: NetMeasure[] = [
    {
      key: 'circumference',
      value: TAU * radius,
      at: [slant * Math.cos(labelled), slant * Math.sin(labelled)],
    },
    // Halfway up the straight edge, which is the slant itself.
    {
      key: 'slant',
      value: slant,
      at: [(slant / 2) * Math.cos(sector.from), (slant / 2) * Math.sin(sector.from)],
    },
    // Angles are marked near the vertex they open at, on the bisector.
    {
      key: 'angle',
      value: angle,
      at: [(slant / 4) * Math.cos(middle), (slant / 4) * Math.sin(middle)],
    },
  ];

  const sectors = [sector];
  const circles = [base];
  return { rects: [], sectors, circles, measures, bounds: boundsOf([], sectors, circles) };
}

/** Every size has to be a positive number: a net of nothing is not a net. */
function usable(...values: readonly number[]): boolean {
  return values.every((value) => Number.isFinite(value) && value > 0);
}

/** The net of a round solid, or the reason there is none. */
export function unfoldSolid(solid: NetSolid): SolidNetOutcome {
  // The sphere is answered before its numbers are read: no radius makes it developable,
  // and blaming the radius would promise a fix that does not exist.
  if (solid.kind === 'sphere') return { ok: false, reason: SPHERE_REASON };
  if (!usable(solid.radius, solid.height)) return { ok: false, reason: DEGENERATE_REASON };
  return {
    ok: true,
    net:
      solid.kind === 'cylinder'
        ? cylinderNet(solid.radius, solid.height)
        : coneNet(solid.radius, solid.height),
  };
}
