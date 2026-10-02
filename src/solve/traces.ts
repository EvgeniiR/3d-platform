import { sectionCoordinateSteps } from './sectionCoordinates';
import { tr } from '../i18n/messages';
/**
 * The trace method (“Trace method”): the section of a polyhedron built the way it is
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
 * Where the faces alone give no start or get stuck, the walk may draw in a diagonal section
 * of the figure (`standardSections.ts`): a plane the definition names, whose sides are edges
 * and face diagonals, so its trace hands points to the faces along those lines and takes
 * points from them. Each way through — faces only, or through one or two sections — is a
 * route priced by `routes.ts`; the cheapest is shown and the others are listed.
 *
 * What the method does not do is draw any other auxiliary plane — an internal projection —
 * or derive a parallel by similarity: where a face plane can be reached only that way, the
 * method says which face plane it could not reach and what it had there, and the geometric
 * or the coordinate argument stays available (D-091).
 */

import { crossLines, crossPlane } from '../geometry/cross';
import { polygonName } from '../geometry/polygonKind';
import { crossSection, planeFromPoints, polygonArea, type Plane } from '../geometry/section';
import { displayName, escapeName, lengthAnswer, plainName, radToPlain, radToTex, vecToTex } from '../math/format';
import { RAD_ONE, radAbs, radDiv, radEq, radIsZero, radSign, radSub } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { faceRefsForDisplay } from '../model/scene';
import { parallelFaceIndices, parallelFacesReason, parallelSegmentsReason, readFigure } from './figureParallels';
import { namedPlane, planeLabel, sectionInNamedOrder } from './planeNames';
import { labelPolygon, lengthDerivation, nameLabel, polygonAreaSteps, productSubstitutionTex, quotientSubstitutionTex, ratioAnswerTex, vectorTex, type PolygonLabel } from './helpers';
import { divisionRatio, meetingDistance, meetingPointName, segmentMeetsPlane } from './segmentPlane';
import { constructedSection, sectionKindSteps } from './sectionKind';
import { carrierName, type CarrierRef, type KnownPoint, type PointHow } from './planarRatio';
import { chooseRoute, compareRoutes, routeCost, routeKey, routeLabels, type RouteCode, type RouteOption, type StepKind } from './routes';
import { standardSections } from './standardSections';
import { alphaCorners, constructedPair, pairCues, pairLabels, pairPlaneTitle, parallelSectionsGate, retinted } from './parallelSections';
import { faceView, lookAcross } from './stepViews';
import type { SolveInput } from './solvers';
import { planeOfSlot } from './givenPlane';
import { KIND_METHODS, hasOriginalRefusals, otherMethodsSentence } from './methodSupport';
import { FIGURE_TARGET, getTaskSpec, NOTE_BUDGET, usesBodyFormulas, type Cue, type GivenPlane, type Pt, type Solution, type SolutionStep, type SolveOutcome, type StepView, type TaskKind } from './types';

/** The refusals a caller can recognise (the sweep in `traces.test.ts` tells them apart). */
export const TRACE_NO_START = tr("Ни одна пара из точек");
export const TRACE_STUCK = tr("След на грани");
export const TRACE_INEXPRESSIBLE = tr("Точку пересечения следа с прямой ребра не удалось выразить точно");
/** The start refusal of a plane given by parallelism: its through points alone may not share a face. */
export const TRACE_NO_PARALLEL_START = tr("Методу следов не с чего начать");
const CHOOSE_OTHER = tr("Выберите геометрический или координатно-векторный метод.");
/** The geometric method argues from three points only, so a plane given by parallelism has one alternative. */
const CHOOSE_COORDINATE = tr("Выберите координатно-векторный метод.");
/** A defect of the construction, never shown as a step: the drawing would claim what the model denies (D-069). */
const MISMATCH_TEXT = tr("Построение методом следов не совпало с точным сечением.");
const MISMATCH = `${MISMATCH_TEXT} ${CHOOSE_OTHER}`;
const INEXPRESSIBLE = tr("{{0}} в поддерживаемых радикалах. Выберите координатно-векторный метод.", [TRACE_INEXPRESSIBLE]);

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
  /** The face across this edge; -1 for a side of a diagonal section. */
  other: number;
  /** A diagonal of a face that is a side of a diagonal section: its line lies in that one face. */
  diagonal?: boolean;
}

/**
 * A plane the walk draws a trace in: a face of the figure, or one of its diagonal sections
 * (`standardSections.ts`) — then `edges` are the section's sides, figure edges or face
 * diagonals, and `section` says why the plane is one.
 */
interface Face {
  index: number;
  vertices: V3[];
  plane: Plane;
  edges: FaceEdge[];
  name: PolygonLabel;
  /** The corners as points of the scene, in the order `name` writes them. */
  refs: Pt[];
  section?: { reason: string; parallelogram?: string; fact: string };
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
  /** How the construction found it: the trace it lies on, and the line that trace was cut on. */
  origin?: Origin;
}

/** A trace as drawn: through two known points, or through one parallel to the line `along`. */
type TraceLine =
  | { kind: 'join'; through: [Introduced, Introduced] }
  | { kind: 'parallel'; through: Introduced; along: [V3, V3] };

interface Origin { carrier: Face; on: FaceEdge; line: TraceLine }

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
  /** The line it was found on: an edge, or a diagonal of a face that is a side of a diagonal section. */
  edge: [V3, V3];
  kind: 'vertex' | 'corner' | 'aux';
  /** Its provenance in the terms of the planar ratio engine. */
  how: PointHow;
}

/**
 * One way the walk reaches the section (stage 7 routes): by the faces alone, or through
 * diagonal sections it draws a trace in. `shape` prices it (§4.2 of `routes.ts`).
 */
export interface TraceRoute { code: RouteCode; label: string; shape: StepKind[]; steps: SolutionStep[]; built: BuiltPoint[] }

export type TraceOutcome =
  | {
    ok: true; steps: SolutionStep[]; polygon: V3[]; labels: PolygonLabel[]; built: BuiltPoint[];
    /** The default route, whose steps and points the fields above are. */
    code: RouteCode; shape: StepKind[];
    /** Every route that reaches the section, the default among them. */
    routes: TraceRoute[];
  }
  | { ok: false; error: string };

/** What one route's walk drew: its steps and points, its shape, the sections it used, and with a target the trace there. */
interface RouteRun { steps: SolutionStep[]; built: BuiltPoint[]; shape: StepKind[]; used: Face[]; plane: { line: [Pt, Pt]; points: KnownPoint[] } | null }

/** The trace on one plane by one route, with what `traceOnPlane` hands on. */
interface PartialTrace { code: RouteCode; label: string; shape: StepKind[]; steps: SolutionStep[]; line: [Pt, Pt]; points: KnownPoint[]; carrier: CarrierRef }

