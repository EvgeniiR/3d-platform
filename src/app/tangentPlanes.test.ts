import { describe, expect, it } from 'vitest';
import { radAdd, radEq, radFromInt, radIsZero, radMul } from '../math/rad';
import { computeFigure } from '../model/figure';
import { describePlane } from '../model/sceneWording';
import { sectionPlaneRef } from '../model/sceneObjects';
import { buildTangentCues } from './workspaceView/cues';
import { v3int, vCross, vDot, vSub, type V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { sectionBasePlane } from '../model/sections';
import { SPACE_TARGET } from '../model/types';
import { objectContext, run } from '../test/storeHarness';
import { multiObjectActions } from './multiObjectActions';
import { objectActions } from './objectActions';
import { createInitialState, type Action, type AppState } from './store';

type NewBody = Extract<Action, { type: 'add-body' }>['body'];

type Spot = [string, string, string];

/** An empty scene with the named points typed in and one round solid on O (and T). */
function solid(kind: 'cylinder' | 'cone' | 'sphere', radius: string, points: Record<string, Spot>): AppState {
  let state = run(createInitialState(), { type: 'set-template', id: 'empty' });
  for (const [name, [x, y, z]] of Object.entries(points)) {
    state = run(state, { type: 'add-derived-point', def: { kind: 'coords', x, y, z }, name });
  }
  const id = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
  const body: NewBody =
    kind === 'sphere'
      ? { kind, center: id('O'), radius: { kind: 'expr', value: radius } }
      : kind === 'cylinder'
        ? { kind, base: id('O'), top: id('T'), radius: { kind: 'expr', value: radius } }
        : { kind, base: id('O'), apex: id('T'), radius: { kind: 'expr', value: radius } };
  return run(state, { type: 'add-body', body });
}

const actionOf = (state: AppState, name: string) => {
  const point = state.scene.points.find((candidate) => candidate.name === name)!;
  return objectActions(objectContext(state), { kind: 'point', id: point.id }).find((action) => action.id === 'tangent-plane');
};

/** The plane the action builds, resolved exactly. */
function built(state: AppState, name: string) {
  const action = actionOf(state, name);
  if (action?.effect.kind !== 'dispatch') throw new Error('a dispatch is expected');
  const after = run(state, ...(action.effect.actions as never[]));
  const section = after.scene.sections.find((candidate) => candidate.target === SPACE_TARGET)!;
  const plane = sectionBasePlane(after.scene, resolveScene(after.scene), section);
  if (typeof plane === 'string') throw new Error(plane);
  return { after, plane };
}

const parallel = (one: V3, other: V3): boolean => {
  const cross = vCross(one, other);
  return radIsZero(cross.x) && radIsZero(cross.y) && radIsZero(cross.z);
};

describe('the tangent plane of a sphere', () => {
  const state = solid('sphere', '5', { O: ['0', '0', '0'], P: ['3', '4', '0'], Q: ['1', '1', '1'] });

  it('is perpendicular to the radius at a point of the sphere, and passes through it', () => {
    const { plane } = built(state, 'P');
    expect(parallel(plane.normal, v3int(3, 4, 0))).toBe(true);
    expect(radIsZero(vDot(plane.normal, vSub(v3int(3, 4, 0), plane.point)))).toBe(true);
  });

  it('is offered at the centre only as a refusal in words, and not at all away from the sphere', () => {
    const centre = actionOf(state, 'O');
    expect(centre?.disabled).toBe(true);
    expect(centre?.hint).toMatch(/Центр шара/);
    expect(actionOf(state, 'Q')).toBeUndefined();
  });
});

describe('the tangent plane of a cylinder and a cone', () => {
  const cylinderPoints: [number, number][] = [
    [3, 4],
    [4, 3],
    [5, 0],
    [0, 5],
    [-3, 4],
    [-4, -3],
  ];
  const heights = [1, 2, 5];

  it('has the radial normal at every sampled point of the cylinder, and passes through it', () => {
    const points: Record<string, Spot> = { O: ['0', '0', '0'], T: ['0', '0', '6'] };
    cylinderPoints.forEach(([x, y], index) =>
      heights.forEach((z, level) => (points[`P${index}_${level}`] = [String(x), String(y), String(z)])),
    );
    const state = solid('cylinder', '5', points);
    cylinderPoints.forEach(([x, y], index) =>
      heights.forEach((z, level) => {
        const { plane } = built(state, `P${index}_${level}`);
        expect(parallel(plane.normal, v3int(x, y, 0)), `${x}, ${y}, ${z}`).toBe(true);
        expect(radIsZero(vDot(plane.normal, vSub(v3int(x, y, z), plane.point))), `${x}, ${y}, ${z}`).toBe(true);
      }),
    );
  });

  it('follows the gradient of the cone at every sampled point of its lateral surface', () => {
    // Radius 4, height 4: at the height z the circle has radius 4 − z, and the cone is x² + y² = (4 − z)².
    const spots: [number, number, number][] = [];
    for (const z of [1, 2, 3])
      for (const [x, y] of [
        [4 - z, 0],
        [0, 4 - z],
        [z - 4, 0],
        [0, z - 4],
      ])
        spots.push([x, y, z]);
    const points: Record<string, Spot> = { O: ['0', '0', '0'], T: ['0', '0', '4'] };
    spots.forEach(([x, y, z], index) => (points[`P${index}`] = [String(x), String(y), String(z)]));
    const state = solid('cone', '4', points);
    spots.forEach(([x, y, z], index) => {
      const { plane } = built(state, `P${index}`);
      expect(parallel(plane.normal, v3int(x, y, 4 - z)), `${x}, ${y}, ${z}`).toBe(true);
      expect(radIsZero(vDot(plane.normal, vSub(v3int(x, y, z), plane.point))), `${x}, ${y}, ${z}`).toBe(true);
    });
  });

  it('is refused in words on a base, at the apex and on the axis, and absent off the surface', () => {
    const cylinder = solid('cylinder', '5', {
      O: ['0', '0', '0'],
      T: ['0', '0', '6'],
      B: ['3', '4', '0'],
      A: ['0', '0', '3'],
      N: ['1', '1', '1'],
    });
    expect(actionOf(cylinder, 'B')?.hint).toMatch(/основании/);
    expect(actionOf(cylinder, 'A')?.hint).toMatch(/оси/);
    expect(actionOf(cylinder, 'N')).toBeUndefined();
    const cone = solid('cone', '3', { O: ['0', '0', '0'], T: ['0', '0', '4'], B: ['1', '1', '0'], N: ['1', '1', '1'] });
    expect(actionOf(cone, 'T')?.hint).toMatch(/Вершина/);
    expect(actionOf(cone, 'B')?.hint).toMatch(/основании/);
    expect(actionOf(cone, 'N')).toBeUndefined();
  });

  it('is built once: the same plane again is said to stand', () => {
    const state = solid('cylinder', '5', { O: ['0', '0', '0'], T: ['0', '0', '6'], L: ['3', '4', '2'] });
    const { after } = built(state, 'L');
    expect(actionOf(after, 'L')?.disabled).toBe(true);
    expect(actionOf(after, 'L')?.hint).toBe('Такая плоскость уже построена.');
  });
});

describe('the tangent plane is worded alike and shows where it touches', () => {
  const sphere = solid('sphere', '5', { O: ['0', '0', '0'], P: ['3', '4', '0'] });
  const cylinder = solid('cylinder', '5', { O: ['0', '0', '0'], T: ['0', '0', '6'], P: ['3', '4', '2'] });
  const cone = solid('cone', '4', { O: ['0', '0', '0'], T: ['0', '0', '4'], P: ['2', '0', '2'] });

  it('says "через P касательно к …" for a sphere, a cylinder and a cone', () => {
    const expected: [AppState, string][] = [
      [sphere, 'через P касательно к шару'],
      [cylinder, 'через P касательно к цилиндру'],
      [cone, 'через P касательно к конусу'],
    ];
    for (const [state, phrase] of expected) {
      const { after } = built(state, 'P');
      const section = after.scene.sections.find((candidate) => candidate.target === SPACE_TARGET)!;
      expect(describePlane(after.scene, sectionPlaneRef(section), 'phrase')).toBe(phrase);
    }
  });

  const cuesOf = (state: AppState) => {
    const { after } = built(state, 'P');
    return buildTangentCues(after.scene, computeFigure(after.scene, resolveScene(after.scene)), new Set());
  };
  const segmentOf = (state: AppState) => {
    const found = cuesOf(state).find((cue) => cue.kind === 'segment');
    if (found?.kind !== 'segment') throw new Error('a segment is expected');
    return found;
  };

  it('draws the radius of a sphere and the generator of a cylinder to the contact, and the contact point', () => {
    const radius = segmentOf(sphere);
    expect([radius.from, radius.to]).toEqual([v3int(0, 0, 0), v3int(3, 4, 0)]);
    const generator = segmentOf(cylinder);
    expect([generator.from, generator.to]).toEqual([v3int(3, 4, 0), v3int(3, 4, 6)]);
    for (const state of [sphere, cylinder, cone]) expect(cuesOf(state).filter((cue) => cue.kind === 'point')).toHaveLength(1);
  });

  it("draws a cone's generator from the apex through the contact to the base circle, at every sampled point", () => {
    const spots: [number, number, number][] = [];
    for (const z of [1, 2, 3])
      for (const [x, y] of [
        [4 - z, 0],
        [0, 4 - z],
        [z - 4, 0],
        [0, z - 4],
      ])
        spots.push([x, y, z]);
    const points: Record<string, Spot> = { O: ['0', '0', '0'], T: ['0', '0', '4'] };
    spots.forEach(([x, y, z], index) => (points[`P${index}`] = [String(x), String(y), String(z)]));
    const state = solid('cone', '4', points);
    spots.forEach(([x, y, z], index) => {
      const { after } = built(state, `P${index}`);
      const cues = buildTangentCues(after.scene, computeFigure(after.scene, resolveScene(after.scene)), new Set());
      const generator = cues.find((cue) => cue.kind === 'segment');
      if (generator?.kind !== 'segment') throw new Error('a segment is expected');
      expect(generator.from, `${x}, ${y}, ${z}`).toEqual(v3int(0, 0, 4));
      // The far end is on the base circle of radius 4, and the contact lies on the segment.
      expect(radIsZero(generator.to.z)).toBe(true);
      expect(radEq(radAdd(radMul(generator.to.x, generator.to.x), radMul(generator.to.y, generator.to.y)), radFromInt(16))).toBe(true);
      const along = vCross(vSub(v3int(x, y, z), generator.from), vSub(generator.to, generator.from));
      expect(radIsZero(along.x) && radIsZero(along.y) && radIsZero(along.z)).toBe(true);
    });
  });

  it('draws nothing for a plane the teacher hid', () => {
    const { after } = built(cone, 'P');
    const section = after.scene.sections.find((candidate) => candidate.target === SPACE_TARGET)!;
    expect(buildTangentCues(after.scene, computeFigure(after.scene, resolveScene(after.scene)), new Set([section.id]))).toEqual([]);
  });
});

describe('the tangent plane that starts from the body', () => {
  const bodyOf = (state: AppState) => state.scene.bodies[0];
  const startOf = (state: AppState) =>
    objectActions(objectContext(state), { kind: 'body', id: bodyOf(state).id }).find((action) => action.id === 'tangent-plane-at');
  const press = (state: AppState, at: [number, number, number]) =>
    run(state, { type: 'add-tangent-plane-at', bodyId: bodyOf(state).id, hit: { kind: 'body', id: bodyOf(state).id, at } });

  it('is offered by every solid it is defined on, as a request that a press on the surface answers', () => {
    const solids = [
      solid('sphere', '5', { O: ['0', '0', '0'] }),
      solid('cylinder', '5', { O: ['0', '0', '0'], T: ['0', '0', '6'] }),
      solid('cone', '5', { O: ['0', '0', '0'], T: ['0', '0', '6'] }),
    ];
    for (const state of solids) {
      const start = startOf(state);
      expect(start?.effect.kind).toBe('collect');
      if (start?.effect.kind === 'collect') expect(start.effect.request.placesPoint).toBe(true);
    }
  });

  it('places the point and builds the plane through it perpendicular to the radius, wherever the press lands on a sphere', () => {
    const state = solid('sphere', '5', { O: ['0', '0', '0'] });
    let built = 0;
    for (let i = 0; i < 12; i += 1) {
      for (let j = 1; j < 6; j += 1) {
        const longitude = (i / 12) * 2 * Math.PI;
        const latitude = (j / 6) * Math.PI;
        const at: [number, number, number] = [
          5 * Math.cos(longitude) * Math.sin(latitude),
          5 * Math.sin(longitude) * Math.sin(latitude),
          5 * Math.cos(latitude),
        ];
        const after = press(state, at);
        const section = after.scene.sections.find((candidate) => candidate.target === SPACE_TARGET);
        // One step builds both the point and the plane, or nothing at all.
        expect(after.scene.sections.length === 1, `${at}`).toBe(after.scene.points.length > state.scene.points.length);
        if (!section) continue;
        built += 1;
        const plane = sectionBasePlane(after.scene, resolveScene(after.scene), section);
        if (typeof plane === 'string') throw new Error(plane);
        const radial = vSub(plane.point, v3int(0, 0, 0));
        expect(parallel(plane.normal, radial)).toBe(true);
      }
    }
    expect(built).toBeGreaterThan(30);
  });

  it('builds nothing where the plane is not defined: a press on a base leaves the scene as it was, with the reason', () => {
    const state = solid('cylinder', '5', { O: ['0', '0', '0'], T: ['0', '0', '6'] });
    const after = press(state, [1, 1, 0]);
    expect(after.scene.points).toEqual(state.scene.points);
    expect(after.scene.sections).toEqual(state.scene.sections);
    expect(after.message?.text).toMatch(/основании|точно/);
  });

  it('with a body and a point is the plane at that point, refused in words when the point is not on the surface', () => {
    const state = solid('sphere', '5', { O: ['0', '0', '0'], P: ['3', '4', '0'], Q: ['1', '1', '1'] });
    const id = (name: string) => state.scene.points.find((point) => point.name === name)!.id;
    const pair = (name: string) =>
      multiObjectActions(objectContext(state), [
        { kind: 'body', id: bodyOf(state).id },
        { kind: 'point', id: id(name) },
      ]).find((action) => action.id === 'tangent-plane-at');
    expect(pair('P')?.disabled).toBeFalsy();
    expect(pair('Q')?.disabled).toBe(true);
    expect(pair('Q')?.hint).toMatch(/не лежит/);
  });
});
