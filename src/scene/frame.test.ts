import * as THREE from 'three';
import { describe, expect, it } from 'vitest';

import {
  FRAME_MARGIN,
  fitDistance,
  frameReach,
  limitingHalfAngle,
  parallelHalfHeight,
  projectionSwitchScale,
  reframeScale,
  stripFrame,
} from './frame';
import { applyScreenShift } from './flight';
import { PROJECTIONS } from './view';

/**
 * The frame of the 3D scene, swept over container shapes instead of checked on one.
 *
 * The defect this file stands against lived in a parameter: the camera framed the figure
 * correctly at the width it was fitted at, and the same numbers cut the figure in half at
 * every narrower one. A single example passes on both sides of that bug, so every property
 * here runs over a grid of container sizes, figures and viewing directions, and the
 * projection is the real one — `THREE.PerspectiveCamera`, the same class the scene builds,
 * with no renderer and no WebGL.
 */

/** The vertical angle of the scene camera itself. */
const FOV = 42;

/** Container shapes, from a full-width desktop drawing to the narrow half of a pair. */
const SIZES: readonly (readonly [number, number])[] = [
  [1280, 760],
  [1180, 620],
  [1000, 700],
  [900, 900],
  [820, 940],
  [640, 900],
  [560, 620],
  [498, 700],
  [420, 1000],
  [360, 360],
  [1600, 480],
];

/** Directions the standard views look from, in the order the camera list offers them. */
const DIRECTIONS: readonly (readonly [string, THREE.Vector3])[] = [
  ['isometry', new THREE.Vector3(0.95, -1.35, 0.85).normalize()],
  ['from above', new THREE.Vector3(0.0001, -0.0001, 1).normalize()],
  ['from below', new THREE.Vector3(0.0001, -0.0001, -1).normalize()],
  ['from the front', new THREE.Vector3(0, -1, 0.0001).normalize()],
  ['from the side', new THREE.Vector3(1, 0.0001, 0.0001).normalize()],
];

function box(edges: readonly [number, number, number], at: readonly [number, number, number]): THREE.Vector3[] {
  const corners: THREE.Vector3[] = [];
  for (const x of [0, edges[0]]) {
    for (const y of [0, edges[1]]) {
      for (const z of [0, edges[2]]) corners.push(new THREE.Vector3(at[0] + x, at[1] + y, at[2] + z));
    }
  }
  return corners;
}

/** Figures of different proportions: what the frame has to hold whole. */
const FIGURES: readonly (readonly [string, THREE.Vector3[]])[] = [
  ['cube', box([4, 4, 4], [0, 0, 0])],
  ['tall prism', box([2, 2, 9], [0, 0, 0])],
  ['flat slab', box([10, 8, 1], [-5, -4, 0])],
  ['box of a sphere', box([6, 6, 6], [-3, -3, -3])],
  ['figure away from the origin', box([3, 5, 4], [7, -9, 2])],
];

/** Centre and radius exactly as the viewport derives them from the figure's box. */
function bounds(points: readonly THREE.Vector3[]): { centre: THREE.Vector3; radius: number } {
  const figure = new THREE.Box3().setFromPoints([...points]);
  return {
    centre: figure.getCenter(new THREE.Vector3()),
    radius: Math.max(figure.getSize(new THREE.Vector3()).length() / 2, 1),
  };
}

/**
 * What has to stay on screen: the vertices and the anchors their names hang on.
 *
 * A name is what the teacher reads, and it sits a little outside its vertex — the same
 * offset `syncPointLabels` gives it, away from the centre of the figure. A frame that
 * holds the corners but cuts the letters off them is still a cut drawing, and the defect
 * this file guards against showed itself exactly there: half of the names of a cube were
 * outside the panel while its corners were barely inside.
 */
function marks(points: readonly THREE.Vector3[]): THREE.Vector3[] {
  const { centre, radius } = bounds(points);
  return points.flatMap((point) => {
    const outward = point.clone().sub(centre);
    if (outward.lengthSq() < 1e-9) outward.set(0, 0, 1);
    return [point, point.clone().addScaledVector(outward.normalize(), radius * 0.06)];
  });
}

/**
 * How far the figure reaches on screen, in halves of the canvas: `1` is exactly the edge,
 * anything above it is a vertex — and its label — outside the panel.
 */
