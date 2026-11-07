import { describe, expect, it } from 'vitest';
import { bodyContains, bodyKey, containersOf, containmentOf, FIGURE_KEY, strictlyContains, type ContainmentBody } from './containment';
import { solidCircles, solidContains, solidWithinSolid, type Solid } from './quadric';
import { circlePath } from './circle';
import { add, centroid, scale, type Vec } from './vec';
import { solidWithinShell, type ConvexShell } from './visible';

/**
 * Which body lies in which, as a drawing decision (D-003): a surface resting on another counts as
 * inside, a body poking out by a visible amount does not, and the predicates agree with a brute-force
 * sampling of the inner body over a sweep of placements.
 */

const TOL = 1e-7;

const sphere = (centre: Vec, radius: number): Solid => ({ kind: 'sphere', center: centre, radius });
const cylinder = (base: Vec, top: Vec, radius: number): Solid => ({ kind: 'cylinder', base, top, radius });
const cone = (base: Vec, apex: Vec, radius: number): Solid => ({ kind: 'cone', base, apex, radius });

const CUBE_POINTS: Vec[] = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 2, 0],
  [0, 2, 0],
  [0, 0, 2],
  [2, 0, 2],
  [2, 2, 2],
  [0, 2, 2],
];
const CUBE_FACES = [
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
const CUBE: ConvexShell = {
  faces: CUBE_FACES.map((ids) => ({ ids: ids.map(String), corners: ids.map((id) => CUBE_POINTS[id]) })),
  centre: [1, 1, 1],
};

describe('a round solid in a round solid', () => {
  it('counts a sphere inside, tangent from inside, and partly outside a sphere', () => {
    const outer = sphere([0, 0, 0], 2);
    expect(solidWithinSolid(outer, sphere([0.5, 0, 0], 1), TOL)).toBe(true);
    expect(solidWithinSolid(outer, sphere([1, 0, 0], 1), TOL)).toBe(true);
    expect(solidWithinSolid(outer, sphere([1.001, 0, 0], 1), TOL)).toBe(false);
    expect(solidWithinSolid(outer, outer, TOL)).toBe(true);
    expect(solidWithinSolid(sphere([0, 0, 0], 1), outer, TOL)).toBe(false);
  });

  it('counts a sphere in a cylinder: inscribed, in the middle, and one that reaches a base or the side', () => {
    const outer = cylinder([0, 0, 0], [0, 0, 2], 1);
    expect(solidWithinSolid(outer, sphere([0, 0, 1], 1), TOL)).toBe(true);
    expect(solidWithinSolid(outer, sphere([0.2, 0, 1], 0.5), TOL)).toBe(true);
    expect(solidWithinSolid(outer, sphere([0, 0, 1], 1.001), TOL)).toBe(false);
    expect(solidWithinSolid(outer, sphere([0, 0, 0.4], 0.5), TOL)).toBe(false);
    expect(solidWithinSolid(outer, sphere([0.6, 0, 1], 0.5), TOL)).toBe(false);
  });

  it('counts a sphere in a cone: the inscribed one touches the base and the slanted side', () => {
    const outer = cone([0, 0, 0], [0, 0, 2], 1);
    const inradius = (1 * 2) / (1 + Math.sqrt(5));
    expect(solidWithinSolid(outer, sphere([0, 0, inradius], inradius), TOL)).toBe(true);
    expect(solidWithinSolid(outer, sphere([0, 0, inradius], inradius + 1e-3), TOL)).toBe(false);
    expect(solidWithinSolid(outer, sphere([0, 0, inradius + 0.3], inradius), TOL)).toBe(false);
    expect(solidWithinSolid(outer, sphere([0, 0, 0.3], 0.2), TOL)).toBe(true);
    // Past the apex the nearest point of the side is the apex itself.
    expect(solidWithinSolid(outer, sphere([0, 0, 1.9], 0.2), TOL)).toBe(false);
  });

  it('counts a sphere on the axis of a frustum by its distance to the slanted side and to both caps, over a sweep of placements', () => {
    // A frustum of radii 3 and 1 and height 4, and a sphere of every radius at every height on its axis.
    const [lower, upper, height] = [3, 1, 4];
    const outer: Solid = { kind: 'frustum', base: [0, 0, 0], top: [0, 0, height], radius: lower, topRadius: upper };
    // The slanted side in the axial half-plane runs from (lower, 0) to (upper, height): the distance of (0, z) to it.
    const slope = Math.hypot(upper - lower, height);
    const distance = (z: number) => Math.abs(-lower * height - z * (upper - lower)) / slope;
    let inside = 0;
    let outside = 0;
    for (let z = 0; z <= height + 1e-9; z += 0.125)
      for (let radius = 0.1; radius <= 2.5; radius += 0.1) {
        const expected = z - radius >= -1e-9 && height - z - radius >= -1e-9 && distance(z) - radius >= -1e-9;
        // Keep clear of the exact touching placements, where either answer is within the tolerance.
        const margin = Math.min(z - radius, height - z - radius, distance(z) - radius);
        if (Math.abs(margin) < 1e-6) continue;
        expect(solidWithinSolid(outer, sphere([0, 0, z], radius), TOL), `z=${z} r=${radius}`).toBe(expected);
        if (expected) inside += 1;
        else outside += 1;
      }
    expect(inside).toBeGreaterThan(20);
    expect(outside).toBeGreaterThan(100);
  });

  it('counts a frustum in a cylinder and a cone in a frustum by their rims, and a frustum in itself', () => {
    const frustum = (base: Vec, top: Vec, radius: number, topRadius: number): Solid => ({ kind: 'frustum', base, top, radius, topRadius });
    const outer = frustum([0, 0, 0], [0, 0, 4], 3, 1);
    expect(solidWithinSolid(cylinder([0, 0, 0], [0, 0, 4], 3.001), outer, TOL)).toBe(true);
    expect(solidWithinSolid(cylinder([0, 0, 0], [0, 0, 4], 2.9), outer, TOL)).toBe(false);
    // The same frustum, a smaller one standing on the same base, and one that leans out of the slanted side.
    expect(solidWithinSolid(outer, outer, TOL)).toBe(true);
    expect(solidWithinSolid(outer, frustum([0, 0, 0], [0, 0, 2], 2.4, 1.9), TOL)).toBe(true);
    expect(solidWithinSolid(outer, frustum([0, 0, 0], [0, 0, 2], 2.4, 2.1), TOL)).toBe(false);
    expect(solidWithinSolid(outer, cone([0, 0, 0], [0, 0, 3], 1), TOL)).toBe(true);
    expect(solidContains(outer, [2.4, 0, 1], TOL)).toBe(true);
    expect(solidContains(outer, [2.6, 0, 1], TOL)).toBe(false);
    // The rim circles of a frustum are two: the lower and the smaller upper one.
    expect(solidCircles(outer).map((circle) => circle.radius)).toEqual([3, 1]);
  });

  it('counts a cylinder in a cylinder: strictly inside, coaxial on shared base centres, and coincident', () => {
    const outer = cylinder([0, 0, 0], [0, 0, 2], 1);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0.5], [0, 0, 1.5], 0.5), TOL)).toBe(true);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0], [0, 0, 2], 0.5), TOL)).toBe(true);
    expect(solidWithinSolid(outer, outer, TOL)).toBe(true);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0], [0, 0, 2], 1.001), TOL)).toBe(false);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0], [0, 0, 2.001], 1), TOL)).toBe(false);
    expect(solidWithinSolid(outer, cylinder([0.6, 0, 0.5], [0.6, 0, 1.5], 0.5), TOL)).toBe(false);
    expect(solidWithinSolid(cylinder([0, 0, 0], [0, 0, 2], 0.5), outer, TOL)).toBe(false);
  });

  it('counts a cone standing on the base of a cylinder, and one that pokes through its top', () => {
    const outer = cylinder([0, 0, 0], [0, 0, 2], 1);
    expect(solidWithinSolid(outer, cone([0, 0, 0], [0, 0, 2], 1), TOL)).toBe(true);
    expect(solidWithinSolid(outer, cone([0, 0, 0], [0, 0, 2.001], 1), TOL)).toBe(false);
    expect(solidWithinSolid(outer, cone([0, 0, 2], [0, 0, 0], 1), TOL)).toBe(true);
  });

  it('counts a cylinder inscribed in a sphere and in a cone', () => {
    const radius = Math.sqrt(1 + 1);
    expect(solidWithinSolid(sphere([0, 0, 1], radius), cylinder([0, 0, 0], [0, 0, 2], 1), TOL)).toBe(true);
    expect(solidWithinSolid(sphere([0, 0, 1], radius - 1e-3), cylinder([0, 0, 0], [0, 0, 2], 1), TOL)).toBe(false);
    // Half way up a cone of radius 1 and height 2 the radius is one half.
    const outer = cone([0, 0, 0], [0, 0, 2], 1);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0], [0, 0, 1], 0.5), TOL)).toBe(true);
    expect(solidWithinSolid(outer, cylinder([0, 0, 0], [0, 0, 1], 0.51), TOL)).toBe(false);
  });

  it('counts a cone in a sphere through its base circle and its apex', () => {
    expect(solidWithinSolid(sphere([0, 0, 0], 1), cone([0, 0, -0.5], [0, 0, 1], 0.5), TOL)).toBe(true);
    expect(solidWithinSolid(sphere([0, 0, 0], 1), cone([0, 0, -0.5], [0, 0, 1.001], 0.5), TOL)).toBe(false);
    expect(solidWithinSolid(sphere([0, 0, 0], 1), cone([0, 0, 0.9], [0, 0, -0.5], 0.5), TOL)).toBe(false);
  });
});

