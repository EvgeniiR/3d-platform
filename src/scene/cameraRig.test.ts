// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig, type RigHost } from './cameraRig';
import { v3int } from '../math/vec3';
import type { Cue } from '../solve/types';

/** A rig over a unit-cube figure with no WebGL: the camera arithmetic needs none. */
function rigOver(
  width: number,
  height: number,
  state: { folded: boolean; dragging: boolean } = { folded: false, dragging: false },
  edge = 4,
) {
  const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(edge, edge, edge));
  const centre = box.getCenter(new THREE.Vector3());
  const size = { width, height };
  const host: RigHost = {
    element: document.createElement('canvas'),
    size: () => size,
    subject: () => ({ centre, box, radius: box.getSize(new THREE.Vector3()).length() / 2, gridSpan: edge * 1.5, faces: [], sections: [] }),
    fitCover: () => ({ left: 0, right: 0 }),
    folded: () => state.folded,
    dragging: () => state.dragging,
    invalidate: () => undefined,
    markLabelsDirty: () => undefined,
    recordedFoldFrames: () => [],
  };
  const rig = new CameraRig(host, 0.75);
  rig.setAspect(width, height);
  return { rig, box, size };
}

/** Every corner of the figure's box lands inside the frame, on the camera the scene is drawn through. */
function framed(rig: CameraRig, box: THREE.Box3): boolean {
  const view = rig.view();
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const ndc = new THREE.Vector3(x, y, z).project(view);
        if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || ndc.z < -1 || ndc.z > 1) return false;
      }
  return true;
}

describe('the camera rig at any size', () => {
  it('frames a figure of 0.1 to 1e5 alike, and keeps the camera between the planes it sets', () => {
    for (const edge of [0.1, 0.5, 4, 50, 1000, 1e5]) {
      for (const projection of ['perspective', 'parallel'] as const) {
        const { rig, box } = rigOver(1200, 700, { folded: false, dragging: false }, edge);
        rig.setProjection(projection);
        rig.resetView();
        rig.syncDepth();
        const distance = rig.camera.position.distanceTo(rig.controls.target);
        const radius = box.getSize(new THREE.Vector3()).length() / 2;
        expect(framed(rig, box), `${projection} edge ${edge}`).toBe(true);
        expect(distance / radius, `${projection} edge ${edge}`).toBeLessThan(5);
        // The fit stands inside the limits, and the limits keep the figure between the near and far planes.
        expect(distance).toBeGreaterThan(rig.controls.minDistance);
        expect(distance).toBeLessThan(rig.controls.maxDistance);
        expect(rig.controls.minDistance / radius, `edge ${edge}`).toBeCloseTo(0.02, 3);
        expect(rig.controls.maxDistance + radius).toBeLessThan(rig.camera.far);
        expect(rig.camera.far / rig.camera.near).toBeCloseTo(12000, 3);
      }
    }
  });
});

