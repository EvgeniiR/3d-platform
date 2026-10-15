import { tr } from '../i18n/messages';
/**
 * School proofs of the parallelism and skewness claims (M3): the criteria of the textbook,
 * argued from the figure's definition and the points the condition defines.
 *
 * The four claims are proved the way a lesson proves them. Two lines are parallel by a chain of
 * parallels, each with its own reason; a line is parallel to a plane by the criterion of §7 — it
 * is parallel to a line of the plane and does not lie in it (the plane through both lines is a
 * secant plane, and its trace is that line); two planes are parallel by the criterion of §9 — two
 * intersecting lines of one are parallel to two lines of the other, and the planes are distinct;
 * two lines are skew by the criterion of skew lines — one lies in a plane the other crosses at a
 * point off the first.
 *
 * Every fact the argument uses has a school reason, and the reasons are a closed list:
 *
 * - a parallel the figure states by definition (`parallelSegmentsReason`); equal and parallel
 *   segments of one direction (the edges of a box, the lateral edges of a prism, the opposite
 *   sides of a square or a regular hexagon);
 * - a parallelogram from one pair of equal, parallel, equally directed sides, and the segments
 *   cut from two such sides in one ratio;
 * - the midline of a triangle and the converse of the theorem on proportional segments
 *   (`SchoolProof.similarityOf`);
 * - the theorem on three parallel lines, through at most one intermediate line;
 * - a point lies in a plane by `SchoolProof.planeMembership`, or as a point of the face the plane
 *   is; a point lies off a plane or off a line by a short list of lemmas (a vertex off a face; a
 *   line that leaves the plane meets it once; two distinct planes meet along one line; three
 *   vertices of a face are not collinear; parallel lines share no point; the bases of a prism
 *   are parallel by definition).
 *
 * Coordinates choose the candidates — which line of the plane is parallel, which point lies off
 * it — and every fact is confirmed exactly before it is asserted; they are never a reason
 * (D-091). Every search is bounded: the candidates are the points the school proof already
 * knows, the chains and the lemmas have a fixed depth. When nothing is found the method refuses
 * and names the coordinate argument, rather than print a plausible proof with a gap.
 *
 * The facts each proof asserts are returned beside it (`ProofFact`), so a test can check every
 * one of them exactly.
 */

