import { tr } from '../i18n/messages';
import { planeFromPoints, type Plane } from '../geometry/section';
import { plainName, radToPlain } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, insideConvex, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { faceRefsForDisplay } from '../model/sceneNames';
import { namedPlane, planeLabel } from './planeNames';
import { nameLabel, type PolygonLabel } from './helpers';
import { type Cue, type Pt, type SolutionStep, type SolveInput } from './types';
import { Face, FaceEdge, Membership, NAME_ORDER } from './traceTypes';

/**
 * The faces the trace method argues on, read from the closed surface, and the exact geometry it asks
 * of them: which line, plane or face a point belongs to, and the cycle the sides of a section form.
 */

export function pointKey(p: V3): string {
  return `${radToPlain(p.x)}|${radToPlain(p.y)}|${radToPlain(p.z)}`;
}

export function onLine(edge: { from: V3; to: V3 }, p: V3): boolean {
  return vIsZero(vCross(vSub(p, edge.from), vSub(edge.to, edge.from)));
}

/** On the closed segment; assumes `onLine`. Exact, without a division. */
export function withinSegment(edge: { from: V3; to: V3 }, p: V3): boolean {
  const leg = vSub(edge.to, edge.from);
  return radSign(vDot(vSub(p, edge.from), leg)) >= 0 && radSign(vDot(vSub(p, edge.to), leg)) <= 0;
}

export function inPlane(face: Face, p: V3): boolean {
  return radIsZero(vDot(face.plane.normal, vSub(p, face.plane.point)));
}

/** Strictly inside the convex face; assumes the point is in the plane and on no edge line. */
const insideFace = (face: Face, p: V3): boolean => insideConvex(face.vertices, face.plane.normal, p, { strict: true });

export function membership(face: Face, p: V3): Membership | null {
  if (!inPlane(face, p)) return null;
  if (face.vertices.some((v) => vEq(v, p))) return { kind: 'vertex' };
  for (const edge of face.edges) {
    if (onLine(edge, p)) return { kind: withinSegment(edge, p) ? 'edge' : 'edge-line', edge };
  }
  return insideFace(face, p) ? { kind: 'face' } : null;
}

export function joinNames(names: readonly PolygonLabel[]): PolygonLabel {
  return { tex: names.map((n) => n.tex).join(''), display: names.map((n) => n.display).join('') };
}

/** The longest figure a section line writes out letter by letter: a cube, or a pyramid on a hexagon, no more. */
const MAX_NAMED_FIGURE = 8;

/**
 * The figure written as the string of its vertices, in the order the scene lists them
 * (`ABCDA₁B₁C₁D₁`), for the line «α ∩ ABCDA₁B₁C₁D₁ = BKMC₁». Null when the figure has more than
 * `MAX_NAMED_FIGURE` vertices or a vertex carries no letter: the line then names the section alone.
 */
export function figureLabel(faces: readonly V3[][], known: readonly Pt[]): PolygonLabel | null {
  const corners = new Map<string, V3>();
  for (const corner of faces.flat()) corners.set(pointKey(corner), corner);
  if (corners.size > MAX_NAMED_FIGURE) return null;
  const named: { index: number; label: PolygonLabel }[] = [];
  for (const corner of corners.values()) {
    const index = known.findIndex((point) => vEq(point.position, corner));
    if (index < 0) return null;
    named.push({ index, label: nameLabel(known[index].name) });
  }
  return joinNames(named.sort((left, right) => left.index - right.index).map((entry) => entry.label));
}

/**
 * The faces with everything the argument names: vertex letters, the edge shared with each
 * neighbour, the plane. Null with the reason when the figure cannot be read this way.
 */