describe('the camera rig', () => {
  it('fits the figure into the frame for every container shape and both projections', () => {
    for (const projection of ['perspective', 'parallel'] as const)
      for (const [width, height] of [
        [1200, 700],
        [700, 700],
        [420, 800],
        [300, 900],
        [1600, 400],
      ]) {
        const { rig, box } = rigOver(width, height);
        rig.setProjection(projection);
        rig.resetView();
        expect(framed(rig, box), `${projection} ${width}x${height}`).toBe(true);
      }
  });

  it('keeps the reach of the frame when the container narrows, and gives it back when it widens again', () => {
    const { rig, box } = rigOver(1200, 700);
    rig.resetView();
    const wide = rig.camera.position.distanceTo(rig.controls.target);
    rig.setAspect(500, 700);
    expect(framed(rig, box)).toBe(true);
    expect(rig.camera.position.distanceTo(rig.controls.target)).toBeGreaterThan(wide);
    rig.setAspect(1200, 700);
    expect(rig.camera.position.distanceTo(rig.controls.target)).toBeCloseTo(wide, 9);
  });

  it('moves nothing when a container that is already wide grows wider', () => {
    const { rig } = rigOver(1200, 700);
    rig.resetView();
    const position = rig.camera.position.clone();
    rig.setAspect(1800, 700);
    expect(rig.camera.position.distanceTo(position)).toBeLessThan(1e-9);
  });

  it('keeps the direction and the orbit centre when the projection is switched', () => {
    const { rig } = rigOver(1000, 700);
    rig.resetView();
    const direction = rig.camera.position.clone().sub(rig.controls.target).normalize();
    const target = rig.controls.target.clone();
    expect(rig.setProjection('parallel')).toBe(true);
    expect(rig.setProjection('parallel')).toBe(false);
    expect(rig.camera.position.clone().sub(rig.controls.target).normalize().distanceTo(direction)).toBeLessThan(1e-9);
    expect(rig.controls.target.distanceTo(target)).toBeLessThan(1e-9);
  });

  it('is the automatic frame from the first fit until a view is chosen, and is not made again by itself over a fold or a drag', () => {
    const state = { folded: false, dragging: false };
    const { rig } = rigOver(1000, 700, state);
    expect(rig.isAutomatic).toBe(false);
    rig.resetView();
    expect(rig.isAutomatic).toBe(true);
    rig.setStandardView('top');
    // A standard view the teacher asks for is a camera of theirs: it is no longer the automatic frame.
    expect(rig.isAutomatic).toBe(false);
    rig.resetView();
    expect(rig.isAutomatic).toBe(true);
    const position = rig.camera.position.clone();
    state.folded = true;
    rig.refitToLayout();
    expect(rig.camera.position.distanceTo(position)).toBe(0);
  });

  it('looks along the asked direction at the end of a flight', () => {
    const { rig } = rigOver(1000, 700);
    rig.resetView();
    const asked = new THREE.Vector3(1, 2, -0.5).normalize();
    rig.flyAlong([asked.x, asked.y, asked.z]);
    // Reduced motion is off in the test environment; drive the flight to its end.
    rig.advanceFlight(performance.now() + 10_000);
    const looked = rig.controls.target.clone().sub(rig.camera.position).normalize();
    expect(looked.dot(asked)).toBeGreaterThan(0.999);
    expect(rig.flying).toBe(false);
  });
});

describe('active solution planes and camera ownership', () => {
  const cues: Cue[] = [{ kind: 'plane', plane: { point: v3int(2, 2, 2), normal: v3int(1, 0, 0) }, color: 'result' }];
  it('flies an automatic camera out of an edge-on view without taking ownership from the teacher', () => {
    const { rig } = rigOver(1200, 700);
    rig.resetView();
    rig.camera.position.copy(rig.controls.target).add(new THREE.Vector3(0, -15, 10));
    const distance = rig.camera.position.distanceTo(rig.controls.target);
    rig.revealCues(cues);
    expect(rig.flying).toBe(true);
    rig.advanceFlight(performance.now() + 1000);
    const eye = rig.camera.position.clone().sub(rig.controls.target).normalize();
    expect(Math.abs(eye.x)).toBeCloseTo(0.55, 5);
    expect(rig.camera.position.distanceTo(rig.controls.target)).toBeCloseTo(distance, 8);
    expect(rig.isAutomatic).toBe(true);
    rig.dispose();
  });

  it('leaves a chosen view, fold and drag alone', () => {
    for (const choice of ['standard', 'fit', 'gesture', 'fold', 'drag'] as const) {
      const state = { folded: false, dragging: false };
      const { rig } = rigOver(1200, 700, state);
      rig.resetView();
      if (choice === 'standard') rig.setStandardView('front');
      if (choice === 'fit') rig.fitView([], null);
      if (choice === 'gesture') {
        rig.controls.dispatchEvent({ type: 'start' });
        rig.camera.position.x += 1;
        rig.controls.dispatchEvent({ type: 'change' });
        rig.controls.dispatchEvent({ type: 'end' });
      }
      state.folded = choice === 'fold';
      state.dragging = choice === 'drag';
      const before = rig.camera.position.clone();
      rig.revealCues(cues);
      expect(rig.flying, choice).toBe(false);
      expect(rig.camera.position.distanceTo(before), choice).toBe(0);
      rig.dispose();
    }
  });
});
