import { describe, expect, it } from 'vitest';
import {
  solidNetHit,
  solidNetPoint,
  solidNetSegment,
  unfoldSolid,
  type NetCircle,
  type NetRect,
  type NetSector,
  type NetSolid,
  type SolidNet,
} from './solidNet';
import type { Pt2 } from './vec';

const TAU = 2 * Math.PI;

function netOf(solid: NetSolid): SolidNet {
  const outcome = unfoldSolid(solid);
  if (!outcome.ok) throw new Error(outcome.reason);
  return outcome.net;
}

// ─────────── what it means to be inside a piece, and how to sample one ───────────

function inRect(rect: NetRect, at: Pt2): boolean {
  return (
    at[0] >= rect.at[0] &&
    at[0] <= rect.at[0] + rect.width &&
    at[1] >= rect.at[1] &&
    at[1] <= rect.at[1] + rect.height
  );
}

function inDisk(circle: NetCircle, at: Pt2): boolean {
  return Math.hypot(at[0] - circle.center[0], at[1] - circle.center[1]) <= circle.radius;
}

function inSector(sector: NetSector, at: Pt2): boolean {
  const reach = Math.hypot(at[0] - sector.center[0], at[1] - sector.center[1]);
  if (reach > sector.radius) return false;
  const angle = Math.atan2(at[1] - sector.center[1], at[0] - sector.center[0]);
  // atan2 answers in (−π, π], while `from` may sit anywhere, so compare turns from `from`.
  const turned = ((angle - sector.from) % TAU + TAU) % TAU;
  return turned <= sector.to - sector.from;
}

/** Points of a piece pulled slightly towards its own middle: a touch is not an overlap. */
const SHRINK = 0.999;

function rectPoints(rect: NetRect, steps = 16): Pt2[] {
  const points: Pt2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    for (let j = 0; j <= steps; j += 1) {
      const u = 0.5 + SHRINK * (i / steps - 0.5);
      const v = 0.5 + SHRINK * (j / steps - 0.5);
      points.push([rect.at[0] + rect.width * u, rect.at[1] + rect.height * v]);
    }
  }
  return points;
}

function diskPoints(circle: NetCircle, rings = 8, spokes = 40): Pt2[] {
  const points: Pt2[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const reach = (circle.radius * SHRINK * ring) / rings;
    for (let spoke = 0; spoke < spokes; spoke += 1) {
      const angle = (TAU * spoke) / spokes;
      points.push([
        circle.center[0] + reach * Math.cos(angle),
        circle.center[1] + reach * Math.sin(angle),
      ]);
    }
  }
  return points;
}

function sectorPoints(sector: NetSector, rings = 8, spokes = 60): Pt2[] {
  const middle = (sector.from + sector.to) / 2;
  const points: Pt2[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const reach = (sector.radius * SHRINK * ring) / rings;
    for (let spoke = 0; spoke <= spokes; spoke += 1) {
      const angle = middle + SHRINK * (sector.from + ((sector.to - sector.from) * spoke) / spokes - middle);
      points.push([
        sector.center[0] + reach * Math.cos(angle),
        sector.center[1] + reach * Math.sin(angle),
      ]);
    }
  }
  return points;
}

interface Piece {
  name: string;
  inside: (at: Pt2) => boolean;
  sample: Pt2[];
}

function piecesOf(net: SolidNet): Piece[] {
  return [
    ...net.rects.map((rect, index) => ({
      name: `rect ${index}`,
      inside: (at: Pt2) => inRect(rect, at),
      sample: rectPoints(rect),
    })),
    ...net.sectors.map((sector, index) => ({
      name: `sector ${index}`,
      inside: (at: Pt2) => inSector(sector, at),
      sample: sectorPoints(sector),
    })),
    ...net.circles.map((circle, index) => ({
      name: `circle ${index}`,
      inside: (at: Pt2) => inDisk(circle, at),
      sample: diskPoints(circle),
    })),
  ];
}

