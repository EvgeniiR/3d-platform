import { describe, expect, it } from 'vitest';
import { angleMark, angleMarkHit, angleMarkIntersectsRect } from './sketchAngle';

type Pt2 = [number, number];

function at(vertex: Pt2, angleDeg: number, length: number): Pt2 {
  const rad = (angleDeg * Math.PI) / 180;
  return [vertex[0] + Math.cos(rad) * length, vertex[1] + Math.sin(rad) * length];
}

/** The endpoints an SVG elliptical-arc `d` runs between, and its sweep flag. */
function readArc(d: string): { from: Pt2; to: Pt2; sweep: number; r: number } {
  const match = d.match(/^M (\S+) (\S+) A (\S+) \S+ 0 0 (\d) (\S+) (\S+)$/);
  if (!match) throw new Error(`not an arc: ${d}`);
  return {
    from: [Number(match[1]), Number(match[2])],
    to: [Number(match[5]), Number(match[6])],
    sweep: Number(match[4]),
    r: Number(match[3]),
  };
}

describe('angleMark', () => {
  const vertex: Pt2 = [2, -1];

  it('puts both arc ends on the two rays, at one radius from the vertex', () => {
    for (const first of [0, 40, 130, 250, 340]) {
      for (const spread of [20, 60, 90, 140, 179]) {
        const a = at(vertex, first, 3);
        const b = at(vertex, first + spread, 5);
        const mark = angleMark(vertex, a, b, 0.6);
        expect(mark).not.toBeNull();
        if (!mark) continue;
        const arc = readArc(mark.arcs[0]);
        expect(Math.hypot(arc.from[0] - vertex[0], arc.from[1] - vertex[1])).toBeCloseTo(arc.r, 9);
        expect(Math.hypot(arc.to[0] - vertex[0], arc.to[1] - vertex[1])).toBeCloseTo(arc.r, 9);
        // On the rays themselves, not merely at the right distance.
        const cross = (p: Pt2, q: Pt2): number => (p[0] - vertex[0]) * (q[1] - vertex[1]) - (p[1] - vertex[1]) * (q[0] - vertex[0]);
        expect(Math.abs(cross(arc.from, a))).toBeLessThan(1e-9);
        expect(Math.abs(cross(arc.to, b))).toBeLessThan(1e-9);
      }
    }
  });

  it('always sweeps the lesser angle, never the reflex one, whichever order the rays come in', () => {
    for (const first of [0, 55, 155, 285]) {
      for (const spread of [15, 75, 120, 170]) {
        const a = at(vertex, first, 4);
        const b = at(vertex, first + spread, 4);
        for (const [one, two] of [
          [a, b],
          [b, a],
        ] as [Pt2, Pt2][]) {
          const mark = angleMark(vertex, one, two, 0.5);
          const arc = readArc((mark as NonNullable<typeof mark>).arcs[0]);
          // An SVG arc with large-arc 0 spans at most 180°; the mark is right only if the
          // chord it spans matches the lesser angle between the rays.
          const chord = Math.hypot(arc.to[0] - arc.from[0], arc.to[1] - arc.from[1]);
          const expected = 2 * arc.r * Math.sin((Math.min(spread, 360 - spread) * Math.PI) / 360);
          expect(chord).toBeCloseTo(expected, 9);
        }
      }
    }
  });

  it('draws one to three concentric arcs, growing outward', () => {
    const a = at(vertex, 10, 6);
    const b = at(vertex, 80, 6);
    for (const arcs of [1, 2, 3]) {
      const mark = angleMark(vertex, a, b, 0.5, { arcs });
      expect(mark?.arcs).toHaveLength(arcs);
      const radii = (mark?.arcs ?? []).map((d) => readArc(d).r);
      for (let i = 1; i < radii.length; i += 1) expect(radii[i]).toBeGreaterThan(radii[i - 1]);
    }
  });

  it('never lets the mark outgrow the corner it marks, however short the rays', () => {
    for (const shorter of [0.2, 0.5, 1, 3, 10]) {
      const a = at(vertex, 0, shorter);
      const b = at(vertex, 70, 8);
      const mark = angleMark(vertex, a, b, 0.6, { arcs: 3 });
      const outer = Math.max(...(mark?.arcs ?? []).map((d) => readArc(d).r));
      expect(outer).toBeLessThanOrEqual(shorter * 0.4);
    }
  });

  it('draws the right-angle square as three corners on the two rays, and no arc', () => {
    const a = at(vertex, 0, 5);
    const b = at(vertex, 90, 5);
    const mark = angleMark(vertex, a, b, 0.6, { square: true });
    expect(mark?.arcs).toEqual([]);
    expect(mark?.square).toHaveLength(3);
    const [onA, corner, onB] = mark?.square as Pt2[];
    const side = Math.hypot(onA[0] - vertex[0], onA[1] - vertex[1]);
    expect(Math.hypot(onB[0] - vertex[0], onB[1] - vertex[1])).toBeCloseTo(side, 9);
    expect(Math.hypot(corner[0] - onA[0], corner[1] - onA[1])).toBeCloseTo(side, 9);
    expect(Math.hypot(corner[0] - onB[0], corner[1] - onB[1])).toBeCloseTo(side, 9);
  });

  it('places the caption outside the mark, on the bisector', () => {
    const a = at(vertex, 20, 6);
    const b = at(vertex, 100, 6);
    const mark = angleMark(vertex, a, b, 0.5);
    const label = mark?.labelAt as Pt2;
    const reach = Math.hypot(label[0] - vertex[0], label[1] - vertex[1]);
    expect(reach).toBeGreaterThan(readArc((mark as NonNullable<typeof mark>).arcs[0]).r);
    const bearing = (Math.atan2(label[1] - vertex[1], label[0] - vertex[0]) * 180) / Math.PI;
    expect(((bearing % 360) + 360) % 360).toBeCloseTo(60, 6);
  });

  it('marks a straight angle on one side rather than dividing by an undefined bisector', () => {
    const mark = angleMark(vertex, at(vertex, 0, 4), at(vertex, 180, 4), 0.5);
    expect(mark).not.toBeNull();
    const label = mark?.labelAt as Pt2;
    expect(Number.isFinite(label[0]) && Number.isFinite(label[1])).toBe(true);
    expect(Math.hypot(label[0] - vertex[0], label[1] - vertex[1])).toBeGreaterThan(0);
  });

  it('has nothing to draw when a ray has no length', () => {
    expect(angleMark(vertex, vertex, at(vertex, 45, 3), 0.5)).toBeNull();
    expect(angleMark(vertex, at(vertex, 45, 3), vertex, 0.5)).toBeNull();
  });
});

