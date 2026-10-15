import { describe, expect, it } from 'vitest';
import { radIsZero } from '../math/rad';
import { type V3, vCross, vIsZero, vSub, vTriple } from '../math/vec3';
import { TEMPLATES, defaultParams } from './templates';
import { bodyRefs } from './bodies';
import { computeFigure, describeFacesMismatch, faceBoundaryEdges, type FigureFace } from './figure';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { emptySketch } from './sketch';
import type { Scene, ScenePoint } from './types';
import { cubeScene } from '../test/scenes';

function figureOf(scene: Scene) {
  return computeFigure(scene, resolveScene(scene));
}

function moveTo(scene: Scene, name: string, x: string, y: string, z: string): Scene {
  return {
    ...scene,
    points: scene.points.map((point) => (point.name === name ? { ...point, def: { kind: 'coords' as const, x, y, z } } : point)),
  };
}

function vertex(name: string, x: string, y: string, z: string): ScenePoint {
  return { id: name, name, role: 'vertex', def: { kind: 'coords', x, y, z } };
}

function sceneOf(points: ScenePoint[]): Scene {
  return {
    title: '',
    template: null,
    points,
    segments: [],
    circles: [],
    polyhedra: [],
    sections: [],
    bodies: [],
    edgeStyles: [],
    faceStyles: [],
    sketch: emptySketch(),
  };
}

/** Whether a face is planar: the scalar triple product is exactly zero, with no epsilon. */
function isPlanar(positions: readonly V3[]): boolean {
  if (positions.length <= 3) return true;
  const legA = vSub(positions[1], positions[0]);
  for (let base = 2; base < positions.length; base += 1) {
    const legB = vSub(positions[base], positions[0]);
    if (vIsZero(vCross(legA, legB))) continue;
    return positions.every((position) => radIsZero(vTriple(legA, legB, vSub(position, positions[0]))));
  }
  return true;
}

/** Whether the surface is closed: every edge has exactly two faces. */
function isClosed(faces: readonly FigureFace[]): boolean {
  const owners = new Map<string, number>();
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const a = face.ids[index];
      const b = face.ids[(index + 1) % face.ids.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      owners.set(key, (owners.get(key) ?? 0) + 1);
    }
  }
  return [...owners.values()].every((count) => count === 2);
}

describe('the figure is built from its vertices', () => {
  it('for every template the faces match the convex hull of its vertices', () => {
    for (const template of TEMPLATES) {
      const built = sceneFromTemplate(template.id, defaultParams(template));
      if (!built.ok) throw new Error(built.error);
      // A round-solid template gives no vertices at all: a cylinder has none, and there is
      // nothing to compare with the hull. The empty scene too.
      if (built.scene.points.every((point) => point.role !== 'vertex')) continue;
      const geometry = figureOf(built.scene);
      expect(geometry.analysis.status, template.id).toBe('valid');
      expect(
        geometry.faces.every((face) => isPlanar(face.positions)),
        template.id,
      ).toBe(true);
      expect(isClosed(geometry.faces), template.id).toBe(true);
    }
  });

  it('a round solid template gives the body and no vertices to hull', () => {
    for (const id of ['cylinder', 'cone', 'sphere']) {
      const template = TEMPLATES.find((item) => item.id === id);
      if (!template) throw new Error(`no template ${id}`);
      const built = sceneFromTemplate(id, defaultParams(template));
      if (!built.ok) throw new Error(built.error);

      expect(built.scene.bodies, id).toHaveLength(1);
      expect(
        built.scene.points.some((point) => point.role === 'vertex'),
        id,
      ).toBe(false);
      // The solid refers to the template points by their real identifiers.
      const ids = new Set(built.scene.points.map((point) => point.id));
      expect(
        bodyRefs(built.scene.bodies[0]).every((ref) => ids.has(ref)),
        id,
      ).toBe(true);
    }
  });

  it('a whole cube has six faces and twelve edges', () => {
    const geometry = figureOf(cubeScene('2'));
    expect(geometry.faces).toHaveLength(6);
    expect(faceBoundaryEdges(geometry.faces)).toHaveLength(12);
    expect(geometry.analysis.issues).toEqual([]);
  });
});

