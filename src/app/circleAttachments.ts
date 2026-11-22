/** Carry circle constructions with their supporting face when unfolding. */
import { radIsZero } from '../math/rad';
import { vCross, vDot, vSub, type V3 } from '../math/vec3';
import { definitionCircleId, definitionRefs } from '../model/definitions';
import type { Scene } from '../model/types';

export function circleFaceAttachments(
  scene: Scene,
  positions: ReadonlyMap<string, V3>,
): (id: string, secondId?: string) => readonly string[] | undefined {
  const points = new Map(scene.points.map((point) => [point.id, point]));
  const circles = new Map(scene.circles.map((circle) => [circle.id, circle]));
  const cached = new Map<string, readonly string[] | undefined>();
  const inPlane = (id: string, refs: readonly string[]): boolean => {
    const point = positions.get(id);
    const corners = refs.map((ref) => positions.get(ref));
    if (!point || corners.length < 3 || corners.some((corner) => !corner)) return false;
    const [a, b, c] = corners as V3[];
    const normal = vCross(vSub(b, a), vSub(c, a));
    return !radIsZero(vDot(normal, normal)) && radIsZero(vDot(vSub(point, a), normal));
  };
  const attached = (id: string, visiting: ReadonlySet<string>): readonly string[] | undefined => {
    if (cached.has(id)) return cached.get(id);
    if (visiting.has(id)) return undefined;
    const def = points.get(id)?.def;
    if (!def) return undefined;
    const circleId = definitionCircleId(def);
    const circle = circleId === null ? undefined : circles.get(circleId);
    const direct =
      circle?.kind === 'face-incircle' || circle?.kind === 'face-circumcircle'
        ? circle.refs
        : def.kind === 'face-incenter' || def.kind === 'face-circumcenter' || def.kind === 'face-common-circle-center'
          ? def.refs
          : undefined;
    const next = new Set(visiting).add(id);
    // Only inherited circle planes extend past a face polygon. Ordinary free points
    // retain the existing surface-containment rule. Every descendant is checked in
    // its current exact plane, so a line into the body cannot attach an interior point.
    const candidates = direct
      ? [direct]
      : definitionRefs(def).flatMap((ref) => {
          const face = attached(ref, next);
          return face ? [face] : [];
        });
    const face = candidates.find((refs) => inPlane(id, refs));
    cached.set(id, face);
    return face;
  };
  return (id, secondId) => {
    const first = attached(id, new Set());
    if (!secondId) return first;
    const second = attached(secondId, new Set());
    return [first, second].find((refs) => refs && inPlane(id, refs) && inPlane(secondId, refs));
  };
}
