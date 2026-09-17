import type { Scene, SceneBody } from '../model/types';

// Scene records are immutable; a weak cache does not retain old lesson history.
const sceneKeys = new WeakMap<Scene, string>();

/** Only the definition of a solid reaches geometry and the solvers. */
function questionBody(body: SceneBody): object {
  switch (body.kind) {
    case 'cylinder':
      return { id: body.id, kind: body.kind, base: body.base, top: body.top, radius: body.radius };
    case 'cone':
      return { id: body.id, kind: body.kind, base: body.base, apex: body.apex, radius: body.radius };
    case 'sphere':
      return { id: body.id, kind: body.kind, center: body.center, radius: body.radius };
  }
}

/**
 * Explicit projection of the exact scene data that can change solver input.
 *
 * This is intentionally a whitelist rather than a JSON replacer blacklist. New visual
 * fields must not start invalidating a prepared solution merely because their names were
 * not added to a growing exception list. Conversely, every structural definition is
 * copied here visibly: points drive resolution and the hull, while exact constructions
 * and bodies remain part of the mathematical document. School proofs also require template
 * provenance. Title, hidden flags, sketch ink, edge styling, colours, weight, arrowheads and line extension
 * never reach `solve`, so they are absent by construction.
 */
export function questionScene(scene: Scene): string {
  const cached = sceneKeys.get(scene);
  if (cached !== undefined) return cached;
  const key = JSON.stringify({
    template: scene.template,
    points: scene.points.map(({ id, name, role, def }) => ({ id, name, role, def })),
    segments: scene.segments.map(({ id, a, b, kind }) => ({ id, a, b, kind })),
    circles: scene.circles.map(({ id, kind, refs }) => ({ id, kind, refs })),
    // `scene.sections` is deliberately absent. Nothing a solver reads can name a section
    // yet, so adding one is a change to the drawing and not to the mathematical question;
    // including it here would throw away a prepared solution every time a teacher marks a
    // cut. The day a task field holds a section, it joins this key with the rest.
    bodies: scene.bodies.map(questionBody),
  });
  sceneKeys.set(scene, key);
  return key;
}
