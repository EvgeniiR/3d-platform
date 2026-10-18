/** Authored names identify an edge crossing only through the same directed affine definition. */
import { parseExact } from '../../math/parse';
import { RAD_ONE, radEq, radFromRat, radSub, type Rad } from '../../math/rad';
import { rat, ratAdd, ratDiv } from '../../math/rational';
import { plainName } from '../../math/format';
import { vEq, type V3 } from '../../math/vec3';
import { parseRatioParts } from '../../model/definitions';
import { resolveScene } from '../../model/resolveScene';
import { immutable, stableKey } from '../claim/identity';
import type { RenderPointAlias } from '../claim/renderGraphTypes';
import type { CheckedCoordinateProof, CoordinateEdge } from './types';

export interface CoordinatePointAlias extends RenderPointAlias {
  readonly source: string;
  readonly name: string;
  readonly edge: CoordinateEdge;
  readonly share: Rad;
  readonly position: V3;
  readonly definition: 'midpoint' | 'ratio' | 'on-line';
}
export function coordinatePointAlias(proof: CheckedCoordinateProof, point: string, authored: string): CoordinatePointAlias {
  const source = proof.source;
  const app = proof.applications.find((app) => app.introduces.includes(point));
  if (
    !app ||
    app.binding.kind !== 'edge.meet' ||
    app.output.kind !== 'edge' ||
    app.output.meeting.kind !== 'crossing' ||
    app.output.meeting.corner.point !== point
  )
    throw new Error('Point alias lacks its checked edge introduction');
  const record = source.originalScene.points.find((record) => record.id === authored);
  const def = record?.def;
  if (!record || !def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line'))
    throw new Error('Point alias needs an original affine definition');
  if (source.originalScene.points.filter((p) => plainName(p.name) === plainName(record.name)).length !== 1)
    throw new Error('Point alias has an ambiguous authored name');
  const edge = app.output.edge;
  const forward = def.a === edge[0] && def.b === edge[1];
  if (!forward && !(def.a === edge[1] && def.b === edge[0])) throw new Error('Point alias uses another edge');
  let share: Rad;
  if (def.kind === 'midpoint') share = radFromRat(rat(1n, 2n));
  else if (def.kind === 'on-line') share = parseExact(def.t);
  else {
    const parts = parseRatioParts(def.m, def.n);
    if (!parts.m.ok || !parts.n.ok || parts.bothZero) throw new Error('Invalid authored alias ratio');
    share = radFromRat(ratDiv(parts.m.value, ratAdd(parts.m.value, parts.n.value)));
  }
  if (!forward) share = radSub(RAD_ONE, share);
  if (!radEq(share, app.output.meeting.share)) throw new Error('Point alias has another directed share');
  // Fresh resolution: a caller can mutate a Scene after a model cache has seen it.
  const position = resolveScene(structuredClone(source.originalScene)).byId.get(authored)?.position;
  if (!position || !vEq(position, app.output.meeting.corner.position)) throw new Error('Point alias has a stale authored position');
  return immutable({
    point,
    target: authored,
    owner: app.id,
    source: source.fingerprint,
    name: record.name,
    edge,
    share,
    position,
    definition: def.kind,
  });
}
export function checkCoordinatePointAliases(
  proof: CheckedCoordinateProof,
  aliases: readonly CoordinatePointAlias[],
): readonly CoordinatePointAlias[] {
  const points = new Set<string>(),
    targets = new Set<string>(),
    names = new Set<string>();
  for (const alias of aliases) {
    if (points.has(alias.point) || targets.has(alias.target) || names.has(plainName(alias.name))) throw new Error('Duplicate point alias');
    points.add(alias.point);
    targets.add(alias.target);
    names.add(plainName(alias.name));
    if (stableKey(alias) !== stableKey(coordinatePointAlias(proof, alias.point, alias.target)))
      throw new Error('Invalid point alias receipt');
  }
  return immutable(aliases);
}
