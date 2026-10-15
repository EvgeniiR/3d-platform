import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { drawingAxes, rightFor } from '../geometry/project';
import type { Vec } from '../geometry/vec';
import { applyScreenShift, easeInOut, FLIGHT_MS, planFlight, POLE_MARGIN, type CameraPose, type Triple } from './flight';
import { frameReach, stripFrame } from './frame';

/**
 * The flight is checked over a grid of where the camera stands and where it is sent, not on
 * a chosen pair: the looks straight down and up, the look back the way the camera came and
 * the look it already has are all among them.
 */
const around = (count: number, lift: readonly number[]): Triple[] =>
  lift.flatMap((z) =>
    Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      return [r * Math.cos(angle), r * Math.sin(angle), z] as Triple;
    }),
  );
const TARGET: Triple = [2, 1.5, 2];
const STARTS: CameraPose[] = [
  ...around(6, [-0.8, -0.3, 0, 0.45, 0.9]).map(([x, y, z]) => [x * 13, y * 13, z * 13] as Triple),
  // The opening isometric view and the standard views, a ten-thousandth off their axes.
  [0.95 * 20, -1.35 * 20, 0.85 * 20] as Triple,
  [0.0001, -0.0001, 17] as Triple,
  [0.0001, -0.0001, -17] as Triple,
].map((offset) => ({ target: TARGET, position: [TARGET[0] + offset[0], TARGET[1] + offset[1], TARGET[2] + offset[2]] }));
const DIRECTIONS: Triple[] = [
  ...around(8, [-1, -0.7, -0.2, 0, 0.35, 0.8, 1]),
  [0, 0, -1],
  [0, 0, 1],
  [1, 0, 0],
  [0, 1, 0],
  [-1, 1, 0],
  [1, 1, -1],
];
const UPS: (Triple | null)[] = [null, [0, 1, 0], [1, -1, 0]];

const minus = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const length = (v: Triple): number => Math.hypot(v[0], v[1], v[2]);
const unit = (v: Triple): Triple => {
  const size = length(v);
  return [v[0] / size, v[1] / size, v[2] / size];
};
const dot = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angleBetween = (a: Triple, b: Triple): number => Math.acos(Math.min(1, Math.max(-1, dot(unit(a), unit(b)))));
const offsetOf = (pose: CameraPose): Triple => minus(pose.position, pose.target);
/** Distance from a point to the line through `at` along `direction`. */
const offLine = (point: Triple, at: Triple, direction: Triple): number => length(cross(minus(point, at), unit(direction)));

/** What a camera with the scene's up (`Oz`) shows as up and as its line of sight. */
function cameraAxes(pose: CameraPose): { up: Triple; sight: Triple } {
  const camera = new THREE.PerspectiveCamera();
  camera.up.set(0, 0, 1);
  camera.position.set(...pose.position);
  camera.lookAt(...pose.target);
  camera.updateMatrixWorld();
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const sight = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  return { up: [up.x, up.y, up.z], sight: [sight.x, sight.y, sight.z] };
}

