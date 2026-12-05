import { tr } from '../i18n/messages';
/**
 * Where a point that a trace meets lies on its edge, argued by one school lemma about the trace.
 *
 * A trace is drawn through a known point parallel to a segment, or through two known points; the
 * point W where it meets the line of an edge is therefore fixed by the similar triangles the trace
 * itself makes, and the lemma is one step: the triangle the trace cuts off and the triangle of the
 * segment it was drawn parallel to, or the parallelogram they close. The step names the parallels
 * (the trace is parallel to its reference *because it was drawn so*; every other parallel is an edge
 * relation of the figure), the similar or equal triangles, the lengths in shares of an edge, and
 * the ratio in which W divides its edge. A vertex that a trace is said to pass through gets the same
 * lemma, ending in `W′ = W`: the claim is proved, not read off the drawing.
 *
 * The derivation reads only the trace that built the point and the points already placed, so it is
 * the first thing `constructionRatios` tries (D-100: the first tier that certifies wins) and it runs
 * in the trace method's quick mode too. It never searches planes or auxiliary lines. Every claim it
 * prints is checked exactly (`claimFailure`) and the share it derives must equal the exact one
 * (D-069), otherwise it returns null and the next tier runs.
 *
 * Shares are measured along the figure's edges. Two edges count as one unit only when the figure's
 * definition makes them equal and parallel (`parallelSegmentsPremise`), or when they are one edge.
 *
 * For a trace parallel to a segment, in this order:
 * - P1/P3: the triangle OVW cut off the angle at the vertex O of the edges p ∋ V and q ∋ W, and the
 *   triangle O′R₁R₂ of the reference R₁R₂ with R₁ on an edge at O′ parallel to p and R₂ on an edge at
 *   O′ parallel to q. At O′ = O the reference stands in the angle itself (Thales, a midline, an
 *   hourglass); elsewhere the sides are correspondingly parallel.
 * - P2: p ∥ q, the reference joins a point of p to a point of q: a parallelogram.
 * - P4: p ∥ q, the reference leaves the plane of p and q: a parallelogram on an edge of the figure
 *   moves the trace onto q, and the two triangles are equal.
 * and for a trace through two known points:
 * - J1: the through-points on parallel edges p₁, p₂, the edge of W joins them: an hourglass at W.
 * - J2: one through-point Z on an edge s that joins parallel edges p ∋ V and q ∋ W: Thales at Z.
 */

import { displayName, plainName, radToPlain, radToTex, valueInContextTex } from '../math/format';
import {
  type Rad,
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radAdd,
  radDiv,
  radEq,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSub,
} from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub } from '../math/vec3';
import { edgesOf, parallelSegmentsPremise, type FigureReading } from './figureParallels';
import type { PointHow } from './planarRatio';
import type { StepKind } from './routes';
import { segmentCue, texPoint } from './tracePrimitives';
import { type Cue, type Pt, type SolutionStep, fitNote } from './types';

// ─────────────────────────────── the interface ───────────────────────────────

/** Where a point that is not a vertex stands: on the line of the figure's edge `edge`, at `edge[0] + t·(edge[1] − edge[0])`. */
export interface Placement {
  edge: [Pt, Pt];
  t: Rad;
}

export interface SimilarityContext {
  figure: FigureReading;
  /** The figure's vertices as points, in the order of `figure.vertices`. */
  vertices: readonly Pt[];
  /** A point that is not a vertex and where it lies: given by the statement, or placed by an earlier lemma. */
  placement: (point: Pt) => Placement | null;
}

export interface SimilarityTarget {
  /** The point under its letter. */
  point: Pt;
  /** The figure's edge it lies on, by its vertices, in the order its share is counted from. */
  edge: [Pt, Pt];
  /** The exact share of the point on that edge: the derivation must reach it. */
  t: Rad;
  how: Extract<PointHow, { kind: 'join' | 'parallel' }>;
  /**
   * The point is a vertex that the trace is said to pass through: the step introduces the meeting
   * W′ of the trace with the edge's line and ends with `W′ = W`.
   */
  vertex?: boolean;
}

/** One printed fact, structured so that a test checks it without reading TeX. */
export type SimilarityClaim =
  | { kind: 'parallel'; first: [Pt, Pt]; second: [Pt, Pt] }
  /** `first[i] − first[0] = k·(second[i] − second[0])`: corresponding sides parallel, the triangles similar with ratio |k|. */
  | { kind: 'homothetic'; first: [Pt, Pt, Pt]; second: [Pt, Pt, Pt]; k: Rad }
  /** Two segments equal and parallel by the figure's definition (one unit of length). */
  | { kind: 'unit'; first: [Pt, Pt]; second: [Pt, Pt] }
  /** Two segments of equal length. */
  | { kind: 'equal'; first: [Pt, Pt]; second: [Pt, Pt] }
  | { kind: 'on-line'; point: Pt; line: [Pt, Pt] }
  | { kind: 'inside-segment'; point: Pt; ends: [Pt, Pt] };

type SimilarityKind = 'thales' | 'sides' | 'parallelogram' | 'moved' | 'hourglass' | 'apex';

export interface TraceSimilarity {
  kind: SimilarityKind;
  step: SolutionStep;
  /** The derived share of the point on the target's edge (equal to the target's own). */
  t: Rad;
  /** A complete edge placement with the optional part-to-part ratio left out. */
  placementLines?: string[];
  claims: SimilarityClaim[];
  shape: StepKind[];
  /** The auxiliary point the step introduces (the foot of a parallel through the through-point), when it does. */
  introduces: Pt | null;
  /** The points whose place the derivation read. */
  reads: Pt[];
  /** The proved similarity of two triangles, for subsequent derivations. */
  similar: { first: [Pt, Pt, Pt]; second: [Pt, Pt, Pt]; k: Rad; triangles: [string, string]; shared: boolean } | null;
}

/** The reason a claim is false, or null when the exact positions bear it out. */
export function claimFailure(claim: SimilarityClaim): string | null {
  const at = (p: Pt): V3 => p.position;
  const along = (pair: readonly [Pt, Pt]): V3 => vSub(at(pair[1]), at(pair[0]));
  switch (claim.kind) {
    case 'parallel':
      return !vIsZero(along(claim.first)) && !vIsZero(along(claim.second)) && vParallel(along(claim.first), along(claim.second))
        ? null
        : 'not parallel';
    case 'unit':
      return !vIsZero(along(claim.first)) &&
        vParallel(along(claim.first), along(claim.second)) &&
        radEq(vLenSq(along(claim.first)), vLenSq(along(claim.second)))
        ? null
        : 'not one unit';
    case 'equal':
      return radEq(vLenSq(along(claim.first)), vLenSq(along(claim.second))) ? null : 'not equal';
    case 'on-line':
      return vIsZero(vCross(vSub(at(claim.point), at(claim.line[0])), along(claim.line))) ? null : 'not on the line';
    case 'inside-segment': {
      const share = ratioOf(vSub(at(claim.point), at(claim.ends[0])), along(claim.ends));
      return share !== null && radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0 ? null : 'not inside the segment';
    }
    case 'homothetic': {
      if (vIsZero(vCross(vSub(at(claim.first[1]), at(claim.first[0])), vSub(at(claim.first[2]), at(claim.first[0])))))
        return 'degenerate triangle';
      for (const index of [1, 2]) {
        const left = vSub(at(claim.first[index]), at(claim.first[0]));
        const right = vScale(vSub(at(claim.second[index]), at(claim.second[0])), claim.k);
        if (!vEq(left, right)) return 'sides are not in the ratio';
      }
      return null;
    }
  }
}

// ─────────────────────────────── the figure's edges ───────────────────────────────