describe('angleMarkHit', () => {
  const vertex: Pt2 = [0, 0];
  const a: Pt2 = [6, 0];
  const b: Pt2 = [0, 6];

  it('catches a pointer on the arc and lets go a little off it', () => {
    const mark = angleMark(vertex, a, b, 0.6)!;
    const r = mark.radii[0];
    const on: Pt2 = [r * Math.SQRT1_2, r * Math.SQRT1_2];
    expect(angleMarkHit(vertex, a, b, 0.6, {}, on, 0.05)).toBe(true);
    const off: Pt2 = [(r + 0.2) * Math.SQRT1_2, (r + 0.2) * Math.SQRT1_2];
    expect(angleMarkHit(vertex, a, b, 0.6, {}, off, 0.05)).toBe(false);
  });

  it('is not a full ring: the three quarters the arc never draws stay unclickable', () => {
    const r = angleMark(vertex, a, b, 0.6)!.radii[0];
    for (const bearing of [135, 200, 270, 315]) {
      const rad = (bearing * Math.PI) / 180;
      const outside: Pt2 = [Math.cos(rad) * r, Math.sin(rad) * r];
      expect(angleMarkHit(vertex, a, b, 0.6, {}, outside, 0.05)).toBe(false);
    }
    for (const bearing of [5, 45, 85]) {
      const rad = (bearing * Math.PI) / 180;
      const inside: Pt2 = [Math.cos(rad) * r, Math.sin(rad) * r];
      expect(angleMarkHit(vertex, a, b, 0.6, {}, inside, 0.05)).toBe(true);
    }
  });

  it('catches any of the concentric arcs, not only the outermost', () => {
    const mark = angleMark(vertex, a, b, 0.6, { arcs: 3 })!;
    for (const r of mark.radii) {
      const on: Pt2 = [r * Math.SQRT1_2, r * Math.SQRT1_2];
      expect(angleMarkHit(vertex, a, b, 0.6, { arcs: 3 }, on, 0.02)).toBe(true);
    }
  });

  it('catches the right-angle square along its two sides, not at its empty middle', () => {
    const mark = angleMark(vertex, a, b, 0.6, { square: true })!;
    const [onA, corner, onB] = mark.square as Pt2[];
    expect(angleMarkHit(vertex, a, b, 0.6, { square: true }, corner, 0.02)).toBe(true);
    const midSide: Pt2 = [(onA[0] + corner[0]) / 2, (onA[1] + corner[1]) / 2];
    expect(angleMarkHit(vertex, a, b, 0.6, { square: true }, midSide, 0.02)).toBe(true);
    const middle: Pt2 = [corner[0] / 2, corner[1] / 2];
    expect(angleMarkHit(vertex, a, b, 0.6, { square: true }, middle, 0.02)).toBe(false);
    expect(onB).toBeTruthy();
  });

  it('never claims a hit where there is no mark at all', () => {
    expect(angleMarkHit(vertex, vertex, b, 0.6, {}, [1, 1], 0.5)).toBe(false);
    expect(angleMarkHit(vertex, a, b, 0.6, {}, vertex, 0.5)).toBe(false);
  });
});

describe('angleMarkIntersectsRect', () => {
  const vertex: Pt2 = [0, 0];
  const a: Pt2 = [10, 0];
  const b: Pt2 = [0, 10];

  it('selects a marquee crossing the visible arc without containing a defining point', () => {
    expect(
      angleMarkIntersectsRect(
        vertex,
        a,
        b,
        0.66,
        {},
        {
          minX: 0.43,
          minY: 0.43,
          maxX: 0.5,
          maxY: 0.5,
        },
      ),
    ).toBe(true);
  });

  it('rejects a marquee around a distant defining point that misses the glyph', () => {
    expect(
      angleMarkIntersectsRect(
        vertex,
        a,
        b,
        0.66,
        {},
        {
          minX: 9.5,
          minY: -0.2,
          maxX: 10.2,
          maxY: 0.2,
        },
      ),
    ).toBe(false);
  });

  it('uses the two visible square sides rather than its empty interior', () => {
    expect(
      angleMarkIntersectsRect(
        vertex,
        a,
        b,
        0.66,
        { square: true },
        {
          minX: 0.49,
          minY: 0.2,
          maxX: 0.53,
          maxY: 0.3,
        },
      ),
    ).toBe(true);
    expect(
      angleMarkIntersectsRect(
        vertex,
        a,
        b,
        0.66,
        { square: true },
        {
          minX: 0.22,
          minY: 0.22,
          maxX: 0.28,
          maxY: 0.28,
        },
      ),
    ).toBe(false);
  });
});
