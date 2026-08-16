import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radToNumber } from '../math/rad';
import { v3int, vLenSq, vSub, type V3 } from '../math/vec3';
import type { BodyGeometry } from './bodies';
import { solidSection } from './solidSection';

const int = (n: number) => ({ terms: n === 0 ? [] : [{ r: 1n, c: { n: BigInt(n), d: 1n } }] });

/** Цилиндр радиуса 2 высотой 5 вдоль оси z. */
const cylinder: BodyGeometry = {
  kind: 'cylinder',
  base: v3int(0, 0, 0),
  top: v3int(0, 0, 5),
  radiusSq: int(4),
};

/** Конус радиуса 2 высотой 4 вдоль оси z. */
const cone: BodyGeometry = {
  kind: 'cone',
  base: v3int(0, 0, 0),
  apex: v3int(0, 0, 4),
  radiusSq: int(4),
};

const sphere: BodyGeometry = { kind: 'sphere', center: v3int(0, 0, 0), radiusSq: int(25) };

function plane(a: V3, b: V3, c: V3) {
  const built = planeFromPoints(a, b, c);
  if (!built) throw new Error('плоскость не построилась');
  return built;
}

describe('сечение круглого тела', () => {
  it('перпендикулярно оси цилиндр даёт круг своего радиуса', () => {
    const cut = solidSection(cylinder, plane(v3int(1, 0, 2), v3int(0, 1, 2), v3int(-1, 0, 2)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'circle') throw new Error('ожидался круг');
    expect(radToNumber(cut.section.radiusSq)).toBeCloseTo(4, 12);
    expect(radToNumber(cut.section.center.z)).toBeCloseTo(2, 12);
  });

  it('перпендикулярно оси конус даёт подобный круг', () => {
    // На половине высоты радиус вдвое меньше, значит r² вчетверо меньше.
    const cut = solidSection(cone, plane(v3int(1, 0, 2), v3int(0, 1, 2), v3int(-1, 0, 2)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'circle') throw new Error('ожидался круг');
    expect(radToNumber(cut.section.radiusSq)).toBeCloseTo(1, 12);
  });

  it('осевое сечение цилиндра — прямоугольник 2r на h', () => {
    const cut = solidSection(cylinder, plane(v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 0, 1)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('ожидался многоугольник');
    const [a, b, c] = cut.section.polygon;
    expect(cut.section.polygon).toHaveLength(4);
    expect(radToNumber(vLenSq(vSub(b, a)))).toBeCloseTo(16, 10);
    expect(radToNumber(vLenSq(vSub(c, b)))).toBeCloseTo(25, 10);
  });

  it('осевое сечение конуса — треугольник с вершиной конуса', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 0, 1)));
    expect(cut.ok).toBe(true);
    if (!cut.ok || cut.section.kind !== 'polygon') throw new Error('ожидался многоугольник');
    expect(cut.section.polygon).toHaveLength(3);
    expect(radToNumber(cut.section.polygon[2].z)).toBeCloseTo(4, 12);
  });

  it('любое сечение шара — круг, и через центр он большой', () => {
    const through = solidSection(sphere, plane(v3int(1, 0, 0), v3int(0, 1, 0), v3int(-1, 0, 0)));
    expect(through.ok).toBe(true);
    if (!through.ok || through.section.kind !== 'circle') throw new Error('ожидался круг');
    expect(radToNumber(through.section.radiusSq)).toBeCloseTo(25, 12);
    expect(through.note).toContain('большой круг');

    // Плоскость z = 3: r² = 25 − 9 = 16.
    const aside = solidSection(sphere, plane(v3int(1, 0, 3), v3int(0, 1, 3), v3int(-1, 0, 3)));
    expect(aside.ok).toBe(true);
    if (!aside.ok || aside.section.kind !== 'circle') throw new Error('ожидался круг');
    expect(radToNumber(aside.section.radiusSq)).toBeCloseTo(16, 12);
  });

  it('плоскость мимо шара не даёт сечения', () => {
    const cut = solidSection(sphere, plane(v3int(1, 0, 7), v3int(0, 1, 7), v3int(-1, 0, 7)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('не пересекает');
  });

  it('плоскость выше цилиндра не даёт сечения', () => {
    const cut = solidSection(cylinder, plane(v3int(1, 0, 9), v3int(0, 1, 9), v3int(-1, 0, 9)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('не пересекает');
  });

  it('наклонное сечение цилиндра блокируется с объяснением', () => {
    const cut = solidSection(cylinder, plane(v3int(0, 0, 1), v3int(1, 0, 2), v3int(0, 1, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('эллипс');
  });

  it('наклонное сечение конуса блокируется тем же объяснением', () => {
    const cut = solidSection(cone, plane(v3int(0, 0, 1), v3int(1, 0, 2), v3int(0, 1, 1)));
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.reason).toContain('эллипс');
  });
});
