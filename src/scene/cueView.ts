import { cross, dot, scale, sub, unit, add, type Vec } from '../geometry/vec';
import { vApprox } from '../math/vec3';
import type { Cue } from '../solve/types';

/** The automatic camera gives the active plane some area and its normal some length.
 * This is an oblique diagram, never a claim that the plane is shown in true shape.
 */
export function readableCueDirection(cues: readonly Cue[], offset: Vec): Vec | null {
  const eye = unit(offset);
  if (!eye) return null;
  const priority = { aux: 0, b: 1, a: 2, result: 3, focus: 4 };
  const planes = cues
    .flatMap((cue) => {
      if (cue.kind === 'plane') return [{ normal: vApprox(cue.plane.normal), priority: priority[cue.color] }];
      if (cue.kind === 'circle') return [{ normal: vApprox(cue.normal), priority: priority[cue.color] }];
      if (cue.kind !== 'polygon' || cue.points.length < 3) return [];
      const points = cue.points.map(vApprox);
      for (let i = 2; i < points.length; i++) {
        const normal = cross(sub(points[1], points[0]), sub(points[i], points[0]));
        if (unit(normal)) return [{ normal, priority: priority[cue.color] }];
      }
      return [];
    })
    .sort((a, b) => b.priority - a.priority);
  const normal = planes.map((plane) => unit(plane.normal)).find((normal) => normal !== null);
  if (!normal) return null;
  const cosine = dot(eye, normal);
  const showsNormal = cues.some(
    (cue) =>
      cue.kind === 'vector' &&
      (() => {
        const direction = unit(sub(vApprox(cue.to), vApprox(cue.from)));
        return direction !== null && Math.abs(dot(direction, normal)) > 1 - 1e-8;
      })(),
  );
  if (Math.abs(cosine) >= 0.3 && (!showsNormal || Math.abs(cosine) <= 0.9)) return null;
  const tangent = unit(sub(eye, scale(normal, cosine))) ?? unit(cross(normal, [0, 0, 1])) ?? unit(cross(normal, [1, 0, 0]))!;
  const target = 0.55 * (cosine < 0 ? -1 : 1);
  return add(scale(tangent, Math.sqrt(1 - target * target)), scale(normal, target));
}