import { planeFromPoints } from '../geometry/section';
import { convexHullFaces } from '../geometry/hull';
import { displayName, radToTex } from '../math/format';
import { type Rad, radAbs, radEq, radFromRat, radIsZero, radSign, radSub, radToNumber, RAD_ONE } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vCross, vDot, vEq, vIsZero, vParallel, vSub } from '../math/vec3';
import { parallelFaceIndices, parallelFacesReason, parallelSegmentsPremise, type FigureReading } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import { nameLabel } from './helpers';
import { otherMethodsTail } from './methodSupport';
import { cheapest } from './schoolChoose';
import { SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { standardSections } from './standardSections';
import type { Cue, Pt, Solution, SolutionStep, SolveInput } from './types';

/** A fact a school proof asserts, in terms a test can check exactly. */
export type ProofFact =
  /** The lines AB and CD are parallel: one direction, and not one line. */
  | { kind: 'parallel'; a: Pt; b: Pt; c: Pt; d: Pt }
  /** The segments AB and CD are equal, parallel and equally directed: B − A = D − C. */
  | { kind: 'translation'; a: Pt; b: Pt; c: Pt; d: Pt }
  | { kind: 'in-plane'; point: Pt; plane: Pt[] }
  | { kind: 'not-in-plane'; point: Pt; plane: Pt[] }
  | { kind: 'on-line'; point: Pt; a: Pt; b: Pt }
  | { kind: 'not-on-line'; point: Pt; a: Pt; b: Pt }
  /** A premise, never a conclusion: the bases of a prism. */
  | { kind: 'planes-parallel'; first: Pt[]; second: Pt[] }
  /** The segments AB and CD of one plane meet, and their lines are not parallel: the chords of a convex face. */
  | { kind: 'chords-meet'; a: Pt; b: Pt; c: Pt; d: Pt };

/** The kinds this engine proves; the concurrency of three segments stays coordinate only. */
export type ParallelClaimKind = 'prove-lines-parallel' | 'prove-line-plane-parallel' | 'prove-planes-parallel' | 'prove-lines-skew';
/** The steps that prove something and the facts those steps assert. */
export interface Derivation {
  steps: SolutionStep[];
  facts: ProofFact[];
}

const NONE: Derivation = { steps: [], facts: [] };

function join(...parts: readonly Derivation[]): Derivation {
  return { steps: combineSteps(...parts.map((part) => part.steps)), facts: parts.flatMap((part) => part.facts) };
}

const sub = (p: Pt, q: Pt): V3 => vSub(p.position, q.position);

/*
 * The searches ask «collinear?», «in this plane?», «parallel?» thousands of times over the
 * points a figure carries, and exact arithmetic on radicals is what they would spend their time
 * on. A float reading screens first: a value clearly away from zero is non-zero exactly, and
 * everything near zero is decided in exact arithmetic. Floats only ever reject; every asserted
 * fact is exact.
 */
type F3 = [number, number, number];
const floats = new WeakMap<V3, F3>();
function fl(v: V3): F3 {
  let found = floats.get(v);
  if (!found) {
    found = [radToNumber(v.x), radToNumber(v.y), radToNumber(v.z)];
    floats.set(v, found);
  }
  return found;
}
const fsub = (a: F3, b: F3): F3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const fcross = (a: F3, b: F3): F3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const fdot = (a: F3, b: F3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flen = (a: F3): number => Math.sqrt(fdot(a, a));
const SCREEN = 1e-9;
/** Clearly away from zero, against the size of what it was computed from. */
const clearly = (value: number, scale: number): boolean => Math.abs(value) > SCREEN * (1 + scale);

const samePoint = (p: Pt, q: Pt): boolean => {
  const d = fsub(fl(p.position), fl(q.position));
  return !clearly(flen(d), flen(fl(p.position)) + flen(fl(q.position))) && vEq(p.position, q.position);
};
/** The directions B − A and D − C are parallel (or one of them is zero). */
const alongside = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => {
  const u = fsub(fl(b.position), fl(a.position));
  const w = fsub(fl(d.position), fl(c.position));
  return !clearly(flen(fcross(u, w)), flen(u) * flen(w)) && vParallel(sub(b, a), sub(d, c));
};
const collinear = (x: Pt, a: Pt, b: Pt): boolean => {
  const u = fsub(fl(x.position), fl(a.position));
  const w = fsub(fl(b.position), fl(a.position));
  return !clearly(flen(fcross(u, w)), flen(u) * flen(w)) && vIsZero(vCross(sub(x, a), sub(b, a)));
};
const name = (p: Pt): string => displayName(p.name);
const names = (points: readonly Pt[]): string => points.map(name).join('');
const tex = (points: readonly Pt[]): string => points.map(texPoint).join('');

/** A plane the argument talks about: by its points, as the class names it. */
export interface PlaneRef {
  /** Its points; the first three are not collinear. A face lists all its vertices in order. */
  pts: Pt[];
  key: string;
  normal: V3;
}

function planeRef(pts: Pt[]): PlaneRef {
  return { pts, key: pts.map((p) => p.id).join(','), normal: vCross(sub(pts[1], pts[0]), sub(pts[2], pts[0])) };
}

const onPlane = (x: Pt, plane: PlaneRef): boolean => {
  const u = fsub(fl(x.position), fl(plane.pts[0].position));
  const n = fl(plane.normal);
  return !clearly(fdot(u, n), flen(u) * flen(n)) && radIsZero(vDot(sub(x, plane.pts[0]), plane.normal));
};
const samePlane = (p: PlaneRef, q: PlaneRef): boolean => vIsZero(vCross(p.normal, q.normal)) && onPlane(q.pts[0], p);
const planeTex = (plane: PlaneRef): string => `(${tex(plane.pts)})`;
const planeName = (plane: PlaneRef): string => names(plane.pts);

export function planeCue(plane: PlaneRef, color: Cue['color'] = 'aux'): Cue {
  const exact = planeFromPoints(plane.pts[0].position, plane.pts[1].position, plane.pts[2].position)!;
  return { kind: 'plane', plane: exact, outline: plane.pts.map((p) => p.position), label: planeName(plane), color };
}

const pointCue = (p: Pt, color: Cue['color'] = 'aux'): Cue => ({ kind: 'point', at: p.position, label: name(p), color });

/** Whether a fact holds in the exact model; the engine asserts nothing that does not. */
function holds(fact: ProofFact): boolean {
  switch (fact.kind) {
    case 'parallel':
      return vIsZero(vCross(sub(fact.b, fact.a), sub(fact.d, fact.c))) && !collinear(fact.c, fact.a, fact.b);
    case 'translation':
      return vEq(sub(fact.b, fact.a), sub(fact.d, fact.c));
    case 'in-plane':
      return onPlane(fact.point, planeRef(fact.plane));
    case 'not-in-plane':
      return !onPlane(fact.point, planeRef(fact.plane));
    case 'on-line':
      return collinear(fact.point, fact.a, fact.b);
    case 'not-on-line':
      return !collinear(fact.point, fact.a, fact.b);
    case 'planes-parallel': {
      const one = planeRef(fact.first);
      const two = planeRef(fact.second);
      return vIsZero(vCross(one.normal, two.normal)) && !onPlane(two.pts[0], one);
    }
    case 'chords-meet':
      return chordsMeet(fact.a, fact.b, fact.c, fact.d);
  }
}

/**
 * The segments AB and CD lie in one plane, their lines are not parallel, and each segment has
 * the other's line cut by its ends (a touch at an end counts): so they have a common point.
 */
function chordsMeet(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const u = sub(b, a);
  const w = sub(d, c);
  const normal = vCross(u, w);
  if (vIsZero(normal) || !radIsZero(vDot(sub(c, a), normal))) return false;
  const side = (from: Pt, along: V3, x: Pt): number => radSign(vDot(vCross(along, sub(x, from)), normal));
  return side(a, u, c) * side(a, u, d) <= 0 && side(c, w, a) * side(c, w, b) <= 0;
}

/** One segment of the translation graph, directed: the vector from `p` to `q`. */
interface Node {
  p: Pt;
  q: Pt;
  key: string;
}
/** B − A = D − C, with its derivation; `distinct` when the two segments lie on different lines by their reason. */
interface Edge {
  to: string;
  distinct: boolean;
  derive: () => Derivation;
}

const nodeKey = (p: Pt, q: Pt): string => `${p.id}>${q.id}`;

/** How deep a lemma may recurse: «not in a plane» through «not on a line» and back. */
const LEMMA_DEPTH = 3;
/** How many rounds the equal-segment facts are closed under the parallelogram and division rules. */
const TRANSLATION_ROUNDS = 3;
/** A bound on the translation graph, so a figure with many points cannot run away. */
const MAX_EDGES = 4000;

export class ParallelEngine {
  private readonly figure: FigureReading;
  private readonly faces: PlaneRef[];
  private readonly edges = new Set<string>();
  /** The points the argument may use: every point with a school provenance, one per position. */
  readonly known: Pt[];
  private readonly memo = new Map<string, Derivation | null>();
  /**
   * The planes a «planes are parallel» claim is about: when they are the bases of a prism, the
   * parallelism of the bases is the claim itself and never its premise.
   */
  claimPlanes: PlaneRef[] = [];
  private graph: Map<string, Edge[]> | null = null;
  private readonly nodes = new Map<string, Node>();
  private edgeCount = 0;
  private serial = 0;

  constructor(
    readonly proof: SchoolProof,
    preferred: ReadonlySet<string> = new Set(),
  ) {
    const id = proof.templateId as FigureReading['templateId'];
    const count = proof.vertices.length;
    this.figure = {
      templateId: id,
      n: id === 'prism' ? count / 2 : id === 'pyramid' ? count - 1 : 0,
      vertices: proof.vertices.map((p) => p.position),
    };
    const hull = convexHullFaces(proof.vertices.map((p) => ({ id: p.id, position: p.position })));
    const byId = new Map(proof.vertices.map((p) => [p.id, p]));
    this.faces = hull.faces.map((face) => planeRef(proof.displayCycle(face.map((vertex) => byId.get(vertex)!))));
    for (const face of this.faces) {
      face.pts.forEach((p, i) => {
        const q = face.pts[(i + 1) % face.pts.length];
        this.edges.add([p.id, q.id].sort().join('|'));
      });
    }
    const rank = (p: Pt): number => (proof.isNative(p) ? 0 : preferred.has(p.id) ? 1 : 2);
    const candidates = proof.points.filter((p) => proof.provedPoint(p)).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
    this.known = [];
    for (const p of candidates) if (!this.known.some((q) => samePoint(p, q))) this.known.push(p);
  }

  private isEdge(p: Pt, q: Pt): boolean {
    return this.edges.has([p.id, q.id].sort().join('|'));
  }

  private vertexIndex(p: Pt): number {
    return this.proof.vertices.findIndex((v) => v.id === p.id);
  }

  /** A step of a claim's own argument, with the facts it asserts checked exactly. */
  lemma(title: string, lines: string[], note: string, cues: Cue[], facts: ProofFact[], premises: Derivation[] = []): Derivation {
    return this.step(title, lines, note, cues, facts, premises);
  }

  private step(title: string, lines: string[], note: string, cues: Cue[], facts: ProofFact[], premises: Derivation[] = []): Derivation {
    for (const fact of facts) {
      if (!holds(fact)) throw new SchoolProofError(tr('Школьный вывод параллельности не подтвердился в точной модели.'));
    }
    return join(...premises, { steps: [{ id: `school-parallel-${++this.serial}`, title, lines, note, cues }], facts });
  }

  /** The cheapest of derivations by the measure plans rank routes by (`cheapest` of `schoolChoose.ts`). */
  cheapest<T>(options: readonly (T | null)[], stepsOf: (option: T) => SolutionStep[]): T | null {
    return cheapest(this.proof, options, stepsOf);
  }
  private cached(key: string, compute: () => Derivation | null): Derivation | null {
    if (this.memo.has(key)) return this.memo.get(key)!;
    // A lemma that reaches its own question again has found no proof on that branch.
    this.memo.set(key, null);
    const found = compute();
    this.memo.set(key, found);
    return found;
  }

  // ─── planes ───

  plane(pts: Pt[]): PlaneRef {
    return planeRef(pts);
  }

  /** The faces containing the line AB, as planes. */
  facesContaining(a: Pt, b: Pt): PlaneRef[] {
    return this.faces.filter((face) => onPlane(a, face) && onPlane(b, face));
  }

  /**
   * The figure's diagonal sections (`standardSections`) as planes of the argument, each with the
   * school reason that it is one. The corners are the figure's own vertices, written in the
   * textbook's order: «BDD₁B₁», «ABC₁D₁», «SBD».
   */
  diagonalSections(): { plane: PlaneRef; reason: string }[] {
    const labels = this.proof.vertices.map((p) => nameLabel(p.name));
    return standardSections(
      this.figure,
      this.faces.map((face) => face.pts.map((p) => p.position)),
      (index) => labels[index],
    ).map((section) => ({ plane: planeRef(section.indices.map((index) => this.proof.vertices[index])), reason: section.reason }));
  }

  /** The faces of the figure that contain `x`, by position. */
  private facesThrough(x: Pt): PlaneRef[] {
    return this.faces.filter((face) => onPlane(x, face));
  }

  /**
   * The face whose plane `plane` is, with the proof that its defining points lie in that face;
   * null when it is not a face or that cannot be shown.
   */
  private faceOf(plane: PlaneRef): { face: PlaneRef; proof: Derivation } | null {
    const face = this.faces.find((candidate) => samePlane(candidate, plane));
    if (!face) return null;
    const key = `face|${plane.key}`;
    if (this.memo.has(key)) {
      const cached = this.memo.get(key);
      return cached ? { face, proof: cached } : null;
    }
    const outside = plane.pts.filter((p) => !face.pts.some((q) => q.id === p.id));
    let proof: Derivation | null = NONE;
    if (outside.length > 0) {
      const memberships = plane.pts.map((p) => this.faceMembership(p, face));
      if (memberships.some((m) => m === null)) proof = null;
      else {
        proof = this.step(
          tr('Плоскость {{0}} — плоскость грани {{1}}', [planeName(plane), planeName(face)]),
          [`${plane.pts.map(texPoint).join(',\\ ')}\\in${planeTex(face)}`, `${planeTex(plane)}=${planeTex(face)}`],
          tr('Три точки {{0}} не лежат на одной прямой и принадлежат грани {{1}}, поэтому задают плоскость этой грани.', [
            plane.pts.map(name).join(', '),
            planeName(face),
          ]),
          [planeCue(face), ...plane.pts.map((p) => pointCue(p, 'result'))],
          [],
          memberships as Derivation[],
        );
      }
    }
    this.memo.set(key, proof);
    return proof ? { face, proof } : null;
  }

  /** `x` lies in the face `face` (all its vertices listed), by `SchoolProof.planeMembership`. */
  private faceMembership(x: Pt, face: PlaneRef): Derivation | null {
    if (!onPlane(x, face)) return null;
    if (face.pts.some((p) => p.id === x.id)) return NONE;
    return this.cached(`face-in|${x.id}|${face.key}`, () => {
      const steps = this.proof.planeMembership(x, face.pts);
      return steps ? { steps, facts: [{ kind: 'in-plane', point: x, plane: face.pts }] } : null;
    });
  }

  /** `x` lies in `plane`. */
  inPlane(x: Pt, plane: PlaneRef): Derivation | null {
    if (!onPlane(x, plane)) return null;
    if (plane.pts.some((p) => p.id === x.id)) return NONE;
    return this.cached(`in|${x.id}|${plane.key}`, () => {
      const direct = this.proof.planeMembership(x, plane.pts);
      const options: (Derivation | null)[] = [direct ? { steps: direct, facts: [{ kind: 'in-plane', point: x, plane: plane.pts }] } : null];
      const face = this.faceOf(plane);
      if (face) {
        const member = this.faceMembership(x, face.face);
        if (member) options.push(join(face.proof, member, { steps: [], facts: [{ kind: 'in-plane', point: x, plane: plane.pts }] }));
      }
      const found = this.cheapest(options, (d) => d.steps);
      if (found) return found;
      // A line through a point of the plane parallel to a line of the plane lies in the plane.
      const lines: [Pt, Pt][] = [];
      plane.pts.forEach((u, i) => plane.pts.slice(i + 1).forEach((v) => lines.push([u, v])));
      for (const y of plane.pts) {
        if (samePoint(x, y)) continue;
        for (const [u, v] of lines) {
          if (!alongside(y, x, u, v) || collinear(y, u, v)) continue;
          const parallel = this.parallel(y, x, u, v);
          if (!parallel) continue;
          options.push(
            this.step(
              tr('Точка {{0}} в плоскости {{1}}', [name(x), planeName(plane)]),
              [
                `${tex([y, x])}\\parallel ${tex([u, v])},\\quad ${texPoint(y)}\\in${planeTex(plane)},\\quad ${tex([u, v])}\\subset${planeTex(plane)}`,
                `${texPoint(x)}\\in${planeTex(plane)}`,
              ],
              tr(
                'Прямая {{0}} проходит через точку {{1}} плоскости {{2}} параллельно прямой {{3}} этой плоскости, поэтому лежит в ней: плоскость через {{4}} и {{5}} содержит единственную параллель к {{6}} через {{7}}.',
                [names([y, x]), name(y), planeName(plane), names([u, v]), names([u, v]), name(y), names([u, v]), name(y)],
              ),
              [planeCue(plane), segmentCue(u, v), segmentCue(y, x, 'result'), pointCue(x, 'result')],
              [{ kind: 'in-plane', point: x, plane: plane.pts }],
              [parallel.proof],
            ),
          );
        }
      }
      return this.cheapest(options, (d) => d.steps);
    });
  }

  /** `x` does not lie in `plane`: a lemma, never an observation. */
  notInPlane(x: Pt, plane: PlaneRef, depth = LEMMA_DEPTH): Derivation | null {
    if (onPlane(x, plane)) return null;
    return this.cached(`off|${x.id}|${plane.key}|${depth}`, () => {
      const fact: ProofFact = { kind: 'not-in-plane', point: x, plane: plane.pts };
      const face = this.faceOf(plane);
      // A vertex off a face: the face's plane holds no other vertex of the polyhedron.
      if (face && this.proof.isNative(x)) {
        const same = face.face.pts.length === plane.pts.length && face.face.pts.every((p) => plane.pts.some((q) => q.id === p.id));
        return this.step(
          tr('Вершина {{0}} вне плоскости {{1}}', [name(x), planeName(plane)]),
          [`${texPoint(x)}\\notin${planeTex(plane)}`],
          tr(
            '{{0}} — вершина многогранника, не принадлежащая грани {{1}}{{2}}. Плоскость грани выпуклого многогранника пересекает его только по этой грани, поэтому из вершин многогранника в ней лежат лишь вершины грани.',
            [name(x), planeName(face.face), same ? '' : tr(' (её плоскость — {{0}})', [planeName(plane)])],
          ),
          [planeCue(plane), pointCue(x, 'result')],
          [fact],
          [face.proof],
        );
      }
      const options: (Derivation | null)[] = [this.basesLemma(x, plane, fact)];
      if (depth > 0) {
        for (const d of this.proof.divisionOptions(x)) {
          for (const [y, z, far] of [
            [d.a, d.b, !radIsZero(d.t)],
            [d.b, d.a, !radEq(d.t, RAD_ONE)],
          ] as const) {
            if (!far || samePoint(x, y)) continue;
            const inside = this.inPlane(y, plane);
            if (!inside) continue;
            const outside = this.notInPlane(z, plane, depth - 1);
            if (!outside) continue;
            options.push(
              this.step(
                tr('Точка {{0}} вне плоскости {{1}}', [name(x), planeName(plane)]),
                [
                  `${texPoint(x)}\\in ${tex([y, z])},\\ ${texPoint(y)}\\in${planeTex(plane)},\\ ${texPoint(z)}\\notin${planeTex(plane)}`,
                  `${texPoint(x)}\\notin${planeTex(plane)}`,
                ],
                tr(
                  'Прямая {{0}} не лежит в плоскости {{1}}: её точка {{2}} вне плоскости. Поэтому она пересекает плоскость только в точке {{3}}, а {{4}} лежит на этой прямой и отлична от {{5}}.',
                  [names([y, z]), planeName(plane), name(z), name(y), name(x), name(y)],
                ),
                [planeCue(plane), segmentCue(y, z), pointCue(x, 'result')],
                [fact, { kind: 'on-line', point: x, a: y, b: z }],
                [{ steps: d.steps, facts: [] }, inside, outside],
              ),
            );
          }
        }
        const found = this.cheapest(options, (d) => d.steps);
        if (found) return found;
        return this.traceLemma(x, plane, fact, depth);
      }
      return this.cheapest(options, (d) => d.steps);
    });
  }

  /**
   * The faces of the figure parallel to `plane` when `plane` is a face, each with the proof that
   * `plane` is that face and whether the pair is parallel by the figure's definition (the bases
   * of a prism) or has to be proved (the opposite faces of a box or a cube, the opposite side
   * faces of a regular prism with an even base).
   */
  parallelFaces(plane: PlaneRef): { own: PlaneRef; other: PlaneRef; proof: Derivation; byDefinition: boolean }[] {
    const id = this.figure.templateId;
    if (id !== 'prism' && id !== 'cube' && id !== 'box') return [];
    const face = this.faceOf(plane);
    if (!face) return [];
    const at = (indices: number[]): PlaneRef | undefined =>
      this.faces.find(
        (f) => f.pts.length === indices.length && indices.every((i) => f.pts.some((p) => p.id === this.proof.vertices[i].id)),
      );
    const out: { own: PlaneRef; other: PlaneRef; proof: Derivation; byDefinition: boolean }[] = [];
    for (const [one, two] of parallelFaceIndices(id, this.proof.vertices.length, true)) {
      const first = at(one);
      const second = at(two);
      if (!first || !second) continue;
      // Only the bases of a prism are parallel by its definition; the opposite side faces of an even one are proved.
      const byDefinition = id === 'prism' && parallelFacesReason(this.figure, one) === tr('основания призмы');
      for (const [own, other] of [
        [first, second],
        [second, first],
      ]) {
        if (samePlane(own, face.face)) out.push({ own, other, proof: face.proof, byDefinition });
      }
    }
    return out;
  }

  /** A point of one base of a prism is off the other: the bases are parallel by definition. */
  private basesLemma(x: Pt, plane: PlaneRef, fact: ProofFact): Derivation | null {
    if (this.figure.templateId !== 'prism') return null;
    const face = this.faceOf(plane);
    if (!face) return null;
    for (const [one, two] of parallelFaceIndices('prism', this.proof.vertices.length, false)) {
      if (parallelFacesReason(this.figure, one) !== tr('основания призмы')) continue;
      const first = this.faces.find(
        (f) => f.pts.length === one.length && one.every((i) => f.pts.some((p) => p.id === this.proof.vertices[i].id)),
      );
      const second = this.faces.find(
        (f) => f.pts.length === two.length && two.every((i) => f.pts.some((p) => p.id === this.proof.vertices[i].id)),
      );
      if (!first || !second) continue;
      if (this.claimPlanes.length === 2 && [first, second].every((base) => this.claimPlanes.some((claimed) => samePlane(claimed, base))))
        return null;
      for (const [own, other] of [
        [first, second],
        [second, first],
      ]) {
        if (!samePlane(own, face.face)) continue;
        const member = this.faceMembership(x, other);
        if (!member) continue;
        return this.step(
          tr('Точка {{0}} вне плоскости {{1}}', [name(x), planeName(plane)]),
          [
            `${planeTex(own)}\\parallel${planeTex(other)},\\quad ${texPoint(x)}\\in${planeTex(other)}`,
            `${texPoint(x)}\\notin${planeTex(plane)}`,
          ],
          tr(
            'Основания призмы лежат в параллельных плоскостях по определению призмы, а параллельные плоскости не имеют общих точек. Точка {{0}} лежит в плоскости основания {{1}}, поэтому не лежит в плоскости {{2}}.',
            [name(x), planeName(other), planeName(plane)],
          ),
          [planeCue(own), planeCue(other, 'b'), pointCue(x, 'result')],
          [fact, { kind: 'planes-parallel', first: own.pts, second: other.pts }],
          [face.proof, member],
        );
      }
    }
    return null;
  }

  /**
   * Two distinct planes meet along one line: a point of a face off the line along which the
   * face meets `plane` is off `plane`.
   */
  private traceLemma(x: Pt, plane: PlaneRef, fact: ProofFact, depth: number): Derivation | null {
    const options: (Derivation | null)[] = [];
    for (const face of this.facesThrough(x)) {
      if (samePlane(face, plane)) continue;
      const member = this.faceMembership(x, face);
      if (!member) continue;
      // The planes differ: a point of one of them is off the other.
      let witness: { point: Pt; proof: Derivation; inFace: boolean } | null = null;
      for (const v of plane.pts) {
        if (onPlane(v, face)) continue;
        const proof = this.notInPlane(v, face, depth - 1);
        if (proof && (!witness || proof.steps.length < witness.proof.steps.length)) witness = { point: v, proof, inFace: false };
      }
      if (!witness) {
        for (const w of face.pts) {
          if (onPlane(w, plane) || w.id === x.id) continue;
          const proof = this.notInPlane(w, plane, depth - 1);
          if (proof && (!witness || proof.steps.length < witness.proof.steps.length)) witness = { point: w, proof, inFace: true };
        }
      }
      if (!witness) continue;
      const common = this.known.filter((p) => onPlane(p, face) && onPlane(p, plane));
      let tried = 0;
      for (let i = 0; i < common.length && tried < 6; i += 1) {
        for (let j = i + 1; j < common.length && tried < 6; j += 1) {
          const [y, z] = [common[i], common[j]];
          if (samePoint(y, z) || collinear(x, y, z)) continue;
          tried += 1;
          const inFace = [this.faceMembership(y, face), this.faceMembership(z, face)];
          const inPlane = [this.inPlane(y, plane), this.inPlane(z, plane)];
          if (inFace.some((d) => !d) || inPlane.some((d) => !d)) continue;
          const offLine = this.notOnLine(x, y, z, depth - 1);
          if (!offLine) continue;
          const w = witness.point;
          options.push(
            this.step(
              tr('Точка {{0}} вне плоскости {{1}}', [name(x), planeName(plane)]),
              [
                `${planeTex(face)}\\cap${planeTex(plane)}=${tex([y, z])}`,
                `${texPoint(x)}\\in${planeTex(face)},\\quad ${texPoint(x)}\\notin ${tex([y, z])}`,
                `${texPoint(x)}\\notin${planeTex(plane)}`,
              ],
              tr(
                'Плоскости {{0}} и {{1}} различны (точка {{2}} {{3}}) и имеют общие точки {{4}} и {{5}}, поэтому пересекаются по прямой {{6}}. Точка {{7}} плоскости {{8}} не лежит на этой прямой, значит, не лежит и в плоскости {{9}}.',
                [
                  planeName(face),
                  planeName(plane),
                  name(w),
                  witness.inFace ? tr('первой не лежит во второй') : tr('второй не лежит в первой'),
                  name(y),
                  name(z),
                  names([y, z]),
                  name(x),
                  planeName(face),
                  planeName(plane),
                ],
              ),
              [planeCue(face), planeCue(plane, 'b'), segmentCue(y, z), pointCue(x, 'result')],
              [
                fact,
                { kind: 'in-plane', point: x, plane: face.pts },
                { kind: 'in-plane', point: y, plane: face.pts },
                { kind: 'in-plane', point: z, plane: face.pts },
                { kind: 'in-plane', point: y, plane: plane.pts },
                { kind: 'in-plane', point: z, plane: plane.pts },
              ],
              [member, witness.proof, ...(inFace as Derivation[]), ...(inPlane as Derivation[]), offLine],
            ),
          );
        }
      }
    }
    return this.cheapest(options, (d) => d.steps);
  }

  // ─── lines ───

  /** `x` lies on the line AB: an end of it, or a point the condition divides it by. */
  onLine(x: Pt, a: Pt, b: Pt): Derivation | null {
    if (x.id === a.id || x.id === b.id) return NONE;
    if (!collinear(x, a, b)) return null;
    const steps = this.proof.lineMembership(x, a, b);
    return steps ? { steps, facts: [{ kind: 'on-line', point: x, a, b }] } : null;
  }

  /** `x` does not lie on the line AB: a lemma, never an observation. */
  notOnLine(x: Pt, a: Pt, b: Pt, depth = LEMMA_DEPTH): Derivation | null {
    if (collinear(x, a, b)) return null;
    const [p, q] = a.id < b.id ? [a, b] : [b, a];
    return this.cached(`offline|${x.id}|${p.id}|${q.id}|${depth}`, () => {
      const fact: ProofFact = { kind: 'not-on-line', point: x, a, b };
      const line = tex([a, b]);
      // Three vertices of one face: a convex polygon has no three collinear vertices.
      if ([x, a, b].every((p) => this.proof.isNative(p))) {
        const face = this.faces.find((f) => [x, a, b].every((p) => f.pts.some((v) => v.id === p.id)));
        if (face) {
          return this.step(
            tr('{{0}} не лежит на прямой {{1}}', [name(x), names([a, b])]),
            [`${texPoint(x)}\\notin ${line}`],
            tr(
              '{{0}}, {{1}} и {{2}} — вершины грани {{3}}. Грань — выпуклый многоугольник, и никакие три его вершины не лежат на одной прямой.',
              [name(x), name(a), name(b), planeName(face)],
            ),
            [planeCue(face), segmentCue(a, b), pointCue(x, 'result')],
            [fact],
          );
        }
      }
      if (depth <= 0) return null;
      const options: (Derivation | null)[] = [];
      // The line lies in a plane the point is off.
      for (const face of this.faces) {
        if (!onPlane(a, face) || !onPlane(b, face) || onPlane(x, face)) continue;
        const ends = [this.faceMembership(a, face), this.faceMembership(b, face)];
        if (ends.some((d) => !d)) continue;
        const off = this.notInPlane(x, face, depth - 1);
        if (!off) continue;
        options.push(
          this.step(
            tr('{{0}} не лежит на прямой {{1}}', [name(x), names([a, b])]),
            [`${line}\\subset${planeTex(face)},\\quad ${texPoint(x)}\\notin${planeTex(face)}`, `${texPoint(x)}\\notin ${line}`],
            tr('Прямая {{0}} лежит в плоскости {{1}}, а точка {{2}} — нет, поэтому {{3}} не лежит на {{4}}.', [
              names([a, b]),
              planeName(face),
              name(x),
              name(x),
              names([a, b]),
            ]),
            [planeCue(face), segmentCue(a, b), pointCue(x, 'result')],
            [fact],
            [...(ends as Derivation[]), off],
          ),
        );
      }
      for (const d of this.proof.divisionOptions(x)) {
        const division: Derivation = { steps: d.steps, facts: [{ kind: 'on-line', point: x, a: d.a, b: d.b }] };
        // Two lines with one common point have no other: the line of the division meets AB at a known point.
        const m: [Pt, Pt] = [d.a, d.b];
        const meetings = [
          a,
          b,
          ...this.known.filter((z) => z.id !== a.id && z.id !== b.id && collinear(z, a, b) && collinear(z, m[0], m[1])),
        ];
        for (const z of meetings) {
          if (samePoint(z, x) || !collinear(z, m[0], m[1])) continue;
          const onM = this.onLine(z, m[0], m[1]);
          const onAB = onM && this.onLine(z, a, b);
          if (!onM || !onAB) continue;
          // The two lines differ: a point of one of them is off the other.
          const witnesses: [Pt, Pt, Pt][] = [];
          for (const v of m) if (!samePoint(v, z)) witnesses.push([v, a, b]);
          for (const v of [a, b]) if (!samePoint(v, z)) witnesses.push([v, m[0], m[1]]);
          let other: { v: Pt; line: [Pt, Pt]; proof: Derivation } | null = null;
          for (const [v, from, to] of witnesses) {
            if (collinear(v, from, to)) continue;
            const proof = this.notOnLine(v, from, to, depth - 1);
            if (proof && (!other || proof.steps.length < other.proof.steps.length)) other = { v, line: [from, to], proof };
          }
          if (!other) continue;
          options.push(
            this.step(
              tr('{{0}} не лежит на прямой {{1}}', [name(x), names([a, b])]),
              [
                `${tex(m)}\\cap ${line}=${texPoint(z)},\\quad ${texPoint(other.v)}\\notin ${tex(other.line)}`,
                `${texPoint(x)}\\in ${tex(m)},\\quad ${texPoint(x)}\\notin ${line}`,
              ],
              tr(
                'Прямые {{0}} и {{1}} различны ({{2}} не лежит на {{3}}) и имеют общую точку {{4}}, поэтому других общих точек у них нет. {{5}} лежит на {{6}} и отлична от {{7}}, значит, не лежит на {{8}}.',
                [names(m), names([a, b]), name(other.v), names(other.line), name(z), name(x), names(m), name(z), names([a, b])],
              ),
              [segmentCue(a, b), segmentCue(m[0], m[1]), pointCue(x, 'result')],
              [fact, { kind: 'on-line', point: z, a: m[0], b: m[1] }, { kind: 'on-line', point: z, a, b }],
              [division, onM, onAB, other.proof],
            ),
          );
        }
        options.push(this.parallelLineLemma(x, [d.a, d.b], a, b, fact, division));
      }
      for (const w of this.known) {
        if (w.id === x.id || samePoint(w, x) || !alongside(x, w, a, b)) continue;
        options.push(this.parallelLineLemma(x, [x, w], a, b, fact, NONE));
      }
      return this.cheapest(options, (d) => d.steps);
    });
  }

  /** Parallel lines share no point: `x` lies on a line parallel to AB. */
  private parallelLineLemma(x: Pt, m: [Pt, Pt], a: Pt, b: Pt, fact: ProofFact, on: Derivation): Derivation | null {
    const parallel = this.directParallel(m[0], m[1], a, b, false);
    if (!parallel) return null;
    return this.step(
      tr('{{0}} не лежит на прямой {{1}}', [name(x), names([a, b])]),
      [`${texPoint(x)}\\in ${tex(m)},\\quad ${tex(m)}\\parallel ${tex([a, b])}`, `${texPoint(x)}\\notin ${tex([a, b])}`],
      tr('{{0}} лежит на прямой {{1}}, параллельной {{2}}, а параллельные прямые не имеют общих точек.', [
        name(x),
        names(m),
        names([a, b]),
      ]),
      [segmentCue(a, b), segmentCue(m[0], m[1]), pointCue(x, 'result')],
      [fact],
      [on, parallel],
    );
  }

  // ─── equal and parallel segments ───

  /** Why two segments between vertices are equal, parallel and equally directed by the figure's definition. */
  private templateTranslation(p: Pt, q: Pt, r: Pt, s: Pt): string | null {
    if (![p, q, r, s].every((x) => this.proof.isNative(x)) || !this.isEdge(p, q) || !this.isEdge(r, s)) return null;
    const premise = parallelSegmentsPremise(
      this.figure,
      [this.vertexIndex(p), this.vertexIndex(q)],
      [this.vertexIndex(r), this.vertexIndex(s)],
      (i) => name(this.proof.vertices[i]),
    );
    if (!premise) return null;
    switch (this.figure.templateId) {
      case 'cube':
        return tr('Все грани куба — квадраты, поэтому его рёбра одного направления равны и параллельны.');
      case 'box':
        return tr('Все грани прямоугольного параллелепипеда — прямоугольники, поэтому его рёбра одного направления равны и параллельны.');
      case 'prism':
        if (premise.kind === 'lateral-edges') return tr('Боковые рёбра призмы равны и параллельны по определению призмы.');
        return premise.kind === 'same-polygon'
          ? tr('{{0}}: противоположные стороны этого многоугольника равны и параллельны.', [premise.text])
          : null;
      case 'pyramid':
      case 'octahedron':
        return premise.kind === 'same-polygon'
          ? tr('{{0}}: противоположные стороны этого многоугольника равны и параллельны.', [premise.text])
          : null;
      default:
        return null;
    }
  }

  private node(p: Pt, q: Pt): Node {
    const key = nodeKey(p, q);
    let found = this.nodes.get(key);
    if (!found) {
      found = { p, q, key };
      this.nodes.set(key, found);
    }
    return found;
  }

  /** Records B − A = D − C (and the same read backwards); false when it was known. */
  private addTranslation(a: Pt, b: Pt, c: Pt, d: Pt, distinct: boolean, derive: () => Derivation): boolean {
    if (!vEq(sub(b, a), sub(d, c)) || (a.id === c.id && b.id === d.id)) return false;
    const graph = this.graph!;
    const once = memoize(derive);
    let added = false;
    for (const [from, to] of [
      [this.node(a, b), this.node(c, d)],
      [this.node(b, a), this.node(d, c)],
    ]) {
      for (const [x, y] of [
        [from, to],
        [to, from],
      ]) {
        const list = graph.get(x.key) ?? [];
        if (list.some((edge) => edge.to === y.key)) continue;
        list.push({ to: y.key, distinct, derive: once });
        graph.set(x.key, list);
        added = true;
      }
    }
    if (added) this.edgeCount += 1;
    return added;
  }

  private translationStep(a: Pt, b: Pt, c: Pt, d: Pt, title: string, lines: string[], note: string, premises: Derivation[]): Derivation {
    return this.step(title, lines, note, [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')], [{ kind: 'translation', a, b, c, d }], premises);
  }

  /**
   * The equal, parallel, equally directed segments the figure and the condition give, closed
   * under the parallelogram (its other pair of sides) and under division of two such sides in
   * one ratio. Built once, on the first question that needs it.
   */
  private translations(): Map<string, Edge[]> {
    if (this.graph) return this.graph;
    this.graph = new Map();
    const vertices = this.proof.vertices;
    const segments: [Pt, Pt][] = [];
    for (let i = 0; i < vertices.length; i += 1)
      for (let j = 0; j < vertices.length; j += 1) if (i !== j) segments.push([vertices[i], vertices[j]]);
    for (const [p, q] of segments) {
      for (const [r, s] of segments) {
        if (
          p.id === r.id ||
          clearly(
            flen(fsub(fsub(fl(q.position), fl(p.position)), fsub(fl(s.position), fl(r.position)))),
            flen(fl(q.position)) + flen(fl(s.position)),
          ) ||
          !vEq(sub(q, p), sub(s, r))
        )
          continue;
        const reason = this.templateTranslation(p, q, r, s);
        if (!reason) continue;
        this.addTranslation(p, q, r, s, true, () =>
          this.translationStep(
            p,
            q,
            r,
            s,
            tr('{{0}} и {{1}} равны и параллельны', [names([p, q]), names([r, s])]),
            [`${tex([p, q])}\\parallel ${tex([r, s])},\\quad ${tex([p, q])}=${tex([r, s])}`],
            tr('{{0}} Отрезки {{1}} и {{2}} направлены одинаково.', [reason, names([p, q]), names([r, s])]),
            [],
          ),
        );
      }
    }
    // Where each known point divides a segment of known points, from either end.
    const divisions = new Map<string, { x: Pt; t: Rad; steps: SolutionStep[] }[]>();
    for (const x of this.known) {
      for (const d of this.proof.divisionOptions(x)) {
        if (radSign(d.t) <= 0 || radSign(radSub(d.t, RAD_ONE)) >= 0) continue;
        for (const [from, to, t] of [
          [d.a, d.b, d.t],
          [d.b, d.a, radSub(RAD_ONE, d.t)],
        ] as const) {
          const key = nodeKey(from, to);
          divisions.set(key, [...(divisions.get(key) ?? []), { x, t, steps: d.steps }]);
        }
      }
    }
    // A midpoint halves its segment: two equal segments of one line, one direction.
    for (const x of this.known) {
      for (const d of this.proof.divisionOptions(x)) {
        if (!radEq(d.t, RAD_ONE_HALF)) continue;
        const [a, b] = [d.a, d.b];
        this.addTranslation(a, x, x, b, false, () =>
          this.translationStep(
            a,
            x,
            x,
            b,
            `${names([a, x])} = ${names([x, b])}`,
            [`${tex([a, x])}=${tex([x, b])}`],
            tr('{{0}} — середина {{1}}: отрезки {{2}} и {{3}} равны и направлены одинаково.', [
              name(x),
              names([a, b]),
              names([a, x]),
              names([x, b]),
            ]),
            [{ steps: d.steps, facts: [] }],
          ),
        );
      }
    }
    // A segment joining points that divide two sides of a triangle in one ratio is that share of
    // the third side: equal and equally directed to the piece of it the condition marks.
    for (let i = 0; i < this.known.length; i += 1) {
      for (let j = 0; j < this.known.length; j += 1) {
        if (i === j) continue;
        const [p, q] = [this.known[i], this.known[j]];
        for (const found of this.similarities(p, q)) {
          const { origin: o, a, b, t } = found;
          if (radSign(t) <= 0 || radSign(radSub(t, RAD_ONE)) >= 0) continue;
          for (const [from, piece] of [
            [a, divisions.get(nodeKey(a, b)) ?? []],
            [b, divisions.get(nodeKey(b, a)) ?? []],
          ] as const) {
            for (const cut of piece) {
              // A cut at t from a is t·ab, and so is the piece from a cut at t from b up to b.
              const [x, y] = from.id === a.id ? [a, cut.x] : [cut.x, b];
              if (!radEq(cut.t, t)) continue;
              const midline = radEq(t, RAD_ONE_HALF);
              this.addTranslation(p, q, x, y, true, () =>
                this.translationStep(
                  p,
                  q,
                  x,
                  y,
                  tr('{{0}} и {{1}} равны и параллельны', [names([p, q]), names([x, y])]),
                  [
                    `\\dfrac{${tex([o, p])}}{${tex([o, a])}}=\\dfrac{${tex([o, q])}}{${tex([o, b])}}=${radToTex(t)}`,
                    `${tex([p, q])}\\parallel ${tex([a, b])},\\quad ${tex([p, q])}=${radToTex(t)}\\,${tex([a, b])}=${tex([x, y])}`,
                  ],
                  midline
                    ? tr(
                        '{{0}} — средняя линия треугольника {{1}}: она параллельна стороне {{2}} и равна её половине {{3}}, направления {{4}} и {{5}} совпадают.',
                        [names([p, q]), names([o, a, b]), names([a, b]), names([x, y]), names([p, q]), names([x, y])],
                      )
                    : tr(
                        'Точки {{0}} и {{1}} делят стороны {{2}} и {{3}} треугольника {{4}} в одном отношении, поэтому {{5}} ∥ {{6}} и {{7}} — та же доля стороны, что и {{8}}; направления совпадают.',
                        [
                          name(p),
                          name(q),
                          names([o, a]),
                          names([o, b]),
                          names([o, a, b]),
                          names([p, q]),
                          names([a, b]),
                          names([p, q]),
                          names([x, y]),
                        ],
                      ),
                  [
                    { steps: found.steps, facts: [{ kind: 'parallel', a: p, b: q, c: a, d: b }] },
                    { steps: cut.steps, facts: [] },
                  ],
                ),
              );
            }
          }
        }
      }
    }
    const done = new Set<string>();
    for (let round = 0; round < TRANSLATION_ROUNDS && this.edgeCount < MAX_EDGES; round += 1) {
      let grew = false;
      for (const [fromKey, list] of [...this.graph.entries()]) {
        const from = this.nodes.get(fromKey)!;
        for (const edge of [...list]) {
          if (!edge.distinct || this.edgeCount >= MAX_EDGES) continue;
          const to = this.nodes.get(edge.to)!;
          const pair = `${fromKey}~${edge.to}`;
          if (done.has(pair)) continue;
          done.add(pair);
          const [p, q, r, s] = [from.p, from.q, to.p, to.q];
          if (new Set([p.id, q.id, r.id, s.id]).size < 4) continue;
          // The other pair of sides of the parallelogram PQSR.
          grew = this.addTranslation(p, r, q, s, true, () => this.parallelogramStep(p, q, s, r, edge.derive())) || grew;
          // Segments cut from PQ and RS in one ratio, counted from P and R.
          for (const cut of divisions.get(fromKey) ?? []) {
            for (const other of divisions.get(edge.to) ?? []) {
              if (!radEq(cut.t, other.t)) continue;
              const [x, y] = [cut.x, other.x];
              grew =
                this.addTranslation(p, x, r, y, true, () =>
                  this.translationStep(
                    p,
                    x,
                    r,
                    y,
                    tr('{{0}} и {{1}} равны и параллельны', [names([p, x]), names([r, y])]),
                    [
                      `\\dfrac{${tex([p, x])}}{${tex([p, q])}}=\\dfrac{${tex([r, y])}}{${tex([r, s])}}=${radToTex(cut.t)}`,
                      `${tex([p, x])}\\parallel ${tex([r, y])},\\quad ${tex([p, x])}=${tex([r, y])}`,
                    ],
                    tr(
                      'Точки {{0}} и {{1}} делят равные, параллельные и одинаково направленные отрезки {{2}} и {{3}} в одном отношении, считая от {{4}} и {{5}}. Поэтому отрезки {{6}} и {{7}} тоже равны, параллельны и направлены одинаково.',
                      [name(x), name(y), names([p, q]), names([r, s]), name(p), name(r), names([p, x]), names([r, y])],
                    ),
                    [edge.derive(), { steps: cut.steps, facts: [] }, { steps: other.steps, facts: [] }],
                  ),
                ) || grew;
            }
          }
        }
      }
      if (!grew) break;
    }
    return this.graph;
  }

  /** PQSR is a parallelogram: its sides PQ and RS are equal and parallel, so PR and QS are too. */
  private parallelogramStep(p: Pt, q: Pt, s: Pt, r: Pt, premise: Derivation, apart?: Derivation): Derivation {
    const cycle = names([p, q, s, r]);
    return this.step(
      tr('{{0}} — параллелограмм', [cycle]),
      [
        `${tex([p, q])}\\parallel ${tex([r, s])},\\quad ${tex([p, q])}=${tex([r, s])}`,
        `${tex([p, r])}\\parallel ${tex([q, s])},\\quad ${tex([p, r])}=${tex([q, s])}`,
      ],
      tr(
        'Стороны {{0}} и {{1}} четырёхугольника {{2}} равны, параллельны и направлены одинаково{{3}}, поэтому это параллелограмм. Значит, две другие его стороны {{4}} и {{5}} тоже равны и параллельны.',
        [
          names([p, q]),
          names([r, s]),
          cycle,
          apart ? tr(', а {{0}} не лежит на {{1}}', [name(r), names([p, q])]) : '',
          names([p, r]),
          names([q, s]),
        ],
      ),
      [
        { kind: 'polygon', points: [p, q, s, r].map((x) => x.position), color: 'aux' },
        segmentCue(p, q, 'a'),
        segmentCue(r, s, 'a'),
        segmentCue(p, r, 'result'),
        segmentCue(q, s, 'result'),
      ],
      [
        { kind: 'translation', a: p, b: q, c: r, d: s },
        { kind: 'translation', a: p, b: r, c: q, d: s },
        { kind: 'parallel', a: p, b: r, c: q, d: s },
      ],
      [premise, ...(apart ? [apart] : [])],
    );
  }

  /**
   * The quadrilateral with these corners, in order, is a parallelogram: two opposite sides equal,
   * parallel and equally directed by the figure's definition or a lemma, on different lines.
   */
  parallelogram(corners: Pt[]): Derivation | null {
    if (corners.length !== 4) return null;
    for (let k = 0; k < 4; k += 1) {
      const [p, q, s, r] = [0, 1, 2, 3].map((i) => corners[(k + i) % 4]);
      const found = this.translationPath(p, q, r, s);
      if (found?.distinct) return this.parallelogramStep(p, q, s, r, found.proof);
    }
    return null;
  }

  /** B − A = D − C through the graph: one fact, or a chain of them read by the theorem on three parallel lines. */
  private translationPath(a: Pt, b: Pt, c: Pt, d: Pt): { proof: Derivation; distinct: boolean } | null {
    const graph = this.translations();
    const start = nodeKey(a, b);
    const goal = nodeKey(c, d);
    if (!graph.has(start) || !graph.has(goal)) return null;
    const previous = new Map<string, { from: string; edge: Edge } | null>([[start, null]]);
    let frontier = [start];
    for (let depth = 0; depth < 4 && !previous.has(goal); depth += 1) {
      const next: string[] = [];
      for (const key of frontier) {
        for (const edge of graph.get(key) ?? []) {
          if (previous.has(edge.to)) continue;
          previous.set(edge.to, { from: key, edge });
          next.push(edge.to);
        }
      }
      frontier = next;
    }
    if (!previous.has(goal)) return null;
    const chain: Edge[] = [];
    const path: string[] = [goal];
    for (let key = goal; previous.get(key); key = previous.get(key)!.from) {
      chain.unshift(previous.get(key)!.edge);
      path.unshift(previous.get(key)!.from);
    }
    const premises = chain.map((edge) => edge.derive());
    if (chain.length === 1) return { proof: premises[0], distinct: chain[0].distinct };
    const segments = path.map((key) => this.nodes.get(key)!);
    const listed = segments.map((n) => tex([n.p, n.q]));
    // «∥» only where every two neighbours lie on different lines; a midpoint's halves share one.
    const apart = segments.every((n, i) => i === 0 || !collinear(n.p, segments[i - 1].p, segments[i - 1].q));
    const proof = this.step(
      tr('{{0}} и {{1}} равны и направлены одинаково', [names([a, b]), names([c, d])]),
      [listed.join('='), ...(apart ? [listed.join('\\parallel ')] : [])],
      tr(
        'Соседние отрезки цепочки {{0}} равны и направлены одинаково. По теореме о трёх параллельных прямых {{1}} и {{2}} тоже равны, направлены одинаково и параллельны или лежат на одной прямой.',
        [segments.map((n) => names([n.p, n.q])).join(', '), names([a, b]), names([c, d])],
      ),
      segments.map((n, i) => segmentCue(n.p, n.q, i === 0 || i === segments.length - 1 ? 'result' : 'aux')),
      [{ kind: 'translation', a, b, c, d }],
      premises,
    );
    return { proof, distinct: false };
  }

  // ─── parallel lines ───

  /**
   * The lines AB and CD are parallel by one reason — the figure's definition, a midline or the
   * converse of the theorem on proportional segments, equal and equally directed segments, a
   * parallelogram — without the theorem on three parallel lines. `withLemmas` allows a
   * «not on a line» lemma where equal segments do not already lie on different lines.
   */
  private directParallel(a: Pt, b: Pt, c: Pt, d: Pt, withLemmas = true): Derivation | null {
    if (!alongside(a, b, c, d) || collinear(c, a, b)) return null;
    const [p, q] = a.id < b.id ? [a, b] : [b, a];
    const [r, s] = c.id < d.id ? [c, d] : [d, c];
    const pair = [`${p.id}|${q.id}`, `${r.id}|${s.id}`].sort().join('~');
    return this.cached(`par|${pair}|${withLemmas}`, () => {
      const fact: ProofFact = { kind: 'parallel', a, b, c, d };
      const lines = `${tex([a, b])}\\parallel ${tex([c, d])}`;
      const cues = [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')];
      if ([a, b, c, d].every((x) => this.proof.isNative(x))) {
        const premise = parallelSegmentsPremise(
          this.figure,
          [this.vertexIndex(a), this.vertexIndex(b)],
          [this.vertexIndex(c), this.vertexIndex(d)],
          (i) => name(this.proof.vertices[i]),
        );
        if (premise) {
          const reason = premise.text;
          // The title states the relation only; the reason (for chords of one regular polygon, the axis of symmetry perpendicular to both) is in the note.
          const title = tr('{{0}} ∥ {{1}}', [names([a, b]), names([c, d])]);
          return this.step(
            title,
            [lines],
            tr('Прямые {{0}} и {{1}} параллельны: {{2}}.', [
              names([a, b]),
              names([c, d]),
              /^[а-яё]/.test(reason) ? tr('это {{0}}', [reason]) : reason,
            ]),
            cues,
            [fact],
          );
        }
      }
      const options: (Derivation | null)[] = [this.similarityParallel(a, b, c, d, fact), this.similarityParallel(c, d, a, b, fact)];
      // Equal, parallel, equally directed segments on two different lines.
      for (const [x, y] of [
        [c, d],
        [d, c],
      ]) {
        const found = this.translationPath(a, b, x, y);
        if (!found) continue;
        if (found.distinct) options.push(join(found.proof, { steps: [], facts: [fact] }));
        else if (withLemmas) {
          const apart = this.notOnLine(c, a, b, LEMMA_DEPTH - 1);
          if (apart) {
            options.push(
              this.step(
                `${names([a, b])} ∥ ${names([c, d])}`,
                [`${tex([a, b])}=${tex([x, y])},\\quad ${texPoint(c)}\\notin ${tex([a, b])}`, lines],
                tr(
                  'Отрезки {{0}} и {{1}} равны и направлены одинаково, а точка {{2}} не лежит на прямой {{3}}, поэтому прямые {{4}} и {{5}} параллельны.',
                  [names([a, b]), names([x, y]), name(c), names([a, b]), names([a, b]), names([c, d])],
                ),
                cues,
                [fact],
                [found.proof, apart],
              ),
            );
          }
        }
      }
      // AB and CD as the opposite sides of a parallelogram whose other sides are equal and parallel.
      for (const [x, y] of [
        [c, d],
        [d, c],
      ]) {
        if (!vEq(sub(x, a), sub(y, b)) || new Set([a.id, b.id, x.id, y.id]).size < 4) continue;
        const found = this.translationPath(a, x, b, y);
        if (!found) continue;
        const apart = found.distinct ? undefined : withLemmas ? this.notOnLine(b, a, x, LEMMA_DEPTH - 1) : null;
        if (apart === null) continue;
        options.push(join(this.parallelogramStep(a, x, y, b, found.proof, apart), { steps: [], facts: [fact] }));
      }
      return this.cheapest(options, (d) => d.steps);
    });
  }

  /**
   * Every way p and q divide two sides Oa, Ob of one triangle in one ratio, counted from O —
   * `SchoolProof.similarityOf` returns only the first, and a centre of a face divides both of
   * its diagonals.
   */
  private similarities(p: Pt, q: Pt): { origin: Pt; a: Pt; b: Pt; t: Rad; steps: SolutionStep[] }[] {
    const out: { origin: Pt; a: Pt; b: Pt; t: Rad; steps: SolutionStep[] }[] = [];
    const both = (d: { a: Pt; b: Pt; t: Rad; steps: SolutionStep[] }) => [d, { a: d.b, b: d.a, t: radSub(RAD_ONE, d.t), steps: d.steps }];
    for (const first of this.proof.divisionOptions(p)) {
      for (const second of this.proof.divisionOptions(q)) {
        for (const d of both(first)) {
          for (const e of both(second)) {
            if (d.a.id !== e.a.id || !radEq(d.t, e.t) || radIsZero(d.t) || collinear(e.b, d.a, d.b)) continue;
            out.push({ origin: d.a, a: d.b, b: e.b, t: d.t, steps: combineSteps(d.steps, e.steps) });
          }
        }
      }
    }
    return out;
  }

  /** pq ∥ ab where p, q divide Oa, Ob in one ratio: the midline, or the converse of Thales' theorem. */
  private similarityParallel(p: Pt, q: Pt, a: Pt, b: Pt, fact: ProofFact): Derivation | null {
    const found = this.similarities(p, q).find(
      ({ a: x, b: y }) => (samePoint(x, a) && samePoint(y, b)) || (samePoint(x, b) && samePoint(y, a)),
    );
    if (!found) return null;
    const o = found.origin;
    const [x, y] = [found.a, found.b];
    const midline = radEq(found.t, RAD_ONE_HALF);
    const ratio = radToTex(radAbs(found.t));
    return this.step(
      midline
        ? tr('Средняя линия {{0}} треугольника {{1}}', [names([p, q]), names([o, x, y])])
        : tr('{{0}} ∥ {{1}} по подобию', [names([p, q]), names([x, y])]),
      [
        `\\dfrac{${tex([o, p])}}{${tex([o, x])}}=\\dfrac{${tex([o, q])}}{${tex([o, y])}}=${ratio}`,
        `${tex([p, q])}\\parallel ${tex([a, b])}`,
      ],
      midline
        ? tr(
            '{{0}} и {{1}} — середины сторон {{2}} и {{3}} треугольника {{4}}. Средняя линия треугольника параллельна его третьей стороне {{5}}.',
            [name(p), name(q), names([o, x]), names([o, y]), names([o, x, y]), names([x, y])],
          )
        : tr(
            'Точки {{0}} и {{1}} делят прямые {{2}} и {{3}} в одном отношении, считая от {{4}}. Треугольники {{5}} и {{6}} подобны по углу и двум пропорциональным сторонам, поэтому соответственные углы равны и {{7}} ∥ {{8}}.',
            [name(p), name(q), names([o, x]), names([o, y]), name(o), names([o, p, q]), names([o, x, y]), names([p, q]), names([x, y])],
          ),
      [{ kind: 'polygon', points: [o, x, y].map((v) => v.position), color: 'aux' }, segmentCue(p, q, 'result'), segmentCue(x, y, 'b')],
      [fact, { kind: 'parallel', a: p, b: q, c: x, d: y }],
      [{ steps: found.steps, facts: [] }],
    );
  }

  /** The known segments lying on the line AB, with the proof that their ends are on it. */
  private segmentsOn(a: Pt, b: Pt): { p: Pt; q: Pt; proof: Derivation }[] {
    const on = this.known.filter((x) => x.id !== a.id && x.id !== b.id && collinear(x, a, b) && !samePoint(x, a) && !samePoint(x, b));
    const points = [a, b, ...on.slice(0, 6)];
    const out: { p: Pt; q: Pt; proof: Derivation }[] = [];
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const [p, q] = [points[i], points[j]];
        if (samePoint(p, q)) continue;
        // One line: both points of either pair lie on the other.
        const ends = this.cheapest(
          [
            this.onLine(p, a, b) && this.onLine(q, a, b) ? join(this.onLine(p, a, b)!, this.onLine(q, a, b)!) : null,
            this.onLine(a, p, q) && this.onLine(b, p, q) ? join(this.onLine(a, p, q)!, this.onLine(b, p, q)!) : null,
          ],
          (d) => d.steps,
        );
        if (ends) out.push({ p, q, proof: ends });
      }
    }
    return out;
  }

  /** The known segments of one direction, grouped once: the candidates for an intermediate parallel. */
  private directionClasses: { segments: [Pt, Pt][] }[] | null = null;

  private segmentsAlong(a: Pt, b: Pt): [Pt, Pt][] {
    if (!this.directionClasses) {
      this.directionClasses = [];
      for (let i = 0; i < this.known.length; i += 1) {
        for (let j = i + 1; j < this.known.length; j += 1) {
          const [p, q] = [this.known[i], this.known[j]];
          const found = this.directionClasses.find((c) => alongside(c.segments[0][0], c.segments[0][1], p, q));
          if (found) found.segments.push([p, q]);
          else this.directionClasses.push({ segments: [[p, q]] });
        }
      }
    }
    return this.directionClasses.find((c) => alongside(c.segments[0][0], c.segments[0][1], a, b))?.segments ?? [];
  }

  /**
   * The lines AB and CD are parallel: one reason between segments of the two lines, or two
   * through an intermediate line and the theorem on three parallel lines.
   */
  parallel(a: Pt, b: Pt, c: Pt, d: Pt): { proof: Derivation; via: [Pt, Pt] | null } | null {
    if (!alongside(a, b, c, d) || collinear(c, a, b)) return null;
    const key = `${a.id}|${b.id}|${c.id}|${d.id}`;
    if (this.parallels.has(key)) return this.parallels.get(key)!;
    this.parallels.set(key, null);
    const found = this.findParallel(a, b, c, d);
    this.parallels.set(key, found);
    return found;
  }

  private readonly parallels = new Map<string, { proof: Derivation; via: [Pt, Pt] | null } | null>();

  private findParallel(a: Pt, b: Pt, c: Pt, d: Pt): { proof: Derivation; via: [Pt, Pt] | null } | null {
    const first = this.segmentsOn(a, b);
    const second = this.segmentsOn(c, d);
    let best: { proof: Derivation; via: [Pt, Pt] | null } | null = null;
    const consider = (proof: Derivation | null, via: [Pt, Pt] | null): void => {
      if (proof && (!best || proof.steps.length < best.proof.steps.length)) best = { proof, via };
    };
    const fact: ProofFact = { kind: 'parallel', a, b, c, d };
    for (const one of first) {
      for (const two of second) {
        const direct = this.directParallel(one.p, one.q, two.p, two.q);
        if (direct) consider(join(one.proof, two.proof, direct, { steps: [], facts: [fact] }), null);
      }
    }
    if (best) return best;
    const middle = this.segmentsAlong(a, b).filter(([p]) => !collinear(p, a, b) && !collinear(p, c, d));
    // The two lines are different lines: a point of one off the other, proved once and only if needed.
    let apart: { proof: Derivation; point: Pt; line: [Pt, Pt] } | null | undefined;
    const distinct = (): { proof: Derivation; point: Pt; line: [Pt, Pt] } | null => {
      if (apart !== undefined) return apart;
      apart = null;
      for (const [x, p, q] of [
        [c, a, b],
        [d, a, b],
        [a, c, d],
        [b, c, d],
      ] as const) {
        const proof = this.notOnLine(x, p, q);
        if (proof && (!apart || proof.steps.length < apart.proof.steps.length)) apart = { proof, point: x, line: [p, q] };
      }
      return apart;
    };
    for (const [p, q] of middle) {
      for (const one of first) {
        const left = this.directParallel(one.p, one.q, p, q);
        if (!left) continue;
        for (const two of second) {
          const right = this.directParallel(p, q, two.p, two.q);
          if (!right) continue;
          const off = distinct();
          if (!off) return null;
          const step = this.step(
            `${names([a, b])} ∥ ${names([c, d])}`,
            [
              `${tex([a, b])}\\parallel ${tex([p, q])},\\quad ${tex([p, q])}\\parallel ${tex([c, d])}`,
              `${texPoint(off.point)}\\notin ${tex(off.line)}`,
            ],
            tr(
              'Прямые {{0}} и {{1}} параллельны прямой {{2}} и различны ({{3}} не лежит на {{4}}), поэтому параллельны друг другу по теореме о трёх параллельных прямых.',
              [names([a, b]), names([c, d]), names([p, q]), name(off.point), names(off.line)],
            ),
            [segmentCue(a, b, 'a'), segmentCue(c, d, 'b'), segmentCue(p, q)],
            [fact],
            [one.proof, two.proof, left, right, off.proof],
          );
          consider(step, [p, q]);
        }
      }
    }
    return best;
  }
}

const RAD_ONE_HALF = radFromRat(rat(1n, 2n));

function memoize<T>(compute: () => T): () => T {
  let done = false;
  let value: T;
  return () => {
    if (!done) {
      value = compute();
      done = true;
    }
    return value;
  };
}

// ─── the four claims ───

/** A school proof of a claim and the facts it asserts. */
export interface ClaimProof {
  solution: Solution;
  facts: ProofFact[];
}

const WITH_POINTS = tr(
  'Геометрический метод не разбирает плоскость, заданную параллельностью: его признаки параллельности опираются на точки плоскости. ',
);

function refuse(kind: ParallelClaimKind, sentence: string): never {
  throw new SchoolProofError(`${sentence} ${otherMethodsTail(kind, 'synthetic')}`);
}

/** A conclusion step under the stable id its kind's proof ends with. */
/**
 * «K лежит на CD по условию» for each of `points` that the statement places on a segment:
 * the formulas `K ∈ CD` and the sentence that opens the note of the step that uses the point.
 */
function statedPlacements(proof: SchoolProof, points: readonly Pt[]): { lines: string[]; sentence: string } {
  const found = points.flatMap((x) => {
    const placement = proof.statedPlacement(x);
    return placement ? [{ x, placement }] : [];
  });
  return {
    lines: found.map(({ x, placement }) => `${texPoint(x)}\\in ${tex([placement.a, placement.b])}`),
    sentence: found
      .map(({ x, placement }) => tr('{{0}} лежит на {{1}} по условию. ', [name(x), names([placement.a, placement.b])]))
      .join(''),
  };
}

function conclusion(proof: SchoolProof, id: string, title: string, lines: string[], note: string, cues: Cue[]): SolutionStep {
  return { ...proof.step(title, lines, note, cues), id };
}

/** The claim's plane as the proof's points; refused unless it is given by three points. */
function claimPlane(kind: ParallelClaimKind, engine: ParallelEngine, input: SolveInput, key: string): { plane: PlaneRef; display: string } {
  const given = planeOfSlot(input, key);
  if (typeof given === 'string') throw new SchoolProofError(given);
  if (given.form !== 'points') refuse(kind, WITH_POINTS.trim());
  return { plane: engine.plane(given.through.map((p) => engine.proof.point(p.id))), display: given.name.display };
}

/**
 * The school proof of a parallelism or skewness claim that holds (`claims.ts` refused the false
 * ones before any method ran), or a `SchoolProofError` naming what was not found.
 */
export function claimProof(kind: ParallelClaimKind, proof: SchoolProof, input: SolveInput): ClaimProof {
  const engine = new ParallelEngine(
    proof,
    new Set(
      Object.values(input.slots)
        .flat()
        .map((p) => p.id),
    ),
  );
  const points = (key: string): Pt[] => input.slots[key].map((p) => proof.point(p.id));
  switch (kind) {
    case 'prove-lines-parallel':
      return linesParallel(engine, points('l1'), points('l2'));
    case 'prove-line-plane-parallel': {
      const { plane, display } = claimPlane(kind, engine, input, 'plane');
      // The school method first tries with the task's own points (`solveSchool`); the parallel-plane
      // route waits for the pass that sees every point, so a parallel line of criterion-7 that needs
      // an auxiliary point of the scene is found before it.
      const complete = (input.allPoints ?? []).every((p) => proof.points.some((q) => q.id === p.id));
      return linePlane(engine, points('line'), plane, display, complete);
    }
    case 'prove-planes-parallel': {
      const one = claimPlane(kind, engine, input, 'plane1');
      const two = claimPlane(kind, engine, input, 'plane2');
      return planesParallel(engine, one, two);
    }
    case 'prove-lines-skew':
      return linesSkew(engine, points('l1'), points('l2'));
  }
}

function finish(question: string, answerText: string, answerTex: string, proof: Derivation, last: SolutionStep, cues: Cue[]): ClaimProof {
  return {
    solution: { question, steps: [...combineSteps(proof.steps), last], answerText, answerTex, cues, warnings: [] },
    facts: proof.facts,
  };
}

export function linesParallel(engine: ParallelEngine, [a, b]: Pt[], [c, d]: Pt[]): ClaimProof {
  const first = names([a, b]);
  const second = names([c, d]);
  const found = engine.parallel(a, b, c, d);
  if (!found)
    refuse(
      'prove-lines-parallel',
      tr(
        'Геометрический метод не доказывает параллельность прямых {{0}} и {{1}}: цепочки через параллельные рёбра, средние линии и параллелограммы из свойств фигуры и условия он не нашёл.',
        [first, second],
      ),
    );
  const cues: Cue[] = [segmentCue(a, b, 'a'), segmentCue(c, d, 'b')];
  const via = found.via;
  const question = tr('Доказательство: прямые {{0}} и {{1}} параллельны', [first, second]);
  const words = tr('Прямые {{0}} и {{1}} параллельны', [first, second]);
  if (via) {
    // Through an intermediate line the argument ends in the theorem on three parallel lines,
    // which is the conclusion itself: that step closes the proof under the conclusion's name.
    const certificate = `${tex([a, b])}\\parallel ${tex(via)},\\ ${tex(via)}\\parallel ${tex([c, d])}`;
    const steps = combineSteps(found.proof.steps);
    const closing = steps[steps.length - 1];
    return finish(
      question,
      words,
      certificate,
      { steps: steps.slice(0, -1), facts: found.proof.facts },
      { ...closing, id: 'lines-parallel-conclusion', title: words },
      cues,
    );
  }
  const certificate = `${tex([a, b])}\\parallel ${tex([c, d])}`;
  // One step that already states the claim with its reason is the proof; a second step repeating it would only say «shown above».
  const shown = combineSteps(found.proof.steps);
  const only = shown[shown.length - 1];
  if (only && only.lines.length === 1 && only.lines[0] === certificate) {
    return finish(
      question,
      words,
      certificate,
      { steps: shown.slice(0, -1), facts: found.proof.facts },
      { ...only, id: 'lines-parallel-conclusion', title: words },
      cues,
    );
  }
  const last = conclusion(
    engine.proof,
    'lines-parallel-conclusion',
    words,
    [certificate],
    tr('Параллельность доказана выше из свойств фигуры и условия: прямые {{0}} и {{1}} параллельны.', [first, second]),
    cues,
  );
  return finish(question, words, certificate, found.proof, last, cues);
}

/** The points the argument knows to lie in `plane`, with their proofs. */
function pointsIn(engine: ParallelEngine, plane: PlaneRef): { point: Pt; proof: Derivation }[] {
  const out: { point: Pt; proof: Derivation }[] = [];
  const candidates = [...plane.pts, ...engine.known.filter((p) => !plane.pts.some((q) => q.id === p.id || samePoint(p, q)))];
  for (const point of candidates) {
    if (!onPlane(point, plane)) continue;
    const proof = engine.inPlane(point, plane);
    if (proof) out.push({ point, proof });
  }
  return out;
}

function linePlane(engine: ParallelEngine, [m, n]: Pt[], alpha: PlaneRef, display: string, complete: boolean): ClaimProof {
  const kind = 'prove-line-plane-parallel';
  const line = names([m, n]);
  const inside = pointsIn(engine, alpha);
  let best: { p: Pt; q: Pt; proof: Derivation } | null = null;
  for (let i = 0; i < inside.length; i += 1) {
    for (let j = i + 1; j < inside.length; j += 1) {
      const [p, q] = [inside[i], inside[j]];
      if (samePoint(p.point, q.point) || !alongside(p.point, q.point, m, n)) continue;
      const parallel = engine.parallel(m, n, p.point, q.point);
      if (!parallel) continue;
      const proof = join(p.proof, q.proof, parallel.proof);
      if (!best || proof.steps.length < best.proof.steps.length) best = { p: p.point, q: q.point, proof };
    }
  }
  const refusal = (what: string): never =>
    refuse(kind, tr('Геометрический метод не доказывает параллельность прямой {{0}} и плоскости {{1}}: {{2}}', [line, display, what]));
  const offM = best ? engine.notInPlane(m, alpha) : null;
  const offN = best ? engine.notInPlane(n, alpha) : null;
  const off = engine.cheapest([offM, offN], (d) => d.steps);
  if (!best || !off) {
    // The criterion of §7 found no parallel line in the plane: the line may lie in a plane parallel to it.
    const inParallel = complete ? lineInParallelPlane(engine, [m, n], alpha, display) : null;
    if (inParallel) return inParallel;
    if (!best) refusal(tr('в этой плоскости он не нашёл прямую, параллельную {{0}} по свойствам фигуры и условию.', [line]));
    refusal(tr('он не вывел, что прямая не лежит в этой плоскости.'));
  }
  const outside = off === offM ? m : n;
  const { p, q } = best!;
  const trace = tex([p, q]);
  const certificate = `${tex([m, n])}\\parallel ${trace},\\ ${trace}\\subset${planeTex(alpha)},\\ ${texPoint(outside)}\\notin${planeTex(alpha)}`;
  const cues: Cue[] = [planeCue(alpha, 'a'), segmentCue(m, n, 'b'), segmentCue(p, q, 'result')];
  const given = statedPlacements(engine.proof, [p, q]);
  const last = conclusion(
    engine.proof,
    'criterion-7',
    tr('Признак параллельности прямой и плоскости'),
    [
      ...given.lines,
      `${tex([m, n])}\\parallel ${trace},\\quad ${trace}\\subset${planeTex(alpha)}`,
      `${texPoint(outside)}\\notin${planeTex(alpha)}\\ \\Rightarrow\\ ${tex([m, n])}\\parallel${planeTex(alpha)}`,
    ],
    given.sentence +
      tr(
        'Прямая {{0}} не лежит в плоскости {{1}} и параллельна прямой {{2}} этой плоскости. По признаку параллельности прямой и плоскости {{0}} ∥ {{1}}.',
        [line, display, names([p, q])],
      ),
    cues,
  );
  return finish(
    tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [line, display]),
    tr('Прямая {{0}} параллельна плоскости {{1}}', [line, display]),
    certificate,
    join(best!.proof, off!),
    last,
    cues,
  );
}

/**
 * Two parallel faces as a premise: the bases of a prism are parallel by definition, the opposite
 * faces of a box or a cube are not a premise and criterion-9 proves them first. Null when it cannot.
 */
function parallelPlanesPremise(engine: ParallelEngine, own: PlaneRef, other: PlaneRef, byDefinition: boolean): Derivation | null {
  if (byDefinition) return { steps: [], facts: [{ kind: 'planes-parallel', first: own.pts, second: other.pts }] };
  try {
    const proved = planesParallel(engine, { plane: own, display: planeName(own) }, { plane: other, display: planeName(other) });
    return { steps: proved.solution.steps, facts: proved.facts };
  } catch (error) {
    if (error instanceof SchoolProofError) return null;
    throw error;
  } finally {
    engine.claimPlanes = [];
  }
}

/**
 * A line lying in the plane parallel to `alpha` is parallel to `alpha` (criterion-9-line): the
 * planes are two opposite faces, parallel by the definition of a prism or proved for a box and a
 * cube, and the line has two points in the other one. Null when there is no such face.
 */
function lineInParallelPlane(engine: ParallelEngine, [m, n]: Pt[], alpha: PlaneRef, display: string): ClaimProof | null {
  const line = names([m, n]);
  for (const { own, other, proof, byDefinition } of engine.parallelFaces(alpha)) {
    const inM = engine.inPlane(m, other);
    const inN = engine.inPlane(n, other);
    if (!inM || !inN) continue;
    const premise = parallelPlanesPremise(engine, own, other, byDefinition);
    if (!premise) continue;
    const certificate = `${tex([m, n])}\\subset${planeTex(other)},\\ ${planeTex(other)}\\parallel${planeTex(alpha)},\\ ${tex([m, n])}\\cap${planeTex(alpha)}=\\varnothing`;
    const cues: Cue[] = [planeCue(alpha, 'a'), planeCue(other, 'b'), segmentCue(m, n, 'result')];
    const reason = byDefinition
      ? tr('Основания призмы параллельны по определению')
      : tr('Плоскости {{0}} и {{1}} параллельны (доказано выше)', [planeName(other), planeName(alpha)]);
    const given = statedPlacements(engine.proof, [m, n]);
    const last = conclusion(
      engine.proof,
      'criterion-9-line',
      tr('Прямая в параллельной плоскости'),
      [
        ...given.lines,
        `${tex([m, n])}\\subset${planeTex(other)}`,
        `${planeTex(other)}\\parallel${planeTex(alpha)}`,
        `${tex([m, n])}\\cap${planeTex(alpha)}=\\varnothing\\ \\Rightarrow\\ ${tex([m, n])}\\parallel${planeTex(alpha)}`,
      ],
      given.sentence +
        tr('{{0}}; прямая, лежащая в одной из двух параллельных плоскостей, не имеет общих точек с другой, значит, параллельна ей.', [
          reason,
        ]),
      cues,
    );
    return finish(
      tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [line, display]),
      tr('Прямая {{0}} параллельна плоскости {{1}}', [line, display]),
      certificate,
      join(proof, inM, inN, premise),
      last,
      cues,
    );
  }
  return null;
}

function planesParallel(
  engine: ParallelEngine,
  one: { plane: PlaneRef; display: string },
  two: { plane: PlaneRef; display: string },
): ClaimProof {
  const kind = 'prove-planes-parallel';
  const [alpha, beta] = [one.plane, two.plane];
  engine.claimPlanes = [alpha, beta];
  const inAlpha = pointsIn(engine, alpha);
  const inBeta = pointsIn(engine, beta);
  // Each line of α with the parallel line of β the argument proves shortest.
  const pairs: { p: Pt; q: Pt; r: Pt; s: Pt; proof: Derivation }[] = [];
  for (let i = 0; i < inAlpha.length; i += 1) {
    for (let j = i + 1; j < inAlpha.length; j += 1) {
      const [p, q] = [inAlpha[i], inAlpha[j]];
      if (samePoint(p.point, q.point)) continue;
      let best: { r: Pt; s: Pt; proof: Derivation } | null = null;
      for (let k = 0; k < inBeta.length; k += 1) {
        for (let l = k + 1; l < inBeta.length; l += 1) {
          const [r, s] = [inBeta[k], inBeta[l]];
          if (samePoint(r.point, s.point) || !alongside(p.point, q.point, r.point, s.point)) continue;
          const parallel = engine.parallel(p.point, q.point, r.point, s.point);
          if (!parallel) continue;
          const proof = join(p.proof, q.proof, r.proof, s.proof, parallel.proof);
          if (!best || proof.steps.length < best.proof.steps.length) best = { r: r.point, s: s.point, proof };
        }
      }
      if (best) pairs.push({ p: p.point, q: q.point, ...best });
    }
  }
  // Two of those lines through one point of α, not one line.
  let chosen: { o: Pt; x: Pt; y: Pt; first: (typeof pairs)[number]; second: (typeof pairs)[number]; proof: Derivation } | null = null;
  for (let i = 0; i < pairs.length; i += 1) {
    for (let j = i + 1; j < pairs.length; j += 1) {
      const [first, second] = [pairs[i], pairs[j]];
      const o = [first.p, first.q].find((u) => u.id === second.p.id || u.id === second.q.id);
      if (!o) continue;
      const x = first.p.id === o.id ? first.q : first.p;
      const y = second.p.id === o.id ? second.q : second.p;
      if (collinear(y, o, x)) continue;
      const apart = engine.notOnLine(y, o, x) ?? crossingParallels(engine, o, x, y, first, second);
      if (!apart) continue;
      const proof = join(first.proof, second.proof, apart);
      if (!chosen || proof.steps.length < chosen.proof.steps.length) chosen = { o, x, y, first, second, proof };
    }
  }
  if (!chosen)
    refuse(
      kind,
      tr(
        'Геометрический метод не доказывает параллельность плоскостей {{0}} и {{1}}: в первой он не нашёл две пересекающиеся прямые, параллельные прямым второй по свойствам фигуры и условию.',
        [one.display, two.display],
      ),
    );
  // The planes are distinct: a point of one off the other.
  let distinct: { point: Pt; proof: Derivation; offBeta: boolean } | null = null;
  for (const [candidates, plane, offBeta] of [
    [inAlpha, beta, true],
    [inBeta, alpha, false],
  ] as const) {
    for (const { point } of candidates) {
      const proof = engine.notInPlane(point, plane);
      if (proof && (!distinct || proof.steps.length < distinct.proof.steps.length)) distinct = { point, proof, offBeta };
    }
  }
  if (!distinct)
    refuse(
      kind,
      tr('Геометрический метод не доказывает параллельность плоскостей {{0}} и {{1}}: он не вывел, что плоскости различны.', [
        one.display,
        two.display,
      ]),
    );
  const { o, x, y, first, second } = chosen;
  const a1 = tex([first.r, first.s]);
  const b1 = tex([second.r, second.s]);
  const off = `${texPoint(distinct.point)}\\notin${planeTex(distinct.offBeta ? beta : alpha)}`;
  const certificate = `${tex([o, x])}\\parallel ${a1},\\ ${tex([o, y])}\\parallel ${b1},\\ ${off}`;
  const cues: Cue[] = [
    planeCue(alpha, 'a'),
    planeCue(beta, 'b'),
    segmentCue(o, x, 'result'),
    segmentCue(o, y, 'result'),
    segmentCue(first.r, first.s),
    segmentCue(second.r, second.s),
  ];
  const last = conclusion(
    engine.proof,
    'criterion-9',
    tr('Признак параллельности плоскостей'),
    [
      `${tex([o, x])}\\parallel ${a1},\\quad ${tex([o, y])}\\parallel ${b1}`,
      `${tex([o, x])}\\cap ${tex([o, y])}=${texPoint(o)},\\quad ${off}`,
      `${planeTex(alpha)}\\parallel${planeTex(beta)}`,
    ],
    tr(
      'Пересекающиеся в точке {{0}} прямые {{1}} и {{2}} плоскости {{3}} соответственно параллельны прямым {{4}} и {{5}} плоскости {{6}}, а плоскости различны. По признаку параллельности плоскостей они параллельны.',
      [name(o), names([o, x]), names([o, y]), one.display, names([first.r, first.s]), names([second.r, second.s]), two.display],
    ),
    cues,
  );
  return finish(
    tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [one.display, two.display]),
    tr('Плоскости {{0}} и {{1}} параллельны', [one.display, two.display]),
    certificate,
    join(chosen.proof, distinct.proof),
    last,
    cues,
  );
}

