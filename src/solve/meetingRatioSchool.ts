import { tr } from '../i18n/messages';
/**
 * “In what ratio the point divides the segment” in the geometric method, for a point that is the
 * meeting of two lines of one plane (F1): the altitudes of a tetrahedron's faces, the
 * diagonals of a section.
 *
 * The length route (`SchoolProof.length`) measures both parts and divides, and it cannot for a
 * point a construction built — the meeting has no length the figure's definition gives. The
 * textbook answers it in a plane: the two lines lie in one face, one diagonal section
 * (`standardSections.ts`) or, in a tetrahedron, the plane through an edge and the midpoint of
 * the opposite edge (“section through edge AB and the midpoint L of edge CD”), and the ratio is an
 * hourglass there (`planarRatio.ts`, which owns the lemmas and what may be taken as known).
 *
 * This file only reads the task's points into that engine's terms: a vertex, a point the task
 * divides a segment with, the centre of a triangular face (on its median to the midpoint of one
 * edge, at 2 : 1), a meeting of two lines. Anything else is not claimed, and the caller keeps
 * the refusal of the length route. The midpoint of the edge the medians go to is the one point
 * the argument adds; it is named and defined in the first step, as the textbook does.
 * Coordinates only choose the carrier and certify (D-069, D-091): the engine checks every
 * relation it prints, and the ratio it returns is compared with the exact geometry here.
 */

import { displayName } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radAdd, radDiv, radEq, radFromInt, radIsZero, radMul } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vSub } from '../math/vec3';
import { definitionRefs } from '../model/definitions';
import type { PointDef, Scene, ScenePoint } from '../model/types';
import { namedPlane } from './planeNames';
import { freshPointName } from './helpers';
import { ParallelEngine } from './parallelProof';
import { carrierName, carrierView, planarRatio, type CarrierRef, type KnownPoint } from './planarRatio';
import { otherMethodsTail } from './methodSupport';
import { type SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { type Cue, type Pt, type SolutionStep, type SolveInput, fitNote } from './types';

export interface MeetingRatio {
  steps: SolutionStep[];
  /** The ratio of the first segment to the second, exact. */
  value: Rad;
  cues: Cue[];
}

const TWO_THIRDS: Rad = radDiv(radFromInt(2), radFromInt(3))!;
const label = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const plainSame = (a: Pt, b: Pt): boolean => a.id === b.id;
const inPlaneOf = (carrier: CarrierRef, at: V3): boolean => {
  const [a, b, c] = carrier.points.map((p) => p.position);
  return radIsZero(vDot(vSub(at, a), vCross(vSub(b, a), vSub(c, a))));
};

function refuse(reason: string): never {
  throw new SchoolProofError(`${reason} ${otherMethodsTail('segment-ratio', 'synthetic')}`);
}

/** The edge `u v` the medians of the triangular face-centres go to, and the midpoint they meet it in. */
interface Middle {
  edge: [Pt, Pt];
  point: Pt;
  existing: boolean;
}

/** A plane the argument may draw in, before the points' provenance is attached. */
export interface Plane {
  carrier: CarrierRef;
  why: string | null;
}

/**
 * A point the caller adds to the scene's for one argument — the meeting of two segments a
 * proof names itself (`concurrencySchool.ts`) — read exactly like a scene point of that
 * definition.
 */
export interface ExtraPoint {
  def: PointDef;
  point: Pt;
}

/**
 * A plane every point of an argument lies in, with the provenance the ratio engine accepts
 * for each of them: a face, a diagonal section or the median plane. `opening` is the step that
 * names the midpoint the median plane is drawn through, when the task has no point there, or
 * places the face centres on their medians to the task's own midpoint.
 */
export interface MeetingPlane {
  carrier: CarrierRef;
  known: KnownPoint[];
  /** Every name in play, so that an auxiliary letter of the engine repeats none. */
  names: Pt[];
  opening: (() => SolutionStep) | null;
}

/** The points `points` are built from, dependencies first; the figure's vertices are left out. */
function madePoints(scene: Scene, points: readonly Pt[], extra: readonly ExtraPoint[]): ScenePoint[] {
  const byId = new Map<string, ScenePoint>(scene.points.map((p) => [p.id, p]));
  for (const { def, point } of extra) byId.set(point.id, { id: point.id, name: point.name, role: 'aux', def });
  const order: ScenePoint[] = [];
  const seen = new Set<string>();
  const visit = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const point = byId.get(id);
    if (!point) return;
    for (const ref of definitionRefs(point.def)) visit(ref);
    order.push(point);
  };
  points.forEach((p) => visit(p.id));
  return order.filter((p) => p.role !== 'vertex');
}