interface Edge {
  a: number;
  b: number;
}
const sameEdge = (x: Edge, y: Edge): boolean => (x.a === y.a && x.b === y.b) || (x.a === y.b && x.b === y.a);
const reversed = (edge: Edge): Edge => ({ a: edge.b, b: edge.a });

/** What the derivation knows of the figure: vertex and edge lookups, shares of points on edges, units. */
class Frame {
  readonly edges: Edge[];
  /** The points whose place a lemma read (for the lemma that placed them to precede this one). */
  readonly reads: Pt[] = [];
  constructor(readonly ctx: SimilarityContext) {
    this.edges = edgesOf(ctx.figure).map(([a, b]) => ({ a, b }));
  }

  vertex(index: number): Pt {
    return this.ctx.vertices[index];
  }
  at(index: number): V3 {
    return this.ctx.vertices[index].position;
  }
  indexOf(point: Pt): number {
    return this.ctx.vertices.findIndex((vertex) => vEq(vertex.position, point.position));
  }
  /** The vector of an edge from its first to its second vertex. */
  vector(edge: Edge): V3 {
    return vSub(this.at(edge.b), this.at(edge.a));
  }
  /** An edge written the way the figure's own letters read it: the lower vertex first. */
  name(edge: Edge): string {
    return seg(this.vertex(Math.min(edge.a, edge.b)), this.vertex(Math.max(edge.a, edge.b)));
  }
  /** The edges that end at `index`, each directed away from it. */
  from(index: number): Edge[] {
    return this.edges.filter((edge) => edge.a === index || edge.b === index).map((edge) => (edge.a === index ? edge : reversed(edge)));
  }

  /** `point = from + t·(to − from)` for a point whose place on the line of that edge is known. */
  share(point: Pt, from: number, to: number): Rad | null {
    const index = this.indexOf(point);
    if (index === from) return RAD_ZERO;
    if (index === to) return RAD_ONE;
    if (index >= 0) return null;
    const placed = this.ctx.placement(point);
    if (!placed) return null;
    const a = this.indexOf(placed.edge[0]),
      b = this.indexOf(placed.edge[1]);
    if (a === from && b === to) {
      this.note(point);
      return placed.t;
    }
    if (a === to && b === from) {
      this.note(point);
      return radSub(RAD_ONE, placed.t);
    }
    return null;
  }
  private note(point: Pt): void {
    if (!this.reads.some((read) => vEq(read.position, point.position))) this.reads.push(point);
  }

  /** Equal and parallel by the figure's own definition, or one edge. */
  unit(x: Edge, y: Edge): boolean {
    if (sameEdge(x, y)) return true;
    const kind = this.premise(x, y)?.kind;
    return kind === 'template-edges' || kind === 'lateral-edges' || kind === 'corresponding-bases';
  }
  premise(x: Edge, y: Edge): ReturnType<typeof parallelSegmentsPremise> {
    return parallelSegmentsPremise(this.ctx.figure, [x.a, x.b], [y.a, y.b], (index) => displayName(this.vertex(index).name));
  }
  /** A vertex shared by two edges, or -1. */
  common(x: Edge, y: Edge): number {
    return [x.a, x.b].find((end) => end === y.a || end === y.b) ?? -1;
  }
  /** The edge `edge` as two points. */
  ends(edge: Edge): [Pt, Pt] {
    return [this.vertex(Math.min(edge.a, edge.b)), this.vertex(Math.max(edge.a, edge.b))];
  }
}

/** `numerator / denominator` of two parallel vectors, or null. */
function ratioOf(numerator: V3, denominator: V3): Rad | null {
  if (vIsZero(denominator) || !vParallel(numerator, denominator)) return null;
  return radDiv(vDot(numerator, denominator), vDot(denominator, denominator));
}

// ─────────────────────────────── writing ───────────────────────────────

/** A prime is a letter of the lemma, not a point of the proof: `A′` is the meeting of the trace with the line of an edge that is later shown to be the vertex A. */
const PRIME = '′';
const primed = (point: Pt): Pt => ({ ...point, id: `${point.id}${PRIME}`, name: `${point.name}${PRIME}` });
const isPrimed = (point: Pt): boolean => point.name.endsWith(PRIME);
const unprimed = (point: Pt): Pt => (isPrimed(point) ? { ...point, id: point.id.slice(0, -1), name: point.name.slice(0, -1) } : point);
const NAME_ORDER = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });
/** The reference as its step names it: the letters in the order of the alphabet and the index. */
const named = (pair: readonly [Pt, Pt]): [Pt, Pt] =>
  NAME_ORDER.compare(plainName(pair[0].name), plainName(pair[1].name)) <= 0 ? [pair[0], pair[1]] : [pair[1], pair[0]];
const tex = (point: Pt): string => (isPrimed(point) ? `${texPoint(unprimed(point))}'` : texPoint(point));
const nm = (point: Pt): string => (isPrimed(point) ? `${displayName(unprimed(point).name)}${PRIME}` : displayName(point.name));
const seg = (a: Pt, b: Pt): string => tex(a) + tex(b);
const pl = (...points: Pt[]): string => points.map(nm).join('');
const tri = (points: readonly Pt[]): string => points.map(tex).join('');
/** A coefficient before a segment: `\dfrac{3}{4}\,AB`, or the bare segment at 1. */
const times = (coef: Rad, segment: string): string =>
  radEq(coef, RAD_ONE) ? segment : `${valueInContextTex(coef, 'factor')}\\,${segment}`;
const HALF = radMulRat(RAD_ONE, rat(1n, 2n));
const TWO = radAdd(RAD_ONE, RAD_ONE);

/** An equality chain without a link that repeats its neighbour. */
function chain(links: readonly (string | null | false)[]): string {
  const kept = links.filter((link): link is string => Boolean(link));
  return kept.filter((link, index) => link !== kept[index - 1]).join('=');
}

/** The ratio in which `corner` divides the edge from `from` to `to`: `\dfrac{AP}{PB}=…`. */
function edgeRatio(from: Pt, corner: Pt, to: Pt, t: Rad): string | null {
  const ratio = radDiv(t, radSub(RAD_ONE, t));
  return ratio === null ? null : `\\dfrac{${seg(from, corner)}}{${seg(corner, to)}}=${radToTex(ratio)}`;
}

function cuesOf(first: readonly Pt[], second: readonly Pt[]): Cue[] {
  const sides = (points: readonly Pt[], color: Cue['color']): Cue[] =>
    points.length === 2
      ? [segmentCue(points[0], points[1], color)]
      : points.map((point, index) => segmentCue(point, points[(index + 1) % points.length], color));
  return [...sides(first, 'a'), ...sides(second, 'b')];
}

interface Found {
  kind: SimilarityKind;
  /** How much the class has to accept: lower wins where a vertex can be argued on any of its edges. */
  weight: number;
  /** The share of the point on the target's edge from `edge[0]`. */
  t: Rad;
  title: string;
  lines: string[];
  placementLines?: string[];
  note: string;
  claims: SimilarityClaim[];
  cues: Cue[];
  introduces: Pt | null;
}

/** The target's edge as vertex indices, or null when it is not an edge of the figure. */
function targetEdge(frame: Frame, target: SimilarityTarget): Edge | null {
  const a = frame.indexOf(target.edge[0]),
    b = frame.indexOf(target.edge[1]);
  if (a < 0 || b < 0) return null;
  const edge = { a, b };
  return frame.edges.some((candidate) => sameEdge(candidate, edge)) ? edge : null;
}

/** The edges that carry `point` with its share on each (a vertex: every edge at it). */
function edgesThrough(frame: Frame, point: Pt): { edge: Edge; s: Rad }[] {
  const found: { edge: Edge; s: Rad }[] = [];
  for (const edge of frame.edges) {
    const s = frame.share(point, edge.a, edge.b);
    if (s !== null) found.push({ edge, s });
  }
  return found;
}

