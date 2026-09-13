import { vEq } from '../math/vec3';
import { resolveScene, sceneFromTemplate } from './scene';
import type { Scene, SceneBody, ScenePoint } from './types';

const givenHeights = new WeakMap<Scene, Map<string, string | null>>();

/** A stated template height is a given; a measured height of an arbitrary body is not. */
export function givenRoundBodyHeight(scene: Scene, body: SceneBody): string | null {
  let byBody = givenHeights.get(scene);
  if (!byBody) { byBody = new Map(); givenHeights.set(scene, byBody); }
  if (byBody.has(body.id)) return byBody.get(body.id)!;
  let height: string | null = null;
  const template = scene.template;
  if (body.kind !== 'sphere' && template?.id === body.kind && template.params.h !== undefined) {
    const built = sceneFromTemplate(template.id, template.params);
    const original = built.ok ? built.scene.bodies[0] : null;
    if (built.ok && original && original.kind === body.kind) {
      const ends = body.kind === 'cylinder' ? [body.base, body.top] : [body.base, body.apex];
      const nativeEnds = original.kind === 'cylinder' ? [original.base, original.top] : [original.base, original.apex];
      // Renaming keeps identities. A newly constructed or redefined axis cannot inherit
      // a dimension merely because its measured length happens to match the template.
      const actual = resolveScene(scene);
      const native = resolveScene(built.scene);
      const verified = ends.every((id, index) => id === nativeEnds[index]
        && scene.points.find((point) => point.id === id)?.def.kind === 'coords'
        && actual.byId.get(id)?.position && native.byId.get(id)?.position
        && vEq(actual.byId.get(id)!.position!, native.byId.get(id)!.position!));
      if (verified) height = template.params.h;
    }
  }
  byBody.set(body.id, height);
  return height;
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
  if (body.kind !== 'sphere' && givenRoundBodyHeight(scene, body) === null) {
    const top = body.kind === 'cylinder' ? body.top : body.apex;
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
