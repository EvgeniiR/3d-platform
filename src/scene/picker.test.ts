import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ANY_PICK, ScenePicker, hoverKey, type PickedHit } from './picker';
import type { RenderFigure } from './renderFigure';
import type { PickKind } from './view';

const WIDTH = 800;
const HEIGHT = 600;

/** A unit square face ABCD in the plane z = 0 seen from above and the side. */
const figure = {
  points: [
    { id: 'A', name: 'A', xyz: [0, 0, 0] },
    { id: 'B', name: 'B', xyz: [2, 0, 0] },
    { id: 'C', name: 'C', xyz: [2, 2, 0] },
    { id: 'D', name: 'D', xyz: [0, 2, 0] },
  ],
  segments: [{ id: 'AB', aId: 'A', bId: 'B', a: [0, 0, 0], b: [2, 0, 0], kind: 'drawn', color: 0 }],
  faces: [],
  circles: [{ id: 'c1', faceIds: [], center: [1, 1, 0], normal: [0, 0, 1], radius: 0.5, color: 0 }],
  sections: [],
  bodies: [],
} as unknown as RenderFigure;

function setup(options: { folded?: boolean; fill?: boolean; shell?: boolean; cut?: boolean; faceIds?: string[] } = {}) {
  const camera = new THREE.PerspectiveCamera(40, WIDTH / HEIGHT, 0.1, 100);
  camera.position.set(1, -4, 5);
  camera.lookAt(1, 1, 0);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  const element = { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) } as unknown as HTMLElement;
  const pickGroup = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
  face.position.set(1, 1, 0);
  face.userData = { kind: 'face', ids: ['A', 'B', 'C', 'D'], corners: [] };
  face.updateMatrixWorld();
  pickGroup.add(face);
  // The fill of a polyhedron on points lies behind the face, as an inner body does; a section's fill in front of it.
  const area = (userData: Record<string, unknown>, z: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    mesh.position.set(1, 1.5, z);
    mesh.userData = userData;
    mesh.updateMatrixWorld();
    pickGroup.add(mesh);
  };
  if (options.shell) area({ kind: 'polyhedron', id: 'oct', ...(options.faceIds ? { ids: options.faceIds } : {}) }, -1);
  if (options.cut) area({ kind: 'section', id: 'cut', area: true }, 0.5);
  const picker = new ScenePicker({
    element,
    pickGroup,
    figure: () => figure,
    fillShown: () => options.fill ?? true,
    unit: () => 1,
    view: () => camera,
    projection: () => 'perspective',
    eyePosition: () => camera.position,
    bodyOutlines: () => [],
    folded: () => options.folded ?? false,
  });
  picker.segmentSpans.push({ id: 'AB', a: [0, 0, 0], b: [2, 0, 0] });
  const screen = (x: number, y: number, z = 0) => {
    const projected = new THREE.Vector3(x, y, z).project(camera);
    return { clientX: ((projected.x + 1) / 2) * WIDTH, clientY: ((1 - projected.y) / 2) * HEIGHT, pointerType: 'mouse' };
  };
  return { picker, screen };
}

const ALL: readonly PickKind[] = ['point', 'segment', 'circle', 'face'];

