import { describe, expect, it } from 'vitest';
import type { Plane } from '../geometry/section';
import { type Rad, radIsZero, radSub } from '../math/rad';
import { type V3, v3int, vAdd, vDot, vLenSq, vScale, vSub } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { conicOutline } from '../geometry/conicOutline';
import { dot, unit, type Vec } from '../geometry/vec';
import { radToNumber } from '../math/rad';
import { vApprox } from '../math/vec3';
import { conicSection, type ConicBody } from './conicSection';
import { solidSection } from './solidSection';

const int = (n: number): Rad => ({ terms: n === 0 ? [] : [{ r: 1n, c: { n: BigInt(n), d: 1n } }] });

/** Axes with an integer direction and two integer vectors perpendicular to it. */
const FRAMES: { axis: V3; u: V3; v: V3 }[] = [
  { axis: v3int(0, 0, 4), u: v3int(1, 0, 0), v: v3int(0, 1, 0) },
  { axis: v3int(2, 4, 4), u: v3int(0, 1, -1), v: v3int(4, -1, -1) },
  { axis: v3int(-2, 3, 6), u: v3int(3, 2, 0), v: v3int(0, 2, -1) },
];

const mul = (a: V3, k: number): V3 => vScale(a, int(k));

/** Every corner lies on the plane, and on the rim of a base or at the apex: the solid's own boundary. */
function expectOnPlaneAndRim(body: BodyGeometry, plane: Plane, corners: V3[]): void {
  if (body.kind === 'sphere' || body.kind === 'frustum') throw new Error('not a body of this sweep');
  const apex = body.kind === 'cone' ? body.apex : null;
  const direction = vSub(body.kind === 'cone' ? body.apex : body.top, body.base);
  for (const corner of corners) {
    expect(radIsZero(vDot(plane.normal, vSub(corner, plane.point)))).toBe(true);
    if (apex && radIsZero(vLenSq(vSub(corner, apex)))) continue;
    const from = vSub(corner, body.base);
    const level = vDot(from, direction);
    const atTop = body.kind === 'cylinder' && radIsZero(radSub(level, vLenSq(direction)));
    // The corner is on a base plane (or on the upper one of a cylinder) and on its circle.
    expect(radIsZero(level) || atTop).toBe(true);
    const lift = atTop ? direction : v3int(0, 0, 0);
    expect(radIsZero(radSub(vLenSq(vSub(from, lift)), body.radiusSq))).toBe(true);
  }
}