/**
 * OX and OY are two lines, not one, because the lines of β parallel to them cross: were they one
 * line, those two would be parallel to it and so parallel or equal to each other.
 */
function crossingParallels(
  engine: ParallelEngine,
  o: Pt,
  x: Pt,
  y: Pt,
  first: { r: Pt; s: Pt },
  second: { r: Pt; s: Pt },
): Derivation | null {
  const common = [first.r, first.s].find((u) => u.id === second.r.id || u.id === second.s.id);
  if (!common) return null;
  const u = first.r.id === common.id ? first.s : first.r;
  const v = second.r.id === common.id ? second.s : second.r;
  if (collinear(v, common, u)) return null;
  const apart = engine.notOnLine(v, common, u);
  if (!apart) return null;
  return engine.lemma(
    tr('Прямые {{0}} и {{1}} не совпадают', [names([o, x]), names([o, y])]),
    [
      `${tex([common, u])}\\cap ${tex([common, v])}=${texPoint(common)},\\quad ${texPoint(v)}\\notin ${tex([common, u])}`,
      `${texPoint(y)}\\notin ${tex([o, x])}`,
    ],
    tr(
      'Прямые {{0}} и {{1}} проходят через точку {{2}}. Если бы они совпадали, параллельные им прямые {{3}} и {{4}} были бы параллельны или совпадали бы, а они пересекаются в точке {{5}}.',
      [names([o, x]), names([o, y]), name(o), names([common, u]), names([common, v]), name(common)],
    ),
    [segmentCue(o, x, 'result'), segmentCue(o, y, 'result'), segmentCue(common, u), segmentCue(common, v)],
    [{ kind: 'not-on-line', point: y, a: o, b: x }],
    [apart],
  );
}

