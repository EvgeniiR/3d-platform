/** Template-owned identities are stable ids, never whichever objects occupy a prefix today. */
import { parseExact } from '../math/parse';
import { v3, vEq } from '../math/vec3';
import { bodyRefs, mapBodyRefs } from './bodies';
import type { BuiltFigure, TemplateDef } from './templateParams';
import { templateBuildContext } from './templates';
import type { Scene, SceneBody, ScenePoint } from './types';

export interface TemplateNativeSlots {
  built: BuiltFigure;
  points: (ScenePoint | null)[];
  bodies: (SceneBody | null)[];
  complete: boolean;
}

const slotsByScene = new WeakMap<Scene, Map<string, TemplateNativeSlots | null>>();

export function templateNativeSlots(template: TemplateDef, scene: Scene): TemplateNativeSlots | null {
  if (scene.template?.id !== template.id) return null;
  const cached = slotsByScene.get(scene);
  if (cached?.has(template.id)) return cached.get(template.id)!;
  let result: TemplateNativeSlots | null = null;
  try {
    const built = template.build(templateBuildContext(template, scene.template.params));
    // Every native name in the registry is a unique canonical machine id. Renaming a
    // displayed point preserves that id; deleting it must leave a missing slot.
    const byId = new Map(scene.points.map((point) => [point.id, point]));
    const identified = built.points.map((point) => byId.get(point.name) ?? null);
    let points = identified.map((point, index) => (point?.role === built.points[index].role ? point : null));
    const bodies = (built.bodies ?? []).map((_body, index) => scene.bodies.find((body) => body.id === `body-${index + 1}`) ?? null);
    // Legacy files may use arbitrary ids. Accept only an unambiguous exact match of
    // every native point and its role, and only when no canonical native id survives.
    if (identified.every((point) => point === null) && built.points.length > 0) {
      const exact = scene.points.map((point) => {
        if (point.def.kind !== 'coords') return null;
        try {
          return v3(parseExact(point.def.x), parseExact(point.def.y), parseExact(point.def.z));
        } catch {
          return null;
        }
      });
      const matches = built.points.map((native) =>
        scene.points.filter((point, index) => point.role === native.role && exact[index] !== null && vEq(exact[index]!, native.position)),
      );
      if (
        matches.every((candidates) => candidates.length === 1) &&
        new Set(matches.map((candidates) => candidates[0].id)).size === built.points.length
      ) {
        const candidates = matches.map((candidates) => candidates[0]);
        const nativeId = new Map(built.points.map((point, index) => [point.name, candidates[index].id]));
        // A deleted round anchor takes its native body with it. New independent
        // coordinates at that position must not recreate the old semantic ownership.
        const retainedBodies = (built.bodies ?? []).every((native, index) => {
          const actual = bodies[index];
          if (!actual || actual.kind !== native.kind) return false;
          const mapped = { ...mapBodyRefs(native, (ref) => nativeId.get(ref) ?? ref), id: `body-${index + 1}` } as SceneBody;
          const wanted = bodyRefs(mapped),
            here = bodyRefs(actual);
          return wanted.length === here.length && wanted.every((id, at) => id === here[at]);
        });
        if (retainedBodies) points = candidates;
      }
    }
    const complete = points.every((point) => point !== null);
    result = { built, points, bodies, complete };
  } catch {
    /* Unbuildable imported metadata cannot identify any native slots. */
  }
  const byTemplate = cached ?? new Map<string, TemplateNativeSlots | null>();
  byTemplate.set(template.id, result);
  slotsByScene.set(scene, byTemplate);
  return result;
}