/**
 * Every plane — face, diagonal section, median plane — that holds `points` and the points
 * they are built from, in the order the argument prefers them; a new midpoint's letter avoids
 * `reserved`, the names an earlier argument of the same solution gave. Face centres whose medians go
 * to no common edge are a `SchoolProofError`: nothing else puts them in one plane.
 */
export function meetingPlanes(
  proof: SchoolProof,
  input: SolveInput,
  points: readonly Pt[],
  extra: readonly ExtraPoint[] = [],
  reserved: readonly Pt[] = [],
): MeetingPlane[] {
  if (!input.scene) return [];
  const made = madePoints(input.scene, points, extra);
  if (made.length === 0) return [];
  const extras = new Map(extra.map((e) => [e.point.id, e.point]));
  const at = (id: string): Pt => extras.get(id) ?? proof.point(id);
  const vertices = [...proof.vertices];
  // The centres of triangular faces all send their median to one edge's midpoint.
  const centres = made.filter((p) => p.def.kind === 'face-center');
  const edges = centres.length > 0 ? commonEdges(centres, at) : midpointEdges(made, at);
  if (centres.length > 0 && edges.length === 0) {
    throw new SchoolProofError(
      tr(
        'Центры граней не лежат на медианах к середине одного общего ребра, а других доказательств того, что они лежат в одной плоскости, метод не знает.',
      ),
    );
  }
  // Every point of the scene, not only those the proof reads: a new letter must not repeat one the drawing shows.
  const taken = [...proof.points, ...(input.allPoints ?? []), ...extras.values(), ...reserved];
  const out: MeetingPlane[] = [];
  for (const edge of edges.length > 0 ? edges : [null]) {
    // The midpoint of the edge: a point the task has there, else a new letter.
    let middle: Middle | null = null;
    if (edge) {
      const position = vMid(edge[0].position, edge[1].position);
      const own = made.find((p) => p.def.kind === 'midpoint' && [p.def.a, p.def.b].every((id) => edge.some((e) => e.id === id)));
      if (own) middle = { edge, point: at(own.id), existing: true };
      else
        middle = {
          edge,
          point: { id: 'meeting-ratio-middle', name: freshPointName(taken, ['L', 'K', 'M', 'N']), position },
          existing: false,
        };
    }
    const wanted = [...points, ...made.map((p) => at(p.id)), ...(middle ? [middle.point] : [])];
    for (const plane of planesOf(proof, input, vertices, middle)) {
      if (!wanted.every((p) => inPlaneOf(plane.carrier, p.position))) continue;
      const known = provenance(made, vertices, at, middle, plane.carrier);
      if (!known) continue;
      out.push({
        carrier: plane.carrier,
        known,
        names: [...taken, ...(middle ? [middle.point] : [])],
        // A centre lies on the median to the midpoint by its definition, and that is said before it is used.
        opening:
          middle && (!middle.existing || centres.length > 0)
            ? (
                (found: Middle) => () =>
                  middleStep(proof, plane, found, made, at)
              )(middle)
            : null,
      });
    }
  }
  return out;
}

/**
 * The school solution of `first : second` for two segments that share the point `K` the
 * meeting of two lines builds, or a `SchoolProofError` naming what the argument lacked.
 */
