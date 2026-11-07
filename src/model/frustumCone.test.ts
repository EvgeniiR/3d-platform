import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { parseExact } from '../math/parse';
import { type Rad, radEq, radMulRat, radToNumber } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vLenSq, vSub } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from './bodies';
import { bodySurfacePoint } from './bodySurface';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { measuresOfSolid } from './solidMeasures';
import { solidSection } from './solidSection';
import { templateScene } from '../test/scenes';

type Frustum = Extract<BodyGeometry, { kind: 'frustum' }>;

const frustumOf = (r: string, r2: string, h: string): Frustum => {
  const scene = templateScene('frustum-cone', { r, r2, h });
  const geometry = resolveBodies(scene, resolveScene(scene))[0].geometry;
  if (geometry?.kind !== 'frustum') throw new Error('a frustum was expected');
  return geometry;
};

const SIZES: [number, number, number][] = [];
for (const r of [2, 3, 5, 7]) for (const r2 of [1, 2, 4, 6]) for (const h of [1, 3, 4, 8]) if (r2 < r) SIZES.push([r, r2, h]);

describe('the frustum of a cone as a template and a body', () => {
  it('stands on the axis with the lower base at the origin and the smaller base above it', () => {
    for (const [r, r2, h] of SIZES) {
      const frustum = frustumOf(String(r), String(r2), String(h));
      expect(radToNumber(frustum.radiusSq), `${r} ${r2} ${h}`).toBeCloseTo(r * r, 12);
      expect(radToNumber(frustum.topRadiusSq)).toBeCloseTo(r2 * r2, 12);
      expect(radToNumber(vLenSq(vSub(frustum.top, frustum.base)))).toBeCloseTo(h * h, 12);
    }
  });

  it('refuses in words an upper radius that is not smaller than the lower one, and non-positive sizes', () => {
    for (const [r, r2] of [
      ['3', '3'],
      ['3', '4'],
      ['1', '10'],
    ]) {
      const built = sceneFromTemplate('frustum-cone', { r, r2, h: '2' });
      expect(built.ok, `${r} ${r2}`).toBe(false);
      if (!built.ok) expect(built.error).toContain('меньше');
    }
    for (const key of ['r', 'r2', 'h'])
      for (const bad of ['0', '-2'])
        expect(sceneFromTemplate('frustum-cone', { r: '4', r2: '2', h: '3', [key]: bad }).ok, `${key}=${bad}`).toBe(false);
  });

  it('measures V = πh(r² + rr₂ + r₂²)/3 and S = π(r² + r₂² + (r + r₂)l) exactly, over a grid of sizes', () => {
    for (const [r, r2, h] of SIZES) {
      const measures = measuresOfSolid(frustumOf(String(r), String(r2), String(h)));
      const value = (terms: { coefficient: { n: bigint; d: bigint }; radicand: Rad }[]) =>
        terms.reduce(
          (sum, term) => sum + (Number(term.coefficient.n) / Number(term.coefficient.d)) * Math.sqrt(radToNumber(term.radicand)),
          0,
        );
      const volume = (h * (r * r + r * r2 + r2 * r2)) / 3;
      expect(value(measures.volumeFactor), `V ${r} ${r2} ${h}`).toBeCloseTo(volume, 9);
      const slant = Math.hypot(h, r - r2);
      expect(value(measures.surfaceFactor), `S ${r} ${r2} ${h}`).toBeCloseTo(r * r + r2 * r2 + (r + r2) * slant, 9);
      expect(radToNumber(measures.slantSq!), `l² ${r} ${r2} ${h}`).toBeCloseTo(slant * slant, 9);
    }
  });

  it('writes the exact textbook values for r = 4, r₂ = 2, h = 4', () => {
    const measures = measuresOfSolid(frustumOf('4', '2', '4'));
    // l² = 4² + (4 − 2)² = 20.
    expect(radEq(measures.slantSq!, parseExact('20'))).toBe(true);
    expect(radEq(measures.heightSq!, parseExact('16'))).toBe(true);
  });

  it('cuts across the axis in a circle whose radius is linear in the height, at every share', () => {
    const [r, r2, h] = [5, 2, 6];
    const frustum = frustumOf(String(r), String(r2), String(h));
    for (let step = 0; step <= 12; step += 1) {
      const t = step / 12;
      const level = (h * step) / 12;
      // The plane z = level through three points.
      const through = planeFromPoints(
        { x: parseExact('0'), y: parseExact('0'), z: radMulRat(parseExact(String(h)), rat(BigInt(step), 12n)) },
        { x: parseExact('1'), y: parseExact('0'), z: radMulRat(parseExact(String(h)), rat(BigInt(step), 12n)) },
        { x: parseExact('0'), y: parseExact('1'), z: radMulRat(parseExact(String(h)), rat(BigInt(step), 12n)) },
      );
      if (!through) throw new Error('plane');
      const cut = solidSection(frustum, through);
      expect(cut.ok, `t=${t}`).toBe(true);
      if (!cut.ok || cut.section.kind !== 'circle') continue;
      const expected = r + (r2 - r) * t;
      expect(radToNumber(cut.section.radiusSq), `t=${t}`).toBeCloseTo(expected * expected, 10);
      expect(radToNumber(cut.section.center.z)).toBeCloseTo(level, 12);
    }
  });

  it('is cut by an axial plane in an isosceles trapezoid with the bases 2r and 2r₂ and the height h', () => {
    for (const [r, r2, h] of SIZES) {
      const frustum = frustumOf(String(r), String(r2), String(h));
      const plane = planeFromPoints(v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 0, 1));
      if (!plane) throw new Error('plane');
      const cut = solidSection(frustum, plane);
      expect(cut.ok, `${r} ${r2} ${h}`).toBe(true);
      if (!cut.ok || cut.section.kind !== 'polygon') continue;
      const [a, b, c, d] = cut.section.polygon;
      const length = (p: typeof a, q: typeof a) => Math.sqrt(radToNumber(vLenSq(vSub(p, q))));
      expect(length(a, b)).toBeCloseTo(2 * r, 10);
      expect(length(d, c)).toBeCloseTo(2 * r2, 10);
      // Equal legs, and the bases parallel at the distance h.
      expect(length(a, d)).toBeCloseTo(length(b, c), 10);
      expect(length(a, d)).toBeCloseTo(Math.hypot(h, r - r2), 10);
      expect(radToNumber(c.z) - radToNumber(b.z)).toBeCloseTo(h, 10);
    }
  });

  it('refuses a plane that is neither across the axis nor through it, in words', () => {
    const frustum = frustumOf('4', '2', '4');
    const oblique = planeFromPoints(v3int(0, 0, 0), v3int(1, 0, 1), v3int(0, 1, 0));
    if (!oblique) throw new Error('plane');
    const cut = solidSection(frustum, oblique);
    expect(cut.ok).toBe(false);
    if (!cut.ok) expect(cut.kind).toBe('unsupported');
  });

  it('places surface points on the side at every angle and share, and on the upper base', () => {
    const [r, r2, h] = [4, 2, 4];
    const frustum = frustumOf(String(r), String(r2), String(h));
    const axis = (p: { x: Rad; y: Rad; z: Rad }) => ({ x: radToNumber(p.x), y: radToNumber(p.y), z: radToNumber(p.z) });
    for (const angle of [0, 30, 45, 90, 135, 180, 270, 345])
      for (const share of ['0', '1/4', '1/2', '3/4', '1']) {
        const at = bodySurfacePoint(frustum, { kind: 'side-angle', bodyId: 'body-1', angle: String(angle), t: share });
        expect(typeof at, `${angle} ${share}`).not.toBe('string');
        if (typeof at === 'string') continue;
        const t = Number(share.includes('/') ? Number(share.split('/')[0]) / Number(share.split('/')[1]) : share);
        const p = axis(at);
        expect(p.z).toBeCloseTo(h * t, 12);
        expect(Math.hypot(p.x, p.y)).toBeCloseTo(r + (r2 - r) * t, 12);
      }
    const top = bodySurfacePoint(frustum, { kind: 'on-body', bodyId: 'body-1', surface: 'top', u: '1/2', v: '0' });
    expect(typeof top).not.toBe('string');
    if (typeof top !== 'string') {
      expect(axis(top).z).toBeCloseTo(h, 12);
      expect(Math.hypot(axis(top).x, axis(top).y)).toBeCloseTo(r2 / 2, 12);
    }
    // The top disk has the upper radius: the rim at angle 0 is at distance r₂, not r.
    const rim = bodySurfacePoint(frustum, { kind: 'rim-angle', bodyId: 'body-1', cap: 'top', angle: '0' });
    if (typeof rim === 'string') throw new Error(rim);
    expect(Math.hypot(axis(rim).x, axis(rim).y)).toBeCloseTo(r2, 12);
  });
});