export function readFaces(
  input: SolveInput,
  faces: readonly V3[][],
  chooseOther: string,
): { ok: true; faces: Face[] } | { ok: false; error: string } {
  const named = input.allPoints ?? [];
  const nameAt = (p: V3): Pt | undefined => named.find((point) => vEq(point.position, p));
  const built: Face[] = [];
  const owners = new Map<string, number[]>();
  for (const [index, vertices] of faces.entries()) {
    const points = vertices.map(nameAt);
    if (points.some((point) => point === undefined)) {
      return {
        ok: false,
        error: tr('Не все вершины фигуры названы: метод следов записывает грани по именам вершин. {{0}}', [chooseOther]),
      };
    }
    const ids = points.map((point) => point!.id);
    const ordered = input.scene ? faceRefsForDisplay(input.scene, ids) : ids;
    const byId = new Map(points.map((point) => [point!.id, point!]));
    const cycle = ordered.length === ids.length && ordered.every((id) => byId.has(id)) ? ordered : ids;
    let plane: Plane | null = null;
    for (let i = 0; i < vertices.length && !plane; i += 1) {
      for (let j = i + 1; j < vertices.length && !plane; j += 1) {
        for (let k = j + 1; k < vertices.length && !plane; k += 1) plane = planeFromPoints(vertices[i], vertices[j], vertices[k]);
      }
    }
    if (!plane) return { ok: false, error: tr('У фигуры есть вырожденная грань: метод следов не может работать с её плоскостью.') };
    const edges: FaceEdge[] = vertices.map((from, i) => {
      const to = vertices[(i + 1) % vertices.length];
      const key = [pointKey(from), pointKey(to)].sort().join('#');
      owners.set(key, [...(owners.get(key) ?? []), index]);
      const fromName = points[i]!.name;
      const toName = points[(i + 1) % vertices.length]!.name;
      const first = NAME_ORDER.compare(plainName(fromName), plainName(toName)) <= 0;
      const [a, b] = first ? [fromName, toName] : [toName, fromName];
      return {
        key,
        from,
        to,
        name: joinNames([nameLabel(a), nameLabel(b)]),
        fromName: nameLabel(fromName),
        toName: nameLabel(toName),
        other: -1,
      };
    });
    const refs = namedPlane(vertices, input.planeNames) ?? cycle.map((id) => byId.get(id)!);
    built.push({
      index,
      vertices,
      plane,
      edges,
      name: planeLabel(vertices, input) ?? joinNames(cycle.map((id) => nameLabel(byId.get(id)!.name))),
      refs,
    });
  }
  for (const face of built) {
    for (const edge of face.edges) {
      const both = owners.get(edge.key) ?? [];
      if (both.length !== 2) {
        return {
          ok: false,
          error: input.surfaceError ?? tr('Поверхность фигуры не замкнута: каждое ребро должно принадлежать ровно двум граням.'),
        };
      }
      edge.other = both[0] === face.index ? both[1] : both[0];
    }
  }
  return { ok: true, faces: built };
}

/** The closing part every trace construction shares: the polygon's cues and its «Вершины сечения» step. */
export function verticesStep(
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  purpose: string,
): { step: SolutionStep; polygonCue: Cue; corners: Cue[] } {
  const polygonCue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const corners: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const step: SolutionStep = {
    id: 'traces-vertices',
    title: tr('Вершины сечения'),
    lines: [labels.map((label) => label.tex).join('\\to ')],
    note: tr('Каждая вершина сечения — заданная точка или найденное пересечение следа с ребром. Перечисляем их в порядке обхода. {{0}}', [
      purpose,
    ]),
    cues: [polygonCue, ...corners],
  };
  return { step, polygonCue, corners };
}

/** The sides in one cycle, each sharing an endpoint with the next; null if they do not form one. */
export function chainSides<S extends { a: V3; b: V3 }>(sides: readonly S[]): S[] | null {
  if (sides.length < 3) return null;
  const order: S[] = [sides[0]];
  const used = new Set<S>([sides[0]]);
  let at = sides[0].b;
  while (order.length < sides.length) {
    const next = sides.find((side) => !used.has(side) && (vEq(side.a, at) || vEq(side.b, at)));
    if (!next) return null;
    used.add(next);
    order.push(next);
    at = vEq(next.a, at) ? next.b : next.a;
  }
  return vEq(at, sides[0].a) ? order : null;
}
