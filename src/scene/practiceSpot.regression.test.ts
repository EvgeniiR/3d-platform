import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ScenePicker, type PickerHost } from './picker';
import type { RenderFigure } from './renderFigure';
import { findPracticeSpot, type PracticeScreenPoint } from './practiceSpot';
import type { Vec } from '../geometry/vec';
import { NO_CONTAINMENT } from '../geometry/containment';

const project = (world: Vec, camera: THREE.Camera, width: number, height: number): PracticeScreenPoint => {
  const p = new THREE.Vector3(...world).project(camera);
  return [((p.x + 1) * width) / 2, ((1 - p.y) * height) / 2];
};

function pickerFor(
  camera: THREE.Camera,
  width: number,
  height: number,
  points: Record<string, Vec>,
  span: readonly [Vec, Vec],
  competing = false,
) {
  const tuple = (point: Vec): [number, number, number] => [point[0], point[1], point[2]];
  const figure: RenderFigure = {
    points: Object.entries(points).map(([id, xyz]) => ({ id, name: id, xyz: tuple(xyz), role: 'aux', coords: '' })),
    segments: [{ id: 'AM', aId: 'A', bId: 'M', a: tuple(points.A), b: tuple(points.M), kind: 'drawn', color: 0, extend: true }],
    faces: [],
    sections: [],
    circles: [],
    bodies: [],
    marks: [],
    polyhedra: [],
    containment: NO_CONTAINMENT,
  };
  // Match the practice viewport's six face pickers and 10×8 point-sphere meshes.
  // Empty raycast groups hide the cost of searching on every moving-camera frame.
  const pickGroup = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  for (const [width, height, x, y, z, rx, ry] of [
    [4, 3, 2, 1.5, 0, 0, 0],
    [4, 3, 2, 1.5, 5, 0, 0],
    [4, 5, 2, 0, 2.5, Math.PI / 2, 0],
    [4, 5, 2, 3, 2.5, Math.PI / 2, 0],
    [5, 3, 0, 1.5, 2.5, 0, Math.PI / 2],
    [5, 3, 4, 1.5, 2.5, 0, Math.PI / 2],
  ]) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    mesh.userData = { kind: 'face', ids: [], corners: [] };
    pickGroup.add(mesh);
  }
  for (const [id, point] of Object.entries(points)) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), material);
    mesh.position.set(...point);
    mesh.userData = { kind: 'point', id };
    pickGroup.add(mesh);
  }
  pickGroup.updateMatrixWorld(true);
  const host: PickerHost = {
    element: { getBoundingClientRect: () => ({ left: 0, top: 0, width, height }) } as unknown as HTMLElement,
    pickGroup,
    figure: () => figure,
    fillShown: () => true,
    unit: () => 1,
    view: () => camera,
    projection: () => (camera instanceof THREE.PerspectiveCamera ? 'perspective' : 'parallel'),
    eyePosition: () => camera.position,
    bodyOutlines: () => [],
    folded: () => false,
  };
  const picker = new ScenePicker(host);
  picker.segmentSpans.push({ id: 'AM', a: span[0], b: span[1] });
  if (competing) {
    figure.segments.push({ ...figure.segments[0], id: '0', aId: 'X', bId: 'Y' });
    picker.segmentSpans.push({ id: '0', a: span[0], b: span[1] });
  }
  return (at: PracticeScreenPoint, pointerType: string) =>
    picker.pick({ clientX: at[0], clientY: at[1], pointerType }, ['point', 'segment']);
}

