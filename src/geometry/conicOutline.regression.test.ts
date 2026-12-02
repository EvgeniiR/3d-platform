import { describe, expect, it } from 'vitest';
import { conicOutline, type ConicSolid } from './conicOutline';
import { dot, length, scale, sub, unit, type Vec } from './vec';

/** The same pseudo-random sequence on every run. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Whether a point is on the lateral surface of the solid, by the definition (axis distance against the radius there). */
function onLateralSurface(solid: ConicSolid, at: Vec): boolean {
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const axis = unit(sub(far, solid.base)) as Vec;
  const height = length(sub(far, solid.base));
  const offset = sub(at, solid.base);
  const along = dot(offset, axis);
  if (along < -1e-7 * height || along > height * (1 + 1e-7)) return false;
  const across = length(sub(offset, scale(axis, along)));
  const radius = solid.kind === 'cone' ? solid.radius * (1 - along / height) : solid.radius;
  return Math.abs(across - radius) <= 1e-7 * Math.max(1, solid.radius);
}

function onBase(solid: ConicSolid, at: Vec): boolean {
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const axis = unit(sub(far, solid.base)) as Vec;
  const height = length(sub(far, solid.base));
  const offset = sub(at, solid.base);
  const along = dot(offset, axis);
  const caps = solid.kind === 'cone' ? [0] : [0, height];
  const across = length(sub(offset, scale(axis, along)));
  return caps.some((cap) => Math.abs(along - cap) <= 1e-7 * height) && Math.abs(across - solid.radius) <= 1e-7 * Math.max(1, solid.radius);
}

function onPlane(point: Vec, normal: Vec, at: Vec): boolean {
  const n = unit(normal) as Vec;
  return Math.abs(dot(n, sub(at, point))) <= 1e-7;
}

function shoelaceArea(loop: readonly Vec[], normal: Vec): number {
  const n = unit(normal) as Vec;
  let total = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    total += dot(n, [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
  }
  return Math.abs(total) / 2;
}

describe('the true outline of an oblique section of a cylinder and a cone', () => {
  it('every sampled point lies on the plane and on the lateral surface, every chord end on the plane and a base rim', () => {
    const random = rng(7);
    let drawn = 0;
    let open = 0;
    let closed = 0;
    let off = 0;
    for (let trial = 0; trial < 1500; trial += 1) {
      const vec = (): Vec => [random() * 6 - 3, random() * 6 - 3, random() * 6 - 3];
      const base = vec();
      const far = vec();
      if (length(sub(far, base)) < 0.5) continue;
      const radius = 0.4 + random() * 2.2;
      const solid: ConicSolid = trial % 2 === 0 ? { kind: 'cylinder', base, top: far, radius } : { kind: 'cone', base, apex: far, radius };
      // A plane through a point near the middle of the axis, at any tilt.
      const point = add3(base, scale(sub(far, base), 0.15 + random() * 0.7), scale(vec(), 0.15));
      const normal = vec();
      const outline = conicOutline(solid, point, normal);
      if (!outline) continue;
      drawn += 1;
      for (const span of outline.spans) {
        for (const at of [span.from, span.to, span.mid]) {
          if (!onPlane(point, normal, at) || !onLateralSurface(solid, at)) off += 1;
        }
      }
      for (const [from, to] of outline.chords)
        for (const at of [from, to]) {
          if (!onPlane(point, normal, at) || !onBase(solid, at)) off += 1;
        }
      if (outline.chords.length === 0) closed += 1;
      else open += 1;
      expect(outline.loop.length).toBeGreaterThanOrEqual(3);
    }
    expect(off).toBe(0);
    expect(drawn).toBeGreaterThan(300);
    expect(closed).toBeGreaterThan(30);
    expect(open).toBeGreaterThan(30);
  });

  it('an ellipse whole inside a cylinder has the area of the cylinder rim over the cosine of the tilt', () => {
    const solid: ConicSolid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 10], radius: 2 };
    for (let tilt = 0.05; tilt < 1.2; tilt += 0.05) {
      const normal: Vec = [Math.sin(tilt), 0, Math.cos(tilt)];
      const outline = conicOutline(solid, [0, 0, 5], normal);
      expect(outline).not.toBeNull();
      expect(outline?.chords).toHaveLength(0);
      const area = shoelaceArea(outline?.loop ?? [], normal);
      expect(area / ((Math.PI * 4) / Math.cos(tilt))).toBeGreaterThan(0.999);
      expect(area / ((Math.PI * 4) / Math.cos(tilt))).toBeLessThan(1.0000001);
    }
  });

  it('a plane parallel to a generator of a cone gives an arc closed by one chord of the base', () => {
    // Half-angle α with tan α = r/h = 1/2: the plane makes the same angle with the axis.
    const solid: ConicSolid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 4], radius: 2 };
    const alpha = Math.atan(0.5);
    const normal: Vec = [Math.cos(alpha), 0, -Math.sin(alpha)];
    const outline = conicOutline(solid, [0.4, 0, 0.5], normal);
    expect(outline).not.toBeNull();
    expect(outline?.chords).toHaveLength(1);
  });
});

function add3(a: Vec, b: Vec, c: Vec): Vec {
  return [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]];
}
