/** One guarded semantic segment command for Add and its reducer. */
import { tr } from '../i18n/messages';
import { vEq } from '../math/vec3';
import { segmentId, withSegment } from '../model/sceneObjects';
import type { ResolvedScene, Scene } from '../model/types';

export function segmentEndpointIssue(scene: Scene, resolved: ResolvedScene, id: string): string | null {
  if (id === '') return tr('Выберите точку.');
  if (!scene.points.some((point) => point.id === id)) return tr('Точка удалена или больше не принадлежит фигуре. Выберите другую.');
  const point = resolved.byId.get(id);
  return point?.error ?? (point?.position ? null : tr('У точки нет координат. Выберите другую.'));
}

export function planSegment(
  scene: Scene,
  resolved: ResolvedScene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
): { ok: true; scene: Scene; id: string } | { ok: false; reason: string } {
  const issue = segmentEndpointIssue(scene, resolved, a) ?? segmentEndpointIssue(scene, resolved, b);
  if (issue) return { ok: false, reason: issue };
  if (vEq(resolved.byId.get(a)!.position!, resolved.byId.get(b)!.position!))
    return { ok: false, reason: tr('Концы отрезка совпадают. Выберите разные точки.') };
  const next = withSegment(scene, edges, a, b, 'drawn');
  return next === scene ? { ok: false, reason: tr('Этот отрезок уже есть на чертеже.') } : { ok: true, scene: next, id: segmentId(a, b) };
}
