/** An open polygon area may use one bounded orthogonal projection onto an already named plane. */
import { radIsZero } from '../../math/rad';
import { vDot } from '../../math/vec3';
import { factKey } from '../claim/identity';
import { planeAnchors } from '../claim/planes';
import { holds } from '../claim/truth';
import type { Claim, ClaimPattern, LineRef } from '../claim/types';
import { planeNormal } from './pilotIncidence';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';

export function* polygonAreaProjectionInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'polygon-area-sq' || goal.cycle.length < 4 || goal.cycle.length > 40) return;
  const initial = view.snapshot();
  // These elementary shapes have direct area reductions; this screen supplies no classification premise.
  if (holds(initial, { kind: 'regular-polygon', cycle: goal.cycle }) ||
    holds(initial, { kind: 'shape', cycle: goal.cycle, property: 'rectangle' })) return;
  const facts = view.factsOfKinds?.('convex-polygon', 'in-plane', 'foot-plane') ?? view.facts?.() ?? [];
  if (!facts.some((claim) => claim.kind === 'convex-polygon' && factKey(claim) === factKey({ kind: 'convex-polygon', cycle: goal.cycle }))) return;
  const member = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
  const on = (point: string, plane: string) => facts.some((claim) => claim.kind === 'in-plane' && claim.point === point && claim.plane === plane);
  const first = Object.keys(initial.planes).find((plane) => goal.cycle.every((point) => on(point, plane)));
  const normal = first && planeNormal(initial, first);
  if (!first || !normal) return;
  const candidates: { plane: string; images: (string | null)[]; missing: number }[] = [];
  for (const plane of Object.keys(initial.planes)) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (plane === first) continue;
    const target = planeNormal(initial, plane);
    if (!target || radIsZero(vDot(normal, target))) continue;
    const images: (string | null)[] = [];
    for (const point of goal.cycle) {
      if (holds(initial, { kind: 'in-plane', point, plane })) { images.push(point); continue; }
      let image: string | null = null;
      for (const foot of Object.keys(initial.points)) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        if (foot !== point && holds(initial, { kind: 'foot-plane', point, foot, plane })) { image = foot; break; }
      }
      images.push(image);
    }
    candidates.push({ plane, images, missing: images.filter((point) => !point).length });
  }
  // One geometric role choice belongs to this reduction; alternate polygon orders are never enumerated.
  candidates.sort((a, b) => a.missing - b.missing || a.plane.localeCompare(b.plane));
  const candidate = candidates[0];
  if (!candidate) return;
  const { plane: second, images } = candidate;
  const carriers: LineRef[] = [];
  const anchors: string[] = [];
  for (const point of Object.keys(initial.points)) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (holds(initial, { kind: 'in-plane', point, plane: second })) anchors.push(point);
  }
  for (let at = 0; at < anchors.length; at++)
    for (const point of anchors.slice(at + 1)) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      carriers.push([anchors[at], point]);
    }
  if (!carriers.length) {
    const points = planeAnchors(initial, second);
    for (let at = 0; at < points.length; at++)
      for (const point of points.slice(at + 1)) carriers.push([points[at], point]);
  }
  for (let at = 0; at < images.length; at++) {
    while (!view.spend()) yield { kind: 'checkpoint' };
    if (images[at]) continue;
    images[at] = yield { kind: 'acquire', request: { kind: 'plane-projection', point: goal.cycle[at], plane: second, carriers, preferredName: 'H' } };
    if (!images[at]) return;
  }
  const projected = images as string[];
  if (new Set(projected).size !== projected.length) return;
  const support: ClaimPattern[] = [{ kind: 'convex-polygon', cycle: goal.cycle }];
  const feet: Claim[] = [];
  for (let at = 0; at < goal.cycle.length; at++) {
    support.push(member(goal.cycle[at], first), member(projected[at], second));
    if (goal.cycle[at] !== projected[at]) feet.push({ kind: 'foot-plane', point: goal.cycle[at], foot: projected[at], plane: second });
  }
  support.push(...feet);
  const angle: ClaimPattern = { kind: 'angle', target: { kind: 'planes', first, second } };
  yield { kind: 'row', obligation: { binding: { kind: 'polygon.projection-convex', cycle: goal.cycle, projected, first, second },
    premises: [...support, angle], conditions: [] } };
  yield { kind: 'row', obligation: { binding: { kind: 'section.area-projection', cycle: goal.cycle, projected, first, second },
    premises: [support[0], { kind: 'convex-polygon', cycle: projected }, ...support.slice(1), { kind: 'polygon-area-sq', cycle: projected }, angle], conditions: [] } };
}
