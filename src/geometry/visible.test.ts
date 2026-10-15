import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { defaultParams, getTemplate } from '../model/templates';
import type { Solid } from './quadric';
import { edgeKey, frontFaces, occluded, splitByVisibility, visibleEdgeKeys, type Occluders, type VisibleFace } from './visible';
import { centroid, type Vec } from './vec';

/** What occludes in the scene: a polyhedron and, if there is one, a round solid beside it. */
function scene(figure: { faces: VisibleFace[]; centre: Vec }, solids: readonly Solid[] = []): Occluders {
  return { faces: figure.faces, centre: figure.centre, solids };
}

/** A template's faces and vertices in ordinary numbers — this is how both the scene and the drawing see them. */
function figureOf(id: string, params: Record<string, string> = {}) {
  const template = getTemplate(id);
  if (!template) throw new Error(`No template ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);

  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  const at = new Map(geometry.points.map((p) => [p.name, vApprox(p.position) as Vec]));
  const idByName = new Map(geometry.points.map((p) => [p.name, p.id]));
  const faces: VisibleFace[] = geometry.faces.map((face) => ({
    ids: [...face.ids],
    corners: face.positions.map((position) => vApprox(position) as Vec),
  }));
  const centre = centroid(geometry.points.filter((p) => p.role === 'vertex').map((p) => vApprox(p.position) as Vec));
  return {
    faces,
    centre,
    at: (name: string) => at.get(name) as Vec,
    key: (a: string, b: string) => edgeKey(idByName.get(a) as string, idByName.get(b) as string),
  };
}

describe('what is hidden by the solid', () => {
  const cube = figureOf('cube');
  const eyeAt = (x: number, y: number, z: number) => ({ kind: 'point' as const, at: [x, y, z] as Vec });

  it('when looking at a face, the four edges of the far face are hidden', () => {
    // The camera below the base: only the base is seen, all four edges of the top are hidden.
    const front = frontFaces(cube.faces, cube.centre, eyeAt(2, 2, -40));
    const visible = visibleEdgeKeys(cube.faces, front);

    for (const [a, b] of [
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'D'],
      ['D', 'A'],
    ]) {
      expect(visible.has(cube.key(a, b))).toBe(true);
    }
    for (const [a, b] of [
      ['A1', 'B1'],
      ['B1', 'C1'],
      ['C1', 'D1'],
      ['D1', 'A1'],
    ]) {
      expect(visible.has(cube.key(a, b))).toBe(false);
    }
  });

  it('when looking from a vertex, the three edges of the far vertex are hidden', () => {
    // The camera on the continuation of the diagonal AC₁ on the side of A — the three faces at A are seen.
    const front = frontFaces(cube.faces, cube.centre, eyeAt(-20, -20, -20));
    const visible = visibleEdgeKeys(cube.faces, front);

    for (const [a, b] of [
      ['A', 'B'],
      ['A', 'D'],
      ['A', 'A1'],
    ]) {
      expect(visible.has(cube.key(a, b))).toBe(true);
    }
    for (const [a, b] of [
      ['C1', 'B1'],
      ['C1', 'D1'],
      ['C1', 'C'],
    ]) {
      expect(visible.has(cube.key(a, b))).toBe(false);
    }
    // The silhouette edges are visible: each has a face turned toward us.
    expect(visible.has(cube.key('B', 'C'))).toBe(true);
  });

  it('turning the camera moves the dashing to other edges', () => {
    const below = visibleEdgeKeys(cube.faces, frontFaces(cube.faces, cube.centre, eyeAt(2, 2, -40)));
    const above = visibleEdgeKeys(cube.faces, frontFaces(cube.faces, cube.centre, eyeAt(2, 2, 40)));

    expect(below.has(cube.key('A', 'B'))).toBe(true);
    expect(above.has(cube.key('A', 'B'))).toBe(false);
    expect(above.has(cube.key('A1', 'B1'))).toBe(true);
  });

  it('a point on the front face is visible, and on the back one hidden', () => {
    const eye = eyeAt(-20, -20, -20);
    const middle = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

    // The midpoint of the edge AB lies on two faces at A, and both face us.
    expect(occluded(scene(cube), eye, middle(cube.at('A'), cube.at('B')))).toBe(false);
    // The midpoint of the far edge lies only on faces turned away.
    expect(occluded(scene(cube), eye, middle(cube.at('C1'), cube.at('B1')))).toBe(true);
  });

  it('a point on the continuation behind the figure is hidden, and in front of the figure visible', () => {
    const eye = eyeAt(-20, -20, -20);
    const a = cube.at('A');
    const c1 = cube.at('C1');
    const along = (factor: number): Vec => [a[0] + (c1[0] - a[0]) * factor, a[1] + (c1[1] - a[1]) * factor, a[2] + (c1[2] - a[2]) * factor];

    expect(occluded(scene(cube), eye, along(1.5))).toBe(true);
    expect(occluded(scene(cube), eye, along(-0.5))).toBe(false);
  });

  it('a segment entering the solid and going behind it is split into a visible and a hidden part', () => {
    const spans = splitByVisibility(scene(cube), eyeAt(-20, -20, -20), [-2, -2, -2], [6, 6, 6]);

    expect(spans.map((span) => span.hidden)).toEqual([false, true]);
    expect(spans[0].to).toEqual([0, 0, 0]);
    expect(spans[1].from).toEqual([0, 0, 0]);
    expect(spans[1].to).toEqual([6, 6, 6]);
  });

  it('a segment across the solid is split into two visible parts and a hidden middle', () => {
    const spans = splitByVisibility(scene(cube), eyeAt(2, -20, 2), [-2, 2, 2], [6, 2, 2]);

    expect(spans.map((span) => span.hidden)).toEqual([false, true, false]);
    // The boundary runs along the solid's silhouette for this camera, slightly wider than its x=0..4 section.
    expect(spans[0].to[0]).toBeCloseTo(-0.2);
    expect(spans[1].from[0]).toBeCloseTo(-0.2);
    expect(spans[1].to[0]).toBeCloseTo(4.2);
    expect(spans[2].from[0]).toBeCloseTo(4.2);
  });

  it('a diagonal inside a cube is hidden at any camera position', () => {
    const inside: Vec = [2, 2, 2];
    for (const eye of [eyeAt(40, 0, 0), eyeAt(-20, -20, -20), eyeAt(2, 2, 40), eyeAt(10, -30, 5)]) {
      expect(occluded(scene(cube), eye, inside)).toBe(true);
    }
  });

  it('the same rule works for a parallel view', () => {
    const eye = { kind: 'parallel' as const, direction: [1, 1, 1] as Vec };
    expect(occluded(scene(cube), eye, cube.at('A'))).toBe(false);
    expect(occluded(scene(cube), eye, cube.at('C1'))).toBe(true);
  });

  it('a round solid hides what is behind it and does not touch what is in front of it', () => {
    // A sphere above the cube and the camera right above it: all that decides is the sphere, not the cube.
    const ball: Solid = { kind: 'sphere', center: [2, 2, 10], radius: 1 };
    const eye = eyeAt(2, 2, 40);
    const withBall = scene(cube, [ball]);

    const behind: Vec = [2, 2, 6];
    expect(occluded(scene(cube), eye, behind)).toBe(false);
    expect(occluded(withBall, eye, behind)).toBe(true);
    // In front of the sphere — visible, with the sphere present.
    expect(occluded(withBall, eye, [2, 2, 20])).toBe(false);
  });

  it('a segment behind a round solid is split into visible ends and a hidden middle', () => {
    const ball: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 2 };
    const alone: Occluders = { faces: [], centre: [0, 0, 0], solids: [ball] };
    const spans = splitByVisibility(alone, eyeAt(0, 0, 20), [-6, 0, -5], [6, 0, -5]);

    expect(spans.map((span) => span.hidden)).toEqual([false, true, false]);
    // The shadow of a point camera is a cone, not a cylinder: at depth 25 from the eye its half-width
    // is 25·tan α, where sin α = r/d, that is 25·2/√(20²−2²) ≈ 2.5126.
    const half = (25 * 2) / Math.sqrt(400 - 4);
    expect(spans[1].from[0]).toBeCloseTo(-half, 6);
    expect(spans[1].to[0]).toBeCloseTo(half, 6);
  });

  it('without faces there is nothing to occlude with', () => {
    expect(occluded({ faces: [], centre: [0, 0, 0], solids: [] }, eyeAt(10, 10, 10), [1, 2, 3])).toBe(false);
    expect(visibleEdgeKeys([], []).size).toBe(0);
  });
});
