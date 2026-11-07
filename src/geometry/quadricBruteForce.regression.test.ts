import { describe, expect, it } from 'vitest';
import { occludedBySolid, silhouetteCuts, solidSilhouette, solidSpan, type Solid } from './quadric';
import { add, dot, length, scale, sub, unit, type Eye, type Vec } from './vec';

/**
 * Independent check of the round-solid kernel: brute force instead of formulas.
 *
 * `quadric.test.ts` sits next to it and checks the module by its own notions. Here the
 * oracle is different: "is the point inside the solid" is written straight from the
 * definition, without a single formula from the module under test, and the normal of the
 * generatrix is derived separately. The agreement of two independent computations is what
 * a single test suite cannot give.
 */

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Whether a point is inside the solid — by the direct definition, without a single formula from the module. */
function inside(solid: Solid, at: Vec): boolean {
  if (solid.kind === 'sphere') return length(sub(at, solid.center)) <= solid.radius;
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const axis = unit(sub(far, solid.base));
  const height = length(sub(far, solid.base));
  if (!axis) return false;
  const offset = sub(at, solid.base);
  const along = dot(offset, axis);
  if (along < 0 || along > height) return false;
  const across = length(sub(offset, scale(axis, along)));
  // The radius goes linearly from the base to the far end: to the same value, to nothing, or to the upper radius.
  const farRadius = solid.kind === 'cylinder' ? solid.radius : solid.kind === 'frustum' ? solid.topRadius : 0;
  const allowed = solid.radius + (farRadius - solid.radius) * (along / height);
  return across <= allowed;
}

function solidsOf(random: () => number): Solid[] {
  const point = (): Vec => [random() * 6 - 3, random() * 6 - 3, random() * 6 - 3];
  const radius = () => 0.4 + random() * 2;
  return [
    { kind: 'sphere', center: point(), radius: radius() },
    { kind: 'cylinder', base: point(), top: point(), radius: radius() },
    { kind: 'cone', base: point(), apex: point(), radius: radius() },
    // The upper radius is anywhere between a sliver and almost the lower one.
    ...((): Solid[] => {
      const lower = radius();
      return [{ kind: 'frustum', base: point(), top: point(), radius: lower, topRadius: lower * (0.05 + 0.9 * random()) }];
    })(),
  ];
}

describe('quadric kernel against brute force', () => {
  it('solidSpan agrees with point-in-solid sampling', () => {
    const random = rng(20260816);
    let checked = 0;
    for (let round = 0; round < 400; round += 1) {
      for (const solid of solidsOf(random)) {
        const from: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const to: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const direction = sub(to, from);
        if (length(direction) < 1e-6) continue;
        const span = solidSpan(solid, from, direction);

        // Brute force along the same line: wherever the probes are inside, the span must lie.
        let first = Infinity;
        let last = -Infinity;
        for (let step = 0; step <= 2000; step += 1) {
          const t = -1 + (3 * step) / 2000;
          if (inside(solid, add(from, scale(direction, t)))) {
            first = Math.min(first, t);
            last = Math.max(last, t);
          }
        }
        checked += 1;
        if (first === Infinity) {
          // Brute force found nothing. Either the span is empty, or it lies outside the search window,
          // or is thinner than its step — the line grazes the solid tangentially.
          if (span && span[0] < 2 && span[1] > -1) {
            expect(Math.min(span[1], 2) - Math.max(span[0], -1)).toBeLessThan(0.01);
          }
          continue;
        }
        expect(span, `${solid.kind} round ${round}`).not.toBeNull();
        if (!span) continue;
        expect(span[0]).toBeLessThanOrEqual(first + 0.01);
        expect(span[1]).toBeGreaterThanOrEqual(last - 0.01);
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('every silhouette generatrix is edge-on to the eye', () => {
    const random = rng(77777);
    let touched = 0;
    for (let round = 0; round < 300; round += 1) {
      for (const solid of solidsOf(random)) {
        if (solid.kind === 'sphere') continue;
        const far = solid.kind === 'cone' ? solid.apex : solid.top;
        const axis = unit(sub(far, solid.base));
        const height = length(sub(far, solid.base));
        if (!axis || height < 1e-6) continue;
        const eye: Eye = { kind: 'point', at: [random() * 20 - 10, random() * 20 - 10, random() * 20 - 10] };

        for (const [start] of solidSilhouette(solid, eye).segments) {
          // Outward normal along the generatrix: radial for a cylinder, tilted for a cone and a frustum. It is
          // perpendicular to the generatrix `height·axis − (r − r₂)·radial` from a base point to the matching far point.
          const radial = unit(sub(start, solid.base));
          if (!radial) continue;
          const farRadius = solid.kind === 'frustum' ? solid.topRadius : 0;
          const normal = solid.kind === 'cylinder' ? radial : unit(add(scale(radial, height), scale(axis, solid.radius - farRadius)));
          if (!normal) continue;
          touched += 1;
          // Edge-on to the viewer: the normal is perpendicular to the line of sight at any point of the generatrix.
          expect(Math.abs(dot(normal, sub(start, eye.at))) / length(sub(start, eye.at))).toBeLessThan(1e-9);
        }
      }
    }
    expect(touched).toBeGreaterThan(200);
  });

  it('visibility never changes between two neighbouring cuts', () => {
    const random = rng(4242);
    let mixed = 0;
    let hidden = 0;
    for (let round = 0; round < 300; round += 1) {
      for (const solid of solidsOf(random)) {
        const eye: Eye =
          random() < 0.5
            ? { kind: 'point', at: [random() * 20 - 10, random() * 20 - 10, random() * 20 - 10] }
            : { kind: 'parallel', direction: unit([random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]) ?? [0, 0, -1] };
        const from: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const to: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const direction = sub(to, from);
        if (length(direction) < 1e-6) continue;

        const cuts = [0, ...silhouetteCuts(solid, eye, from, direction), 1];
        for (let index = 0; index + 1 < cuts.length; index += 1) {
          const lo = cuts[index];
          const hi = cuts[index + 1];
          if (hi - lo < 1e-6) continue;
          const answers = new Set<boolean>();
          for (let sample = 1; sample <= 15; sample += 1) {
            const t = lo + ((hi - lo) * sample) / 16;
            const answer = occludedBySolid(solid, eye, add(from, scale(direction, t)));
            answers.add(answer);
            if (answer) hidden += 1;
          }
          if (answers.size > 1) mixed += 1;
        }
      }
    }
    // The check must not be vacuous: occluded pieces must occur.
    expect(hidden).toBeGreaterThan(200);
    expect(mixed).toBe(0);
  });

  it('a point just outside the near surface is visible, just inside is not', () => {
    const solid: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 2 };
    const eye: Eye = { kind: 'point', at: [0, 0, 10] };
    expect(occludedBySolid(solid, eye, [0, 0, 2])).toBe(false);
    expect(occludedBySolid(solid, eye, [0, 0, 1.9])).toBe(true);
    expect(occludedBySolid(solid, eye, [0, 0, -2])).toBe(true);
  });
});
