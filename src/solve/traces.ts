/**
 * The trace method («Метод следов»): the section of a polyhedron built the way it is
 * built at the board, one face plane at a time.
 *
 * The cutting plane α is the task's plane field: three points, or points and the lines or
 * the plane α is parallel to. Two given points in the plane of one face
 * fix the *trace* of α on that plane — the line through them lies in both planes — and
 * inside the face the trace is a side of the section. Where the trace meets the line of
 * an edge of that face, the meeting point lies on a line that belongs to the plane of the
 * neighbouring face too, so the neighbour's plane now holds a point of α; with a second
 * one the neighbour's trace is known, and so on, face after face, until the polygon
 * closes. Every point the class is shown is justified by exactly that: it is the meeting
 * point of two lines of one face plane, and it lies on a line shared by two face planes.
 *
 * One known point is enough where a direction is known, as it is done at the board. A
 * plane given by parallelism states its own: a line it is parallel to (a *premise*) that
 * lies in a face's plane, or that the figure makes parallel to an edge of the face or puts
 * in a face parallel to it, fixes the trace there from the start. If the cutting plane
 * contains a segment between vertices — an edge, or a diagonal of a face — that the
 * figure's definition makes parallel to an edge of a face, it meets that face's plane in a
 * line parallel to both (a plane through a line parallel to another plane cuts it in a
 * parallel line). If the trace on a face is known and the figure makes another face
 * parallel to it, the trace there is parallel to the first (two parallel planes are cut
 * by a third in parallel lines). Which parallels the figure states is read from its
 * template (`figureParallels.ts`); an edited or free-form polyhedron states none, and its
 * sections are built from pairs of points and premises lying in face planes alone.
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
import { polygonName } from '../geometry/polygonKind';
import { crossSection, planeFromPoints, type Plane } from '../geometry/section';
import { displayName, escapeName, lengthAnswer, plainName, radToPlain, radToTex, vecToTex } from '../math/format';
import { RAD_ONE, radAbs, radDiv, radEq, radIsZero, radSign, radSub } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { faceRefsForDisplay } from '../model/scene';
import { parallelFaceIndices, parallelFacesReason, parallelSegmentsReason, readFigure } from './figureParallels';
import { labelPolygon, lengthDerivation, nameLabel, polygonAreaLines, productSubstitutionTex, quotientSubstitutionTex, ratioAnswerTex, sectionAreaNote, vectorTex, type PolygonLabel } from './helpers';
import { divisionRatio, meetingDistance, meetingPointName, segmentMeetsPlane } from './segmentPlane';
import { constructedSection, sectionKindSteps } from './sectionKind';
import { alphaCorners, constructedPair, pairCues, pairLabels, pairPlaneTitle, parallelSectionsGate, retinted } from './parallelSections';
import { faceView } from './stepViews';
import type { SolveInput } from './solvers';
import { planeOfSlot } from './givenPlane';
import { KIND_METHODS, hasOriginalRefusals, otherMethodsSentence } from './methodSupport';
import { FIGURE_TARGET, getTaskSpec, NOTE_BUDGET, usesBodyFormulas, type Cue, type GivenPlane, type Pt, type SolutionStep, type SolveOutcome, type StepView, type TaskKind } from './types';

/** The refusals a caller can recognise (the sweep in `traces.test.ts` tells them apart). */
export const TRACE_NO_START = 'Ни одна пара из точек';
export const TRACE_STUCK = 'След на грани';
export const TRACE_INEXPRESSIBLE = 'Точку пересечения следа с прямой ребра не удалось выразить точно';
/** The start refusal of a plane given by parallelism: its through points alone may not share a face. */
export const TRACE_NO_PARALLEL_START = 'Методу следов не с чего начать';
const CHOOSE_OTHER = 'Выберите геометрический или координатно-векторный метод.';
/** The geometric method argues from three points only, so a plane given by parallelism has one alternative. */
const CHOOSE_COORDINATE = 'Выберите координатно-векторный метод.';
/** A defect of the construction, never shown as a step: the drawing would claim what the model denies (D-069). */
const MISMATCH_TEXT = 'Построение методом следов не совпало с точным сечением.';
const MISMATCH = `${MISMATCH_TEXT} ${CHOOSE_OTHER}`;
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
  | { kind: 'faces'; carrier: Face; reason: string }
  | PremiseDirection;

/**
 * A line the plane's own definition makes parallel to α: the line of «∥ SC», or a line
 * through two points of the plane β of «∥ (β)», which α is parallel to because β is.
 */
interface Premise {
  from: V3;
  to: V3;
  name: PolygonLabel;
  /** The plane β the line lies in, for «∥ (β)»; absent for a line the statement names. */
  plane?: PolygonLabel;
}

/**
 * A direction the definition fixes on its own, with no trace drawn before it (D1, D2): the
 * premise line lies in the face's plane; or the figure makes it parallel to the face's
 * edge `along`, or it lies in the plane of the face `parallelFace` the figure makes
 * parallel to this one — `reason` says why the figure makes it so.
 */
