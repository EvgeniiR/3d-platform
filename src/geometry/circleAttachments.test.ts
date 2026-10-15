import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { circlePointFrame, pointOnCircle } from '../model/onCircle';
import { circlePath } from './circle';
import { project, spaceToFlat as projectPoint } from './project';
import { flatToSpace, surfaceMarks, surfaceSegments, unfoldFigure } from './unfold';

describe('circle construction attachments on unfolded faces', () => {
  it('sweeps every circumcircle outside its polygon while carrying radii and chords rigidly with its face', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    const unfolding = unfoldFigure(geometry.faces.map((face) => ({ ids: face.ids, corners: face.positions.map(vApprox) })));
    for (const face of geometry.faces) {
      const circle = { id: 'circle', kind: 'face-circumcircle' as const, refs: face.ids };
      const frame = circlePointFrame(circle, face.positions);
      if (typeof frame === 'string') throw new Error(frame);
      for (let n = -9; n <= 9; n += 1) {
        const exact = pointOnCircle(frame, { kind: 'on-circle', circleId: circle.id, chart: 'positive', u: `${n}/8` });
        if (typeof exact === 'string') throw new Error(exact);
        const at = vApprox(exact);
        const faceIds = [...face.ids].reverse();
        const point = { id: 'M', name: 'M', role: 'aux' as const, at, faceIds };
        const marks = surfaceMarks(unfolding, [point]);
        const attachedFace = unfolding.faces.findIndex((candidate) => [...candidate.ids].sort().join() === [...face.ids].sort().join());
        const mark = marks.find((candidate) => candidate.face === attachedFace);
        expect(mark).toBeDefined();
        const restored = flatToSpace(unfolding.faces[attachedFace], mark!.at);
        expect(Math.hypot(...restored.map((value, axis) => value - at[axis]))).toBeLessThan(1e-7);
        const radius = { id: 'radius', a: vApprox(frame.center), b: at, faceIds };
        const pieces = surfaceSegments(unfolding, [radius]);
        expect(pieces.some((piece) => piece.face === attachedFace)).toBe(true);
        const chord = { id: 'chord', a: vApprox(face.positions[0]), b: at, faceIds };
        expect(surfaceSegments(unfolding, [chord]).some((piece) => piece.face === attachedFace)).toBe(true);
      }
    }
  });

  it('does not attach non-coplanar segments merely because one endpoint names a circle face', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    const unfolding = unfoldFigure(geometry.faces.map((face) => ({ ids: face.ids, corners: face.positions.map(vApprox) })));
    const face = geometry.faces[0];
    const other = geometry.points.find((point) => !face.ids.includes(point.id))!;
    const pieces = surfaceSegments(unfolding, [{ id: 'outside', a: [2, 2, 2], b: vApprox(other.position), faceIds: face.ids }]);
    expect(pieces).toEqual([]);
  });
  it('fits complete circumcircles when projected from every face and vertex', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw new Error(built.error);
    const geometry = computeFigure(built.scene, resolveScene(built.scene));
    const circles = geometry.faces.map((face, index) => {
      const frame = circlePointFrame({ id: `c${index}`, kind: 'face-circumcircle', refs: face.ids }, face.positions);
      if (typeof frame === 'string') throw new Error(frame);
      return {
        id: `c${index}`,
        faceIds: face.ids,
        center: vApprox(frame.center),
        normal: vApprox(frame.normal),
        radius: Math.hypot(...vApprox(frame.first)),
      };
    });
    const input = {
      points: geometry.points.map((point) => ({ id: point.id, name: point.name, role: point.role, xyz: vApprox(point.position) })),
      faces: geometry.faces.map((face) => ({ ids: face.ids, corners: face.positions.map(vApprox) })),
      segments: [],
      bodies: [],
      sections: [],
      circles,
    };
    const bases = [
      ...geometry.faces.map((face) => ({ kind: 'face' as const, ids: face.ids })),
      ...geometry.points.map((point) => ({ kind: 'vertex' as const, id: point.id })),
    ];
    for (const base of bases) {
      const projection = project(input, base);
      for (const circle of circles) {
        for (const point of circlePath(circle.center, circle.normal, circle.radius, 120)) {
          const flat = projectPoint(projection, point);
          for (let axis = 0; axis < 2; axis += 1) {
            expect(flat[axis]).toBeGreaterThanOrEqual(projection.bounds.min[axis] - 1e-7);
            expect(flat[axis]).toBeLessThanOrEqual(projection.bounds.max[axis] + 1e-7);
          }
        }
      }
    }
  });
});