describe('a round solid in a convex polyhedron', () => {
  it('counts the inscribed sphere inside, and a larger one or one off the middle outside', () => {
    expect(solidWithinShell(CUBE, sphere([1, 1, 1], 1), TOL)).toBe(true);
    expect(solidWithinShell(CUBE, sphere([1, 1, 1], 1.001), TOL)).toBe(false);
    expect(solidWithinShell(CUBE, sphere([1.3, 1, 1], 0.8), TOL)).toBe(false);
    expect(solidWithinShell(CUBE, sphere([1.2, 1, 1], 0.8), TOL)).toBe(true);
  });

  it('counts a cylinder and a cone touching the faces', () => {
    expect(solidWithinShell(CUBE, cylinder([1, 1, 0], [1, 1, 2], 1), TOL)).toBe(true);
    expect(solidWithinShell(CUBE, cylinder([1, 1, 0], [1, 1, 2], 1.001), TOL)).toBe(false);
    expect(solidWithinShell(CUBE, cylinder([1, 1, 0], [1, 1, 2.001], 1), TOL)).toBe(false);
    expect(solidWithinShell(CUBE, cone([1, 1, 0], [1, 1, 2], 1), TOL)).toBe(true);
    expect(solidWithinShell(CUBE, cone([1, 1, 0], [1, 1, 2.001], 1), TOL)).toBe(false);
  });

  it('is tilted-axis exact: a leaning cylinder fits only while its rim clears the faces', () => {
    // Axis along x with the rim circles in the planes x = 0.5 and x = 1.5: radius 1 touches y and z faces.
    expect(solidWithinShell(CUBE, cylinder([0.5, 1, 1], [1.5, 1, 1], 1), TOL)).toBe(true);
    expect(solidWithinShell(CUBE, cylinder([0.5, 1, 1], [1.5, 1, 1], 1.001), TOL)).toBe(false);
    // Tilted by 45 degrees in the xz plane the rim reaches r·cos(45°) along z beyond the centre.
    const tilted = cylinder([0.8, 1, 0.8], [1.2, 1, 1.2], 0.5);
    const reach = 1.2 + 0.5 * Math.SQRT1_2;
    expect(reach).toBeLessThan(2);
    expect(solidWithinShell(CUBE, tilted, TOL)).toBe(true);
    // Radius 1 still clears the y faces (it only touches them) and the x and z faces by the tilt; 1.001 does not.
    expect(solidWithinShell(CUBE, cylinder([0.8, 1, 0.8], [1.2, 1, 1.2], 1), TOL)).toBe(true);
    expect(solidWithinShell(CUBE, cylinder([0.8, 1, 0.8], [1.2, 1, 1.2], 1.001), TOL)).toBe(false);
  });
});