export function meetingRatio(proof: SchoolProof, input: SolveInput, first: [Pt, Pt], second: [Pt, Pt]): MeetingRatio {
  const scene = input.scene;
  if (!scene) refuse(tr('Геометрический метод не нашёл плоскость, в которой лежат точки отрезков: сцена не передана.'));
  const shared = first.find((p) => second.some((other) => plainSame(p, other)));
  const from = first.find((p) => shared && !plainSame(p, shared));
  const to = second.find((p) => shared && !plainSame(p, shared));
  if (!shared || !from || !to || plainSame(from, to)) {
    refuse(
      tr(
        'Отрезки {{0}} и {{1}} не имеют общего конца, между которым и концами лежит точка деления: отношение в плоскости геометрический метод выводит только для частей одного отрезка.',
        [label(first), label(second)],
      ),
    );
  }
  if (madePoints(scene, [from, shared, to], []).length === 0)
    refuse(tr('Точки отрезков {{0}} и {{1}} — вершины фигуры, и в плоскости их отношение не выводится.', [label(first), label(second)]));
  let planes: MeetingPlane[] = [];
  try {
    planes = meetingPlanes(proof, input, [from, shared, to]);
  } catch (error) {
    if (!(error instanceof SchoolProofError)) throw error;
    refuse(error.message);
  }
  for (const plane of planes) {
    const result = planarRatio({
      carrier: plane.carrier,
      figure: null,
      points: plane.known,
      names: plane.names,
      target: { kind: 'division', from, point: shared, to },
    });
    if (!result.ok) continue;
    const derivation = result.derivations[0];
    try {
      // The exact geometry has the last word (D-069): the printed value is the true ratio of the parts.
      certifyDivision(from, shared, to, derivation.value);
    } catch (error) {
      if (error instanceof SchoolProofError) continue;
      throw error;
    }
    const opening = plane.opening ? [plane.opening()] : [];
    const cues: Cue[] = [segmentCue(from, shared, 'a'), segmentCue(shared, to, 'b')];
    const closing = closingStep(
      proof,
      plane.carrier,
      derivation.closing,
      [derivation.steps.at(-1)?.lines.at(-1) ?? ''],
      [from, shared, to],
      cues,
    );
    return { steps: combineSteps(opening, derivation.steps, closing ? [closing] : []), value: derivation.value, cues };
  }
  refuse(
    tr(
      'Геометрический метод не нашёл плоскость грани, диагонального сечения или сечения через ребро и середину противоположного ребра, в которой лежали бы все точки построения и из которой выводится отношение {{0}} : {{1}}.',
      [label([from, shared]), label([shared, to])],
    ),
  );
}

/** `from K : K to = value` in the exact model, or the refusal of a derivation that disagrees with it (D-069). */
export function certifyDivision(from: Pt, point: Pt, to: Pt, value: Rad): void {
  const a = vLenSq(vSub(point.position, from.position));
  const b = vLenSq(vSub(to.position, point.position));
  if (!radEq(a, radMul(radMul(value, value), b)))
    throw new SchoolProofError(tr('Школьный вывод отношения не подтвердился в точной модели.'));
}

/**
 * The step that reads `from K : K to` off the derivation's closing lines, or null when a line
 * already printed (`said`) ends in that very ratio — a closing step would only repeat it.
 */
export function closingStep(
  proof: SchoolProof,
  carrier: CarrierRef,
  closing: readonly string[],
  said: readonly string[],
  [from, point, to]: [Pt, Pt, Pt],
  cues: Cue[],
  id = 'meeting-ratio-result',
): SolutionStep | null {
  const [head, ...tail] = (closing.at(-1) ?? '').split('=');
  // Equal parts are stated as an equality: «KT=TL» in the diagonals of a parallelogram.
  const equal = `${texPoint(from)}${texPoint(point)}=${texPoint(point)}${texPoint(to)}`;
  const stated = (line: string): boolean =>
    (line.includes(`${head}=`) && line.endsWith(`=${tail.at(-1)}`)) || (tail.at(-1) === '1' && line.split(',\\ ').includes(equal));
  if (closing.length <= 1 && said.some(stated)) return null;
  return {
    ...proof.step(
      tr('Отношение {{0}} : {{1}}', [label([from, point]), label([point, to])]),
      [...closing],
      fitNote(tr('Отношение частей отрезка найдено из подобия треугольников в плоскости {{0}}.', [carrierName(carrier)])),
      // The parts lie on one line; the carrier's outline is the figure the face-on view stands on.
      [{ kind: 'polygon', points: carrier.points.map((p) => p.position), color: 'aux' }, ...cues],
      {},
    ),
    id,
    view: carrierView(carrier),
  };
}

