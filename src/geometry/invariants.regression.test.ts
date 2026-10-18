import { describe, expect, it } from 'vitest';
import { radAdd, radFromInt, radFromRat, radMul, radSqrt, radToNumber } from '../math/rad';
import { radIsReadable, vecToLabel } from '../math/format';
import { rat } from '../math/rational';
import { v3int, vApprox } from '../math/vec3';
import { bodyClickToPointDef, bodyDefSurface, bodySurfacePoint } from '../model/bodySurface';
import type { BodyGeometry } from '../model/bodies';
import { arcMidpoint, circlePath, pathSpans } from './circle';
import { hiddenOnOwnSurface, solidCircles, solidSilhouette, sphereEquator, type Solid } from './quadric';
import type { Eye, Vec } from './vec';

/**
 * Properties of the drawing and of the click, checked by sweeping rather than by one lucky case.
 *
 * The defects caught here were found by hand in the basic scenarios: the ragged dashing of
 * the equator while a sphere rotates, and the decimal fractions of a click on a round surface,
 * because of which a coordinate turned into a fraction of a dozen digits. No single example
 * showed them: the first lives in a continuous parameter (the viewing angle), the second — in
 * a range of values (any place on the surface other than those I checked). So the property
 * is checked, not an example, and immediately on a grid.
 */

/** Viewing directions over a sphere: latitude and longitude with a step, including the poles and the horizon. */
function eyeDirections(): { name: string; eye: Eye }[] {
  const eyes: { name: string; eye: Eye }[] = [];
  for (let latitude = -90; latitude <= 90; latitude += 15) {
    for (let longitude = 0; longitude < 360; longitude += 30) {
      const phi = (latitude * Math.PI) / 180;
      const theta = (longitude * Math.PI) / 180;
      const at: Vec = [20 * Math.cos(phi) * Math.cos(theta), 20 * Math.cos(phi) * Math.sin(theta), 20 * Math.sin(phi)];
      eyes.push({ name: `point ${latitude}°/${longitude}°`, eye: { kind: 'point', at } });
      eyes.push({
        name: `parallel ${latitude}°/${longitude}°`,
        eye: { kind: 'parallel', direction: [-at[0], -at[1], -at[2]] },
      });
    }
  }
  return eyes;
}

const sphere: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 3 };
const cylinder: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 5], radius: 2 };
const cone: Solid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 5], radius: 2 };

/** How the drawing divides a solid's circle into visible and hidden pieces. */
function splitCircle(solid: Solid, eye: Eye, circle: { center: Vec; normal: Vec; radius: number }) {
  let visible = 0;
  let hidden = 0;
  for (const [from, to] of pathSpans(circlePath(circle.center, circle.normal, circle.radius))) {
    const middle = arcMidpoint(circle.center, circle.radius, from, to);
    if (hiddenOnOwnSurface(solid, eye, middle)) hidden += 1;
    else visible += 1;
  }
  return { visible, hidden };
}