function spread(
  points: readonly THREE.Vector3[],
  centre: THREE.Vector3,
  direction: THREE.Vector3,
  distance: number,
  aspect: number,
): number {
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.05, 4000);
  camera.up.set(0, 0, 1); // the school system looks up along Oz, as the scene does
  camera.position.copy(centre).addScaledVector(direction, distance);
  camera.lookAt(centre);
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return points.reduce((worst, point) => {
    const projected = point.clone().project(camera);
    expect(Number.isFinite(projected.x) && Number.isFinite(projected.y)).toBe(true);
    return Math.max(worst, Math.abs(projected.x), Math.abs(projected.y));
  }, 0);
}

describe('camera frame', () => {
  it('holds every figure whole at every container shape it is fitted at', () => {
    for (const [figureName, points] of FIGURES) {
      const { centre, radius } = bounds(points);
      const shown = marks(points);
      for (const [width, height] of SIZES) {
        const aspect = width / height;
        const distance = fitDistance(radius, FOV, aspect);
        for (const [viewName, direction] of DIRECTIONS) {
          const worst = spread(shown, centre, direction, distance, aspect);
          expect(worst, `${figureName}, ${viewName}, ${width}×${height}`).toBeLessThanOrEqual(1);
          // The margin is a promise too: the fit leaves room for labels and axis arrows.
          expect(worst, `${figureName}, ${viewName}, ${width}×${height}`).toBeLessThan(0.95);
        }
      }
    }
  });

  it('keeps the figure whole when the panel is reshaped under it', () => {
    for (const [figureName, points] of FIGURES) {
      const { centre, radius } = bounds(points);
      const shown = marks(points);
      for (const [fromWidth, fromHeight] of SIZES) {
        const before = fromWidth / fromHeight;
        const fitted = fitDistance(radius, FOV, before);
        for (const [toWidth, toHeight] of SIZES) {
          const after = toWidth / toHeight;
          const distance = fitted * reframeScale(FOV, before, after);
          for (const [viewName, direction] of DIRECTIONS) {
            const where = `${figureName}, ${viewName}, ${fromWidth}×${fromHeight} → ${toWidth}×${toHeight}`;
            expect(spread(shown, centre, direction, distance, after), where).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('cuts the figure off when only the aspect follows the panel', () => {
    // The defect itself: the renderer and the aspect ratio were updated, the distance was
    // not, and the drawing kept its height on screen while the panel lost its width.
    const { centre, radius } = bounds(FIGURES[0][1]);
    const fitted = fitDistance(radius, FOV, 1280 / 760);
    expect(spread(marks(FIGURES[0][1]), centre, DIRECTIONS[0][1], fitted, 498 / 700)).toBeGreaterThan(1);
  });

  it('preserves the reach of the frame exactly, whatever the reshaping', () => {
    for (const [fromWidth, fromHeight] of SIZES) {
      const before = fromWidth / fromHeight;
      for (const [toWidth, toHeight] of SIZES) {
        const after = toWidth / toHeight;
        for (const distance of [3, 12, 40, 250]) {
          const reached = frameReach(distance, FOV, before);
          const moved = distance * reframeScale(FOV, before, after);
          expect(frameReach(moved, FOV, after)).toBeCloseTo(reached, 9);
        }
      }
    }
  });

  it('keeps the zoom the teacher chose by hand', () => {
    for (const zoom of [0.35, 0.7, 1, 1.6, 4]) {
      for (const [fromWidth, fromHeight] of SIZES) {
        const before = fromWidth / fromHeight;
        for (const [toWidth, toHeight] of SIZES) {
          const after = toWidth / toHeight;
          const distance = zoom * fitDistance(6, FOV, before);
          const moved = distance * reframeScale(FOV, before, after);
          expect(moved / fitDistance(6, FOV, after)).toBeCloseTo(zoom, 9);
        }
      }
    }
  });

  it('returns the camera where it stood when the panel comes back', () => {
    // Repeated reshaping must not drift the camera outwards: a column folded and unfolded
    // through a lesson has to leave the drawing exactly as it was.
    for (const [fromWidth, fromHeight] of SIZES) {
      const before = fromWidth / fromHeight;
      for (const [toWidth, toHeight] of SIZES) {
        const after = toWidth / toHeight;
        const there = reframeScale(FOV, before, after);
        expect(there * reframeScale(FOV, after, before)).toBeCloseTo(1, 12);
      }
    }
  });

  it('leaves the camera alone while the frame is limited by its own angle', () => {
    // Wide containers are held by the vertical angle, which no resize changes. Growing a
    // wide panel wider, or a landscape one taller but still landscape, moves nothing.
    for (const before of [1, 1.4, 2.2, 3.3]) {
      for (const after of [1, 1.4, 2.2, 3.3]) {
        expect(reframeScale(FOV, before, after)).toBeCloseTo(1, 12);
      }
    }
  });

  it('pushes the camera back exactly as far as the frame narrows', () => {
    for (const before of [2.4, 1.6, 1, 0.8]) {
      for (const after of [0.9, 0.7, 0.5, 0.3]) {
        if (after >= before) continue;
        const scale = reframeScale(FOV, before, after);
        expect(scale, `${before} → ${after}`).toBeGreaterThan(1);
        expect(scale).toBeCloseTo(Math.sin(limitingHalfAngle(FOV, before)) / Math.sin(limitingHalfAngle(FOV, after)), 12);
      }
    }
  });

  it('stops counting at the narrowest shape a drawing can still be', () => {
    // A container squeezed past one to five is no longer a drawing surface, and without a
    // floor the distance — and the far plane with it — would run away.
    const floor = fitDistance(4, FOV, 0.2);
    expect(fitDistance(4, FOV, 0.05)).toBe(floor);
    expect(fitDistance(4, FOV, 0.0001)).toBe(floor);
    expect(Number.isFinite(fitDistance(4, FOV, 0))).toBe(true);
  });

  it('measures the fit against the margin, not against the bare figure', () => {
    const distance = fitDistance(5, FOV, 1.5);
    expect(frameReach(distance, FOV, 1.5)).toBeCloseTo(5, 9);
    expect(distance * Math.sin(limitingHalfAngle(FOV, 1.5))).toBeCloseTo(5 * FRAME_MARGIN, 9);
  });
});

describe('the frame in both projections', () => {
  const ASPECTS = [0.15, 0.3, 0.6, 1, 1.4, 2.2, 4];
  const RADII = [0.05, 0.5, 1, 3, 17, 4000];
  const DISTANCES = [2, 9, 40];

  it('fits every figure exactly to its reach, a small one and a large one included', () => {
    let checked = 0;
    for (const projection of PROJECTIONS)
      for (const aspect of ASPECTS)
        for (const radius of RADII) {
          const distance = fitDistance(radius, FOV, aspect, projection);
          expect(frameReach(distance, FOV, aspect, projection), `${projection} ${aspect} ${radius}`).toBeCloseTo(radius, 9);
          checked += 1;
        }
    expect(checked).toBe(PROJECTIONS.length * ASPECTS.length * RADII.length);
  });

  it('keeps the reach when the container reshapes', () => {
    let checked = 0;
    for (const projection of PROJECTIONS)
      for (const before of ASPECTS)
        for (const after of ASPECTS)
          for (const distance of DISTANCES) {
            const scaled = distance * reframeScale(FOV, before, after, projection);
            expect(frameReach(scaled, FOV, after, projection), `${projection} ${before} → ${after}`).toBeCloseTo(
              frameReach(distance, FOV, before, projection),
              9,
            );
            checked += 1;
          }
    expect(checked).toBe(2 * ASPECTS.length ** 2 * DISTANCES.length);
  });

  it('keeps the reach when the projection is switched, and the two switches cancel', () => {
    let checked = 0;
    for (const from of PROJECTIONS)
      for (const to of PROJECTIONS)
        for (const aspect of ASPECTS)
          for (const distance of DISTANCES) {
            const scale = projectionSwitchScale(FOV, aspect, from, to);
            expect(frameReach(distance * scale, FOV, aspect, to), `${from} → ${to} at ${aspect}`).toBeCloseTo(
              frameReach(distance, FOV, aspect, from),
              9,
            );
            expect(scale * projectionSwitchScale(FOV, aspect, to, from)).toBeCloseTo(1, 12);
            checked += 1;
          }
    expect(checked).toBe(4 * ASPECTS.length * DISTANCES.length);
    // Perspective to parallel brings the rig nearer by the cosine of the limiting angle.
    expect(projectionSwitchScale(FOV, 1.4, 'perspective', 'parallel')).toBeCloseTo(Math.cos(limitingHalfAngle(FOV, 1.4)), 12);
  });

  it('never draws the camera nearer for a strip, and fits parallel nearer than perspective', () => {
    let strips = 0;
    for (const projection of PROJECTIONS)
      for (const [width, height] of SIZES)
        for (const share of [0.3, 0.5, 0.8]) {
          const frame = stripFrame(FOV, width, height, { left: width * (1 - share), right: 0 }, projection);
          if (!frame) continue;
          strips += 1;
          expect(frame.scale, `${projection} ${width}x${height} ${share}`).toBeGreaterThanOrEqual(1);
        }
    expect(strips).toBeGreaterThan(20);
    for (const aspect of ASPECTS)
      for (const radius of RADII) {
        expect(fitDistance(radius, FOV, aspect, 'parallel')).toBeLessThan(fitDistance(radius, FOV, aspect, 'perspective'));
      }
  });

  it('measures the parallel frame as the rig frame at the orbit centre', () => {
    for (const distance of DISTANCES) {
      const rig = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
      rig.up.set(0, 0, 1);
      rig.position.set(0, -distance, 0);
      rig.lookAt(0, 0, 0);
      rig.updateMatrixWorld();
      const edge = new THREE.Vector3(0, 0, parallelHalfHeight(distance, FOV)).project(rig);
      expect(edge.y).toBeCloseTo(1, 12);
    }
  });
});

/**
 * The opening frame and the explicit fit stand the figure in what an open drawer leaves
 * (`Viewport.setStandardView`): the fit distance times the strip's scale, the orbit centre
 * drawn at the middle of the strip. Whatever the viewing direction, the figure's bounding
 * sphere must land inside the strip — swept over canvases, drawer widths on either side,
 * radii, viewing directions and the points of the sphere, with the real camera.
 */
describe('the fit beside an open drawer', () => {
  it('keeps the whole bounding sphere inside the strip the drawer leaves, from every direction', () => {
    const canvases: [number, number][] = [
      [1244, 479],
      [1244, 588],
      [1798, 900],
      [900, 900],
      [800, 1000],
    ];
    let checked = 0;
    const outside: string[] = [];
    for (const [width, height] of canvases) {
      for (const share of [0.15, 0.3, 0.37, 0.5, 0])
        for (const side of ['right', 'left'] as const)
          for (const bottom of [0, 60, 130, 200]) {
            const sides = side === 'right' ? { left: 0, right: width * share } : { left: width * share, right: 0 };
            const cover = { ...sides, bottom };
            const strip = stripFrame(FOV, width, height, cover);
            if (!strip) continue;
            for (const radius of [1, 3.5, 12]) {
              const distance = fitDistance(radius, FOV, width / height) * strip.scale;
              for (let i = 0; i < 12; i += 1)
                for (const lift of [-0.95, -0.5, 0, 0.4, 0.9]) {
                  const turn = (2 * Math.PI * i) / 12;
                  const flat = Math.sqrt(1 - lift * lift);
                  const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.05, 2000);
                  camera.up.set(0, 0, 1);
                  camera.position.set(flat * Math.cos(turn) * distance, flat * Math.sin(turn) * distance, lift * distance);
                  camera.lookAt(0, 0, 0);
                  camera.updateMatrixWorld();
                  applyScreenShift(camera, strip.shift, width, height, strip.shiftY);
                  for (let a = 0; a < 16; a += 1)
                    for (const b of [-0.9, -0.4, 0, 0.5, 0.95]) {
                      const round = Math.sqrt(1 - b * b);
                      const spot = new THREE.Vector3(
                        radius * round * Math.cos((2 * Math.PI * a) / 16),
                        radius * round * Math.sin((2 * Math.PI * a) / 16),
                        radius * b,
                      ).project(camera);
                      const x = (spot.x * 0.5 + 0.5) * width;
                      const y = (-spot.y * 0.5 + 0.5) * height;
                      const inside =
                        x >= cover.left - 1e-6 && x <= width - cover.right + 1e-6 && y >= -1e-6 && y <= height - cover.bottom + 1e-6;
                      if (!inside && outside.length < 5)
                        outside.push(`${width}x${height} ${side} ${share} r${radius} turn ${i} lift ${lift} at ${a},${b}: ${x},${y}`);
                      checked += 1;
                    }
                }
            }
          }
    }
    expect(outside).toEqual([]);
    expect(checked).toBeGreaterThan(10000);
  });
});
