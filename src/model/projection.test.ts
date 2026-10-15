import { describe, expect, it } from 'vitest';
import type { ProjectionBase } from '../geometry/project';
import { computeFigure } from './figure';
import { projectionLabels, projectionPlaneOf } from './projection';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { defaultParams, getTemplate } from './templates';
import type { FigureGeometry } from './figure';

function figureOf(id: string, params: Record<string, string> = {}): FigureGeometry {
  const template = getTemplate(id);
  if (!template) throw new Error(`No template ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);
  return computeFigure(built.scene, resolveScene(built.scene));
}

function idOf(geometry: FigureGeometry, name: string): string {
  const point = geometry.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`No vertex ${name}`);
  return point.id;
}

function faceBase(geometry: FigureGeometry, names: string[]): ProjectionBase {
  const wanted = names
    .map((name) => idOf(geometry, name))
    .sort()
    .join('|');
  const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) throw new Error(`No face ${names.join('')}`);
  return { kind: 'face', ids: [...face.ids] };
}

describe('labels of the projection drawing', () => {
  const cube = figureOf('cube');
  const bottom = faceBase(cube, ['A', 'B', 'C', 'D']);
  const labels = projectionLabels(cube, bottom);
  const at = (name: string) => idOf(cube, name);

  it('the distance to the drawing plane is exact', () => {
    expect(labels).not.toBeNull();
    // The upper base of a cube with side 4 is raised by exactly 4 — without «≈».
    expect(labels?.heightOf(at('A1'))).toBe('4');
    expect(labels?.heightOf(at('C1'))).toBe('4');
  });

  it('a point of the plane itself is not labeled with a height', () => {
    for (const name of ['A', 'B', 'C', 'D']) expect(labels?.heightOf(at(name))).toBeNull();
  });

  it('parallelism to the plane means equality to zero, not epsilon', () => {
    // An edge of the upper base is parallel to the lower one, so its length is not foreshortened.
    expect(labels?.undistorted(at('A1'), at('B1'))).toBe(true);
    expect(labels?.undistorted(at('A'), at('B'))).toBe(true);
    // A lateral edge runs along the line of sight: only a point is left of it in the drawing.
    expect(labels?.undistorted(at('A'), at('A1'))).toBe(false);
    // A cube diagonal is inclined — the drawing does not preserve its length either.
    expect(labels?.undistorted(at('A'), at('C1'))).toBe(false);
  });

  it('a right angle looks right only for undistorted sides', () => {
    expect(labels?.rightAngle(at('A'), at('B'), at('D'))).toBe(true);
    expect(labels?.rightAngle(at('A1'), at('B1'), at('D1'))).toBe(true);
    // The angle between a base edge and a lateral edge is right, but it is foreshortened in the drawing.
    expect(labels?.rightAngle(at('A'), at('B'), at('A1'))).toBe(false);
  });

  it('a tabulated angle is written as a number, a right one is not: it is drawn as a corner mark', () => {
    expect(labels?.angleText(at('A'), at('B'), at('D'))).toBeNull();

    const prism = figureOf('prism', { n: '6', a: '2', h: '5' });
    const base = prism.faces.find((face) => face.ids.length === 6);
    if (!base) throw new Error('The hexagonal prism has no base');
    const hexLabels = projectionLabels(prism, { kind: 'face', ids: [...base.ids] });
    const hex = (name: string) => idOf(prism, name);
    // The interior angle of a regular hexagon is 120°, and it is recognized exactly.
    expect(hexLabels?.angleText(hex('B'), hex('A'), hex('C'))).toBe('120°');
  });
});

describe('the drawing plane', () => {
  const pyramid = figureOf('pyramid', { n: '4', a: '2', h: '4' });

  it('relative to a vertex the normal points to the center of the figure', () => {
    const plane = projectionPlaneOf(pyramid, { kind: 'vertex', id: idOf(pyramid, 'S') });
    expect(plane).not.toBeNull();

    // The view from the pyramid apex goes down: the center of the figure is below its apex.
    const labels = projectionLabels(pyramid, { kind: 'vertex', id: idOf(pyramid, 'S') });
    expect(labels?.heightOf(idOf(pyramid, 'S'))).toBeNull();
    for (const name of ['A', 'B', 'C', 'D']) {
      expect(labels?.heightOf(idOf(pyramid, name))).not.toBeNull();
    }
  });

  it('a vanished base gives neither a plane nor labels', () => {
    expect(projectionPlaneOf(pyramid, { kind: 'vertex', id: 'нет-такой' })).toBeNull();
    expect(projectionPlaneOf(pyramid, { kind: 'face', ids: ['нет'] })).toBeNull();
    expect(projectionLabels(pyramid, { kind: 'face', ids: ['нет'] })).toBeNull();
  });
});