interface PremiseDirection { kind: 'premise'; premise: Premise; along: FaceEdge | null; parallelFace: Face | null; reason: string | null }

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
function readFaces(input: SolveInput, faces: readonly V3[][], chooseOther: string): { ok: true; faces: Face[] } | { ok: false; error: string } {
  const named = input.allPoints ?? [];
  const nameAt = (p: V3): Pt | undefined => named.find((point) => vEq(point.position, p));
  const built: Face[] = [];
  const owners = new Map<string, number[]>();
  for (const [index, vertices] of faces.entries()) {
    const points = vertices.map(nameAt);
    if (points.some((point) => point === undefined)) {
      return { ok: false, error: `Не все вершины фигуры названы: метод следов записывает грани по именам вершин. ${chooseOther}` };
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

/** The closing part every trace construction shares: the polygon's cues and its «Вершины сечения» step. */
function verticesStep(polygon: readonly V3[], labels: readonly PolygonLabel[], purpose: string): { step: SolutionStep; polygonCue: Cue; corners: Cue[] } {
  const polygonCue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const corners: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const step: SolutionStep = {
    id: 'traces-vertices',
    title: 'Вершины сечения',
    lines: polygon.map((point, index) => `${labels[index].tex}${vecToTex(point)}`),
    note: `Каждая вершина сечения — заданная точка или точка пересечения следа с ребром, и её координаты вычислены точно из этого пересечения. ${purpose}`,
    cues: [polygonCue, ...corners],
  };
  return { step, polygonCue, corners };
}

/** The steps that close the area task's trace construction: the polygon, its coordinates, its area. */
function measurementSteps(polygon: readonly V3[], labels: readonly PolygonLabel[]): { steps: SolutionStep[]; answerTex: string; cues: Cue[] } {
  const name = labels.map((label) => label.display).join('');
  const { step: vertices, polygonCue, corners } = verticesStep(polygon, labels, `По координатам вершин считаем площадь: сечение — ${polygonName(polygon.length)} ${name}.`);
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
 * `input.faces` must be the faces of the polyhedron; the plane is the task's plane field as
 * `planeOfSlot` reads it — three points, or points and the lines or the plane it is parallel
 * to, whose parallels then fix trace directions from the start (the premises).
 *
 * `names` gives letters to corners of the section that no point of the scene stands on —
 * the caller that will speak of such a corner afterwards needs the construction to call it
 * the same.
 */
export function traceConstruction(input: SolveInput, names: readonly { at: V3; name: string }[] = []): TraceOutcome {
  const faces = input.faces ?? [];
  if (faces.length === 0) {
    return { ok: false, error: input.surfaceError ?? 'Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин' };
  }
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') return { ok: false, error: field };
  const given = field.through;
  const alpha = field.plane;
  const byParallel = field.form !== 'points';
  const chooseOther = byParallel ? CHOOSE_COORDINATE : CHOOSE_OTHER;
  const mismatch = byParallel ? `${MISMATCH_TEXT} ${CHOOSE_COORDINATE}` : MISMATCH;
  const cut = crossSection(faces, alpha);
  if (!cut.ok) return { ok: false, error: cut.error };
  if (cut.section.kind !== 'polygon') {
    return { ok: false, error: `Плоскость касается многогранника ${cut.section.kind === 'point' ? 'в точке' : 'по ребру'}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.` };
  }
  const read = readFaces(input, faces, chooseOther);
  if (!read.ok) return read;
  const polygon = cut.section.polygon;

  // ─── letters ───
  const known: Pt[] = [...(input.allPoints ?? [])];
  for (const point of given) if (!known.some((p) => p.id === point.id)) known.push(point);
  const reserved = new Set([...known.map((point) => point.name), ...names.map((entry) => entry.name)].map(plainName));
  const sectionLabels = labelPolygon(polygon, (at) => known.find((point) => vEq(point.position, at))?.name ?? names.find((entry) => vEq(entry.at, at))?.name ?? null, reserved);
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
  // A plane given by parallelism is written as the field writes it, «(K, L ∥ SC)», brackets included.
  const alphaTex = byParallel ? field.name.tex : `(${field.name.tex})`;
  const alphaDisplay = field.name.display;
  /** The lines the definition makes parallel to α, each named as the teacher gave it. */
  const premises: Premise[] = field.lines.map(([p, q]) => ({ from: p.position, to: q.position, name: joinNames([nameLabel(p.name), nameLabel(q.name)]) }));
  if (field.parallelTo) {
    // Consecutive points of β: the sides of its triangle, or the edges of a face given as its cycle.
    const refs = field.parallelTo;
    const plane = joinNames(refs.map((point) => nameLabel(point.name)));
    for (const [index, p] of refs.entries()) {
      const q = refs[(index + 1) % refs.length];
      // Named as the figure names its segments, so that a line of β which is an edge reads as that edge.
      const [first, second] = NAME_ORDER.compare(plainName(p.name), plainName(q.name)) <= 0 ? [p, q] : [q, p];
      if (!vEq(p.position, q.position)) premises.push({ from: p.position, to: q.position, name: joinNames([nameLabel(first.name), nameLabel(second.name)]), plane });
    }
  }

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
  // A plane given by parallelism that is a face plane is argued once the figure's parallel faces are read.
  let coincident: Face | null = null;
  if (cut.section.coincidesWithFace) {
    const face = read.faces.find((candidate) => candidate.vertices.every((v) => polygon.some((p) => vEq(p, v))) && polygon.every((p) => candidate.vertices.some((v) => vEq(p, v))));
    if (!face) return { ok: false, error: mismatch };
    coincident = face;
  }
  if (coincident && !byParallel) {
    const face = coincident;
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
  if (coincident) {
    const face = coincident;
    // Through a point there is one plane parallel to a given one: when β lies in the plane of
    // a face the figure makes parallel to the face through M, α is that face's plane. Any
    // other coincidence would be a theorem about the premises, not a trace to draw.
    const point = givenIntro[0];
    const beta = field.parallelTo;
    const across = beta && givenIntro.length === 1 && point.given!.memberships.has(face.index)
      ? (parallelFaces.get(face.index) ?? []).find(({ other }) => beta.every((ref) => inPlane(other, ref.position)))
      : undefined;
    if (!across) {
      return { ok: false, error: `Секущая плоскость совпадает с плоскостью грани ${face.name.display}: сечение — сама эта грань, следов у него нет. ${CHOOSE_COORDINATE}` };
    }
    const betaName = joinNames(beta!.map((ref) => nameLabel(ref.name)));
    const step: SolutionStep = {
      id: 'traces-face',
      title: `Плоскость совпадает с гранью ${face.name.display}`,
      lines: [
        `\\alpha=${alphaTex}`,
        membershipLine(point, face),
        `(${betaName.tex})=(${across.other.name.tex})\\parallel(${face.name.tex})`,
        `\\alpha=(${face.name.tex}),\\qquad \\alpha\\cap\\mathcal P=${face.name.tex}`,
      ],
      note: `Плоскость (${betaName.display}) — это плоскость грани ${across.other.name.display}, а она параллельна грани ${face.name.display} (${across.reason}), плоскость которой проходит через ${point.label.display}. Через точку проходит единственная плоскость, параллельная данной, поэтому α — плоскость грани ${face.name.display}, и сечение — сама эта грань.`,
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        { kind: 'polygon', points: across.other.vertices, color: 'aux' },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return { ok: true, steps: [step], polygon, labels: sectionLabels, built: [] };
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
   * The directions the definition fixes on `face` by itself (D1, D2): a premise line lying
   * in the face's plane — α meets that plane in a line parallel to it — or a premise
   * between vertices that the figure makes parallel to an edge of the face. They need no
   * trace drawn before them, which is what lets one given point start the construction.
   */
  const premiseDirections = (face: Face): PremiseDirection[] => {
    const found: PremiseDirection[] = [];
    for (const premise of premises) {
      if (inPlane(face, premise.from) && inPlane(face, premise.to)) {
        found.push({ kind: 'premise', premise, along: null, parallelFace: null, reason: null });
        continue;
      }
      if (templateIndex(premise.from) >= 0 && templateIndex(premise.to) >= 0) {
        for (const along of face.edges) {
          const reason = segmentsParallel(premise, along);
          if (reason) found.push({ kind: 'premise', premise, along, parallelFace: null, reason });
        }
      }
      for (const { other, reason } of parallelFaces.get(face.index) ?? []) {
        if (inPlane(other, premise.from) && inPlane(other, premise.to)) found.push({ kind: 'premise', premise, along: null, parallelFace: other, reason });
      }
    }
    return found;
  };

  /**
   * What fixes the direction of the trace on `face`: first the definition's own premises,
   * then a trace already known elsewhere — a segment of α between vertices parallel to an
   * edge of the face, or a face parallel to this one. The carrier is the face whose trace
   * supplies the line; `usable` says which carriers count.
   */
  const directionsFor = (face: Face, usable: (carrier: Face) => boolean): Direction[] => {
    const found: Direction[] = [...premiseDirections(face)];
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
  // A parallel carried from another trace fixes a trace only on a face the plane crosses:
  // the trace is then drawn as a side of the section, and the side's ends name it. A premise
  // fixes one on any face plane holding a known point — on a face the plane does not cross,
  // the trace is drawn for its meetings with the lines of the edges, which reach the
  // neighbours (a plane through A₁ parallel to AD₁ meets the plane of AA₁D₁D beyond D₁).
  const directionsOn = (face: Face, usable: (carrier: Face) => boolean): Direction[] => (sideOf.has(face.index) ? directionsFor(face, usable) : premiseDirections(face));
  const parallelReady = (face: Face): boolean => knownIn(face).length >= 1
    && directionsOn(face, (carrier) => traceRound.has(carrier.index)).length > 0;
  for (let round = 0; ; round += 1) {
    const fresh = read.faces.filter((face) => !traceRound.has(face.index) && (knownIn(face).length >= 2 || parallelReady(face)));
    if (fresh.length === 0) break;
    for (const face of fresh) traceRound.set(face.index, round);
  }

  // ─── refusals the closure decides ───
  if (![...traceRound.values()].some((round) => round === 0)) {
    if (byParallel) return { ok: false, error: `${TRACE_NO_PARALLEL_START}: ${missingStart(field, givenIntro.some((intro) => intro.given!.memberships.size > 0))}. ${chooseOther}` };
    return { ok: false, error: `${TRACE_NO_START} ${alphaDisplay} не лежит в одной грани многогранника: методу следов не с чего начать — первый след нужно строить вспомогательной плоскостью (внутренним проектированием). ${chooseOther}` };
  }
  const chained = chainSides(sides);
  if (!chained) return { ok: false, error: mismatch };
  const unreachable = chained.find((side) => !side.faces.some((index) => traceRound.has(index)));
  if (unreachable) {
    const face = faceOf(unreachable.faces[0]);
    const have = knownIn(face);
    if (inexpressible) return { ok: false, error: INEXPRESSIBLE };
    const lacking = `${TRACE_STUCK} ${face.name.display} не строится: в плоскости этой грани`;
    const beyond = 'Продолжить можно параллельной прямой, которую нужно доказать отдельно (например, подобием), или вспомогательной плоскостью, а этих построений метод следов не делает.';
    if (have.length === 0) return { ok: false, error: `${lacking} не найдено ни одной точки секущей плоскости: построенные следы до неё не доходят. ${beyond} ${chooseOther}` };
    const point = have[0].label.display || `точка на прямой ${have[0].onEdge?.name.display ?? ''}`.trim();
    const noDirection = byParallel
      ? 'ни одна прямая из условия не лежит в этой грани и не параллельна её ребру, и следа на параллельной грани тоже нет'
      : 'в секущей плоскости не найдено ни ребра, параллельного по определению фигуры ребру этой грани, ни следа на грани, параллельной этой';
    return { ok: false, error: `${lacking} известна только одна точка секущей плоскости — ${point}, а направления следа нет: ${noDirection}. ${beyond} ${chooseOther}` };
  }

  /**
   * The argument of a trace whose direction the definition fixes (D1, D2): its lines after
   * the known point's membership, its sentence, the premise drawn beside it, and the line
   * the title calls it parallel to. When the figure's edge the premise is parallel to passes
   * through the point, the trace is that edge, and the title names the premise instead.
   */
  const premiseStep = (direction: PremiseDirection, face: Face, a: Introduced, trace: string): { lines: string[]; note: string; cues: Cue[]; reference: PolygonLabel } => {
    const { premise, along, parallelFace, reason } = direction;
    const line = premise.name;
    const reference = along && !onLine(along, a.at) ? along.name : line;
    const f = face.name;
    const beta = premise.plane;
    // Why the premise is parallel to α: the statement says so, or it lies in the plane β α is parallel to.
    const premiseLines = beta ? [`\\alpha\\parallel(${beta.tex})`] : [`${line.tex}\\parallel\\alpha`];
    const premiseWords = beta
      ? `Плоскости α и (${beta.display}) параллельны по условию, прямая ${line.display} лежит в (${beta.display})`
      : `Плоскость α параллельна ${line.display} по условию`;
    const through = `— проводим её через ${a.label.display}.`;
    const carried = `— проводим его через ${a.label.display}.`;
    let lines: string[];
    let note: string;
    if (along) {
      lines = [...premiseLines, ...(beta ? [`${line.tex}\\subset(${beta.tex})`] : []), `${line.tex}\\parallel ${along.name.tex}`];
      note = `${premiseWords}, а ${line.display} ∥ ${along.name.display} (${reason}), поэтому след α на плоскости грани ${f.display} параллелен ${reference.display} ${carried}`;
    } else if (parallelFace) {
      lines = [...premiseLines, `${line.tex}\\subset(${parallelFace.name.tex})`, `(${parallelFace.name.tex})\\parallel(${f.tex})`];
      const lies = beta ? `${premiseWords} и` : `${premiseWords}, а ${line.display} лежит`;
      note = `${lies} в плоскости грани ${parallelFace.name.display}, параллельной грани ${f.display} (${reason}), поэтому след α на плоскости грани ${f.display} параллелен ${line.display} ${carried}`;
    } else if (beta) {
      lines = [...premiseLines, `(${f.tex})\\cap(${beta.tex})=${line.tex}`];
      note = `Плоскости α и (${beta.display}) параллельны по условию, а плоскость грани ${f.display} пересекает (${beta.display}) по прямой ${line.display}, значит, α — по прямой, параллельной ${line.display}, ${through}`;
    } else {
      lines = [...premiseLines, `${line.tex}\\subset(${f.tex})`];
      note = `Плоскость α параллельна ${line.display} по условию, а ${line.display} лежит в плоскости грани ${f.display}, поэтому α пересекает её по прямой, параллельной ${line.display}, ${through}`;
    }
    lines.push(`\\alpha\\cap(${f.tex})=${trace}\\parallel ${reference.tex}`);
    const cues: Cue[] = [{ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: line.display }];
    if (along) cues.push({ kind: 'segment', from: along.from, to: along.to, color: 'b' });
    if (parallelFace) cues.push({ kind: 'polygon', points: parallelFace.vertices, color: 'aux' });
    return { lines, note, cues, reference };
  };

  // ─── the walk ───
  const pairs: [number, number][] = ([[0, 1], [0, 2], [1, 2]] as [number, number][]).filter(([, j]) => j < givenIntro.length);
  const startIndex = pairs.map(([i, j]) => chained.findIndex((side) => side.faces.some((f) => givenIntro[i].given!.memberships.has(f) && givenIntro[j].given!.memberships.has(f)))).find((index) => index >= 0)
    ?? Math.max(0, chained.findIndex((side) => side.faces.some((f) => traceRound.get(f) === 0)));
  /** A walk's steps, and `merges`: how many continuations its steps mark instead of steps of their own. */
  interface Walk { steps: SolutionStep[]; built: BuiltPoint[]; failure: string | null; outOfTurn: number; merges: number }
  /**
   * One walk around the section from the starting side, forward or backward along the
   * cycle of sides. Each walk starts from a clean board: its own points, its own letters.
   */
  const walk = (forward: boolean): Walk => {
    const onBoard = new Map(introduced);
    const allocateAux = auxLetters();
    let outOfTurn = 0;
    let merges = 0;
    const steps: SolutionStep[] = [];
    /**
     * A trace drawn on the board: a point of it, its direction, its name and the points
     * marked on it, and how another step refers to it — by the side of the section it gives
     * inside its face, or by the whole stretch drawn when the face is not crossed.
     */
    interface Trace { at: V3; direction: V3; tex: string; display: string; extent: Introduced[]; shown: { tex: string; display: string; from: V3; to: V3 }; board: Board }
    /**
     * The step that drew a trace, and what it shows on it: a continuation of an edge to that
     * trace is marked in this step when it fits (`MAX_MERGES`, `NOTE_BUDGET`), the way the board
     * marks all the meetings of one drawn line at once. Shared by the two faces of a side.
     */
    interface Board { step: SolutionStep; merged: number; shown: Introduced[] }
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

    /**
     * Marks the continuation of `edge` to the point `point` of a drawn trace in the step that
     * drew it, instead of a step of its own: one more formula, one clause, the two dashed
     * continuations and the point. Only while that step's sentence stays within the reading
     * budget and holds at most `MAX_MERGES` such points; otherwise the continuation is a step.
     * The point is not declared by the step (`defines` names what the step itself built),
     * since it is marked where it is first shown.
     */
    const MAX_MERGES = 2;
    const mergeInto = (recipe: Trace, edge: FaceEdge, point: Introduced, nearerEnd: { at: V3; name: PolygonLabel }): boolean => {
      const { board } = recipe;
      const clause = ` Продолжим ${edge.name.display} до пересечения со следом — точка ${point.label.display}.`;
      const note = board.step.note ?? '';
      if (board.merged >= MAX_MERGES || note.length + clause.length > NOTE_BUDGET) return false;
      const [lo, hi] = extremes(board.shown, recipe.direction);
      const nearest = radSign(vDot(vSub(point.at, lo.at), recipe.direction)) < 0 ? lo : hi;
      board.step.lines.push(`${recipe.tex}\\cap ${edge.name.tex}=${point.label.tex}`);
      board.step.note = note + clause;
      board.step.cues.push(
        { kind: 'segment', from: nearest.at, to: point.at, color: 'a', dashed: true },
        { kind: 'segment', from: nearerEnd.at, to: point.at, color: 'b', dashed: true, label: `${nearerEnd.name.display}${point.label.display}` },
        pointCue(point, 'result'),
      );
      board.merged += 1;
      merges += 1;
      board.shown.push(point);
      return true;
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
      if (!point.vertex && mergeInto(recipe, edge, point, nearerEnd)) return point;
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
     * trace of a face not drawn yet — except a corner on the side of a crossed face that a
     * given point and a premise draw at once (`PREMISE_FIRST_COST`): that side is drawn
     * anyway, from nothing before it, so drawing it first adds no step and no point off the
     * figure, which is how the board takes both parallels of «через K и L ∥ SC» before the
     * side between their ends.
     */
    const PREMISE_FIRST_COST = 2.5;
    const premiseReady = (source: Face): boolean => sideOf.has(source.index)
      && givenIntro.some((intro) => intro.given!.memberships.has(source.index)) && premiseDirections(source).length > 0;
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
          else if (source.index !== face.index) offer({ intro: stub, cost: premiseReady(source) && withinSegment(edge, at) ? PREMISE_FIRST_COST : 10 + round + 1, source, edge });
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
    // A premise is the statement's own reason and needs no trace before it: the line in the
    // face's plane costs the parallel alone, one carried over by the figure a little more.
    const directionCost = (direction: Direction, through: V3): number => {
      if (direction.kind === 'premise') return PARALLEL_COST + (direction.along ? 0.1 : direction.parallelFace ? 0.2 : 0);
      return (emitted.has(direction.carrier.index) ? 0 : 10 + traceRound.get(direction.carrier.index)!)
        + PARALLEL_COST + (direction.kind === 'faces' ? 0.5
          : (onLine(direction.along, through) ? 0.2 : 0) + (read.faces.some((f) => inPlane(f, direction.edge.from) && inPlane(f, direction.edge.to) && inPlane(f, direction.along.from) && inPlane(f, direction.along.to)) ? 0 : 0.6));
    };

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
    /**
     * Draws the trace on `face`, first drawing what it needs. `wanted` is the edge of this
     * face whose line a caller needs the trace's meeting with: a trace on a face plane the
     * section does not cross has no side to be named by, and is named by that meeting.
     */
    const emitFace = (face: Face, visiting = new Set<number>(), wanted?: FaceEdge): void => {
      if (emitted.has(face.index) || failure) return;
      if (inheritTwin(face)) return;
      if (visiting.has(face.index)) { failure = `Построение методом следов зациклилось на грани ${face.name.display}. ${chooseOther}`; return; }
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
      if (points.length >= 1) {
        for (const direction of directionsOn(face, usable)) {
          const cost = points[0].cost + directionCost(direction, points[0].intro.at);
          if (!plan || cost < plan.cost) plan = { point: points[0], direction, cost };
        }
      }
      if (!plan) { failure = `${TRACE_STUCK} ${face.name.display} не строится. ${chooseOther}`; return; }
      const realize = (candidate: Candidate): Introduced | null => {
        if (candidate.source && !emitted.has(candidate.source.index)) emitFace(candidate.source, visiting, candidate.edge);
        if (failure) return null;
        let intro = onBoard.get(candidate.intro.key);
        if (!intro && candidate.source && candidate.edge) intro = continueEdge(candidate.source, candidate.edge, candidate.intro.at) ?? undefined;
        if (!intro) { failure = mismatch; return null; }
        return intro;
      };
      const parallel = 'direction' in plan ? plan.direction : null;
      if (parallel && parallel.kind !== 'premise') emitFace(parallel.carrier, visiting);
      if (failure) return;
      const ready: Introduced[] = [];
      for (const candidate of 'pair' in plan ? plan.pair : [plan.point]) {
        const intro = realize(candidate);
        if (!intro) return;
        ready.push(intro);
      }
      if (inheritTwin(face)) return;
      const [a, b] = ready;
      const carrier = parallel && parallel.kind !== 'premise' ? emitted.get(parallel.carrier.index)! : null;
      const direction = !parallel ? vSub(b.at, a.at)
        : parallel.kind === 'premise' ? vSub(parallel.premise.to, parallel.premise.from)
          : parallel.kind === 'line' ? vSub(parallel.edge.to, parallel.edge.from) : carrier!.direction;
      const side = sideOf.get(face.index);
      const endpoints: Introduced[] = [];
      for (const edge of face.edges) {
        // The construction's own operation — the trace against the edge's line — must land
        // exactly where the closure put the point; anything else is a defect, not a step.
        const at = edgePoints.get(edge.key) ?? null;
        const meet = crossLines(a.at, direction, edge.from, vSub(edge.to, edge.from));
        if (!meet.ok && meet.why === 'inexpressible') { failure = INEXPRESSIBLE; return; }
        const agree = at === null ? !meet.ok && meet.why === 'parallel' : meet.ok && vEq(meet.at, at);
        if (!agree) { failure = mismatch; return; }
        if (at && side && withinSegment(edge, at) && !endpoints.some((p) => vEq(p.at, at))) endpoints.push(introduce(at, edge));
      }
      if (side && (endpoints.length !== 2 || !endpoints.every((p) => vEq(p.at, side[0]) || vEq(p.at, side[1])))) { failure = mismatch; return; }
      // A parallel on a face plane the section does not cross is named by its meeting with the
      // line of the edge a neighbour needs — or, drawn for no one in particular, the first.
      let marked: Introduced | null = null;
      if (parallel && !side) {
        const pick = [wanted, ...face.edges].find((edge): edge is FaceEdge => {
          const at = edge && face.edges.includes(edge) ? edgePoints.get(edge.key) : null;
          return !!at && !vertexKeys.has(pointKey(at)) && !vEq(at, a.at);
        });
        if (!pick) { failure = mismatch; return; }
        marked = introduce(edgePoints.get(pick.key)!, pick);
      }
      // The side is named from the trace's own points outward: the trace MN gives the side
      // MN, and the side found from M and an auxiliary X is «MP₁», not «P₁M».
      endpoints.sort((left, right) => {
        const own = (p: Introduced) => (p === a ? 0 : p === b ? 1 : 2);
        return own(left) - own(right) || radSign(vDot(vSub(left.at, right.at), direction));
      });
      const extent = [...ready, ...endpoints, ...(marked ? [marked] : [])];
      const [lo, hi] = extremes(extent, direction);
      const sideName = side ? `${endpoints[0].label.display}${endpoints[1].label.display}` : '';
      // A parallel trace on a crossed face is named by the side's ends, elsewhere by its point and its meeting.
      const [traceFrom, traceTo] = !parallel ? [a, b] : side ? endpoints : [a, marked!];
      const trace = `${traceFrom.label.tex}${traceTo.label.tex}`;
      const traceDisplay = `${traceFrom.label.display}${traceTo.label.display}`;
      const fresh = marked ? [marked] : endpoints.filter((p) => !ready.includes(p));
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
      } else if (parallel.kind === 'premise') {
        const premised = premiseStep(parallel, face, a, trace);
        title = `${side ? 'След на грани' : 'След на плоскости грани'} ${face.name.display} параллелен ${premised.reference.display}`;
        lines = [
          ...(first ? [`\\alpha=${alphaTex}`] : []),
          membershipLine(a, face),
          ...premised.lines,
          ...fresh.filter((p) => !p.vertex).map((p) => `${p.label.tex}\\in ${edgeIn(p, face)!.name.tex}`),
        ];
        note = premised.note + (side ? shortSideText
          : ` Стороны сечения этот след не даёт; он пересекает прямую ${edgeIn(marked!, face)!.name.display} в точке ${marked!.label.display}.`);
        cues.push(...premised.cues);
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
      const step: SolutionStep = {
        id: `traces-face-${plainName(face.name.display)}`,
        title,
        lines,
        note,
        cues,
        view: onFace(face),
        ...(fresh.length > 0 && !fresh[0].given && !known.some((point) => vEq(point.position, fresh[0].at)) ? { defines: fresh[0].label.display } : {}),
      };
      steps.push(step);
      first = false;
      emitted.set(face.index, { at: a.at, direction, tex: trace, display: traceDisplay, extent, board: { step, merged: 0, shown: [...extent] },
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
    return { steps, built, failure, outOfTurn, merges };
  };
  // The shorter walk is the one shown, and between two equally long ones the walk that
  // draws fewer faces out of turn, so the section is read around its perimeter.
  const walks = [walk(true), walk(false)];
  // Between walks equally short once their continuations are marked, the one that was shorter
  // before stays: marking saves steps, it does not trade a parallel for an edge continued
  // outside the figure.
  const chosenWalk = walks.filter((candidate) => !candidate.failure)
    .sort((left, right) => left.steps.length - right.steps.length || (left.steps.length + left.merges) - (right.steps.length + right.merges) || left.outOfTurn - right.outOfTurn)[0];
  if (!chosenWalk) return { ok: false, error: walks[0].failure! };
  const { steps, built } = chosenWalk;

  // ─── the polygon the construction reached, checked against the exact section ───
  const corners = chained.map((side, index) => {
    const next = chained[(index + 1) % chained.length];
    return vEq(side.a, next.a) || vEq(side.a, next.b) ? side.a : side.b;
  });
  const sameSet = corners.length === polygon.length && corners.every((c) => polygon.some((p) => vEq(p, c))) && polygon.every((p) => corners.some((c) => vEq(p, c)));
  if (!sameSet) return { ok: false, error: mismatch };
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
 * What a plane given by parallelism lacks for a first trace, in the words of its own
 * definition: no two of its points in one face, and no premise line in the plane of a face
 * holding one of them, nor parallel by the figure to such a face's edge.
 */
function missingStart(field: GivenPlane, onSurface: boolean): string {
  const names = field.through.map((point) => displayName(point.name));
  if (!onSurface) {
    return names.length === 1 ? `точка ${names[0]} не лежит ни на одной грани` : `ни точка ${names[0]}, ни точка ${names[1]} не лежит ни на одной грани`;
  }
  return names.length === 1
    ? `на гранях с точкой ${names[0]} нет прямой из условия, по которой можно провести первый след`
    : `точки ${names[0]} и ${names[1]} не лежат на одной грани, а на гранях с одной из них нет прямой из условия, по которой можно провести первый след`;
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

/**
 * «В каком отношении плоскость делит отрезок» and «длина до точки пересечения» by traces,
 * for a segment on an edge of the polyhedron.
 *
 * The line of such a segment is the line of an edge, and the plane meets an edge at a corner
 * of its section. So the construction of the section builds the meeting point as a vertex,
 * and its coordinates — found by that construction, not by a second computation — give the
 * parameter of the point along the segment. A segment that is not on an edge has no such
 * vertex to build, and the method says so instead of answering by other means (D-091).
 */
function solveSegmentPlaneByTraces(kind: 'segment-plane-ratio' | 'segment-plane-length', input: SolveInput): SolveOutcome {
  const chooseCoordinate = otherMethodsSentence(kind, 'traces');
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') return { ok: false, error: field };
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const meeting = segmentMeetsPlane(a.position, b.position, field.plane);
  if (!meeting.ok) return { ok: false, error: 'Точка пересечения прямой с плоскостью не найдена. ' + chooseCoordinate };
  const start = displayName(a.name);
  const end = displayName(b.name);
  const label = `${start}${end}`;

  const nameOf = (at: V3): string | undefined => (input.allPoints ?? []).find((point) => vEq(point.position, at))?.name;
  const edges = (input.faces ?? []).flatMap((face) => face.map((from, index) => ({ from, to: face[(index + 1) % face.length] })));
  const edge = edges.find((candidate) => !vEq(candidate.from, candidate.to) && onLine(candidate, a.position) && onLine(candidate, b.position));
  if (!edge) {
    return { ok: false, error: `Метод следов не находит, где плоскость пересекает отрезок ${label}: он умеет это только для отрезка на ребре фигуры. ${chooseCoordinate}` };
  }
  const edgeNames = [nameOf(edge.from), nameOf(edge.to)];
  const edgeName = edgeNames.every((name) => name !== undefined)
    ? (NAME_ORDER.compare(plainName(edgeNames[0]!), plainName(edgeNames[1]!)) <= 0 ? edgeNames : [...edgeNames].reverse()).map((name) => displayName(name!)).join('')
    : label;
  if (meeting.where === 'from') {
    return { ok: false, error: `Плоскость проходит через ${start}: точка пересечения — сама ${start}, и методом следов длину не найти. ${chooseCoordinate}` };
  }
  if (!withinSegment(edge, meeting.point)) {
    return { ok: false, error: `Точка пересечения лежит вне ребра ${edgeName}, а сечение состоит из точек граней: метод следов её не строит. ${chooseCoordinate}` };
  }

  const known: Pt[] = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const { name } = meetingPointName(known, meeting);
  const construction = traceConstruction(input, [{ at: meeting.point, name }]);
  if (!construction.ok) return construction;
  const corner = construction.polygon.findIndex((point) => vEq(point, meeting.point));
  if (corner < 0) return { ok: false, error: `${MISMATCH_TEXT} ${chooseCoordinate}` };

  // The parameter from the coordinates of the corner the construction reached.
  const point: Pt = { id: 'meeting', name, position: construction.polygon[corner] };
  const across = vSub(b.position, a.position);
  const along = vSub(point.position, a.position);
  const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(across[key]))!;
  const t = radDiv(along[axis], across[axis]);
  if (t === null || !radEq(t, meeting.t)) return { ok: false, error: `${MISMATCH_TEXT} ${chooseCoordinate}` };

  const display = displayName(name);
  const nameTex = escapeName(name);
  const first = `${escapeName(a.name)}${nameTex}`;
  const second = `${nameTex}${escapeName(b.name)}`;
  const line = `${escapeName(a.name)}${escapeName(b.name)}`;
  const purpose = kind === 'segment-plane-ratio'
    ? `По координатам вершины ${display} найдём, в каком отношении она делит отрезок ${label}.`
    : `По координатам вершины ${display} найдём длину ${start}${display}.`;
  const { step: vertices, polygonCue, corners } = verticesStep(construction.polygon, construction.labels, purpose);
  const segmentCue: Cue = { kind: 'segment', from: a.position, to: b.position, color: 'b', label };
  const partCue = (from: V3, to: V3, text: string): Cue => ({ kind: 'segment', from, to, color: 'result', label: text });
  const parameterLines = [
    `${vectorTex(a, point)}=${vecToTex(along)}`,
    `${vectorTex(a, b)}=${vecToTex(across)}`,
    `${vectorTex(a, point)}=t\\,${vectorTex(a, b)}`,
    `t=${quotientSubstitutionTex([{ tex: radToTex(along[axis]) }], [radToTex(across[axis])])}=${radToTex(t)}`,
  ];
  const note = `Вершина ${display} сечения построена на ребре ${edgeName}; по её координатам, найденным из этого построения, `;
  let division: SolutionStep;
  let answerTex: string;
  let closing: Cue[];
  if (kind === 'segment-plane-ratio') {
    const rest = radSub(RAD_ONE, t);
    const value = divisionRatio(t);
    if (value === null) return { ok: false, error: `Отношение не удаётся записать точно. ${chooseCoordinate}` };
    closing = [partCue(a.position, point.position, `${start}${display}`), partCue(point.position, b.position, `${display}${end}`)];
    division = {
      id: 'traces-division',
      title: `Отношение ${start}${display} : ${display}${end}`,
      lines: [...parameterLines, `\\dfrac{${first}}{${second}}=\\dfrac{t}{1-t}=${quotientSubstitutionTex([{ tex: radToTex(t) }], [radToTex(rest)])}=${value.tex}`],
      note: `${note}${start}${display} : ${display}${end} = t : (1 − t).`,
      cues: [polygonCue, segmentCue, ...closing, ...corners],
    };
    answerTex = ratioAnswerTex(first, second, value);
  } else {
    const length = lengthDerivation(vectorTex(a, b), across);
    const distance = meetingDistance(t, length.lengthSquared);
    closing = [partCue(a.position, point.position, `${start}${display}`)];
    division = {
      id: 'traces-length',
      title: `Длина ${start}${display}`,
      lines: [...parameterLines, ...length.lines, `${first}=\\left|t\\right|\\cdot ${line}=${productSubstitutionTex([radAbs(t), length.value])}=${distance.tex}`],
      note: `${note}${start}${display} = |t|·${label}.`,
      cues: [polygonCue, segmentCue, ...closing, ...corners],
    };
    answerTex = `${first} = ${lengthAnswer(distance)}`;
  }
  return {
    ok: true,
    solution: {
      question: getTaskSpec(kind).title,
      steps: [...construction.steps, vertices, division],
      answerTex,
      cues: [polygonCue, segmentCue, ...closing, ...corners],
      warnings: [],
    },
  };
}

/** The trace method as a solver: the construction, then the same measurement every method ends with. */
export function solveTraces(kind: TaskKind, input: SolveInput): SolveOutcome {
  if (!KIND_METHODS[kind].includes('traces')) {
    return { ok: false, error: hasOriginalRefusals(kind)
      ? 'Метод следов строит сечение многогранника плоскостью. Для этой задачи выберите геометрический или координатно-векторный метод.'
      : `Метод следов только строит сечение многогранника и эту задачу не решает. ${otherMethodsSentence(kind, 'traces')}` };
  }
  if (usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET)) {
    return { ok: false, error: 'Метод следов строит сечение многогранника по его граням, а у круглого тела граней нет: его сечение находится по формулам самого тела. Выберите доступный метод в списке.' };
  }
  if (input.surfaceError) return { ok: false, error: input.surfaceError };
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') return solveSegmentPlaneByTraces(kind, input);
  if (kind === 'construct-parallel-sections') return solveParallelSections(input);
  const construction = traceConstruction(input);
  if (!construction.ok) return construction;
  if (kind === 'construct-section') {
    // The answer of a construction is the section built; the trace construction is the argument.
    const { step, polygonCue, corners } = verticesStep(construction.polygon, construction.labels, 'Сечение построено: его вершины.');
    return {
      ok: true,
      solution: {
        question: getTaskSpec(kind).title,
        steps: [...construction.steps, step],
        ...constructedSection(construction.polygon, construction.labels),
        cues: [polygonCue, ...corners],
        warnings: [],
      },
    };
  }
  if (kind === 'section-kind') {
    // The construction is the method's own; what the polygon is called is read from its exact
    // coordinates, the same metric part the area task has.
    const named = sectionKindSteps(construction.polygon, construction.labels);
    const { step, polygonCue, corners } = verticesStep(construction.polygon, construction.labels,
      'По координатам вершин определяем вид сечения: найдём его стороны.');
    return {
      ok: true,
      solution: {
        question: getTaskSpec(kind).title,
        steps: [...construction.steps, step, ...named.steps],
        answerTex: named.answerTex,
        answerText: named.answerText,
        cues: [polygonCue, ...corners],
        warnings: [],
      },
    };
  }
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

/**
 * «Построить параллельные сечения» by the trace method: through each of the two skew lines a
 * plane parallel to the other, and the section of the figure by each, built the way the
 * one-plane section is (`traceConstruction`, whose premises hold the parallel from the start).
 * The second construction's steps carry the prefix `beta-`, so every step id is unique; its
 * letters are chosen after the first's, so no two points of the solution share one.
 */
function solveParallelSections(input: SolveInput): SolveOutcome {
  const pair = parallelSectionsGate(input);
  if (typeof pair === 'string') return { ok: false, error: pair };
  const { alpha, beta, alphaPolygon, betaPolygon } = pair;
  const labels = pairLabels(input, pair);

  const run = (given: GivenPlane, known: readonly Pt[] | undefined) => traceConstruction({
    ...input,
    allPoints: known === undefined ? input.allPoints : [...(input.allPoints ?? []), ...known],
    slots: { ...input.slots, plane: given.through },
    planes: { ...input.planes, plane: given },
  });
  const first = run(alpha, undefined);
  if (!first.ok) return first;
  // The letters the first construction gave its auxiliary points are taken for the second.
  const auxiliary: Pt[] = first.built.filter((point) => point.kind === 'aux')
    .map((point, index) => ({ id: `trace-alpha-aux-${index}`, name: plainName(point.label.display), position: point.at }));
  const second = run(beta, [...alphaCorners(alphaPolygon, labels.alpha), ...auxiliary]);
  if (!second.ok) return second;

  const heading = (given: GivenPlane, second: boolean, polygon: readonly V3[]): SolutionStep => {
    const [p, q] = given.through;
    const [c, d] = given.lines[0];
    const own = `${escapeName(p.name)}${escapeName(q.name)}`;
    const other = `${escapeName(c.name)}${escapeName(d.name)}`;
    const symbol = second ? '\\beta' : '\\alpha';
    const cue: Cue = { kind: 'plane', plane: given.plane, outline: [...polygon], color: second ? 'b' : 'a' };
    return {
      id: second ? 'plane-beta' : 'plane-alpha',
      title: pairPlaneTitle(given, second),
      lines: [`${symbol}\\supset ${own},\\quad ${symbol}\\parallel ${other}`],
      note: `Плоскость ${second ? 'β' : 'α'} проходит через прямую ${displayName(p.name)}${displayName(q.name)} параллельно прямой ${displayName(c.name)}${displayName(d.name)}. `
        + 'Для скрещивающихся прямых такая плоскость одна: сечение ею и строим следами.',
      cues: [cue],
    };
  };
  const block = (construction: { steps: SolutionStep[]; polygon: V3[]; labels: PolygonLabel[] }, second: boolean): SolutionStep[] => {
    const color = second ? 'b' : 'a';
    const { step } = verticesStep(construction.polygon, construction.labels, 'Сечение построено: его вершины.');
    const all = [...construction.steps, step].map((one) => retinted(one, color));
    // The construction calls its plane α; the second one is β, and its steps must say so.
    const asBeta = (one: SolutionStep): SolutionStep => ({
      ...one,
      id: `beta-${one.id}`,
      title: one.title.replaceAll('α', 'β'),
      lines: one.lines.map((line) => line.replaceAll('\\alpha', '\\beta')),
      ...(one.note === undefined ? {} : { note: one.note.replaceAll('α', 'β') }),
    });
    // Both blocks follow the same steps on different planes, so each title says whose section it belongs to.
    const owned = (one: SolutionStep): SolutionStep => ({ ...one, title: `${one.title} — ${second ? 'второе' : 'первое'} сечение` });
    return (second ? all.map(asBeta) : all).map(owned);
  };

  return {
    ok: true,
    solution: {
      question: getTaskSpec('construct-parallel-sections').title,
      steps: [
        heading(alpha, false, alphaPolygon), ...block(first, false),
        heading(beta, true, betaPolygon), ...block(second, true),
      ],
      ...constructedPair(labels.alpha, labels.beta),
      cues: pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta),
      warnings: [],
    },
  };
}