describe('truthful practice markers across screen geometry', () => {
  it('only promises canonical line picks across cameras, projections, canvas shapes and pointer radii', () => {
    let found = 0;
    let absent = 0;
    const points: Record<string, Vec> = { A: [0, 0, 0], M: [4, 0, 2.5], D: [0, 3, 0], N: [8, 0, 5], B: [4, 0, 0], B1: [4, 0, 5] };
    const span = [points.A, points.N] as const;
    for (const [width, height] of [
      [544, 245],
      [800, 600],
    ]) {
      for (const azimuth of [0, 45, 90, 135, 225, 315])
        for (const elevation of [-25, 20, 65]) {
          for (const distance of [10, 24, 80])
            for (const perspective of [true, false]) {
              const camera = perspective
                ? new THREE.PerspectiveCamera(40, width / height, 0.01, 1000)
                : new THREE.OrthographicCamera(
                    (-distance * width) / height / 3,
                    (distance * width) / height / 3,
                    distance / 3,
                    -distance / 3,
                    0.01,
                    1000,
                  );
              const az = (azimuth * Math.PI) / 180;
              const el = (elevation * Math.PI) / 180;
              camera.up.set(0, 0, 1);
              camera.position.set(
                4 + distance * Math.cos(el) * Math.cos(az),
                1.5 + distance * Math.cos(el) * Math.sin(az),
                2.5 + distance * Math.sin(el),
              );
              camera.lookAt(4, 1.5, 2.5);
              camera.updateMatrixWorld();
              camera.updateProjectionMatrix();
              const pick = pickerFor(camera, width, height, points, span);
              for (const pointer of ['mouse', 'touch']) {
                const accepts = (at: PracticeScreenPoint) => pick(at, pointer)?.kind === 'segment';
                const result = findPracticeSpot(
                  project(span[0], camera, width, height),
                  project(span[1], camera, width, height),
                  width,
                  height,
                  accepts,
                );
                if (!result) {
                  absent++;
                  continue;
                }
                found++;
                expect(pick(result, pointer)).toMatchObject({ kind: 'segment', pointIds: ['A', 'M'] });
                expect(result[0]).toBeGreaterThanOrEqual(24 - 1e-8);
                expect(result[0]).toBeLessThanOrEqual(width - 24 + 1e-8);
                expect(result[1]).toBeGreaterThanOrEqual(24 - 1e-8);
                expect(result[1]).toBeLessThanOrEqual(height - 24 + 1e-8);
              }
            }
        }
    }
    expect(found).toBeGreaterThan(0);
    expect(absent).toBeGreaterThan(0);
  });

  it('finds narrow legal intervals missed by seven shares, without changing point priority', () => {
    // One world unit is one CSS pixel; shift the intervening point through the whole
    // family of narrow gaps between its touch zone and the first endpoint's zone.
    const width = 300;
    const height = 200;
    const camera = new THREE.OrthographicCamera(0, width, height, 0, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    for (let gap = 1.1; gap <= 2.7; gap += 0.1) {
      const points: Record<string, Vec> = { A: [100, 100, 0], M: [160, 100, 0], D: [140 + gap, 100, 0] };
      const span = [points.A, points.M] as const;
      const pick = pickerFor(camera, width, height, points, span);
      for (const share of [0.5, 0.38, 0.62, 0.26, 0.74, 0.16, 0.84]) expect(pick([100 + 60 * share, 100], 'touch')?.kind).toBe('point');
      const result = findPracticeSpot([100, 100], [160, 100], width, height, (at) => pick(at, 'touch')?.kind === 'segment');
      expect(result, `gap ${gap}`).not.toBeNull();
      expect(pick(result!, 'touch')?.kind).toBe('segment');
      expect(pick([127, 100], 'touch')?.kind).toBe('point');
    }
  });

  it('returns no promise for covered or offscreen spans and bounds work even on huge canvases', () => {
    let probes = 0;
    expect(
      findPracticeSpot([0, 100], [10000, 100], 10000, 200, () => {
        probes++;
        return false;
      }),
    ).toBeNull();
    expect(probes).toBeLessThanOrEqual(257);
    expect(findPracticeSpot([-100, -100], [-50, -50], 300, 200, () => true)).toBeNull();
    expect(findPracticeSpot([30, 30], [40, 40], 40, 40, () => true)).toBeNull();
  });

  it('uses only existing drawn continuations when the finite segment is covered', () => {
    const camera = new THREE.OrthographicCamera(0, 300, 200, 0, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.updateMatrixWorld();
    const points: Record<string, Vec> = { A: [100, 100, 0], M: [130, 100, 0] };
    const finite = pickerFor(camera, 300, 200, points, [points.A, points.M]);
    expect(findPracticeSpot([100, 100], [130, 100], 300, 200, (at) => finite(at, 'touch')?.kind === 'segment')).toBeNull();
    const continued = pickerFor(camera, 300, 200, points, [
      [70, 100, 0],
      [190, 100, 0],
    ]);
    const result = findPracticeSpot([70, 100], [190, 100], 300, 200, (at) => continued(at, 'touch')?.kind === 'segment');
    expect(result).not.toBeNull();
    expect(continued(result!, 'touch')).toMatchObject({ kind: 'segment', segmentId: 'AM' });
    expect(result![0] < 80 || result![0] > 150).toBe(true);
  });

  it('records bounded real-mesh search costs for safe and competing lines during camera motion', () => {
    const points: Record<string, Vec> = {
      A: [0, 0, 0],
      B: [4, 0, 0],
      C: [4, 3, 0],
      D: [0, 3, 0],
      A1: [0, 0, 5],
      B1: [4, 0, 5],
      C1: [4, 3, 5],
      D1: [0, 3, 5],
      M: [4, 0, 2.5],
      N: [8, 0, 5],
    };
    for (const competing of [false, true]) {
      const durations: number[] = [];
      let mostQueries = 0;
      for (let frame = 0; frame < 24; frame++) {
        const camera = new THREE.PerspectiveCamera(40, 1440 / 900, 0.1, 1000);
        const angle = ((30 + frame * 3) * Math.PI) / 180;
        camera.up.set(0, 0, 1);
        camera.position.set(4 + 15 * Math.cos(angle), 1.5 - 15 * Math.sin(angle), 10);
        camera.lookAt(4, 1.5, 2.5);
        camera.updateMatrixWorld();
        const pick = pickerFor(camera, 1440, 900, points, [points.A, points.N], competing);
        let queries = 0;
        const start = performance.now();
        const result = findPracticeSpot(project(points.A, camera, 1440, 900), project(points.N, camera, 1440, 900), 1440, 900, (at) => {
          queries++;
          const hit = pick(at, 'touch');
          return hit?.kind === 'segment' && hit.segmentId === 'AM';
        });
        durations.push(performance.now() - start);
        mostQueries = Math.max(mostQueries, queries);
        expect(queries).toBeLessThanOrEqual(257);
        if (competing) expect(result).toBeNull();
        else if (result) expect(pick(result, 'touch')).toMatchObject({ kind: 'segment', segmentId: 'AM' });
      }
      durations.sort((a, b) => a - b);
      console.info(
        'practice marker real-mesh timing',
        JSON.stringify({
          competing,
          frames: durations.length,
          medianMs: durations[12],
          p95Ms: durations[22],
          maxMs: durations[23],
          mostQueries,
        }),
      );
    }
  });
});