describe('the pairs of the scene', () => {
  const cubeBody: ContainmentBody = { key: FIGURE_KEY, kind: 'polyhedron', shell: CUBE, vertices: CUBE_POINTS };
  const round = (id: string, solid: Solid): ContainmentBody => ({ key: bodyKey(id), kind: 'round', solid });

  it('puts a cube in its circumscribed sphere and the inscribed sphere in the cube', () => {
    const outer = round('outer', sphere([1, 1, 1], Math.sqrt(3)));
    const inner = round('inner', sphere([1, 1, 1], 1));
    const record = containmentOf([cubeBody, outer, inner], 1e-7 * 2);
    expect(containersOf(record, FIGURE_KEY)).toEqual([bodyKey('outer')]);
    expect([...containersOf(record, bodyKey('inner'))].sort()).toEqual([FIGURE_KEY, bodyKey('outer')].sort());
    expect(containersOf(record, bodyKey('outer'))).toEqual([]);
    expect(strictlyContains(record, bodyKey('outer'), FIGURE_KEY)).toBe(true);
    expect(strictlyContains(record, FIGURE_KEY, bodyKey('outer'))).toBe(false);
  });

  it('makes identical bodies contain each other and leaves apart bodies unrelated', () => {
    const one = round('one', cylinder([0, 0, 0], [0, 0, 2], 1));
    const twin = round('twin', cylinder([0, 0, 0], [0, 0, 2], 1));
    const apart = round('apart', sphere([9, 9, 9], 1));
    const record = containmentOf([one, twin, apart], TOL);
    expect(containersOf(record, one.key)).toEqual([twin.key]);
    expect(containersOf(record, twin.key)).toEqual([one.key]);
    expect(containersOf(record, apart.key)).toEqual([]);
    expect(strictlyContains(record, one.key, twin.key)).toBe(false);
  });

  it('puts a polyhedron on points in a polyhedron and in a cylinder by its vertices', () => {
    const prism = round('prism', cylinder([0, 0, 0], [0, 0, 2], Math.SQRT2));
    const octahedronVertices: Vec[] = [
      [0, 1, 1],
      [2, 1, 1],
      [1, 0, 1],
      [1, 2, 1],
      [1, 1, 0],
      [1, 1, 2],
    ];
    const octahedron: ContainmentBody = {
      key: 'polyhedron:oct',
      kind: 'polyhedron',
      shell: { faces: [], centre: centroid(octahedronVertices) },
      vertices: octahedronVertices,
    };
    expect(bodyContains(cubeBody, octahedron, TOL)).toBe(true);
    expect(bodyContains(octahedron, cubeBody, TOL)).toBe(true); // an empty shell constrains nothing
    expect(bodyContains(prism, octahedron, TOL)).toBe(false);
  });
});