/** The edges (as the two vertices) that every centre's face has, tried in figure order. */
function commonEdges(centres: readonly ScenePoint[], at: (id: string) => Pt): [Pt, Pt][] {
  const faces = centres.map((p) =>
    p.def.kind === 'face-center' && p.def.definition === 'triangle-medians' && p.def.refs.length === 3 ? p.def.refs : null,
  );
  if (faces.some((refs) => refs === null)) return [];
  const all = faces as string[][];
  const shared = all[0].filter((id) => all.every((refs) => refs.includes(id)));
  const out: [Pt, Pt][] = [];
  for (let i = 0; i < shared.length; i += 1) for (let j = i + 1; j < shared.length; j += 1) out.push([at(shared[i]), at(shared[j])]);
  return out;
}

/** The edges the task itself has a midpoint on: a plane through the opposite edge and that midpoint is the median plane. */
function midpointEdges(made: readonly ScenePoint[], at: (id: string) => Pt): [Pt, Pt][] {
  return made.flatMap((p): [Pt, Pt][] => (p.def.kind === 'midpoint' ? [[at(p.def.a), at(p.def.b)]] : []));
}

/** The faces, then the diagonal sections, then — with a midpoint to draw through — the tetrahedron's median plane. */
export function planesOf(proof: SchoolProof, input: SolveInput, vertices: readonly Pt[], middle: Middle | null): Plane[] {
  const out: Plane[] = [];
  const byPosition = (v: V3): Pt | undefined => vertices.find((p) => vEq(p.position, v));
  for (const face of input.faces ?? []) {
    const points = face.map(byPosition);
    if (points.some((p) => !p)) continue;
    out.push({ carrier: { kind: 'face', points: proof.displayCycle(points as Pt[]) }, why: null });
  }
  const engine = new ParallelEngine(proof, new Set());
  for (const section of engine.diagonalSections()) {
    const named = namedPlane(
      section.plane.pts.map((p) => p.position),
      input.planeNames,
    );
    const points = named ? named.map((p) => proof.point(p.id)) : section.plane.pts;
    out.push({ carrier: { kind: 'section', points, diagonal: true, ...parallelogramOf(points, input.faces ?? []) }, why: section.reason });
  }
  // Any figure of four vertices is a tetrahedron: a regular triangular pyramid has the same planes.
  if (middle && vertices.length === 4) {
    const rest = vertices.filter((p) => !middle.edge.some((e) => e.id === p.id));
    if (rest.length === 2) out.push({ carrier: { kind: 'median', points: [rest[0], rest[1], middle.point] }, why: null });
  }
  return out;
}

/** A four-cornered section whose opposite sides are two parallel edges of the figure is a parallelogram by definition. */
function parallelogramOf(points: readonly Pt[], faces: readonly (readonly V3[])[]): { parallelogram?: string } {
  if (points.length !== 4) return {};
  const isEdge = (p: Pt, q: Pt): boolean =>
    faces.some(
      (face) =>
        face.some((corner, i) => vEq(corner, p.position) && vEq(face[(i + 1) % face.length], q.position)) ||
        face.some((corner, i) => vEq(corner, q.position) && vEq(face[(i + 1) % face.length], p.position)),
    );
  for (const [[a, b], [c, d]] of [
    [
      [points[0], points[3]],
      [points[1], points[2]],
    ],
    [
      [points[0], points[1]],
      [points[3], points[2]],
    ],
  ] as [[Pt, Pt], [Pt, Pt]][]) {
    if (isEdge(a, b) && isEdge(c, d) && vIsZero(vCross(vSub(b.position, a.position), vSub(d.position, c.position)))) {
      const one = label([a, b]);
      const other = label([c, d]);
      return { parallelogram: tr('{{0}} ∥ {{1}} и {{2}} = {{3}}', [one, other, one, other]) };
    }
  }
  return {};
}