/** The share of a vector `by` along `edge` in edge lengths, signed against the edge's direction. */
const alongEdge = (frame: Frame, edge: Edge, by: V3): Rad | null => ratioOf(by, frame.vector(edge));

/**
 * The last line of a lemma about a corner: the ratio in which it divides its edge. A point of the line beyond an end has no such
 * line: the supporting line is used for the original intersection and directed lengths can locate its extension.
 */
function closing(target: SimilarityTarget): string[] | null {
  const [from, to] = target.edge;
  if (radSign(target.t) > 0 && radSign(radSub(RAD_ONE, target.t)) > 0) {
    const ratio = edgeRatio(from, target.point, to, target.t);
    if (ratio === null) return null;
    const share = `\\dfrac{\\overline{${seg(from, target.point)}}}{\\overline{${seg(from, to)}}}`;
    return [`0<${share}=${radToTex(target.t)}<1,\\quad ${tex(target.point)}\\in[${seg(from, to)}]`, ratio];
  }
  return [];
}

/** The claims every lemma about the target ends with: where the point is. */
function placeClaims(frame: Frame, target: SimilarityTarget, q: Edge): SimilarityClaim[] {
  return [{ kind: 'on-line', point: target.point, line: frame.ends(q) }];
}

// ─────────────────────────────── a trace parallel to a segment ───────────────────────────────

function parallelTrace(frame: Frame, target: SimilarityTarget, how: Extract<PointHow, { kind: 'parallel' }>, q: Edge): Found | null {
  const reference = how.named;
  if (!reference) return null;
  const options = [
    threeSides(frame, target, how, reference, q),
    parallelogram(frame, target, how, reference, q),
    moved(frame, target, how, reference, q),
  ];
  // The least to accept wins; at equal weight, the earlier of the list.
  return options.reduce<Found | null>((best, next) => (next && (!best || next.weight < best.weight) ? next : best), null);
}

/** The title of a lemma about triangles `first ∼ second` with the ratio |k| of the first to the second. */
function triangleTitle(first: readonly Pt[], second: readonly Pt[], k: Rad, hourglass: boolean, shared = true): string {
  const ratio = radAbs(k);
  const one = pl(...first),
    two = pl(...second);
  if (radEq(ratio, RAD_ONE)) return tr('Равные треугольники {{0}} и {{1}}', [one, two]);
  // A midline is a side of the cut-off triangle's own angle: the two triangles must stand in one angle.
  if (shared && !hourglass && (radEq(ratio, HALF) || radEq(ratio, TWO))) {
    const small = radEq(ratio, HALF);
    return tr('Средняя линия {{0}} треугольника {{1}}', [small ? pl(first[1], first[2]) : pl(second[1], second[2]), small ? two : one]);
  }
  return hourglass ? tr('Подобные треугольники {{0}} и {{1}}', [one, two]) : tr('Подобие треугольников {{0}} и {{1}}', [one, two]);
}

interface Legs {
  p: Edge;
  q: Edge;
  o: number;
  o2: number;
  e1: Edge;
  e2: Edge;
  r1: Pt;
  r2: Pt;
  sV: Rad;
  sO: Rad;
  sA: Rad;
  sB: Rad;
  a: V3;
}

/** P1 and P3: the triangle the trace cuts off, and the triangle of its reference, with correspondingly parallel sides. */
function threeSides(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
): Found | null {
  const v = how.through;
  for (const { edge: p, s: sV } of edgesThrough(frame, v)) {
    const o = frame.common(p, q);
    if (o < 0 || sameEdge(p, q)) continue;
    const a = vSub(v.position, frame.at(o));
    if (vIsZero(a)) continue;
    const sO = o === p.a ? RAD_ZERO : RAD_ONE;
    // The reference stands in the angle at O itself first (Thales, midline, hourglass), then at another vertex.
    const order = [o, ...frame.ctx.vertices.map((_, index) => index).filter((index) => index !== o)];
    for (const o2 of order) {
      for (const [r1, r2] of [reference, [reference[1], reference[0]] as [Pt, Pt]]) {
        for (const e1 of frame.from(o2)) {
          if (!frame.unit(p, e1)) continue;
          const sA = frame.share(r1, e1.a, e1.b);
          if (sA === null) continue;
          for (const e2 of frame.from(o2)) {
            if (!frame.unit(q, e2) || sameEdge(e1, e2)) continue;
            const sB = frame.share(r2, e2.a, e2.b);
            if (sB === null) continue;
            const found = sidesFrom(frame, target, how, reference, { p, q, o, o2, e1, e2, r1, r2, sV, sO, sA, sB, a });
            if (found) return found;
          }
        }
      }
    }
  }
  return null;
}

