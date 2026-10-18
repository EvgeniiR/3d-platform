import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { TEMPLATES, defaultParams } from '../model/templates';
import { vApprox } from '../math/vec3';
import { centroid, dot, scale, sub, type Vec } from '../geometry/vec';
import { frontFaces, outwardNormal, type VisibleFace } from '../geometry/visible';
import { applyScreenShift, type Triple } from './flight';
import { parallelDepth, sameEye, syncParallelCamera, eyeOf } from './parallelCamera';

/**
 * The parallel camera is derived from the orbit rig each time the scene is drawn. The
 * properties that make the derivation trustworthy are checked over a grid of view
 * directions, container shapes, side-drawer shifts and distances, with the real three.js
 * cameras and no renderer.
 */
const FOV = 42;
const CANVAS = { width: 1000, height: 600 };
const TARGET: Triple = [2, 1.5, 2];

const around = (count: number, lift: readonly number[]): Triple[] =>
  lift.flatMap((z) =>
    Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      return [r * Math.cos(angle), r * Math.sin(angle), z] as Triple;
    }),
  );
const norm = (v: Triple): Triple => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const DIRECTIONS: Triple[] = [
  ...around(12, [-0.95, -0.6, -0.2, 0, 0.3, 0.7, 0.95]),
  // The standard views, a ten-thousandth off their axes as `setStandardView` aims them.
  norm([0.95, -1.35, 0.85]),
  norm([0.0001, -0.0001, 1]),
  norm([0.0001, -0.0001, -1]),
  norm([0, -1, 0.0001]),
  norm([1, 0.0001, 0.0001]),
];
const ASPECTS = [0.5, 1, 1.8];
const SHIFTS = [0, 120, -80];
const DISTANCES = [3, 17, 60];
const SCENE_RADIUS = 5;
const REACH = SCENE_RADIUS + 1;

interface Setup {
  rig: THREE.PerspectiveCamera;
  parallel: THREE.OrthographicCamera;
  target: THREE.Vector3;
  direction: Triple;
  label: string;
}

function* setups(): Generator<Setup> {
  const target = new THREE.Vector3(...TARGET);
  for (const direction of DIRECTIONS)
    for (const aspect of ASPECTS)
      for (const shift of SHIFTS)
        for (const distance of DISTANCES) {
          const rig = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 1000);
          rig.up.set(0, 0, 1);
          rig.position.set(TARGET[0] + direction[0] * distance, TARGET[1] + direction[1] * distance, TARGET[2] + direction[2] * distance);
          rig.lookAt(target);
          applyScreenShift(rig, shift, CANVAS.width, CANVAS.height);
          rig.updateProjectionMatrix();
          rig.updateMatrixWorld();
          const parallel = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
          syncParallelCamera(rig, target, REACH, parallel);
          yield {
            rig,
            parallel,
            target,
            direction,
            label: `${direction.map((c) => c.toFixed(3))} a=${aspect} shift=${shift} d=${distance}`,
          };
        }
}

/** Points within `REACH` of the target, on a small grid. */
const SAMPLES: Vec[] = [-1, -0.4, 0.3, 1].flatMap((x) =>
  [-1, 0.5].flatMap((y) =>
    [-1, 0, 0.8].map(
      (z) =>
        [
          TARGET[0] + (x * REACH * 0.9) / Math.sqrt(3),
          TARGET[1] + (y * REACH * 0.9) / Math.sqrt(3),
          TARGET[2] + (z * REACH * 0.9) / Math.sqrt(3),
        ] as Vec,
    ),
  ),
);

const ndc = (camera: THREE.Camera, p: Vec): THREE.Vector3 => new THREE.Vector3(...p).project(camera);
const forwardOf = (rig: THREE.PerspectiveCamera): THREE.Vector3 => new THREE.Vector3(0, 0, -1).applyQuaternion(rig.quaternion);