/**
 * Two lines in parallel planes that are not parallel are skew (the lines of two opposite faces:
 * a diagonal of the top of a cube and a diagonal of its bottom). The planes are the opposite
 * faces of the figure, parallel by definition or proved (`parallelPlanesPremise`), so the lines
 * have no common point. They are not parallel because a chord of the second face parallel to the
 * first line — proved by the parallel engine — meets the second line in that face: its ends are
 * vertices of a convex face that alternate with the ends of the second line, or share one; were
 * the lines parallel, two lines of one plane through one point would both be parallel to the first.
 * Null when the figure has no such pair of faces or the chord is not found.
 */
function skewInParallelPlanes(engine: ParallelEngine, l1: Pt[], l2: Pt[]): ClaimProof | null {
  let best: { line: Pt[]; other: Pt[]; own: PlaneRef; face: PlaneRef; p: Pt; q: Pt; off: Pt; proof: Derivation } | null = null;
  for (const [line, far] of [
    [l1, l2],
    [l2, l1],
  ]) {
    const [a, b] = line;
    const [c, d] = far;
    for (const alpha of engine.facesContaining(a, b)) {
      for (const { own, other, byDefinition } of engine.parallelFaces(alpha)) {
        const ring = other.pts;
        const at = (x: Pt): number => ring.findIndex((v) => v.id === x.id);
        if (at(c) < 0 || at(d) < 0) continue;
        const ends = [engine.inPlane(a, own), engine.inPlane(b, own), engine.inPlane(c, other), engine.inPlane(d, other)];
        if (ends.some((e) => !e)) continue;
        for (let i = 0; i < ring.length; i += 1) {
          for (let j = i + 1; j < ring.length; j += 1) {
            const [p, q] = [ring[i], ring[j]];
            if ((p.id === c.id && q.id === d.id) || (p.id === d.id && q.id === c.id)) continue;
            // The chords meet: one shared end, or the ends of one alternate around the face.
            const between = (x: Pt): boolean => at(x) > i && at(x) < j;
            const shared = [c, d].some((x) => x.id === p.id || x.id === q.id);
            if (!shared && between(c) === between(d)) continue;
            const off = [c, d].find((x) => x.id !== p.id && x.id !== q.id)!;
            if (collinear(off, p, q)) continue;
            const parallel = engine.parallel(a, b, p, q);
            if (!parallel) continue;
            const apart = engine.notOnLine(off, p, q);
            if (!apart) continue;
            const premise = parallelPlanesPremise(engine, own, other, byDefinition);
            if (!premise) continue;
            const proof = join(...(ends as Derivation[]), premise, parallel.proof, apart);
            if (!best || proof.steps.length < best.proof.steps.length) best = { line, other: far, own, face: other, p, q, off, proof };
          }
        }
      }
    }
  }
  if (!best) return null;
  const { line, other, own, face, p, q, off } = best;
  const [a, b] = line;
  const [c, d] = other;
  const first = names(line);
  const second = names(other);
  const meet = engine.lemma(
    tr('Прямые {{0}} и {{1}} пересекаются', [names([p, q]), second]),
    [
      `${tex([p, q])}\\parallel ${tex(line)},\\quad ${texPoint(off)}\\notin ${tex([p, q])}`,
      `${tex([p, q])}\\cap ${tex(other)}\\ne\\varnothing`,
    ],
    tr(
      'Отрезки {{0}} и {{1}} — хорды выпуклой грани {{2}}: {{3}}, поэтому они пересекаются. Прямые различны: {{4}} не лежит на {{5}}. Значит, {{6}} не параллельна {{7}}.',
      [
        names([p, q]),
        second,
        planeName(face),
        [c, d].some((x) => x.id === p.id || x.id === q.id)
          ? tr('у них общий конец')
          : tr('концы одного лежат по разные стороны от другого'),
        name(off),
        names([p, q]),
        names([p, q]),
        second,
      ],
    ),
    [planeCue(face, 'b'), segmentCue(p, q, 'result'), segmentCue(c, d, 'b')],
    [{ kind: 'chords-meet', a: p, b: q, c, d }],
  );
  const certificate = `${tex(line)}\\subset${planeTex(own)},\\ ${tex(other)}\\subset${planeTex(face)},\\ ${planeTex(own)}\\parallel${planeTex(face)},\\ ${tex(line)}\\nparallel ${tex(other)}`;
  const cues: Cue[] = [planeCue(own, 'a'), planeCue(face, 'b'), segmentCue(a, b, 'a'), segmentCue(c, d, 'b')];
  const last = conclusion(
    engine.proof,
    'skew-criterion',
    tr('Скрещивающиеся прямые в параллельных плоскостях'),
    [
      `${tex(line)}\\subset${planeTex(own)},\\quad ${tex(other)}\\subset${planeTex(face)},\\quad ${planeTex(own)}\\parallel${planeTex(face)}`,
      `${tex([p, q])}\\parallel ${tex(line)},\\quad ${tex([p, q])}\\cap ${tex(other)}\\ne\\varnothing\\ \\Rightarrow\\ ${tex(line)}\\nparallel ${tex(other)}`,
    ],
    tr(
      'Прямая {{0}} лежит в плоскости {{1}}, а {{2}} — в параллельной ей плоскости {{3}}, поэтому общих точек у прямых нет. Они не параллельны: {{4}} ∥ {{5}} и пересекает {{6}}. Непараллельные прямые без общих точек скрещиваются.',
      [first, planeName(own), second, planeName(face), names([p, q]), first, second],
    ),
    cues,
  );
  return finish(
    tr('Доказательство: прямые {{0}} и {{1}} скрещиваются', [first, second]),
    tr('Прямые {{0}} и {{1}} скрещиваются', [first, second]),
    certificate,
    join(best.proof, meet),
    last,
    cues,
  );
}

