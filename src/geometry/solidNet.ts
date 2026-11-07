import { tr } from '../i18n/messages';
/**
 * Nets of round solids: a cylinder, a cone and a frustum laid flat, a sphere refused.
 *
 * This is the counterpart of `unfold.ts` for smooth surfaces. A polyhedron is unfolded
 * face by face, each hinged around an edge it shares with its parent; a round solid has
 * no faces to hinge, so its net follows from a single fact instead — the lateral surface
 * of a cylinder, of a cone and of a frustum is developable, and rolling it out keeps lengths. That one
 * fact fixes every number here: the rectangle is as wide as the base circumference, and
 * the sector has the slant for its radius and exactly as much angle as it takes for its
 * arc to come out the base circumference again. A frustum is the part of its whole cone's
 * sector between two arcs, so the sheet is an annular sector.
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
  | { kind: 'frustum'; radius: number; topRadius: number; height: number }
  | { kind: 'sphere'; radius: number };

export interface NetCircle {
  center: Pt2;
  radius: number;
}
/** `at` is the corner with the smallest coordinates; the rectangle grows right and up. */
export interface NetRect {
  at: Pt2;
  width: number;
  height: number;
}
/**
 * Angles in radians, counter-clockwise, `from` < `to`. A sector with an `innerRadius` is the annular
 * sector of a frustum: the part of the disk sector between the two arcs.
 */
export interface NetSector {
  center: Pt2;
  radius: number;
  innerRadius?: number;
  from: number;
  to: number;
}

/** A measurement the drawing labels; the words are chosen by the panel, not here. */
export interface NetMeasure {
  key: 'circumference' | 'topCircumference' | 'height' | 'slant' | 'angle';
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

export interface NetSurfacePosition {
  surface: 'base' | 'top' | 'side';
  chart?: 'positive' | 'negative';
  u: number;
  v: number;
  t?: number;
}

export type SolidNetOutcome = { ok: true; net: SolidNet } | { ok: false; reason: string };

const TAU = 2 * Math.PI;

const SPHERE_REASON = tr('Сферу нельзя развернуть на плоскость без искажений: её кривизна не равна нулю (теорема Гаусса)');

const DEGENERATE_REASON = tr('Развернуть нечего: радиус и высота должны быть положительными числами');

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
  const probe = (angle: number) => addPoint(box, [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]);
  probe(from);
  probe(to);
  const quarter = Math.PI / 2;
  for (let step = Math.ceil(from / quarter); step * quarter <= to; step += 1) probe(step * quarter);
}

/**
 * The box around everything drawn. It is computed from the shapes themselves rather than
 * assembled alongside them, so a layout change cannot leave the bounds behind.
 */
