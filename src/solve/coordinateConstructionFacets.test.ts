import { expect, it } from 'vitest';
import { convexHullFaces } from '../geometry/hull';
import { v3int } from '../math/vec3';
import { givenPlane } from './givenPlane';
import { solve } from './solvers';

it('establishes supporting faces of a clipped prism before scanning its edges', () => {
  const coordinates = [
    ['A', 0, 0, 0],
    ['B', 8, 0, 0],
    ['C', 0, 8, 0],
    ['B1', 8, 0, 6],
    ['C1', 0, 8, 6],
    ['U', 0, 0, 2],
    ['V', 4, 0, 6],
    ['W', 0, 4, 6],
    ['M', 4, 0, 0],
    ['N', 4, 4, 0],
    ['H', 2, 2, 6],
  ] as const;
  const allPoints = coordinates.map(([name, x, y, z]) => ({ id: name, name, position: v3int(x, y, z) }));
  const byId = new Map<string, (typeof allPoints)[number]>(allPoints.map((point) => [point.id, point]));
  const hull = convexHullFaces(allPoints.slice(0, 8));
  expect(hull.warning).toBeNull();
  const faces = hull.faces.map((face) => face.map((name) => byId.get(name)!.position));
  const plane = givenPlane({ refs: ['M', 'N', 'B', 'H'], form: 'parallel-line' }, byId);
  if (typeof plane === 'string') throw Error(plane);
  const outcome = solve('construct-section', {
    slots: { plane: plane.through },
    planes: { plane },
    faces,
    allPoints,
    method: 'coordinate',
  });
  if (!outcome.ok) throw Error(outcome.error);
  const { steps } = outcome.solution;
  const support = steps.find(({ id }) => id === 'section-supporting-faces');
  expect(support?.lines).toHaveLength(faces.length);
  expect(support?.lines).toContainEqual(expect.stringContaining('x+y-z+2\\geq0'));
  expect(steps.indexOf(support!)).toBeLessThan(steps.findIndex(({ id }) => id === 'section-intersection-rule'));
  expect(support?.cues).toHaveLength(faces.length);
});
