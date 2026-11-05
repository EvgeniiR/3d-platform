import { describe, expect, it } from 'vitest';
import { bodyKey, FIGURE_KEY, NO_CONTAINMENT, type Containment } from './containment';
import type { Solid } from './quadric';
import { solidContains } from './quadric';
import { edgeSpans, sceneVisibility, shellSideSpans, type PolyhedronShell, type Span } from './sceneVisibility';
import { edgeKey, occluded, shellContains, type ConvexShell, type VisibleFace } from './visible';
import { centroid, length, sub, type Eye, type Vec } from './vec';

/**
 * The polyhedra on points in the shared visibility rule (D-005, D-070): a side is decided by its
 * own faces, a body in front hides it only when that body does not contain it, and an inner
 * polyhedron never changes what the figure shows.
 */

const CUBE: Record<string, Vec> = {
  A: [0, 0, 0],
  B: [2, 0, 0],
  C: [2, 2, 0],
  D: [0, 2, 0],
  E: [0, 0, 2],
  F: [2, 0, 2],
  G: [2, 2, 2],
  H: [0, 2, 2],
};
const CUBE_FACES: VisibleFace[] = [
  ['A', 'B', 'C', 'D'],
  ['E', 'F', 'G', 'H'],
  ['A', 'B', 'F', 'E'],
  ['B', 'C', 'G', 'F'],
  ['C', 'D', 'H', 'G'],
  ['D', 'A', 'E', 'H'],
].map((ids) => ({ ids, corners: ids.map((id) => CUBE[id]) }));
const CUBE_EDGES = [
  ['A', 'B'],
  ['B', 'C'],
  ['C', 'D'],
  ['D', 'A'],
  ['E', 'F'],
  ['F', 'G'],
  ['G', 'H'],
  ['H', 'E'],
  ['A', 'E'],
  ['B', 'F'],
  ['C', 'G'],
  ['D', 'H'],
];
const CUBE_CENTRE: Vec = [1, 1, 1];
const containment = (containers: Record<string, string[]>): Containment => ({ containers, tolerance: 1e-7 });

function shellOf(id: string, points: Record<string, Vec>, faces: string[][]): PolyhedronShell {
  return {
    id,
    faces: faces.map((ids) => ({ ids, corners: ids.map((name) => points[name]) })),
    centre: centroid(Object.values(points)),
  };
}

/** The octahedron on the face centres of the cube: axis points ±x, ±y, ±z around (1, 1, 1). */
const AXIS: Record<string, Vec> = {
  mx: [0, 1, 1],
  px: [2, 1, 1],
  my: [1, 0, 1],
  py: [1, 2, 1],
  mz: [1, 1, 0],
  pz: [1, 1, 2],
};
const OCTAHEDRON_FACES: { signs: [number, number, number]; ids: string[] }[] = [];
for (const sx of [-1, 1])
  for (const sy of [-1, 1])
    for (const sz of [-1, 1]) {
      OCTAHEDRON_FACES.push({
        signs: [sx, sy, sz],
        ids: [sx < 0 ? 'mx' : 'px', sy < 0 ? 'my' : 'py', sz < 0 ? 'mz' : 'pz'],
      });
    }
const OCTAHEDRON = shellOf(
  'octahedron',
  AXIS,
  OCTAHEDRON_FACES.map((face) => face.ids),
);
/** The octahedron stands in the cube: it is drawn through the figure. */
const IN_CUBE = containment({ 'polyhedron:octahedron': [FIGURE_KEY] });
const OCTAHEDRON_SIDES: [string, string][] = [];
for (const a of Object.keys(AXIS)) for (const b of Object.keys(AXIS)) if (a < b && a[1] !== b[1]) OCTAHEDRON_SIDES.push([a, b]);

/** Integer directions whose components differ in size: no two edges or faces land on one place. */
function directions(): [number, number, number][] {
  const found: [number, number, number][] = [];
  for (let x = -4; x <= 4; x += 1)
    for (let y = -4; y <= 4; y += 1)
      for (let z = -4; z <= 4; z += 1) {
        const sizes = [Math.abs(x), Math.abs(y), Math.abs(z)];
        if (sizes.includes(0) || new Set(sizes).size < 3) continue;
        found.push([x, y, z]);
      }
  return found;
}
const parallelEyes = (): Eye[] => directions().map((direction) => ({ kind: 'parallel', direction }));
const pointEyes = (): Eye[] => directions().map(([x, y, z]) => ({ kind: 'point', at: [1 - 7 * x, 1 - 7 * y, 1 - 7 * z] }));
const hiddenSpace = (spans: readonly Span[]): number =>
  spans.filter((span) => span.hidden).reduce((sum, span) => sum + length(sub(span.to, span.from)), 0);