describe('the outline of a round solid from any side', () => {
  it('the drawn equator of a sphere is always shown at least by half', () => {
    // Dashes over a solid outline were the very symptom: the equator was declared hidden
    // entirely. Either it is not drawn at all, or it has a visible part.
    for (const { name, eye } of eyeDirections()) {
      const equator = sphereEquator(sphere, eye);
      if (!equator) continue;
      const { visible, hidden } = splitCircle(sphere, eye, equator);
      expect(visible, `equator without a visible part: ${name}`).toBeGreaterThan(0);
      expect(hidden, `equator without a hidden part: ${name}`).toBeGreaterThan(0);
    }
  });

  it('the sphere silhouette is there from any side and is drawn solid', () => {
    for (const { name, eye } of eyeDirections()) {
      const outline = solidSilhouette(sphere, eye);
      expect(outline.circles, `no outline: ${name}`).toHaveLength(1);
      const { hidden } = splitCircle(sphere, eye, outline.circles[0]);
      expect(hidden, `outline went dashed: ${name}`).toBe(0);
    }
  });

  it('the outline of a cylinder and a cone neither vanishes nor becomes entirely dashed', () => {
    for (const solid of [cylinder, cone]) {
      for (const { name, eye } of eyeDirections()) {
        const outline = solidSilhouette(solid, eye);
        const circles = solidCircles(solid);
        expect(circles.length, `no circles: ${name}`).toBeGreaterThan(0);
        /*
         * The silhouette generatrices are not always there, and this is the truth of the geometry:
         * from below the lateral surface of a cone is entirely behind the base, and along the axis
         * the solid is seen as a circle whose boundary is the bases themselves. The requirement on
         * the drawing is different and mandatory: something solid must remain on it — otherwise
         * the solid has lost its boundary.
         */
        const shownCircles = circles.reduce((total, circle) => total + splitCircle(solid, eye, circle).visible, 0);
        expect(outline.segments.length + shownCircles, `solid without a visible boundary: ${name}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('base circles when looking along the axis', () => {
  it('a base circle is either entirely visible or entirely hidden — but never torn', () => {
    // This is where the outline came out ragged: a point of the circle lies on the edge between
    // the base and the lateral surface, and the general occlusion test degenerated on it — half of
    // the arcs were randomly declared hidden. Here there is one answer for the whole circle, and it is checked.
    const above: Eye = { kind: 'point', at: [0, 0, 40] };
    const below: Eye = { kind: 'point', at: [0, 0, -40] };
    const whole = (solid: Solid, eye: Eye, circle: { center: Vec; normal: Vec; radius: number }) => {
      const { visible, hidden } = splitCircle(solid, eye, circle);
      expect(visible === 0 || hidden === 0, 'the circle is torn into visible and hidden pieces').toBe(true);
      return visible > 0;
    };

    const [cylinderBase, cylinderTop] = solidCircles(cylinder);
    // The solid itself stands between the eye and the far base, and the near one looks straight at the eye.
    expect(whole(cylinder, above, cylinderBase), 'cylinder bottom from above').toBe(false);
    expect(whole(cylinder, below, cylinderBase), 'cylinder bottom from below').toBe(true);
    expect(whole(cylinder, above, cylinderTop), 'cylinder top from above').toBe(true);
    expect(whole(cylinder, below, cylinderTop), 'cylinder top from below').toBe(false);

    // A cone narrows upward and hides its own base from nowhere: from above its circle is
    // visible entirely — exactly the solid line that used to come out ragged.
    const [coneBase] = solidCircles(cone);
    expect(whole(cone, above, coneBase), 'cone base from above').toBe(true);
    expect(whole(cone, below, coneBase), 'cone base from below').toBe(true);
  });

  it('from the side every base circle has both a visible and a hidden half', () => {
    for (const solid of [cylinder, cone]) {
      const eye: Eye = { kind: 'point', at: [0, -30, 2] };
      for (const circle of solidCircles(solid)) {
        const { visible, hidden } = splitCircle(solid, eye, circle);
        expect(visible, 'no visible half').toBeGreaterThan(0);
        expect(hidden, 'no hidden half').toBeGreaterThan(0);
      }
    }
  });
});

describe('a click on the surface of a round solid', () => {
  /**
   * A two-radical radius is a supported model value: `BodyRadius` may come from a point
   * distance or a face circle. Angle coordinates on such a body can be twice as long,
   * which an integer-radius fixture would not expose.
   */
  const radical = radAdd(radSqrt(radFromInt(2))!, radSqrt(radFromInt(3))!);
  const radicalRadiusSq = radMul(radMul(radical, radical), radFromRat(rat(1n, 4n)));

  const bodies: { name: string; geometry: BodyGeometry; label: number }[] = [
    { name: 'sphere', geometry: { kind: 'sphere', center: v3int(1, 2, 3), radiusSq: radFromInt(4) }, label: 48 },
    { name: 'cylinder', geometry: { kind: 'cylinder', base: v3int(0, 0, 0), top: v3int(0, 0, 5), radiusSq: radFromInt(4) }, label: 48 },
    { name: 'cone', geometry: { kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 5), radiusSq: radFromInt(9) }, label: 48 },
    // The angle ladder brings Q(sqrt(2), sqrt(3)) and doubles the term count. A radical
    // radius reaches 60 characters instead of 43 for an integer radius. The explicit
    // 64-character policy preserves the exact label while `radIsReadable` still rejects
    // genuinely unwieldy coefficients such as -180200000/63057343.
    {
      name: 'sphere of radius (sqrt(2)+sqrt(3))/2',
      geometry: { kind: 'sphere', center: v3int(0, 0, 0), radiusSq: radicalRadiusSq },
      label: 64,
    },
  ];

  /** Ray hit points on the surface: a grid of directions from the centre of the solid. */
  function hits(geometry: BodyGeometry): [number, number, number][] {
    const center = geometry.kind === 'sphere' ? geometry.center : geometry.base;
    const at = vApprox(center);
    const radius = Math.sqrt(radToNumber(geometry.radiusSq));
    const spots: [number, number, number][] = [];
    for (let latitude = -75; latitude <= 75; latitude += 15) {
      for (let longitude = 0; longitude < 360; longitude += 20) {
        const phi = (latitude * Math.PI) / 180;
        const theta = (longitude * Math.PI) / 180;
        spots.push([
          at[0] + radius * Math.cos(phi) * Math.cos(theta),
          at[1] + radius * Math.cos(phi) * Math.sin(theta),
          at[2] + (geometry.kind === 'sphere' ? radius * Math.sin(phi) : 2.5 + Math.sin(phi)),
        ]);
      }
    }
    return spots;
  }

  it('gives a point on the surface itself, and its coordinates are readable', () => {
    for (const { name, geometry, label } of bodies) {
      for (const hit of hits(geometry)) {
        const def = bodyClickToPointDef('body-1', geometry, hit);
        if (!def) continue;
        const point = bodySurfacePoint(geometry, def);
        expect(typeof point, `${name}: ${String(point)} at ${hit.join(';')}`).not.toBe('string');
        if (typeof point === 'string') continue;

        // Exactness alone is insufficient for a classroom label: coefficients must also
        // remain within the established readability bound.
        for (const coordinate of [point.x, point.y, point.z]) {
          expect(radIsReadable(coordinate), `${name}: unreadable coordinate at ${hit.join(';')}`).toBe(true);
        }
        expect(vecToLabel(point).length, `${name}: long label at ${hit.join(';')}`).toBeLessThan(label);
      }
    }
  });

  it('snapping is stable: a click on an already placed point does not move it', () => {
    for (const { name, geometry } of bodies) {
      for (const hit of hits(geometry)) {
        const def = bodyClickToPointDef('body-1', geometry, hit);
        if (!def) continue;
        const point = bodySurfacePoint(geometry, def);
        if (typeof point === 'string') continue;
        const again = bodyClickToPointDef('body-1', geometry, vApprox(point), bodyDefSurface(def));
        if (!again) throw new Error(`${name}: repeated click did not produce a point`);
        const repeated = bodySurfacePoint(geometry, again);
        if (typeof repeated === 'string') throw new Error(`${name}: ${repeated}`);
        expect(vApprox(repeated), `${name}: snapping drifted at ${hit.join(';')}`).toEqual(vApprox(point));
      }
    }
  });
});

/**
 * Enumerate the full surface rather than a favorable example. The old defect came from
 * a grid uniform in chart space rather than on the solid. Half a rung is the snapping
 * contract; independent latitude and longitude rounding combine diagonally.
 */
describe('the 15-degree angle ladder', () => {
  const HALF_STEP = 7.5;
  const sphereBody: BodyGeometry = { kind: 'sphere', center: v3int(1, 2, 3), radiusSq: radFromInt(4) };
  const coneBody: BodyGeometry = {
    kind: 'cone',
    base: v3int(0, 0, 0),
    apex: v3int(0, 0, 5),
    radiusSq: radFromInt(9),
  };
  const cylinderBody: BodyGeometry = {
    kind: 'cylinder',
    base: v3int(0, 0, 0),
    top: v3int(0, 0, 5),
    radiusSq: radFromInt(4),
  };

  type Spot = [number, number, number];

  /** Angular miss between the hit direction and resolved point, in degrees. */
  function missDegrees(from: Vec, hit: Spot, at: Vec): number {
    const unit = (v: Vec): Vec => {
      const length = Math.hypot(...v);
      return [v[0] / length, v[1] / length, v[2] / length];
    };
    const a = unit([hit[0] - from[0], hit[1] - from[1], hit[2] - from[2]]);
    const b = unit([at[0] - from[0], at[1] - from[1], at[2] - from[2]]);
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    return (Math.acos(dot) * 180) / Math.PI;
  }

  /*
   * Latitude and longitude round independently, so the corner of a cell combines two
   * half-step misses. The upper bound is 7.5° * sqrt(2), versus 20° on the old chart grid.
   */
  it('keeps every sphere click within the diagonal half-step bound', () => {
    const center = vApprox(sphereBody.center);
    const radius = 2;
    for (let latitude = -90; latitude <= 90; latitude += 3) {
      for (let longitude = 0; longitude < 360; longitude += 7) {
        const phi = (latitude * Math.PI) / 180;
        const theta = (longitude * Math.PI) / 180;
        const hit: Spot = [
          center[0] + radius * Math.cos(phi) * Math.cos(theta),
          center[1] + radius * Math.cos(phi) * Math.sin(theta),
          center[2] + radius * Math.sin(phi),
        ];
        const def = bodyClickToPointDef('body-1', sphereBody, hit);
        if (!def) throw new Error(`click ${latitude}°/${longitude}° did not produce a point`);
        const point = bodySurfacePoint(sphereBody, def);
        if (typeof point === 'string') throw new Error(point);
        const miss = missDegrees(center, hit, vApprox(point));
        expect(miss, `miss at ${latitude}°/${longitude}°: ${miss.toFixed(2)}°`).toBeLessThanOrEqual(HALF_STEP * Math.SQRT2 + 1e-6);
      }
    }
  });

  it('maps the entire half-step band around the equator exactly onto it', () => {
    // The old grid mapped only the 25% of these clicks near the x and y axes to it.
    const center = vApprox(sphereBody.center);
    for (let latitude = -7; latitude <= 7; latitude += 1) {
      for (let longitude = 0; longitude < 360; longitude += 3) {
        const phi = (latitude * Math.PI) / 180;
        const theta = (longitude * Math.PI) / 180;
        const hit: Spot = [
          center[0] + 2 * Math.cos(phi) * Math.cos(theta),
          center[1] + 2 * Math.cos(phi) * Math.sin(theta),
          center[2] + 2 * Math.sin(phi),
        ];
        const def = bodyClickToPointDef('body-1', sphereBody, hit);
        expect(def, `click ${latitude}°/${longitude}°`).toMatchObject({ kind: 'sphere-angle', latitude: '0' });
        const point = bodySurfacePoint(sphereBody, def!);
        if (typeof point === 'string') throw new Error(point);
        expect(vApprox(point)[2], `left the equator at ${latitude}°/${longitude}°`).toBe(center[2]);
      }
    }
  });

  it('keeps every click on a drawn cap circle exactly on that circle', () => {
    // This used to move inward by up to 21% of the radius. Cover both solid kinds and
    // both cylinder caps.
    for (const [name, geometry, caps] of [
      ['cone', coneBody, [{ cap: 'base', height: 0, radius: 3 }]],
      [
        'cylinder',
        cylinderBody,
        [
          { cap: 'base', height: 0, radius: 2 },
          { cap: 'top', height: 5, radius: 2 },
        ],
      ],
    ] as const) {
      for (const { cap, height, radius } of caps) {
        for (let degrees = 0; degrees < 360; degrees += 3) {
          const theta = (degrees * Math.PI) / 180;
          const hit: Spot = [radius * Math.cos(theta), radius * Math.sin(theta), height];
          const def = bodyClickToPointDef('body-1', geometry, hit);
          expect(def, `${name}, ${degrees}°`).toMatchObject({ kind: 'rim-angle', cap });
          const point = bodySurfacePoint(geometry, def!);
          if (typeof point === 'string') throw new Error(point);
          const at = vApprox(point);
          expect(Math.hypot(at[0], at[1]), `${name}, ${degrees}°: left the rim`).toBeCloseTo(radius, 12);
          expect(at[2], `${name}, ${degrees}°: left the cap plane`).toBeCloseTo(height, 12);
        }
      }
    }
  });

  it('includes thirds as lateral height shares rather than only quarters', () => {
    const shares = new Set<string>();
    for (let t = 0.05; t < 0.96; t += 0.01) {
      const hit: Spot = [2 * Math.cos(1), 2 * Math.sin(1), 5 * t];
      const def = bodyClickToPointDef('body-1', cylinderBody, hit);
      if (def?.kind === 'side-angle') shares.add(def.t);
    }
    expect([...shares]).toContain('1/3');
    expect([...shares]).toContain('2/3');
  });
});
