import { describe, expect, it } from 'vitest';
import {
  solidNetHit,
  solidNetLevel,
  solidNetPoint,
  solidNetSegment,
  unfoldSolid,
  type NetSolid,
  type NetSurfacePosition,
} from './solidNet';

const frustum = (radius: number, topRadius: number, height: number): Extract<NetSolid, { kind: 'frustum' }> => ({
  kind: 'frustum',
  radius,
  topRadius,
  height,
});

const GRID: [number, number, number][] = [];
for (const r of [1, 2.5, 4, 9]) for (const ratio of [0.05, 0.3, 0.5, 0.8, 0.97]) for (const h of [0.5, 2, 7]) GRID.push([r, r * ratio, h]);

describe('the net of a frustum of a cone is an annular sector', () => {
  it('keeps every length: both arcs are the base circumferences, the edge is the slant, the area is π(r + r₂)l', () => {
    for (const [r, r2, h] of GRID) {
      const outcome = unfoldSolid(frustum(r, r2, h));
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) continue;
      const [sector] = outcome.net.sectors;
      const inner = sector.innerRadius!;
      const angle = sector.to - sector.from;
      const label = `${r} ${r2} ${h}`;
      expect(angle * sector.radius, label).toBeCloseTo(2 * Math.PI * r, 9);
      expect(angle * inner, label).toBeCloseTo(2 * Math.PI * r2, 9);
      expect(sector.radius - inner, label).toBeCloseTo(Math.hypot(h, r - r2), 9);
      expect((angle / 2) * (sector.radius ** 2 - inner ** 2), label).toBeCloseTo(Math.PI * (r + r2) * Math.hypot(h, r - r2), 8);
      // Two base circles: the lower beyond the outer arc, the upper inside the inner one; each touches its arc once.
      const [lower, upper] = outcome.net.circles;
      const mid = (sector.from + sector.to) / 2;
      const distance = (c: { center: readonly [number, number] }) =>
        Math.hypot(c.center[0] - sector.center[0], c.center[1] - sector.center[1]);
      expect(distance(lower), label).toBeCloseTo(sector.radius + r, 9);
      expect(distance(upper), label).toBeCloseTo(inner - r2, 9);
      expect(Math.atan2(upper.center[1], upper.center[0]) - mid, label).toBeCloseTo(0, 9);
      expect(lower.radius).toBe(r);
      expect(upper.radius).toBe(r2);
      // The bounding box holds the whole sheet.
      expect(outcome.net.bounds.min[0]).toBeLessThanOrEqual(sector.center[0] + 1e-9);
    }
  });

  it('refuses a frustum whose upper radius is not smaller, or any size that is not positive', () => {
    for (const bad of [frustum(2, 2, 1), frustum(2, 3, 1), frustum(2, 0, 1), frustum(0, 0, 1), frustum(2, 1, 0), frustum(2, -1, 1)])
      expect(unfoldSolid(bad).ok, JSON.stringify(bad)).toBe(false);
  });

  it('places a surface point and reads it back, over every angle and share of the height', () => {
    for (const [r, r2, h] of GRID.filter((_, index) => index % 7 === 0)) {
      const solid = frustum(r, r2, h);
      const outcome = unfoldSolid(solid);
      if (!outcome.ok) throw new Error('net');
      for (let k = 1; k < 24; k += 1)
        for (const t of [0, 0.2, 0.5, 0.9, 1]) {
          // The middle of each arc is where a base circle is hinged: the point is on the base as well.
          if (k === 12 && (t === 0 || t === 1)) continue;
          const around = (2 * Math.PI * k) / 24;
          const x = Math.cos(around);
          const y = Math.sin(around);
          const negative = 1 + x < 1e-6;
          const position: NetSurfacePosition = {
            surface: 'side',
            chart: negative ? 'negative' : 'positive',
            u: negative ? y / (1 - x) : y / (1 + x),
            v: 0,
            t,
          };
          const at = solidNetPoint(outcome.net, solid, position);
          expect(at, `${k} ${t}`).not.toBeNull();
          if (!at) continue;
          const back = solidNetHit(outcome.net, solid, at);
          expect(back?.surface, `${k} ${t}`).toBe('side');
          expect(back?.t ?? NaN, `${k} ${t}`).toBeCloseTo(t, 7);
          // The distance from the apex of the sector is linear in the share of the height.
          const sector = outcome.net.sectors[0];
          expect(Math.hypot(at[0] - sector.center[0], at[1] - sector.center[1])).toBeCloseTo(
            sector.radius - (sector.radius - sector.innerRadius!) * t,
            9,
          );
          // A transverse cut at that share is the arc through it.
          const level = solidNetLevel(outcome.net, solid, t);
          expect(level?.kind).toBe('arc');
          if (level?.kind === 'arc') expect(level.radius).toBeCloseTo(Math.hypot(at[0] - sector.center[0], at[1] - sector.center[1]), 9);
        }
    }
  });

  it('hits the lower base as base, the upper one as top, and misses the gap in the middle of the sheet', () => {
    const solid = frustum(4, 2, 3);
    const outcome = unfoldSolid(solid);
    if (!outcome.ok) throw new Error('net');
    const [lower, upper] = outcome.net.circles;
    expect(solidNetHit(outcome.net, solid, lower.center)?.surface).toBe('base');
    expect(solidNetHit(outcome.net, solid, upper.center)?.surface).toBe('top');
    // The removed tip of the whole cone is not a point of the frustum: below the apex, in the hole of the sheet.
    const apex = outcome.net.sectors[0].center;
    expect(solidNetHit(outcome.net, solid, [apex[0], apex[1] - outcome.net.sectors[0].innerRadius! / 2])).toBeNull();
  });

  it('keeps a segment straight only along one generatrix', () => {
    const solid = frustum(4, 2, 3);
    const outcome = unfoldSolid(solid);
    if (!outcome.ok) throw new Error('net');
    const along = (t: number, angleQ: number): NetSurfacePosition => ({ surface: 'side', chart: 'positive', u: angleQ, v: 0, t });
    expect(solidNetSegment(outcome.net, solid, along(0, 0.3), along(1, 0.3))).not.toBeNull();
    expect(solidNetSegment(outcome.net, solid, along(0.2, 0.3), along(0.7, 0.9))).toBeNull();
  });
});