const figureOccluders = { faces: CUBE_FACES, centre: CUBE_CENTRE, solids: [] as Solid[] };

describe('an inner polyhedron on points', () => {
  it('is dashed exactly where its own faces turn away, from every eye of the grid', () => {
    let sides = 0;
    for (const eye of parallelEyes()) {
      if (eye.kind !== 'parallel') continue;
      const visibility = sceneVisibility(figureOccluders, eye, { shells: [OCTAHEDRON], containment: IN_CUBE });
      for (const [a, b] of OCTAHEDRON_SIDES) {
        const spans = shellSideSpans(visibility, 'octahedron', a, b, AXIS[a], AXIS[b]);
        // The oracle: one of the two faces that share the side turns toward the viewer.
        const faces = OCTAHEDRON_FACES.filter((face) => face.ids.includes(a) && face.ids.includes(b));
        expect(faces).toHaveLength(2);
        const shown = faces.some(
          (face) => face.signs[0] * eye.direction[0] + face.signs[1] * eye.direction[1] + face.signs[2] * eye.direction[2] < 0,
        );
        expect(
          spans.every((span) => span.hidden === !shown),
          `${a}${b} from ${eye.direction}`,
        ).toBe(true);
        sides += 1;
      }
    }
    expect(sides).toBeGreaterThan(1000);
  });

  it('is dashed by its own faces from a point eye as well, although it stands inside the cube', () => {
    for (const eye of pointEyes()) {
      const visibility = sceneVisibility(figureOccluders, eye, { shells: [OCTAHEDRON], containment: IN_CUBE });
      const solid = OCTAHEDRON_SIDES.some(([a, b]) =>
        shellSideSpans(visibility, 'octahedron', a, b, AXIS[a], AXIS[b]).some((span) => !span.hidden),
      );
      expect(solid).toBe(true);
    }
  });

  it('leaves the figure edges as they are without it', () => {
    for (const eye of [...parallelEyes(), ...pointEyes()]) {
      const bare = sceneVisibility(figureOccluders, eye);
      const withShell = sceneVisibility(figureOccluders, eye, { shells: [OCTAHEDRON], containment: IN_CUBE });
      expect(withShell.occluders.shells ?? []).toHaveLength(0);
      for (const [a, b] of CUBE_EDGES) {
        expect(edgeSpans(withShell, a, b, CUBE[a], CUBE[b])).toEqual(edgeSpans(bare, a, b, CUBE[a], CUBE[b]));
      }
    }
  });
});