function boundsOf(rects: readonly NetRect[], sectors: readonly NetSector[], circles: readonly NetCircle[]): { min: Pt2; max: Pt2 } {
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const rect of rects) {
    addPoint(box, rect.at);
    addPoint(box, [rect.at[0] + rect.width, rect.at[1] + rect.height]);
  }
  for (const sector of sectors) {
    // The apex belongs to the sector too, and for a narrow one it is the far end of it.
    addPoint(box, sector.center);
    addArc(box, sector.center, sector.radius, sector.from, sector.to);
    if (sector.innerRadius) addArc(box, sector.center, sector.innerRadius, sector.from, sector.to);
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
    center: [apex[0] + (slant + radius) * Math.cos(middle), apex[1] + (slant + radius) * Math.sin(middle)],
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

function frustumNet(radius: number, topRadius: number, height: number): SolidNet {
  // The whole cone's slant L and the cut-off cone's slant L·r₂/r: the frustum's sheet is the sector of
  // angle α = 2πr/L between the two arcs, and its straight edge is the frustum's own slant L − L₂.
  const wholeSlant = Math.hypot(radius, (height * radius) / (radius - topRadius));
  const innerSlant = (wholeSlant * topRadius) / radius;
  const slant = wholeSlant - innerSlant;
  const angle = (TAU * radius) / wholeSlant;

  const apex: Pt2 = [0, 0];
  const middle = Math.PI / 2;
  const sector: NetSector = {
    center: apex,
    radius: wholeSlant,
    innerRadius: innerSlant,
    from: middle - angle / 2,
    to: middle + angle / 2,
  };
  const along = (distance: number): Pt2 => [apex[0] + distance * Math.cos(middle), apex[1] + distance * Math.sin(middle)];
  // The lower base is hinged at the middle of the outer arc and lies beyond it; the upper base at the middle
  // of the inner arc and lies inside it, in the room the removed tip leaves. Each touches its arc at one point.
  const base: NetCircle = { center: along(wholeSlant + radius), radius };
  const top: NetCircle = { center: along(innerSlant - topRadius), radius: topRadius };

  const outerLabel = sector.from + angle / 4;
  const innerLabel = sector.from + angle / 4;
  const measures: NetMeasure[] = [
    { key: 'circumference', value: TAU * radius, at: [wholeSlant * Math.cos(outerLabel), wholeSlant * Math.sin(outerLabel)] },
    { key: 'topCircumference', value: TAU * topRadius, at: [innerSlant * Math.cos(innerLabel), innerSlant * Math.sin(innerLabel)] },
    // Halfway along the straight edge between the arcs.
    {
      key: 'slant',
      value: slant,
      at: [((wholeSlant + innerSlant) / 2) * Math.cos(sector.from), ((wholeSlant + innerSlant) / 2) * Math.sin(sector.from)],
    },
    { key: 'angle', value: angle, at: [(innerSlant / 2) * Math.cos(middle), (innerSlant / 2) * Math.sin(middle)] },
  ];

  const sectors = [sector];
  const circles = [base, top];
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
  if (solid.kind === 'frustum') {
    if (!usable(solid.topRadius) || solid.topRadius >= solid.radius) return { ok: false, reason: DEGENERATE_REASON };
    return { ok: true, net: frustumNet(solid.radius, solid.topRadius, solid.height) };
  }
  return {
    ok: true,
    net: solid.kind === 'cylinder' ? cylinderNet(solid.radius, solid.height) : coneNet(solid.radius, solid.height),
  };
}

function circleChart(angle: number): Pick<NetSurfacePosition, 'chart' | 'u' | 'v'> {
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const negative = 1 + x < 1e-6;
  return { chart: negative ? 'negative' : 'positive', u: negative ? y / (1 - x) : y / (1 + x), v: 0 };
}

function chartAngle(chart: NetSurfacePosition['chart'], q: number): number {
  const den = 1 + q * q;
  const x = chart === 'negative' ? (q * q - 1) / den : (1 - q * q) / den;
  const y = (2 * q) / den;
  const angle = Math.atan2(y, x);
  return angle < 0 ? angle + TAU : angle;
}

/** The angle around a round-solid side represented by its stable rational chart. */
export function solidNetAngle(position: NetSurfacePosition): number {
  return chartAngle(position.chart, position.u);
}

/** Identify the exact surface represented by a point on a cylinder or cone net. */
export function solidNetHit(net: SolidNet, solid: NetSolid, at: Pt2): NetSurfacePosition | null {
  for (let index = 0; index < net.circles.length; index += 1) {
    const circle = net.circles[index];
    const x = (at[0] - circle.center[0]) / circle.radius;
    const y = (at[1] - circle.center[1]) / circle.radius;
    if (x * x + y * y <= 1 + 1e-9) {
      return { surface: (solid.kind === 'cylinder' || solid.kind === 'frustum') && index === 1 ? 'top' : 'base', u: x, v: y };
    }
  }
  if (solid.kind === 'cylinder') {
    const rect = net.rects[0];
    if (!rect || at[0] < rect.at[0] || at[0] > rect.at[0] + rect.width || at[1] < rect.at[1] || at[1] > rect.at[1] + rect.height)
      return null;
    const angle = ((at[0] - rect.at[0]) / rect.width) * TAU;
    return { surface: 'side', ...circleChart(angle), t: (at[1] - rect.at[1]) / rect.height };
  }
  if (solid.kind === 'cone' || solid.kind === 'frustum') {
    const sector = net.sectors[0];
    if (!sector) return null;
    const offset: Pt2 = [at[0] - sector.center[0], at[1] - sector.center[1]];
    const distance = Math.hypot(...offset);
    // The apex has no unique angular coordinate, but it is a perfectly valid surface
    // point. Use the canonical first generatrix instead of asking atan2(0, 0) to choose.
    if (distance <= 1e-9 && solid.kind === 'cone') {
      return { surface: 'side', chart: 'positive', u: 0, v: 0, t: 1 };
    }
    const inner = sector.innerRadius ?? 0;
    let angle = Math.atan2(offset[1], offset[0]);
    while (angle < sector.from) angle += TAU;
    if (distance > sector.radius + 1e-9 || distance < inner - 1e-9 || angle > sector.to + 1e-9) return null;
    const around = ((angle - sector.from) / (sector.to - sector.from)) * TAU;
    // The share of the height measured from the base: along a ruling it is linear in the distance from the apex.
    return { surface: 'side', ...circleChart(around), t: (sector.radius - distance) / (sector.radius - inner) };
  }
  return null;
}

/**
 * Map a straight surface segment to a net only when unfolding keeps it straight.
 * A cap is convex, a cylinder needs one generatrix, and a cone or a frustum needs one ray from
 * the apex. The rule belongs here rather than in the UI that happens to draw it.
 */
export function solidNetSegment(net: SolidNet, solid: NetSolid, first: NetSurfacePosition, second: NetSurfacePosition): [Pt2, Pt2] | null {
  if (first.surface !== second.surface) return null;
  const a = solidNetPoint(net, solid, first);
  const b = solidNetPoint(net, solid, second);
  if (!a || !b) return null;
  if (first.surface !== 'side') return [a, b];

  if (solid.kind === 'cylinder') {
    const width = net.rects[0]?.width ?? 0;
    const apart = Math.abs(a[0] - b[0]);
    return Math.min(apart, Math.abs(width - apart)) <= 1e-6 ? [a, b] : null;
  }
  if (solid.kind === 'cone' || solid.kind === 'frustum') {
    const center = net.sectors[0]?.center;
    if (!center) return null;
    const da: Pt2 = [a[0] - center[0], a[1] - center[1]];
    const db: Pt2 = [b[0] - center[0], b[1] - center[1]];
    const cross = da[0] * db[1] - da[1] * db[0];
    const dot = da[0] * db[0] + da[1] * db[1];
    return Math.abs(cross) <= 1e-6 && dot >= -1e-6 ? [a, b] : null;
  }
  return null;
}

/** Place a persisted surface position back on the corresponding net piece. */
/**
 * Where a section perpendicular to the axis lands on the unrolled lateral sheet.
 *
 * A circle at a constant height share has the same height everywhere and goes all the way
 * round, so unrolling straightens it: a cylinder's sheet is a rectangle and the cut becomes
 * a horizontal line across it; a cone's is a sector and the cut becomes an arc at the
 * matching radius. That is exactly how a textbook draws an unfolded tin.
 *
 * `null` for a sphere, which has no developable sheet at all (D-036), and for a share
 * outside the body.
 */
export function solidNetLevel(
  net: SolidNet,
  solid: NetSolid,
  t: number,
): { kind: 'line'; from: Pt2; to: Pt2 } | { kind: 'arc'; center: Pt2; radius: number; from: number; to: number } | null {
  if (t < -1e-9 || t > 1 + 1e-9) return null;
  if (solid.kind === 'cylinder') {
    const rect = net.rects[0];
    if (!rect) return null;
    const y = rect.at[1] + rect.height * t;
    return { kind: 'line', from: [rect.at[0], y], to: [rect.at[0] + rect.width, y] };
  }
  if (solid.kind === 'cone' || solid.kind === 'frustum') {
    const sector = net.sectors[0];
    if (!sector) return null;
    return {
      kind: 'arc',
      center: sector.center,
      radius: sector.radius - (sector.radius - (sector.innerRadius ?? 0)) * t,
      from: sector.from,
      to: sector.to,
    };
  }
  return null;
}

export function solidNetPoint(net: SolidNet, solid: NetSolid, point: NetSurfacePosition): Pt2 | null {
  if (point.surface === 'base' || point.surface === 'top') {
    const index = point.surface === 'top' ? 1 : 0;
    const circle = net.circles[index];
    return circle ? [circle.center[0] + circle.radius * point.u, circle.center[1] + circle.radius * point.v] : null;
  }
  const angle = solidNetAngle(point);
  if (solid.kind === 'cylinder') {
    const rect = net.rects[0];
    return rect && point.t !== undefined ? [rect.at[0] + (rect.width * angle) / TAU, rect.at[1] + rect.height * point.t] : null;
  }
  if (solid.kind === 'cone' || solid.kind === 'frustum') {
    const sector = net.sectors[0];
    if (!sector || point.t === undefined) return null;
    const direction = sector.from + ((sector.to - sector.from) * angle) / TAU;
    const distance = sector.radius - (sector.radius - (sector.innerRadius ?? 0)) * point.t;
    return [sector.center[0] + distance * Math.cos(direction), sector.center[1] + distance * Math.sin(direction)];
  }
  return null;
}
