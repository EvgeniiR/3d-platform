import { expect, it } from 'vitest';
import { convexHullFaces } from '../geometry/hull';
import { v3int } from '../math/vec3';
import { solve } from './solvers';
import type { Pt } from './types';

const coordinates = [
  [0, 0, 0],
  [6, 0, 0],
  [9, 3, 0],
  [7, 10, 0],
  [1, 10, 0],
  [-2, 5, 0],
  [6, 5, 4],
] as const;

function classify(tilted: boolean, location: 'chord' | 'inside' | 'vertex') {
  const point = (name: string, x: number, y: number, z: number): Pt => ({
    id: name,
    name,
    position: tilted ? v3int(5 * x + 2, 3 * y - 4 * z, 4 * y + 3 * z) : v3int(x, y, z),
  });
  const names = tilted ? 'PQRTUVW' : 'ABCDEFS';
  const vertices = coordinates.map(([x, y, z], i) => point(names[i], x, y, z));
  if (tilted) vertices.reverse();
  const hull = convexHullFaces(vertices);
  expect(hull.warning).toBeNull();
  const faces = hull.faces.map((face) => face.map((id) => vertices.find((vertex) => vertex.id === id)!.position));
  const apex = vertices.find((vertex) => vertex.id === names[6])!;
  const first =
    location === 'vertex' ? vertices.find((vertex) => vertex.id === names[0])! : point('M', 3, location === 'inside' ? 1 : 0, 0);
  const last = point('N', 3, 10, 0);
  const plane = tilted ? [last, apex, first] : [first, last, apex];
  const result = solve('section-kind', {
    faces,
    allPoints: [...vertices, first, last],
    slots: { plane },
    method: 'coordinate',
  });
  if (!result.ok) throw Error(result.error);
  return { solution: result.solution, apex, first, last };
}

it.each([false, true])('uses the full chord of an exact irregular pyramid with a tilted base = %s', (tilted) => {
  const { solution, apex, first, last } = classify(tilted, 'chord');
  const ids = solution.steps.map(({ id }) => id);
  expect(ids).toContain('section-pyramid-base');
  expect(ids).toContain('section-pyramid-base-chord');
  expect(ids).toContain('section-pyramid-triangle');
  expect(ids).not.toContain('section-signs');
  expect(ids).not.toContain('cutting-plane-normal');
  expect(solution.answerTex).toContain('90^\\circ');
  expect(solution.steps.at(-1)?.cues).toContainEqual(expect.objectContaining({ kind: 'angle', at: apex.position }));
  expect(solution.steps.at(-1)?.cues).toContainEqual(
    expect.objectContaining({
      kind: 'segment',
      from: apex.position,
      to: first.position,
    }),
  );
  expect(solution.steps.at(-1)?.cues).toContainEqual(
    expect.objectContaining({
      kind: 'segment',
      from: apex.position,
      to: last.position,
    }),
  );
});

it('certifies an endpoint at a base vertex and keeps the exact crossing argument for a point inside the chord', () => {
  const atVertex = classify(true, 'vertex').solution.steps.map(({ id }) => id);
  expect(atVertex).toContain('section-pyramid-base-chord');
  const inside = classify(false, 'inside').solution.steps.map(({ id }) => id);
  expect(inside).not.toContain('section-pyramid-base-chord');
  expect(inside).toContain('section-signs');
});