describe('a polyhedron on points standing outside the figure', () => {
  // A pyramid on the top face of the cube, apex above.
  const PYRAMID_POINTS: Record<string, Vec> = { E: CUBE.E, F: CUBE.F, G: CUBE.G, H: CUBE.H, S: [1, 1, 4] };
  const PYRAMID = shellOf('pyramid', PYRAMID_POINTS, [
    ['E', 'F', 'G', 'H'],
    ['E', 'F', 'S'],
    ['F', 'G', 'S'],
    ['G', 'H', 'S'],
    ['H', 'E', 'S'],
  ]);
  const lateral: [string, string][] = [
    ['E', 'S'],
    ['F', 'S'],
    ['G', 'S'],
    ['H', 'S'],
  ];

  // A pyramid beside the cube, clear of it: the cube stands in front of it from the other side.
  const BESIDE_POINTS: Record<string, Vec> = { W: [3, 0, 0], X: [5, 0, 0], Y: [5, 2, 0], Z: [3, 2, 0], S: [4, 1, 3] };
  const BESIDE = shellOf('beside', BESIDE_POINTS, [
    ['W', 'X', 'Y', 'Z'],
    ['W', 'X', 'S'],
    ['X', 'Y', 'S'],
    ['Y', 'Z', 'S'],
    ['Z', 'W', 'S'],
  ]);
  const BESIDE_SIDES: [string, string][] = [
    ['W', 'X'],
    ['X', 'Y'],
    ['Y', 'Z'],
    ['Z', 'W'],
    ['W', 'S'],
    ['X', 'S'],
    ['Y', 'S'],
    ['Z', 'S'],
  ];

  it('is hidden by the cube where the cube is in front, and not by anything else', () => {
    let hiddenByCube = 0;
    let shownWhole = 0;
    for (const eye of [...parallelEyes(), ...pointEyes()]) {
      const visibility = sceneVisibility(figureOccluders, eye, { shells: [BESIDE] });
      for (const [a, b] of BESIDE_SIDES) {
        const front = visibility.shellEdges.get('beside')!.has(edgeKey(a, b));
        for (const span of shellSideSpans(visibility, 'beside', a, b, BESIDE_POINTS[a], BESIDE_POINTS[b])) {
          if (!front) {
            expect(span.hidden).toBe(true);
            continue;
          }
          const middle: Vec = [0, 1, 2].map((i) => (span.from[i] + span.to[i]) / 2) as unknown as Vec;
          expect(span.hidden, `${a}${b}`).toBe(occluded(figureOccluders, eye, middle));
          if (span.hidden) hiddenByCube += 1;
          else shownWhole += 1;
        }
      }
    }
    expect(hiddenByCube).toBeGreaterThan(0);
    expect(shownWhole).toBeGreaterThan(0);
  });

  it('hides the line behind it, and only where it covers it', () => {
    // A body clear of the cube, between a viewer on +x and the cube.
    const points: Record<string, Vec> = { P: [3, -1, -1], Q: [3, 3, -1], R: [3, 1, 3], T: [4, 1, 1] };
    const wall = shellOf('wall', points, [
      ['P', 'Q', 'R'],
      ['P', 'Q', 'T'],
      ['Q', 'R', 'T'],
      ['R', 'P', 'T'],
    ]);
    let covered = 0;
    for (const eye of [...parallelEyes(), ...pointEyes()]) {
      const bare = sceneVisibility(figureOccluders, eye);
      const withWall = sceneVisibility(figureOccluders, eye, { shells: [wall] });
      expect(withWall.occluders.shells).toHaveLength(1);
      for (const [a, b] of CUBE_EDGES) {
        const before = edgeSpans(bare, a, b, CUBE[a], CUBE[b]);
        const after = edgeSpans(withWall, a, b, CUBE[a], CUBE[b]);
        expect(hiddenSpace(after) + 1e-9).toBeGreaterThanOrEqual(hiddenSpace(before));
        for (const span of after.filter((candidate) => candidate.hidden)) {
          const middle: Vec = [0, 1, 2].map((i) => (span.from[i] + span.to[i]) / 2) as unknown as Vec;
          const asBefore = before.some(
            (old) => old.hidden && length(sub(old.from, span.from)) < 1e-6 && length(sub(old.to, span.to)) < 1e-6,
          );
          if (!asBefore) {
            expect(
              occluded({ faces: [], centre: CUBE_CENTRE, solids: [], shells: [wall] }, eye, middle) ||
                occluded(figureOccluders, eye, middle),
            ).toBe(true);
          }
        }
        if (hiddenSpace(after) > hiddenSpace(before) + 1e-6) covered += 1;
      }
    }
    expect(covered).toBeGreaterThan(0);
  });

  it('standing on a face of the figure, is decided by its own faces: a convex neighbour cannot hide it', () => {
    for (const eye of [...parallelEyes(), ...pointEyes()]) {
      const visibility = sceneVisibility(figureOccluders, eye, { shells: [PYRAMID] });
      for (const [a, b] of lateral) {
        const front = visibility.shellEdges.get('pyramid')!.has(edgeKey(a, b));
        const spans = shellSideSpans(visibility, 'pyramid', a, b, PYRAMID_POINTS[a], PYRAMID_POINTS[b]);
        expect(
          spans.every((span) => span.hidden === !front),
          `${a}${b}`,
        ).toBe(true);
      }
    }
  });
});