/** Honest check for overlap: no point of one piece may lie inside another. */
function trespassers(net: SolidNet): string[] {
  const pieces = piecesOf(net);
  const found: string[] = [];
  for (const piece of pieces) {
    for (const other of pieces) {
      if (other === piece) continue;
      for (const at of piece.sample) {
        if (other.inside(at)) {
          found.push(`${piece.name} reaches into ${other.name} at ${at[0]}, ${at[1]}`);
          break;
        }
      }
    }
  }
  return found;
}

/** Dense outline of every piece — what the bounds have to cover. */
function outline(net: SolidNet, steps = 180): Pt2[] {
  const points: Pt2[] = [];
  for (const rect of net.rects) {
    for (const [dx, dy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      points.push([rect.at[0] + rect.width * dx, rect.at[1] + rect.height * dy]);
    }
  }
  for (const circle of net.circles) {
    for (let step = 0; step < steps; step += 1) {
      const angle = (TAU * step) / steps;
      points.push([
        circle.center[0] + circle.radius * Math.cos(angle),
        circle.center[1] + circle.radius * Math.sin(angle),
      ]);
    }
  }
  for (const sector of net.sectors) {
    points.push(sector.center);
    for (let step = 0; step <= steps; step += 1) {
      const angle = sector.from + ((sector.to - sector.from) * step) / steps;
      points.push([
        sector.center[0] + sector.radius * Math.cos(angle),
        sector.center[1] + sector.radius * Math.sin(angle),
      ]);
    }
  }
  return points;
}

// ───────────────────────────────── the tests ─────────────────────────────────

describe('nets of round solids', () => {
  it('rolls a cylinder out into a 2πr by h rectangle with a base circle at each end', () => {
    const net = netOf({ kind: 'cylinder', radius: 3, height: 5 });
    expect(net.rects).toHaveLength(1);
    expect(net.sectors).toHaveLength(0);
    expect(net.circles).toHaveLength(2);

    expect(net.rects[0].width).toBeCloseTo(2 * Math.PI * 3, 12);
    expect(net.rects[0].height).toBeCloseTo(5, 12);
    for (const circle of net.circles) expect(circle.radius).toBeCloseTo(3, 12);
  });

  it('gives the cone a sector of the slant, whose arc is exactly the base circle', () => {
    const radius = 2;
    const height = 4.5;
    const net = netOf({ kind: 'cone', radius, height });
    expect(net.sectors).toHaveLength(1);
    expect(net.circles).toHaveLength(1);
    expect(net.rects).toHaveLength(0);

    const slant = Math.sqrt(radius * radius + height * height);
    const sector = net.sectors[0];
    expect(sector.radius).toBeCloseTo(slant, 12);
    expect(sector.to - sector.from).toBeCloseTo((2 * Math.PI * radius) / slant, 12);
    expect(sector.from).toBeLessThan(sector.to);

    // The whole point of a cone's net: the arc is the base circle straightened out, so the
    // paper edges meet when it is rolled back up.
    const arcLength = sector.radius * (sector.to - sector.from);
    expect(arcLength).toBeCloseTo(2 * Math.PI * net.circles[0].radius, 12);
    expect(net.circles[0].radius).toBeCloseTo(radius, 12);

    // A positive height leaves the sector short of a full turn — that gap is the cut.
    expect(sector.to - sector.from).toBeLessThan(2 * Math.PI);
  });

  it('keeps the pieces of a cylinder net from overlapping', () => {
    for (const [radius, height] of [[3, 5], [1, 0.2], [0.5, 12], [4, 4]]) {
      expect(trespassers(netOf({ kind: 'cylinder', radius, height }))).toEqual([]);
    }
  });

  it('keeps the pieces of a cone net from overlapping', () => {
    // Including a flat cone, whose sector nearly closes into a full disk.
    for (const [radius, height] of [[2, 4.5], [3, 1], [1, 8], [5, 0.3]]) {
      expect(trespassers(netOf({ kind: 'cone', radius, height }))).toEqual([]);
    }
  });

  it('touches each base circle to the surface it was cut from', () => {
    const cylinder = netOf({ kind: 'cylinder', radius: 3, height: 5 });
    const rect = cylinder.rects[0];
    for (const circle of cylinder.circles) {
      // The centre stands off its edge by exactly one radius, above the edge itself and
      // not beyond its ends — otherwise the circle would touch nothing but a continuation.
      const edge = circle.center[1] < rect.at[1] ? rect.at[1] : rect.at[1] + rect.height;
      expect(Math.abs(circle.center[1] - edge)).toBeCloseTo(circle.radius, 12);
      expect(circle.center[0]).toBeGreaterThan(rect.at[0]);
      expect(circle.center[0]).toBeLessThan(rect.at[0] + rect.width);
    }

    const cone = netOf({ kind: 'cone', radius: 2, height: 4.5 });
    const sector = cone.sectors[0];
    const base = cone.circles[0];
    const reach = Math.hypot(base.center[0] - sector.center[0], base.center[1] - sector.center[1]);
    // Touching the arc from outside means the centres are apart by the two radii summed.
    expect(reach).toBeCloseTo(sector.radius + base.radius, 12);
    // And the touch is at the middle of the arc, not at some end of it.
    const towards = Math.atan2(base.center[1] - sector.center[1], base.center[0] - sector.center[0]);
    expect(towards).toBeCloseTo((sector.from + sector.to) / 2, 12);
  });

  it('bounds every piece, arcs and circles included, not only their ends', () => {
    for (const solid of [
      { kind: 'cylinder', radius: 3, height: 5 },
      { kind: 'cone', radius: 2, height: 4.5 },
      { kind: 'cone', radius: 3, height: 1 },
    ] as const) {
      const net = netOf(solid);
      for (const [x, y] of outline(net)) {
        expect(x).toBeGreaterThanOrEqual(net.bounds.min[0] - 1e-9);
        expect(x).toBeLessThanOrEqual(net.bounds.max[0] + 1e-9);
        expect(y).toBeGreaterThanOrEqual(net.bounds.min[1] - 1e-9);
        expect(y).toBeLessThanOrEqual(net.bounds.max[1] + 1e-9);
      }
    }

    // A wide cone: its arc sweeps past the x axis, so the widest point of the drawing is
    // the bulge of the arc and not any end of it. Bounding the ends alone would lose it.
    const wide = netOf({ kind: 'cone', radius: 3, height: 1 });
    const sector = wide.sectors[0];
    expect(sector.from).toBeLessThan(0);
    expect(Math.abs(sector.radius * Math.cos(sector.from))).toBeLessThan(sector.radius / 2);
    expect(wide.bounds.max[0]).toBeCloseTo(sector.radius, 12);
    expect(wide.bounds.min[0]).toBeCloseTo(-sector.radius, 12);
  });

  it('labels the circumference, the height, the slant and the angle on the pieces they measure', () => {
    const cylinder = netOf({ kind: 'cylinder', radius: 3, height: 5 });
    const rect = cylinder.rects[0];
    const around = cylinder.measures.find((measure) => measure.key === 'circumference');
    const tall = cylinder.measures.find((measure) => measure.key === 'height');
    expect(around?.value).toBeCloseTo(2 * Math.PI * 3, 12);
    expect(tall?.value).toBeCloseTo(5, 12);
    // The circumference is written along the edge that became it, the height along a side.
    expect(around?.at[1]).toBeCloseTo(rect.at[1] + rect.height, 12);
    expect(tall?.at[0]).toBeCloseTo(rect.at[0], 12);
    expect(tall?.at[1]).toBeCloseTo(rect.at[1] + rect.height / 2, 12);

    const cone = netOf({ kind: 'cone', radius: 2, height: 4.5 });
    const sector = cone.sectors[0];
    const slant = cone.measures.find((measure) => measure.key === 'slant');
    const angle = cone.measures.find((measure) => measure.key === 'angle');
    const arc = cone.measures.find((measure) => measure.key === 'circumference');
    expect(slant?.value).toBeCloseTo(sector.radius, 12);
    expect(angle?.value).toBeCloseTo(sector.to - sector.from, 12);
    expect(arc?.value).toBeCloseTo(2 * Math.PI * 2, 12);
    // The arc length is written on the arc; the angle stays near the apex it opens at.
    expect(Math.hypot(arc?.at[0] ?? 0, arc?.at[1] ?? 0)).toBeCloseTo(sector.radius, 12);
    expect(Math.hypot(angle?.at[0] ?? 0, angle?.at[1] ?? 0)).toBeLessThan(sector.radius);
    // Every label sits inside the drawing it belongs to.
    for (const net of [cylinder, cone]) {
      for (const measure of net.measures) {
        expect(measure.at[0]).toBeGreaterThanOrEqual(net.bounds.min[0] - 1e-9);
        expect(measure.at[0]).toBeLessThanOrEqual(net.bounds.max[0] + 1e-9);
        expect(measure.at[1]).toBeGreaterThanOrEqual(net.bounds.min[1] - 1e-9);
        expect(measure.at[1]).toBeLessThanOrEqual(net.bounds.max[1] + 1e-9);
      }
    }
  });

  it('refuses a sphere and says that its surface cannot be flattened', () => {
    const outcome = unfoldSolid({ kind: 'sphere', radius: 4 });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toMatch(/Сферу нельзя развернуть/);
    expect(outcome.reason).toMatch(/кривизн/);
  });

  it('refuses a size that is not a positive number', () => {
    const bad: NetSolid[] = [
      { kind: 'cylinder', radius: 0, height: 5 },
      { kind: 'cylinder', radius: 3, height: 0 },
      { kind: 'cylinder', radius: -3, height: 5 },
      { kind: 'cone', radius: 2, height: -1 },
      { kind: 'cone', radius: Number.NaN, height: 4 },
      { kind: 'cone', radius: 2, height: Number.POSITIVE_INFINITY },
    ];
    for (const solid of bad) {
      const outcome = unfoldSolid(solid);
      expect(outcome.ok).toBe(false);
      if (outcome.ok) continue;
      expect(outcome.reason).toMatch(/положительными/);
    }
  });
});

describe('round-solid net surface mapping', () => {
  it('round-trips a point on the cylinder side', () => {
    const solid = { kind: 'cylinder' as const, radius: 2, height: 5 };
    const net = netOf(solid);
    const position = { surface: 'side' as const, chart: 'positive' as const, u: 0.5, v: 0, t: 0.25 };
    const flat = solidNetPoint(net, solid, position);
    expect(flat).not.toBeNull();
    const restored = flat && solidNetHit(net, solid, flat);
    expect(restored?.surface).toBe('side');
    expect(restored?.t).toBeCloseTo(0.25, 12);
    expect(restored?.u).toBeCloseTo(0.5, 12);
  });

  it('distinguishes both cylinder caps', () => {
    const solid = { kind: 'cylinder' as const, radius: 2, height: 5 };
    const net = netOf(solid);
    expect(solidNetHit(net, solid, net.circles[0].center)?.surface).toBe('base');
    expect(solidNetHit(net, solid, net.circles[1].center)?.surface).toBe('top');
  });

  it('maps the cone apex to a canonical side chart', () => {
    const solid = { kind: 'cone' as const, radius: 2, height: 5 };
    const net = netOf(solid);
    expect(solidNetHit(net, solid, net.sectors[0].center)).toEqual({
      surface: 'side', chart: 'positive', u: 0, v: 0, t: 1,
    });
  });

  it('copies only one cone generatrix as a straight surface segment', () => {
    const solid = { kind: 'cone' as const, radius: 3, height: 1 };
    const net = netOf(solid);
    const near = { surface: 'side' as const, chart: 'positive' as const, u: 0, v: 0, t: 0.2 };
    const far = { ...near, t: 0.8 };
    const opposite = { ...near, chart: 'negative' as const };
    expect(solidNetSegment(net, solid, near, far)).not.toBeNull();
    expect(solidNetSegment(net, solid, near, opposite)).toBeNull();
  });
});