describe('exact oblique sections of a cylinder and a cone', () => {
  it('every corner of a cut parallel to a cylinder axis is on the plane and on a rim, over axes and offsets', () => {
    let built = 0;
    for (const frame of FRAMES) {
      const cylinder: BodyGeometry = { kind: 'cylinder', base: v3int(0, 0, 0), top: frame.axis, radiusSq: int(400) };
      for (let a = -3; a <= 3; a += 1) {
        for (let b = -3; b <= 3; b += 1) {
          if (a === 0 && b === 0) continue;
          const normal = vAdd(mul(frame.u, a), mul(frame.v, b));
          for (let offset = -2; offset <= 2; offset += 1) {
            const plane: Plane = { point: mul(normal, offset), normal };
            const cut = solidSection(cylinder, plane);
            if (cut.ok && cut.section.kind === 'polygon' && cut.section.shape === 'parallel-to-axis') {
              built += 1;
              expect(cut.section.polygon).toHaveLength(4);
              expectOnPlaneAndRim(cylinder, plane, cut.section.polygon);
            } else if (!cut.ok) {
              expect(['empty', 'contact', 'inexact']).toContain(cut.kind);
            }
          }
        }
      }
    }
    expect(built).toBeGreaterThan(40);
  });

  it('every corner of a cut through a cone apex is the apex or on the base rim, over axes and tilts', () => {
    let built = 0;
    for (const frame of FRAMES) {
      const cone: BodyGeometry = { kind: 'cone', base: v3int(0, 0, 0), apex: frame.axis, radiusSq: int(400) };
      for (let a = -3; a <= 3; a += 1) {
        for (let b = -3; b <= 3; b += 1) {
          for (let c = -3; c <= 3; c += 1) {
            const normal = vAdd(vAdd(mul(frame.u, a), mul(frame.v, b)), mul(frame.axis, c));
            if (radIsZero(vLenSq(normal))) continue;
            const plane: Plane = { point: frame.axis, normal };
            const cut = solidSection(cone, plane);
            if (cut.ok && cut.section.kind === 'polygon' && cut.section.shape === 'through-apex') {
              built += 1;
              expect(cut.section.polygon).toHaveLength(3);
              expectOnPlaneAndRim(cone, plane, cut.section.polygon);
            } else if (!cut.ok) {
              expect(['empty', 'contact', 'inexact']).toContain(cut.kind);
            }
          }
        }
      }
    }
    expect(built).toBeGreaterThan(40);
  });

  it('the exact classification and the numeric outline agree on every oblique plane: met, missed, and the ellipse area', () => {
    let drawn = 0;
    let missed = 0;
    let areas = 0;
    const disagreements: string[] = [];
    for (const frame of FRAMES) {
      const bodies: ConicBody[] = [
        { kind: 'cylinder', base: v3int(0, 0, 0), top: frame.axis, radiusSq: int(9) },
        { kind: 'cone', base: v3int(0, 0, 0), apex: frame.axis, radiusSq: int(9) },
      ];
      for (const body of bodies) {
        const end = body.kind === 'cone' ? body.apex : body.top;
        const solid =
          body.kind === 'cone'
            ? ({ kind: 'cone', base: vApprox(body.base), apex: vApprox(end), radius: 3 } as const)
            : ({ kind: 'cylinder', base: vApprox(body.base), top: vApprox(end), radius: 3 } as const);
        for (let a = -3; a <= 3; a += 1) {
          for (let b = -3; b <= 3; b += 1) {
            for (let c = -3; c <= 3; c += 1) {
              const normal = vAdd(vAdd(mul(frame.u, a), mul(frame.v, b)), mul(frame.axis, c));
              if (radIsZero(vLenSq(normal))) continue;
              for (const shift of [-3, -1, 0, 1, 2, 3, 5]) {
                // Planes at several levels along the axis: the point moves along the axis by shift/4 of its length.
                const plane: Plane = { point: vScaleQuarter(frame.axis, shift), normal };
                const exactCut = solidSection(body, plane);
                if (exactCut.ok || exactCut.kind !== 'unsupported') continue;
                const exact = conicSection(body, plane);
                const outline = conicOutline(solid, vApprox(plane.point), vApprox(plane.normal));
                if (!exact.ok) {
                  if (exact.kind === 'empty') {
                    missed += 1;
                    if (outline) disagreements.push(`empty but drawn: ${a},${b},${c},${shift}`);
                  }
                  continue;
                }
                if (!outline) {
                  disagreements.push(`met but not drawn: ${a},${b},${c},${shift}`);
                  continue;
                }
                drawn += 1;
                if (exact.area?.kind === 'exact') {
                  areas += 1;
                  const n = unit(vApprox(plane.normal)) as Vec;
                  let twice = 0;
                  const loop = outline.loop;
                  for (let i = 0; i < loop.length; i += 1) {
                    const p = loop[i];
                    const q = loop[(i + 1) % loop.length];
                    twice += dot(n, [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]);
                  }
                  const ratio = Math.abs(twice) / 2 / (Math.PI * radToNumber(exact.area.overPi));
                  if (ratio < 0.999 || ratio > 1.0000001) disagreements.push(`area ${ratio}: ${a},${b},${c},${shift}`);
                }
              }
            }
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    expect(drawn).toBeGreaterThan(200);
    expect(missed).toBeGreaterThan(20);
    expect(areas).toBeGreaterThan(5);
  });
});

/** The vector scaled by shift/4. */
function vScaleQuarter(a: V3, shift: number): V3 {
  return vScale(a, { terms: shift === 0 ? [] : [{ r: 1n, c: { n: BigInt(shift), d: 4n } }] });
}