describe('ScenePicker', () => {
  it('takes a point within the pick radius of its place on the screen, and none beyond it', () => {
    const { picker, screen } = setup();
    const at = screen(2, 2);
    expect(picker.pick({ ...at, clientX: at.clientX + 6 }, ALL)).toEqual({ kind: 'point', id: 'C' });
    expect(picker.pick({ ...at, clientX: at.clientX + 60, clientY: at.clientY - 60 }, ['point'])).toBeNull();
  });

  it('widens the zone of a point for a finger', () => {
    const { picker, screen } = setup();
    const at = { ...screen(2, 2), pointerType: 'touch' };
    expect(picker.pick({ ...at, clientX: at.clientX + 16 }, ['point'])).toEqual({ kind: 'point', id: 'C' });
    expect(picker.pick({ ...at, clientX: at.clientX + 16, pointerType: 'mouse' }, ['point'])).toBeNull();
  });

  it('takes a line on its drawn place, whatever lies under it', () => {
    const { picker, screen } = setup();
    const hit = picker.pick(screen(1, 0), ['segment', 'face']);
    expect(hit).toMatchObject({ kind: 'segment', segmentId: 'AB', pointIds: ['A', 'B'] });
  });

  it('takes a circle on its contour', () => {
    const { picker, screen } = setup();
    expect(picker.pick(screen(1.5, 1), ['circle'])).toMatchObject({ kind: 'circle', id: 'c1' });
  });

  it('takes a face by the ray, and no face once the surface fill is off', () => {
    expect(setup().picker.pick(setup().screen(1, 1.2), ['face'])).toMatchObject({ kind: 'face', pointIds: ['A', 'B', 'C', 'D'] });
    const off = setup({ fill: false });
    expect(off.picker.pick(off.screen(1, 1.2), ['face'])).toBeNull();
  });

  it('takes the fill of a polyhedron on points ahead of the face in front of it, and only while the fill is shown', () => {
    const on = setup({ shell: true });
    expect(on.picker.pick(on.screen(1, 1.2), ['polyhedron', 'face'])).toMatchObject({ kind: 'polyhedron', id: 'oct' });
    expect(on.picker.pick(on.screen(1, 1.2), ANY_PICK)).toMatchObject({ kind: 'polyhedron', id: 'oct' });
    // The modes that place points do not list it, so a point can still be put on the face over the inner body.
    expect(on.picker.pick(on.screen(1, 1.2), ['point', 'segment', 'circle', 'face', 'body'])).toMatchObject({ kind: 'face' });
    const off = setup({ shell: true, fill: false });
    expect(off.picker.pick(off.screen(1, 1.2), ['polyhedron'])).toBeNull();
    expect(off.picker.pick(off.screen(1, 1.2), ANY_PICK)).toBeNull();
  });

  it('selects an inner face ahead of the translucent figure throughout its interior and retains whole-body captures', () => {
    const ids = ['P', 'Q', 'R', 'T'];
    const on = setup({ shell: true, faceIds: ids });
    for (const x of [0.4, 0.8, 1.2, 1.6])
      for (const y of [0.6, 1, 1.4, 1.8]) {
        expect(on.picker.pick(on.screen(x, y), ['polyhedron-face', 'polyhedron', 'face'])).toMatchObject({
          kind: 'polyhedron-face',
          polyhedronId: 'oct',
          pointIds: ids,
        });
        expect(on.picker.pick(on.screen(x, y), ['polyhedron', 'face'])).toMatchObject({ kind: 'polyhedron', id: 'oct' });
      }
    const off = setup({ shell: true, faceIds: ids, fill: false });
    expect(off.picker.pick(off.screen(1, 1.2), ANY_PICK)).toBeNull();
    const hidden = setup();
    expect(hidden.picker.pick(hidden.screen(1, 1.2), ['polyhedron-face', 'face'])).toMatchObject({ kind: 'face' });
  });

  it('lets a section fill in front of it win, and a line over it stay a line', () => {
    const { picker, screen } = setup({ shell: true, cut: true });
    expect(picker.pick(screen(1, 1.2), ANY_PICK)).toMatchObject({ kind: 'section', id: 'cut' });
    expect(setup({ shell: true }).picker.pick(setup({ shell: true }).screen(1, 0), ANY_PICK)).toMatchObject({ kind: 'segment' });
  });

  it('hits nothing while the figure is unfolded', () => {
    const { picker, screen } = setup({ folded: true });
    expect(picker.pick(screen(2, 2), ALL)).toBeNull();
  });
});

describe('hoverKey', () => {
  const at: [number, number, number] = [0, 0, 0];

  it('names the object a hit lights', () => {
    const segment: PickedHit = { kind: 'segment', pointIds: ['A', 'B'], segmentId: 'AB', segmentKind: 'drawn', at };
    expect(hoverKey(segment, null)).toEqual({ kind: 'segment', id: 'AB' });
    expect(hoverKey({ kind: 'circle', id: 'c1', at }, null)).toEqual({ kind: 'circle', id: 'c1' });
    expect(hoverKey({ kind: 'point', id: 'A' }, null)).toEqual({ kind: 'point', id: 'A' });
    expect(hoverKey({ kind: 'polyhedron', id: 'oct', at }, null)).toEqual({ kind: 'polyhedron', id: 'oct' });
  });

  it('names a face by its vertices in any order', () => {
    const a = hoverKey({ kind: 'face', pointIds: ['B', 'A', 'C'], corners: [], at }, null);
    const b = hoverKey({ kind: 'face', pointIds: ['A', 'C', 'B'], corners: [], at }, null);
    expect(a).toEqual(b);
  });

  it('lights a round body only where a press would take a part of its surface', () => {
    const body: PickedHit = { kind: 'body', id: 'b', at };
    expect(hoverKey(body, null)).toBeNull();
    expect(hoverKey(body, { at, label: '', surface: 'side' })).toEqual({ kind: 'body', id: 'b', surface: 'side' });
  });
});