/** A small deterministic generator: the sweeps below must be the same on every run. */
function sequence(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** The rim circles and the apex of a cylinder or a cone: the points whose hull it is. */
function samples(solid: Solid): Vec[] {
  if (solid.kind === 'sphere') {
    // A Fibonacci lattice on the sphere: dense enough that a bulge outside is missed by under a thousandth.
    const count = 6000;
    return Array.from({ length: count }, (_, index) => {
      const z = 1 - (2 * (index + 0.5)) / count;
      const ring = Math.sqrt(1 - z * z);
      const angle = index * Math.PI * (3 - Math.sqrt(5));
      return add(solid.center, scale([ring * Math.cos(angle), ring * Math.sin(angle), z], solid.radius));
    });
  }
  const apex = solid.kind === 'cone' ? [solid.apex] : [];
  return [...apex, ...solidCircles(solid).flatMap((circle) => circlePath(circle.center, circle.normal, circle.radius, 720))];
}

describe('the predicates agree with sampling the inner body, over a sweep of placements', () => {
  const random = sequence(20260);
  const between = (low: number, high: number) => low + (high - low) * random();
  const roundBody = (): Solid => {
    const centre: Vec = [between(0.4, 1.6), between(0.4, 1.6), between(0.4, 1.6)];
    const axis: Vec = [between(-1, 1), between(-1, 1), between(-1, 1)];
    const far = add(centre, scale(axis, between(0.2, 0.8)));
    const radius = between(0.1, 0.9);
    const kind = Math.floor(random() * 3);
    return kind === 0 ? sphere(centre, radius) : kind === 1 ? cylinder(centre, far, radius) : cone(centre, far, radius);
  };

  it('a round solid in the cube', () => {
    let inside = 0;
    let outside = 0;
    for (let trial = 0; trial < 600; trial += 1) {
      const solid = roundBody();
      const decided = solidWithinShell(CUBE, solid, TOL);
      const margin = (point: Vec) => Math.max(...[0, 1, 2].map((axis) => Math.max(-point[axis], point[axis] - 2)));
      const worst = Math.max(...samples(solid).map(margin));
      if (Math.abs(worst) < 2e-3) continue;
      expect(decided, `${JSON.stringify(solid)} worst ${worst}`).toBe(worst < 0);
      if (decided) inside += 1;
      else outside += 1;
    }
    expect(inside).toBeGreaterThan(30);
    expect(outside).toBeGreaterThan(30);
  });

  it('a round solid in a cylinder, a cone and a sphere', () => {
    const outers: Solid[] = [
      cylinder([1, 1, 0.1], [1.1, 0.9, 1.9], 0.9),
      cone([1, 1, 0], [1, 1, 2], 1.2),
      cone([0.8, 1, 1.9], [1, 1, 0.1], 1.1),
      sphere([1, 1, 1], 1.1),
    ];
    let inside = 0;
    let outside = 0;
    for (const outer of outers) {
      for (let trial = 0; trial < 400; trial += 1) {
        const solid = roundBody();
        const decided = solidWithinSolid(outer, solid, TOL);
        // A sampled point is inside when the same predicate used for vertices says so, with a margin.
        const loose = (grow: number) => samples(solid).every((point) => solidContains(outer, point, grow));
        if (loose(-4e-3)) {
          expect(decided, `${JSON.stringify(outer)} ${JSON.stringify(solid)}`).toBe(true);
          inside += 1;
        } else if (!loose(4e-3)) {
          expect(decided, `${JSON.stringify(outer)} ${JSON.stringify(solid)}`).toBe(false);
          outside += 1;
        }
      }
    }
    expect(inside).toBeGreaterThan(30);
    expect(outside).toBeGreaterThan(30);
  });
});
