import { crossLines } from '../geometry/cross';
import { displayName } from '../math/format';
import { radEq, radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import { vSub } from '../math/vec3';
import type { Scene } from '../model/types';
import { divisionParameterReading } from './constructedPoints';
import { freshPointName } from './helpers';
import type { CarrierRef, KnownPoint } from './planarRatio';
import { routeLabels } from './routes';
import { carrierRef } from './traceSentences';
import type { Face, PlaneTrace } from './traceTypes';
import type { GivenPlane, Pt } from './types';

const HALF = radFromRat(rat(1, 2));

function midpointEnds(scene: Scene, point: Pt): readonly [string, string] | null {
  const def = scene.points.find(({ id }) => id === point.id)?.def;
  if (!def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line')) return null;
  if (!def.a || !def.b) return null;
  const division = divisionParameterReading(def);
  return division && radEq(division.t, HALF) ? [def.a, def.b] : null;
}

/** A given parallel through the shared-apex triangle can use a median crossing on its other ray. */
export function medianParallelTrace(
  field: GivenPlane,
  scene: Scene | undefined,
  faces: readonly Face[],
  target: [Pt, Pt],
  meeting: Pt,
  names: readonly Pt[],
): Extract<PlaneTrace, { ok: true }> | null {
  if (!scene || field.form !== 'parallel-line' || field.through.length !== 2 || field.lines.length !== 1) return null;
  const direction = field.lines[0];
  const apex = target.find(({ id }) => direction.some((point) => point.id === id));
  const vertex = target.find(({ id }) => id !== apex?.id);
  const opposite = direction.find(({ id }) => id !== apex?.id);
  if (!apex || !vertex || !opposite) return null;
  const oppositeEnds = midpointEnds(scene, opposite);
  if (!oppositeEnds) return null;
  for (const midpoint of field.through) {
    const medianVertex = field.through.find(({ id }) => id !== midpoint.id);
    const midpointSide = midpointEnds(scene, midpoint);
    if (!medianVertex || !midpointSide?.includes(vertex.id) || !oppositeEnds.includes(medianVertex.id)) continue;
    const third = midpointSide.find((id) => id !== vertex.id);
    if (
      !third ||
      !oppositeEnds.includes(third) ||
      new Set([apex.id, vertex.id, third, midpoint.id, medianVertex.id, opposite.id]).size !== 6
    )
      continue;
    const face = faces.find((candidate) =>
      [vertex.id, third, medianVertex.id].every((id) => candidate.refs.some((point) => point.id === id)),
    );
    if (!face) continue;
    const crossing = crossLines(
      medianVertex.position,
      vSub(midpoint.position, medianVertex.position),
      vertex.position,
      vSub(opposite.position, vertex.position),
    );
    if (!crossing.ok) continue;
    const name = freshPointName([...names, meeting], ['T', 'X', 'Y', 'Z']);
    const point: Pt = { id: `trace-${name}`, name, position: crossing.at };
    const carrier: CarrierRef = { kind: 'section', points: [apex, vertex, opposite] };
    const known: KnownPoint[] = [
      { point, how: { kind: 'join', through: [medianVertex, midpoint], on: [vertex, opposite], carrier: carrierRef(face) } },
      { point: meeting, how: { kind: 'parallel', through: point, along: direction, on: target, carrier } },
    ];
    return {
      ok: true,
      carrier,
      route: { kind: 'traces', sections: [carrier.points.map(({ id }) => id)] },
      label: routeLabels.tracesAuxiliaryPlanes([carrier.points.map(({ name }) => displayName(name)).join('')]),
      shape: ['aux-plane', 'trace', 'lemma', 'lemma'],
      line: [point, meeting],
      points: known,
      known,
      steps: [],
    };
  }
  return null;
}
