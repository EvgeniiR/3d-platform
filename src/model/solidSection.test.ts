import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radToNumber } from '../math/rad';
import { v3int, vLenSq, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { solidSection } from './solidSection';

const int = (n: number) => ({ terms: n === 0 ? [] : [{ r: 1n, c: { n: BigInt(n), d: 1n } }] });

/** A cylinder of radius 2 and height 5 along the z axis. */
const cylinder: BodyGeometry = {
  kind: 'cylinder',
  base: v3int(0, 0, 0),
  top: v3int(0, 0, 5),
  radiusSq: int(4),
};

/** A cone of radius 2 and height 4 along the z axis. */
const cone: BodyGeometry = {
  kind: 'cone',
  base: v3int(0, 0, 0),
  apex: v3int(0, 0, 4),
  radiusSq: int(4),
};

const sphere: BodyGeometry = { kind: 'sphere', center: v3int(0, 0, 0), radiusSq: int(25) };

function plane(a: V3, b: V3, c: V3) {
  const built = planeFromPoints(a, b, c);
  if (!built) throw new Error('the plane was not built');
  return built;
}

describe('section of a round solid', () => {
  it('perpendicular to the axis a cylinder gives a disc of its own radius', () => {
    const cut = solidSection(cylinder, plane(v3int(1, 0, 2), v3int(0, 1, 2), v3int(-1, 0, 2)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'circle') throw new Error('a disc was expected');
    expect(radToNumber(cut.section.radiusSq)).toBeCloseTo(4, 12);
    expect(radToNumber(cut.section.center.z)).toBeCloseTo(2, 12);
  });

  it('perpendicular to the axis a cone gives a similar disc', () => {
    // At half the height the radius is half as large, so r² is four times smaller.
    const cut = solidSection(cone, plane(v3int(1, 0, 2), v3int(0, 1, 2), v3int(-1, 0, 2)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'circle') throw new Error('a disc was expected');
    expect(radToNumber(cut.section.radiusSq)).toBeCloseTo(1, 12);
  });

  it('the axial section of a cylinder is a 2r by h rectangle', () => {
    const cut = solidSection(cylinder, plane(v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 0, 1)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('a polygon was expected');
    const [a, b, c] = cut.section.polygon;
    expect(cut.section.polygon).toHaveLength(4);
    expect(radToNumber(vLenSq(vSub(b, a)))).toBeCloseTo(16, 10);
    expect(radToNumber(vLenSq(vSub(c, b)))).toBeCloseTo(25, 10);
  });

  it('the axial section of a cone is a triangle with the cone apex', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 0, 1)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('a polygon was expected');
    expect(cut.section.polygon).toHaveLength(3);
    expect(radToNumber(cut.section.polygon[2].z)).toBeCloseTo(4, 12);
  });

  it('any section of a sphere is a disc, and through the center it is a great one', () => {
    const through = solidSection(sphere, plane(v3int(1, 0, 0), v3int(0, 1, 0), v3int(-1, 0, 0)));
    expect(through.ok).toBe(true);
    if (!through.ok || through.section.kind !== 'circle') throw new Error('a disc was expected');
    expect(radToNumber(through.section.radiusSq)).toBeCloseTo(25, 12);
    expect(through.note).toContain('большой круг');

    // The plane z = 3: r² = 25 − 9 = 16.
    const aside = solidSection(sphere, plane(v3int(1, 0, 3), v3int(0, 1, 3), v3int(-1, 0, 3)));
    expect(aside.ok).toBe(true);
    if (!aside.ok || aside.section.kind !== 'circle') throw new Error('a disc was expected');
    expect(radToNumber(aside.section.radiusSq)).toBeCloseTo(16, 12);
  });

  it('a plane missing the sphere gives no section', () => {
    const cut = solidSection(sphere, plane(v3int(1, 0, 7), v3int(0, 1, 7), v3int(-1, 0, 7)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('не пересекает');
  });

  it('a plane above the cylinder gives no section', () => {
    const cut = solidSection(cylinder, plane(v3int(1, 0, 9), v3int(0, 1, 9), v3int(-1, 0, 9)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('не пересекает');
  });

  it('an oblique section of a cylinder is blocked with an explanation', () => {
    const cut = solidSection(cylinder, plane(v3int(0, 0, 1), v3int(1, 0, 2), v3int(0, 1, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('эллипс');
  });

  it('an oblique section of a cone is blocked with the same explanation', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 1), v3int(1, 0, 2), v3int(0, 1, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('эллипс');
  });

  it('a plane parallel to a cylinder axis gives a rectangle of the cylinder height off the axis', () => {
    // The plane x = 1 cuts the base circle of radius 2 in a chord of length 2·√3.
    const cut = solidSection(cylinder, plane(v3int(1, 0, 0), v3int(1, 1, 0), v3int(1, 0, 1)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('a polygon was expected');
    expect(cut.section.shape).toBe('parallel-to-axis');
    const [a, b, c] = cut.section.polygon;
    expect(radToNumber(vLenSq(vSub(b, a)))).toBeCloseTo(12, 10);
    expect(radToNumber(vLenSq(vSub(c, b)))).toBeCloseTo(25, 10);
  });

  it('a plane touching a cylinder along a generator is a contact on its two ends', () => {
    const cut = solidSection(cylinder, plane(v3int(2, 0, 0), v3int(2, 1, 0), v3int(2, 0, 1)));
    expect(cut.ok).toBe(false);
    if (cut.ok) return;
    expect(cut.kind).toBe('contact');
    expect(cut.contact).toHaveLength(2);
  });

  it('a parallel plane beyond the radius misses the cylinder', () => {
    const cut = solidSection(cylinder, plane(v3int(3, 0, 0), v3int(3, 1, 0), v3int(3, 0, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.kind).toBe('empty');
  });

  it('a plane through the apex of a cone gives an isosceles triangle on a chord of the base', () => {
    // Through the apex (0,0,4) and the chord x = 1 of the base: the chord is 2·√3 long.
    const cut = solidSection(cone, plane(v3int(0, 0, 4), v3int(1, 0, 0), v3int(1, 1, 0)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('a polygon was expected');
    expect(cut.section.shape).toBe('through-apex');
    const [a, b, apex] = cut.section.polygon;
    expect(radToNumber(vLenSq(vSub(b, a)))).toBeCloseTo(12, 10);
    expect(radToNumber(vLenSq(vSub(apex, a)))).toBeCloseTo(radToNumber(vLenSq(vSub(apex, b))), 10);
  });

  it('a plane through the apex touching the cone is a contact along a generator', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 4), v3int(2, 0, 0), v3int(2, 1, 0)));
    expect(cut.ok).toBe(false);
    if (cut.ok) return;
    expect(cut.kind).toBe('contact');
    expect(cut.contact).toHaveLength(2);
  });

  it('a plane through the apex that misses the base touches the cone at the apex only', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 4), v3int(3, 0, 0), v3int(3, 1, 0)));
    expect(cut.ok).toBe(false);
    if (cut.ok) return;
    expect(cut.kind).toBe('contact');
    expect(cut.contact).toHaveLength(1);
  });

  it('a frustum is cut only across the axis and along it', () => {
    const frustum: BodyGeometry = { kind: 'frustum', base: v3int(0, 0, 0), top: v3int(0, 0, 4), radiusSq: int(9), topRadiusSq: int(4) };
    const cut = solidSection(frustum, plane(v3int(1, 0, 0), v3int(1, 1, 0), v3int(1, 0, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.kind).toBe('unsupported');
  });
});