describe('the derived parallel camera', () => {
  it('parallelDepth stands well behind the target and covers the reach', () => {
    const depth = parallelDepth(10, 6);
    expect(depth).toEqual({ back: 70, near: 0.06, far: 130 });
  });

  it('projects the orbit centre where the rig does, and keeps the rig scale at it', () => {
    let count = 0;
    for (const { rig, parallel, target, label } of setups()) {
      const a = target.clone().project(rig);
      const b = target.clone().project(parallel);
      expect(Math.hypot(a.x - b.x, a.y - b.y), label).toBeLessThan(1e-9);
      // A small offset in the screen plane moves both by the same NDC displacement.
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.quaternion);
      for (const step of [right, up]) {
        const moved = target.clone().addScaledVector(step, 1e-3);
        const da = moved.clone().project(rig).sub(a);
        const db = moved.clone().project(parallel).sub(b);
        expect(Math.hypot(da.x - db.x, da.y - db.y) / Math.hypot(da.x, da.y), label).toBeLessThan(1e-6);
      }
      count += 1;
    }
    expect(count).toBe(DIRECTIONS.length * ASPECTS.length * SHIFTS.length * DISTANCES.length);
  });

  it('draws points along the visibility eye at one spot, and casts rays along it', () => {
    let count = 0;
    for (const { rig, parallel, label } of setups()) {
      const eye = eyeOf('parallel', rig);
      if (eye.kind !== 'parallel') throw new Error('not parallel');
      const forward = forwardOf(rig);
      expect(Math.hypot(eye.direction[0] - forward.x, eye.direction[1] - forward.y, eye.direction[2] - forward.z), label).toBeLessThan(
        1e-12,
      );
      const raycaster = new THREE.Raycaster();
      const direction = new THREE.Vector3(...eye.direction);
      const nearestSample = Math.min(...SAMPLES.map((other) => new THREE.Vector3(...other).dot(direction)));
      for (const point of SAMPLES) {
        for (const k of [-3, 0.7, 2.5]) {
          const shifted = [point[0] + k * eye.direction[0], point[1] + k * eye.direction[1], point[2] + k * eye.direction[2]] as Vec;
          const a = ndc(parallel, point);
          const b = ndc(parallel, shifted);
          expect(Math.hypot(a.x - b.x, a.y - b.y), label).toBeLessThan(1e-9);
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc(parallel, point).x, ndc(parallel, point).y), parallel);
        const ray = raycaster.ray;
        expect(
          Math.hypot(ray.direction.x - eye.direction[0], ray.direction.y - eye.direction[1], ray.direction.z - eye.direction[2]),
          label,
        ).toBeLessThan(1e-12);
        const at = new THREE.Vector3(...point);
        expect(ray.distanceToPoint(at), label).toBeLessThan(1e-9 * REACH);
        // The origin is in front of every point within reach.
        expect(nearestSample - ray.origin.dot(ray.direction), label).toBeGreaterThan(0);
        count += 1;
      }
    }
    expect(count).toBe(DIRECTIONS.length * ASPECTS.length * SHIFTS.length * DISTANCES.length * SAMPLES.length);
  });

  it('keeps every point within reach between the near and far planes', () => {
    let count = 0;
    for (const { parallel, label } of setups()) {
      parallel.updateMatrixWorld(true);
      for (const point of SAMPLES) {
        const depth = -new THREE.Vector3(...point).applyMatrix4(parallel.matrixWorldInverse).z;
        expect(depth, label).toBeGreaterThan(parallel.near);
        expect(depth, label).toBeLessThan(parallel.far);
        count += 1;
      }
    }
    expect(count).toBe(DIRECTIONS.length * ASPECTS.length * SHIFTS.length * DISTANCES.length * SAMPLES.length);
  });
});