function sidesFrom(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  legs: Legs,
): Found | null {
  const { p, q, o, o2, e1, e2, r1, r2, sV, sO, sA, sB, a } = legs;
  const w = target.point,
    v = how.through;
  const O = frame.vertex(o),
    O2 = frame.vertex(o2);
  const r1v = vSub(r1.position, O2.position),
    r2v = vSub(r2.position, O2.position);
  const k = ratioOf(a, r1v);
  if (k === null || radIsZero(k)) return null;
  // The other side of the angle: W − O = k·(R₂ − O′), which the exact position of W must bear out.
  const moveW = vScale(r2v, k);
  if (!vEq(vSub(w.position, O.position), moveW)) return null;
  const step = alongEdge(frame, q, moveW);
  if (step === null) return null;
  const sOq = o === q.a ? RAD_ZERO : RAD_ONE;
  const tDerived = radAdd(sOq, step);
  if (!radEq(tDerived, target.t)) return null;

  const abs = radAbs(k);
  const cV = radAbs(radSub(sV, sO)),
    cA = radAbs(sA),
    cB = radAbs(sB),
    cW = radAbs(step);
  const vertexProof = target.vertex === true;
  const W = vertexProof ? primed(w) : w;
  const same = o === o2;
  const OV = seg(O, v),
    O2R1 = seg(O2, r1),
    OW = seg(O, W),
    O2R2 = seg(O2, r2),
    VW = seg(v, W),
    R1R2 = seg(...named(reference));
  const pLine = frame.name(p),
    qLine = frame.name(q);
  const first = [O, v, W],
    second = [O2, r1, r2];
  const congruent = radEq(abs, RAD_ONE);
  const hourglass = radSign(k) < 0 && same;
  const claims: SimilarityClaim[] = [
    { kind: 'parallel', first: [v, w], second: reference },
    { kind: 'homothetic', first: [O, v, w], second: [O2, r1, r2], k },
    ...placeClaims(frame, target, q),
  ];
  const lines: string[] = [];
  if (vertexProof) lines.push(`${VW}\\parallel ${R1R2},\\quad ${tex(W)}\\in ${qLine}`);
  if (!same) {
    lines.push(`${OV}\\parallel ${O2R1},\\ ${OW}\\parallel ${O2R2}`);
    claims.push(
      { kind: 'parallel', first: [O, v], second: [O2, r1] },
      { kind: 'parallel', first: [O, w], second: [O2, r2] },
      { kind: 'unit', first: frame.ends(p), second: frame.ends(e1) },
      { kind: 'unit', first: frame.ends(q), second: frame.ends(e2) },
    );
  }
  if (!vertexProof) lines[same ? 'unshift' : 'push'](`${VW}\\parallel ${R1R2}`);
  lines.push(`\\triangle ${tri(first)}${congruent ? '=' : '\\sim'}\\triangle ${tri(second)}`);
  // The lengths. With whole edges for the reference the proportion is the value; otherwise each side is chained to the other triangle's.
  const whole = radEq(cB, RAD_ONE) && (radEq(cA, RAD_ONE) || radEq(cV, RAD_ONE)) && !congruent && !vertexProof;
  const units: string[] = [];
  if (!sameEdge(e2, q)) units.push(`${frame.name(e2)}=${qLine}`);
  if (!sameEdge(e1, p) && radEq(cA, RAD_ONE)) units.push(`${frame.name(e1)}=${pLine}`);
  if (whole) {
    lines.push(`\\dfrac{${OW}}{${O2R2}}=\\dfrac{${OV}}{${O2R1}}=${radToTex(abs)}${units.length ? `,\\ ${units.join(',\\ ')}` : ''}`);
  } else {
    // A whole edge is named the way the figure names it, so that `SA` and `AS` are not written as two segments.
    const leg1 = radEq(cA, RAD_ONE) ? frame.name(e1) : O2R1,
      leg2 = radEq(cB, RAD_ONE) ? frame.name(e2) : O2R2;
    lines.push(chain([OV, !radEq(cV, RAD_ONE) && times(cV, pLine), times(abs, leg1)]));
    const finish = vertexProof ? frame.name(q) : (!radEq(cW, RAD_ONE) || !sameEdge(e2, q)) && times(cW, qLine);
    lines.push(chain([OW, times(abs, leg2), finish]) + (vertexProof ? `\\ \\Rightarrow\\ ${tex(W)}=${tex(w)}` : ''));
  }
  const tail = vertexProof ? [] : closing(target);
  if (!tail) return null;
  lines.push(...tail);
  const reason = same ? '' : (frame.premise(p, e1)?.text ?? frame.premise(q, e2)?.text ?? '');
  const beyond = radSign(tDerived) < 0 ? target.edge[0] : radSign(radSub(tDerived, RAD_ONE)) > 0 ? target.edge[1] : null;
  let note: string;
  if (beyond && !same && !vertexProof) {
    const other = beyond === target.edge[0] ? target.edge[1] : target.edge[0];
    const scale = (from: Pt, to: Pt) => times(k, `\\overrightarrow{${seg(from, to)}}`);
    lines.unshift(`\\overrightarrow{${OV}}=${scale(O2, r1)},\\quad \\overrightarrow{${OW}}=${scale(O2, r2)}`);
    lines.splice(1, 0, `\\overrightarrow{${VW}}=${scale(r1, r2)},\\quad ${tex(beyond)}\\in[${seg(other, W)}]`);
    note = tr(
      'Прямые рёбер {{0}} и {{1}} параллельны соответственно {{2}} и {{3}}. На прямой {{1}} берём точку по второму векторному равенству. По разности векторов она лежит на следе через {{4}}, значит, это {{5}}. Знак и длина вектора помещают её за {{6}}.',
      [pl(...frame.ends(p)), pl(...frame.ends(q)), pl(...frame.ends(e1)), pl(...frame.ends(e2)), nm(v), nm(W), nm(beyond)],
    );
  } else if (!same && !vertexProof && !sameEdge(q, e2)) {
    if (!sameEdge(p, e1)) lines[0] = `${pLine}\\parallel ${frame.name(e1)},\\quad ${qLine}\\parallel ${frame.name(e2)}`;
    note = tr(
      'Переносим {{0}} в {{1}}, затем применяем гомотетию с центром {{1}} и коэффициентом {{2}}. Векторы {{3}} и {{4}} задают этот коэффициент. Образ {{5}} лежит на прямой {{6}}, параллельной ребру {{7}}, и на следе через {{8}}, параллельном {{9}}. Значит, образ {{5}} — точка {{10}}.',
      [
        nm(O2),
        nm(O),
        radToPlain(k),
        pl(O2, r1),
        pl(O, v),
        nm(r2),
        pl(...frame.ends(q)),
        pl(...frame.ends(e2)),
        nm(v),
        pl(...named(reference)),
        nm(W),
      ],
    );
  } else {
    note = sidesNote({ same, hourglass, congruent, k, vertexProof, reason, O, O2, v, W, r1, r2, first, second, w, reference });
  }
  return {
    kind: same ? 'thales' : 'sides',
    weight: same ? 0 : 1,
    t: tDerived,
    title: vertexProof ? '' : triangleTitle(first, second, k, hourglass, same),
    lines,
    ...(!same && tail.length === 2 ? { placementLines: lines.slice(0, -1) } : {}),
    note,
    claims,
    cues: cuesOf(first, second),
    introduces: null,
  };
}

interface NoteInput {
  same: boolean;
  hourglass: boolean;
  congruent: boolean;
  k: Rad;
  vertexProof: boolean;
  reason: string;
  O: Pt;
  O2: Pt;
  v: Pt;
  W: Pt;
  r1: Pt;
  r2: Pt;
  first: readonly Pt[];
  second: readonly Pt[];
  w: Pt;
  reference: [Pt, Pt];
}

function sidesNote(n: NoteInput): string {
  const { O, O2, v, W, r1, r2 } = n;
  const trace = `${pl(v, W)} ∥ ${pl(...named(n.reference))}`;
  let text: string;
  if (n.same) {
    const proportion = `${pl(O, W)} : ${pl(O2, r2)} = ${pl(O, v)} : ${pl(O2, r1)}`;
    if (n.hourglass) {
      text = n.congruent
        ? tr(
            '{{0}} — так проведён след, поэтому накрест лежащие углы при параллельных прямых равны, вертикальные углы при {{1}} тоже, а {{2}} = {{3}}: треугольники {{4}} и {{5}} равны по стороне и двум прилежащим углам.',
            [trace, nm(O), pl(O, v), pl(O2, r1), pl(...n.first), pl(...n.second)],
          )
        : tr('{{0}} — так проведён след, поэтому треугольники {{1}} и {{2}} подобны по двум углам (углы при {{3}} вертикальные): {{4}}.', [
            trace,
            pl(...n.first),
            pl(...n.second),
            nm(O),
            proportion,
          ]);
    } else {
      text = tr('{{0}} — так проведён след, поэтому прямая {{1}} отсекает от сторон угла {{2}} пропорциональные отрезки: {{3}}.', [
        trace,
        pl(v, W),
        nm(O),
        proportion,
      ]);
    }
  } else {
    const side = radSign(n.k) > 0 ? tr('сонаправленными') : tr('противоположно направленными');
    const parallels = (reason: string) =>
      tr('{{0}} ∥ {{1}} и {{2}} ∥ {{3}}{{4}}; {{5}} — так проведён след.', [
        pl(O, v),
        pl(O2, r1),
        pl(O, W),
        pl(O2, r2),
        reason ? ` — ${reason}` : '',
        trace,
      ]);
    const finish = (reason: string): string =>
      n.congruent
        ? tr(
            '{{0}} Углы с {{1}} сторонами равны, а {{2}} = {{3}}, поэтому треугольники {{4}} и {{5}} равны по стороне и прилежащим углам.',
            [parallels(reason), side, pl(O, v), pl(O2, r1), pl(...n.first), pl(...n.second)],
          )
        : tr(
            '{{0}} Углы с {{1}} сторонами равны, поэтому треугольники {{2}} и {{3}} подобны по двум углам: {{4}} : {{5}} = {{6}} : {{7}}.',
            [parallels(reason), side, pl(...n.first), pl(...n.second), pl(O, W), pl(O2, r2), pl(O, v), pl(O2, r1)],
          );
    text = fitNote(finish(n.reason), finish(''));
  }
  return n.vertexProof ? vertexNote(text, n) : text;
}

