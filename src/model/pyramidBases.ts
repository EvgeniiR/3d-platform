import type { Scene, ScenePolyhedron } from './types';

/** Deleting a selected base leaves the polyhedron on its original points. */
export function withoutLostPyramidBases(scene: Scene): Scene {
  const lost = new Set<ScenePolyhedron>();
  for (const body of scene.polyhedra) {
    const base = body.pyramidBase;
    if (!base) continue;
    const sources = base.kind === 'section' ? scene.sections : (scene.polygons ?? []);
    if (!sources.some((source) => source.id === base.id)) lost.add(body);
  }
  if (lost.size === 0) return scene;
  return {
    ...scene,
    polyhedra: scene.polyhedra.map((body) => {
      if (!lost.has(body)) return body;
      const { pyramidBase: _source, ...hull } = body;
      return hull;
    }),
  };
}
