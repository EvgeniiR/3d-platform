/**
 * The trace method («Метод следов»): the section of a polyhedron built the way it is
 * built at the board, one face plane at a time.
 *
 * The cutting plane α is given by three points. Two of them in the plane of one face
 * fix the *trace* of α on that plane — the line through them lies in both planes — and
 * inside the face the trace is a side of the section. Where the trace meets the line of
 * an edge of that face, the meeting point lies on a line that belongs to the plane of the
 * neighbouring face too, so the neighbour's plane now holds a point of α; with a second
 * one the neighbour's trace is known, and so on, face after face, until the polygon
 * closes. Every point the class is shown is justified by exactly that: it is the meeting
 * point of two lines of one face plane, and it lies on a line shared by two face planes.
 *
 * One known point is enough where the figure fixes the trace's direction, as it is done at
 * the board. If the cutting plane contains a segment between vertices — an edge, or a
 * diagonal of a face — that the figure's definition makes parallel to an edge of a face,
 * it meets that face's plane in a line parallel to both (a plane through a line parallel
 * to another plane cuts it in a parallel line). If the trace on a face is known and the figure makes another face parallel to
 * it, the trace there is parallel to the first (two parallel planes are cut by a third in
 * parallel lines). Which parallels the figure states is read from its template
 * (`figureParallels.ts`); an edited or free-form polyhedron states none, and its sections
 * are built from pairs of points alone.
 *
 * The construction is exact throughout (`crossPlane`, `crossLines`), and its final polygon
 * is compared with the exact section `crossSection` computes: the method refuses rather
 * than present a construction that reached a different polygon (D-069).
 *
 * What the method does not do is draw an auxiliary plane of its own — a diagonal section
 * through a point, an internal projection — or derive a parallel by similarity: where a
 * face plane can be reached only that way, the method says which face plane it could not
 * reach and what it had there, and the geometric or the coordinate argument stays
 * available (D-091).
 */

import { crossLines, crossPlane } from '../geometry/cross';
import { crossSection, planeFromPoints, type Plane } from '../geometry/section';
import { displayName, escapeName, lengthAnswer, plainName, radToPlain, vecToTex } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { faceRefsForDisplay } from '../model/scene';
import { parallelFaceIndices, parallelFacesReason, parallelSegmentsReason, readFigure } from './figureParallels';
import { labelPolygon, nameLabel, polygonAreaLines, sectionAreaNote, type PolygonLabel } from './helpers';
import { faceView } from './stepViews';
import type { SolveInput } from './solvers';
import { FIGURE_TARGET, getTaskSpec, usesBodyFormulas, type Cue, type Pt, type SolutionStep, type SolveOutcome, type StepView, type TaskKind } from './types';

/** The refusals a caller can recognise (the sweep in `traces.test.ts` tells them apart). */
export const TRACE_NO_START = 'Ни одна пара из точек';
export const TRACE_STUCK = 'След на грани';
export const TRACE_INEXPRESSIBLE = 'Точку пересечения следа с прямой ребра не удалось выразить точно';
const CHOOSE_OTHER = 'Выберите геометрический или координатно-векторный метод.';
/** A defect of the construction, never shown as a step: the drawing would claim what the model denies (D-069). */
const MISMATCH = `Построение методом следов не совпало с точным сечением. ${CHOOSE_OTHER}`;
const INEXPRESSIBLE = `${TRACE_INEXPRESSIBLE} в поддерживаемых радикалах. Выберите координатно-векторный метод.`;

const NAME_ORDER = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });
/** Auxiliary trace points: one family, its base letter chosen so that the family starts at the bare letter. */
const AUX_FAMILIES = ['X', 'Y', 'Z', 'T', 'L', 'W'];

function pointKey(p: V3): string {
  return `${radToPlain(p.x)}|${radToPlain(p.y)}|${radToPlain(p.z)}`;
}

interface FaceEdge {
  key: string;
  from: V3;
  to: V3;
  /** Both ends, in the order a textbook writes the edge. */
  name: PolygonLabel;
  fromName: PolygonLabel;
  toName: PolygonLabel;
  /** The face across this edge. */
  other: number;
}

interface Face {
  index: number;
  vertices: V3[];
  plane: Plane;
  edges: FaceEdge[];
  name: PolygonLabel;
}

type Membership =
  | { kind: 'vertex' }
  | { kind: 'edge'; edge: FaceEdge }
  | { kind: 'edge-line'; edge: FaceEdge }
  | { kind: 'face' };

/** A point of α the construction has said something about, with the letter it goes by. */
interface Introduced {
  at: V3;
  key: string;
  label: PolygonLabel;
  /** A vertex of the figure. */
  vertex: boolean;
  /** The edge line this point was found on, when it is not a vertex and not a given point. */
  onEdge?: FaceEdge;
  given?: { point: Pt; memberships: Map<number, Membership> };
}

/** A segment between two vertices of the figure: an edge, or a diagonal of a face. */
type Segment = Pick<FaceEdge, 'from' | 'to' | 'name'>;

/**
 * Why the trace on a face has a known direction: α contains `edge` — an edge or a face
 * diagonal, the trace of the carrier face — which the figure makes parallel to the face's
 * own edge `along`; or the
 * carrier is a face the figure makes parallel to this one, and its trace is known.
 */
type Direction =
  | { kind: 'line'; carrier: Face; reason: string; edge: Segment; along: FaceEdge }
  | { kind: 'faces'; carrier: Face; reason: string };

/**
 * A point the construction found on the line of an edge: what the property sweep checks.
 * A `vertex` of the figure, a `corner` of the section inside an edge, or an `aux` point
 * on the continuation of an edge, outside the figure.
 */
export interface BuiltPoint {
  at: V3;
  label: PolygonLabel;
  edge: [V3, V3];
  kind: 'vertex' | 'corner' | 'aux';
}

export type TraceOutcome =
  | { ok: true; steps: SolutionStep[]; polygon: V3[]; labels: PolygonLabel[]; built: BuiltPoint[] }
  | { ok: false; error: string };

function onLine(edge: { from: V3; to: V3 }, p: V3): boolean {
  return vIsZero(vCross(vSub(p, edge.from), vSub(edge.to, edge.from)));
}

