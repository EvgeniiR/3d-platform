import { describe, expect, it } from 'vitest';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { cubeWithCylinder, modelOf, pointId } from './model.testSupport';
import { pointCoordinateLabel } from './renderFigure';
import { canonicalFaceKey } from '../../model/sceneObjects';
import { PLAIN_SCALE } from '../../math/dimension';

describe('the render model of a cube', () => {
  const state = createInitialState();
  const { figure } = modelOf(state);

  it('has every vertex once, six faces and the twelve edges as topological segments', () => {
    expect(figure.points).toHaveLength(8);
    expect(figure.faces).toHaveLength(6);
    expect(figure.segments.filter((segment) => segment.id.startsWith('topology-'))).toHaveLength(12);
    expect(figure.bodies).toHaveLength(0);
  });

  it('names points by their display names and carries drawable positions', () => {
    const names = figure.points.map((point) => point.name).sort();
    expect(names).toContain('C₁');
    for (const point of figure.points) expect(point.xyz.every(Number.isFinite)).toBe(true);
  });

  it('adds a drawn segment as its own entry and leaves an edge of the figure to the topology', () => {
    const a = pointId(state, 'A');
    const c1 = pointId(state, 'C1');
    const b = pointId(state, 'B');
    const drawn = run(state, { type: 'add-segment', a, b: c1 }, { type: 'add-segment', a, b });
    const segments = modelOf(drawn).figure.segments;
    expect(segments.filter((segment) => segment.kind === 'drawn')).toHaveLength(1);
    expect(segments).toHaveLength(13);
  });

  it('leaves a hidden construction out of every list and keeps the vertices', () => {
    const a = pointId(state, 'A');
    const withMid = run(state, { type: 'add-derived-point', def: { kind: 'midpoint', a, b: pointId(state, 'C1') } });
    const mid = withMid.scene.points[withMid.scene.points.length - 1].id;
    const withSegment = run(withMid, { type: 'add-segment', a, b: mid });
    const segmentId = withSegment.scene.segments[withSegment.scene.segments.length - 1].id;
    expect(modelOf(withSegment).figure.points).toHaveLength(9);
    const hidden = run(
      withSegment,
      { type: 'set-object-hidden', object: { kind: 'point', id: mid }, hidden: true },
      { type: 'set-object-hidden', object: { kind: 'segment', id: segmentId }, hidden: true },
    );
    const figure = modelOf(hidden).figure;
    expect(figure.points.map((point) => point.id)).not.toContain(mid);
    expect(figure.segments.map((segment) => segment.id)).not.toContain(segmentId);
    expect(figure.points).toHaveLength(8);
  });

  it('draws a plane section as a polygon with its own sides, and nothing for a hidden one', () => {
    const cut = run(state, {
      type: 'add-section',
      plane: { refs: [pointId(state, 'A'), pointId(state, 'C'), pointId(state, 'B1')] },
    });
    const figure = modelOf(cut).figure;
    expect(figure.sections).toHaveLength(1);
    expect(figure.sections[0].corners.length).toBeGreaterThanOrEqual(3);
    const sectionId = cut.scene.sections[0].id;
    const hidden = run(cut, { type: 'set-object-hidden', object: { kind: 'section', id: sectionId }, hidden: true });
    expect(modelOf(hidden).figure.sections).toHaveLength(0);
  });

  it('paints a face only when a style names it', () => {
    expect(figure.faces.every((face) => !('color' in face))).toBe(true);
    const key = canonicalFaceKey(modelOf(state).geometry.faces[0].ids);
    const painted = run(state, { type: 'set-face-color', key, color: 'red' });
    const faces = modelOf(painted).figure.faces;
    expect(faces.filter((face) => 'color' in face)).toHaveLength(1);
  });
});

describe('the render model of a round body', () => {
  const state = cubeWithCylinder();

  it('lists the body with its solid and takes it off the list when it is hidden', () => {
    const { figure } = modelOf(state);
    expect(figure.bodies).toHaveLength(1);
    expect(figure.bodies[0].solid.kind).toBe('cylinder');
    const bodyId = state.scene.bodies[0].id;
    const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'body', id: bodyId }, hidden: true });
    expect(modelOf(hidden).figure.bodies).toHaveLength(0);
  });

  it('draws the transverse section of a cylinder as a circle that carries its body', () => {
    const bodyId = state.scene.bodies[0].id;
    const cut = run(state, { type: 'add-transverse-section', bodyId });
    expect(cut.scene.sections).toHaveLength(1);
    const circle = modelOf(cut).figure.sections.find((section) => section.circle);
    expect(circle?.circle?.bodyId).toBe(bodyId);
    expect(circle?.circle?.radius).toBeCloseTo(2);
  });
});

describe('the caption of a point', () => {
  it('writes the coordinates as a vector, and with the unit when the scale has one', () => {
    const { geometry } = modelOf(createInitialState());
    const position = geometry.points.find((point) => point.name === 'C1')?.position;
    expect(position).toBeDefined();
    const plain = pointCoordinateLabel(position!, PLAIN_SCALE);
    const centimetres = pointCoordinateLabel(position!, { kind: 'unit', unit: 'cm' });
    expect(plain).not.toContain('см');
    expect(centimetres).toContain('см');
  });
});