function vertexNote(text: string, n: NoteInput): string {
  const { O, v, W, w, reference } = n;
  const prefix = tr('Пусть прямая через {{0}}, параллельная {{1}}, пересекает прямую {{2}} в точке {{3}}. ', [
    nm(v),
    pl(...named(reference)),
    pl(O, w),
    nm(W),
  ]);
  const suffix = tr(' {{0}} = {{1}}, и {{2}} лежит на луче {{3}}, значит, {{2}} — вершина {{4}}.', [
    pl(O, W),
    pl(O, w),
    nm(W),
    pl(O, w),
    nm(w),
  ]);
  return fitNote(prefix + text + suffix, text + suffix, text);
}

/** P2: p ∥ q and the reference joins a point of p to a point of q, so the trace, the reference and the two edges close a parallelogram. */
function parallelogram(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
): Found | null {
  const v = how.through,
    w = target.point;
  for (const { edge: p, s: sV } of edgesThrough(frame, v)) {
    if (sameEdge(p, q) || !frame.unit(p, q) || frame.common(p, q) >= 0) continue;
    for (const [r1, r2] of [reference, [reference[1], reference[0]] as [Pt, Pt]]) {
      const sA = frame.share(r1, p.a, p.b);
      const sB = frame.share(r2, q.a, q.b);
      if (sA === null || sB === null) continue;
      // V W R₂ R₁ is a parallelogram: W − R₂ = V − R₁.
      if (!vEq(vSub(w.position, r2.position), vSub(v.position, r1.position))) continue;
      const pq = ratioOf(frame.vector(p), frame.vector(q));
      if (pq === null) continue;
      const tDerived = radAdd(sB, radMul(pq, radSub(sV, sA)));
      if (!radEq(tDerived, target.t)) continue;
      return parallelogramFound(frame, target, how, reference, q, { p, r1, r2, sV, sA, sB, tDerived });
    }
  }
  return null;
}

function parallelogramFound(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
  f: { p: Edge; r1: Pt; r2: Pt; sV: Rad; sA: Rad; sB: Rad; tDerived: Rad },
): Found | null {
  const { p, r1, r2, sV, sA, tDerived } = f;
  const v = how.through,
    w = target.point;
  const vertexProof = target.vertex === true;
  const W = vertexProof ? primed(w) : w;
  const c = radAbs(radSub(sV, sA));
  const corners = [r1, r2, W, v];
  const claims: SimilarityClaim[] = [
    { kind: 'parallel', first: [v, w], second: reference },
    { kind: 'parallel', first: [r1, v], second: [r2, w] },
    { kind: 'unit', first: frame.ends(p), second: frame.ends(q) },
    { kind: 'equal', first: [r2, w], second: [r1, v] },
    ...placeClaims(frame, target, q),
  ];
  const lines: string[] = [];
  if (vertexProof) lines.push(`${seg(v, W)}\\parallel ${seg(...named(reference))},\\quad ${tex(W)}\\in ${frame.name(q)}`);
  lines.push(`${vertexProof ? '' : `${seg(v, W)}\\parallel ${seg(...named(reference))},\\ `}${seg(r1, v)}\\parallel ${seg(r2, W)}`);
  const length = chain([seg(r2, W), seg(r1, v), !radEq(c, RAD_ONE) && times(c, frame.name(p)), !sameEdge(p, q) && times(c, frame.name(q))]);
  lines.push(vertexProof ? `${length}\\ \\Rightarrow\\ ${tex(W)}=${tex(w)}` : length);
  if (!vertexProof) {
    const tail = closing(target);
    if (!tail) return null;
    lines.push(...tail);
  }
  const reason = frame.premise(p, q)?.text ?? '';
  const trace = `${pl(v, W)} ∥ ${pl(...named(reference))}`;
  const body = (why: string) =>
    tr('{{0}} — так проведён след, {{1}} ∥ {{2}}{{3}}: {{4}} — параллелограмм, его противоположные стороны равны, {{5}} = {{6}}.', [
      trace,
      pl(r1, v),
      pl(r2, W),
      why ? ` — ${why}` : '',
      pl(...corners),
      pl(r2, W),
      pl(r1, v),
    ]);
  const text = fitNote(body(reason), body(''));
  const note = vertexProof
    ? fitNote(
        tr('Пусть прямая через {{0}}, параллельная {{1}}, пересекает прямую {{2}} в точке {{3}}. ', [
          nm(v),
          pl(...named(reference)),
          pl(...frame.ends(q)),
          nm(W),
        ]) +
          text +
          tr(' {{0}} — вершина {{1}}.', [nm(W), nm(w)]),
        text,
      )
    : text;
  return {
    kind: 'parallelogram',
    weight: 0.5,
    t: tDerived,
    title: tr('Параллелограмм {{0}}', [pl(...corners)]),
    lines,
    note,
    claims,
    cues: cuesOf(corners, []),
    introduces: null,
  };
}

/**
 * P4: p ∥ q and the reference leaves their plane. The edge from the reference's end A to the vertex D
 * on the line m of the other end B, parallel to q, is carried by a parallelogram on an edge s that joins p to q:
 * the trace through V meets q at T with VT ∥ s, and the triangle TVW is the triangle DAB moved.
 */
function moved(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
): Found | null {
  const v = how.through;
  for (const { edge: p, s: sV } of edgesThrough(frame, v)) {
    if (sameEdge(p, q) || !frame.unit(p, q) || frame.common(p, q) >= 0) continue;
    for (const [a, b] of [reference, [reference[1], reference[0]] as [Pt, Pt]]) {
      const ia = frame.indexOf(a);
      if (ia < 0) continue;
      for (const e of frame.from(ia)) {
        const d = e.b;
        for (const m of frame.from(d)) {
          if (!frame.unit(q, m) || sameEdge(m, e)) continue;
          const sB = frame.share(b, m.a, m.b);
          if (sB === null) continue;
          const found = movedFrom(frame, target, how, reference, q, { p, sV, a, b, d, m, sB });
          if (found) return found;
        }
      }
    }
  }
  return null;
}

function movedFrom(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
  f: { p: Edge; sV: Rad; a: Pt; b: Pt; d: number; m: Edge; sB: Rad },
): Found | null {
  const { p, a, b, d } = f;
  const v = how.through,
    w = target.point;
  const D = frame.vertex(d);
  const shift = vSub(D.position, a.position);
  // An edge s from the line of p to the line of q that carries the parallel: S_q − S_p = D − A.
  for (const sp of [p.a, p.b]) {
    for (const sq of [q.a, q.b]) {
      if (!vEq(vSub(frame.at(sq), frame.at(sp)), shift) || !frame.edges.some((edge) => sameEdge(edge, { a: sp, b: sq }))) continue;
      const T: Pt = { id: `trace-T-${target.point.id}`, name: 'T', position: vAdd(v.position, shift) };
      // T on q: S_q + (V − S_p).
      const sT = radAdd(sq === q.a ? RAD_ZERO : RAD_ONE, alongEdge(frame, q, vSub(v.position, frame.at(sp))) ?? RAD_ZERO);
      if (!vEq(T.position, vAdd(frame.at(q.a), vScale(frame.vector(q), sT)))) continue;
      const tw = vSub(b.position, D.position);
      if (!vEq(vSub(w.position, T.position), tw)) continue;
      const along = alongEdge(frame, q, tw);
      const first = alongEdge(frame, q, shift);
      void first;
      const step = alongEdge(frame, q, vSub(v.position, frame.at(sp)));
      if (along === null || step === null) continue;
      const tDerived = radAdd(sT, along);
      if (!radEq(tDerived, target.t)) continue;
      // The sum along q is written only when the two stretches run the same way.
      if (radSign(step) * radSign(along) < 0 && !radIsZero(step) && !radIsZero(along)) continue;
      return movedFound(frame, target, how, reference, q, { ...f, sp, sq, T, sT, tDerived, along, step });
    }
  }
  return null;
}

