import { parseExact } from '../math/parse';
import { type Rad, radEq } from '../math/rad';
import { getTemplate, resolveTemplateDimensions } from './templates';
import { templateNativeSlots } from './templateNativeSlots';
import { vEq } from '../math/vec3';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import type { Scene, SceneBody, ScenePoint } from './types';

export interface RoundTemplateGivens {
  params: Record<string, string>;
  dimensions: Record<string, Rad>;
  radiusMatches: boolean;
  heightMatches: boolean;
}

const templateGivens = new WeakMap<Scene, Map<string, RoundTemplateGivens | null>>();

/** Verify each dimension against the template before its original givens can justify it. */
export function roundTemplateGivens(scene: Scene, body: SceneBody): RoundTemplateGivens | null {
  let byBody = templateGivens.get(scene);
  if (!byBody) {
    byBody = new Map();
    templateGivens.set(scene, byBody);
  }
  if (byBody.has(body.id)) return byBody.get(body.id)!;
  let result: RoundTemplateGivens | null = null;
  const template = scene.template;
  // The truncated cone's template has its own id; every other round template is named as its body.
  if (template && (template.id === body.kind || (template.id === 'frustum-cone' && body.kind === 'frustum'))) {
    const built = sceneFromTemplate(template.id, template.params);
    const definition = getTemplate(template.id);
    const slots = definition ? templateNativeSlots(definition, scene) : null;
    const original = built.ok ? built.scene.bodies[0] : null;
    if (built.ok && original?.kind === body.kind && slots?.bodies[0]?.id === body.id) {
      try {
        const dimensions = resolveTemplateDimensions(template.id, template.params);
        const radiusMatches =
          body.radius.kind === 'expr' && original.radius.kind === 'expr' && radEq(parseExact(body.radius.value), dimensions.r);
        let axisMatches = body.kind === 'sphere';
        if (body.kind !== 'sphere' && original.kind !== 'sphere') {
          const ends = body.kind === 'cone' ? [body.base, body.apex] : [body.base, body.top];
          const nativeEnds = original.kind === 'cone' ? [original.base, original.apex] : [original.base, original.top];
          const actual = resolveScene(scene),
            native = resolveScene(built.scene);
          const nativeIds = new Map(built.scene.points.map((point, index) => [point.id, slots.points[index]?.id]));
          // Equal measured lengths are insufficient: a redefined or newly constructed
          // axis must not inherit the template's semantic height premise (D-012).
          axisMatches = ends.every(
            (id, index) =>
              id === nativeIds.get(nativeEnds[index]) &&
              scene.points.find((point) => point.id === id)?.def.kind === 'coords' &&
              actual.byId.get(id)?.position &&
              native.byId.get(nativeEnds[index])?.position &&
              vEq(actual.byId.get(id)!.position!, native.byId.get(nativeEnds[index])!.position!),
          );
        }
        result = {
          params: built.scene.template!.params,
          dimensions,
          radiusMatches,
          heightMatches: axisMatches && ((template.params.heightMode ?? 'height') === 'height' || radiusMatches),
        };
      } catch {
        /* Invalid legacy metadata cannot supply a dimension premise. */
      }
    }
  }
  byBody.set(body.id, result);
  return result;
}

/** A declared height is a given; a derived height remains a result even on the native axis. */
export function givenRoundBodyHeight(scene: Scene, body: SceneBody): string | null {
  const verified = roundTemplateGivens(scene, body);
  const mode = verified?.params.heightMode ?? 'height';
  return body.kind !== 'sphere' && verified?.heightMatches && (mode === 'height' || mode === 'height-slant')
    ? (verified.params.h ?? null)
    : null;
}

export interface BodyGivens {
  coordinatePoints: ScenePoint[];
  missing: ('axis' | 'radius')[];
}

/** Only explicitly authored coordinates can be copied as givens; resolved coordinates cannot. */
export function roundBodyGivens(scene: Scene, body: SceneBody): BodyGivens {
  const coordinatePoints = new Map<string, ScenePoint>();
  const missing: ('axis' | 'radius')[] = [];
  const requirePoints = (ids: string[], kind: 'axis' | 'radius') => {
    const points = ids.map((id) => scene.points.find((point) => point.id === id));
    if (points.every((point) => point?.def.kind === 'coords')) {
      for (const point of points) coordinatePoints.set(point!.id, point!);
    } else missing.push(kind);
  };
  if (body.kind !== 'sphere' && !roundTemplateGivens(scene, body)?.heightMatches) {
    const top = body.kind === 'cone' ? body.apex : body.top;
    requirePoints([body.base, top], 'axis');
  }
  if (body.radius.kind === 'to-point') {
    requirePoints([body.radius.from, body.radius.to], 'radius');
  } else if (body.radius.kind !== 'expr') {
    // A derived base radius needs the base's geometric givens, not a computed radius
    // relabeled as an input. Its author may describe these in an ordinary linked sentence.
    missing.push('radius');
  }
  return { coordinatePoints: [...coordinatePoints.values()], missing };
}
