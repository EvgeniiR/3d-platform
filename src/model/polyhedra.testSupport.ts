/**
 * Scenes and subsets the polyhedron-on-points tests sweep: the cube with the centre of each
 * face and of the body, and the tetrahedron with its six edge midpoints.
 */
import { computeFigure } from './figure';
import { resolveScene, sceneFromTemplate } from './scene';
import type { PointDef, Scene, ScenePoint } from './types';

export function template(id: string, params: Record<string, string>): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

export const FACE_NAMES = ['K', 'L', 'M', 'N', 'P', 'Q'];
export const MID_NAMES = ['U', 'V', 'W', 'X', 'Y', 'Z'];

export const aux = (scene: Scene, id: string, def: PointDef): Scene => ({
  ...scene,
  points: [...scene.points, { id, name: id, role: 'aux', def } as ScenePoint],
});

/** The cube a = 6 with the centre of every face (K…Q) and the centre of the body (T). */
export function cubeWithCentres(): Scene {
  let scene = template('cube', { a: '6' });
  const { faces } = computeFigure(scene, resolveScene(scene));
  faces.forEach((face, index) => {
    scene = aux(scene, FACE_NAMES[index], { kind: 'midpoint', a: face.ids[0], b: face.ids[2] });
  });
  return aux(scene, 'T', { kind: 'midpoint', a: 'K', b: 'L' });
}

/** The tetrahedron with the midpoint of each of its six edges (U…Z). */
export function tetrahedronWithMidpoints(): Scene {
  let scene = template('tetrahedron', { a: '6' });
  const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  let index = 0;
  for (let i = 0; i < vertices.length; i += 1) {
    for (let j = i + 1; j < vertices.length; j += 1) {
      scene = aux(scene, MID_NAMES[index], { kind: 'midpoint', a: vertices[i], b: vertices[j] });
      index += 1;
    }
  }
  return scene;
}


/** A fixed pseudo-random generator: the sweep must be the same set on every run. */
function generator(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export function subsetsOf(pool: string[], sizes: number[], cap: number, seed: number): string[][] {
  const next = generator(seed);
  const seen = new Set<string>();
  const out: string[][] = [];
  let guard = 0;
  while (out.length < cap && guard < cap * 50) {
    guard += 1;
    const size = sizes[Math.floor(next() * sizes.length)];
    const chosen = [...pool].sort(() => next() - 0.5).slice(0, size);
    const key = [...chosen].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(chosen);
  }
  return out;
}