function movedFound(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'parallel' }>,
  reference: [Pt, Pt],
  q: Edge,
  f: {
    p: Edge;
    sV: Rad;
    a: Pt;
    b: Pt;
    d: number;
    m: Edge;
    sB: Rad;
    sp: number;
    sq: number;
    T: Pt;
    sT: Rad;
    tDerived: Rad;
    along: Rad;
    step: Rad;
  },
): Found | null {
  const { p, a, b, d, m, sp, sq, T, tDerived, along, step } = f;
  const v = how.through,
    w = target.point;
  const D = frame.vertex(d),
    Sp = frame.vertex(sp),
    Sq = frame.vertex(sq);
  const vertexProof = target.vertex === true;
  const W = vertexProof ? primed(w) : w;
  const s = { a: sp, b: sq };
  const cT = radAbs(step),
    cB = radAbs(f.sB);
  const claims: SimilarityClaim[] = [
    { kind: 'on-line', point: T, line: frame.ends(q) },
    { kind: 'parallel', first: [v, T], second: [Sp, Sq] },
    { kind: 'parallel', first: [Sp, v], second: [Sq, T] },
    { kind: 'unit', first: frame.ends(p), second: frame.ends(q) },
    { kind: 'equal', first: [Sq, T], second: [Sp, v] },
    { kind: 'parallel', first: [T, v], second: [D, a] },
    { kind: 'parallel', first: [T, w], second: [D, b] },
    { kind: 'parallel', first: [v, w], second: reference },
    { kind: 'homothetic', first: [T, v, w], second: [D, a, b], k: RAD_ONE },
    { kind: 'unit', first: frame.ends(m), second: frame.ends(q) },
    ...placeClaims(frame, target, q),
  ];
  const lines: string[] = [];
  if (vertexProof) lines.push(`${seg(v, W)}\\parallel ${seg(...named(reference))},\\quad ${tex(W)}\\in ${frame.name(q)}`);
  lines.push(`${seg(v, T)}\\parallel ${frame.name(s)},\\ ${tex(T)}\\in ${frame.name(q)}`);
  lines.push(`${seg(Sq, T)}=${seg(Sp, v)}`);
  lines.push(
    `${seg(T, v)}\\parallel ${seg(D, a)},\\ ${seg(T, W)}\\parallel ${seg(D, b)}${vertexProof ? '' : `,\\ ${seg(v, W)}\\parallel ${seg(...named(reference))}`}`,
  );
  lines.push(`\\triangle ${tri([T, v, W])}=\\triangle ${tri([D, a, b])}`);
  const cut = radEq(cB, RAD_ONE) ? frame.name(m) : times(cB, frame.name(m));
  const total = radAbs(radAdd(radAbs(step), radAbs(along)));
  lines.push(
    chain([
      seg(Sq, W),
      `${seg(Sq, T)}+${seg(T, W)}`,
      `${seg(Sp, v)}+${seg(D, b)}`,
      `${times(cT, frame.name(p))}+${cut}`,
      !radEq(total, RAD_ONE) && times(total, frame.name(q)),
    ]) + (vertexProof ? `\\ \\Rightarrow\\ ${tex(W)}=${tex(w)}` : ''),
  );
  if (!vertexProof) {
    const tail = closing(target);
    if (!tail) return null;
    lines.push(...tail);
  }
  const note = tr(
    'В параллелограмме {{0}} вектор {{1}} равен вектору ребра {{2}}, совпадающему с вектором ребра {{3}}. Поэтому перенос из {{4}} в {{5}} переводит {{6}} в {{7}}, а {{8}} — в точку пересечения проведённых параллелей, то есть в {{9}}.',
    [pl(Sq, Sp, v, T), pl(v, T), pl(Sp, Sq), pl(a, D), nm(a), nm(v), nm(D), nm(T), nm(b), nm(W)],
  );
  return {
    kind: 'moved',
    weight: 3,
    t: tDerived,
    title: tr('Равные треугольники {{0}} и {{1}}', [pl(T, v, W), pl(D, a, b)]),
    lines,
    note,
    claims,
    cues: cuesOf([T, v, W], [D, a, b]),
    introduces: T,
  };
}

// ─────────────────────────────── a trace through two known points ───────────────────────────────

function joinTrace(frame: Frame, target: SimilarityTarget, how: Extract<PointHow, { kind: 'join' }>, q: Edge): Found | null {
  return hourglass(frame, target, how, q) ?? apex(frame, target, how, q);
}

/** J1: the through-points lie on parallel edges p₁, p₂ and the edge of W joins their ends: similar triangles at W. */
function hourglass(frame: Frame, target: SimilarityTarget, how: Extract<PointHow, { kind: 'join' }>, q: Edge): Found | null {
  if (target.vertex) return null;
  const [v1, v2] = how.through;
  for (const { edge: p1, s: s1 } of edgesThrough(frame, v1)) {
    for (const { edge: p2, s: s2 } of edgesThrough(frame, v2)) {
      if (sameEdge(p1, p2) || !frame.unit(p1, p2) || frame.common(p1, p2) >= 0) continue;
      for (const end1 of [p1.a, p1.b]) {
        for (const end2 of [p2.a, p2.b]) {
          if (!sameEdge({ a: end1, b: end2 }, q)) continue;
          const S1 = frame.vertex(end1),
            S2 = frame.vertex(end2);
          const u1 = vSub(v1.position, S1.position),
            u2 = vSub(v2.position, S2.position);
          if (vIsZero(u1) || vIsZero(u2)) continue;
          const alpha = ratioOf(u1, frame.vector(p1)),
            beta = ratioOf(u2, frame.vector(p1));
          // Opposite displacements put the two through-points on opposite sides of S₁S₂.
          if (alpha === null || beta === null || radSign(alpha) === radSign(beta)) continue;
          const denominator = radSub(alpha, beta);
          const lambda = radDiv(alpha, denominator);
          if (lambda === null) continue;
          // W = S₁ + λ(S₂ − S₁), from the lemma alone.
          const tFrom1 = lambda;
          const tDerived = end1 === q.a ? tFrom1 : radSub(RAD_ONE, tFrom1);
          if (!radEq(tDerived, target.t)) continue;
          return hourglassFound(frame, target, how, { p1, p2, s1, s2, end1, end2, S1, S2, tDerived });
        }
      }
    }
  }
  return null;
}