/** Every point the segments depend on, with the provenance the engine accepts, or null when one has none. */
function provenance(
  made: readonly ScenePoint[],
  vertices: readonly Pt[],
  at: (id: string) => Pt,
  middle: Middle | null,
  carrier: CarrierRef,
): KnownPoint[] | null {
  const known: KnownPoint[] = vertices.map((point) => ({ point, how: { kind: 'vertex' } }));
  if (middle && !middle.existing) known.push({ point: middle.point, how: { kind: 'given', on: middle.edge, share: parseExact('1/2') } });
  for (const scenePoint of made) {
    const point = at(scenePoint.id);
    const def = scenePoint.def;
    switch (def.kind) {
      case 'midpoint':
        known.push({ point, how: { kind: 'given', on: [at(def.a), at(def.b)], share: parseExact('1/2') } });
        break;
      case 'ratio': {
        const share = radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
        if (!share) return null;
        known.push({ point, how: { kind: 'given', on: [at(def.a), at(def.b)], share } });
        break;
      }
      case 'on-line':
        known.push({ point, how: { kind: 'given', on: [at(def.a), at(def.b)], share: parseExact(def.t) } });
        break;
      case 'face-center': {
        if (!middle || def.definition !== 'triangle-medians' || def.refs.length !== 3) return null;
        const apex = def.refs.map(at).find((p) => !middle.edge.some((e) => e.id === p.id));
        if (!apex) return null;
        known.push({ point, how: { kind: 'given', on: [apex, middle.point], share: TWO_THIRDS } });
        break;
      }
      case 'cross-lines': {
        if (def.b === undefined) return null;
        known.push({ point, how: { kind: 'join', through: [at(def.a), at(def.b)], on: [at(def.c), at(def.d)], carrier } });
        break;
      }
      default:
        return null;
    }
  }
  return known;
}

/** «Сечение через ребро AB и середину L ребра CD»: the plane, the midpoint and where the centres stand. */
function middleStep(proof: SchoolProof, plane: Plane, middle: Middle, made: readonly ScenePoint[], at: (id: string) => Pt): SolutionStep {
  const [u, v] = middle.edge;
  const others = plane.carrier.points.filter((p) => !plainSame(p, middle.point));
  const edge = label(others);
  const opposite = label([u, v]);
  const name = displayName(middle.point.name);
  const median = plane.carrier.kind === 'median';
  const centres = made.filter((p) => p.def.kind === 'face-center').map((p) => at(p.id));
  const medians = centres.flatMap((centre) => {
    const def = made.find((p) => p.id === centre.id)!.def;
    const apex = def.kind === 'face-center' ? def.refs.map(at).find((p) => !plainSame(p, u) && !plainSame(p, v)) : undefined;
    return apex ? [{ centre, apex }] : [];
  });
  const lines = [
    `${texPoint(middle.point)}\\in ${[u, v].map(texPoint).join('')},\\quad ${[u, middle.point].map(texPoint).join('')}=${[middle.point, v].map(texPoint).join('')}`,
    ...medians.map(
      ({ centre, apex }) =>
        `${texPoint(centre)}\\in ${[apex, middle.point].map(texPoint).join('')},\\quad ${[apex, centre].map(texPoint).join('')}:${[centre, middle.point].map(texPoint).join('')}=2:1`,
    ),
  ];
  const noteCentres =
    medians.length > 1
      ? tr(' Центры граней лежат на медианах {{0}}, делящихся в отношении 2 : 1 от вершины.', [
          medians.map(({ apex }) => label([apex, middle.point])).join(tr(' и ')),
        ])
      : medians.length === 1
        ? tr(' Центр {{0}} грани лежит на её медиане {{1}} и делит её в отношении 2 : 1 от вершины.', [
            displayName(medians[0].centre.name),
            label([medians[0].apex, middle.point]),
          ])
        : '';
  return {
    ...proof.step(
      median
        ? tr('Сечение через ребро {{0}} и середину {{1}} ребра {{2}}', [edge, name, opposite])
        : tr('Середина {{0}} ребра {{1}}', [name, opposite]),
      lines,
      fitNote(
        tr('{{0}} — середина ребра {{1}}.{{2}}{{3}}', [
          name,
          opposite,
          median ? tr(' Плоскость {{0}} проходит через ребро {{1}} и точку {{2}}.', [label(plane.carrier.points), edge, name]) : '',
          noteCentres,
        ]),
      ),
      [
        { kind: 'polygon', points: plane.carrier.points.map((p) => p.position), color: 'aux' },
        { kind: 'point', at: middle.point.position, label: name, color: 'aux' },
      ],
      middle.existing ? {} : { defines: middle.point },
    ),
    view: carrierView(plane.carrier),
  };
}