describe('the eye of each projection agrees with the drawing', () => {
  const figures = TEMPLATES.flatMap((template) => {
    const built = sceneFromTemplate(template.id, defaultParams(template));
    if (!built.ok) return [];
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    if (geometry.faces.length === 0) return [];
    const faces: VisibleFace[] = geometry.faces.map((face) => ({ ids: face.ids, corners: face.positions.map((p) => vApprox(p) as Vec) }));
    return [{ id: template.id, faces, centre: centroid(geometry.points.map((p) => vApprox(p.position) as Vec)) }];
  });

  it('covers every polyhedral template', () => {
    expect(figures.length).toBeGreaterThanOrEqual(6);
  });

  it('marks a face as front exactly when its outward polygon has positive screen area', () => {
    let faceChecks = 0;
    for (const projection of ['parallel', 'perspective'] as const) {
      for (const { id, faces, centre } of figures) {
        // A rig standing a few figure-radii from the figure's centre, so that the point eye differs visibly from the parallel one.
        for (const direction of DIRECTIONS)
          for (const distance of [12, 40]) {
            const rig = new THREE.PerspectiveCamera(FOV, 1.4, 0.1, 1000);
            rig.up.set(0, 0, 1);
            rig.position.set(centre[0] + direction[0] * distance, centre[1] + direction[1] * distance, centre[2] + direction[2] * distance);
            rig.lookAt(...centre);
            rig.updateMatrixWorld();
            const parallel = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
            syncParallelCamera(rig, new THREE.Vector3(...centre), 30, parallel);
            const camera: THREE.Camera = projection === 'parallel' ? parallel : rig;
            const eye = eyeOf(projection, rig);
            const front = frontFaces(faces, centre, eye);
            faces.forEach((face, index) => {
              const normal = outwardNormal(face.corners, centre);
              if (!normal) return;
              const along = eye.kind === 'parallel' ? eye.direction : sub(centroid(face.corners), eye.at);
              const length = Math.hypot(...along);
              if (Math.abs(dot(normal, scale(along, 1 / length))) < 1e-6) return;
              // Orient the polygon by the outward normal, then take its signed area in NDC.
              const points = face.corners.map((corner) => ndc(camera, corner));
              const flipped = dot(faceOrientation(face.corners), normal) < 0;
              const ordered = flipped ? [...points].reverse() : points;
              let area = 0;
              for (let i = 0; i < ordered.length; i += 1) {
                const a = ordered[i];
                const b = ordered[(i + 1) % ordered.length];
                area += a.x * b.y - b.x * a.y;
              }
              expect(
                front[index],
                `${id} ${projection} face ${face.ids.join('')} ${direction.map((c) => c.toFixed(2))} d=${distance}`,
              ).toBe(area > 0);
              faceChecks += 1;
            });
          }
      }
    }
    expect(faceChecks).toBeGreaterThan(1000);
  });
});

describe('the dashing cache keyed on the eye', () => {
  it('keeps a parallel eye over pans and dollies, and drops it on a turn or a switch', () => {
    let checks = 0;
    for (const { rig, target, label } of setups()) {
      const before = eyeOf('parallel', rig);
      const moved = rig.clone();
      // A pan carries the rig and its centre together; a dolly slides the rig along the view.
      const pan = new THREE.Vector3(0.7, -1.3, 0.4);
      moved.position.add(pan).lerp(target.clone().add(pan), 0.3);
      moved.lookAt(target.clone().add(pan));
      expect(sameEye(before, eyeOf('parallel', moved), 1e-3), `pan+dolly ${label}`).toBe(true);
      expect(sameEye(eyeOf('perspective', rig), eyeOf('perspective', moved), 1e-3), `point eye ${label}`).toBe(false);
      expect(sameEye(eyeOf('perspective', rig), before, 1e-3), `switch ${label}`).toBe(false);
      expect(sameEye(before, eyeOf('perspective', rig), 1e-3), `switch back ${label}`).toBe(false);

      const turned = rig.clone();
      // About the rig's own right: a turn about the view line itself would change nothing.
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rig.quaternion);
      turned.position.sub(target).applyAxisAngle(right, 1e-5).add(target);
      turned.lookAt(target);
      expect(sameEye(before, eyeOf('parallel', turned), 1e-3), `turn ${label}`).toBe(false);
      checks += 1;
    }
    expect(checks).toBeGreaterThan(1000);
  });

  it('keeps a point eye within the tolerance and drops it past it', () => {
    const at: Vec = [3, -4, 5];
    expect(sameEye(null, { kind: 'point', at }, 1e-3)).toBe(false);
    expect(sameEye({ kind: 'point', at }, { kind: 'point', at: [3, -4, 5 + 0.9e-3] }, 1e-3)).toBe(true);
    expect(sameEye({ kind: 'point', at }, { kind: 'point', at: [3, -4, 5 + 1.1e-3] }, 1e-3)).toBe(false);
  });
});

/** The normal a polygon's own vertex order gives (Newell), to tell whether it winds outward. */
function faceOrientation(corners: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return [x, y, z];
}