function hourglassFound(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'join' }>,
  f: { p1: Edge; p2: Edge; s1: Rad; s2: Rad; end1: number; end2: number; S1: Pt; S2: Pt; tDerived: Rad },
): Found | null {
  const { p1, p2, s1, s2, S1, S2, tDerived } = f;
  const [v1, v2] = how.through,
    w = target.point;
  const c1 = radAbs(radSub(s1, f.end1 === p1.a ? RAD_ZERO : RAD_ONE)),
    c2 = radAbs(radSub(s2, f.end2 === p2.a ? RAD_ZERO : RAD_ONE));
  const ratio = radDiv(c1, c2);
  if (ratio === null) return null;
  const congruent = radEq(c1, c2);
  const first: [Pt, Pt, Pt] = [w, S1, v1],
    second: [Pt, Pt, Pt] = [w, S2, v2];
  const claims: SimilarityClaim[] = [
    { kind: 'unit', first: frame.ends(p1), second: frame.ends(p2) },
    { kind: 'inside-segment', point: w, ends: [S1, S2] },
    { kind: 'inside-segment', point: w, ends: [v1, v2] },
    { kind: 'homothetic', first, second, k: radNeg(ratio) },
  ];
  const lines = [
    `\\overrightarrow{${seg(S1, v1)}}\\uparrow\\downarrow\\overrightarrow{${seg(S2, v2)}}`,
    `${tex(w)}\\in[${seg(S1, S2)}]\\cap[${seg(v1, v2)}]`,
    congruent
      ? chain([seg(S1, v1), !radEq(c1, RAD_ONE) && times(c1, frame.name(p1)), seg(S2, v2)])
      : `${chain([seg(S1, v1), times(c1, frame.name(p1))])},\\ ${chain([seg(S2, v2), times(c2, frame.name(p2))])},\\ ${frame.name(p1)}=${frame.name(p2)}`,
    `\\triangle ${tri(first)}${congruent ? '=' : '\\sim'}\\triangle ${tri(second)}`,
    ...(congruent ? [] : [`\\dfrac{${seg(S1, w)}}{${seg(w, S2)}}=\\dfrac{${seg(S1, v1)}}{${seg(S2, v2)}}=${radToTex(ratio)}`]),
  ];
  // State the edge ratio in its own order if the comparison above did not show it.
  if (congruent || target.edge[0].id !== S1.id) {
    const edgePlacement = edgeRatio(target.edge[0], w, target.edge[1], tDerived);
    if (!edgePlacement) return null;
    lines.push(edgePlacement);
  }
  const crossing = tr(
    'Отрезки {{0}} и {{1}} направлены противоположно вдоль параллельных прямых. Поэтому {{2}} пересекает {{3}} внутри обоих отрезков.',
    [pl(S1, v1), pl(S2, v2), pl(v1, v2), pl(S1, S2)],
  );
  const angles = congruent
    ? tr('Вертикальные углы при {{0}} и углы при параллельных прямых равны. Треугольники равны по стороне и двум прилежащим углам.', [
        nm(w),
      ])
    : tr('Вертикальные углы при {{0}} и углы при параллельных прямых равны. Треугольники подобны по двум углам.', [nm(w)]);
  return {
    kind: 'hourglass',
    weight: 2,
    t: tDerived,
    title: triangleTitle(first, second, ratio, true),
    lines,
    note: crossing + ' ' + angles,
    claims,
    cues: cuesOf(first, second),
    introduces: null,
  };
}

/**
 * J2: one through-point Z lies on an edge s that joins a vertex S_p of the edge p ∋ V to a vertex S_q of the edge q ∋ W, p ∥ q:
 * the trace through Z and V cuts proportional segments off the sides of the angle at Z.
 */
function apex(frame: Frame, target: SimilarityTarget, how: Extract<PointHow, { kind: 'join' }>, q: Edge): Found | null {
  const w = target.point;
  // Every apex that works; the one with the least to argue wins: equal triangles, then an apex between the parallels.
  const candidates: { weight: number; found: Found }[] = [];
  for (const [z, vo] of [
    [how.through[0], how.through[1]],
    [how.through[1], how.through[0]],
  ] as [Pt, Pt][]) {
    for (const { edge: s0, s: sZ0 } of edgesThrough(frame, z)) {
      for (const s of [s0, reversed(s0)]) {
        // s runs from S_p to S_q.
        const sq = s.b,
          sp = s.a;
        if (!(q.a === sq || q.b === sq)) continue;
        const sZ = s === s0 ? sZ0 : radSub(RAD_ONE, sZ0);
        for (const { edge: p, s: sV } of edgesThrough(frame, vo)) {
          if (frame.common(p, s) !== sp || sameEdge(p, s) || sameEdge(q, s) || !frame.unit(p, q) || sameEdge(p, q)) continue;
          const Z = z,
            Sp = frame.vertex(sp),
            Sq = frame.vertex(sq);
          const zp = vSub(Sp.position, Z.position),
            zq = vSub(Sq.position, Z.position);
          if (vIsZero(zp) || vIsZero(zq)) continue;
          const mu = ratioOf(zq, zp);
          if (mu === null || radIsZero(mu)) continue;
          const vp = vSub(vo.position, Sp.position);
          if (vIsZero(vp)) continue;
          const movedW = vScale(vp, mu);
          if (!vEq(vSub(w.position, Sq.position), movedW)) continue;
          const step = alongEdge(frame, q, movedW);
          if (step === null) continue;
          const tDerived = radAdd(sq === q.a ? RAD_ZERO : RAD_ONE, step);
          if (!radEq(tDerived, target.t)) continue;
          const found = apexFound(frame, target, how, q, { z, vo, s, p, sZ, sV, sp, sq, mu, tDerived, step });
          if (found) candidates.push({ weight: found.weight, found });
        }
      }
    }
  }
  return (
    candidates.reduce<{ weight: number; found: Found } | null>((best, next) => (!best || next.weight < best.weight ? next : best), null)
      ?.found ?? null
  );
}

