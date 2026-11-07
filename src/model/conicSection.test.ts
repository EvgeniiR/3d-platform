import { describe, expect, it } from 'vitest';
import type { Plane } from '../geometry/section';
import { radToNumber, type Rad } from '../math/rad';
import { v3int, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { conicSection, type ConicBody } from './conicSection';
import { tr } from '../i18n/messages';
import { solidSection } from './solidSection';

const int = (n: number): Rad => ({ terms: n === 0 ? [] : [{ r: 1n, c: { n: BigInt(n), d: 1n } }] });

/** A cylinder of radius 2 and height 10, and a cone of radius 2 and height 4, along the z axis. */
const cylinder: ConicBody = { kind: 'cylinder', base: v3int(0, 0, 0), top: v3int(0, 0, 10), radiusSq: int(4) };
const cone: ConicBody = { kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 4), radiusSq: int(4) };

const plane = (point: V3, normal: V3): Plane => ({ point, normal });

describe('the oblique conic sections of a cylinder and a cone', () => {
  it('every oblique plane of a cylinder is an ellipse', () => {
    const cut = conicSection(cylinder, plane(v3int(0, 0, 5), v3int(1, 0, 1)));
    expect(cut.ok && cut.curve).toBe('ellipse');
  });

  it('the ellipse whole inside a cylinder has the exact area π r² |n||d| / |n·d|', () => {
    // n = (3, 0, 4): |n| = 5, |d| = 10, n·d = 40, so S = π · 4 · 50 / 40 = 5π.
    const cut = conicSection(cylinder, plane(v3int(0, 0, 5), v3int(3, 0, 4)));
    if (!cut.ok) throw new Error('a section was expected');
    expect(cut.area?.kind).toBe('exact');
    if (cut.area?.kind === 'exact') expect(radToNumber(cut.area.overPi)).toBeCloseTo(5, 12);
  });

  it('an ellipse cut by a base has no area', () => {
    const cut = conicSection(cylinder, plane(v3int(0, 0, 1), v3int(1, 0, 1)));
    expect(cut.ok && cut.area).toBeNull();
  });

  it('a cone is cut in an ellipse, a parabola or a hyperbola by the angle against its half-angle', () => {
    // tan α = r/h = 1/2. A plane with normal (a, 0, b) makes sin β = |b|/√(a²+b²) with the axis.
    // b/a = 1/2 is the angle of the generator: the parabola.
    const at = v3int(0, 0, 1);
    const ellipse = conicSection(cone, plane(at, v3int(1, 0, 1)));
    const parabola = conicSection(cone, plane(at, v3int(2, 0, 1)));
    const hyperbola = conicSection(cone, plane(at, v3int(1, 0, 0)));
    // The parabola's normal must make sin β = sin α = 1/√5: n = (2, 0, 1) gives |b|/|n| = 1/√5.
    expect(ellipse.ok && ellipse.curve).toBe('ellipse');
    expect(parabola.ok && parabola.curve).toBe('parabola');
    expect(hyperbola.ok && hyperbola.curve).toBe('hyperbola');
  });

  it('a plane that misses the solid is empty, and one that touches the base rim is a contact', () => {
    const missed = conicSection(cylinder, plane(v3int(0, 0, 20), v3int(1, 0, 1)));
    expect(!missed.ok && missed.kind).toBe('empty');
    // x + z = 12 touches the upper rim of the cylinder at (2, 0, 10)... but 2 + 10 = 12: a supporting plane.
    const touch = conicSection(cylinder, plane(v3int(2, 0, 10), v3int(1, 0, 1)));
    expect(!touch.ok && touch.kind).toBe('contact');
    const coneMissed = conicSection(cone, plane(v3int(0, 0, -5), v3int(1, 0, 1)));
    expect(!coneMissed.ok && coneMissed.kind).toBe('empty');
  });

  it('is exactly what solidSection leaves as unsupported', () => {
    const body: BodyGeometry = cone;
    const cut = solidSection(body, plane(v3int(0, 0, 1), v3int(1, 0, 1)));
    expect(!cut.ok && cut.kind).toBe('unsupported');
  });

  it('every sentence about a cone states the true relation of the angles, over a sweep of planes', () => {
    // Cones along z with tan α = r/h from steep to flat; normals (a, b, c) on an integer grid; planes at several heights.
    const cones: [number, number][] = [
      [2, 4],
      [3, 1],
      [1, 5],
      [1, 1],
    ];
    const seen = { ellipse: 0, parabola: 0, hyperbola: 0, parallelToAxis: 0 };
    for (const [radius, height] of cones) {
      const body: ConicBody = { kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, height), radiusSq: int(radius * radius) };
      const alpha = Math.atan2(radius, height);
      for (let a = -6; a <= 6; a++) {
        for (let b = 0; b <= 6; b++) {
          for (let c = -6; c <= 6; c++) {
            if (a === 0 && b === 0) continue;
            const normal = v3int(a, b, c);
            const normalLength = Math.hypot(a, b, c);
            // Points on and off the axis: a plane parallel to the axis through the axis is an exact axial cut.
            for (const [px, pz] of [
              [0, 1],
              [0, 2],
              [1, 1],
              [1, 2],
            ]) {
              const point = v3int(px, 0, pz);
              const exact = solidSection(body, plane(point, normal));
              if (exact.ok || exact.kind !== 'unsupported') continue;
              const cut = conicSection(body, plane(point, normal));
              if (!cut.ok) continue;
              // The angle β between the plane and the axis: sin β = |n·d| / (|n||d|).
              const beta = Math.asin(Math.abs(c) / normalLength);
              // The generators parallel to the plane: n·u(φ) = c cos α + sin α |n_b| cos φ has 0, 1 or 2 zeros.
              const across = Math.hypot(a, b);
              const root = (-c * Math.cos(alpha)) / (Math.sin(alpha) * across);
              const expected = Math.abs(root) > 1 + 1e-9 ? 'ellipse' : Math.abs(Math.abs(root) - 1) <= 1e-9 ? 'parabola' : 'hyperbola';
              expect(cut.curve).toBe(expected);
              // The comparison the sentence makes.
              if (expected === 'ellipse') expect(beta).toBeGreaterThan(alpha);
              if (expected === 'parabola') expect(beta).toBeCloseTo(alpha, 9);
              if (expected === 'hyperbola') expect(beta).toBeLessThan(alpha);

              const parallelToAxis = c === 0;
              const phrases = {
                ru: { more: 'больше угла', equal: 'равен углу', less: 'меньше угла', along: 'параллельна оси' },
                en: { more: 'is greater than', equal: 'equals', less: 'is less than', along: 'parallel to the cone’s axis' },
              };
              for (const locale of ['ru', 'en'] as const) {
                const w = phrases[locale];
                const text = tr(cut.note, [], locale);
                expect(text.includes(w.more), `${locale}: ${text}`).toBe(expected === 'ellipse');
                expect(text.includes(w.equal), `${locale}: ${text}`).toBe(expected === 'parabola');
                expect(text.includes(w.less), `${locale}: ${text}`).toBe(expected === 'hyperbola' && !parallelToAxis);
                expect(text.includes(w.along), `${locale}: ${text}`).toBe(parallelToAxis);
              }
              if (c === 0) seen.parallelToAxis++;
              seen[expected]++;
            }
          }
        }
      }
    }
    expect(seen.ellipse).toBeGreaterThan(50);
    expect(seen.parabola).toBeGreaterThan(0);
    expect(seen.hyperbola).toBeGreaterThan(50);
    expect(seen.parallelToAxis).toBeGreaterThan(20);
  });
});