export type PlaneTrace =
  | { ok: true; steps: SolutionStep[]; line: [Pt, Pt]; points: KnownPoint[]; shape: StepKind[]; carrier: CarrierRef; route: RouteCode; label: string }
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
      return { ok: false, error: tr("Не все вершины фигуры названы: метод следов записывает грани по именам вершин. {{0}}", [chooseOther]) };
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
    if (!plane) return { ok: false, error: tr("У фигуры есть вырожденная грань: метод следов не может работать с её плоскостью.") };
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
    const refs = namedPlane(vertices, input.planeNames) ?? cycle.map((id) => byId.get(id)!);
    built.push({ index, vertices, plane, edges, name: planeLabel(vertices, input) ?? joinNames(cycle.map((id) => nameLabel(byId.get(id)!.name))), refs });
  }
  for (const face of built) {
    for (const edge of face.edges) {
      const both = owners.get(edge.key) ?? [];
      if (both.length !== 2) {
        return { ok: false, error: input.surfaceError ?? tr("Поверхность фигуры не замкнута: у ребра должно быть ровно две грани.") };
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
    title: tr("Вершины сечения"),
    lines: [labels.map(label => label.tex).join('\\to ' )],
    note: tr('Каждая вершина сечения — заданная точка или найденное пересечение следа с ребром. Перечисляем их в порядке обхода. {{0}}', [purpose]),
    cues: [polygonCue, ...corners],
  };
  return { step, polygonCue, corners };
}

/** The steps that close the area task's trace construction: the polygon, its coordinates, its area. */
function measurementSteps(input: SolveInput, polygon: readonly V3[], labels: readonly PolygonLabel[]): { steps: SolutionStep[]; answerTex: string; cues: Cue[] } {
  const name = labels.map((label) => label.display).join('');
  const { step: vertices, polygonCue, corners } = verticesStep(polygon, labels, tr("По координатам вершин считаем площадь: сечение — {{0}} {{1}}.", [polygonName(polygon.length), name]));
  const given = planeOfSlot(input, 'plane');
  const coordinates = typeof given === 'string' ? [] : sectionCoordinateSteps(input, given.plane, polygon, labels, { coordinates: true, idPrefix: 'traces-' });
  const derivation = polygonArea(polygon);
  return { steps: [...coordinates, vertices, ...polygonAreaSteps(labels, polygon, triangle => planeLabel(triangle, input)?.display ?? null)], answerTex: `S = ${lengthAnswer(derivation)}`, cues: [polygonCue, ...corners] };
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
  const work = traceWork(input, names, null);
  if (!work.ok) return work;
  if ('full' in work) return work.full;
  return { ok: false, error: MISMATCH };
}

/**
 * The trace of the cutting plane on one plane of the figure — a face or a diagonal section,
 * `carrier` by its corners — with the minimal steps that draw it, for an argument that goes on
 * inside that plane (the geometric method's ratio). `line` is two points of the trace;
 * `points` are the points the steps found, each with its provenance in `planarRatio`'s terms,
 * and the given points of the plane. The route is the requested one when it draws this trace,
 * otherwise the cheapest that does (§4.2). `names` are the letters the caller has already given to
 * points the trace may reach, as for `traceConstruction`: a corner there is called so, and no
 * auxiliary point takes the letter.
 */
export function traceOnPlane(input: SolveInput, carrier: CarrierRef, route?: RouteCode, names: readonly { at: V3; name: string }[] = []): PlaneTrace {
  const all = tracesOnPlane(input, carrier, names);
  if (!all.ok) return all;
  const options = all.traces;
  const shaped = (option: (typeof options)[number]) => ({ ...option, code: option.route });
  return (route && options.find((option) => routeKey(option.route) === routeKey(route))) || options.reduce((best, option) => (compareShapes(shaped(option), shaped(best)) < 0 ? option : best));
}

/**
 * Every route by which the trace method draws the trace on `carrier`, as `traceOnPlane` hands
 * one on: the faces alone, or through the diagonal sections a walk needs. The geometric method
 * argues on each (stage 7, E): a trace that reaches the carrier through another section may put a
 * different point on the drawing — the textbook's point beyond the figure in §7 пр. 5.
 */
export function tracesOnPlane(input: SolveInput, carrier: CarrierRef, names: readonly { at: V3; name: string }[] = []): { ok: true; traces: Extract<PlaneTrace, { ok: true }>[] } | { ok: false; error: string } {
  const work = traceWork(input, names, carrier.points.map((point) => point.position));
  if (!work.ok) return work;
  // A plane through a face is that face: it has no trace to draw on another plane of the figure.
  if (!('partial' in work)) return { ok: false, error: tr("Секущая плоскость совпадает с плоскостью грани, и следа на плоскости {{0}} метод следов не строит.", [carrierName(carrier)]) };
  return { ok: true, traces: work.partial.map((option) => ({ ok: true, steps: option.steps, line: option.line, points: option.points, shape: option.shape, carrier: option.carrier, route: option.code, label: option.label })) };
}

/** The route order of `routes.ts` over trace routes, which carry their steps rather than a solution. */
function compareShapes(a: { code: RouteCode; label: string; shape: StepKind[]; steps: SolutionStep[] }, b: typeof a): number {
  const option = (route: typeof a): RouteOption => ({ code: route.code, label: route.label, cost: routeCost(route.shape), shape: route.shape, solution: { question: '', answerTex: '', cues: [], warnings: [], steps: route.steps } });
  return compareRoutes(option(a), option(b));
}

type Work =
  | { ok: false; error: string }
  | { ok: true; full: Extract<TraceOutcome, { ok: true }> }
  | { ok: true; partial: PartialTrace[] };

/** The trace method's work: the whole section by every route, or, with `target`, the trace on that one plane. */
function traceWork(input: SolveInput, names: readonly { at: V3; name: string }[], target: readonly V3[] | null): Work {
  const faces = input.faces ?? [];
  if (faces.length === 0) {
    return { ok: false, error: input.surfaceError ?? tr("Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин") };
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
    return { ok: false, error: tr("Плоскость касается многогранника {{0}}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.", [cut.section.kind === 'point' ? tr("в точке") : tr("по ребру")]) };
  }
  const read = readFaces(input, faces, chooseOther);
  if (!read.ok) return read;
  const polygon = sectionInNamedOrder(cut.section.polygon, input.planeNames);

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

  /** The one-step argument of a plane through a face: one route, by that face. */
  const coincidence = (step: SolutionStep): Work => {
    const route: TraceRoute = { code: { kind: 'traces', sections: [] }, label: routeLabels.tracesFaces(), shape: ['trace'], steps: [step], built: [] };
    return { ok: true, full: { ok: true, steps: [step], polygon, labels: sectionLabels, built: [], code: route.code, shape: route.shape, routes: [route] } };
  };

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
      return { ok: false, error: tr("Плоскость совпадает с плоскостью грани {{0}}, но точка {{1}} не лежит ни на этой грани, ни на прямой её ребра — методу следов нечем обосновать совпадение. Выберите координатно-векторный метод.", [face.name.display, outside.label.display]) };
    }
    const step: SolutionStep = {
      id: 'traces-face',
      title: tr("Плоскость совпадает с гранью {{0}}", [face.name.display]),
      lines: [
        `\\alpha=${alphaTex}`,
        ...givenIntro.map((intro) => membershipLine(intro, face)),
        `\\alpha=(${face.name.tex}),\\qquad \\alpha\\cap\\mathcal P=${face.name.tex}`,
      ],
      note: tr("Три точки секущей плоскости лежат в плоскости грани {{0}}, а через три точки, не лежащие на одной прямой, проходит единственная плоскость — значит α совпадает с плоскостью этой грани. Выпуклый многогранник лежит по одну сторону от плоскости грани, поэтому сечение — сама грань {{1}}.", [face.name.display, face.name.display]),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return coincidence(step);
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
      return { ok: false, error: tr("Секущая плоскость совпадает с плоскостью грани {{0}}: сечение — сама эта грань, следов у него нет. {{1}}", [face.name.display, CHOOSE_COORDINATE]) };
    }
    const betaName = joinNames(beta!.map((ref) => nameLabel(ref.name)));
    const step: SolutionStep = {
      id: 'traces-face',
      title: tr("Плоскость совпадает с гранью {{0}}", [face.name.display]),
      lines: [
        `\\alpha=${alphaTex}`,
        membershipLine(point, face),
        `(${betaName.tex})=(${across.other.name.tex})\\parallel(${face.name.tex})`,
        `\\alpha=(${face.name.tex}),\\qquad \\alpha\\cap\\mathcal P=${face.name.tex}`,
      ],
      note: tr("Плоскость ({{0}}) — это плоскость грани {{1}}, а она параллельна грани {{2}} ({{3}}), плоскость которой проходит через {{4}}. Через точку проходит единственная плоскость, параллельная данной, поэтому α — плоскость грани {{5}}, и сечение — сама эта грань.", [betaName.display, across.other.name.display, face.name.display, across.reason, point.label.display, face.name.display]),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        { kind: 'polygon', points: across.other.vertices, color: 'aux' },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return coincidence(step);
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

  // ─── the diagonal sections a route may draw a trace in ───
  // Only the figure's catalogue (owner's decision, stage 7): a plane the definition names,
  // never one the coordinates suggest. A section parallel to α, or holding a line of α among
  // its sides, has no trace to add.
  const sections: Face[] = [];
  const figureCorners = figure ? figure.vertices.map((at) => known.find((point) => vEq(point.position, at))) : [];
  if (figure && figureCorners.every((point) => point !== undefined)) {
    const cornerPts = figureCorners as Pt[];
    const edgeByKey = new Map<string, FaceEdge>();
    for (const face of read.faces) for (const edge of face.edges) if (!edgeByKey.has(edge.key)) edgeByKey.set(edge.key, edge);
    for (const section of standardSections(figure, faces, (index) => nameLabel(cornerPts[index].name))) {
      if (vIsZero(vCross(section.plane.normal, alpha.normal))) continue;
      const edges = section.sides.map(({ from, to }): FaceEdge => {
        const [p, q] = [figure.vertices[from], figure.vertices[to]];
        const key = [pointKey(p), pointKey(q)].sort().join('#');
        const edge = edgeByKey.get(key);
        if (edge) return { ...edge, other: -1 };
        const [first, second] = NAME_ORDER.compare(plainName(cornerPts[from].name), plainName(cornerPts[to].name)) <= 0 ? [cornerPts[from], cornerPts[to]] : [cornerPts[to], cornerPts[from]];
        return { key, from: p, to: q, name: joinNames([nameLabel(first.name), nameLabel(second.name)]), fromName: nameLabel(cornerPts[from].name), toName: nameLabel(cornerPts[to].name), other: -1, diagonal: true };
      });
      if (edges.some((edge) => inAlpha(edge.from) && inAlpha(edge.to))) continue;
      for (const edge of edges) {
        if (edgePoints.has(edge.key)) continue;
        const hit = crossPlane(edge.from, vSub(edge.to, edge.from), alpha);
        edgePoints.set(edge.key, hit.ok ? hit.at : null);
      }
      const refs = namedPlane(section.vertices, input.planeNames) ?? section.indices.map((index) => cornerPts[index]);
      const name = planeLabel(section.vertices, input) ?? section.name;
      // A section through two parallel edges is a parallelogram by its definition; a pyramid's
      // holds a diagonal of the base.
      const pair = edges.filter((edge) => !edge.diagonal).sort((p, q) => NAME_ORDER.compare(plainName(p.name.display), plainName(q.name.display)));
      const parallelogram = edges.length === 4 && pair.length === 2 ? pair : null;
      const diagonal = edges.find((edge) => edge.diagonal);
      const fact = parallelogram
        ? `${parallelogram[0].name.tex}\\parallel ${parallelogram[1].name.tex},\\ ${parallelogram[0].name.tex}=${parallelogram[1].name.tex}`
        : `${diagonal?.name.tex ?? ''}\\subset(${name.tex})`;
      sections.push({
        index: read.faces.length + sections.length, vertices: section.vertices, plane: section.plane, edges, name, refs,
        section: {
          reason: section.reason, fact,
          ...(parallelogram ? { parallelogram: tr("{{0}} ∥ {{1}} и {{2}} = {{3}}", [parallelogram[0].name.display, parallelogram[1].name.display, parallelogram[0].name.display, parallelogram[1].name.display]) } : {}),
        },
      });
    }
  }
  // A given point stands in a section as a corner or on the line of a side, never inside it:
  // inside, only coordinates would say it lies there.
  for (const intro of givenIntro) {
    for (const section of sections) {
      const where = membership(section, intro.at);
      if (where && where.kind !== 'face') intro.given!.memberships.set(section.index, where);
    }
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
      ? tr("Плоскости α и ({{0}}) параллельны по условию, прямая {{1}} лежит в ({{2}})", [beta.display, line.display, beta.display])
      : tr("Плоскость α параллельна {{0}} по условию", [line.display]);
    const through = tr("— проводим её через {{0}}.", [a.label.display]);
    const carried = tr("— проводим его через {{0}}.", [a.label.display]);
    let lines: string[];
    let note: string;
    if (along) {
      lines = [...premiseLines, ...(beta ? [`${line.tex}\\subset(${beta.tex})`] : []), `${line.tex}\\parallel ${along.name.tex}`];
      note = tr("{{0}}, а {{1}} ∥ {{2}} ({{3}}), поэтому след α на плоскости грани {{4}} параллелен {{5}} {{6}}", [premiseWords, line.display, along.name.display, reason, f.display, reference.display, carried]);
    } else if (parallelFace) {
      lines = [...premiseLines, `${line.tex}\\subset(${parallelFace.name.tex})`, `(${parallelFace.name.tex})\\parallel(${f.tex})`];
      const lies = beta ? tr("{{0}} и", [premiseWords]) : tr("{{0}}, а {{1}} лежит", [premiseWords, line.display]);
      note = tr("{{0}} в плоскости грани {{1}}, параллельной грани {{2}} ({{3}}), поэтому след α на плоскости грани {{4}} параллелен {{5}} {{6}}", [lies, parallelFace.name.display, f.display, reason, f.display, line.display, carried]);
    } else if (beta) {
      lines = [...premiseLines, `(${f.tex})\\cap(${beta.tex})=${line.tex}`];
      note = tr("Плоскости α и ({{0}}) параллельны по условию, а плоскость грани {{1}} пересекает ({{2}}) по прямой {{3}}, значит, α — по прямой, параллельной {{4}}, {{5}}", [beta.display, f.display, beta.display, line.display, line.display, through]);
    } else {
      lines = [...premiseLines, `${line.tex}\\subset(${f.tex})`];
      note = tr("Плоскость α параллельна {{0}} по условию, а {{1}} лежит в плоскости грани {{2}}, поэтому α пересекает её по прямой, параллельной {{3}}, {{4}}", [line.display, line.display, f.display, line.display, through]);
    }
    lines.push(`\\alpha\\cap(${f.tex})=${trace}\\parallel ${reference.tex}`);
    const cues: Cue[] = [{ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: line.display }];
    if (along) cues.push({ kind: 'segment', from: along.from, to: along.to, color: 'b' });
    if (parallelFace) cues.push({ kind: 'polygon', points: parallelFace.vertices, color: 'aux' });
    return { lines, note, cues, reference };
  };

  const chained = chainSides(sides);
  /** How soon the faces alone reach each face plane: a section route must do better somewhere. */
  let faceRounds: Map<number, number> | null = null;
  /**
   * One route: the faces, and the diagonal sections `route` lets the walk draw a trace in.
   * With `target`, only the trace on that plane is drawn, with what it needs before it.
   */
  const runRoute = (route: readonly Face[], target: Face | null): { ok: true; run: RouteRun } | { ok: false; error: string } => {
    const carriers = new Map([...read.faces, ...route].map((carrier) => [carrier.index, carrier]));
    const faceOf = (index: number): Face => carriers.get(index)!;
    /**
     * The lines of the route's sections, each with the carriers holding it and their own
     * object for it: a figure edge in its two faces, a face diagonal in its face, a side in
     * every section of the route that has it.
     */
    const lines = new Map<string, Map<number, FaceEdge>>();
    for (const section of route) {
      for (const edge of section.edges) {
        const owners = lines.get(edge.key) ?? new Map<number, FaceEdge>();
        owners.set(section.index, edge);
        for (const face of read.faces) {
          const own = face.edges.find((candidate) => candidate.key === edge.key);
          if (own) owners.set(face.index, own);
          else if (edge.diagonal && face.vertices.some((v) => vEq(v, edge.from)) && face.vertices.some((v) => vEq(v, edge.to))) owners.set(face.index, edge);
        }
        lines.set(edge.key, owners);
      }
    }
    /**
     * The points of α that reach `target` along a line of a section: from the section to a
     * face or another section holding that line, or from a face to a section. `line` is the
     * target's object for the line, `own` the source's. Face to face is the walk's own.
     */
    const sectionReach = (target: Face): { at: V3; key: string; line: FaceEdge; source: Face; own: FaceEdge }[] => {
      const found: { at: V3; key: string; line: FaceEdge; source: Face; own: FaceEdge }[] = [];
      for (const [lineKey, owners] of lines) {
        const line = owners.get(target.index);
        const at = line ? edgePoints.get(lineKey) : null;
        if (!line || !at) continue;
        for (const [index, own] of owners) {
          const source = faceOf(index);
          if (index !== target.index && (source.section || target.section)) found.push({ at, key: pointKey(at), line, source, own });
        }
      }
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
      for (const reach of sectionReach(face)) {
        if (!traceRound.has(reach.source.index) || found.has(reach.key)) continue;
        found.set(reach.key, introduced.get(reach.key) ?? { at: reach.at, key: reach.key, label: labelAt.get(reach.key) ?? nameLabel(''), vertex: vertexKeys.has(reach.key), onEdge: reach.line });
      }
      return [...found.values()];
    };
    // A parallel carried from another trace fixes a trace only on a face the plane crosses:
    // the trace is then drawn as a side of the section, and the side's ends name it. A premise
    // fixes one on any face plane holding a known point — on a face the plane does not cross,
    // the trace is drawn for its meetings with the lines of the edges, which reach the
    // neighbours (a plane through A₁ parallel to AD₁ meets the plane of AA₁D₁D beyond D₁).
    // A section is never a side of the section: only a premise fixes a direction in it.
    const directionsOn = (face: Face, usable: (carrier: Face) => boolean): Direction[] => (sideOf.has(face.index) ? directionsFor(face, usable) : premiseDirections(face));
    const parallelReady = (face: Face): boolean => knownIn(face).length >= 1
      && directionsOn(face, (carrier) => traceRound.has(carrier.index)).length > 0;
    for (let round = 0; ; round += 1) {
      const fresh = [...carriers.values()].filter((face) => !traceRound.has(face.index) && (knownIn(face).length >= 2 || parallelReady(face)));
      if (fresh.length === 0) break;
      for (const face of fresh) traceRound.set(face.index, round);
    }

    // ─── refusals the closure decides ───
    if (![...traceRound.values()].some((round) => round === 0)) {
      if (byParallel) return { ok: false, error: `${TRACE_NO_PARALLEL_START}: ${missingStart(field, givenIntro.some((intro) => [...intro.given!.memberships.keys()].some((index) => index < read.faces.length)))}. ${chooseOther}` };
      return { ok: false, error: tr("{{0}} {{1}} не лежит в одной грани многогранника: методу следов не с чего начать — первый след нужно строить вспомогательной плоскостью (внутренним проектированием). {{2}}", [TRACE_NO_START, alphaDisplay, chooseOther]) };
    }
    // A section the closure never reaches cannot be drawn in, and one that brings no face plane
    // within reach sooner than the faces alone do adds nothing to argue with: either way the
    // route is the face route again, and its walks are not worth drawing.
    if (route.length === 0) faceRounds = new Map(traceRound);
    else if (route.some((section) => !traceRound.has(section.index))
      || (!target && faceRounds && read.faces.every((face) => (traceRound.get(face.index) ?? Infinity) >= (faceRounds!.get(face.index) ?? Infinity)))) {
      return { ok: false, error: mismatch };
    }
    if (target && !traceRound.has(target.index)) {
      return { ok: false, error: tr("След секущей плоскости на плоскости {{0}} методом следов не строится. {{1}}", [carrierWords(target), chooseOther]) };
    }
    if (!chained) return { ok: false, error: mismatch };
    const unreachable = target ? undefined : chained.find((side) => !side.faces.some((index) => traceRound.has(index)));
    if (unreachable) {
      const face = faceOf(unreachable.faces[0]);
      const have = knownIn(face);
      if (inexpressible) return { ok: false, error: INEXPRESSIBLE };
      const lacking = tr("{{0}} {{1}} не строится: в плоскости этой грани", [TRACE_STUCK, face.name.display]);
      const beyond = sections.length === 0
        ? tr("Продолжить можно параллельной прямой, которую нужно доказать отдельно (например, подобием), или вспомогательной плоскостью, а этих построений метод следов не делает.")
        : tr("Продолжить можно параллельной прямой, которую нужно доказать отдельно (например, подобием), или вспомогательной плоскостью; диагональные сечения фигуры здесь не помогают, а других построений метод следов не делает.");
      if (have.length === 0) return { ok: false, error: tr("{{0}} не найдено ни одной точки секущей плоскости: построенные следы до неё не доходят. {{1}} {{2}}", [lacking, beyond, chooseOther]) };
      const point = have[0].label.display || tr("точка на прямой {{0}}", [have[0].onEdge?.name.display ?? '']).trim();
      const noDirection = byParallel
        ? tr("ни одна прямая из условия не лежит в этой грани и не параллельна её ребру, и следа на параллельной грани тоже нет")
        : tr("в секущей плоскости не найдено ни ребра, параллельного по определению фигуры ребру этой грани, ни следа на грани, параллельной этой");
      return { ok: false, error: tr("{{0}} известна только одна точка секущей плоскости — {{1}}, а направления следа нет: {{2}}. {{3}} {{4}}", [lacking, point, noDirection, beyond, chooseOther]) };
    }

    // ─── the walk ───
    const pairs: [number, number][] = ([[0, 1], [0, 2], [1, 2]] as [number, number][]).filter(([, j]) => j < givenIntro.length);
    const startIndex = pairs.map(([i, j]) => chained.findIndex((side) => side.faces.some((f) => givenIntro[i].given!.memberships.has(f) && givenIntro[j].given!.memberships.has(f)))).find((index) => index >= 0)
      ?? Math.max(0, chained.findIndex((side) => side.faces.some((f) => traceRound.get(f) === 0)));
    /** A walk's steps, and `merges`: how many continuations its steps mark instead of steps of their own. */
    interface Walk {
      steps: SolutionStep[]; built: BuiltPoint[]; failure: string | null; outOfTurn: number; merges: number;
      /** The §4.2 kinds of what the walk drew, for the route's cost. */
      shape: StepKind[];
      /** The sections the walk drew a trace in. */
      used: Face[];
      /** With a target: two points of its trace, and every point on the board with its provenance. */
      plane: { line: [Pt, Pt]; points: KnownPoint[] } | null;
    }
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
      interface Trace { at: V3; direction: V3; tex: string; display: string; extent: Introduced[]; shown: { tex: string; display: string; from: V3; to: V3 }; board: Board; line: TraceLine; ends: [Introduced, Introduced] }
      /**
       * The step that drew a trace, and what it shows on it: a continuation of an edge to that
       * trace is marked in this step when it fits (`MAX_MERGES`, `NOTE_BUDGET`), the way the board
       * marks all the meetings of one drawn line at once. Shared by the two faces of a side.
       */
      interface Board { step: SolutionStep; merged: number; shown: Introduced[] }
      const emitted = new Map<number, Trace>();
      const foundSides: [V3, V3][] = [];
      const built: { point: Omit<BuiltPoint, 'how'>; intro: Introduced }[] = [];
      const shape: StepKind[] = [];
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
      const introduce = (at: V3, onEdge: FaceEdge | undefined, origin?: Origin): Introduced => {
        const key = pointKey(at);
        const existing = onBoard.get(key);
        if (existing) return existing;
        const vertex = vertexKeys.has(key);
        const scene = known.find((point) => vEq(point.position, at));
        // A letter the caller has given to this place (the meeting point of a segment with α) is used wherever the walk reaches it.
        const named = names.find((entry) => vEq(entry.at, at));
        const label = scene ? nameLabel(scene.name) : labelAt.get(key) ?? (named ? nameLabel(named.name) : allocateAux());
        const intro: Introduced = { at, key, label, vertex, ...(vertex ? {} : { onEdge }), ...(origin ? { origin } : {}) };
        onBoard.set(key, intro);
        // A point on a face diagonal is never a corner of the section: the corners lie on edges.
        if (onEdge) built.push({ point: { at, label, edge: [onEdge.from, onEdge.to], kind: vertex ? 'vertex' : !onEdge.diagonal && withinSegment(onEdge, at) ? 'corner' : 'aux' }, intro });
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
      const mergeInto = (recipe: Trace, edge: FaceEdge, point: Introduced, nearerEnd: { at: V3; name: PolygonLabel }, inside = false): boolean => {
        const { board } = recipe;
        // A diagonal crossed inside the face needs no continuation, only its meeting with the trace.
        const clause = inside
          ? tr(" След пересекает {{0}} в точке {{1}}.", [edge.name.display, point.label.display])
          : tr(" Продолжим {{0}} до пересечения со следом — точка {{1}}.", [edge.name.display, point.label.display]);
        const note = board.step.note ?? '';
        if (board.merged >= MAX_MERGES || note.length + clause.length > NOTE_BUDGET) return false;
        const [lo, hi] = extremes(board.shown, recipe.direction);
        const nearest = radSign(vDot(vSub(point.at, lo.at), recipe.direction)) < 0 ? lo : hi;
        board.step.lines.push(`${recipe.tex}\\cap ${edge.name.tex}=${point.label.tex}`);
        board.step.note = note + clause;
        board.step.cues.push(
          { kind: 'segment', from: nearest.at, to: point.at, color: 'a', dashed: true },
          inside
            ? { kind: 'segment', from: edge.from, to: edge.to, color: 'b', label: edge.name.display }
            : { kind: 'segment', from: nearerEnd.at, to: point.at, color: 'b', dashed: true, label: `${nearerEnd.name.display}${point.label.display}` },
          pointCue(point, 'result'),
        );
        board.merged += 1;
        merges += 1;
        if (!inside) shape.push('outside-point');
        board.shown.push(point);
        return true;
      };

      /**
       * The step that continues an edge of `source` to where its trace meets the edge's line —
       * the line reaching `into`, the neighbour across the edge unless a caller names it. The
       * line may be a side of a diagonal section: a face diagonal, which a trace may also cross
       * inside the face, with nothing to continue.
       */
      const continueEdge = (source: Face, edge: FaceEdge, at: V3, into?: Face): Introduced | null => {
        const recipe = emitted.get(source.index)!;
        const direction = recipe.direction;
        const meet = crossLines(recipe.at, direction, edge.from, vSub(edge.to, edge.from));
        if (!meet.ok || !vEq(meet.at, at)) return null;
        // A point inside the edge is a vertex of the section, named by the step of the face
        // whose side ends there; reaching this line with one is a defect, not a construction.
        const inside = !vertexKeys.has(pointKey(at)) && withinSegment(edge, at);
        if (inside && !edge.diagonal) return null;
        const point = introduce(at, edge, { carrier: source, on: edge, line: recipe.line });
        const other = into ?? faceOf(edge.other);
        const trace = recipe.tex;
        const traceDisplay = recipe.display;
        const [lo, hi] = extremes(recipe.extent, direction);
        const nearestOnTrace = radSign(vDot(vSub(at, lo.at), direction)) < 0 ? lo : hi;
        const beyondTo = radSign(vDot(vSub(at, edge.to), vSub(edge.to, edge.from))) > 0;
        const nearerEnd = beyondTo ? { at: edge.to, name: edge.toName } : { at: edge.from, name: edge.fromName };
        const side = sideOf.get(source.index);
        recipe.extent.push(point);
        if (!point.vertex && mergeInto(recipe, edge, point, nearerEnd, inside)) return point;
        if (point.vertex) {
          shape.push('listing');
          steps.push({
            id: `traces-through-${plainName(point.label.display)}`,
            title: tr("След {{0}} проходит через вершину {{1}}", [traceDisplay, point.label.display]),
            lines: [`${trace}\\cap ${edge.name.tex}=${point.label.tex}`, `${point.label.tex}\\in\\alpha`],
            note: tr("Прямая {{0}} — след секущей плоскости на плоскости {{1}}, все её точки лежат в α. Она проходит через вершину {{2}} на {{3}} {{4}}, поэтому {{5}} принадлежит секущей плоскости.", [traceDisplay, carrierWords(source), point.label.display, edge.diagonal ? tr("диагонали") : tr("ребре"), edge.name.display, point.label.display]),
            cues: [outline(source), ...previousSides(), { kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true }, pointCue(point, 'result')],
            defines: point.label.display,
            view: onFace(source),
          });
          return point;
        }
        shape.push(inside ? 'listing' : 'outside-point');
        const line = edge.diagonal ? tr("диагональ") : tr("ребро");
        const meeting = inside ? tr("пересекаются в точке {{0}}", [point.label.display]) : tr("пересекаются: продолжаем {{0}} {{1}} за {{2}} до точки {{3}}", [line, edge.name.display, nearerEnd.name.display, point.label.display]);
        steps.push({
          id: `traces-continue-${plainName(edge.fromName.display)}-${plainName(edge.toName.display)}`,
          title: inside ? tr("След {{0}} пересекает {{1}}", [traceDisplay, edge.name.display]) : tr("Продолжаем {{0}} {{1}}", [line, edge.name.display]),
          lines: [`${trace}\\cap ${edge.name.tex}=${point.label.tex}`, `${point.label.tex}\\in ${edge.name.tex}\\subset(${other.name.tex})`],
          note: tr("Прямые {{0}} и {{1}} лежат в плоскости {{2}} и не параллельны, поэтому {{3}}. Прямая {{4}} лежит и в плоскости {{5}}, значит {{6}} — точка секущей плоскости в плоскости {{7}}.", [traceDisplay, edge.name.display, carrierWords(source), meeting, edge.name.display, carrierWords(other), point.label.display, other.section ? tr("этого сечения") : tr("этой грани")]),
          cues: [
            outline(source),
            ...previousSides(),
            ...(side ? [{ kind: 'segment', from: side[0], to: side[1], color: 'result' } as Cue] : [{ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true } as Cue]),
            { kind: 'segment', from: nearestOnTrace.at, to: at, color: 'a', dashed: true },
            inside
              ? { kind: 'segment', from: edge.from, to: edge.to, color: 'b', label: edge.name.display }
              : { kind: 'segment', from: nearerEnd.at, to: at, color: 'b', dashed: true, label: `${nearerEnd.name.display}${point.label.display}` },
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
        // Along the lines of the route's sections, priced as between faces.
        for (const reach of sectionReach(face)) {
          const round = traceRound.get(reach.source.index);
          if (round === undefined) continue;
          const already = onBoard.get(reach.key);
          if (already) { offer({ intro: already, cost: already.given ? 0 : 1 }); continue; }
          const stub: Introduced = { at: reach.at, key: reach.key, label: labelAt.get(reach.key) ?? nameLabel(''), vertex: vertexKeys.has(reach.key), onEdge: reach.line };
          offer({ intro: stub, cost: emitted.has(reach.source.index) ? 3 : 10 + round + 1, source: reach.source, edge: reach.own });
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
      /**
       * The trace on a diagonal section: through its two known points, or through one along a
       * premise, cut on the lines of its sides — every meeting inside the section, and the one a
       * caller needs (`wanted`) beyond it. The section is new to the class, so the step first
       * says why the plane is one, in a step of its own when one sentence would be too long.
       */
      const drawSection = (section: Face, ready: Introduced[], parallel: PremiseDirection | null, direction: V3, line: TraceLine, wanted?: FaceEdge): void => {
        const [a, b] = ready;
        // The trace lies in α: α holds the known points, and the premise is parallel to α.
        if (!radIsZero(vDot(alpha.normal, direction)) || !ready.every((point) => inAlpha(point.at))) { failure = mismatch; return; }
        const hits: { point: Introduced; edge: FaceEdge; inside: boolean }[] = [];
        const mark = (edge: FaceEdge): void => {
          const at = edgePoints.get(edge.key);
          if (!at || ready.some((point) => vEq(point.at, at)) || hits.some((hit) => vEq(hit.point.at, at))) return;
          hits.push({ point: introduce(at, edge, { carrier: section, on: edge, line }), edge, inside: withinSegment(edge, at) });
        };
        for (const edge of section.edges) {
          const at = edgePoints.get(edge.key);
          if (at && withinSegment(edge, at)) mark(edge);
        }
        const needed = wanted && section.edges.find((edge) => edge.key === wanted.key);
        if (needed) mark(needed);
        // A trace along a premise is named by the known point and a point it is cut in.
        if (parallel && hits.length === 0) for (const edge of section.edges) if (hits.length === 0) mark(edge);
        if (parallel && hits.length === 0) { failure = mismatch; return; }
        const ends: [Introduced, Introduced] = parallel ? [a, hits[0].point] : [a, b];
        const trace = `${ends[0].label.tex}${ends[1].label.tex}`;
        const traceDisplay = `${ends[0].label.display}${ends[1].label.display}`;
        const name = section.name;
        const marks = hits.map((hit) => `${hit.point.label.tex}\\in ${hit.edge.name.tex}`);
        const where = hits.map((hit) => `${hit.inside ? '' : tr("прямой ")}${hit.edge.name.display}`);
        const letters = hits.map((hit) => hit.point.label.display);
        const reach = hits.length === 0 ? '' : hits.length === 1 ? tr(" до {{0}} — точка {{1}}", [where[0], letters[0]]) : tr(" до {{0}} — точки {{1}}", [where.join(tr(" и до ")), letters.join(tr(" и "))]);
        const lines = [...(first ? [`\\alpha=${alphaTex}`] : []), membershipLine(a, section)];
        let reference: PolygonLabel | null = null;
        let body: string;
        const cues: Cue[] = [outline(section), ...previousSides()];
        if (!parallel) {
          lines.push(membershipLine(b, section));
          body = tr("{{0}}, {{1}}: обе точки лежат в секущей плоскости и в плоскости сечения, поэтому прямая {{2}} — след α на ней{{3}}.", [reasonText(a, section), reasonText(b, section), traceDisplay, hits.length ? tr("; продолжаем её{{0}}", [reach]) : '']);
        } else {
          const { premise, along, reason } = parallel;
          const premiseName = premise.name;
          const beta = premise.plane;
          reference = along && !onLine(along, a.at) ? along.name : premiseName;
          if (along) {
            lines.push(...(beta ? [`\\alpha\\parallel(${beta.tex})`, `${premiseName.tex}\\subset(${beta.tex}),\\ ${premiseName.tex}\\parallel ${along.name.tex}`] : [`${premiseName.tex}\\parallel\\alpha,\\ ${premiseName.tex}\\parallel ${along.name.tex}`]));
            const words = beta ? tr("Плоскости α и ({{0}}) параллельны по условию, прямая {{1}} лежит в ({{2}})", [beta.display, premiseName.display, beta.display]) : tr("Плоскость α параллельна {{0}} по условию", [premiseName.display]);
            body = tr("{{0}}, а {{1}} ∥ {{2}} ({{3}}), поэтому след α на плоскости сечения параллелен {{4}}; проводим его через {{5}}{{6}}.", [words, premiseName.display, along.name.display, reason, reference.display, a.label.display, reach]);
            cues.push({ kind: 'segment', from: along.from, to: along.to, color: 'b' });
          } else if (beta) {
            lines.push(`\\alpha\\parallel(${beta.tex}),\\ (${name.tex})\\cap(${beta.tex})=${premiseName.tex}`);
            body = tr("Плоскости α и ({{0}}) параллельны по условию, а плоскость сечения пересекает ({{1}}) по прямой {{2}}, значит, α — по прямой, параллельной {{3}}; проводим её через {{4}}{{5}}.", [beta.display, beta.display, premiseName.display, premiseName.display, a.label.display, reach]);
          } else {
            lines.push(`${premiseName.tex}\\subset(${name.tex}),\\ \\alpha\\parallel ${premiseName.tex}`);
            body = tr("α ∥ {{0}} и {{1}} лежит в его плоскости, поэтому α пересекает её по прямой, параллельной {{2}}; проводим её через {{3}}{{4}}.", [premiseName.display, premiseName.display, premiseName.display, a.label.display, reach]);
          }
          cues.push({ kind: 'segment', from: premise.from, to: premise.to, color: 'b', label: premiseName.display });
        }
        // The points on a line of their own: with them, the trace's line overflows a phone's column.
        lines.push(`\\alpha\\cap(${name.tex})=${trace}${reference ? `\\parallel ${reference.tex}` : ''}`);
        if (marks.length > 0) lines.push(marks.join(',\\ '));
        const extent = [...ready, ...hits.map((hit) => hit.point)];
        const [lo, hi] = extremes(extent, direction);
        cues.push({ kind: 'segment', from: lo.at, to: hi.at, color: 'a', dashed: true }, ...ready.map((point) => pointCue(point, 'a')), ...hits.map((hit) => pointCue(hit.point, 'result')));
        const { reason, fact } = section.section!;
        const whole = `${reason} ${body}`;
        if (whole.length > NOTE_BUDGET) {
          steps.push({
            id: `traces-section-${plainName(name.display)}-plane`,
            title: tr("Диагональное сечение {{0}}", [name.display]),
            lines: [fact],
            note: reason,
            cues: [outline(section), ...previousSides()],
            view: onFace(section),
          });
        }
        const step: SolutionStep = {
          id: `traces-section-${plainName(name.display)}`,
          title: tr("След на диагональном сечении {{0}}{{1}}", [name.display, reference ? tr(" параллелен {{0}}", [reference.display]) : '']),
          lines,
          note: whole.length > NOTE_BUDGET ? body : whole,
          cues,
          view: onFace(section),
          ...(hits.length > 0 && !known.some((point) => vEq(point.position, hits[0].point.at)) ? { defines: hits[0].point.label.display } : {}),
        };
        steps.push(step);
        shape.push('diagonal-section', 'trace', ...hits.filter((hit) => !hit.inside).map((): StepKind => 'outside-point'));
        first = false;
        emitted.set(section.index, {
          at: a.at, direction, tex: trace, display: traceDisplay, extent, board: { step, merged: 0, shown: [...extent] },
          shown: { tex: trace, display: traceDisplay, from: lo.at, to: hi.at }, line, ends,
        });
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
        if (visiting.has(face.index)) { failure = tr("Построение методом следов зациклилось на грани {{0}}. {{1}}", [face.name.display, chooseOther]); return; }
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
        if (!plan) { failure = tr("{{0}} {{1}} не строится. {{2}}", [TRACE_STUCK, face.name.display, chooseOther]); return; }
        const realize = (candidate: Candidate): Introduced | null => {
          if (candidate.source && !emitted.has(candidate.source.index)) emitFace(candidate.source, visiting, candidate.edge);
          if (failure) return null;
          let intro = onBoard.get(candidate.intro.key);
          if (!intro && candidate.source && candidate.edge) intro = continueEdge(candidate.source, candidate.edge, candidate.intro.at, candidate.source.section || face.section ? face : undefined) ?? undefined;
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
        const line: TraceLine = !parallel ? { kind: 'join', through: [a, b] } : {
          kind: 'parallel', through: a,
          along: parallel.kind === 'premise' ? [parallel.premise.from, parallel.premise.to]
            : parallel.kind === 'line' ? [parallel.edge.from, parallel.edge.to] : [carrier!.shown.from, carrier!.shown.to],
        };
        const origin = (edge: FaceEdge): Origin => ({ carrier: face, on: edge, line });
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
          if (at && side && withinSegment(edge, at) && !endpoints.some((p) => vEq(p.at, at))) endpoints.push(introduce(at, edge, origin(edge)));
        }
        if (side && (endpoints.length !== 2 || !endpoints.every((p) => vEq(p.at, side[0]) || vEq(p.at, side[1])))) { failure = mismatch; return; }
        if (face.section) { drawSection(face, ready, parallel as PremiseDirection | null, direction, line, wanted); return; }
        // A parallel on a face plane the section does not cross is named by its meeting with the
        // line of the edge a neighbour needs — or, drawn for no one in particular, the first.
        let marked: Introduced | null = null;
        if (parallel && !side) {
          const pick = [wanted, ...face.edges].find((edge): edge is FaceEdge => {
            const at = edge && face.edges.includes(edge) ? edgePoints.get(edge.key) : null;
            return !!at && !vertexKeys.has(pointKey(at)) && !vEq(at, a.at);
          });
          if (!pick) { failure = mismatch; return; }
          marked = introduce(edgePoints.get(pick.key)!, pick, origin(pick));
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
        const ends = fresh.map((p) => (p.vertex ? tr("{{0}} — вершина фигуры", [p.label.display]) : tr("{{0}} на ребре {{1}}", [p.label.display, edgeIn(p, face)!.name.display]))).join(', ');
        const sideText = side ? tr(" Внутри грани след — сторона сечения {{0}}.{{1}}", [sideName, ends ? tr(" Её концы — вершины сечения: {{0}}.", [ends]) : '']) : '';
        const shortSideText = side ? tr(" Сторона сечения — {{0}}{{1}}.", [sideName, ends ? `; ${ends}` : '']) : '';
        const cues: Cue[] = [outline(face), ...previousSides()];
        let title: string;
        let lines: string[];
        let note: string;
        if (!parallel) {
          title = side ? tr("След на грани {{0}}", [face.name.display]) : tr("След на плоскости грани {{0}}", [face.name.display]);
          lines = [
            ...(first ? [`\\alpha=${alphaTex}`] : []),
            membershipLine(a, face),
            membershipLine(b, face),
            `\\alpha\\cap(${face.name.tex})=${trace}`,
            ...fresh.map((p) => (p.vertex ? `${p.label.tex}\\in ${trace}` : `${trace}\\cap ${edgeIn(p, face)!.name.tex}=${p.label.tex}`)),
          ];
          note = tr("{{0}}, {{1}}: обе точки лежат в секущей плоскости и в плоскости грани {{2}}, поэтому прямая {{3}} — след α на этой грани.", [reasonText(a, face), reasonText(b, face), face.name.display, traceDisplay])
            + (side ? sideText : tr(" Саму грань секущая плоскость не задевает: след на её плоскости нужен для соседних граней."));
        } else if (parallel.kind === 'premise') {
          const premised = premiseStep(parallel, face, a, trace);
          title = tr("{{0}} {{1}} параллелен {{2}}", [side ? tr("След на грани") : tr("След на плоскости грани"), face.name.display, premised.reference.display]);
          lines = [
            ...(first ? [`\\alpha=${alphaTex}`] : []),
            membershipLine(a, face),
            ...premised.lines,
            ...fresh.filter((p) => !p.vertex).map((p) => `${p.label.tex}\\in ${edgeIn(p, face)!.name.tex}`),
          ];
          note = premised.note + (side ? shortSideText
            : tr(" Стороны сечения этот след не даёт; он пересекает прямую {{0}} в точке {{1}}.", [edgeIn(marked!, face)!.name.display, marked!.label.display]));
          cues.push(...premised.cues);
        } else {
          // The line through the known point parallel to an edge through that point is the edge
          // itself; the trace is then drawn parallel to the plane's own edge instead.
          const reference = parallel.kind === 'faces' ? carrier!.shown
            : onLine(parallel.along, a.at) ? parallel.edge.name : parallel.along.name;
          title = tr("След на грани {{0}} параллелен {{1}}", [face.name.display, reference.display]);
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
            ? tr("Плоскость сечения проходит через прямую {{0}}, параллельную {{1}} ({{2}}), поэтому она пересекает плоскость грани {{3}} по прямой, параллельной {{4}}, — проводим её через {{5}}.", [parallel.edge.name.display, parallel.along.name.display, parallel.reason, face.name.display, reference.display, a.label.display])
            : tr("Грани {{0}} и {{1}} параллельны ({{2}}), а две параллельные плоскости третья пересекает по параллельным прямым: проводим след через {{3}} параллельно {{4}}.", [parallel.carrier.name.display, face.name.display, parallel.reason, a.label.display, reference.display]))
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
        shape.push('trace');
        first = false;
        emitted.set(face.index, { at: a.at, direction, tex: trace, display: traceDisplay, extent, board: { step, merged: 0, shown: [...extent] }, line, ends: [traceFrom, traceTo],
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
      // With a target, only its trace and what it needs: the minimal steps before it.
      for (let step = 0; !target && step < chained.length && !failure; step += 1) {
        const side = chained[(startIndex + (forward ? step : chained.length - step)) % chained.length];
        // A side two faces share is found once, by whichever of them was drawn first.
        if (side.faces.some((index) => emitted.has(index))) continue;
        const face = side.faces.map(faceOf).find((candidate) => traceRound.has(candidate.index)) ?? faceOf(side.faces[0]);
        emitFace(face);
      }
      if (target) emitFace(target);
      const drawn = target ? emitted.get(target.index) : undefined;
      if (target && !drawn && !failure) failure = mismatch;

      // ─── provenance, in the planar ratio engine's terms ───
      const premisePoints = [...field.lines.flat(), ...(field.parallelTo ?? [])];
      const ptAt = (at: V3): Pt => {
        const named = known.find((point) => vEq(point.position, at)) ?? premisePoints.find((point) => vEq(point.position, at));
        if (named) return named;
        const name = plainName(onBoard.get(pointKey(at))?.label.display ?? '');
        return { id: `trace-${name}`, name, position: at };
      };
      const ptOf = (intro: Introduced): Pt => intro.given?.point ?? ptAt(intro.at);
      const howOf = (intro: Introduced): PointHow | null => {
        if (intro.vertex) return { kind: 'vertex' };
        if (intro.given) {
          // A given point is the statement's point of an edge line; one inside a face is none.
          const where = [...intro.given.memberships.values()].find((entry) => entry.kind === 'edge' || entry.kind === 'edge-line');
          if (!where || !('edge' in where)) return null;
          const { from, to } = where.edge;
          const leg = vSub(to, from);
          const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(leg[key]))!;
          const share = radDiv(vSub(intro.at, from)[axis], leg[axis]);
          return share === null ? null : { kind: 'given', on: [ptAt(from), ptAt(to)], share };
        }
        const origin = intro.origin;
        if (!origin) return null;
        const on: [Pt, Pt] = [ptAt(origin.on.from), ptAt(origin.on.to)];
        const carrier = carrierRef(origin.carrier);
        return origin.line.kind === 'join'
          ? { kind: 'join', through: [ptOf(origin.line.through[0]), ptOf(origin.line.through[1])], on, carrier }
          : { kind: 'parallel', through: ptOf(origin.line.through), along: [ptAt(origin.line.along[0]), ptAt(origin.line.along[1])], on, carrier };
      };
      const plane = drawn ? {
        line: [ptOf(drawn.ends[0]), ptOf(drawn.ends[1])] as [Pt, Pt],
        points: [...onBoard.values()].flatMap((intro): KnownPoint[] => {
          const how = howOf(intro);
          return how ? [{ point: ptOf(intro), how }] : [];
        }),
      } : null;
      return {
        steps, failure, outOfTurn, merges, shape, plane,
        built: built.map(({ point, intro }) => ({ ...point, how: howOf(intro) ?? { kind: 'vertex' } })),
        used: route.filter((section) => emitted.has(section.index)),
      };
    };
    // The shorter walk is the one shown, and between two equally long ones the walk that
    // draws fewer faces out of turn, so the section is read around its perimeter.
    if (target) {
      const only = walk(true);
      if (only.failure) return { ok: false, error: only.failure };
      return { ok: true, run: { steps: only.steps, built: only.built, shape: only.shape, used: only.used, plane: only.plane } };
    }
    const walks = [walk(true), walk(false)];
    // Between walks equally short once their continuations are marked, the one that was shorter
    // before stays: marking saves steps, it does not trade a parallel for an edge continued
    // outside the figure.
    const chosenWalk = walks.filter((candidate) => !candidate.failure)
      .sort((left, right) => left.steps.length - right.steps.length || (left.steps.length + left.merges) - (right.steps.length + right.merges) || left.outOfTurn - right.outOfTurn)[0];
    if (!chosenWalk) return { ok: false, error: walks[0].failure! };
    const { steps, built, shape, used } = chosenWalk;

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
      title: tr("Замыкаем многоугольник сечения"),
      lines: [`\\alpha\\cap\\mathcal P=${sectionLabels.map((label) => label.tex).join('')}`],
      note: tr("На каждой грани, которую пересекает плоскость, найдена сторона сечения: она лежит и на поверхности многогранника, и в секущей плоскости. У выпуклого многогранника замкнутый контур этих сторон и есть всё сечение — {{0}} {{1}}.", [polygonName(polygon.length), name]),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    });
    return { ok: true, run: { steps, built, shape: [...shape, 'closing'], used, plane: null } };
  };

  // ─── the routes: faces only, one diagonal section, and two where one is not enough ───
  const targetFace = target
    ? [...read.faces, ...sections].find((carrier) => carrier.vertices.length === target.length && target.every((at) => carrier.vertices.some((v) => vEq(v, at)))) ?? null
    : null;
  if (target && !targetFace) {
    return { ok: false, error: tr("Секущая плоскость не даёт следа, который метод следов строит на этой плоскости: она не грань и не диагональное сечение фигуры, или параллельна ей. {{0}}", [chooseOther]) };
  }
  const runs: { route: Face[]; run: RouteRun }[] = [];
  const attempt = (route: Face[]): string | null => {
    const result = runRoute(route, targetFace);
    if (!result.ok) return result.error;
    // A route names the sections it draws in; one whose walk never needed them is the face route again.
    if (result.run.used.length === route.length) runs.push({ route, run: result.run });
    return null;
  };
  const faceError = attempt([]);
  for (const section of sections) attempt([section]);
  if (runs.length === 0) {
    for (let i = 0; i < sections.length; i += 1) for (let j = i + 1; j < sections.length; j += 1) attempt([sections[i], sections[j]]);
  }
  if (runs.length === 0) return { ok: false, error: faceError ?? mismatch };
  const described = runs.map(({ route, run }) => ({
    run,
    code: { kind: 'traces', sections: route.map((section) => section.refs.map((point) => point.id)) } as RouteCode,
    label: route.length === 0 ? routeLabels.tracesFaces() : routeLabels.tracesSections(route.map((section) => section.name.display)),
    shape: run.shape,
    steps: run.steps,
  }));
  if (targetFace) {
    const carrier = carrierRef(targetFace);
    return { ok: true, partial: described.map(({ run, code, label, shape, steps }) => ({ code, label, shape, steps, line: run.plane!.line, points: run.plane!.points, carrier })) };
  }
  const routes: TraceRoute[] = described.map(({ run, code, label, shape, steps }) => ({ code, label, shape, steps, built: run.built }));
  const best = routes.reduce((chosen, option) => (compareShapes(option, chosen) < 0 ? option : chosen));
  return { ok: true, full: { ok: true, steps: best.steps, polygon, labels: sectionLabels, built: best.built, code: best.code, shape: best.shape, routes } };
}

/**
 * What a plane given by parallelism lacks for a first trace, in the words of its own
 * definition: no two of its points in one face, and no premise line in the plane of a face
 * holding one of them, nor parallel by the figure to such a face's edge.
 */
function missingStart(field: GivenPlane, onSurface: boolean): string {
  const names = field.through.map((point) => displayName(point.name));
  if (!onSurface) {
    return names.length === 1 ? tr("точка {{0}} не лежит ни на одной грани", [names[0]]) : tr("ни точка {{0}}, ни точка {{1}} не лежит ни на одной грани", [names[0], names[1]]);
  }
  return names.length === 1
    ? tr("на гранях с точкой {{0}} нет прямой из условия, по которой можно провести первый след", [names[0]])
    : tr("точки {{0}} и {{1}} не лежат на одной грани, а на гранях с одной из них нет прямой из условия, по которой можно провести первый след", [names[0], names[1]]);
}

/**
 * Each step of the walk stands on one face plane — the trace is argued inside it — so the
 * step is read face on: the face in true shape, its trace a line of it (D-060).
 */
function onFace(face: Face): StepView {
  if (face.section) {
    const name = face.name.display;
    // «диагональное сечение», not «сечение»: a drawing of the section α is named that way.
    return lookAcross(face.plane.normal, tr("на плоскость сечения {{0}}", [name]), face.vertices[0], { full: tr("диагональное сечение {{0}}", [name]), short: name });
  }
  return faceView(face.plane.normal, face.name.display, face.vertices[0]);
}

/** The plane in a sentence, after «в плоскости»: «грани BCC₁B₁», «сечения BDD₁B₁». */
function carrierWords(face: Face): string {
  return `${face.section ? tr("сечения") : tr("грани")} ${face.name.display}`;
}

/** The plane as the planar ratio engine takes it; a diagonal section of a prism is a parallelogram by definition. */
function carrierRef(face: Face): CarrierRef {
  return { kind: face.section ? 'section' : 'face', points: face.refs, ...(face.section ? { diagonal: true as const } : {}), ...(face.section?.parallelogram ? { parallelogram: face.section.parallelogram } : {}) };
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
  const own = face.edges.find((candidate) => intro.onEdge?.key === candidate.key) ?? face.edges.find((candidate) => onLine(candidate, intro.at));
  if (own) return own;
  // A point a diagonal section found on a diagonal of this face.
  const diagonal = intro.onEdge?.diagonal ? intro.onEdge : null;
  return diagonal && face.vertices.some((v) => vEq(v, diagonal.from)) && face.vertices.some((v) => vEq(v, diagonal.to)) ? diagonal : null;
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
  if (intro.vertex) return face.section
    ? tr("{{0}} — вершина сечения {{1}}", [name, face.name.display])
    : tr("{{0}} — вершина грани {{1}}", [name, face.name.display]);
  const edge = edgeIn(intro, face);
  if (!edge) return tr("{{0}} лежит на грани {{1}}", [name, face.name.display]);
  return withinSegment(edge, intro.at) ? tr("{{0}} лежит на {{1}} {{2}}", [name, edge.diagonal ? tr("диагонали") : tr("ребре"), edge.name.display]) : tr("{{0}} лежит на прямой {{1}}", [name, edge.name.display]);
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
  if (!meeting.ok) return { ok: false, error: tr("Точка пересечения прямой с плоскостью не найдена. ") + chooseCoordinate };
  const start = displayName(a.name);
  const end = displayName(b.name);
  const label = `${start}${end}`;

  const nameOf = (at: V3): string | undefined => (input.allPoints ?? []).find((point) => vEq(point.position, at))?.name;
  const edges = (input.faces ?? []).flatMap((face) => face.map((from, index) => ({ from, to: face[(index + 1) % face.length] })));
  const edge = edges.find((candidate) => !vEq(candidate.from, candidate.to) && onLine(candidate, a.position) && onLine(candidate, b.position));
  if (!edge) {
    return { ok: false, error: tr("Метод следов не находит, где плоскость пересекает отрезок {{0}}: он умеет это только для отрезка на ребре фигуры. {{1}}", [label, chooseCoordinate]) };
  }
  const edgeNames = [nameOf(edge.from), nameOf(edge.to)];
  const edgeName = edgeNames.every((name) => name !== undefined)
    ? (NAME_ORDER.compare(plainName(edgeNames[0]!), plainName(edgeNames[1]!)) <= 0 ? edgeNames : [...edgeNames].reverse()).map((name) => displayName(name!)).join('')
    : label;
  if (meeting.where === 'from') {
    return { ok: false, error: tr("Плоскость проходит через {{0}}: точка пересечения — сама {{1}}, и методом следов длину не найти. {{2}}", [start, start, chooseCoordinate]) };
  }
  if (!withinSegment(edge, meeting.point)) {
    return { ok: false, error: tr("Точка пересечения лежит вне ребра {{0}}, а сечение состоит из точек граней: метод следов её не строит. {{1}}", [edgeName, chooseCoordinate]) };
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
    ? tr("По координатам вершины {{0}} найдём, в каком отношении она делит отрезок {{1}}.", [display, label])
    : tr("По координатам вершины {{0}} найдём длину {{1}}{{2}}.", [display, start, display]);
  const { step: vertices, polygonCue, corners } = verticesStep(construction.polygon, construction.labels, purpose);
  const segmentCue: Cue = { kind: 'segment', from: a.position, to: b.position, color: 'b', label };
  const partCue = (from: V3, to: V3, text: string): Cue => ({ kind: 'segment', from, to, color: 'result', label: text });
  const parameterLines = [
    `${vectorTex(a, point)}=${vecToTex(along)}`,
    `${vectorTex(a, b)}=${vecToTex(across)}`,
    `${vectorTex(a, point)}=t\\,${vectorTex(a, b)}`,
    `t=${quotientSubstitutionTex([{ tex: radToTex(along[axis]) }], [radToTex(across[axis])])}=${radToTex(t)}`,
  ];
  const note = tr("Вершина {{0}} сечения построена на ребре {{1}}; по её координатам, найденным из этого построения, ", [display, edgeName]);
  let division: SolutionStep;
  let answerTex: string;
  let closing: Cue[];
  if (kind === 'segment-plane-ratio') {
    const rest = radSub(RAD_ONE, t);
    const value = divisionRatio(t);
    if (value === null) return { ok: false, error: tr("Отношение не удаётся записать точно. {{0}}", [chooseCoordinate]) };
    closing = [partCue(a.position, point.position, `${start}${display}`), partCue(point.position, b.position, `${display}${end}`)];
    division = {
      id: 'traces-division',
      title: tr("Отношение {{0}}{{1}} : {{2}}{{3}}", [start, display, display, end]),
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
      title: tr("Длина {{0}}{{1}}", [start, display]),
      lines: [...parameterLines, ...length.lines, `${first}=\\left|t\\right|\\cdot ${line}=${productSubstitutionTex([radAbs(t), length.value])}=${distance.tex}`],
      note: `${note}${start}${display} = |t|·${label}.`,
      cues: [polygonCue, segmentCue, ...closing, ...corners],
    };
    answerTex = `${first} = ${lengthAnswer(distance)}`;
  }
  return {
    ok: true,
    solution: routed(construction, input, (steps) => ({
      question: getTaskSpec(kind).title,
      steps: [...steps, ...sectionCoordinateSteps(input, field.plane, construction.polygon, construction.labels, { coordinates: true, idPrefix: 'traces-' }), vertices, division],
      answerTex,
      cues: [polygonCue, segmentCue, ...closing, ...corners],
      warnings: [],
    })),
  };
}

/**
 * The solution by the route the teacher chose, or by the cheapest (§4.2), listing every route
 * when there are two or more. `build` finishes a route's construction steps into a solution;
 * the finishing steps are the same for every route, since every route reaches the same polygon.
 */
function routed(construction: Extract<TraceOutcome, { ok: true }>, input: SolveInput, build: (steps: SolutionStep[]) => Solution): Solution {
  const options: RouteOption[] = construction.routes.map((route) => ({ code: route.code, label: route.label, cost: routeCost(route.shape), shape: route.shape, solution: build(route.steps) }));
  // One route and no choice to honour: the solution stays as it was before routes existed.
  if (options.length === 1 && !input.route) return options[0].solution;
  return chooseRoute(options, input.route);
}

/** The trace method as a solver: the construction, then the same measurement every method ends with. */
export function solveTraces(kind: TaskKind, input: SolveInput): SolveOutcome {
  if (!KIND_METHODS[kind].includes('traces')) {
    return { ok: false, error: hasOriginalRefusals(kind)
      ? tr("Метод следов строит сечение многогранника плоскостью. Для этой задачи выберите геометрический или координатно-векторный метод.")
      : tr("Метод следов только строит сечение многогранника и эту задачу не решает. {{0}}", [otherMethodsSentence(kind, 'traces')]) };
  }
  if (usesBodyFormulas(kind, input.targets?.[kind] ?? FIGURE_TARGET)) {
    return { ok: false, error: tr("Метод следов строит сечение многогранника по его граням, а у круглого тела граней нет: его сечение находится по формулам самого тела. Выберите доступный метод в списке.") };
  }
  if (input.surfaceError) return { ok: false, error: input.surfaceError };
  if (kind === 'segment-plane-ratio' || kind === 'segment-plane-length') return solveSegmentPlaneByTraces(kind, input);
  if (kind === 'construct-parallel-sections') return solveParallelSections(input);
  const construction = traceConstruction(input);
  if (!construction.ok) return construction;
  if (kind === 'construct-section') {
    // The answer of a construction is the section built; the trace construction is the argument.
    const { step, polygonCue, corners } = verticesStep(construction.polygon, construction.labels, tr("Сечение построено: его вершины."));
    return {
      ok: true,
      solution: routed(construction, input, (steps) => ({
        question: getTaskSpec(kind).title,
        steps: [...steps, step],
        ...constructedSection(construction.polygon, construction.labels),
        cues: [polygonCue, ...corners],
        warnings: [],
      })),
    };
  }
  if (kind === 'section-kind') {
    // The construction is the method's own; what the polygon is called is read from its exact
    // coordinates, the same metric part the area task has.
    const named = sectionKindSteps(construction.polygon, construction.labels);
    const given = planeOfSlot(input, 'plane');
    const coordinates = typeof given === 'string' ? [] : sectionCoordinateSteps(input, given.plane, construction.polygon, construction.labels, { coordinates: true, idPrefix: 'traces-' });
    const { step, polygonCue, corners } = verticesStep(construction.polygon, construction.labels,
      tr("По координатам вершин определяем вид сечения: найдём его стороны."));
    return {
      ok: true,
      solution: routed(construction, input, (steps) => ({
        question: getTaskSpec(kind).title,
        steps: [...steps, ...coordinates, step, ...named.steps],
        answerTex: named.answerTex,
        answerText: named.answerText,
        cues: [polygonCue, ...corners],
        warnings: [],
      })),
    };
  }
  const measured = measurementSteps(input, construction.polygon, construction.labels);
  return {
    ok: true,
    solution: routed(construction, input, (steps) => ({
      question: getTaskSpec('section').title,
      steps: [...steps, ...measured.steps],
      answerTex: measured.answerTex,
      cues: measured.cues,
      warnings: [],
    })),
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
      note: tr("Плоскость {{0}} проходит через прямую {{1}}{{2}} параллельно прямой {{3}}{{4}}. ", [second ? 'β' : 'α', displayName(p.name), displayName(q.name), displayName(c.name), displayName(d.name)])
        + tr("Для скрещивающихся прямых такая плоскость одна: сечение ею и строим следами."),
      cues: [cue],
    };
  };
  const block = (construction: { steps: SolutionStep[]; polygon: V3[]; labels: PolygonLabel[] }, second: boolean): SolutionStep[] => {
    const color = second ? 'b' : 'a';
    const { step } = verticesStep(construction.polygon, construction.labels, tr("Сечение построено: его вершины."));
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
    const owned = (one: SolutionStep): SolutionStep => ({ ...one, title: tr("{{0}} — {{1}} сечение", [one.title, second ? tr("второе") : tr("первое")]) });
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
