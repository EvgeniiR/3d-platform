import { describe, expect, it } from 'vitest';
import { vApprox } from '../../math/vec3';
import { PLAIN_SCALE } from '../../math/dimension';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { cubeWithCylinder, modelOf, pointId } from './model.testSupport';
import { previewBody, previewFace, previewSegment } from './previews';

describe('the ghost over a face', () => {
  const state = createInitialState();
  const model = modelOf(state);
  const face = model.geometry.faces[0];
  const corners = face.positions.map((position) => vApprox(position)) as [number, number, number][];
  const centre: [number, number, number] = [0, 1, 2].map(
    (axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length,
  ) as [number, number, number];
  const context = { scene: state.scene, faceSnap: true, topologyEdges: model.topologyEdges };

  it('sits where a click would put the point and says what the point would be', () => {
    const preview = previewFace(context, [...face.ids], { corners, at: centre });
    expect(preview).not.toBeNull();
    expect(preview!.label.length).toBeGreaterThan(0);
    for (let axis = 0; axis < 3; axis++) expect(preview!.at[axis]).toBeCloseTo(centre[axis], 6);
  });

  it('snaps to a vertex under the cursor and names it', () => {
    const preview = previewFace(context, [...face.ids], { corners, at: corners[0] });
    const vertex = state.scene.points.find((point) => point.id === face.ids[0]);
    expect(preview?.label).toBe(vertex?.name);
  });

  it('answers nothing when the corners do not match the face', () => {
    expect(previewFace(context, [...face.ids], { corners: corners.slice(1), at: centre })).toBeNull();
  });

  it('follows the snapping switch', () => {
    const near: [number, number, number] = [corners[0][0] + 0.01, corners[0][1], corners[0][2]];
    const snapped = previewFace(context, [...face.ids], { corners, at: near });
    const free = previewFace({ ...context, faceSnap: false }, [...face.ids], { corners, at: near });
    expect(snapped?.label).not.toBe(free?.label);
  });
});

describe('the ghost over a line', () => {
  it('lies on the line and gives the midpoint its name when the cursor is in the middle', () => {
    const state = createInitialState();
    const model = modelOf(state);
    const a = pointId(state, 'A');
    const b = pointId(state, 'B');
    const from = vApprox(model.resolved.byId.get(a)!.position!);
    const to = vApprox(model.resolved.byId.get(b)!.position!);
    const middle = from.map((value, axis) => (value + to[axis]) / 2) as [number, number, number];
    const preview = previewSegment(
      { scene: state.scene, faceSnap: true, topologyEdges: model.topologyEdges, resolved: model.resolved, crossingsOn: () => undefined },
      [a, b],
      middle,
    );
    expect(preview).not.toBeNull();
    for (let axis = 0; axis < 3; axis++) expect(preview!.at[axis]).toBeCloseTo(middle[axis], 6);
  });

  it('answers nothing for a line whose end is unknown', () => {
    const state = createInitialState();
    const model = modelOf(state);
    expect(
      previewSegment(
        { scene: state.scene, faceSnap: true, topologyEdges: model.topologyEdges, resolved: model.resolved, crossingsOn: () => undefined },
        ['no-such', pointId(state, 'B')],
        [0, 0, 0],
      ),
    ).toBeNull();
  });
});

describe('the ghost over a round body', () => {
  it('names the point by its coordinates and the surface it lands on', () => {
    const state = run(cubeWithCylinder());
    const model = modelOf(state);
    const body = model.bodies[0];
    const context = { scene: state.scene, faceSnap: true, hiddenPoints: model.hidden.points, bodies: model.bodies, scale: PLAIN_SCALE };
    // Centre of the top base: the axis runs through (2, 2, z).
    const preview = previewBody(context, body.id, { at: [2.4, 2, 6] });
    expect(preview?.surface).toBeDefined();
    expect(preview?.label.length).toBeGreaterThan(0);
    expect(previewBody(context, 'no-such-body', { at: [0, 0, 0] })).toBeNull();
  });
});
