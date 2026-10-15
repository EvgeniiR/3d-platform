import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../../math/dimension';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { buildDragConstraints } from './dragConstraints';
import { edgeLengthLabel, faceCorners, segmentBetween } from './lookups';
import { modelOf, pointId } from './model.testSupport';

describe('lookups in the resolved scene', () => {
  const state = createInitialState();
  const { resolved, geometry } = modelOf(state);

  it('gives the corners of a face in the order asked, and nothing for an unknown vertex', () => {
    const face = geometry.faces[0];
    expect(faceCorners(resolved, face.ids)).toHaveLength(face.ids.length);
    expect(faceCorners(resolved, [...face.ids, 'no-such'])).toBeNull();
  });

  it('writes the length of an edge in the short exact form', () => {
    expect(edgeLengthLabel(resolved, PLAIN_SCALE, pointId(state, 'A'), pointId(state, 'B'))).toBe('4');
    expect(edgeLengthLabel(resolved, PLAIN_SCALE, pointId(state, 'A'), pointId(state, 'C'))).toBe('4√2');
    expect(edgeLengthLabel(resolved, PLAIN_SCALE, pointId(state, 'A'), 'no-such')).toBeNull();
  });

  it('finds a drawn segment by its ends in either order', () => {
    const a = pointId(state, 'A');
    const c1 = pointId(state, 'C1');
    const drawn = run(state, { type: 'add-segment', a, b: c1 });
    const found = segmentBetween(drawn.scene.segments, [c1, a]);
    expect(found?.id).toBe(drawn.scene.segments[0].id);
    expect(segmentBetween(drawn.scene.segments, [a, pointId(state, 'B')])).toBeUndefined();
  });
});

describe('what a drag may move', () => {
  const state = createInitialState();
  const a = pointId(state, 'A');
  const b = pointId(state, 'B');
  const c1 = pointId(state, 'C1');
  const lastPoint = (source: typeof state) => source.scene.points[source.scene.points.length - 1].id;

  it('lets a vertex go anywhere and gives a point on an edge only that edge', () => {
    const onEdge = run(state, { type: 'add-derived-point', def: { kind: 'on-line', a, b, t: '1/3' } as never });
    expect(onEdge.scene.points).toHaveLength(state.scene.points.length + 1);
    const map = buildDragConstraints(onEdge.scene, modelOf(onEdge).resolved);
    expect(map.get(a)?.kind).toBe('space');
    expect(map.get(lastPoint(onEdge))?.kind).toBe('line');
  });

  it('leaves out a point that other points determine', () => {
    const withMid = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a, b: c1 } });
    const map = buildDragConstraints(withMid.scene, modelOf(withMid).resolved);
    expect(map.has(lastPoint(withMid))).toBe(false);
    expect(map.size).toBe(state.scene.points.length);
  });

  it('keeps a point of a face in the plane of the face', () => {
    const face = modelOf(state).geometry.faces[0];
    const onFace = run(state, {
      type: 'add-derived-point',
      def: { kind: 'on-face', refs: [...face.ids], u: '1/4', v: '1/4' } as never,
    });
    expect(onFace.scene.points).toHaveLength(state.scene.points.length + 1);
    expect(buildDragConstraints(onFace.scene, modelOf(onFace).resolved).get(lastPoint(onFace))?.kind).toBe('plane');
  });
});