export function linesSkew(engine: ParallelEngine, l1: Pt[], l2: Pt[]): ClaimProof {
  const kind = 'prove-lines-skew';
  let best: { a: Pt; b: Pt; c: Pt; d: Pt; plane: PlaneRef; x: Pt; y: Pt; proof: Derivation } | null = null;
  for (const [[a, b], [c, d]] of [
    [l1, l2],
    [l2, l1],
  ]) {
    const planes = engine.facesContaining(a, b);
    for (const x of [c, d]) planes.push(engine.plane([a, b, x]));
    const meeting = [
      c,
      d,
      ...engine.known.filter((p) => p.id !== c.id && p.id !== d.id && collinear(p, c, d) && !samePoint(p, c) && !samePoint(p, d)),
    ];
    for (const plane of planes) {
      const ends = [engine.inPlane(a, plane), engine.inPlane(b, plane)];
      if (ends.some((e) => !e)) continue;
      for (const x of meeting) {
        if (!onPlane(x, plane)) continue;
        const on = engine.onLine(x, c, d);
        const inside = on && engine.inPlane(x, plane);
        if (!on || !inside) continue;
        const offLine = engine.notOnLine(x, a, b);
        if (!offLine) continue;
        for (const y of [c, d]) {
          if (samePoint(x, y) || onPlane(y, plane)) continue;
          const outside = engine.notInPlane(y, plane);
          if (!outside) continue;
          const proof = join(...(ends as Derivation[]), on, inside, offLine, outside);
          if (!best || proof.steps.length < best.proof.steps.length) best = { a, b, c, d, plane, x, y, proof };
        }
      }
    }
  }
  const first = names(l1);
  const second = names(l2);
  if (!best) {
    // No plane through one line that the other crosses: the lines of two opposite faces.
    const opposite = skewInParallelPlanes(engine, l1, l2);
    if (opposite) return opposite;
  }
  if (!best)
    refuse(
      kind,
      tr(
        'Геометрический метод не доказывает, что прямые {{0}} и {{1}} скрещиваются: плоскости через одну из них, которую другая пересекала бы в точке вне первой, он не нашёл.',
        [first, second],
      ),
    );
  const { a, b, c, d, plane, x, y } = best;
  const certificate = `${tex([a, b])}\\subset${planeTex(plane)},\\ ${tex([c, d])}\\cap${planeTex(plane)}=${texPoint(x)},\\ ${texPoint(x)}\\notin ${tex([a, b])}`;
  const cues: Cue[] = [planeCue(plane), segmentCue(l1[0], l1[1], 'a'), segmentCue(l2[0], l2[1], 'b'), pointCue(x, 'result')];
  const last = conclusion(
    engine.proof,
    'skew-criterion',
    tr('Признак скрещивающихся прямых'),
    [
      `${tex([a, b])}\\subset${planeTex(plane)},\\quad ${texPoint(x)}\\in${planeTex(plane)}`,
      `${texPoint(y)}\\notin${planeTex(plane)},\\quad ${texPoint(x)}\\notin ${tex([a, b])}`,
    ],
    tr(
      'Прямая {{0}} лежит в плоскости {{1}}, а прямая {{2}} пересекает эту плоскость в точке {{3}} (её точка {{4}} вне плоскости), не лежащей на {{5}}. По признаку скрещивающихся прямых {{6}} и {{7}} скрещиваются.',
      [names([a, b]), planeName(plane), names([c, d]), name(x), name(y), names([a, b]), first, second],
    ),
    cues,
  );
  return finish(
    tr('Доказательство: прямые {{0}} и {{1}} скрещиваются', [first, second]),
    tr('Прямые {{0}} и {{1}} скрещиваются', [first, second]),
    certificate,
    best.proof,
    last,
    [segmentCue(l1[0], l1[1], 'a'), segmentCue(l2[0], l2[1], 'b')],
  );
}