/**
 * The main promise: a vertex can be moved. The platform used to derive edges only from
 * the faces declared by the template, and the very first vertex shift made a face non-planar —
 * the figure lost all its faces and the whole wireframe at once, leaving labeled points hanging in the air.
 */
describe('moving a vertex', () => {
  it('a vertex moved out of its plane does not destroy the figure', () => {
    const scene = moveTo(cubeScene('2'), 'B', '5/2', '1/2', '1/2');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.analysis.issues).toEqual([]);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
    expect(isClosed(geometry.faces)).toBe(true);
    // The wireframe is intact, and the moved vertex is still its corner.
    expect(faceBoundaryEdges(geometry.faces).length).toBeGreaterThanOrEqual(12);
    expect(geometry.faces.some((face) => face.ids.includes('B'))).toBe(true);
  });

  it('a shift by one thousandth does not drown in epsilon: the face splits honestly', () => {
    const scene = moveTo(cubeScene('2'), 'B', '2', '0', '1/1000');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    // A bent quadrilateral is two triangles, not an "almost planar" face.
    expect(geometry.faces.length).toBeGreaterThan(6);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
  });

  it('a vertex moved inside the solid loses the surface but not the figure', () => {
    const scene = moveTo(cubeScene('2'), 'B', '1', '1', '1');
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.faces.length).toBeGreaterThan(0);
    expect(geometry.analysis.issues.map((issue) => issue.code)).toContain('interior-vertex');
  });

  it('a vertex that ends up inside a face does not get tangled into its outline', () => {
    const base = cubeScene('2');
    const scene: Scene = { ...base, points: [...base.points, vertex('M', '1', '1/2', '0')] };
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    const issue = geometry.analysis.issues.find((item) => item.code === 'vertex-on-face');
    expect(issue?.pointIds).toEqual(['M']);
    // The base remained a quadrilateral: a vertex inserted into the traversal would have folded it
    // onto itself and drawn an edge to nowhere.
    expect(geometry.faces.some((face) => face.ids.includes('M'))).toBe(false);
    expect(geometry.faces).toHaveLength(6);
    expect(geometry.faces.every((face) => isPlanar(face.positions))).toBe(true);
  });

  it('a vertex on an edge stays a corner of both faces and splits the edge in two', () => {
    const base = cubeScene('2');
    const scene: Scene = { ...base, points: [...base.points, vertex('M', '1', '0', '0')] };
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.analysis.issues).toEqual([]);
    // M lies on the edge AB: both faces that the edge belongs to pass through it.
    expect(geometry.faces.filter((face) => face.ids.includes('M'))).toHaveLength(2);
    const edges = faceBoundaryEdges(geometry.faces).map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`));
    expect(edges).toContain('A|M');
    expect(edges).toContain('B|M');
    expect(edges).not.toContain('A|B');
  });

  it('a vertex placed on a neighbor is named by its name', () => {
    const scene = moveTo(cubeScene('2'), 'B', '2', '2', '0');
    const geometry = figureOf(scene);

    const issue = geometry.analysis.issues.find((item) => item.code === 'coincident-vertex');
    expect(issue?.message).toContain('B');
    expect(issue?.message).toContain('C');
  });

  it('a flattened figure is blocked with an explanation', () => {
    const scene = sceneOf([vertex('A', '0', '0', '0'), vertex('B', '2', '0', '0'), vertex('C', '2', '2', '0'), vertex('D', '0', '2', '0')]);
    const geometry = figureOf(scene);

    expect(geometry.analysis.status).toBe('invalid');
    expect(geometry.analysis.issues[0].code).toBe('hull-failed');
    expect(geometry.analysis.issues[0].message).toContain('в одной плоскости');
    expect(geometry.analysis.capabilities.sections).toBe(false);
  });
});

describe('faces from a file', () => {
  it('faces matching the hull raise no remarks', () => {
    const geometry = figureOf(cubeScene('2'));
    const declared = geometry.faces.map((face) => face.ids);
    expect(describeFacesMismatch(declared, geometry.faces)).toBeNull();
  });

  it('faces diverging from the vertices are handled as a remark, not as a breakage', () => {
    const geometry = figureOf(cubeScene('2'));
    const declared = geometry.faces.slice(1).map((face) => face.ids);
    expect(describeFacesMismatch(declared, geometry.faces)).toContain('не совпадают');
  });
});