describe('the flight to a step viewpoint', () => {
  it('starts where the camera is, keeps its distance and centre, and ends looking along the direction', () => {
    let flights = 0;
    for (const start of STARTS)
      for (const direction of DIRECTIONS)
        for (const up of UPS) {
          const flight = planFlight(start, direction, { up });
          expect(flight, `${start.position} → ${direction}`).not.toBeNull();
          if (!flight) continue;
          flights += 1;
          expect(flight.duration).toBe(FLIGHT_MS);
          const first = flight.poseAt(0);
          expect(
            Math.max(...first.position.map((value, i) => Math.abs(value - start.position[i]))),
            'the start is the camera',
          ).toBeLessThan(1e-9);
          let drift = 0;
          for (let elapsed = 0; elapsed <= FLIGHT_MS; elapsed += FLIGHT_MS / 24) {
            const pose = flight.poseAt(elapsed);
            drift = Math.max(
              drift,
              Math.abs(length(offsetOf(pose)) / length(offsetOf(start)) - 1),
              length(minus(pose.target, start.target)),
            );
          }
          expect(drift, 'the distance and the centre are kept').toBeLessThan(1e-9);
          const last = flight.poseAt(FLIGHT_MS);
          expect(angleBetween(cameraAxes(last).sight, direction)).toBeLessThanOrEqual(POLE_MARGIN * 1.01);
          expect(flight.done(FLIGHT_MS)).toBe(true);
          expect(flight.done(FLIGHT_MS / 2)).toBe(false);
        }
    expect(flights).toBe(STARTS.length * DIRECTIONS.length * UPS.length);
  });

  it('ends with the up the flat drawing of the same step has', () => {
    for (const start of STARTS)
      for (const direction of DIRECTIONS)
        for (const up of [...UPS, [0, 0, 1] as Triple]) {
          const flight = planFlight(start, direction, { up })!;
          const view = unit(direction) as Vec;
          const { ey } = drawingAxes(view, rightFor(view, up ? (unit(up) as Vec) : null));
          expect(dot(cameraAxes(flight.poseAt(FLIGHT_MS)).up, ey as Triple), `${start.position} → ${direction} / ${up}`).toBeGreaterThan(
            0.999,
          );
        }
  });

  it('carries the centre onto a line it looks along, so the line is seen end-on, and draws back to keep the figure framed', () => {
    const figure = { centre: TARGET, radius: 3.5 };
    const aims: Triple[] = [
      [0, 0, 0],
      [4, 0, 4],
      [2, 1.5, 2],
      [-1, 3, 0.5],
    ];
    for (const start of STARTS)
      for (const direction of DIRECTIONS)
        for (const aim of aims) {
          const flight = planFlight(start, direction, { aim, figure })!;
          const end = flight.poseAt(FLIGHT_MS);
          const where = `${start.position} → ${direction} at ${aim}`;
          // The camera and the centre both stand on the line: the line is one point on the screen.
          expect(offLine(end.target, aim, direction), where).toBeLessThan(1e-9);
          expect(offLine(end.position, aim, direction), where).toBeLessThanOrEqual(POLE_MARGIN * 1.01 * length(offsetOf(end)));
          // The centre moved the shortest way: straight across the line.
          expect(Math.abs(dot(minus(end.target, start.target), unit(direction))), where).toBeLessThan(1e-9);
          // Farther by exactly the reach the figure's sphere needs around the new centre, never nearer.
          const reach = (centre: Triple) => figure.radius + length(minus(centre, figure.centre));
          expect(length(offsetOf(end)) / length(offsetOf(start)), where).toBeCloseTo(
            Math.max(1, reach(end.target) / reach(start.target)),
            9,
          );
          let nearest = Infinity;
          for (let elapsed = 0; elapsed <= FLIGHT_MS; elapsed += FLIGHT_MS / 12)
            nearest = Math.min(nearest, length(offsetOf(flight.poseAt(elapsed))));
          expect(nearest, where).toBeGreaterThanOrEqual(length(offsetOf(start)) - 1e-9);
        }
  });

  it('never passes over the pole between two sides of the figure', () => {
    for (const start of STARTS)
      for (const direction of DIRECTIONS) {
        const flight = planFlight(start, direction)!;
        const elevation = (pose: CameraPose) => {
          const offset = offsetOf(pose);
          return Math.hypot(offset[0], offset[1]) / length(offset);
        };
        const lowest = Math.min(elevation(flight.poseAt(0)), elevation(flight.poseAt(FLIGHT_MS)));
        let closest = Infinity;
        for (let elapsed = 0; elapsed <= FLIGHT_MS; elapsed += FLIGHT_MS / 30)
          closest = Math.min(closest, elevation(flight.poseAt(elapsed)));
        expect(closest, `${start.position} → ${direction}`).toBeGreaterThanOrEqual(lowest - 1e-9);
      }
  });

  it('eases in and out, and turns the short way round', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 12);
    for (let t = 0; t < 1; t += 0.05) expect(easeInOut(t + 0.05)).toBeGreaterThanOrEqual(easeInOut(t));
    // From slightly to one side of −y to slightly to the other: a small turn, not a full circle.
    const flight = planFlight({ target: [0, 0, 0], position: [Math.sin(3.1), Math.cos(3.1), 0.2] }, [-Math.sin(-3.1), -Math.cos(-3.1), 0])!;
    for (let elapsed = 0; elapsed <= FLIGHT_MS; elapsed += FLIGHT_MS / 20) {
      expect(flight.poseAt(elapsed).position[1]).toBeLessThan(-0.9);
    }
  });

  it('jumps in one step when the reader asks for reduced motion', () => {
    for (const start of STARTS)
      for (const direction of DIRECTIONS) {
        const flight = planFlight(start, direction, { reducedMotion: true, aim: [0, 0, 0], figure: { centre: TARGET, radius: 3.5 } })!;
        expect(flight.duration).toBe(0);
        expect(flight.done(0)).toBe(true);
        const pose = flight.poseAt(0);
        expect(angleBetween(cameraAxes(pose).sight, direction)).toBeLessThanOrEqual(POLE_MARGIN * 1.01);
        expect(offLine(pose.target, [0, 0, 0], direction)).toBeLessThan(1e-9);
      }
  });

  it('refuses a camera on its own target and a missing direction', () => {
    expect(planFlight({ position: [1, 1, 1], target: [1, 1, 1] }, [1, 0, 0])).toBeNull();
    expect(planFlight({ position: [1, 2, 3], target: [0, 0, 0] }, [0, 0, 0])).toBeNull();
  });

  /**
   * Beside an overlay drawer the flight aims into what the drawer leaves. Swept over canvas
   * shapes, covers from either side, and the whole grid of starts and directions, with and
   * without a line to look along.
   */
  it('draws the orbit centre at the middle of the strip a drawer leaves, and keeps the figure inside it', () => {
    const FOV = 42;
    const canvases = [
      { width: 1480, height: 900 },
      { width: 900, height: 900 },
      { width: 1200, height: 500 },
    ];
    let flights = 0;
    for (const { width, height } of canvases) {
      const covers = [
        { left: 0, right: width * 0.3 },
        { left: width * 0.45, right: 0 },
        { left: width * 0.1, right: width * 0.4 },
      ];
      for (const cover of covers) {
        const strip = stripFrame(FOV, width, height, cover);
        expect(strip, `${width}×${height} ${JSON.stringify(cover)}`).not.toBeNull();
        if (!strip) continue;
        const middle = cover.left + (width - cover.left - cover.right) / 2;
        expect(strip.shift).toBeCloseTo(middle - width / 2, 9);
        for (const start of STARTS)
          for (const direction of DIRECTIONS)
            for (const aim of [null, [4, 0, 4] as Triple]) {
              const flight = planFlight(start, direction, { aim, figure: { centre: TARGET, radius: 3.5 }, strip })!;
              const where = `${width}×${height} ${JSON.stringify(cover)}: ${start.position} → ${direction} at ${aim}`;
              expect(flight.poseAt(0).shift ?? 0, `${where}: it starts where the camera drew it`).toBe(0);
              const end = flight.poseAt(FLIGHT_MS);
              const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.05, 2000);
              camera.up.set(0, 0, 1);
              camera.position.set(...end.position);
              camera.lookAt(...end.target);
              camera.updateMatrixWorld();
              applyScreenShift(camera, end.shift ?? 0, width, height);
              const drawn = new THREE.Vector3(...end.target).project(camera);
              expect((drawn.x * 0.5 + 0.5) * width, where).toBeCloseTo(middle, 6);
              expect((-drawn.y * 0.5 + 0.5) * height, where).toBeCloseTo(height / 2, 6);
              if (!aim) {
                // Farther by exactly what the strip's narrower frame needs, so the reach the
                // figure had in the whole frame is its reach in the strip.
                const before = frameReach(length(offsetOf(start)), FOV, width / height);
                const after = frameReach(length(offsetOf(end)), FOV, (width - cover.left - cover.right) / height);
                expect(after, where).toBeGreaterThanOrEqual(before - 1e-9);
                expect(length(offsetOf(end)) / length(offsetOf(start)), where).toBeCloseTo(strip.scale, 9);
              }
              flights += 1;
            }
      }
    }
    expect(flights).toBeGreaterThan(1000);
  });

  it('aims at the whole canvas when no drawer covers it or the drawer leaves a sliver', () => {
    expect(stripFrame(42, 1480, 900, { left: 0, right: 0 })).toBeNull();
    expect(stripFrame(42, 1480, 900, { left: 0, right: 1480 * 0.8 })).toBeNull();
    // A strip still wider than the frame is tall needs no drawing back: the height was the
    // tighter side of the frame already.
    expect(stripFrame(42, 1480, 900, { left: 0, right: 400 })?.scale).toBe(1);
    const flight = planFlight(STARTS[0], DIRECTIONS[3], {})!;
    expect(flight.poseAt(FLIGHT_MS).shift ?? 0).toBe(0);
  });
});
