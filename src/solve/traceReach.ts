import { type V3, vEq } from '../math/vec3';
import { nameLabel } from './helpers';
import { Direction, Face, FaceEdge, Introduced, RouteState } from './traceTypes';
import { pointKey } from './traceFaces';
import { directionsFor, premiseDirections } from './traceDirections';

/**
 * The closure of the trace method: which face planes the traces can reach, round by round, from the
 * given points and the directions the definition fixes. A route that leaves the section unreached is
 * refused from here.
 */

export function faceOf(rc: RouteState, index: number): Face {
  return rc.carriers.get(index)!;
}

/**
 * The points of α that reach `target` along a line of a section: from the section to a
 * face or another section holding that line, or from a face to a section. `line` is the
 * target's object for the line, `own` the source's. Face to face is the walk's own.
 */
export function sectionReach(rc: RouteState, target: Face): { at: V3; key: string; line: FaceEdge; source: Face; own: FaceEdge }[] {
  const found: { at: V3; key: string; line: FaceEdge; source: Face; own: FaceEdge }[] = [];
  for (const [lineKey, owners] of rc.lines) {
    const line = owners.get(target.index);
    const at = line ? rc.ctx.edgePoints.get(lineKey) : null;
    if (!line || !at) continue;
    for (const [index, own] of owners) {
      const source = faceOf(rc, index);
      if (index !== target.index && (source.section || target.section)) found.push({ at, key: pointKey(at), line, source, own });
    }
  }
  return found;
}

export function knownIn(rc: RouteState, face: Face): Introduced[] {
  const found = new Map<string, Introduced>();
  for (const intro of rc.ctx.givenIntro) if (intro.given!.memberships.has(face.index)) found.set(intro.key, intro);
  for (const source of rc.ctx.read.faces) {
    if (!rc.traceRound.has(source.index)) continue;
    for (const edge of source.edges) {
      const at = rc.ctx.edgePoints.get(edge.key);
      if (!at) continue;
      const key = pointKey(at);
      const vertex = rc.ctx.vertexKeys.has(key);
      const reaches = vertex ? face.vertices.some((v) => vEq(v, at)) : edge.other === face.index || source.index === face.index;
      if (!reaches || found.has(key)) continue;
      found.set(key, rc.ctx.introduced.get(key) ?? { at, key, label: rc.ctx.labelAt.get(key) ?? nameLabel(''), vertex, onEdge: edge });
    }
  }
  for (const reach of sectionReach(rc, face)) {
    if (!rc.traceRound.has(reach.source.index) || found.has(reach.key)) continue;
    found.set(
      reach.key,
      rc.ctx.introduced.get(reach.key) ?? {
        at: reach.at,
        key: reach.key,
        label: rc.ctx.labelAt.get(reach.key) ?? nameLabel(''),
        vertex: rc.ctx.vertexKeys.has(reach.key),
        onEdge: reach.line,
      },
    );
  }
  return [...found.values()];
}

// A parallel carried from another trace fixes a trace only on a face the plane crosses:
// the trace is then drawn as a side of the section, and the side's ends name it. A premise
// fixes one on any face plane holding a known point — on a face the plane does not cross,
// the trace is drawn for its meetings with the lines of the edges, which reach the
// neighbours (a plane through A₁ parallel to AD₁ meets the plane of AA₁D₁D beyond D₁).
// A section is never a side of the section: only a premise fixes a direction in it.
export function directionsOn(rc: RouteState, face: Face, usable: (carrier: Face) => boolean): Direction[] {
  return rc.ctx.sideOf.has(face.index) ? directionsFor(rc.ctx, face, usable) : premiseDirections(rc.ctx, face);
}

export function parallelReady(rc: RouteState, face: Face): boolean {
  return knownIn(rc, face).length >= 1 && directionsOn(rc, face, (carrier) => rc.traceRound.has(carrier.index)).length > 0;
}