describe('a polyhedron inscribed in a round solid', () => {
  const CYLINDER: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 2], radius: 1 };
  const POINTS: Record<string, Vec> = {
    a: [1, 0, 0],
    b: [0, 1, 0],
    c: [-1, 0, 0],
    d: [0, -1, 0],
    e: [1, 0, 2],
    f: [0, 1, 2],
    g: [-1, 0, 2],
    h: [0, -1, 2],
  };
  const PRISM = shellOf('prism', POINTS, [
    ['a', 'b', 'c', 'd'],
    ['e', 'f', 'g', 'h'],
    ['a', 'b', 'f', 'e'],
    ['b', 'c', 'g', 'f'],
    ['c', 'd', 'h', 'g'],
    ['d', 'a', 'e', 'h'],
  ]);
  const IN_CYLINDER = containment({ 'polyhedron:prism': [bodyKey('cylinder')] });

  it('is drawn through the cylinder: the cylinder never dashes its sides', () => {
    const sides: [string, string][] = [
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'd'],
      ['d', 'a'],
      ['e', 'f'],
      ['f', 'g'],
      ['g', 'h'],
      ['h', 'e'],
      ['a', 'e'],
      ['b', 'f'],
      ['c', 'g'],
      ['d', 'h'],
    ];
    let solid = 0;
    for (const eye of [...parallelEyes(), ...pointEyes()]) {
      const visibility = sceneVisibility({ faces: [], centre: [0, 0, 1], solids: [CYLINDER] }, eye, {
        bodyIds: ['cylinder'],
        shells: [PRISM],
        containment: IN_CYLINDER,
      });
      for (const [a, b] of sides) {
        const front = visibility.shellEdges.get('prism')!.has(edgeKey(a, b));
        const spans = shellSideSpans(visibility, 'prism', a, b, POINTS[a], POINTS[b]);
        expect(
          spans.every((span) => span.hidden === !front),
          `${a}${b}`,
        ).toBe(true);
        if (front) solid += 1;
      }
    }
    expect(solid).toBeGreaterThan(0);
  });

  it('is dashed by the cylinder when the cylinder does not contain it', () => {
    const stranger: PolyhedronShell = PRISM;
    let dashed = 0;
    for (const eye of parallelEyes()) {
      const visibility = sceneVisibility({ faces: [], centre: [0, 0, 1], solids: [CYLINDER] }, eye, {
        bodyIds: ['cylinder'],
        shells: [stranger],
        containment: NO_CONTAINMENT,
      });
      for (const [a, b] of [
        ['a', 'e'],
        ['b', 'f'],
        ['c', 'g'],
        ['d', 'h'],
      ] as [string, string][]) {
        const front = visibility.shellEdges.get('prism')!.has(edgeKey(a, b));
        if (front && shellSideSpans(visibility, 'prism', a, b, POINTS[a], POINTS[b]).some((span) => span.hidden)) dashed += 1;
      }
    }
    expect(dashed).toBeGreaterThan(0);
  });
});

describe('containment, as a drawing decision', () => {
  const shell: ConvexShell = { faces: CUBE_FACES, centre: CUBE_CENTRE };
  const TOLERANCE = 1e-7;

  it('counts vertices, surface points and the inside as contained, and a point 1e-3 outside as not', () => {
    expect(shellContains(shell, Object.values(CUBE), TOLERANCE)).toBe(true);
    expect(
      shellContains(
        shell,
        [
          [1, 1, 1],
          [2, 1, 1],
          [1, 0, 2],
        ],
        TOLERANCE,
      ),
    ).toBe(true);
    expect(shellContains(shell, [[2.001, 1, 1]], TOLERANCE)).toBe(false);
    expect(
      shellContains(
        shell,
        [
          [1, 1, 1],
          [1, -0.001, 1],
        ],
        TOLERANCE,
      ),
    ).toBe(false);
  });

  it('agrees for the round solids on the axis, the rim and a point 1e-3 outside', () => {
    const cylinder: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 2], radius: 1 };
    const cone: Solid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 2], radius: 1 };
    const sphere: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 1 };
    const tol = 1e-7;
    expect(solidContains(cylinder, [1, 0, 2], tol)).toBe(true);
    expect(solidContains(cylinder, [0, 0, 1], tol)).toBe(true);
    expect(solidContains(cylinder, [1.001, 0, 1], tol)).toBe(false);
    expect(solidContains(cylinder, [0, 0, 2.001], tol)).toBe(false);
    expect(solidContains(cone, [0, 0, 2], tol)).toBe(true);
    expect(solidContains(cone, [0.5, 0, 1], tol)).toBe(true);
    expect(solidContains(cone, [0.5 + 1e-3, 0, 1], tol)).toBe(false);
    expect(solidContains(cone, [1, 0, 0], tol)).toBe(true);
    expect(solidContains(sphere, [0, 0, 1], tol)).toBe(true);
    expect(solidContains(sphere, [0, 0, 1.001], tol)).toBe(false);
  });
});