function apexFound(
  frame: Frame,
  target: SimilarityTarget,
  how: Extract<PointHow, { kind: 'join' }>,
  q: Edge,
  f: { z: Pt; vo: Pt; s: Edge; p: Edge; sZ: Rad; sV: Rad; sp: number; sq: number; mu: Rad; tDerived: Rad; step: Rad },
): Found | null {
  const { z, vo, s, p, sZ, sV, sp, sq, mu, tDerived } = f;
  const w = target.point;
  const vertexProof = target.vertex === true;
  const W = vertexProof ? primed(w) : w;
  const Sp = frame.vertex(sp),
    Sq = frame.vertex(sq);
  const abs = radAbs(mu);
  const congruent = radEq(abs, RAD_ONE);
  const hourglass = radSign(mu) < 0;
  const first = [z, Sp, vo],
    second = [z, Sq, W];
  const cV = radAbs(radSub(sV, sp === p.a ? RAD_ZERO : RAD_ONE));
  const claims: SimilarityClaim[] = [
    { kind: 'parallel', first: [Sp, vo], second: [Sq, w] },
    { kind: 'unit', first: frame.ends(p), second: frame.ends(q) },
    { kind: 'homothetic', first: [z, Sq, w], second: [z, Sp, vo], k: mu },
    ...placeClaims(frame, target, q),
  ];
  const lines: string[] = [];
  if (vertexProof) lines.push(`${seg(...how.through)}\\cap \\overleftrightarrow{${frame.name(q)}}=${tex(W)}`);
  lines.push(`${seg(Sp, vo)}\\parallel ${seg(Sq, W)}`);
  lines.push(`\\triangle ${tri(first)}${congruent ? '=' : '\\sim'}\\triangle ${tri(second)}`);
  // ZS_q against ZS_p along s: a sum when Z lies outside the segment S_pS_q, the shares of Z otherwise.
  const cs = frame.name(s);
  if (!congruent) {
    const zp = radAbs(sZ),
      zq = radAbs(radSub(RAD_ONE, sZ));
    const outside = !(radSign(sZ) > 0 && radSign(radSub(RAD_ONE, sZ)) > 0);
    if (outside) {
      const farther = radSign(radSub(abs, RAD_ONE)) > 0 ? [seg(z, Sq), seg(z, Sp), seg(Sp, Sq)] : [seg(z, Sp), seg(z, Sq), seg(Sq, Sp)];
      lines.push(
        chain([
          farther[0],
          `${farther[1]}+${farther[2]}`,
          times(
            radSign(radSub(abs, RAD_ONE)) > 0 ? abs : (radDiv(RAD_ONE, abs) ?? RAD_ONE),
            radSign(radSub(abs, RAD_ONE)) > 0 ? seg(z, Sp) : seg(z, Sq),
          ),
        ]),
      );
    } else {
      lines.push(`${seg(z, Sp)}=${times(zp, cs)},\\ ${seg(z, Sq)}=${times(zq, cs)}`);
    }
  }
  const resultTex = chain([
    seg(Sq, W),
    times(abs, seg(Sp, vo)),
    !radEq(cV, RAD_ONE) || congruent
      ? radEq(cV, RAD_ONE) && congruent
        ? false
        : times(radMul(abs, cV), frame.name(q))
      : times(abs, frame.name(p)),
  ]);
  const otherP = frame.vertex(sp === p.a ? p.b : p.a);
  const pShare = sp === p.a ? sV : radSub(RAD_ONE, sV);
  const orientation = vertexProof ? ratioOf(vSub(otherP.position, Sp.position), vSub(w.position, Sq.position)) : null;
  const directedHit =
    orientation !== null && radEq(radAbs(orientation), RAD_ONE) && radEq(radMul(radMul(mu, pShare), orientation), RAD_ONE);
  if (directedHit && orientation !== null) {
    const vector = (a: Pt, b: Pt) => `\\overrightarrow{${seg(a, b)}}`;
    const source = times(pShare, vector(Sp, otherP));
    lines.push(
      `${vector(Sp, vo)}=${source},\\quad ${vector(Sp, otherP)}=${times(orientation, vector(Sq, w))}`,
      `${chain([vector(Sq, W), times(mu, vector(Sp, vo)), vector(Sq, w)])}\\ \\Rightarrow\\ ${tex(W)}=${tex(w)}`,
    );
  } else if (vertexProof) lines.push(`${chain([seg(Sq, W), times(abs, seg(Sp, vo)), frame.name(q)])}\\ \\Rightarrow\\ ${tex(W)}=${tex(w)}`);
  else {
    lines.push(chain([seg(Sq, W), times(abs, seg(Sp, vo)), !radEq(radMul(abs, cV), RAD_ONE) && times(radMul(abs, cV), frame.name(q))]));
    void resultTex;
    const tail = closing(target);
    if (!tail) return null;
    lines.push(...tail);
  }
  const trace = `${pl(z, vo)}`;
  const proportion = `${pl(Sq, W)} : ${pl(Sp, vo)} = ${pl(z, Sq)} : ${pl(z, Sp)}`;
  const reason = frame.premise(p, q)?.text ?? '';
  const body = (why: string): string =>
    congruent
      ? hourglass
        ? tr(
            '{{0}} ∥ {{1}}{{2}}, углы при {{3}} вертикальные, {{4}} = {{5}}: треугольники {{6}} и {{7}} равны по стороне и двум прилежащим углам.',
            [pl(Sp, vo), pl(Sq, W), why ? ` — ${why}` : '', nm(z), pl(z, Sp), pl(z, Sq), pl(...first), pl(...second)],
          )
        : tr('{{0}} ∥ {{1}}{{2}}, угол при {{3}} общий, {{4}} = {{5}}: треугольники {{6}} и {{7}} равны.', [
            pl(Sp, vo),
            pl(Sq, W),
            why ? ` — ${why}` : '',
            nm(z),
            pl(z, Sp),
            pl(z, Sq),
            pl(...first),
            pl(...second),
          ])
      : hourglass
        ? tr('{{0}} ∥ {{1}}{{2}}, поэтому треугольники {{3}} и {{4}} подобны по двум углам (углы при {{5}} вертикальные): {{6}}.', [
            pl(Sp, vo),
            pl(Sq, W),
            why ? ` — ${why}` : '',
            pl(...first),
            pl(...second),
            nm(z),
            proportion,
          ])
        : tr('{{0}} ∥ {{1}}{{2}}, поэтому прямая {{1}} отсекает от сторон угла {{3}} пропорциональные отрезки: {{4}}.', [
            pl(Sp, vo),
            pl(Sq, W),
            why ? ` — ${why}` : '',
            nm(z),
            proportion,
          ]);
  const text = fitNote(body(reason), body(''));
  const note = directedHit
    ? tr(
        'Гомотетия с центром {{0}} и коэффициентом {{1}} переводит {{2}} в {{3}}, а прямую {{4}} — в параллельную ей прямую {{5}}. Поэтому {{6}} переходит в точку пересечения {{7}}. Направленное равенство даёт {{7}} = {{8}}.',
        [nm(z), radToPlain(mu), nm(Sp), nm(Sq), pl(Sp, vo), pl(...frame.ends(q)), nm(vo), nm(W), nm(w)],
      )
    : vertexProof
      ? fitNote(
          tr('Пусть прямая {{0}} пересекает прямую {{1}} в точке {{2}}. ', [trace, pl(...frame.ends(q)), nm(W)]) +
            text +
            tr(' {{0}} = {{1}}, и {{2}} лежит на луче {{3}}, значит, {{2}} — вершина {{4}}.', [
              pl(Sq, W),
              pl(Sq, w),
              nm(W),
              pl(Sq, w),
              nm(w),
            ]),
          text,
        )
      : text;
  return {
    kind: 'apex',
    weight: (congruent ? 1 : 2) + (hourglass || (radSign(radSub(RAD_ONE, sZ)) > 0 && radSign(sZ) > 0) ? 0 : 0.5),
    t: tDerived,
    title: triangleTitle(first, second, mu, hourglass),
    lines,
    note,
    claims,
    cues: cuesOf(first, second),
    introduces: null,
  };
}

/** The place of the target's point derived from the trace that built it, as one step, or null when no lemma of the list applies. */
export function placeByTrace(ctx: SimilarityContext, target: SimilarityTarget, id: string): TraceSimilarity | null {
  const frame = new Frame(ctx);
  const q = targetEdge(frame, target);
  if (!q) return null;
  const via = (edge: Edge, ends: [Pt, Pt], t: Rad): Found | null => {
    const asked: SimilarityTarget = { ...target, edge: ends, t };
    return target.how.kind === 'parallel' ? parallelTrace(frame, asked, target.how, edge) : joinTrace(frame, asked, target.how, edge);
  };
  let found = via(q, target.edge, target.t);
  // A vertex lies on every edge at it; the trace may be argued on whichever edge is the shortest to argue.
  if (target.vertex) {
    const here = frame.indexOf(target.point);
    for (const alternative of frame.from(here)) {
      if (sameEdge(alternative, q)) continue;
      // The ends in the edge's own order: the lemmas count the share from `alternative.a`.
      const ends: [Pt, Pt] = [frame.vertex(alternative.a), frame.vertex(alternative.b)];
      const t = vEq(ends[0].position, target.point.position) ? RAD_ZERO : RAD_ONE;
      const other = via(alternative, ends, t);
      if (other && (!found || other.weight < found.weight)) found = other;
    }
  }
  if (!found) return null;
  for (const claim of found.claims) if (claimFailure(claim) !== null) return null;
  const title = target.vertex
    ? tr('След {{0}} проходит через вершину {{1}}', [
        pl(...(target.how.kind === 'parallel' ? [target.how.through, target.point] : target.how.through)),
        nm(target.point),
      ])
    : found.title;
  const step: SolutionStep = {
    id,
    title,
    lines: found.lines,
    note: found.note,
    cues: [...found.cues, { kind: 'point', at: target.point.position, label: displayName(target.point.name), color: 'result' }],
    ...(found.introduces ? { defines: displayName(found.introduces.name) } : {}),
  };
  const homothety = found.claims.find((claim): claim is Extract<SimilarityClaim, { kind: 'homothetic' }> => claim.kind === 'homothetic');
  const similar =
    homothety && !target.vertex
      ? {
          first: homothety.first,
          second: homothety.second,
          k: radAbs(homothety.k),
          triangles: [pl(...homothety.first), pl(...homothety.second)] as [string, string],
          shared: vEq(homothety.first[0].position, homothety.second[0].position),
        }
      : null;
  return {
    kind: found.kind,
    step,
    t: found.t,
    placementLines: found.placementLines,
    claims: found.claims,
    shape: ['lemma'],
    introduces: found.introduces,
    reads: frame.reads,
    similar,
  };
}
