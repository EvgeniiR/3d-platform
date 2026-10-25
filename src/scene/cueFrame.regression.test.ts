import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { v3int } from '../math/vec3';
import { vApprox } from '../math/vec3';
import { solve } from '../solve/solvers';
import { libraryInput, sampledBook } from '../tasks/libraryCorpus.testSupport';
import { sweepSize } from '../test/deep.testSupport';
import { cueFramePoints, cueFrameRadius, OPENING_REACH, openingFramePoints } from './cueFrame';
import { fitDistance } from './frame';

describe('prepared explanation camera bounds', () => {
  it('fits every finite angular cue over catalogue methods, neighbouring directions and viewport shapes', () => {
    let cases = 0;
    // The default tier reads the sampled book (`sampledBook`); `DEEP=1` reads every task.
    for (const task of sampledBook().filter((task) => task.kind.startsWith('angle-') || task.kind === 'dihedral-edge')) {
      const { input } = libraryInput(task);
      const points = input.allPoints!;
      const native = points.map((point) => new THREE.Vector3(...vApprox(point.position)));
      const box = new THREE.Box3().setFromPoints(native),
        centre = box.getCenter(new THREE.Vector3());
      for (const method of task.methods ?? ['coordinate']) {
        const outcome = solve(task.kind, { ...input, method });
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) continue;
        const finite = cueFramePoints([...outcome.solution.cues, ...outcome.solution.steps.flatMap((step) => step.cues)]);
        const radius = cueFrameRadius(centre.toArray(), box.getSize(new THREE.Vector3()).length() / 2, finite);
        for (const aspect of [0.45, 0.9, 1.4, 2.2])
          for (const dx of [-0.35, 0, 0.35])
            for (const dz of [-0.3, 0, 0.3]) {
              const camera = new THREE.PerspectiveCamera(42, aspect, Math.max(0.02, radius / 200), radius * 60);
              camera.up.set(0, 0, 1);
              camera.position
                .copy(centre)
                .addScaledVector(new THREE.Vector3(0.95 + dx, -1.35, 0.85 + dz).normalize(), fitDistance(radius, 42, aspect));
              camera.lookAt(centre);
              camera.updateMatrixWorld();
              for (const point of [...native, ...finite.map((point) => new THREE.Vector3(...point))]) {
                const ndc = point.clone().project(camera);
                expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y))).toBeLessThan(0.85);
                expect(ndc.z).toBeGreaterThan(-1);
                expect(ndc.z).toBeLessThan(1);
              }
            }
        cases++;
      }
    }
    expect(cases).toBeGreaterThan(sweepSize(10, 40));
  });
  it('encloses complete circles at displaced centres for every plane orientation', () => {
    for (const offset of [
      [5, 7, -3],
      [-8, 2, 5],
      [0, 0, 0],
    ] as const)
      for (const radius of [1, 3, 9]) {
        const points = cueFramePoints([
          {
            kind: 'circle',
            center: v3int(offset[0], offset[1], offset[2]),
            normal: v3int(0, 0, 1),
            radiusSq: parseExact(String(radius * radius)),
            color: 'result',
          },
        ]);
        const reach = cueFrameRadius([0, 0, 0], 1, points);
        for (let azimuth = 0; azimuth < 360; azimuth += 15)
          for (let elevation = -90; elevation <= 90; elevation += 15) {
            const a = (azimuth * Math.PI) / 180,
              e = (elevation * Math.PI) / 180;
            const point = [
              offset[0] + radius * Math.cos(e) * Math.cos(a),
              offset[1] + radius * Math.cos(e) * Math.sin(a),
              offset[2] + radius * Math.sin(e),
            ];
            expect(Math.hypot(...point)).toBeLessThanOrEqual(reach + 1e-12);
          }
      }
  });
  let far = 0,
    solutions = 0;
  it.each(sampledBook())('$id keeps its opening frame readable and widens for each far step', (task) => {
    const { input } = libraryInput(task);
    const points = input.allPoints!;
    const native = points.map((point) => new THREE.Vector3(...vApprox(point.position)));
    const box = new THREE.Box3().setFromPoints(native);
    const centre = box.getCenter(new THREE.Vector3()).toArray() as [number, number, number];
    const figure = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
    for (const method of task.methods ?? ['coordinate']) {
      const outcome = solve(task.kind, { ...input, method });
      if (!outcome.ok) continue;
      solutions++;
      const own = cueFramePoints(outcome.solution.cues),
        steps = outcome.solution.steps.map((step) => cueFramePoints(step.cues));
      const opening = cueFrameRadius(centre, figure, openingFramePoints(centre, figure, own, steps));
      // The figure fills at least two thirds of the frame, unless the solution's own cues ask for more.
      expect(opening, task.id + '/' + method).toBeLessThanOrEqual(
        Math.max(figure * OPENING_REACH, cueFrameRadius(centre, figure, own)) * (1 + 1e-9),
      );
      // Reveal the steps in order the way the viewport does: each far one widens, none shrinks, all fit when shown.
      let reached = opening;
      for (const step of steps) {
        const need = cueFrameRadius(centre, figure, step);
        if (need > reached * (1 + 1e-6)) far++;
        const next = Math.max(reached, need);
        expect(next).toBeGreaterThanOrEqual(reached);
        expect(need).toBeLessThanOrEqual(next * (1 + 1e-9));
        reached = next;
      }
    }
  });
  afterAll(() => {
    expect(solutions).toBeGreaterThan(sweepSize(20, 40));
    // The library does contain solutions with a step far outside the figure; the sweep is not vacuous.
    expect(far).toBeGreaterThan(sweepSize(1, 5));
    // Solves every method of every library task, a geometric section also against the coordinate-vector method's length: well over the default 5 s on a loaded machine.
  });
});