/** On the closed segment; assumes `onLine`. Exact, without a division. */
function withinSegment(edge: { from: V3; to: V3 }, p: V3): boolean {
  const leg = vSub(edge.to, edge.from);
  return radSign(vDot(vSub(p, edge.from), leg)) >= 0 && radSign(vDot(vSub(p, edge.to), leg)) <= 0;
}

function inPlane(face: Face, p: V3): boolean {
  return radIsZero(vDot(face.plane.normal, vSub(p, face.plane.point)));
}

/** Strictly inside the convex face; assumes the point is in the plane and on no edge line. */
function insideFace(face: Face, p: V3): boolean {
  let sign = 0;
  for (const edge of face.edges) {
    const s = radSign(vDot(vCross(vSub(edge.to, edge.from), vSub(p, edge.from)), face.plane.normal));
    if (s === 0) return false;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function membership(face: Face, p: V3): Membership | null {
  if (!inPlane(face, p)) return null;
  if (face.vertices.some((v) => vEq(v, p))) return { kind: 'vertex' };
  for (const edge of face.edges) {
    if (onLine(edge, p)) return { kind: withinSegment(edge, p) ? 'edge' : 'edge-line', edge };
  }
  return insideFace(face, p) ? { kind: 'face' } : null;
}

function joinNames(names: readonly PolygonLabel[]): PolygonLabel {
  return { tex: names.map((n) => n.tex).join(''), display: names.map((n) => n.display).join('') };
}

/**
 * The faces with everything the argument names: vertex letters, the edge shared with each
 * neighbour, the plane. Null with the reason when the figure cannot be read this way.
 */
function readFaces(input: SolveInput, faces: readonly V3[][]): { ok: true; faces: Face[] } | { ok: false; error: string } {
  const named = input.allPoints ?? [];
  const nameAt = (p: V3): Pt | undefined => named.find((point) => vEq(point.position, p));
  const built: Face[] = [];
  const owners = new Map<string, number[]>();
  for (const [index, vertices] of faces.entries()) {
    const points = vertices.map(nameAt);
    if (points.some((point) => point === undefined)) {
      return { ok: false, error: `Не все вершины фигуры названы: метод следов записывает грани по именам вершин. ${CHOOSE_OTHER}` };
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
    if (!plane) return { ok: false, error: 'У фигуры есть вырожденная грань: метод следов не может работать с её плоскостью.' };
    const edges: FaceEdge[] = vertices.map((from, i) => {
      const to = vertices[(i + 1) % vertices.length];
      const key = [pointKey(from), pointKey(to)].sort().join('#');
      owners.set(key, [...(owners.get(key) ?? []), index]);
      const fromName = points[i]!.name;
      const toName = points[(i + 1) % vertices.length]!.name;
      const first = NAME_ORDER.compare(plainName(fromName), plainName(toName)) <= 0;
      const [a, b] = first ? [fromName, toName] : [toName, fromName];
      return { key, from, to, name: joinNames([nameLabel(a), nameLabel(b)]), fromName: nameLabel(fromName), toName: nameLabel(toName), other: -1 };
    });
    built.push({ index, vertices, plane, edges, name: joinNames(cycle.map((id) => nameLabel(byId.get(id)!.name))) });
  }
  for (const face of built) {
    for (const edge of face.edges) {
      const both = owners.get(edge.key) ?? [];
      if (both.length !== 2) {
        return { ok: false, error: input.surfaceError ?? 'Поверхность фигуры не замкнута: у ребра должно быть ровно две грани.' };
      }
      edge.other = both[0] === face.index ? both[1] : both[0];
    }
  }
  return { ok: true, faces: built };
}

function polygonName(count: number): string {
  const names: Record<number, string> = {
    3: 'треугольник', 4: 'четырёхугольник', 5: 'пятиугольник', 6: 'шестиугольник', 7: 'семиугольник', 8: 'восьмиугольник',
  };
  return names[count] ?? `${count}-угольник`;
}

/** The steps that close every trace construction: the polygon, its coordinates, its area. */
function measurementSteps(polygon: readonly V3[], labels: readonly PolygonLabel[]): { steps: SolutionStep[]; answerTex: string; cues: Cue[] } {
  const polygonCue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const corners: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const kindName = polygonName(polygon.length);
  const name = labels.map((label) => label.display).join('');
  const vertices: SolutionStep = {
    id: 'traces-vertices',
    title: 'Вершины сечения',
    lines: polygon.map((point, index) => `${labels[index].tex}${vecToTex(point)}`),
    note: `Каждая вершина сечения — заданная точка или точка пересечения следа с ребром, и её координаты вычислены точно из этого пересечения. По координатам вершин считаем площадь: сечение — ${kindName} ${name}.`,
    cues: [polygonCue, ...corners],
  };
  const derivation = polygonAreaLines(labels.map((label) => label.tex), polygon);
  const area: SolutionStep = {
    id: 'section-area',
    title: 'Площадь сечения',
    lines: derivation.lines,
    note: sectionAreaNote(labels[0].display, polygon.length),
    cues: [polygonCue],
  };
  return { steps: [vertices, area], answerTex: `S = ${lengthAnswer(derivation.area)}`, cues: [polygonCue, ...corners] };
}

/**
 * The construction itself: the steps up to the closed polygon, or the reason there are none.
 *
 * `input.faces` must be the faces of the polyhedron and `input.slots.plane` its three points;
 * the caller has already checked that the three points are not collinear.
 */
export function traceConstruction(input: SolveInput): TraceOutcome {
  const given = input.slots.plane;
  const faces = input.faces ?? [];
  if (faces.length === 0) {
    return { ok: false, error: input.surfaceError ?? 'Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин' };
  }
  const alpha = planeFromPoints(given[0].position, given[1].position, given[2].position);
  if (!alpha) return { ok: false, error: 'Три точки лежат на одной прямой — плоскость не определена' };
  const cut = crossSection(faces, alpha);
  if (!cut.ok) return { ok: false, error: cut.error };
  if (cut.section.kind !== 'polygon') {
    return { ok: false, error: `Плоскость касается многогранника ${cut.section.kind === 'point' ? 'в точке' : 'по ребру'}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.` };
  }
  const read = readFaces(input, faces);
  if (!read.ok) return read;
  const polygon = cut.section.polygon;

  // ─── letters ───
  const known: Pt[] = [...(input.allPoints ?? [])];
  for (const point of given) if (!known.some((p) => p.id === point.id)) known.push(point);
  const reserved = new Set(known.map((point) => plainName(point.name)));
  const sectionLabels = labelPolygon(polygon, (at) => known.find((point) => vEq(point.position, at))?.name ?? null, reserved);
  const labelAt = new Map(polygon.map((at, index) => [pointKey(at), sectionLabels[index]]));
  for (const label of sectionLabels) reserved.add(plainName(label.display));
  const family = AUX_FAMILIES.find((letter) => !reserved.has(letter)) ?? AUX_FAMILIES[0];
  /** A fresh supply of auxiliary letters, one per walk: each tried walk names its points from the start. */
  const auxLetters = (): (() => PolygonLabel) => {
    const taken = new Set(reserved);
    let auxIndex = 0;
    return () => {
      let name = family;
      while (taken.has(plainName(name))) name = `${family}${++auxIndex}`;
      taken.add(plainName(name));
      return nameLabel(name);
    };
  };
  const alphaTex = `(${given.map((point) => escapeName(point.name)).join('')})`;
  const alphaDisplay = given.map((point) => displayName(point.name)).join('');

  // ─── the given points and where they are known to lie ───
  const introduced = new Map<string, Introduced>();
  const vertexKeys = new Set(faces.flat().map(pointKey));
  const givenIntro: Introduced[] = given.map((point) => {
    const memberships = new Map<number, Membership>();
    for (const face of read.faces) {
      const where = membership(face, point.position);
      if (where) memberships.set(face.index, where);
    }
    const intro: Introduced = { at: point.position, key: pointKey(point.position), label: nameLabel(point.name), vertex: vertexKeys.has(pointKey(point.position)), given: { point, memberships } };
    introduced.set(intro.key, intro);
    return intro;
  });
  const faceOf = (index: number): Face => read.faces[index];

  // ─── the plane through a face: the section is that face ───
  if (cut.section.coincidesWithFace) {
    const face = read.faces.find((candidate) => candidate.vertices.every((v) => polygon.some((p) => vEq(p, v))) && polygon.every((p) => candidate.vertices.some((v) => vEq(p, v))));
    if (!face) return { ok: false, error: MISMATCH };
    const outside = givenIntro.find((intro) => !intro.given!.memberships.has(face.index));
    if (outside) {
      return { ok: false, error: `Плоскость совпадает с плоскостью грани ${face.name.display}, но точка ${outside.label.display} не лежит ни на этой грани, ни на прямой её ребра — методу следов нечем обосновать совпадение. Выберите координатно-векторный метод.` };
    }
    const step: SolutionStep = {
      id: 'traces-face',
      title: `Плоскость совпадает с гранью ${face.name.display}`,
      lines: [
        `\\alpha=${alphaTex}`,
        ...givenIntro.map((intro) => membershipLine(intro, face)),
        `\\alpha=(${face.name.tex}),\\qquad \\alpha\\cap\\mathcal P=${face.name.tex}`,
      ],
      note: `Три точки секущей плоскости лежат в плоскости грани ${face.name.display}, а через три точки, не лежащие на одной прямой, проходит единственная плоскость — значит α совпадает с плоскостью этой грани. Выпуклый многогранник лежит по одну сторону от плоскости грани, поэтому сечение — сама грань ${face.name.display}.`,
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return { ok: true, steps: [step], polygon, labels: sectionLabels, built: [] };
  }

  // ─── where α meets the line of every edge ───
  const edgePoints = new Map<string, V3 | null>();
  let inexpressible = false;
  for (const face of read.faces) {
    for (const edge of face.edges) {
      if (edgePoints.has(edge.key)) continue;
      const hit = crossPlane(edge.from, vSub(edge.to, edge.from), alpha);
      if (hit.ok) edgePoints.set(edge.key, hit.at);
      else {
        if (hit.why === 'inexpressible') inexpressible = true;
        edgePoints.set(edge.key, null);
      }
    }
  }

  // ─── the sides of the section, one per crossed face ───
  interface Side { a: V3; b: V3; faces: number[] }
  const sideOf = new Map<number, [V3, V3]>();
  const sides: Side[] = [];
  for (const face of read.faces) {
    const inside: V3[] = [];
    for (const edge of face.edges) {
      const at = edgePoints.get(edge.key);
      if (at && withinSegment(edge, at) && !inside.some((p) => vEq(p, at))) inside.push(at);
    }
    if (inside.length !== 2) continue;
    sideOf.set(face.index, [inside[0], inside[1]]);
    const twin = sides.find((side) => (vEq(side.a, inside[0]) && vEq(side.b, inside[1])) || (vEq(side.a, inside[1]) && vEq(side.b, inside[0])));
    if (twin) twin.faces.push(face.index);
    else sides.push({ a: inside[0], b: inside[1], faces: [face.index] });
  }

  // ─── the parallels the figure states by its definition ───
  const figure = readFigure(input.scene, faces);
  const templateIndex = (at: V3): number => figure?.vertices.findIndex((v) => vEq(v, at)) ?? -1;
  const vertexName = (index: number): string => {
    const at = figure?.vertices[index];
    const point = at && known.find((candidate) => vEq(candidate.position, at));
    return point ? displayName(point.name) : '';
  };
  const segmentName = (p: V3, q: V3): PolygonLabel => {
    const [first, second] = [p, q].map((at) => known.find((point) => vEq(point.position, at))!.name);
    return NAME_ORDER.compare(plainName(first), plainName(second)) <= 0 ? joinNames([nameLabel(first), nameLabel(second)]) : joinNames([nameLabel(second), nameLabel(first)]);
  };
  const segmentsParallel = (first: Segment, second: Segment): string | null => (figure
    ? parallelSegmentsReason(figure, [templateIndex(first.from), templateIndex(first.to)], [templateIndex(second.from), templateIndex(second.to)], vertexName)
    : null);
  const parallelFaces = new Map<number, { other: Face; reason: string }[]>();
  if (figure) {
    const faceAt = (indices: readonly number[]) => read.faces.find((face) => face.vertices.length === indices.length && indices.every((index) => face.vertices.some((v) => vEq(v, figure.vertices[index]))));
    for (const [one, two] of parallelFaceIndices(figure.templateId, figure.vertices.length, true)) {
      const first = faceAt(one);
      const second = faceAt(two);
      if (!first || !second) continue;
      const reason = parallelFacesReason(figure, one);
      parallelFaces.set(first.index, [...(parallelFaces.get(first.index) ?? []), { other: second, reason }]);
      parallelFaces.set(second.index, [...(parallelFaces.get(second.index) ?? []), { other: first, reason }]);
    }
  }
  const inAlpha = (p: V3): boolean => radIsZero(vDot(alpha.normal, vSub(p, alpha.point)));
  /**
   * The segments between vertices of one face that lie in α — edges and diagonals — each
   * with the faces whose trace it is: two for an edge, one for a diagonal.
   */
  const alphaChords: { chord: Segment; owners: Face[] }[] = [];
  for (const face of read.faces) {
    const corners = face.vertices.filter(inAlpha);
    for (let i = 0; i < corners.length; i += 1) {
      for (let j = i + 1; j < corners.length; j += 1) {
        const existing = alphaChords.find(({ chord }) => (vEq(chord.from, corners[i]) && vEq(chord.to, corners[j])) || (vEq(chord.from, corners[j]) && vEq(chord.to, corners[i])));
        if (existing) existing.owners.push(face);
        else alphaChords.push({ chord: { from: corners[i], to: corners[j], name: segmentName(corners[i], corners[j]) }, owners: [face] });
      }
    }
  }

  /**
   * What fixes the direction of the trace on `face` from a trace already known elsewhere:
   * a segment of α between vertices parallel to an edge of the face, or a face parallel to
   * this one. The
   * carrier is the face whose trace supplies the line; `usable` says which carriers count.
   */
  const directionsFor = (face: Face, usable: (carrier: Face) => boolean): Direction[] => {
    const found: Direction[] = [];
    for (const { chord: edge, owners } of alphaChords) {
      if (inPlane(face, edge.from) && inPlane(face, edge.to)) continue;
      for (const along of face.edges) {
        const reason = segmentsParallel(edge, along);
        if (!reason) continue;
        for (const carrier of owners) if (usable(carrier)) found.push({ kind: 'line', carrier, reason, edge, along });
      }
    }
    for (const { other, reason } of parallelFaces.get(face.index) ?? []) if (usable(other)) found.push({ kind: 'faces', carrier: other, reason });
    return found;
  };

  // ─── the closure: which face planes the trace method can reach ───
  const traceRound = new Map<number, number>();
  const knownIn = (face: Face): Introduced[] => {
    const found = new Map<string, Introduced>();
    for (const intro of givenIntro) if (intro.given!.memberships.has(face.index)) found.set(intro.key, intro);
    for (const source of read.faces) {
      if (!traceRound.has(source.index)) continue;
      for (const edge of source.edges) {
        const at = edgePoints.get(edge.key);
        if (!at) continue;
        const key = pointKey(at);
        const vertex = vertexKeys.has(key);
        const reaches = vertex ? face.vertices.some((v) => vEq(v, at)) : edge.other === face.index || source.index === face.index;
        if (!reaches || found.has(key)) continue;
        found.set(key, introduced.get(key) ?? { at, key, label: labelAt.get(key) ?? nameLabel(''), vertex, onEdge: edge });
      }
    }
    return [...found.values()];
  };
  // A parallel fixes a trace only on a face the plane crosses: the trace is then drawn as a
  // side of the section, and the side's ends name it.
  const parallelReady = (face: Face): boolean => sideOf.has(face.index) && knownIn(face).length >= 1
    && directionsFor(face, (carrier) => traceRound.has(carrier.index)).length > 0;
  for (let round = 0; ; round += 1) {
    const fresh = read.faces.filter((face) => !traceRound.has(face.index) && (knownIn(face).length >= 2 || parallelReady(face)));
    if (fresh.length === 0) break;
    for (const face of fresh) traceRound.set(face.index, round);
  }

  // ─── refusals the closure decides ───
  if (![...traceRound.values()].some((round) => round === 0)) {
    return { ok: false, error: `${TRACE_NO_START} ${alphaDisplay} не лежит в одной грани многогранника: методу следов не с чего начать — первый след нужно строить вспомогательной плоскостью (внутренним проектированием). ${CHOOSE_OTHER}` };
  }
  const chained = chainSides(sides);
  if (!chained) return { ok: false, error: MISMATCH };
  const unreachable = chained.find((side) => !side.faces.some((index) => traceRound.has(index)));
  if (unreachable) {
    const face = faceOf(unreachable.faces[0]);
    const have = knownIn(face);
    if (inexpressible) return { ok: false, error: INEXPRESSIBLE };
    const lacking = `${TRACE_STUCK} ${face.name.display} не строится: в плоскости этой грани`;
    const beyond = 'Продолжить можно параллельной прямой, которую нужно доказать отдельно (например, подобием), или вспомогательной плоскостью, а этих построений метод следов не делает.';
    if (have.length === 0) return { ok: false, error: `${lacking} не найдено ни одной точки секущей плоскости: построенные следы до неё не доходят. ${beyond} ${CHOOSE_OTHER}` };
    const point = have[0].label.display || `точка на прямой ${have[0].onEdge?.name.display ?? ''}`.trim();
    return { ok: false, error: `${lacking} известна только одна точка секущей плоскости — ${point}, а направления следа нет: в секущей плоскости не найдено ни ребра, параллельного по определению фигуры ребру этой грани, ни следа на грани, параллельной этой. ${beyond} ${CHOOSE_OTHER}` };
  }

  // ─── the walk ───
  const pairs: [number, number][] = [[0, 1], [0, 2], [1, 2]];
  const startIndex = pairs.map(([i, j]) => chained.findIndex((side) => side.faces.some((f) => givenIntro[i].given!.memberships.has(f) && givenIntro[j].given!.memberships.has(f)))).find((index) => index >= 0)
    ?? Math.max(0, chained.findIndex((side) => side.faces.some((f) => traceRound.get(f) === 0)));
  interface Walk { steps: SolutionStep[]; built: BuiltPoint[]; failure: string | null; outOfTurn: number }
  /**
   * One walk around the section from the starting side, forward or backward along the
   * cycle of sides. Each walk starts from a clean board: its own points, its own letters.
   */
  const walk = (forward: boolean): Walk => {
    const onBoard = new Map(introduced);
    const allocateAux = auxLetters();
    let outOfTurn = 0;
    const steps: SolutionStep[] = [];
    /**
     * A trace drawn on the board: a point of it, its direction, its name and the points
     * marked on it, and how another step refers to it — by the side of the section it gives
     * inside its face, or by the whole stretch drawn when the face is not crossed.
     */
    interface Trace { at: V3; direction: V3; tex: string; display: string; extent: Introduced[]; shown: { tex: string; display: string; from: V3; to: V3 } }
    const emitted = new Map<number, Trace>();
    const foundSides: [V3, V3][] = [];
    const built: BuiltPoint[] = [];
    let first = true;
    const outline = (face: Face): Cue => ({ kind: 'polygon', points: face.vertices, color: 'aux' });
    const previousSides = (): Cue[] => foundSides.map(([from, to]) => ({ kind: 'segment', from, to, color: 'result' }));
    const pointCue = (intro: Introduced, color: Cue['color']): Cue => ({ kind: 'point', at: intro.at, label: intro.label.display, color });
    /** The farthest two of the points standing on one line — exactly, by the sign of a dot product. */
    const extremes = (points: readonly Introduced[], direction: V3): [Introduced, Introduced] => {
      let lo = points[0];
      let hi = points[0];
      for (const point of points) {
        if (radSign(vDot(vSub(point.at, lo.at), direction)) < 0) lo = point;
        if (radSign(vDot(vSub(point.at, hi.at), direction)) > 0) hi = point;
      }
      return [lo, hi];
    };
    const introduce = (at: V3, onEdge: FaceEdge | undefined): Introduced => {
      const key = pointKey(at);
      const existing = onBoard.get(key);
      if (existing) return existing;
      const vertex = vertexKeys.has(key);
      const scene = known.find((point) => vEq(point.position, at));
      const label = scene ? nameLabel(scene.name) : labelAt.get(key) ?? allocateAux();
      const intro: Introduced = { at, key, label, vertex, ...(vertex ? {} : { onEdge }) };
      onBoard.set(key, intro);
      if (onEdge) built.push({ at, label, edge: [onEdge.from, onEdge.to], kind: vertex ? 'vertex' : withinSegment(onEdge, at) ? 'corner' : 'aux' });
      return intro;
    };

    /** The step that continues an edge of `source` to where its trace meets the edge's line. */
    const continueEdge = (source: Face, edge: FaceEdge, at: V3): Introduced | null => {
      const recipe = emitted.get(source.index)!;
      const direction = recipe.direction;
      const meet = crossLines(recipe.at, direction, edge.from, vSub(edge.to, edge.from));
      if (!meet.ok || !vEq(meet.at, at)) return null;
      // A point inside the edge is a vertex of the section, named by the step of the face
      // whose side ends there; reaching this line with one is a defect, not a construction.
      if (!vertexKeys.has(pointKey(at)) && withinSegment(edge, at)) return null;
      const point = introduce(at, edge);
      const other = faceOf(edge.other);
      const trace = recipe.tex;
      const traceDisplay = recipe.display;
      const [lo, hi] = extremes(recipe.extent, direction);
      const nearestOnTrace = radSign(vDot(vSub(at, lo.at), direction)) < 0 ? lo : hi;
      const beyondTo = radSign(vDot(vSub(at, edge.to), vSub(edge.to, edge.from))) > 0;
      const nearerEnd = beyondTo ? { at: edge.to, name: edge.toName } : { at: edge.from, name: edge.fromName };
      const side = sideOf.get(source.index);
      recipe.extent.push(point);
      if (point.vertex) {
        steps.push({
          id: `traces-through-${plainName(point.label.display)}`,
          title: `След ${traceDisplay} проходит через вершину ${point.label.display}`,
          lines: [`${trace}\\cap ${edge.name.tex}=${point.label.tex}`, `${point.label.tex}\\in\\alpha`],
          note: `Прямая ${traceDisplay} — след секущей плоскости на плоскости грани ${source.name.display}, все её точки лежат в α. Она проходит через вершину ${point.label.display} на ребре ${edge.name.display}, поэтому ${point.label.display} принадлежит секущей плоскости.`,
          cues: [outline(source), ...previousSides(), { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true }, pointCue(point, 'result')],
          defines: point.label.display,
          view: onFace(source),
        });
        return point;
      }
      steps.push({
        id: `traces-continue-${plainName(edge.fromName.display)}-${plainName(edge.toName.display)}`,
        title: `Продолжаем ребро ${edge.name.display}`,
        lines: [`${trace}\\cap ${edge.name.tex}=${point.label.tex}`, `${point.label.tex}\\in ${edge.name.tex}\\subset(${other.name.tex})`],
        note: `Прямые ${traceDisplay} и ${edge.name.display} лежат в плоскости грани ${source.name.display} и не параллельны, поэтому пересекаются: продолжаем ребро ${edge.name.display} за ${nearerEnd.name.display} до точки ${point.label.display}. Прямая ${edge.name.display} лежит и в плоскости грани ${other.name.display}, значит ${point.label.display} — точка секущей плоскости в плоскости этой грани.`,
        cues: [
          outline(source),
          ...previousSides(),
          ...(side ? [{ kind: 'segment', from: side[0], to: side[1], color: 'result' } as Cue] : [{ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true } as Cue]),
          { kind: 'segment', from: nearestOnTrace.at, to: at, color: 'a', dashed: true },
          { kind: 'segment', from: nearerEnd.at, to: at, color: 'b', dashed: true, label: `${nearerEnd.name.display}${point.label.display}` },
          pointCue(point, 'result'),
        ],
        defines: point.label.display,
        view: onFace(source),
      });
      return point;
    };

    /**
     * A candidate point for the trace on `face`, with what it would cost the class to reach
     * it: nothing for a given point, 1 for a point already on the board, 3 for a point the
     * trace of an emitted face still has to be continued to, and more than 10 for one on the
     * trace of a face not drawn yet.
     */
    interface Candidate { intro: Introduced; cost: number; source?: Face; edge?: FaceEdge }
    const candidatesFor = (face: Face): Candidate[] => {
      const found = new Map<string, Candidate>();
      const offer = (candidate: Candidate) => {
        const current = found.get(candidate.intro.key);
        if (!current || candidate.cost < current.cost) found.set(candidate.intro.key, candidate);
      };
      for (const intro of givenIntro) if (intro.given!.memberships.has(face.index)) offer({ intro, cost: 0 });
      for (const source of read.faces) {
        const round = traceRound.get(source.index);
        if (round === undefined) continue;
        for (const edge of source.edges) {
          const at = edgePoints.get(edge.key);
          if (!at) continue;
          const key = pointKey(at);
          const vertex = vertexKeys.has(key);
          const reaches = vertex ? face.vertices.some((v) => vEq(v, at)) : edge.other === face.index || source.index === face.index;
          if (!reaches) continue;
          const already = onBoard.get(key);
          if (already) { offer({ intro: already, cost: already.given ? 0 : 1 }); continue; }
          const stub: Introduced = { at, key, label: labelAt.get(key) ?? nameLabel(''), vertex, onEdge: edge };
          if (emitted.has(source.index)) offer({ intro: stub, cost: 3, source, edge });
          else if (source.index !== face.index) offer({ intro: stub, cost: 10 + round + 1, source, edge });
        }
      }
      // Cheapest first; among the given points, the order of the statement, so the trace on
      // the face of «M, N, K» is called MN and not NM.
      const slot = (intro: Introduced) => (intro.given ? givenIntro.indexOf(intro) : givenIntro.length);
      return [...found.values()].sort((left, right) => left.cost - right.cost || slot(left.intro) - slot(right.intro) || left.intro.label.display.localeCompare(right.intro.label.display));
    };

    /*
     * Two points or one point and a parallel.
     *
     * A trace through two points already on the board needs no theorem and no new drawing,
     * so it wins whenever it is available. Where the second point would have to be made —
     * an edge continued outside the figure to an auxiliary point, or the trace of another face
     * drawn out of turn — a parallel the figure states is shorter: one step, drawn inside the
     * face, with no point off the figure. `PARALLEL_COST` sits between the two, and the edge
     * of the plane is preferred to a parallel face at equal cost, because its parallel line
     * is an edge of the face being drawn on rather than a line on the opposite side — but
     * only when the two parallel lines share a face, whose drawing shows the parallelism
     * plainly; across the figure, a parallel face reads better. Among the edges of the face,
     * one not through the known point is taken: a line is not drawn «through C parallel
     * to BC».
     */
    const PARALLEL_COST = 2;
    const directionCost = (direction: Direction, through: V3): number => (emitted.has(direction.carrier.index) ? 0 : 10 + traceRound.get(direction.carrier.index)!)
      + PARALLEL_COST + (direction.kind === 'faces' ? 0.5
        : (onLine(direction.along, through) ? 0.2 : 0) + (read.faces.some((f) => inPlane(f, direction.edge.from) && inPlane(f, direction.edge.to) && inPlane(f, direction.along.from) && inPlane(f, direction.along.to)) ? 0 : 0.6));

    /**
     * A side two faces share is an edge of both, and one trace step draws it: the second
     * face takes that trace as its own, with nothing new to show. Checked again once the
     * face's prerequisites are drawn, since drawing them may have drawn the twin.
     */
    const inheritTwin = (face: Face): boolean => {
      const own = sideOf.get(face.index);
      const twin = own && [...emitted.entries()].find(([index]) => {
        const other = sideOf.get(index);
        return other && ((vEq(other[0], own[0]) && vEq(other[1], own[1])) || (vEq(other[0], own[1]) && vEq(other[1], own[0])));
      });
      if (!twin) return false;
      emitted.set(face.index, { ...twin[1], extent: [...twin[1].extent] });
      return true;
    };
    let failure: string | null = null;
    const emitFace = (face: Face, visiting = new Set<number>()): void => {
      if (emitted.has(face.index) || failure) return;
      if (inheritTwin(face)) return;
      if (visiting.has(face.index)) { failure = `Построение методом следов зациклилось на грани ${face.name.display}. ${CHOOSE_OTHER}`; return; }
      if (visiting.size > 0) outOfTurn += 1;
      visiting.add(face.index);
      // A face not drawn yet may be drawn out of turn only from an earlier round of the
      // closure, which is what made this face reachable: that keeps the recursion finite.
      const round = traceRound.get(face.index) ?? Number.POSITIVE_INFINITY;
      const usable = (source: Face): boolean => emitted.has(source.index)
        || (!visiting.has(source.index) && (traceRound.get(source.index) ?? Number.POSITIVE_INFINITY) < round);
      const points = candidatesFor(face).filter((candidate) => !candidate.source || usable(candidate.source));
      let plan: { pair: [Candidate, Candidate]; cost: number } | { point: Candidate; direction: Direction; cost: number } | null = points.length >= 2
        ? { pair: [points[0], points[1]], cost: points[0].cost + points[1].cost }
        : null;
      if (sideOf.has(face.index) && points.length >= 1) {
        for (const direction of directionsFor(face, usable)) {
          const cost = points[0].cost + directionCost(direction, points[0].intro.at);
          if (!plan || cost < plan.cost) plan = { point: points[0], direction, cost };
        }
      }
      if (!plan) { failure = `${TRACE_STUCK} ${face.name.display} не строится. ${CHOOSE_OTHER}`; return; }
      const realize = (candidate: Candidate): Introduced | null => {
        if (candidate.source && !emitted.has(candidate.source.index)) emitFace(candidate.source, visiting);
        if (failure) return null;
        let intro = onBoard.get(candidate.intro.key);
        if (!intro && candidate.source && candidate.edge) intro = continueEdge(candidate.source, candidate.edge, candidate.intro.at) ?? undefined;
        if (!intro) { failure = MISMATCH; return null; }
        return intro;
      };
      const parallel = 'direction' in plan ? plan.direction : null;
      if (parallel) emitFace(parallel.carrier, visiting);
      if (failure) return;
      const ready: Introduced[] = [];
      for (const candidate of 'pair' in plan ? plan.pair : [plan.point]) {
        const intro = realize(candidate);
        if (!intro) return;
        ready.push(intro);
      }
      if (inheritTwin(face)) return;
      const [a, b] = ready;
      const carrier = parallel ? emitted.get(parallel.carrier.index)! : null;
      const direction = !parallel ? vSub(b.at, a.at) : parallel.kind === 'line' ? vSub(parallel.edge.to, parallel.edge.from) : carrier!.direction;
      const side = sideOf.get(face.index);
      const endpoints: Introduced[] = [];
      for (const edge of face.edges) {
        // The construction's own operation — the trace against the edge's line — must land
        // exactly where the closure put the point; anything else is a defect, not a step.
        const at = edgePoints.get(edge.key) ?? null;
        const meet = crossLines(a.at, direction, edge.from, vSub(edge.to, edge.from));
        if (!meet.ok && meet.why === 'inexpressible') { failure = INEXPRESSIBLE; return; }
        const agree = at === null ? !meet.ok && meet.why === 'parallel' : meet.ok && vEq(meet.at, at);
        if (!agree) { failure = MISMATCH; return; }
        if (at && side && withinSegment(edge, at) && !endpoints.some((p) => vEq(p.at, at))) endpoints.push(introduce(at, edge));
      }
      if (side && (endpoints.length !== 2 || !endpoints.every((p) => vEq(p.at, side[0]) || vEq(p.at, side[1])))) { failure = MISMATCH; return; }
      // The side is named from the trace's own points outward: the trace MN gives the side
      // MN, and the side found from M and an auxiliary X is «MP₁», not «P₁M».
      endpoints.sort((left, right) => {
        const own = (p: Introduced) => (p === a ? 0 : p === b ? 1 : 2);
        return own(left) - own(right) || radSign(vDot(vSub(left.at, right.at), direction));
      });
      const extent = [...ready, ...endpoints];
      const [lo, hi] = extremes(extent, direction);
      const sideName = side ? `${endpoints[0].label.display}${endpoints[1].label.display}` : '';
      // A parallel trace is drawn on a face the plane crosses, so the side's ends name it.
      const trace = parallel ? `${endpoints[0].label.tex}${endpoints[1].label.tex}` : `${a.label.tex}${b.label.tex}`;
      const traceDisplay = parallel ? sideName : `${a.label.display}${b.label.display}`;
      const fresh = endpoints.filter((p) => !ready.includes(p));
      const ends = fresh.map((p) => (p.vertex ? `${p.label.display} — вершина фигуры` : `${p.label.display} на ребре ${edgeIn(p, face)!.name.display}`)).join(', ');
      const sideText = side ? ` Внутри грани след — сторона сечения ${sideName}.${ends ? ` Её концы — вершины сечения: ${ends}.` : ''}` : '';
      const shortSideText = side ? ` Сторона сечения — ${sideName}${ends ? `; ${ends}` : ''}.` : '';
      const cues: Cue[] = [outline(face), ...previousSides()];
      let title: string;
      let lines: string[];
      let note: string;
      if (!parallel) {
        title = side ? `След на грани ${face.name.display}` : `След на плоскости грани ${face.name.display}`;
        lines = [
          ...(first ? [`\\alpha=${alphaTex}`] : []),
          membershipLine(a, face),
          membershipLine(b, face),
          `\\alpha\\cap(${face.name.tex})=${trace}`,
          ...fresh.map((p) => (p.vertex ? `${p.label.tex}\\in ${trace}` : `${trace}\\cap ${edgeIn(p, face)!.name.tex}=${p.label.tex}`)),
        ];
        note = `${reasonText(a, face)}, ${reasonText(b, face)}: обе точки лежат в секущей плоскости и в плоскости грани ${face.name.display}, поэтому прямая ${traceDisplay} — след α на этой грани.`
          + (side ? sideText : ' Саму грань секущая плоскость не задевает: след на её плоскости нужен для соседних граней.');
      } else {
        // The line through the known point parallel to an edge through that point is the edge
        // itself; the trace is then drawn parallel to the plane's own edge instead.
        const reference = parallel.kind === 'faces' ? carrier!.shown
          : onLine(parallel.along, a.at) ? parallel.edge.name : parallel.along.name;
        title = `След на грани ${face.name.display} параллелен ${reference.display}`;
        lines = [
          ...(first ? [`\\alpha=${alphaTex}`] : []),
          membershipLine(a, face),
          // Each statement on its own line: joined by a comma they overflow the narrow column.
          ...(parallel.kind === 'line'
            ? [`${parallel.edge.name.tex}\\subset\\alpha`, `${parallel.edge.name.tex}\\parallel ${parallel.along.name.tex}`]
            : [`(${parallel.carrier.name.tex})\\parallel(${face.name.tex})`, `\\alpha\\cap(${parallel.carrier.name.tex})=${carrier!.shown.tex}`]),
          `\\alpha\\cap(${face.name.tex})=${trace}\\parallel ${reference.tex}`,
          ...fresh.filter((p) => !p.vertex).map((p) => `${p.label.tex}\\in ${edgeIn(p, face)!.name.tex}`),
        ];
        note = (parallel.kind === 'line'
          ? `Плоскость сечения проходит через прямую ${parallel.edge.name.display}, параллельную ${parallel.along.name.display} (${parallel.reason}), поэтому она пересекает плоскость грани ${face.name.display} по прямой, параллельной ${reference.display}, — проводим её через ${a.label.display}.`
          : `Грани ${parallel.carrier.name.display} и ${face.name.display} параллельны (${parallel.reason}), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через ${a.label.display} параллельно ${reference.display}.`)
          + shortSideText;
        if (parallel.kind === 'line') {
          cues.push({ kind: 'segment', from: parallel.edge.from, to: parallel.edge.to, color: 'b' }, { kind: 'segment', from: parallel.along.from, to: parallel.along.to, color: 'b' });
        } else {
          cues.push({ kind: 'segment', from: carrier!.shown.from, to: carrier!.shown.to, color: 'b', label: carrier!.shown.display });
        }
      }
      const spans = side && ((vEq(lo.at, side[0]) && vEq(hi.at, side[1])) || (vEq(lo.at, side[1]) && vEq(hi.at, side[0])));
      if (!spans) cues.push({ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true });
      if (side) cues.push({ kind: 'segment', from: side[0], to: side[1], color: 'result', label: sideName });
      cues.push(...ready.map((p) => pointCue(p, 'a')), ...fresh.map((p) => pointCue(p, 'result')));
      steps.push({
        id: `traces-face-${plainName(face.name.display)}`,
        title,
        lines,
        note,
        cues,
        view: onFace(face),
        ...(fresh.length > 0 && !fresh[0].given && !known.some((point) => vEq(point.position, fresh[0].at)) ? { defines: fresh[0].label.display } : {}),
      });
      first = false;
      emitted.set(face.index, { at: a.at, direction, tex: trace, display: traceDisplay, extent,
        shown: side
          ? { tex: `${endpoints[0].label.tex}${endpoints[1].label.tex}`, display: sideName, from: endpoints[0].at, to: endpoints[1].at }
          : { tex: trace, display: traceDisplay, from: lo.at, to: hi.at },
      });
      if (side) foundSides.push(side);
    };

    /*
     * Why the walk closes.
     *
     * The section Q = α ∩ P of a convex polyhedron is a convex polygon, and its boundary is
     * α ∩ ∂P. A face meets α in a point, a segment or the whole face; the last case was sent
     * away above, so every side of Q is α ∩ (one face) — or an edge of P, which two faces
     * share. Two sides of Q meet at every vertex of Q, and a straight angle is impossible:
     * a vertex of Q lies on an edge of P or on a vertex of P, and a segment of α ∩ P through
     * it in both directions would put an extreme point of P strictly inside a segment of P.
     * So from the side we stand on, the vertex ahead belongs to exactly one other side, and
     * stepping onto it never repeats a side until the first one comes back: the sides form
     * one cycle, `chainSides` is that cycle, and the loop below runs once around it.
     */
    for (let step = 0; step < chained.length && !failure; step += 1) {
      const side = chained[(startIndex + (forward ? step : chained.length - step)) % chained.length];
      // A side two faces share is found once, by whichever of them was drawn first.
      if (side.faces.some((index) => emitted.has(index))) continue;
      const face = side.faces.map(faceOf).find((candidate) => traceRound.has(candidate.index)) ?? faceOf(side.faces[0]);
      emitFace(face);
    }
    return { steps, built, failure, outOfTurn };
  };
  // The shorter walk is the one shown, and between two equally long ones the walk that
  // draws fewer faces out of turn, so the section is read around its perimeter.
  const walks = [walk(true), walk(false)];
  const chosenWalk = walks.filter((candidate) => !candidate.failure).sort((left, right) => left.steps.length - right.steps.length || left.outOfTurn - right.outOfTurn)[0];
  if (!chosenWalk) return { ok: false, error: walks[0].failure! };
  const { steps, built } = chosenWalk;

  // ─── the polygon the construction reached, checked against the exact section ───
  const corners = chained.map((side, index) => {
    const next = chained[(index + 1) % chained.length];
    return vEq(side.a, next.a) || vEq(side.a, next.b) ? side.a : side.b;
  });
  const sameSet = corners.length === polygon.length && corners.every((c) => polygon.some((p) => vEq(p, c))) && polygon.every((p) => corners.some((c) => vEq(p, c)));
  if (!sameSet) return { ok: false, error: MISMATCH };
  const name = sectionLabels.map((label) => label.display).join('');
  steps.push({
    id: 'traces-close',
    title: 'Замыкаем многоугольник сечения',
    lines: [`\\alpha\\cap\\mathcal P=${sectionLabels.map((label) => label.tex).join('')}`],
    note: `На каждой грани, которую пересекает плоскость, найдена сторона сечения: она лежит и на поверхности многогранника, и в секущей плоскости. У выпуклого многогранника замкнутый контур этих сторон и есть всё сечение — ${polygonName(polygon.length)} ${name}.`,
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
    ],
  });
  return { ok: true, steps, polygon, labels: sectionLabels, built };
}

/**
 * Each step of the walk stands on one face plane — the trace is argued inside it — so the
 * step is read face on: the face in true shape, its trace a line of it (D-060).
 */
function onFace(face: Face): StepView {
  return faceView(face.plane.normal, face.name.display, face.vertices[0]);
}

/**
 * The edge of `face` whose line carries the point, or null for a vertex and for a given
 * point lying on the face itself. A point found on the line of one edge may be offered to
 * a face through another edge of that face whose line also passes through it, so the
 * edge is looked up on the face being argued about rather than copied from the point.
 */
function edgeIn(intro: Introduced, face: Face): FaceEdge | null {
  if (intro.vertex) return null;
  const where = intro.given?.memberships.get(face.index);
  if (where) return where.kind === 'edge' || where.kind === 'edge-line' ? where.edge : null;
  return face.edges.find((candidate) => intro.onEdge?.key === candidate.key) ?? face.edges.find((candidate) => onLine(candidate, intro.at)) ?? null;
}

/** `M ∈ AB ⊂ (ABCD)`: why this point lies in the plane of this face, as a formula. */
function membershipLine(intro: Introduced, face: Face): string {
  const edge = edgeIn(intro, face);
  if (!edge) return `${intro.label.tex}\\in(${face.name.tex})`;
  return `${intro.label.tex}\\in ${edge.name.tex}\\subset(${face.name.tex})`;
}

/** The same fact in words, for the note. */
function reasonText(intro: Introduced, face: Face): string {
  const name = intro.label.display;
  if (intro.vertex) return `${name} — вершина грани`;
  const edge = edgeIn(intro, face);
  if (!edge) return `${name} лежит на грани ${face.name.display}`;
  return withinSegment(edge, intro.at) ? `${name} лежит на ребре ${edge.name.display}` : `${name} лежит на прямой ${edge.name.display}`;
}

/** The sides in one cycle, each sharing an endpoint with the next; null if they do not form one. */
function chainSides<S extends { a: V3; b: V3 }>(sides: readonly S[]): S[] | null {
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

/** The trace method as a solver: the construction, then the same measurement every method ends with. */
export function solveTraces(kind: TaskKind, input: SolveInput): SolveOutcome {
  if (kind !== 'section') {
    return { ok: false, error: 'Метод следов строит сечение многогранника плоскостью. Для этой задачи выберите геометрический или координатно-векторный метод.' };
  }
  if (usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET)) {
    return { ok: false, error: 'Метод следов строит сечение многогранника по его граням, а у круглого тела граней нет: его сечение находится по формулам самого тела. Выберите доступный метод в списке.' };
  }
  if (input.surfaceError) return { ok: false, error: input.surfaceError };
  const construction = traceConstruction(input);
  if (!construction.ok) return construction;
  const measured = measurementSteps(construction.polygon, construction.labels);
  return {
    ok: true,
    solution: {
      question: getTaskSpec('section').title,
      steps: [...construction.steps, ...measured.steps],
      answerTex: measured.answerTex,
      cues: measured.cues,
      warnings: [],
    },
  };
}
