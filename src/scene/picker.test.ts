import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { NO_CONTAINMENT, bodyKey, polyhedronKey, FIGURE_KEY } from '../geometry/containment';
import { ANY_PICK, ScenePicker, hoverKey, type PickedHit } from './picker';
import { axisExtents, axisPickSpans } from './axes';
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
  polyhedra: [],
  bodies: [],
  containment: NO_CONTAINMENT,
} as unknown as RenderFigure;

function setup(
  options: {
    folded?: boolean;
    fill?: boolean;
    shell?: boolean;
    cut?: boolean;
    /** The area of a plane's window in front of the face, and whether the figure holds a polyhedron's faces. */
    window?: 'alone' | 'beside';
    faceIds?: string[];
    /** A round body's surface at this depth: in front of the face (z > 0) or behind it. */
    body?: number;
    containers?: Record<string, string[]>;
  } = {},
) {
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
  if (options.body !== undefined) area({ kind: 'body', id: 'ball' }, options.body);
  if (options.cut) area({ kind: 'section', id: 'cut', area: true }, 0.5);
  if (options.window) area({ kind: 'section', id: 'plane', area: true, window: true }, 0.5);
  const picker = new ScenePicker({
    element,
    pickGroup,
    figure: () => ({
      ...figure,
      ...(options.window === 'beside' ? { faces: [{ ids: ['A', 'B', 'C', 'D'] }] as unknown as RenderFigure['faces'] } : {}),
      containment: { containers: options.containers ?? {}, tolerance: 1e-7 },
    }),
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

  describe('with the window of a plane in space', () => {
    it('lets the window cover the surface in a scene without a figure, as before', () => {
      const { picker, screen } = setup({ window: 'alone' });
      expect(picker.pick(screen(1, 1.2), ['face', 'section'])).toMatchObject({ kind: 'section', id: 'plane' });
    });

    it('leaves the area of a body to a press, and takes the press on its fill where no body is under it', () => {
      const { picker, screen } = setup({ window: 'beside' });
      // Over a body the selecting tool reaches a window by its side alone, so the face under it takes the press.
      expect(picker.pick(screen(1, 1.2), ['face', 'section'])).toMatchObject({ kind: 'face' });
      expect(picker.pick(screen(1, 1.2), ['face', 'section', 'window'])).toMatchObject({ kind: 'face' });
      // Off the face, a point-placing tool and the selecting tool alike find the window.
      expect(picker.pick(screen(1, 2.8, 0.5), ['section', 'window'])).toMatchObject({ kind: 'section', id: 'plane' });
      expect(picker.pick(screen(1, 2.8, 0.5), ['section'])).toMatchObject({ kind: 'section', id: 'plane' });
    });
  });

  describe('with one body inside another', () => {
    const ball = bodyKey('ball');
    const kinds: readonly PickKind[] = ['face', 'body'];

    it('gives the press to the body inside, whichever of the two the ray meets first', () => {
      // The ball lies behind the face by depth, and it is drawn over it, as it stands in the figure.
      const inside = setup({ body: -0.5, containers: { [ball]: [FIGURE_KEY] } });
      expect(inside.picker.pick(inside.screen(1, 1.2), kinds)).toMatchObject({ kind: 'body', id: 'ball' });
      // The ball is nearer than the face, but the figure stands in it: the face is what is drawn on top.
      const around = setup({ body: 0.5, containers: { [FIGURE_KEY]: [ball] } });
      expect(around.picker.pick(around.screen(1, 1.2), kinds)).toMatchObject({ kind: 'face' });
    });

    it('keeps the nearest when neither contains the other, and when they contain each other', () => {
      const apart = setup({ body: -0.5 });
      expect(apart.picker.pick(apart.screen(1, 1.2), kinds)).toMatchObject({ kind: 'face' });
      const identical = setup({ body: -0.5, containers: { [ball]: [FIGURE_KEY], [FIGURE_KEY]: [ball] } });
      expect(identical.picker.pick(identical.screen(1, 1.2), kinds)).toMatchObject({ kind: 'face' });
    });

    it('takes a polyhedron on points inside the ball ahead of the ball, and the ball ahead of the face', () => {
      const shellInBall = setup({ shell: true, body: 0.5, containers: { [polyhedronKey('oct')]: [ball] } });
      expect(shellInBall.picker.pick(shellInBall.screen(1, 1.2), ['polyhedron', 'body', 'face'])).toMatchObject({
        kind: 'polyhedron',
        id: 'oct',
      });
      const ballInShell = setup({ shell: true, body: 0.5, containers: { [ball]: [polyhedronKey('oct')] } });
      expect(ballInShell.picker.pick(ballInShell.screen(1, 1.2), ['polyhedron', 'body', 'face'])).toMatchObject({
        kind: 'body',
        id: 'ball',
      });
    });
  });

  it('hits nothing while the figure is unfolded', () => {
    const { picker, screen } = setup({ folded: true });
    expect(picker.pick(screen(2, 2), ALL)).toBeNull();
  });
});

describe('an axis of the coordinate frame', () => {
  const frame = { min: [0, 0, 0], max: [2, 2, 0], centre: [1, 1, 0], radius: 3, unit: 1 } as const;
  const shown = () => axisPickSpans(axisExtents({ ...frame, min: [...frame.min], max: [...frame.max], centre: [...frame.centre] }), true);

  it('is taken on its drawn line while the axes are shown, with the place on it', () => {
    const { picker, screen } = setup();
    picker.axisSpans = shown();
    const hit = picker.pick(screen(0, 1.5), ['point', 'segment', 'axis']);
    expect(hit?.kind).toBe('axis');
    if (hit?.kind !== 'axis') return;
    expect(hit.axis).toBe('y');
    expect(hit.at[0]).toBeCloseTo(0, 6);
    expect(hit.at[1]).toBeGreaterThan(1.3);
  });

  it('is no active area once the axes are hidden', () => {
    const { picker, screen } = setup();
    picker.axisSpans = axisPickSpans(axisExtents({ ...frame, min: [...frame.min], max: [...frame.max], centre: [...frame.centre] }), false);
    expect(picker.pick(screen(0, 1.5), ['point', 'segment', 'axis'])).toBeNull();
  });

  it('yields to a drawn segment lying along it, and to a point', () => {
    const { picker, screen } = setup();
    picker.axisSpans = shown();
    expect(picker.pick(screen(1, 0), ['point', 'segment', 'axis'])?.kind).toBe('segment');
    expect(picker.pick(screen(2, 0), ['point', 'segment', 'axis'])).toEqual({ kind: 'point', id: 'B' });
    // The same spot with segments not asked for is the axis: it is another kind of target.
    expect(picker.pick(screen(1, 0), ['axis'])?.kind).toBe('axis');
  });

  it('is only caught where the tool asks for it', () => {
    const { picker, screen } = setup();
    picker.axisSpans = shown();
    expect(picker.pick(screen(0, 1.5), ['point', 'segment'])).toBeNull();
  });

  it('is among the things a press can hit at all, right after the lines', () => {
    expect(ANY_PICK.indexOf('axis')).toBe(ANY_PICK.indexOf('segment') + 1);
  });
});

describe('hoverKey', () => {
  const at: [number, number, number] = [0, 0, 0];

  it('names the object a hit lights', () => {
    const segment: PickedHit = { kind: 'segment', pointIds: ['A', 'B'], segmentId: 'AB', segmentKind: 'drawn', at };
    expect(hoverKey(segment, null)).toEqual({ kind: 'segment', id: 'AB' });
    expect(hoverKey({ kind: 'circle', id: 'c1', at }, null)).toEqual({ kind: 'circle', id: 'c1' });
    expect(hoverKey({ kind: 'point', id: 'A' }, null)).toEqual({ kind: 'point', id: 'A' });
    expect(hoverKey({ kind: 'axis', axis: 'x', at }, null)).toEqual({ kind: 'axis', axis: 'x' });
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

describe('the grid of a scene without a figure', () => {
  const ORDER: readonly PickKind[] = ['point', 'segment', 'axis', 'circle', 'face', 'body', 'grid'];

  it('takes a press on the plane z = 0 inside the grid, at the place of the press', () => {
    const { picker, screen } = setup();
    picker.gridHalf = { x: 6, y: 6 };
    for (const [x, y] of [
      [-1, 3],
      [3, 3],
      [-2.5, -1.5],
      [4, 0.5],
    ]) {
      const hit = picker.pick(screen(x, y), ORDER);
      expect(hit?.kind, `${x}, ${y}`).toBe('grid');
      if (hit?.kind !== 'grid') continue;
      expect(hit.at[0]).toBeCloseTo(x, 6);
      expect(hit.at[1]).toBeCloseTo(y, 6);
      expect(hit.at[2]).toBe(0);
    }
  });

  it('is the last target: a point, a line, a circle and a face keep their presses', () => {
    const { picker, screen } = setup();
    picker.gridHalf = { x: 6, y: 6 };
    expect(picker.pick(screen(2, 2), ORDER)).toMatchObject({ kind: 'point', id: 'C' });
    expect(picker.pick(screen(1, 0), ORDER)).toMatchObject({ kind: 'segment' });
    expect(picker.pick(screen(1.5, 1), ORDER)).toMatchObject({ kind: 'circle' });
    expect(picker.pick(screen(1, 1.2), ORDER)).toMatchObject({ kind: 'face' });
  });

  it('is no target beyond the drawn grid, while hidden, or for a tool that did not ask for it', () => {
    const { picker, screen } = setup();
    picker.gridHalf = { x: 6, y: 6 };
    expect(picker.pick(screen(9, 3), ORDER)).toBeNull();
    expect(picker.pick(screen(3, 3), ANY_PICK)).toBeNull();
    picker.gridHalf = null;
    expect(picker.pick(screen(3, 3), ORDER)).toBeNull();
  });
});

describe('planes in space crossing at a shallow angle', () => {
  type V = [number, number, number];
  const tilt = (degrees: number) => (degrees * Math.PI) / 180;

  /** Two square windows meeting along the x axis at `degrees`, seen from the front and above, with the sides as thick pick strips. */
  function windows(degrees: number) {
    const camera = new THREE.PerspectiveCamera(40, WIDTH / HEIGHT, 0.1, 100);
    camera.position.set(0.5, -9, 4);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    const element = { getBoundingClientRect: () => ({ left: 0, top: 0, width: WIDTH, height: HEIGHT }) } as unknown as HTMLElement;
    const pickGroup = new THREE.Group();
    const areas: THREE.Mesh[] = [];
    const spans: { id: string; a: V; b: V }[] = [];
    const at = (angle: number, x: number, y: number): V => [x, y * Math.cos(angle), y * Math.sin(angle)];
    for (const [id, angle] of [
      ['P', 0],
      ['Q', tilt(degrees)],
    ] as const) {
      const corners = [at(angle, -3, -3), at(angle, 3, -3), at(angle, 3, 3), at(angle, -3, 3)];
      const geometry = new THREE.BufferGeometry().setFromPoints([0, 1, 2, 0, 2, 3].map((index) => new THREE.Vector3(...corners[index])));
      const area = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
      area.userData = { kind: 'section', id, area: true, window: true };
      area.updateMatrixWorld();
      pickGroup.add(area);
      areas.push(area);
      corners.forEach((a, index) => {
        const b = corners[(index + 1) % 4];
        spans.push({ id, a, b });
        // The strip of the ray search, much wider than the line.
        const direction = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
        const strip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.12, direction.length(), 8, 1, true),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        strip.position.set(...a).addScaledVector(direction, 0.5);
        strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
        strip.userData = { kind: 'section', id, window: true, span: [a, b] };
        strip.updateMatrixWorld();
        pickGroup.add(strip);
      });
    }
    const picker = new ScenePicker({
      element,
      pickGroup,
      figure: () => ({ ...figure, points: [], segments: [], circles: [], containment: NO_CONTAINMENT }),
      fillShown: () => true,
      unit: () => 1,
      view: () => camera,
      projection: () => 'perspective',
      eyePosition: () => camera.position,
      bodyOutlines: () => [],
      folded: () => false,
    });
    const screen = (point: V) => {
      const projected = new THREE.Vector3(...point).project(camera);
      return { clientX: ((projected.x + 1) / 2) * WIDTH, clientY: ((1 - projected.y) / 2) * HEIGHT };
    };
    /** The window whose area the press meets first, by a ray of its own. */
    const nearestArea = (press: { clientX: number; clientY: number }): string | null => {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2((press.clientX / WIDTH) * 2 - 1, -(press.clientY / HEIGHT) * 2 + 1), camera);
      return (ray.intersectObjects(areas, false)[0]?.object.userData.id as string | undefined) ?? null;
    };
    const edgePixels = (press: { clientX: number; clientY: number }) =>
      Math.min(
        ...spans.map(({ a, b }) => {
          const from = screen(a);
          const to = screen(b);
          const dx = to.clientX - from.clientX;
          const dy = to.clientY - from.clientY;
          const share = Math.min(
            1,
            Math.max(0, ((press.clientX - from.clientX) * dx + (press.clientY - from.clientY) * dy) / (dx * dx + dy * dy)),
          );
          return Math.hypot(from.clientX + dx * share - press.clientX, from.clientY + dy * share - press.clientY);
        }),
      );
    return { picker, screen, nearestArea, edgePixels, at };
  }

  it('give the press to the area under it, nearest first, for a mouse and for a finger, wherever it lands off the drawn sides', () => {
    let checked = 0;
    for (const degrees of [4, 8, 15]) {
      const { picker, screen, nearestArea, edgePixels, at } = windows(degrees);
      for (const angle of [0, tilt(degrees)]) {
        for (let x = -2.8; x <= 2.8; x += 0.4) {
          for (let y = -2.8; y <= 2.8; y += 0.2) {
            const press = screen(at(angle, x, y));
            const expected = nearestArea(press);
            // On a drawn side the side may win: only the presses clear of every side are asked.
            if (expected === null || edgePixels(press) < 7) continue;
            for (const pointerType of ['mouse', 'touch']) {
              const hit = picker.pick({ ...press, pointerType }, ['point', 'section', 'window']);
              expect(
                hit,
                `windows at ${degrees}°, press at (${x.toFixed(1)}, ${y.toFixed(1)}) on the plane at ${angle}, ${pointerType}`,
              ).toMatchObject({
                kind: 'section',
                id: expected,
              });
            }
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('give the press to a side of a window only where that side is drawn', () => {
    const { picker, screen, at } = windows(8);
    // On the far side of Q, which lies over P's area: the press is on that line.
    const onSide = screen(at(tilt(8), 1.2, 3));
    expect(picker.pick({ ...onSide, pointerType: 'mouse' }, ['point', 'section', 'window'])).toMatchObject({ kind: 'section', id: 'Q' });
    // Ten pixels off the line, over the area of P: P takes it, for a finger too.
    for (const pointerType of ['mouse', 'touch']) {
      const off = { clientX: onSide.clientX, clientY: onSide.clientY + 12 };
      expect(picker.pick({ ...off, pointerType }, ['point', 'section', 'window'])).toMatchObject({ kind: 'section' });
    }
  });

  it('give a finger that missed every area the side nearest to it, within its reach', () => {
    const { picker, screen, at } = windows(8);
    const side = screen(at(0, 3, 0));
    const beside = { clientX: side.clientX + 14, clientY: side.clientY };
    expect(picker.pick({ ...beside, pointerType: 'mouse' }, ['point', 'section', 'window'])).toBeNull();
    expect(picker.pick({ ...beside, pointerType: 'touch' }, ['point', 'section', 'window'])).toMatchObject({ kind: 'section' });
  });

  it('keep a finger from reaching an axis across the area of a window, and let it reach the axis elsewhere', () => {
    const { picker, screen } = windows(8);
    picker.axisSpans = [{ id: 'x', a: [-4, 0, 0], b: [4, 0, 0] }];
    const kinds = ['point', 'axis', 'section', 'window'] as const;
    const on = screen([1, 0, 0]);
    // Like a real pointer event, whose coordinates are not own properties.
    class Press {
      constructor(
        private readonly x: number,
        private readonly y: number,
        readonly pointerType: string,
      ) {}
      get clientX(): number {
        return this.x;
      }
      get clientY(): number {
        return this.y;
      }
    }
    const press = (at: { clientX: number; clientY: number }, pixels: number, pointerType: string) =>
      new Press(at.clientX, at.clientY + pixels, pointerType);
    // On the axis, over the windows: the axis, for either pointer.
    for (const pointerType of ['mouse', 'touch']) expect(picker.pick(press(on, 3, pointerType), kinds)?.kind).toBe('axis');
    // Fifteen pixels off, still over the windows: beyond a mouse's reach, so the window under the press, for a finger too.
    for (const pointerType of ['mouse', 'touch']) expect(picker.pick(press(on, 15, pointerType), kinds)?.kind).toBe('section');
    // Past the windows' ends the finger's reach is the whole of its 20 pixels.
    const beyond = screen([3.8, 0, 0]);
    expect(picker.pick(press(beyond, 15, 'mouse'), kinds)).toBeNull();
    expect(picker.pick(press(beyond, 15, 'touch'), kinds)?.kind).toBe('axis');
  });
});
