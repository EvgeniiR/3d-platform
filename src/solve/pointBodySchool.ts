import { tr } from '../i18n/messages';
/**
 * The geometric method on a polyhedron on chosen points: its kind, its volume and its surface.
 *
 * What may be stated and what must be proved. The faces and the edges of the object are the
 * convex hull of its vertices: the platform builds them from exact coordinates, and the
 * argument states them as a construction fact (“Faces of the polyhedron: …”), the way the class
 * reads them off the drawing. Every metric or parallel fact is proved: an edge is a segment of
 * the figure (its length is the figure's own), a part of one, a midline of a triangle with its
 * corners at vertices of the figure, or the segment joining the midpoints of two opposite sides
 * of a parallelogram of the figure (a translation). The midline and the parallelogram are the
 * planar ratio engine's lemmas (`planarRatio.ts`); the lengths they halve are the figure's
 * (`SchoolProof`). Anything the object needs beyond that is refused, naming the coordinate
 * method (D-069).
 *
 * The kind is the classifier's (`namedPolyhedronKind`), so the answer is the coordinate
 * method's word for word; the argument proves exactly the facts that ranking used, and a
 * school reading that disagrees with it is a refusal. The volume and the surface are
 * certified against the exact measures of the hull before they are printed.
 */

import {
  displayName,
  exactValue,
  lengthAnswer,
  radToTex,
  rootSumValue,
  rootValue,
  valueInContextTex,
  type RootSumTerm,
} from '../math/format';
import { type Rad, radDiv, radEq, radFromInt, radIsZero, radMul, radSub } from '../math/rad';
import { rat, ratCmp } from '../math/rational';
import { type V3, vCross, vDot, vEq, vIsZero, vParallel, vSub } from '../math/vec3';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { parallelSegmentsReason, readFigure, type FigureReading } from './figureParallels';
import { approximateWidth, relationChain } from './helpers';
import { planarRatio, type CarrierRef, type KnownPoint } from './planarRatio';
import { planeLabel } from './planeNames';
import { equalPyramidsVolume } from './bipyramidVolume';
import { namedPolyhedronKind, polyhedronPoints } from './polyhedronKind';
import { SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { faceView, lookAcross } from './stepViews';
import type { Cue, Pt, Solution, SolutionStep, SolveInput } from './types';

const HALF = radDiv(radFromInt(1), radFromInt(2))!;
const ONE = radFromInt(1);
const COORDINATES = tr('Выберите координатно-векторный метод.');

/** `point = ends[0] + t·(ends[1] − ends[0])`, both ends vertices of the figure. */
interface Reading {
  ends: [Pt, Pt];
  t: Rad;
  steps: SolutionStep[];
  /** Read on the other diagonal of a parallelogram face than the one the point is the midpoint of by definition. */
  crossing?: boolean;
}

/** A segment proved to be `factor` times a segment of the figure, and parallel to it. */
export interface MidlineFact {
  a: Pt;
  b: Pt;
  sq: Rad;
  /** The segment of the figure it is a fixed part of: the third side, or the parallelogram's side. */
  over: [Pt, Pt];
  factor: Rad;
  /** The lemma of the planar ratio engine that proves it: a midline, a similarity or a parallelogram. */
  lemma: SolutionStep[];
  /** The length of `over`, as the figure gives it. */
  premises: SolutionStep[];
  /** Where the ends lie on the segments of the figure, and the steps that say so. */
  placed: Placement[];
  placement: SolutionStep[];
}

/** A vertex of the object on a segment of the figure: `on[0]point = t·on[0]on[1]`. */
export interface Placement {
  point: Pt;
  on: [Pt, Pt];
  t: Rad;
  crossing?: boolean;
}

/** An edge of the object with its length and what the length is. */
interface EdgeFact {
  a: Pt;
  b: Pt;
  sq: Rad;
  steps: SolutionStep[];
  /** A segment of the figure the edge is part of, parallel to, or equal to; null for a segment of the figure itself. */
  over: [Pt, Pt] | null;
  factor: Rad;
  lemma: SolutionStep[];
  placed: Placement[];
}

const rev = (reading: Reading): Reading => ({ ...reading, ends: [reading.ends[1], reading.ends[0]], t: radSub(ONE, reading.t) });
const plain = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');
const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');
const factorTex = (factor: Rad): string => (radEq(factor, ONE) ? '' : `${valueInContextTex(factor, 'factor')}\\,`);

/**
 * The relations of one step, as many to a line as fit the explanation column (the narrowest one, a
 * phone, holds about 27 glyphs of a fraction-heavy line): a line is never wider than that unless
 * one relation alone is. The relations stay the exact ones; only where the line breaks is chosen.
 */
const LINE_GLYPHS = 26;
function packedLines(relations: readonly string[]): string[] {
  const lines: string[] = [];
  let current: string[] = [];
  for (const relation of relations) {
    if (current.length > 0 && approximateWidth([...current, relation].join(',\\ ')) > LINE_GLYPHS) {
      lines.push(current.join(',\\ '));
      current = [];
    }
    current.push(relation);
  }
  if (current.length > 0) lines.push(current.join(',\\ '));
  return lines;
}

/** The figure's faces as its vertices, from the exact faces of the scene's figure. */
function figureFaces(proof: SchoolProof, faces: readonly V3[][] | undefined): Pt[][] {
  return (faces ?? [])
    .map((face) => face.map((corner) => proof.vertices.find((p) => vEq(p.position, corner))))
    .filter((face): face is Pt[] => face.every((p) => p !== undefined));
}

/**
 * Where a point of the object lies on a segment of the figure: a midpoint or a division the
 * statement gives, or a face centre (the midpoint of either diagonal). The midpoint of one
 * diagonal of a parallelogram face is the midpoint of the other as well — the diagonals of a
 * parallelogram bisect each other — and is read on both. A vertex has none.
 */
function readings(context: PointBodyContext, point: Pt): Reading[] {
  const { proof } = context;
  if (proof.isNative(point)) return [];
  const found: Reading[] = proof
    .divisionOptions(point)
    .filter((d) => proof.isNative(d.a) && proof.isNative(d.b) && !radIsZero(d.t) && !radEq(d.t, ONE))
    .map((d) => ({ ends: [d.a, d.b], t: d.t, steps: d.steps }));
  for (const reading of [...found]) {
    if (!radEq(reading.t, HALF)) continue;
    const face = context.faces.find((f) => f.length === 4 && reading.ends.every((end) => f.some((v) => v.id === end.id)));
    if (!face) continue;
    const at = face.findIndex((v) => v.id === reading.ends[0].id);
    if (face[(at + 2) % 4].id !== reading.ends[1].id) continue;
    const other: [Pt, Pt] = [face[(at + 1) % 4], face[(at + 3) % 4]];
    if (!found.some((r) => r.ends.every((end) => other.some((v) => v.id === end.id))))
      found.push({ ends: other, t: HALF, steps: reading.steps, crossing: true });
  }
  return found;
}

/** The context every fact of one object is proved in. */
export interface PointBodyContext {
  proof: SchoolProof;
  figure: FigureReading | null;
  faces: Pt[][];
  /** How each point of the scene is defined, by id: a face centre is placed in other words than a midpoint. */
  definitions: ReadonlyMap<string, string>;
}

export function pointBodyContext(proof: SchoolProof, input: SolveInput): PointBodyContext {
  return {
    proof,
    figure: readFigure(input.scene, input.faces ?? []),
    faces: figureFaces(proof, input.faces),
    definitions: new Map((input.scene?.points ?? []).map((point) => [point.id, point.def.kind])),
  };
}

/**
 * A segment whose ends lie on segments of the figure, measured by one lemma of the planar
 * ratio engine: `PQ` with `P`, `Q` dividing `XY`, `XZ` in one ratio is parallel to `YZ` (a
 * midline when the ratio is a half), and `PQ` with `P`, `Q` dividing `XY`, `X′Y′` in one ratio,
 * where `XX′Y′Y` is a parallelogram of the figure, is equal and parallel to `XX′`.
 *
 * The length is registered in the proof, so a later `proof.length(P, Q)` reads it. Null when
 * neither configuration holds; the stage-4 similarity patterns build on it as well.
 */
export function midlineSegment(context: PointBodyContext, p: Pt, q: Pt): MidlineFact | null {
  const { proof } = context;
  for (const one of readings(context, p)) {
    for (const other of readings(context, q)) {
      for (const [r, s] of [
        [one, other],
        [rev(one), other],
        [one, rev(other)],
        [rev(one), rev(other)],
      ]) {
        if (!radEq(r.t, s.t)) continue;
        const [x, y] = r.ends,
          [x2, y2] = s.ends;
        let carrier: Pt[], over: [Pt, Pt], parallelogram: string | undefined;
        if (x.id === x2.id && y.id !== y2.id) {
          if (vIsZero(vCross(vSub(y.position, x.position), vSub(y2.position, x.position)))) continue;
          carrier = [x, y, y2];
          over = [y, y2];
        } else if (x.id !== x2.id && vEq(vSub(x2.position, x.position), vSub(y2.position, y.position))) {
          if (vParallel(vSub(y.position, x.position), vSub(x2.position, x.position))) continue;
          // The sides XX′ and YY′ are equal and parallel only as segments the figure makes so.
          const reason = parallelReason(context, [x, x2], [y, y2]);
          if (!reason) continue;
          carrier = [x, y, y2, x2];
          over = [x, x2];
          parallelogram = tr('{{0}} ∥ {{1}} и {{2}} = {{3}}', [plain([x, x2]), plain([y, y2]), plain([x, x2]), plain([y, y2])]);
        } else continue;
        const face = context.faces.some((f) => f.length === carrier.length && carrier.every((c) => f.some((v) => v.id === c.id)));
        const ref: CarrierRef = face
          ? { kind: 'face', points: carrier }
          : { kind: 'section', points: carrier, ...(parallelogram ? { parallelogram } : {}) };
        const known: KnownPoint[] = [
          ...proof.vertices.map((v): KnownPoint => ({ point: v, how: { kind: 'vertex' } })),
          { point: p, how: { kind: 'given', on: [...r.ends], share: r.t } },
          { point: q, how: { kind: 'given', on: [...s.ends], share: s.t } },
        ];
        const result = planarRatio({
          carrier: ref,
          points: known,
          figure: context.figure,
          names: proof.points,
          target: { kind: 'parallel-segments', first: [p, q], second: over },
        });
        if (!result.ok) continue;
        const derivation = result.derivations[0];
        const base = proof.length(over[0], over[1]);
        const sq = radMul(radMul(derivation.value, derivation.value), base.sq);
        const placement = combineSteps(r.steps, s.steps);
        // `deriveLength` certifies the length against the exact model before it enters the proof (D-069).
        proof.deriveLength(p, q, sq, combineSteps(placement, base.steps, derivation.steps));
        const placed: Placement[] = [
          { point: p, on: r.ends, t: r.t, crossing: r.crossing },
          { point: q, on: s.ends, t: s.t, crossing: s.crossing },
        ];
        return { a: p, b: q, sq, over, factor: derivation.value, lemma: derivation.steps, premises: base.steps, placed, placement };
      }
    }
  }
  return null;
}

/** Why two segments between vertices are parallel and equal by the figure's definition, or null. */
function parallelReason(context: PointBodyContext, first: [Pt, Pt], second: [Pt, Pt]): string | null {
  const { figure, proof } = context;
  if (!figure) return null;
  const index = (p: Pt) => figure.vertices.findIndex((v) => vEq(v, p.position));
  const f = first.map(index),
    s = second.map(index);
  if ([...f, ...s].some((i) => i < 0)) return null;
  const name = (i: number) => displayName(proof.vertices.find((v) => vEq(v.position, figure.vertices[i]))?.name ?? '');
  const reason = parallelSegmentsReason(figure, [f[0], f[1]], [s[0], s[1]], name);
  return reason !== null && radEq(proof.length(first[0], first[1]).sq, proof.length(second[0], second[1]).sq) ? reason : null;
}

/** The length of an edge of the object, or a refusal that names what is missing. */
function edgeFact(context: PointBodyContext, a: Pt, b: Pt): EdgeFact {
  const { proof } = context;
  if (proof.isNative(a) && proof.isNative(b)) {
    const fact = proof.length(a, b);
    return { a, b, sq: fact.sq, steps: fact.steps, over: null, factor: ONE, lemma: [], placed: [] };
  }
  for (const [end, other] of [
    [a, b],
    [b, a],
  ]) {
    if (!proof.isNative(end)) continue;
    const on = readings(context, other)
      .map((r) => (r.ends[1].id === end.id ? rev(r) : r))
      .find((r) => r.ends[0].id === end.id);
    if (!on) continue;
    const fact = proof.length(a, b);
    return {
      a,
      b,
      sq: fact.sq,
      steps: proof.length(on.ends[0], on.ends[1]).steps,
      over: on.ends,
      factor: on.t,
      lemma: [],
      placed: [{ point: other, on: on.ends, t: on.t, crossing: on.crossing }],
    };
  }
  const midline = midlineSegment(context, a, b);
  if (midline)
    return {
      a,
      b,
      sq: midline.sq,
      steps: midline.premises,
      over: midline.over,
      factor: midline.factor,
      lemma: midline.lemma,
      placed: midline.placed,
    };
  throw new SchoolProofError(
    tr(
      'Ребро {{0}} не выражается через отрезки фигуры: его концы не лежат на сторонах одного треугольника или параллелограмма с вершинами в вершинах фигуры. {{1}}',
      [plain([a, b]), COORDINATES],
    ),
  );
}

/**
 * Where the vertices of the object lie on the figure, in one step: a midpoint or a division
 * the statement gives, or a face centre, the midpoint of each diagonal of its face.
 */
export function placementStep(context: PointBodyContext, placed: readonly Placement[]): SolutionStep[] {
  const seen = new Map<string, Placement>();
  for (const p of placed) if (!seen.has(p.point.id)) seen.set(p.point.id, p);
  if (seen.size === 0) return [];
  const all = [...seen.values()];
  const relations = all.map(({ point, on: [x, y], t }) =>
    radEq(t, HALF)
      ? `${texSegment(x, point)}=${texSegment(point, y)}`
      : `\\dfrac{${texSegment(x, point)}}{${texSegment(x, y)}}=${radToTex(t)}`,
  );
  const centres = all.some(({ point }) => context.definitions.get(point.id) === 'face-center');
  const crossing = all.some((p) => p.crossing && context.definitions.get(p.point.id) !== 'face-center');
  const given = all.some((p) => !p.crossing && context.definitions.get(p.point.id) !== 'face-center');
  const note = [
    given ? tr('Середины и точки деления отрезков заданы в условии.') : '',
    centres ? tr('Центр грани — точка пересечения её диагоналей, и каждая диагональ делится ею пополам.') : '',
    crossing
      ? tr('Середина диагонали грани — середина и другой её диагонали: диагонали параллелограмма точкой пересечения делятся пополам.')
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    context.proof.step(
      tr('Положение вершин многогранника'),
      packedLines(relations),
      note,
      all.flatMap(({ point, on }): Cue[] => [
        segmentCue(on[0], on[1]),
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
      ]),
    ),
  ];
}

/**
 * The edges' lengths, written once: where the vertices lie, the figure's own lengths and the
 * lemma behind one representative of each class. Each class then gets one step relating
 * its edges to an equal source length and stating their common value.
 */
function edgeSteps(context: PointBodyContext, facts: readonly EdgeFact[]): SolutionStep[] {
  const derived = facts.filter((f) => f.over);
  if (derived.length === 0) return combineSteps(...facts.map((f) => f.steps));
  const classes = new Map<string, EdgeFact[]>();
  for (const fact of facts) {
    const over = fact.over ? context.proof.length(fact.over[0], fact.over[1]).sq : null;
    // One class has one theorem, one scale factor and one source length.
    const theorem = fact.lemma.some((step) => step.title.startsWith(tr('Параллелограмм')))
      ? 'translation'
      : fact.lemma.length
        ? 'midline'
        : 'part';
    const key = `${theorem}|${radToTex(fact.factor)}|${over ? radToTex(over) : rootValue(fact.sq).tex}`;
    const group = classes.get(key) ?? [];
    group.push(fact);
    classes.set(key, group);
  }
  const result: SolutionStep[] = placementStep(
    context,
    facts.flatMap((f) => f.placed),
  );
  for (const group of classes.values()) {
    const representative = group[0],
      over = representative.over;
    const prerequisites = combineSteps(...group.map((f) => f.steps), representative.lemma);
    const value = rootValue(representative.sq).tex;
    const relation = over
      ? `${texSegment(representative.a, representative.b)}=${factorTex(representative.factor)}${texSegment(over[0], over[1])}`
      : null;
    const substituted =
      over && !radEq(representative.factor, ONE)
        ? `${valueInContextTex(representative.factor, 'factor')}\\cdot ${valueInContextTex(rootValue(context.proof.length(over[0], over[1]).sq), 'factor')}=${value}`
        : value;
    const names = group.map((f) => texSegment(f.a, f.b));
    const chains = Array.from({ length: Math.ceil(names.length / 4) }, (_, i) => `${names.slice(i * 4, i * 4 + 4).join('=')}=${value}`);
    const translated = representative.lemma.some((step) => step.title.startsWith(tr('Параллелограмм')));
    const note = translated
      ? tr(
          'Отрезки между серединами противоположных сторон параллелограмма равны другой его стороне. В этой группе такие стороны равны, поэтому рёбра имеют одну длину.',
        )
      : representative.lemma.length
        ? tr(
            'Для каждого ребра этой группы применяем разобранную теорему к тому же отношению деления. Третьи стороны соответствующих треугольников равны, поэтому рёбра имеют одну длину.',
          )
        : tr(
            'Каждое ребро этой группы составляет одну и ту же долю равных отрезков фигуры. Подставляем длину одного такого отрезка и получаем общую длину рёбер.',
          );
    const summary = context.proof.step(
      tr('Длины рёбер многогранника — {{0}}', [displayName(representative.a.name) + displayName(representative.b.name)]),
      [...(relation ? [relation, `${names[0]}=${substituted}`] : []), ...chains],
      note,
      group.map((f) => segmentCue(f.a, f.b, 'result')),
      { dependsOn: prerequisites.map((step) => step.id) },
    );
    result.push(...prerequisites, summary);
  }
  return combineSteps(result);
}
/** A polyhedron on points as the solver input hands it over. */
type PointBody = { faces: V3[][]; name: string; refs: string[] };

/** The object as the argument reads it: its vertices, faces and edges, in the classifier's order. */
interface Body {
  points: Pt[];
  faces: number[][];
  edges: [number, number][];
  named: ReturnType<typeof namedPolyhedronKind>;
}

function readBody(proof: SchoolProof, input: SolveInput, polyhedron: PointBody): Body {
  const named = namedPolyhedronKind(polyhedron.faces, polyhedronPoints(polyhedron, input.allPoints), polyhedron.name);
  const points = named.points.map((p) => proof.points.find((known) => known.id === p.id && vEq(known.position, p.position)));
  if (points.some((p) => p === undefined))
    throw new SchoolProofError(tr('У многогранника есть вершина, которой нет среди точек построения. {{0}}', [COORDINATES]));
  const body = points as Pt[];
  const faces = polyhedron.faces.map((face) => face.map((corner) => body.findIndex((p) => vEq(p.position, corner))));
  const edges: [number, number][] = [];
  const seen = new Set<string>();
  for (const face of faces)
    face.forEach((a, at) => {
      const b = face[(at + 1) % face.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        edges.push([a, b]);
      }
    });
  return { points: body, faces, edges, named };
}

/** The face of the figure every one of these points lies in — a vertex of it, or dividing one of its segments. */
function faceHolding(context: PointBodyContext, points: readonly Pt[]): Pt[] | null {
  return (
    context.faces.find((face) =>
      points.every(
        (p) =>
          face.some((v) => v.id === p.id) || readings(context, p).some((r) => r.ends.every((end) => face.some((v) => v.id === end.id))),
      ),
    ) ?? null
  );
}

/** The regular rings of the template: the bases of a regular prism, the base of a regular pyramid. */
function regularRings(proof: SchoolProof, figure: FigureReading | null): Pt[][] {
  if (!figure || (figure.templateId !== 'prism' && figure.templateId !== 'pyramid')) return [];
  const n = figure.n;
  const ring = (offset: number) => proof.vertices.slice(offset, offset + n) as Pt[];
  return figure.templateId === 'prism' ? [ring(0), ring(n)] : [ring(0)];
}

type BaseShape = { regular: boolean; lines: string[]; reason: string; steps: SolutionStep[] };

/**
 * What the base of a pyramid or prism of four or more corners is, by the figure's definition:
 * a face of the figure (a rectangle of a box, a regular base), or the polygon of the midpoints
 * of the sides of a regular base. Null when neither: the argument then refuses.
 */
function baseShape(context: PointBodyContext, base: readonly Pt[]): BaseShape | null {
  const { proof, figure } = context;
  const n = base.length;
  const name = plain(base.every((p) => proof.isNative(p)) ? proof.displayCycle(base) : base);
  const same = (ring: readonly Pt[]) => ring.length === n && base.every((p) => ring.some((v) => v.id === p.id));
  const regularRing = regularRings(proof, figure).find(same);
  if (regularRing)
    return { regular: true, lines: [], reason: tr('{{0}} — основание правильной фигуры, правильный многоугольник.', [name]), steps: [] };
  if (n === 4 && base.every((p) => proof.isNative(p))) {
    const cycle = proof.displayCycle(base);
    const note = proof.facts.rectangleNote(cycle);
    if (note) {
      const [a, b, c] = cycle;
      const first = proof.length(a, b),
        second = proof.length(b, c);
      const square = radEq(first.sq, second.sq);
      return {
        regular: square,
        steps: combineSteps(first.steps, second.steps),
        lines: [`${texSegment(a, b)}${square ? '=' : '\\ne '}${texSegment(b, c)}`],
        reason: `${note} ${name} — ${square ? tr('квадрат: его соседние стороны равны') : tr('прямоугольник с неравными соседними сторонами, не квадрат')}.`,
      };
    }
  }
  // The midpoints of the sides of a regular polygon: the turn about its centre by 360°/n carries
  // the polygon onto itself and each midpoint onto the next, so their polygon is regular too.
  for (const ring of regularRings(proof, figure)) {
    if (ring.length !== n) continue;
    const side = (p: Pt) =>
      readings(context, p).find(
        (r) =>
          radEq(r.t, HALF) &&
          ring.some((v) => v.id === r.ends[0].id) &&
          ring.some((v) => v.id === r.ends[1].id) &&
          [1, n - 1].includes(Math.abs(ring.findIndex((v) => v.id === r.ends[0].id) - ring.findIndex((v) => v.id === r.ends[1].id))),
      );
    const sides = base.map(side);
    if (sides.every((r) => r !== undefined) && new Set(sides.map((r) => [r!.ends[0].id, r!.ends[1].id].sort().join())).size === n) {
      return {
        regular: true,
        lines: [],
        steps: [],
        reason: tr(
          '{{0}} — многоугольник середин сторон правильного {{1}}: поворот вокруг его центра на {{2}}° переводит каждую середину в соседнюю, поэтому {{3}} — правильный.',
          [name, plain(ring), 360 / n, name],
        ),
      };
    }
  }
  return null;
}

function lengthOf(facts: readonly EdgeFact[], a: Pt, b: Pt): Rad {
  const found = facts.find((f) => (f.a.id === a.id && f.b.id === b.id) || (f.a.id === b.id && f.b.id === a.id));
  if (!found) throw new SchoolProofError(tr('Длина {{0}} не выведена. {{1}}', [plain([a, b]), COORDINATES]));
  return found.sq;
}

/**
 * Why the figure's definition makes the edge `x x2` perpendicular to the face (a cycle of its
 * corners): an edge of a cube or a box is perpendicular to the face it does not lie in, a lateral
 * edge of a right prism to its base. Null when the definition says nothing of the kind, and for
 * an edge that does not leave the face's plane perpendicularly.
 */
function edgePerpendicular(context: PointBodyContext, face: readonly Pt[], x: Pt, x2: Pt): string | null {
  const { proof, figure } = context;
  const [f0, f1, f2] = face;
  const shift = vSub(x2.position, x.position);
  if (!f2 || !radIsZero(vDot(shift, vSub(f1.position, f0.position))) || !radIsZero(vDot(shift, vSub(f2.position, f1.position))))
    return null;
  if (figure?.templateId === 'cube' || figure?.templateId === 'box')
    return tr('Ребро {{0}} перпендикулярно грани {{1}}, в которой оно не лежит.', [plain([x, x2]), plain(face)]);
  if (figure?.templateId === 'prism' && regularRings(proof, figure).some((ring) => ring.every((v) => face.some((w) => w.id === v.id)))) {
    return tr('Боковое ребро {{0}} прямой призмы перпендикулярно основанию {{1}}.', [plain([x, x2]), plain(face)]);
  }
  return null;
}

interface PrismFacts {
  steps: SolutionStep[];
  lines: string[];
  note: string;
  code: string;
  /** The height of the prism and the edges of its base. */
  heightSq: Rad;
  facts: EdgeFact[];
  base: Pt[];
}

/**
 * A prism: every lateral edge equal and parallel to one edge of the figure (itself, or across
 * a parallelogram of the figure), that edge perpendicular to the face the base lies in, and
 * the base by its sides or by the figure's definition.
 */
function prismFacts(context: PointBodyContext, body: Body): PrismFacts {
  const { proof } = context;
  const kind = body.named.kind.kind;
  const base = kind.base.map((i) => body.points[i]),
    top = kind.top.map((i) => body.points[i]);
  const n = base.length;
  const lateral = base.map((b, i) => edgeFact(context, b, top[i]));
  const refs = lateral.map((f) => f.over ?? ([f.a, f.b] as [Pt, Pt]));
  const shift = vSub(top[0].position, base[0].position);
  if (!refs.every(([x, y]) => vEq(vSub(y.position, x.position), shift)))
    throw new SchoolProofError(tr('Боковые рёбра не выражаются через одно ребро фигуры. {{0}}', [COORDINATES]));
  const [x, x2] = refs[0];
  const edgeReason = refs.slice(1).map((ref) => (ref[0].id === x.id ? '' : parallelReason(context, [x, x2], ref)));
  if (edgeReason.some((r) => r === null))
    throw new SchoolProofError(tr('Боковые рёбра многогранника не параллельны по определению фигуры. {{0}}', [COORDINATES]));
  const arrow = (a: Pt, b: Pt) => `\\overrightarrow{${texSegment(a, b)}}`;
  const holding = faceHolding(context, base);
  const face = holding && proof.displayCycle(holding);
  const perpendicular = face ? edgePerpendicular(context, face, x, x2) : null;
  if (!face || !perpendicular)
    throw new SchoolProofError(
      tr(
        'Боковое ребро многогранника не перпендикулярно его основанию по определению фигуры: наклонную призму этот метод не разбирает. {{0}}',
        [COORDINATES],
      ),
    );
  const chain = relationChain(
    base.map((b, i) => arrow(b, top[i])),
    '=',
  );
  const lines = [
    ...(lateral.some((f) => f.over) ? [base.map((b, i) => `${arrow(b, top[i])}=${arrow(refs[i][0], refs[i][1])}`).join(',\\ ')] : []),
    ...(lateral.some((f) => f.over) && refs.some((ref) => ref[0].id !== x.id)
      ? [
          relationChain(
            refs.map(([p, q]) => arrow(p, q)),
            '=',
          ),
        ]
      : []),
    `${chain},\\ ${arrow(x, x2)}\\perp(${tex(face)})`,
  ];
  const baseEdges = base.map((b, i): [Pt, Pt] => [b, base[(i + 1) % n]]);
  let code: string,
    shapeNote: string,
    shapeSteps: SolutionStep[] = [],
    facts = [...lateral];
  const heightSq = proof.length(x, x2).sq;
  if (n === 3) {
    const sides = baseEdges.map(([a, b]) => edgeFact(context, a, b));
    facts = [...facts, ...sides];
    const equilateral = sides.every((s) => radEq(s.sq, sides[0].sq));
    code = equilateral ? 'regular-prism' : 'right-prism';
    shapeNote = equilateral
      ? tr('Стороны основания {{0}} равны: оно — правильный треугольник.', [plain(base)])
      : tr('Стороны основания {{0}} не все равны.', [plain(base)]);
  } else {
    const side0 = edgeFact(context, base[0], base[1]);
    const shape = baseShape(context, base);
    if (!shape) throw new SchoolProofError(tr('Вид основания {{0}} не следует из определения фигуры. {{1}}', [plain(base), COORDINATES]));
    facts = [...facts, side0];
    lines.push(...shape.lines);
    shapeSteps = shape.steps;
    const cube = shape.regular && n === 4 && radEq(side0.sq, heightSq);
    code = shape.regular ? (cube ? 'cube' : 'regular-prism') : n === 4 ? 'rectangular-parallelepiped' : 'right-prism';
    if (cube) lines.push(`${texSegment(base[0], base[1])}=${texSegment(x, x2)}=${rootValue(heightSq).tex}`);
    shapeNote = shape.reason + (cube ? tr(' Боковое ребро равно стороне квадрата: все грани — квадраты.') : '');
  }
  const note = tr('Боковые рёбра равны и параллельны ребру {{0}} фигуры{{1}}. {{2}} {{3}}', [
    plain([x, x2]),
    edgeReason.some(Boolean) ? ` (${edgeReason.find(Boolean)})` : '',
    perpendicular,
    shapeNote,
  ]);
  return { steps: combineSteps(edgeSteps(context, facts), shapeSteps), lines, note, code, heightSq, facts, base };
}

/** The kind of the polyhedron `id`: the hull stated, the deciding facts proved. */
export function pointBodyKind(context: PointBodyContext, input: SolveInput, polyhedron: PointBody): Solution {
  const { proof } = context;
  const body = readBody(proof, input, polyhedron);
  const { kind, answerTex, answerText, cues } = body.named.kind;
  const [hull] = body.named.kind.steps;
  const at = (i: number) => body.points[i];
  let steps: SolutionStep[];
  let lines: string[];
  let note: string;
  let decided: string;
  // `\\ne`: a single backslash in a template literal is the escape `\n`, a line break followed by "e".
  const unequal = (one: EdgeFact, other: EdgeFact) => `${texSegment(one.a, one.b)}\\ne ${texSegment(other.a, other.b)}`;
  if (kind.vertices === 4 || kind.code === 'regular-octahedron' || kind.code === 'octahedron') {
    // The hull states the faces and how many edges meet at each vertex; the lengths decide the rest.
    const facts = body.edges.map(([a, b]) => edgeFact(context, at(a), at(b)));
    steps = edgeSteps(context, facts);
    const other = facts.find((f) => !radEq(f.sq, facts[0].sq));
    if (kind.vertices === 4) {
      const pyramid = other
        ? body.faces
            .map((face) => {
              const apex = [0, 1, 2, 3].find((i) => !face.includes(i))!;
              const sides = face.map((i, k) => lengthOf(facts, at(i), at(face[(k + 1) % 3]))),
                legs = face.map((i) => lengthOf(facts, at(apex), at(i)));
              return sides.every((x) => radEq(x, sides[0])) && legs.every((x) => radEq(x, legs[0])) ? { face, apex } : null;
            })
            .find((found) => found !== null)
        : null;
      decided = !other ? 'regular-tetrahedron' : pyramid ? 'regular-triangular-pyramid' : 'tetrahedron';
      lines = !other || pyramid ? [answerTex] : [unequal(facts[0], other)];
      note = !other
        ? tr('Все шесть рёбер равны: тетраэдр правильный.')
        : pyramid
          ? tr(
              'Основание {{0}} — равносторонний треугольник, боковые рёбра равны, но не равны сторонам основания: пирамида правильная, а не правильный тетраэдр.',
              [plain(pyramid.face.map(at))],
            )
          : tr(
              'Рёбра не равны, и нет грани — равностороннего треугольника — с вершиной, равноудалённой от её углов: это произвольный тетраэдр.',
            );
    } else {
      decided = other ? 'octahedron' : 'regular-octahedron';
      lines = other ? [unequal(facts[0], other)] : [answerTex];
      note = other
        ? tr(
            'Шесть вершин, восемь треугольных граней, в каждой вершине сходятся четыре ребра, но рёбра не все равны: это октаэдр, но не правильный.',
          )
        : tr(
            'Шесть вершин, восемь треугольных граней, в каждой вершине сходятся четыре ребра, и все двенадцать рёбер равны: октаэдр правильный.',
          );
    }
  } else if (kind.code === 'pyramid' || kind.code === 'regular-pyramid') {
    const apex = at(kind.apex as number),
      base = kind.base.map(at);
    const shape = baseShape(context, base);
    if (!shape) throw new SchoolProofError(tr('Вид основания {{0}} не следует из определения фигуры. {{1}}', [plain(base), COORDINATES]));
    // A base that is not regular decides the name alone; the lateral edges matter only over a regular one.
    const legs = shape.regular ? base.map((p) => edgeFact(context, apex, p)) : [];
    const other = legs.find((l) => !radEq(l.sq, legs[0].sq));
    steps = combineSteps(shape.steps, legs.length ? edgeSteps(context, legs) : []);
    lines = [
      ...shape.lines,
      ...(legs.length
        ? [
            other
              ? unequal(legs[0], other)
              : relationChain(
                  legs.map((l) => texSegment(l.a, l.b)),
                  '=',
                ),
          ]
        : []),
    ];
    decided = shape.regular && !other ? 'regular-pyramid' : 'pyramid';
    note = `${shape.reason} ${!shape.regular ? tr('Пирамида не правильная.') : other ? tr('Боковые рёбра не равны: пирамида не правильная.') : tr('Боковые рёбра равны: пирамида правильная.')}`;
  } else if (kind.top.length > 0) {
    const prism = prismFacts(context, body);
    ({ steps, lines, note } = prism);
    decided = prism.code;
  } else {
    throw new SchoolProofError(
      tr(
        'Геометрический метод выводит вид тетраэдра, октаэдра, пирамиды и прямой призмы, рёбра которых выражаются через отрезки фигуры. {{0}}',
        [COORDINATES],
      ),
    );
  }
  if (decided !== kind.code) throw new SchoolProofError(tr('Школьный вывод вида многогранника не совпал с точной моделью.'));
  const facts = proof.step(tr('Признаки вида'), lines, fitNote(note, `${answerText}.`), cues);
  return {
    question: tr('Вид многогранника{{0}}', [body.named.name ? ` ${body.named.name}` : '']),
    steps: [hull, ...steps, facts],
    answerTex,
    answerText,
    cues,
    warnings: [],
  };
}

/** The note with the closing sentence, the closing sentence alone when both do not fit. */
function fitNote(note: string, close: string): string {
  const both = `${note} ${close}`;
  return both.length <= 340 ? both : note.length <= 340 ? note : close;
}

/**
 * The volume of an object the argument can cut into known pieces: the octahedron of the face
 * centres of a cube or a box (two pyramids over the middle section), and a right prism whose
 * base is a triangle with known sides.
 */
export function pointBodyVolume(context: PointBodyContext, input: SolveInput, polyhedron: PointBody): Solution {
  const { proof, figure } = context;
  const body = readBody(proof, input, polyhedron);
  const code = body.named.kind.kind.code;
  const [hull] = body.named.kind.steps;
  const exact = measuresOfPolyhedron(polyhedron.faces);
  if (!exact) throw new SchoolProofError(tr('Многогранник не построен. {{0}}', [COORDINATES]));
  const certify = (value: Rad) => {
    if (!radEq(value, exact.volume)) throw new SchoolProofError(tr('Школьный вывод объёма не совпал с точной моделью.'));
  };
  const question = tr('Объём многогранника {{0}}', [body.named.name]);
  const cues: Cue[] = polyhedron.faces.map((face) => ({ kind: 'polygon', points: [...face], color: 'result' }));
  if ((code === 'octahedron' || code === 'regular-octahedron') && figure && (figure.templateId === 'cube' || figure.templateId === 'box')) {
    const solution = centresOctahedron(context, body, hull, exact.volume, cues);
    if (solution) return { ...solution, question };
  }
  if (code === 'regular-prism' || code === 'right-prism') {
    const prism = prismFacts(context, body);
    if (prism.base.length === 3) {
      const area = triangleArea(proof, prism.base, prism.facts);
      const value = radMul(area.value, radSqrtOf(prism.heightSq));
      certify(value);
      const [b0] = prism.base,
        top = body.points[body.named.kind.kind.top[0]];
      const step = proof.step(
        tr('Объём призмы'),
        [
          `V=S_{${tex(prism.base)}}\\cdot ${texSegment(b0, top)}`,
          `V=${valueInContextTex(exactValue(area.value), 'factor')}\\cdot ${valueInContextTex(rootValue(prism.heightSq), 'factor')}=${radToTex(value)}`,
        ],
        tr('Многогранник — прямая призма: её высота равна боковому ребру. Объём призмы равен произведению площади основания на высоту.'),
        cues,
      );
      const kindStep = proof.step(
        tr('Прямая призма'),
        prism.lines,
        prism.note.length <= 340 ? prism.note : tr('Боковые рёбра равны, параллельны и перпендикулярны основанию.'),
        cues,
      );
      return {
        question,
        steps: [hull, ...prism.steps, kindStep, ...area.steps, step],
        answerTex: `V = ${lengthAnswer(exactValue(value))}`,
        cues,
        warnings: [],
      };
    }
  }
  const pyramid = pyramidOnFace(context, body, hull, exact.volume, cues, input);
  if (pyramid) return { ...pyramid, question };
  throw new SchoolProofError(
    tr(
      'Геометрический метод находит объём многогранника на точках, когда он складывается из известных частей: октаэдр с вершинами в центрах граней прямоугольного параллелепипеда, прямая призма с треугольным основанием, пирамида на грани фигуры с высотой вдоль её ребра. {{0}}',
      [COORDINATES],
    ),
  );
}

/** The pyramids an object can be read as: the base a face of the object is, and the vertex the rest of it is one. */
function pyramidReadings(body: Body): { base: number[]; apex: number }[] {
  const { kind } = body.named.kind;
  if (typeof kind.apex === 'number') return [{ base: [...kind.base], apex: kind.apex }];
  if (body.points.length !== 4) return [];
  return body.faces.filter((face) => face.length === 3).map((face) => ({ base: face, apex: [0, 1, 2, 3].find((i) => !face.includes(i))! }));
}

/**
 * The area of the base of a pyramid over a face of the figure, by the figure's own definition:
 * a rectangle of a box, a right triangle cut off it by a diagonal, an equilateral triangle
 * (its sides are segments of the figure) and the regular base of a prism of six sides.
 * Null when the definition gives no area.
 */
function pyramidBaseArea(
  context: PointBodyContext,
  cycle: readonly Pt[],
): { value: Rad; lines: string[]; note: string; steps: SolutionStep[] } | null {
  const { proof } = context;
  const name = tex(cycle),
    shown = plain(cycle);
  const side = (a: Pt, b: Pt) => proof.length(a, b);
  const n = cycle.length;
  if (n === 4 && proof.facts.rectangleNote(cycle)) {
    const [a, b, c] = cycle;
    const first = side(a, b),
      second = side(b, c);
    const value = radMul(radSqrtOf(first.sq), radSqrtOf(second.sq));
    return {
      value,
      lines: [
        `S_{${name}}=${texSegment(a, b)}\\cdot ${texSegment(b, c)}`,
        `S_{${name}}=${valueInContextTex(rootValue(first.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(second.sq), 'factor')}=${radToTex(value)}`,
      ],
      note: tr('{{0}} — прямоугольник: соседние стороны перпендикулярны. Площадь прямоугольника равна произведению соседних сторон.', [
        shown,
      ]),
      steps: combineSteps(first.steps, second.steps),
    };
  }
  if (n === 3) {
    for (let at = 0; at < 3; at += 1) {
      const corner = cycle[at],
        a = cycle[(at + 1) % 3],
        b = cycle[(at + 2) % 3];
      const right = proof.facts.rightNote(corner, a, b);
      if (!right) continue;
      const first = side(corner, a),
        second = side(corner, b);
      const value = radMul(radMul(radSqrtOf(first.sq), radSqrtOf(second.sq)), HALF);
      return {
        value,
        lines: [
          `S_{${name}}=\\dfrac12\\,${texSegment(corner, a)}\\cdot ${texSegment(corner, b)}`,
          `S_{${name}}=\\dfrac12\\cdot ${valueInContextTex(rootValue(first.sq), 'factor')}\\cdot ${valueInContextTex(rootValue(second.sq), 'factor')}=${radToTex(value)}`,
        ],
        note: tr('{{0}} Площадь прямоугольного треугольника {{1}} равна половине произведения катетов.', [right, shown]),
        steps: combineSteps(first.steps, second.steps),
      };
    }
    const sides = cycle.map((p, i) => side(p, cycle[(i + 1) % 3]));
    if (!sides.every((x) => radEq(x.sq, sides[0].sq))) return null;
    const value = radMul(radMul(sides[0].sq, radSqrtOfThree()), radDiv(ONE, radFromInt(4))!);
    return {
      value,
      lines: [
        `S_{${name}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(cycle[0], cycle[1])}^2`,
        `S_{${name}}=${regularSubstitution(sides[0].sq)}=${radToTex(value)}`,
      ],
      note: tr(
        'Треугольник {{0}} — правильный: его стороны — равные отрезки фигуры. Площадь правильного треугольника со стороной a равна a²√3/4.',
        [shown],
      ),
      steps: combineSteps(...sides.map((x) => x.steps)),
    };
  }
  const ring = regularRings(proof, context.figure).find(
    (r) => r.length === 6 && cycle.length === 6 && cycle.every((p) => r.some((v) => v.id === p.id)),
  );
  if (!ring) return null;
  const first = side(cycle[0], cycle[1]);
  const value = radMul(radMul(first.sq, radSqrtOfThree()), radDiv(radFromInt(3), radFromInt(2))!);
  return {
    value,
    lines: [
      `S_{${name}}=6\\cdot\\dfrac{\\sqrt3}{4}\\,${texSegment(cycle[0], cycle[1])}^2=\\dfrac{3\\sqrt3}{2}\\,${texSegment(cycle[0], cycle[1])}^2`,
      `S_{${name}}=\\dfrac{3\\sqrt3}{2}\\cdot ${valueInContextTex(rootValue(first.sq), 'factor')}^2=${radToTex(value)}`,
    ],
    note: tr(
      '{{0}} — основание правильной призмы, правильный шестиугольник: он складывается из шести правильных треугольников со стороной {{1}}, площадь каждого a²√3/4.',
      [shown, plain([cycle[0], cycle[1]])],
    ),
    steps: first.steps,
  };
}

/**
 * The volume of a pyramid whose base lies in a face of the figure and whose height is an edge of
 * the figure: the edge from the apex to the plane of the face is perpendicular to it by the
 * figure's definition, so its length is the height, and V = ⅓·S·h. Null when the object is not
 * such a pyramid; a pyramid over a slanted edge is left to the coordinate method.
 */
function pyramidOnFace(
  context: PointBodyContext,
  body: Body,
  hull: SolutionStep,
  volume: Rad,
  cues: Cue[],
  input: SolveInput,
): Omit<Solution, 'question'> | null {
  const { proof } = context;
  for (const reading of pyramidReadings(body)) {
    const base = reading.base.map((i) => body.points[i]),
      apex = body.points[reading.apex];
    if (![...base, apex].every((p) => proof.isNative(p))) continue;
    const holding = context.faces.find((face) => base.every((p) => face.some((v) => v.id === p.id)) && !face.some((v) => v.id === apex.id));
    if (!holding) continue;
    const face = proof.displayCycle(holding),
      cycle = proof.displayCycle(base);
    const edgeOf = (p: Pt) =>
      context.faces.some(
        (f) =>
          f.some((v, at) => v.id === apex.id && f[(at + 1) % f.length].id === p.id) ||
          f.some((v, at) => v.id === p.id && f[(at + 1) % f.length].id === apex.id),
      );
    for (const foot of face.filter(edgeOf)) {
      const perpendicular = edgePerpendicular(context, face, foot, apex);
      if (!perpendicular) continue;
      const area = pyramidBaseArea(context, cycle);
      if (!area) continue;
      const height = proof.length(foot, apex);
      const h = radSqrtOf(height.sq);
      const value = radMul(radMul(area.value, h), radDiv(ONE, radFromInt(3))!);
      if (!radEq(value, volume)) throw new SchoolProofError(tr('Школьный вывод объёма не совпал с точной моделью.'));
      const baseName = plain(cycle),
        baseTex = tex(cycle);
      const faceLabel =
        planeLabel(
          holding.map((p) => p.position),
          input,
        )?.display ?? plain(face);
      const normal = vCross(vSub(cycle[1].position, cycle[0].position), vSub(cycle[2].position, cycle[1].position));
      const areaStep = proof.step(tr('Площадь основания {{0}}', [baseName]), area.lines, area.note, [
        { kind: 'polygon', points: cycle.map((p) => p.position), color: 'a', filled: true },
      ]);
      areaStep.view = faceView(normal, baseName, cycle[0].position);
      const inBase = base.some((p) => p.id === foot.id);
      const heightStep = proof.step(
        tr('Высота пирамиды'),
        [
          `${texSegment(foot, apex)}\\perp(${tex(face)})`,
          `h=${texSegment(foot, apex)}=${valueInContextTex(rootValue(height.sq), 'factor')}`,
        ],
        tr('{{0}} Вершина {{1}} удалена от плоскости основания {{2}} на длину этого перпендикуляра: {{3}}высота пирамиды h равна {{4}}.', [
          perpendicular,
          plain([apex]),
          baseName,
          inBase ? '' : tr('основание {{0}} лежит в плоскости {{1}}, и ', [plain([foot]), faceLabel]),
          plain([foot, apex]),
        ]),
        [segmentCue(foot, apex, 'b'), { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'result' }],
      );
      const step = proof.step(
        tr('Объём пирамиды'),
        [
          `V=\\dfrac13\\,S_{${baseTex}}\\cdot h`,
          `V=\\dfrac13\\cdot ${valueInContextTex(exactValue(area.value), 'factor')}\\cdot ${valueInContextTex(exactValue(h), 'factor')}=${radToTex(value)}`,
        ],
        tr('Объём пирамиды равен трети произведения площади основания на высоту.'),
        cues,
      );
      return {
        steps: [hull, ...combineSteps(area.steps, height.steps), areaStep, heightStep, step],
        answerTex: `V = ${lengthAnswer(exactValue(value))}`,
        cues,
        warnings: [],
      };
    }
  }
  return null;
}

function radSqrtOf(sq: Rad): Rad {
  const root = rootValue(sq).exact;
  if (!root) throw new SchoolProofError(tr('Длина не выражается точно. {{0}}', [COORDINATES]));
  return root;
}

/**
 * The area of a triangle of the object: a quarter of a triangle of the figure when its sides
 * are the midlines of that triangle, an equilateral triangle by its side otherwise.
 */
function triangleArea(proof: SchoolProof, corners: readonly Pt[], facts: readonly EdgeFact[]): { value: Rad; steps: SolutionStep[] } {
  const sides = corners.map((p, i) => facts.find((f) => [f.a.id, f.b.id].sort().join() === [p.id, corners[(i + 1) % 3].id].sort().join()));
  if (sides.some((s) => !s)) throw new SchoolProofError(tr('Стороны треугольника {{0}} не выведены. {{1}}', [plain(corners), COORDINATES]));
  const name = tex(corners);
  const big = sides.every((s) => s!.over && radEq(s!.factor, HALF)) ? [...new Set(sides.flatMap((s) => s!.over!.map((p) => p.id)))] : [];
  const figure = big.length === 3 ? big.map((id) => proof.point(id)) : null;
  const equilateral = (tri: readonly Pt[]): Rad | null => {
    const sq = tri.map((p, i) => proof.length(p, tri[(i + 1) % 3]).sq);
    return sq.every((s) => radEq(s, sq[0])) ? sq[0] : null;
  };
  const regularArea = (sideSq: Rad) => radMul(radMul(sideSq, radSqrtOfThree()), radDiv(ONE, radFromInt(4))!);
  if (figure) {
    const sideSq = equilateral(figure);
    if (sideSq) {
      const whole = regularArea(sideSq),
        value = radMul(whole, radDiv(ONE, radFromInt(4))!);
      const step = proof.step(
        tr('Площадь треугольника {{0}}', [plain(corners)]),
        [
          `S_{${tex(figure)}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(figure[0], figure[1])}^2=${regularSubstitution(sideSq)}=${radToTex(whole)}`,
          `S_{${name}}=\\dfrac14\\,S_{${tex(figure)}}=\\dfrac14\\cdot ${valueInContextTex(exactValue(whole), 'factor')}=${radToTex(value)}`,
        ],
        tr(
          'Треугольник {{0}} — правильный. Стороны {{1}} — его средние линии, вдвое короче сторон: треугольники подобны с коэффициентом 1/2, и площадь {{2}} — четверть площади {{3}}.',
          [plain(figure), plain(corners), plain(corners), plain(figure)],
        ),
        [
          { kind: 'polygon', points: figure.map((p) => p.position), color: 'a' },
          { kind: 'polygon', points: corners.map((p) => p.position), color: 'result', filled: true },
        ],
      );
      return { value, steps: [step] };
    }
  }
  const sideSq = sides.every((s) => radEq(s!.sq, sides[0]!.sq)) ? sides[0]!.sq : null;
  if (!sideSq)
    throw new SchoolProofError(
      tr('Площадь основания {{0}} этот метод находит для правильного треугольника и для треугольника средних линий. {{1}}', [
        plain(corners),
        COORDINATES,
      ]),
    );
  const value = regularArea(sideSq);
  const step = proof.step(
    tr('Площадь треугольника {{0}}', [plain(corners)]),
    [`S_{${name}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(corners[0], corners[1])}^2=${regularSubstitution(sideSq)}=${radToTex(value)}`],
    tr('Треугольник {{0}} — правильный: его стороны равны. Площадь правильного треугольника со стороной a равна a²√3/4.', [plain(corners)]),
    [{ kind: 'polygon', points: corners.map((p) => p.position), color: 'result', filled: true }],
  );
  return { value, steps: [step] };
}

/** `√3/4·(a)²` with the side substituted, the way the area of a regular triangle is written out. */
function regularSubstitution(sideSq: Rad): string {
  return `\\dfrac{\\sqrt3}{4}\\cdot\\left(${rootValue(sideSq).tex}\\right)^2`;
}

let sqrtThree: Rad | null = null;
function radSqrtOfThree(): Rad {
  sqrtThree ??= rootValue(radFromInt(3)).exact;
  return sqrtThree!;
}

/**
 * The octahedron of the face centres of a box: the centres of the four side faces lie in the
 * middle plane of the box, and the two others are the apexes of two pyramids on that middle
 * section, each of height half the lateral edge. The diagonals of the section are equal and
 * parallel to two edges of the base, so they are perpendicular and `S = ½·d₁·d₂`.
 */
function centresOctahedron(
  context: PointBodyContext,
  body: Body,
  hull: SolutionStep,
  volume: Rad,
  cues: Cue[],
): Omit<Solution, 'question'> | null {
  const { proof } = context;
  const v = proof.vertices as Pt[];
  const bottom = v.slice(0, 4),
    top = v.slice(4, 8);
  const sides = [0, 1, 2, 3].map((i) => [v[i], v[(i + 1) % 4], v[4 + ((i + 1) % 4)], v[4 + i]]);
  const centreOf = (face: readonly Pt[]) =>
    body.points.find(
      (p) => readings(context, p).filter((r) => radEq(r.t, HALF) && r.ends.every((e) => face.some((f) => f.id === e.id))).length >= 2,
    );
  const low = centreOf(bottom),
    high = centreOf(top),
    ring = sides.map(centreOf);
  if (!low || !high || ring.some((p) => !p) || body.points.length !== 6) return null;
  const middle = ring as Pt[];
  const first = midlineSegment(context, middle[0], middle[2]),
    second = midlineSegment(context, middle[1], middle[3]);
  if (!first || !second || !radEq(first.factor, ONE) || !radEq(second.factor, ONE)) return null;
  if (!radIsZero(vDot(vSub(first.over[1].position, first.over[0].position), vSub(second.over[1].position, second.over[0].position))))
    return null;
  const [a] = bottom,
    a1 = top[0];
  const joined = (p: Pt, q: Pt) =>
    body.edges.some(
      ([i, j]) => (body.points[i].id === p.id && body.points[j].id === q.id) || (body.points[j].id === p.id && body.points[i].id === q.id),
    );
  if (joined(low, high) || !middle.every((p) => joined(low, p) && joined(high, p))) return null;
  const d1 = rootValue(first.sq),
    d2 = rootValue(second.sq),
    lateral = proof.length(a, a1),
    half = radMul(radSqrtOf(lateral.sq), HALF);
  const area = radMul(radMul(radSqrtOf(first.sq), radSqrtOf(second.sq)), HALF);
  const { value, step } = equalPyramidsVolume(proof, tex(middle), area, half, cues);
  if (!radEq(value, volume)) throw new SchoolProofError(tr('Школьный вывод объёма не совпал с точной моделью.'));
  const section = tex(middle),
    sectionPlain = plain(middle);
  const normal = vCross(vSub(middle[1].position, middle[0].position), vSub(middle[2].position, middle[0].position));
  const plane = proof.step(
    tr('Среднее сечение {{0}}', [sectionPlain]),
    [
      `${texSegment(middle[0], middle[2])}\\parallel ${texSegment(first.over[0], first.over[1])},\\ ${texSegment(middle[1], middle[3])}\\parallel ${texSegment(second.over[0], second.over[1])},\\ ${texSegment(first.over[0], first.over[1])}\\perp ${texSegment(second.over[0], second.over[1])}`,
      `(${section})\\parallel(${tex(bottom)})`,
      `${texSegment(middle[0], middle[2])}\\perp ${texSegment(middle[1], middle[3])}`,
      `S_{${section}}=\\dfrac12\\,${texSegment(middle[0], middle[2])}\\cdot ${texSegment(middle[1], middle[3])}`,
      `S_{${section}}=\\dfrac12\\cdot ${valueInContextTex(d1, 'factor')}\\cdot ${valueInContextTex(d2, 'factor')}=${radToTex(area)}`,
    ],
    tr(
      'Центры боковых граней — середины отрезков между основаниями, поэтому лежат в плоскости, которая проходит через середины боковых рёбер параллельно основанию. Диагонали {{0}} параллельны перпендикулярным рёбрам {{1}} и {{2}}, поэтому перпендикулярны, и площадь равна половине их произведения.',
      [sectionPlain, plain(first.over), plain(second.over)],
    ),
    [
      { kind: 'polygon', points: middle.map((p) => p.position), color: 'a', filled: true },
      segmentCue(middle[0], middle[2], 'b'),
      segmentCue(middle[1], middle[3], 'b'),
    ],
  );
  plane.view = lookAcross(normal, tr('на плоскость {{0}}', [sectionPlain]), middle[0].position, {
    full: tr('сечение {{0}}', [sectionPlain]),
    short: sectionPlain,
  });
  const heights = proof.step(
    tr('Высоты пирамид'),
    [
      `${texSegment(a, a1)}\\perp(${tex(bottom)})`,
      `h=\\dfrac12\\,${texSegment(a, a1)}=\\dfrac12\\cdot ${valueInContextTex(rootValue(lateral.sq), 'factor')}=${radToTex(half)}`,
    ],
    tr(
      'Октаэдр — две пирамиды с общим основанием {{0}} и вершинами {{1}} и {{2}}: они не соединены ребром. {{3}} лежит в нижнем основании, {{4}} — в верхнем, а плоскость {{5}} делит пополам боковое ребро {{6}}, перпендикулярное основаниям.',
      [sectionPlain, plain([low]), plain([high]), plain([low]), plain([high]), sectionPlain, plain([a, a1])],
    ),
    [
      segmentCue(a, a1, 'b'),
      { kind: 'point', at: low.position, label: displayName(low.name), color: 'result' },
      { kind: 'point', at: high.position, label: displayName(high.name), color: 'result' },
    ],
  );
  return {
    steps: [
      hull,
      ...combineSteps(
        placementStep(context, [...first.placed, ...second.placed]),
        first.premises,
        second.premises,
        first.lemma,
        second.lemma,
      ),
      plane,
      ...lateral.steps,
      heights,
      step,
    ],
    answerTex: `V = ${lengthAnswer(exactValue(value))}`,
    cues,
    warnings: [],
  };
}

/** The surface of an object whose faces are all equilateral triangles with proved sides. */
export function pointBodySurface(context: PointBodyContext, input: SolveInput, polyhedron: PointBody): Solution {
  const { proof } = context;
  const body = readBody(proof, input, polyhedron);
  const [hull] = body.named.kind.steps;
  if (!body.faces.every((face) => face.length === 3))
    throw new SchoolProofError(
      tr('Геометрический метод находит площадь поверхности многогранника на точках, когда все его грани — правильные треугольники. {{0}}', [
        COORDINATES,
      ]),
    );
  const facts = body.edges.map(([a, b]) => edgeFact(context, body.points[a], body.points[b]));
  const sideOf = (face: number[]) => face.map((a, i) => lengthOf(facts, body.points[a], body.points[face[(i + 1) % 3]]));
  const groups: { sq: Rad; faces: number[][] }[] = [];
  for (const face of body.faces) {
    const s = sideOf(face);
    if (!s.every((x) => radEq(x, s[0])))
      throw new SchoolProofError(
        tr(
          'Геометрический метод находит площадь поверхности многогранника на точках, когда все его грани — правильные треугольники. {{0}}',
          [COORDINATES],
        ),
      );
    const group = groups.find((g) => radEq(g.sq, s[0]));
    if (group) group.faces.push(face);
    else groups.push({ sq: s[0], faces: [face] });
  }
  const areaOf = (sq: Rad) => radMul(radMul(sq, radSqrtOfThree()), radDiv(ONE, radFromInt(4))!);
  const terms: RootSumTerm[] = groups.map((g) => ({
    coefficient: rat(BigInt(g.faces.length)),
    radicand: radMul(areaOf(g.sq), areaOf(g.sq)),
  }));
  const exact = measuresOfPolyhedron(polyhedron.faces);
  if (
    !exact ||
    !(
      terms.length === exact.surfaceTerms.length &&
      terms.every((t) => exact.surfaceTerms.some((o) => ratCmp(t.coefficient, o.coefficient) === 0 && radEq(t.radicand, o.radicand)))
    )
  )
    throw new SchoolProofError(tr('Школьный вывод площади поверхности не совпал с точной моделью.'));
  const total = rootSumValue(terms);
  const cues: Cue[] = polyhedron.faces.map((face) => ({ kind: 'polygon', points: [...face], color: 'result' }));
  const faceName = (face: number[]) => tex(face.map((i) => body.points[i]));
  const lines = groups.flatMap((g) => {
    const [x, y] = g.faces[0].map((i) => body.points[i]);
    return [
      `S_{${faceName(g.faces[0])}}=\\dfrac{\\sqrt3}{4}\\,${texSegment(x, y)}^2=${regularSubstitution(g.sq)}=${radToTex(areaOf(g.sq))}`,
    ];
  });
  const faces = proof.step(
    tr('Грани — правильные треугольники'),
    lines,
    tr('Стороны каждой грани — рёбра многогранника, а они найдены равными. Площадь правильного треугольника со стороной a равна a²√3/4.'),
    body.faces.map((face, at): Cue => ({
      kind: 'polygon',
      points: face.map((i) => body.points[i].position),
      color: at % 2 === 0 ? 'a' : 'b',
    })),
  );
  const sum = proof.step(
    tr('Полная поверхность'),
    [
      `S=${groups.map((g) => `${g.faces.length}\\cdot S_{${faceName(g.faces[0])}}`).join('+')}=${groups.map((g) => `${g.faces.length}\\cdot ${valueInContextTex(exactValue(areaOf(g.sq)), 'factor')}`).join('+')}=${total.tex}`,
    ],
    tr('Полная поверхность многогранника — сумма площадей всех его граней; равные грани собраны в кратные.'),
    cues,
  );
  return {
    question: tr('Площадь полной поверхности многогранника {{0}}', [body.named.name]),
    steps: [hull, ...edgeSteps(context, facts), faces, sum],
    answerTex: `S = ${lengthAnswer(total)}`,
    cues,
    warnings: [],
  };
}
