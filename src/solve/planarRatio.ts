import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * The planar ratio engine: a bounded school derivation of an affine ratio inside one plane —
 * a face, a diagonal section, a projection plane or a median plane.
 *
 * The question is the one a textbook answers with a “auxiliary drawing”: in which ratio does a
 * line of the plane cut a segment of it (`UK : KV`, K on the line), or what is the ratio of two
 * parallel segments. The answer is assembled from a closed list of lemmas (D-091), each one
 * step with its own face-on view (D-060):
 *
 * - L2 parallelogram: two pairs of parallel sides give equal opposite sides; and its converse,
 *   one pair of opposite sides equal and parallel makes the other pair parallel and equal;
 * - L3 Thales / “pyramid” (a midline when the ratio is 1 : 2) and L4 hourglass: two lines
 *   through a point O cut by two parallels give similar triangles — by two angles when the
 *   parallel is known, or by two sides and the angle between them when `OA : OA′ = OB : OB′`
 *   is known, and then the parallel is what the similarity proves;
 * - L4′ the diagonals of a parallelogram bisect each other;
 * - L5 a sum along one line (`AE = AD + DE`), written inside the step that uses it;
 * - L6 at most one auxiliary line, when nothing reaches the ratio without it: through an end
 *   of the segment or a known point of the cutting line, parallel to a line that carries known
 *   lengths, marked where the lines of the carrier cut it.
 *
 * A continuation — the cutting line or the segment's own line extended to another line of the
 * carrier — is a point read off the drawing, not a lemma; the engine adds it when a derivation
 * needs it, and the shape prices it (§4.2).
 *
 * Coordinates only choose candidates and certify: every length relation and every parallel
 * the engine prints is checked exactly (`radEq`, `vParallel`) before it is written, and a
 * disagreement is a refusal, never a step (D-069).
 *
 * What the engine may take as known is explicit. A point is known by its provenance — a
 * vertex, a point the statement divides a segment with, or a point a construction built on a
 * line — and it lies on a line only when that provenance says so: three points that happen to
 * be collinear in coordinates are not collinear for the argument. A parallel is a premise
 * (the caller's, with its reason), a construction (“by construction”), the figure's definition
 * (`parallelSegmentsReason`), or a carrier that is a parallelogram by definition. Lengths are
 * values in units of one parallel family — `BP = D₁C₁ = CD = 2·CM` — and units are equated
 * only by the figure's definition (equal parallel segments it states) or by a lemma.
 *
 * The engine has no consumer of its own: the geometric method's ratio and length (D), the
 * projection route (E) and the ratio on a meeting of lines (F1) call it with the carrier they
 * chose, and turn the derivations it returns into routes when they differ in auxiliary objects.
 */

import { crossLines } from '../geometry/cross';
import { displayName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, type Rad, radAbs, radAdd, radDiv, radEq, radIsZero, radMul, radSign, radSub } from '../math/rad';
import { type V3, insideConvex, vApprox, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vSub } from '../math/vec3';
import { parallelSegmentsReason, type FigureReading } from './figureParallels';
import { freshPointName, MEETING_POINT_NAMES } from './helpers';
import { STEP_WEIGHT, type StepKind } from './routes';
import { texPoint } from './tracePrimitives';
import { faceView, lookAcross } from './stepViews';
import { type Cue, type Pt, type SolutionStep, type StepView, fitNote } from './types';

// ─────────────────────────────── the interface ───────────────────────────────

/** A plane the argument draws in: its corners in the naming order. */
export interface CarrierRef {
  kind: 'face' | 'section' | 'projection' | 'median';
  points: Pt[];
  /**
   * Set when the carrier is a parallelogram by definition — a diagonal section of a prism —
   * with the words that say why (“BB₁ ∥ DD₁ and BB₁ = DD₁”). Its opposite sides are then
   * parallel and equal premises. A face of a template figure needs none: the figure's own
   * definition says that.
   */
  parallelogram?: string;
  /**
   * A diagonal section of the figure's catalogue (`standardSections.ts`), the user term “diagonal section” wherever the trace method names it so too. Any other section is a plain “section”.
   */
  diagonal?: true;
}

/**
 * Where a known point comes from. `on` is the line the point was cut on (an edge line, a
 * diagonal): the point lies on it, and on the line of its construction, by definition.
 */
export type PointHow =
  | { kind: 'vertex' }
  /** The statement's point of the line AB with `AX = share · AB` (a signed share). */
  | { kind: 'given'; on: [Pt, Pt]; share: Rad }
  /** A trace through two known points, cut on `on`, drawn in `carrier`. */
  | { kind: 'join'; through: [Pt, Pt]; on: [Pt, Pt]; carrier: CarrierRef }
  /**
   * A trace through one known point parallel to `along`, cut on `on`, drawn in `carrier`. `named` is the
   * segment its step printed as the one it is parallel to (a premise line, an edge, a trace drawn before):
   * the only parallel a derivation may call «as the trace was drawn».
   */
  | { kind: 'parallel'; through: Pt; along: [Pt, Pt]; on: [Pt, Pt]; carrier: CarrierRef; named?: [Pt, Pt] };

export interface KnownPoint {
  point: Pt;
  how: PointHow;
}

/** A parallel the caller already proved, with the words of its reason. */
export interface ParallelPremise {
  first: [Pt, Pt];
  second: [Pt, Pt];
  reason: string;
}

type PlanarTarget =
  /** `from K : K to`, for a known point K whose provenance puts it on the line of the segment. */
  | { kind: 'division'; from: Pt; point: Pt; to: Pt }
  /** `first : second` for two parallel segments. */
  | { kind: 'parallel-segments'; first: [Pt, Pt]; second: [Pt, Pt] };

export interface PlanarRatioInput {
  /** The plane of the target. The lemmas may also stand in the carriers of the points' provenance. */
  carrier: CarrierRef;
  points: KnownPoint[];
  /** The template reading, for the parallels and equal segments the figure states. */
  figure: FigureReading | null;
  parallels?: ParallelPremise[];
  /** Every point of the task, so that an auxiliary letter never repeats one. */
  names?: Pt[];
  target: PlanarTarget;
  /**
   * A second division by the same point: the meeting of two lines read on both of them
   * (`concurrencySchool.ts`). It is derived in the same argument, so a lemma both use is one
   * step whose ratio line carries both ratios, and an auxiliary line is drawn once.
   */
  also?: Extract<PlanarTarget, { kind: 'division' }>;
  /** The bound on lemmas in one derivation; 4 unless a test asks otherwise. */
  maxLemmas?: number;
  /**
   * Close a `parallel-segments` target the textbook's way (§8, example 5) when the last relation is
   * a sum along one line with the second segment as a part: the lengths are written as
   * multiples of x = first and y = second, and the sum is the linear equation solved for x : y.
   */
  equation?: boolean;
  /**
   * False: no auxiliary line (L6) is tried. The auxiliary lines are most of the search time of a
   * refusal; a caller that tries many planes or traces for one ratio passes it for all but its first choice.
   */
  auxiliaryLine?: boolean;
}

/** One printed fact, kept structured so that a test can check it without reading TeX. */
export type PlanarClaim =
  | { kind: 'ratio'; first: [Pt, Pt]; second: [Pt, Pt]; value: Rad }
  | { kind: 'parallel'; first: [Pt, Pt]; second: [Pt, Pt] }
  /** `middle` lies between the ends of `whole`: `whole = whole[0]middle + middle whole[1]`. */
  | { kind: 'between'; whole: [Pt, Pt]; middle: Pt };

interface SymmetricLanding {
  point: Pt;
  edge: [Pt, Pt];
  stepId: string;
  lines: string[];
  title: string;
}

export interface PlanarDerivation {
  /** The lemma steps, each after the steps it rests on. */
  steps: SolutionStep[];
  /** The target ratio. */
  value: Rad;
  /**
   * One `StepKind` per step (`R1`'s §4.2 tags: `lemma`, `aux-line`, a continuation's
   * `outside-point` or `trace`), plus an `outside-point` for each point of the auxiliary line
   * that falls outside the carrier.
   */
  shape: StepKind[];
  /** The lines a closing step prints: the sums and the chain that end in the ratio. */
  closing: string[];
  /** The closing lines solve a linear equation (input `equation`): the caller's closing step is a `linear-equation`. */
  equation?: true;
  /** The ratio and the closing lines of the input's `also` division, when it has one. */
  also?: { value: Rad; closing: string[] };
  /** Claims printed before the final substitution for the target ratio. */
  stepClaims: PlanarClaim[];
  /** A direct edge landing whose midpoint has already been proved in the preceding steps. */
  symmetricLandings: SymmetricLanding[];
  claims: PlanarClaim[];
  /** The points the derivation added — on its auxiliary line, or continuations — already named. */
  aux: Pt[];
}

export type PlanarRatioResult =
  | { ok: true; derivations: PlanarDerivation[] }
  /** `limited`: some derivation was cut by the lemma bound; otherwise no lemma applies at all. */
  | { ok: false; error: string; limited: boolean };

const MAX_LEMMAS = 4;
/** At most this many derivations come back; they differ in the auxiliary line or continuation. */
const MAX_DERIVATIONS = 3;
const MISMATCH = tr('Построение для отношения не совпало с точной геометрией.');

// ─────────────────────────────── the coefficient algebra ───────────────────────────────
//
// A length is `coef · unit`. Every operation on a coefficient goes through these few
// functions. The unknown of §8, example 5 does not reach them: its equation `3x = y + x/2` is the
// sum L5 with the target's second segment as a part, and that sum is already a constant
// relation (`CM = CT − MT`). The equation is how the closing writes it (`equationClosing`),
// with every length a multiple of x = the first segment and y = the second.

const coefTimes = (a: Rad, b: Rad): Rad => radMul(a, b);
const coefOver = (a: Rad, b: Rad): Rad | null => (radIsZero(b) ? null : radDiv(a, b));
const coefPlusOne = (a: Rad): Rad => radAdd(a, RAD_ONE);
const coefOneMinus = (a: Rad): Rad => radSub(RAD_ONE, a);

// ─────────────────────────────── internal model ───────────────────────────────

type Seg = readonly [string, string];
const segKey = (s: Seg): string => (s[0] < s[1] ? `${s[0]}|${s[1]}` : `${s[1]}|${s[0]}`);

/** Why two lines are parallel. */
type Why =
  | { kind: 'construction' }
  | { kind: 'premise'; text: string }
  | { kind: 'figure'; text: string; first: Seg; second: Seg }
  | { kind: 'carrier'; carrier: CarrierRef };

interface Line {
  members: string[];
}

type Source =
  | { kind: 'given' }
  | { kind: 'definition' }
  | { kind: 'lemma'; use: string; pair: number }
  /**
   * L5: `third = expr = coef · ref`, from the known ratio of the other two segments. `expr` is
   * written when the step is: an auxiliary point is lettered only after the search.
   */
  | { kind: 'sum'; whole: Seg; middle: string; expr: () => string; premise: Path };

/** `|a| = coef · |b|`. */
interface Edge {
  a: Seg;
  b: Seg;
  coef: Rad;
  source: Source;
  lemmas: ReadonlySet<string>;
  /** `segKey(a)` and `segKey(b)`, kept because the path search asks for them at every step. */
  ka: string;
  kb: string;
}

interface Hop {
  edge: Edge;
  forward: boolean;
}
/** `|from| = coef · |to|`. */
interface Path {
  from: Seg;
  to: Seg;
  hops: Hop[];
  coef: Rad;
  lemmas: ReadonlySet<string>;
}

interface Similar {
  kind: 'similar';
  id: string;
  o: string;
  a: string;
  b: string;
  a2: string;
  b2: string;
  hourglass: boolean;
  carrier: CarrierRef;
  /**
   * Why `AB ∥ A′B′`, or null when nothing states it and it is exactly true: then the triangles
   * are similar by two sides and the angle between them once `OA : OA′ = OB : OB′` is known,
   * and the parallel is what the similarity proves.
   */
  why: Why | null;
  /** `[OA, OA′]`, `[OB, OB′]`, `[AB, A′B′]`: every pair has the ratio of the similarity. */
  pairs: [Seg, Seg][];
}
interface Quad {
  kind: 'parallelogram' | 'bisect';
  id: string;
  corners: [string, string, string, string];
  /** Why each pair of opposite sides is parallel; null for the pair the converse proves. */
  whys: [Why | null, Why | null];
  carrier: CarrierRef;
  o?: string;
  pairs: [Seg, Seg][];
}
type Config = Similar | Quad;

interface Use {
  config: Config;
  premise?: Path;
  k?: Rad;
  used: Set<number>;
  /** The lemmas it rests on, itself included. */
  lemmas?: ReadonlySet<string>;
  /** Fired by two sides and the angle: `premise` and `second` are the two known side pairs. */
  second?: Path;
  /** The similarity (by two sides and the angle) that proved this one's parallel. */
  parallelFrom?: string;
  /** Written the other way round: the argument first reads the second triangle's side. */
  flipped?: boolean;
  /** The pair the argument first reads; a similarity names its triangles from that line. */
  firstPair?: number;
}

class Defect extends Error {}

interface Run {
  derivation: PlanarDerivation | null;
  limited: boolean;
  missing: string;
  /** The known points on the cutting line of a division target, for the auxiliary line. */
  cutting: string[];
  /** The lines that carry three or more known points: where an auxiliary line may be cut. */
  long: string[][];
}

// ─────────────────────────────── the engine ───────────────────────────────

class Engine {
  readonly pts = new Map<string, Pt>();
  private readonly hows = new Map<string, PointHow>();
  private readonly lines: Line[] = [];
  private readonly statements: { a: number; b: number; why: Why }[] = [];
  private readonly parallelMemo = new Map<string, Why | null>();
  private readonly carriers: CarrierRef[] = [];
  private readonly edges: Edge[] = [];
  private readonly adjacency = new Map<string, Edge[]>();
  private readonly parent = new Map<string, string>();
  private readonly pathMemo = new Map<string, Path | null>();
  readonly uses = new Map<string, Use>();
  /** Parallels proved by a similarity, by the pair of lines: the use that proved them. */
  private readonly proved = new Map<string, string>();
  private readonly configs: Config[] = [];
  private readonly triples: { x: string; y: string; z: string; fired: boolean }[] = [];
  limited = false;

  constructor(
    private readonly input: PlanarRatioInput,
    private readonly max: number,
    aux: readonly KnownPoint[],
  ) {
    const known = [...input.points, ...aux];
    for (const { point, how } of known) {
      if ([...this.pts.values()].some((other) => vEq(other.position, point.position))) throw new Defect(MISMATCH);
      this.pts.set(point.id, point);
      this.hows.set(point.id, how);
    }
    this.addCarrier(input.carrier);
    for (const { how } of known) if (how.kind === 'join' || how.kind === 'parallel') this.addCarrier(how.carrier);
    this.buildLines(known);
    this.buildParallels(known);
    this.buildEdges(known);
    this.buildConfigs();
  }

  // ─── points, lines, carriers ───

  private at(id: string): V3 {
    return this.pts.get(id)!.position;
  }

  /*
   * Floating-point copies of the positions, for rejecting candidates only: exact radical
   * arithmetic is what the search spends its time on, and most pairs of lines it looks at are
   * nowhere near parallel. A candidate the floats keep is still confirmed exactly.
   */
  private readonly approx = new Map<string, [number, number, number]>();
  private near(id: string): [number, number, number] {
    if (!this.approx.has(id)) this.approx.set(id, vApprox(this.at(id)));
    return this.approx.get(id)!;
  }

  /** `q − p` and `t − r` may be equal (`same`) or parallel: the floats cannot rule it out. */
  private mayMatch(p: string, q: string, r: string, t: string, same: boolean): boolean {
    const a = this.near(p),
      b = this.near(q),
      c = this.near(r),
      d = this.near(t);
    const u0 = b[0] - a[0],
      u1 = b[1] - a[1],
      u2 = b[2] - a[2],
      v0 = d[0] - c[0],
      v1 = d[1] - c[1],
      v2 = d[2] - c[2];
    const scale = Math.max(1, Math.abs(u0), Math.abs(u1), Math.abs(u2), Math.abs(v0), Math.abs(v1), Math.abs(v2));
    if (same) {
      const bound = 1e-9 * scale;
      return Math.abs(u0 - v0) <= bound && Math.abs(u1 - v1) <= bound && Math.abs(u2 - v2) <= bound;
    }
    const tolerance = 1e-9 * scale * scale;
    return Math.abs(u1 * v2 - u2 * v1) <= tolerance && Math.abs(u2 * v0 - u0 * v2) <= tolerance && Math.abs(u0 * v1 - u1 * v0) <= tolerance;
  }

  private need(point: Pt): string {
    if (!this.pts.has(point.id)) throw new Defect(MISMATCH);
    return point.id;
  }

  private addCarrier(carrier: CarrierRef): void {
    if (this.carriers.some((known) => known.points.map((p) => p.id).join() === carrier.points.map((p) => p.id).join())) return;
    if (!carrierNormal(carrier)) throw new Defect(MISMATCH);
    this.carriers.push(carrier);
  }

  private readonly normals = new Map<CarrierRef, V3>();

  /** The carrier whose plane holds every point, or null: a lemma needs a plane to be drawn in. */
  carrierOf(ids: readonly string[]): CarrierRef | null {
    return (
      this.carriers.find((carrier) => {
        let normal = this.normals.get(carrier);
        if (!normal) this.normals.set(carrier, (normal = carrierNormal(carrier)!));
        return ids.every((id) => radIsZero(vDot(vSub(this.at(id), carrier.points[0].position), normal)));
      }) ?? null
    );
  }

  /**
   * The lines, from provenance alone: a statement «X lies on AB» joins X to AB's line, and two
   * statements that share two points are one line. Every other pair of points is a line of
   * two, on which nothing else is known to lie.
   */
  private buildLines(known: readonly KnownPoint[]): void {
    const groups: string[][] = [];
    // Through a point there is one parallel to a line: points built that way are on one line.
    const parallels = new Map<string, string[]>();
    for (const { point, how } of known) {
      if (how.kind === 'vertex') continue;
      groups.push([this.need(how.on[0]), this.need(how.on[1]), point.id]);
      if (how.kind === 'join') groups.push([this.need(how.through[0]), this.need(how.through[1]), point.id]);
      if (how.kind === 'parallel') {
        const key = `${this.need(how.through)}∥${segKey([this.need(how.along[0]), this.need(how.along[1])])}`;
        parallels.set(key, [...(parallels.get(key) ?? [how.through.id]), point.id]);
      }
    }
    groups.push(...parallels.values());
    const lines = groups.map((group) => [...new Set(group)]).filter((group) => group.length >= 2);
    for (let merged = true; merged;) {
      merged = false;
      for (let i = 0; i < lines.length && !merged; i += 1) {
        for (let j = i + 1; j < lines.length && !merged; j += 1) {
          if (lines[i].filter((id) => lines[j].includes(id)).length < 2) continue;
          lines[i] = [...new Set([...lines[i], ...lines[j]])];
          lines.splice(j, 1);
          merged = true;
        }
      }
    }
    for (const members of lines) {
      const [p, q] = members;
      if (!members.every((id) => vParallel(vSub(this.at(id), this.at(p)), vSub(this.at(q), this.at(p))))) throw new Defect(MISMATCH);
      this.lines.push({ members });
    }
    const ids = [...this.pts.keys()];
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        if (!this.lines.some((line) => line.members.includes(ids[i]) && line.members.includes(ids[j])))
          this.lines.push({ members: [ids[i], ids[j]] });
      }
    }
  }

  /** For each pair of points, the first line that holds both: built once, when the lines are final. */
  private lineIndex: Map<string, Map<string, number>> | null = null;
  lineOf(p: string, q: string): number {
    if (!this.lineIndex) {
      this.lineIndex = new Map();
      this.lines.forEach(({ members }, index) => {
        for (const [x, y] of pairsOf(members)) {
          const [low, high] = x < y ? [x, y] : [y, x];
          let row = this.lineIndex!.get(low);
          if (!row) this.lineIndex!.set(low, (row = new Map()));
          if (!row.has(high)) row.set(high, index);
        }
      });
    }
    if (p === q) return this.lines.findIndex((line) => line.members.includes(p));
    return (p < q ? this.lineIndex.get(p)?.get(q) : this.lineIndex.get(q)?.get(p)) ?? -1;
  }

  members(line: number): string[] {
    return this.lines[line].members;
  }
  long(): string[][] {
    return this.lines.filter((line) => line.members.length >= 3).map((line) => line.members);
  }

  private state(a: number, b: number, why: Why): void {
    const [p, q, r, s] = [...this.lines[a].members.slice(0, 2), ...this.lines[b].members.slice(0, 2)];
    if (a === b || !vParallel(vSub(this.at(q), this.at(p)), vSub(this.at(s), this.at(r)))) throw new Defect(MISMATCH);
    this.statements.push({ a, b, why });
  }

  private buildParallels(known: readonly KnownPoint[]): void {
    for (const { point, how } of known) {
      if (how.kind !== 'parallel') continue;
      this.state(this.lineOf(how.through.id, point.id), this.lineOf(this.need(how.along[0]), this.need(how.along[1])), {
        kind: 'construction',
      });
    }
    for (const premise of this.input.parallels ?? []) {
      const first = this.lineOf(this.need(premise.first[0]), this.need(premise.first[1]));
      const second = this.lineOf(this.need(premise.second[0]), this.need(premise.second[1]));
      this.state(first, second, { kind: 'premise', text: premise.reason });
    }
    for (const carrier of this.carriers) {
      if (!carrier.parallelogram) continue;
      const [p, q, r, s] = carrier.points.map((point) => this.need(point));
      this.state(this.lineOf(p, q), this.lineOf(s, r), { kind: 'carrier', carrier });
      this.state(this.lineOf(q, r), this.lineOf(p, s), { kind: 'carrier', carrier });
    }
  }

  private readonly vertexIndices = new Map<string, number>();
  private vertexIndex(id: string): number {
    const { figure } = this.input;
    if (!figure || this.hows.get(id)?.kind !== 'vertex') return -1;
    if (!this.vertexIndices.has(id))
      this.vertexIndices.set(
        id,
        figure.vertices.findIndex((v) => vEq(v, this.at(id))),
      );
    return this.vertexIndices.get(id)!;
  }

  private vertexName = (index: number): string => {
    const at = this.input.figure?.vertices[index];
    const point = at && [...this.pts.values(), ...(this.input.names ?? [])].find((candidate) => vEq(candidate.position, at));
    return point ? displayName(point.name) : '';
  };

  /** The figure's own reason for two vertex segments, or null. */
  private figureReason(first: Seg, second: Seg): string | null {
    const figure = this.input.figure;
    const f = first.map((id) => this.vertexIndex(id)),
      s = second.map((id) => this.vertexIndex(id));
    if (!figure || [...f, ...s].some((index) => index < 0)) return null;
    return parallelSegmentsReason(figure, [f[0], f[1]], [s[0], s[1]], this.vertexName);
  }

  /** Why two lines are parallel, or null when the argument may not say so. */
  parallel(a: number, b: number): Why | null {
    if (a === b) return null;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (this.parallelMemo.has(key)) return this.parallelMemo.get(key)!;
    // A statement was certified when it was made; the figure speaks only about its vertices.
    let why = this.statements.find((st) => (st.a === a && st.b === b) || (st.a === b && st.b === a))?.why ?? null;
    const vertexPairs = (line: number) => pairsOf(this.lines[line].members.filter((id) => this.vertexIndex(id) >= 0));
    const first = why ? [] : vertexPairs(a),
      second = first.length > 0 ? vertexPairs(b) : [];
    if (
      second.length > 0 &&
      this.mayMatch(first[0][0], first[0][1], second[0][0], second[0][1], false) &&
      vParallel(vSub(this.at(first[0][1]), this.at(first[0][0])), vSub(this.at(second[0][1]), this.at(second[0][0])))
    ) {
      for (const f of first) {
        for (const g of second) {
          const text = this.figureReason(f, g);
          if (text !== null) {
            why = { kind: 'figure', text, first: f, second: g };
            break;
          }
        }
        if (why) break;
      }
    }
    this.parallelMemo.set(key, why);
    return why;
  }

  /** The pairs of lines the argument may call parallel: stated ones, and lines through two vertices each. */
  private parallelCandidates(): [number, number][] {
    const pairs: [number, number][] = this.statements.map((st) => [st.a, st.b]);
    const figureLines = this.lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.members.filter((id) => this.vertexIndex(id) >= 0).length >= 2)
      .map(({ index }) => index);
    for (let i = 0; i < figureLines.length; i += 1)
      for (let j = i + 1; j < figureLines.length; j += 1) pairs.push([figureLines[i], figureLines[j]]);
    return pairs;
  }

  // ─── length relations ───

  private find(key: string): string {
    let root = key;
    while (this.parent.has(root) && this.parent.get(root) !== root) root = this.parent.get(root)!;
    return root;
  }

  private addEdge(a: Seg, b: Seg, coef: Rad, source: Source, lemmas: ReadonlySet<string>): void {
    const ka = segKey(a),
      kb = segKey(b);
    if (ka === kb) return;
    this.certifyRatio(a, b, coef);
    const edge: Edge = { a, b, coef, source, lemmas, ka, kb };
    this.edges.push(edge);
    for (const key of [ka, kb]) this.adjacency.set(key, [...(this.adjacency.get(key) ?? []), edge]);
    const [ra, rb] = [this.find(ka), this.find(kb)];
    if (ra !== rb) this.parent.set(ra, rb);
    this.pathMemo.clear();
  }

  certifyRatio(a: Seg, b: Seg, coef: Rad): void {
    const la = vLenSq(vSub(this.at(a[1]), this.at(a[0]))),
      lb = vLenSq(vSub(this.at(b[1]), this.at(b[0])));
    if (radSign(coef) <= 0 || !radEq(la, radMul(radMul(coef, coef), lb))) throw new Defect(MISMATCH);
  }

  /** The cheapest known relation `|from| = coef · |to|`: fewest lemmas, then fewest hops. */
  path(from: Seg, to: Seg): Path | null {
    const start = segKey(from),
      goal = segKey(to);
    const memoKey = `${start}>${goal}`;
    if (this.pathMemo.has(memoKey)) return this.pathMemo.get(memoKey)!;
    let found: Path | null = null;
    if (start === goal) found = { from, to, hops: [], coef: RAD_ONE, lemmas: new Set() };
    else if (this.find(start) === this.find(goal)) {
      // Fewest lemmas, then fewest hops; the first of equal candidates in the order they were
      // reached wins, so the search keeps its candidates in a `Map` and scans it in that order.
      const best = new Map<string, { path: Path; done: boolean }>([
        [start, { path: { from, to: from, hops: [], coef: RAD_ONE, lemmas: new Set() }, done: false }],
      ]);
      for (;;) {
        let node: string | null = null;
        let slot: { path: Path; done: boolean } | null = null;
        for (const [key, candidate] of best) {
          if (candidate.done) continue;
          if (slot === null || better(candidate.path, slot.path)) {
            node = key;
            slot = candidate;
          }
        }
        if (node === null || slot === null) break;
        const here = slot.path;
        if (node === goal) {
          // The coefficient is exact radical arithmetic: worked out once, for the path chosen.
          let coef: Rad | null = RAD_ONE;
          for (const { edge, forward } of here.hops) coef = coef && (forward ? coefTimes(coef, edge.coef) : coefOver(coef, edge.coef));
          if (coef) found = { ...here, to, coef };
          break;
        }
        slot.done = true;
        for (const edge of this.adjacency.get(node) ?? []) {
          const forward = edge.ka === node;
          const nextKey = forward ? edge.kb : edge.ka;
          const existing = best.get(nextKey);
          if (existing?.done) continue;
          // The union is only needed when the edge brings a lemma the path lacks.
          const lemmas = edge.lemmas.size === 0 ? here.lemmas : new Set([...here.lemmas, ...edge.lemmas]);
          const hops = here.hops.length + 1;
          if (
            existing &&
            !(lemmas.size < existing.path.lemmas.size || (lemmas.size === existing.path.lemmas.size && hops < existing.path.hops.length))
          )
            continue;
          const candidate: Path = { from, to: forward ? edge.b : edge.a, hops: [...here.hops, { edge, forward }], coef: RAD_ONE, lemmas };
          if (existing) existing.path = candidate;
          else best.set(nextKey, { path: candidate, done: false });
        }
      }
    }
    this.pathMemo.set(memoKey, found);
    return found;
  }

  private buildEdges(known: readonly KnownPoint[]): void {
    for (const { point, how } of known) {
      if (how.kind === 'given') {
        const [a, b] = [how.on[0].id, how.on[1].id];
        const share = how.share;
        const pa = this.at(a),
          pb = this.at(b);
        const expected = {
          x: radAdd(pa.x, radMul(share, radSub(pb.x, pa.x))),
          y: radAdd(pa.y, radMul(share, radSub(pb.y, pa.y))),
          z: radAdd(pa.z, radMul(share, radSub(pb.z, pa.z))),
        };
        if (!vEq(expected, point.position)) throw new Defect(MISMATCH);
        this.addEdge([a, point.id], [a, b], radAbs(share), { kind: 'given' }, new Set());
        this.addEdge([point.id, b], [a, b], radAbs(coefOneMinus(share)), { kind: 'given' }, new Set());
      }
      if (how.kind === 'join' || how.kind === 'parallel') {
        const on = this.lineOf(how.on[0].id, how.on[1].id);
        if (!this.members(on).includes(point.id)) throw new Defect(MISMATCH);
      }
    }
    // The figure's equal parallel segments, and the carriers' opposite sides: premises, free.
    const vertices = [...this.pts.keys()].filter((id) => this.vertexIndex(id) >= 0);
    const segments = pairsOf(vertices);
    const lengths = segments.map((segment) => this.lenSq(segment));
    for (let i = 0; i < segments.length; i += 1) {
      for (let j = i + 1; j < segments.length; j += 1) {
        const [s, t] = [segments[i], segments[j]];
        if (!radEq(lengths[i], lengths[j]) || this.figureReason(s, t) === null) continue;
        this.addEdge(s, t, RAD_ONE, { kind: 'definition' }, new Set());
      }
    }
    for (const carrier of this.carriers) {
      if (!carrier.parallelogram) continue;
      const [p, q, r, s] = carrier.points.map((point) => point.id);
      this.addEdge([p, q], [s, r], RAD_ONE, { kind: 'definition' }, new Set());
      this.addEdge([q, r], [p, s], RAD_ONE, { kind: 'definition' }, new Set());
    }
  }

  givenInside(point: string, side: Seg): boolean {
    const how = this.hows.get(point);
    return (
      how?.kind === 'given' &&
      segKey([how.on[0].id, how.on[1].id]) === segKey(side) &&
      radSign(how.share) > 0 &&
      radSign(radSub(RAD_ONE, how.share)) > 0
    );
  }

  private lenSq(s: Seg): Rad {
    return vLenSq(vSub(this.at(s[1]), this.at(s[0])));
  }

  /** `m` lies strictly between `p` and `q` on their line. */
  private readonly betweenMemo = new Map<string, boolean>();
  between(p: string, m: string, q: string): boolean {
    const key = `${p}|${m}|${q}`;
    if (!this.betweenMemo.has(key))
      this.betweenMemo.set(key, radSign(vDot(vSub(this.at(m), this.at(p)), vSub(this.at(q), this.at(m)))) > 0);
    return this.betweenMemo.get(key)!;
  }

  private readonly directionMemo = new Map<string, boolean>();
  /** The lines are parallel in coordinates — a candidate, never a reason. */
  private exactlyParallel(a: number, b: number): boolean {
    const key = lineKey(a, b);
    if (!this.directionMemo.has(key)) {
      const [p, q] = this.lines[a].members,
        [r, t] = this.lines[b].members;
      this.directionMemo.set(
        key,
        a !== b && this.mayMatch(p, q, r, t, false) && vParallel(vSub(this.at(q), this.at(p)), vSub(this.at(t), this.at(r))),
      );
    }
    return this.directionMemo.get(key)!;
  }

  // ─── the lemma configurations ───

  private buildConfigs(): void {
    const long = this.lines.map((line, index) => ({ line, index })).filter(({ line }) => line.members.length >= 3);
    // L3 / L4: two lines through O, and two parallel cross segments.
    for (let i = 0; i < long.length; i += 1) {
      for (let j = i + 1; j < long.length; j += 1) {
        const first = long[i].line.members,
          second = long[j].line.members;
        const common = first.filter((id) => second.includes(id));
        if (common.length !== 1) continue;
        const o = common[0];
        const as = first.filter((id) => id !== o),
          bs = second.filter((id) => id !== o);
        for (let x = 0; x < as.length; x += 1) {
          for (let y = x + 1; y < as.length; y += 1) {
            const [a, a2] = [as[x], as[y]];
            const throughA = bs.map((b) => this.lineOf(a, b)),
              throughA2 = bs.map((b) => this.lineOf(a2, b));
            for (let ib = 0; ib < bs.length; ib += 1) {
              for (let ib2 = 0; ib2 < bs.length; ib2 += 1) {
                if (ib === ib2) continue;
                const b = bs[ib],
                  b2 = bs[ib2];
                const l1 = throughA[ib],
                  l2 = throughA2[ib2];
                // A parallel, stated or exact, is parallel in the floats too; most pairs are not.
                const m1 = this.lines[l1].members,
                  m2 = this.lines[l2].members;
                if (l1 === l2 || !this.mayMatch(m1[0], m1[1], m2[0], m2[1], false)) continue;
                const why = this.parallel(l1, l2);
                if (!why && !this.exactlyParallel(l1, l2)) continue;
                const carrier = this.carrierOf([o, a, b, a2, b2]);
                if (!carrier) continue;
                const hourglass = this.between(a, o, a2);
                const pairs: [Seg, Seg][] = hourglass
                  ? [
                      [
                        [a, o],
                        [o, a2],
                      ],
                      [
                        [b, o],
                        [o, b2],
                      ],
                      [
                        [a, b],
                        [a2, b2],
                      ],
                    ]
                  : [
                      [
                        [o, a],
                        [o, a2],
                      ],
                      [
                        [o, b],
                        [o, b2],
                      ],
                      [
                        [a, b],
                        [a2, b2],
                      ],
                    ];
                this.configs.push({
                  kind: 'similar',
                  id: `similar-${[o, a, b, a2, b2].join('-')}`,
                  o,
                  a,
                  b,
                  a2,
                  b2,
                  hourglass,
                  why,
                  carrier,
                  pairs,
                });
              }
            }
          }
        }
      }
    }
    // L2 / L4′: a pair of parallel lines, two points on each, the other two sides parallel too.
    const seen = new Set<string>();
    for (const [i, j] of this.parallelCandidates()) {
      const why1 = this.parallel(i, j);
      if (!why1) continue;
      for (const [p1, p2] of orderedPairs(this.members(i))) {
        for (const [p4, p3] of orderedPairs(this.members(j))) {
          const key = [p1, p2, p3, p4].sort().join('|');
          if (seen.has(key) || !this.mayMatch(p1, p2, p4, p3, true) || !vEq(vSub(this.at(p2), this.at(p1)), vSub(this.at(p3), this.at(p4))))
            continue;
          const carrier = this.carrierOf([p1, p2, p3, p4]);
          if (!carrier) continue;
          seen.add(key);
          // Null when nothing states it: then the sides are parallel by the converse, once
          // the stated pair is known to be equal.
          const why2 = this.parallel(this.lineOf(p2, p3), this.lineOf(p1, p4));
          const corners = this.canonicalCycle([p1, p2, p3, p4]);
          const [c1, c2, c3, c4] = corners;
          const stated = segKey([c1, c2]) === segKey([p1, p2]) || segKey([c1, c2]) === segKey([p4, p3]);
          const whys: [Why | null, Why | null] = stated ? [why1, why2] : [why2, why1];
          this.configs.push({
            kind: 'parallelogram',
            id: `parallelogram-${corners.join('-')}`,
            corners,
            whys,
            carrier,
            pairs: [
              [
                [c1, c2],
                [c4, c3],
              ],
              [
                [c2, c3],
                [c1, c4],
              ],
            ],
          });
          if (!why2) continue;
          const d1 = this.members(this.lineOf(c1, c3)),
            d2 = this.members(this.lineOf(c2, c4));
          for (const o of d1.filter((id) => d2.includes(id) && !corners.includes(id))) {
            const inPlane = this.carrierOf([...corners, o]);
            if (inPlane)
              this.configs.push({
                kind: 'bisect',
                id: `bisect-${corners.join('-')}-${o}`,
                corners,
                whys,
                carrier: inPlane,
                o,
                pairs: [
                  [
                    [c1, o],
                    [o, c3],
                  ],
                  [
                    [c2, o],
                    [o, c4],
                  ],
                ],
              });
          }
        }
      }
    }
    for (const { line } of long) {
      for (const [x, z] of pairsOf(line.members)) {
        for (const y of line.members) if (y !== x && y !== z && this.between(x, y, z)) this.triples.push({ x, y, z, fired: false });
      }
    }
  }

  /**
   * The order a parallelogram is named in. A carrier's own corners keep the carrier's name,
   * «A₁B₁C₁D₁»; otherwise from the first known point (the vertices come first) towards its
   * later neighbour — so a constructed point follows the vertex it was built from, «BPC₁D₁».
   */
  private canonicalCycle(cycle: string[]): [string, string, string, string] {
    const carrier = this.carriers.find((known) => known.points.length === 4 && known.points.every((p) => cycle.includes(p.id)));
    if (carrier) return carrier.points.map((p) => p.id) as [string, string, string, string];
    const order = [...this.pts.keys()];
    const start = cycle.reduce((best, id) => (order.indexOf(id) < order.indexOf(best) ? id : best));
    const i = cycle.indexOf(start);
    const next = cycle[(i + 1) % 4],
      previous = cycle[(i + 3) % 4];
    const step = order.indexOf(next) > order.indexOf(previous) ? 1 : 3;
    return [0, 1, 2, 3].map((k) => cycle[(i + k * step) % 4]) as [string, string, string, string];
  }

  // ─── saturation ───

  saturate(): void {
    const converses: Quad[] = [];
    for (const config of this.configs) {
      if (config.kind === 'similar') continue;
      if (config.whys.includes(null)) {
        converses.push(config);
        continue;
      }
      // A parallelogram's equalities need nothing known: they are the lemma itself.
      this.uses.set(config.id, { config, used: new Set(), lemmas: new Set([config.id]) });
      config.pairs.forEach(([first, second], pair) =>
        this.addEdge(first, second, RAD_ONE, { kind: 'lemma', use: config.id, pair }, new Set([config.id])),
      );
    }
    const similars = this.configs.filter((config): config is Similar => config.kind === 'similar');
    for (let changed = true; changed;) {
      changed = false;
      for (const config of converses) {
        if (!this.uses.has(config.id) && this.fireConverse(config)) changed = true;
      }
      for (const config of similars) {
        if (!this.uses.has(config.id) && this.fire(config)) changed = true;
      }
      for (const triple of this.triples) {
        if (triple.fired) continue;
        const { x, y, z } = triple;
        const xy: Seg = [x, y],
          yz: Seg = [y, z],
          xz: Seg = [x, z];
        const name = (s: Seg): string => this.segTex(s);
        const options: [Seg, Seg, Seg, (r: Rad) => Rad, () => string][] = [
          [xy, yz, xz, coefPlusOne, () => `${name(xy)}+${name(yz)}`],
          [xy, xz, yz, coefOneMinus, () => `${name(xz)}-${name(xy)}`],
          [yz, xz, xy, coefOneMinus, () => `${name(xz)}-${name(yz)}`],
        ];
        for (const [part, ref, third, coefOf, expr] of options) {
          const premise = this.path(part, ref);
          if (!premise) continue;
          if (premise.lemmas.size > this.max) {
            this.limited = true;
            continue;
          }
          this.addEdge(third, ref, coefOf(premise.coef), { kind: 'sum', whole: xz, middle: y, expr, premise }, premise.lemmas);
          triple.fired = true;
          changed = true;
          break;
        }
      }
    }
  }

  /** A quadrilateral with a pair of opposite sides equal and parallel is a parallelogram. */
  private fireConverse(config: Quad): boolean {
    const known = config.whys[0] ? 0 : 1,
      other = 1 - known;
    const premise = this.path(config.pairs[known][0], config.pairs[known][1]);
    if (!premise || !radEq(premise.coef, RAD_ONE)) return false;
    const lemmas = new Set([...premise.lemmas, config.id]);
    if (lemmas.size > this.max) {
      this.limited = true;
      return false;
    }
    this.uses.set(config.id, { config, premise, used: new Set(), lemmas });
    const [first, second] = config.pairs[other];
    this.addEdge(first, second, RAD_ONE, { kind: 'lemma', use: config.id, pair: other }, lemmas);
    this.proved.set(lineKey(this.lineOf(first[0], first[1]), this.lineOf(second[0], second[1])), config.id);
    return true;
  }

  /** Similar triangles: by two angles once a parallel is known, else by two sides and the angle. */
  private fire(config: Similar): boolean {
    const crossKey = lineKey(this.lineOf(config.a, config.b), this.lineOf(config.a2, config.b2));
    const proved = config.why ? null : this.proved.get(crossKey);
    if (config.why || proved) {
      const extra = proved ? this.uses.get(proved)!.lemmas! : new Set<string>();
      for (let known = 0; known < 3; known += 1) {
        const premise = this.path(config.pairs[known][0], config.pairs[known][1]);
        if (!premise) continue;
        const lemmas = new Set([...premise.lemmas, ...extra, config.id]);
        if (lemmas.size > this.max) {
          this.limited = true;
          continue;
        }
        this.uses.set(config.id, {
          config,
          premise,
          k: premise.coef,
          used: new Set(),
          lemmas,
          ...(proved ? { parallelFrom: proved } : {}),
        });
        config.pairs.forEach(([first, second], pair) => {
          if (pair !== known) this.addEdge(first, second, premise.coef, { kind: 'lemma', use: config.id, pair }, lemmas);
        });
        return true;
      }
      return false;
    }
    const premise = this.path(config.pairs[0][0], config.pairs[0][1]);
    const second = premise && this.path(config.pairs[1][0], config.pairs[1][1]);
    if (!premise || !second || !radEq(premise.coef, second.coef)) return false;
    const lemmas = new Set([...premise.lemmas, ...second.lemmas, config.id]);
    if (lemmas.size > this.max) {
      this.limited = true;
      return false;
    }
    this.uses.set(config.id, { config, premise, second, k: premise.coef, used: new Set(), lemmas });
    this.addEdge(config.pairs[2][0], config.pairs[2][1], premise.coef, { kind: 'lemma', use: config.id, pair: 2 }, lemmas);
    this.proved.set(crossKey, config.id);
    return true;
  }

  // ─── printing ───

  segTex(s: Seg): string {
    return texPoint(this.pts.get(s[0])!) + texPoint(this.pts.get(s[1])!);
  }
  segPlain(s: Seg): string {
    return displayName(this.pts.get(s[0])!.name) + displayName(this.pts.get(s[1])!.name);
  }
  namePlain(ids: readonly string[]): string {
    return ids.map((id) => displayName(this.pts.get(id)!.name)).join('');
  }
  nameTex(ids: readonly string[]): string {
    return ids.map((id) => texPoint(this.pts.get(id)!)).join('');
  }
  pt(id: string): Pt {
    return this.pts.get(id)!;
  }
  seg(s: Seg): [Pt, Pt] {
    return [this.pt(s[0]), this.pt(s[1])];
  }
  how(id: string): PointHow | undefined {
    return this.hows.get(id);
  }
  similarConfigs(): Similar[] {
    return this.configs.filter((config): config is Similar => config.kind === 'similar');
  }

  certifyParallel(first: Seg, second: Seg): void {
    if (!vParallel(vSub(this.at(first[1]), this.at(first[0])), vSub(this.at(second[1]), this.at(second[0])))) throw new Defect(MISMATCH);
  }
}

const lineKey = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

function configPoints(config: Config): string[] {
  return config.kind === 'similar'
    ? [config.o, config.a, config.b, config.a2, config.b2]
    : [...config.corners, ...(config.o ? [config.o] : [])];
}

function better(a: Path, b: Path): boolean {
  return a.lemmas.size < b.lemmas.size || (a.lemmas.size === b.lemmas.size && a.hops.length < b.hops.length);
}

function pairsOf(ids: readonly string[]): Seg[] {
  const pairs: Seg[] = [];
  for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) pairs.push([ids[i], ids[j]]);
  return pairs;
}

function orderedPairs(ids: readonly string[]): Seg[] {
  return pairsOf(ids).flatMap(([p, q]): Seg[] => [
    [p, q],
    [q, p],
  ]);
}

function carrierNormal(carrier: CarrierRef): V3 | null {
  const [p, ...rest] = carrier.points.map((point) => point.position);
  for (let i = 0; i < rest.length; i += 1) {
    for (let j = i + 1; j < rest.length; j += 1) {
      const normal = vCross(vSub(rest[i], p), vSub(rest[j], p));
      if (!vIsZero(normal)) return normal;
    }
  }
  return null;
}

export function carrierName(carrier: CarrierRef): string {
  return carrier.points.map((point) => displayName(point.name)).join('');
}

/** The face-on look at a carrier: the textbook's «выносной чертёж». */
function carrierView(carrier: CarrierRef): StepView {
  const normal = carrierNormal(carrier)!,
    name = carrierName(carrier),
    corner = carrier.points[0].position;
  if (carrier.kind === 'face') return faceView(normal, name, corner);
  // «Диагональное сечение», as the trace method names it: a bare «сечение» is the cutting plane α.
  const full =
    carrier.kind === 'section' ? `${carrier.diagonal ? tr('диагональное сечение') : tr('сечение')} ${name}` : tr('плоскость {{0}}', [name]);
  return lookAcross(normal, tr('на плоскость {{0}}', [name]), corner, { full, short: name });
}

/** A point of the carrier's plane lies inside its polygon or on its border. */
const insideCarrier = (carrier: CarrierRef, at: V3): boolean =>
  insideConvex(
    carrier.points.map((point) => point.position),
    carrierNormal(carrier)!,
    at,
  );

// ─────────────────────────────── writing a derivation ───────────────────────────────

class Writer {
  readonly claims: PlanarClaim[] = [];
  readonly symmetricLandings: SymmetricLanding[] = [];
  readonly order: string[] = [];
  private readonly seen = new Set<string>();

  constructor(private readonly engine: Engine) {}

  /** Walk a path: mark every lemma edge it uses and put its step after the ones it rests on. */
  collect(path: Path): void {
    for (const { edge, forward } of path.hops) {
      const source = edge.source;
      if (source.kind === 'sum') this.collect(source.premise);
      if (source.kind !== 'lemma') continue;
      const use = this.engine.uses.get(source.use)!;
      use.used.add(source.pair);
      const fromSeg = forward ? edge.a : edge.b;
      // A similarity is written in the direction the argument first reads it.
      use.flipped ??= segKey(fromSeg) !== segKey(use.config.pairs[source.pair][0]);
      use.firstPair ??= source.pair;
      if (this.seen.has(source.use)) continue;
      this.seen.add(source.use);
      this.collectUse(use);
      this.order.push(source.use);
    }
  }

  /** What a use rests on, before the use itself. */
  private collectUse(use: Use): void {
    if (use.premise) this.collect(use.premise);
    if (use.second) this.collect(use.second);
    const from = use.parallelFrom && this.engine.uses.get(use.parallelFrom);
    if (from && use.parallelFrom && !this.seen.has(use.parallelFrom)) {
      this.seen.add(use.parallelFrom);
      this.collectUse(from);
      this.order.push(use.parallelFrom);
    }
  }

  ratio(first: Seg, second: Seg, value: Rad): void {
    this.engine.certifyRatio(first, second, value);
    this.claims.push({ kind: 'ratio', first: this.engine.seg(first), second: this.engine.seg(second), value });
  }

  parallel(first: Seg, second: Seg): void {
    this.engine.certifyParallel(first, second);
    this.claims.push({ kind: 'parallel', first: this.engine.seg(first), second: this.engine.seg(second) });
  }

  term(coef: Rad, s: Seg): string {
    return radEq(coef, RAD_ONE) ? this.engine.segTex(s) : `${valueInContextTex(coef, 'factor')}\\,${this.engine.segTex(s)}`;
  }

  /** What the paths evaluated since `startScale` rest on, for `scaleLines`. */
  private scale: { relations: { x: Seg; y: Seg; c: Rad }[]; sums: string[] } | null = null;
  /** The segment the lengths of the last `scaleLines` were expressed in. */
  private scaleRoot: Seg | null = null;

  /**
   * The lines of a long list of chains, written once against one segment: the sums and differences of segments of a line, then
   * every segment as a multiple of the unit (equal ones together). Null when the chains do not all lead to one segment.
   */
  private scaleLines(relations: readonly { x: Seg; y: Seg; c: Rad }[], sums: readonly string[]): string[] | null {
    const nodes = new Map<string, Seg>();
    for (const { x, y } of relations) {
      nodes.set(segKey(x), x);
      nodes.set(segKey(y), y);
    }
    let best: { root: Seg; coefs: Map<string, Rad>; score: number } | null = null;
    for (const root of nodes.values()) {
      const coefs = new Map<string, Rad>([[segKey(root), RAD_ONE]]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const { x, y, c } of relations) {
          const kx = segKey(x),
            ky = segKey(y);
          const known = coefs.get(ky),
            other = coefs.get(kx);
          if (known && !other) {
            coefs.set(kx, coefTimes(c, known));
            grew = true;
          } else if (other && !known) {
            const over = coefOver(other, c);
            if (over === null) return null;
            coefs.set(ky, over);
            grew = true;
          }
        }
      }
      if (coefs.size < nodes.size) return null;
      const score = [...coefs.values()].filter((value) => radToTex(value).includes('frac')).length;
      if (!best || score < best.score) best = { root, coefs, score };
    }
    if (!best) return null;
    const groups: { coef: Rad; segs: Seg[] }[] = [];
    for (const [key, seg] of nodes) {
      const coef = best.coefs.get(key)!;
      const group = groups.find((candidate) => radEq(candidate.coef, coef));
      if (group) group.segs.push(seg);
      else groups.push({ coef, segs: [seg] });
    }
    groups.sort((p, q) => Number(radEq(q.coef, RAD_ONE)) - Number(radEq(p.coef, RAD_ONE)) || radSign(radSub(p.coef, q.coef)));
    this.scaleRoot = best.root;
    return [
      ...new Set(sums),
      ...groups
        .filter((group) => group.segs.length > 1 || !radEq(group.coef, RAD_ONE))
        .map((group) => {
          const names = group.segs
            .slice()
            .sort((p, q) => Number(segKey(q) === segKey(best!.root)) - Number(segKey(p) === segKey(best!.root)))
            .map((seg) => this.engine.segTex(seg));
          return radEq(group.coef, RAD_ONE) ? names.join('=') : `${names.join('=')}=${this.term(group.coef, best!.root)}`;
        }),
    ];
  }

  /** `build()` is the plain lines of the chains; a long list is written once against one segment instead, and `unit` names it. */
  private scaled(build: () => string[]): { lines: string[]; unit: Seg | null } {
    const recorded: { relations: { x: Seg; y: Seg; c: Rad }[]; sums: string[] } = { relations: [], sums: [] };
    this.scale = recorded;
    this.scaleRoot = null;
    let plain: string[];
    try {
      plain = build();
    } finally {
      this.scale = null;
    }
    const lines = plain.length < 6 ? null : this.scaleLines(recorded.relations, recorded.sums);
    return lines ? { lines, unit: this.scaleRoot } : { lines: plain, unit: null };
  }

  /**
   * The lines that evaluate a path: each sum it passes (L5, after what that sum rests on),
   * then the chain `BP = D₁C₁ = CD = 2\,CM` when the path has more than one hop.
   */
  pathLines(path: Path): string[] {
    const lines: string[] = [];
    let coef = RAD_ONE;
    const chain = [this.engine.segTex(path.from)];
    for (const { edge, forward } of path.hops) {
      const source = edge.source;
      if (source.kind === 'sum') {
        lines.push(...this.pathLines(source.premise));
        const [x, z] = source.whole;
        if (!this.engine.between(x, source.middle, z)) throw new Defect(MISMATCH);
        this.claims.push({ kind: 'between', whole: this.engine.seg(source.whole), middle: this.engine.pt(source.middle) });
        this.ratio(edge.a, edge.b, edge.coef);
        const third = segKey(edge.a) === segKey(path.from) ? path.from : edge.a;
        lines.push(`${this.engine.segTex(third)}=${source.expr()}=${this.term(edge.coef, edge.b)}`);
        this.scale?.sums.push(`${this.engine.segTex(third)}=${source.expr()}`);
      }
      this.scale?.relations.push({ x: edge.a, y: edge.b, c: edge.coef });
      const next = forward ? edge.b : edge.a;
      const step = forward ? edge.coef : coefOver(RAD_ONE, edge.coef);
      if (step === null) throw new Defect(MISMATCH);
      coef = coefTimes(coef, step);
      this.ratio(path.from, next, coef);
      chain.push(this.term(coef, next));
    }
    // A chain of five terms is wider than a phone's column: each further line restarts from the first term,
    // goes on from the last term already said and holds at most four terms.
    if (chain.length >= 5) {
      lines.push(chain.slice(0, 3).join('='));
      for (let at = 2; at < chain.length - 1; at += 2) lines.push([chain[0], ...chain.slice(at, at + 3)].join('='));
    } else if (path.hops.length >= 2) lines.push(chain.join('='));
    return [...new Set(lines)];
  }

  whyWords(why: Why, first: Seg, second: Seg): string {
    const e = this.engine;
    if (why.kind === 'construction') return tr('по построению');
    if (why.kind === 'premise') return why.text;
    if (why.kind === 'carrier') return tr('{{0}} — параллелограмм', [carrierName(why.carrier)]);
    // The same pair of segments in the other order is the same claim: «DD₁ ∥ AA₁» after «AA₁ ∥ DD₁» says nothing new.
    const same =
      (segKey(why.first) === segKey(first) && segKey(why.second) === segKey(second)) ||
      (segKey(why.first) === segKey(second) && segKey(why.second) === segKey(first));
    return same ? why.text : `${e.segPlain(why.first)} ∥ ${e.segPlain(why.second)}: ${why.text}`;
  }

  step(id: string): { step: SolutionStep; kind: StepKind; before?: SolutionStep } {
    const use = this.engine.uses.get(id)!;
    const config = use.config;
    return config.kind === 'similar' ? this.similarStep(use, config) : this.quadStep(use, config);
  }

  private similarStep(use: Use, config: Similar): { step: SolutionStep; kind: StepKind; before?: SolutionStep } {
    const e = this.engine;
    const flip = use.flipped === true,
      swap = use.firstPair === 1;
    let [a, b, a2, b2] = flip ? [config.a2, config.b2, config.a, config.b] : [config.a, config.b, config.a2, config.b2];
    if (swap) [a, b, a2, b2] = [b, a, b2, a2];
    const o = config.o;
    const precedingClaims = this.claims.length;
    const k = flip ? coefOver(RAD_ONE, use.k!) : use.k!;
    if (k === null) throw new Defect(MISMATCH);
    const pairs: [Seg, Seg][] = config.hourglass
      ? [
          [
            [a, o],
            [o, a2],
          ],
          [
            [b, o],
            [o, b2],
          ],
          [
            [a, b],
            [a2, b2],
          ],
        ]
      : [
          [
            [o, a],
            [o, a2],
          ],
          [
            [o, b],
            [o, b2],
          ],
          [
            [a, b],
            [a2, b2],
          ],
        ];
    /** The configuration's pair index as written here. */
    const shownIndex = (index: number): number => (swap && index < 2 ? 1 - index : index);
    const t1 = config.hourglass ? [a, o, b] : [o, a, b],
      t2 = config.hourglass ? [a2, o, b2] : [o, a2, b2];
    const tri1 = e.namePlain(t1),
      tri2 = e.namePlain(t2);
    // A ratio of 1 makes the triangles equal, which a class calls equal and not «similar with ratio 1».
    const congruent = radEq(k, RAD_ONE);
    const fraction = ([p, q]: [Seg, Seg]): string => `\\dfrac{${e.segTex(p)}}{${e.segTex(q)}}`;
    const ratioLine = (indices: number[]): string => {
      const shown = indices
        .map(shownIndex)
        .sort()
        .map((index) => pairs[index]);
      for (const [p, q] of shown) this.ratio(p, q, k);
      // Equal triangles have no ratio to write: the sides are equal, side by side.
      return congruent
        ? shown.map(([p, q]) => `${e.segTex(p)}=${e.segTex(q)}`).join(',\\ ')
        : `${shown.map(fraction).join('=')}=${radToTex(k)}`;
    };
    const premiseLines = (path: Path): string[] =>
      path.hops.length === 1 && path.hops[0].edge.source.kind !== 'sum' ? [] : this.pathLines(path);
    const parallelTex = `${e.segTex([a, b])}\\parallel ${e.segTex([a2, b2])}`;
    const similarTex = `\\triangle ${e.nameTex(t1)}${congruent ? '=' : '\\sim'}\\triangle ${e.nameTex(t2)}`;
    this.parallel([a, b], [a2, b2]);
    const small = radSign(radSub(k, RAD_ONE)) < 0;
    const midline = !config.hourglass && (radEq(k, radDiv(RAD_ONE, radAdd(RAD_ONE, RAD_ONE))!) || radEq(k, radAdd(RAD_ONE, RAD_ONE)));
    const title = config.hourglass
      ? congruent
        ? tr('Равные треугольники {{0}} и {{1}}', [tri1, tri2])
        : tr('Подобные треугольники {{0}} и {{1}}', [tri1, tri2])
      : midline
        ? tr('Средняя линия {{0}} треугольника {{1}}', [e.segPlain(small ? [a, b] : [a2, b2]), e.namePlain(small ? t2 : t1)])
        : tr('Подобие треугольников {{0}} и {{1}}', [tri1, tri2]);
    const angle = config.hourglass
      ? tr('вертикальные углы при {{0}} равны', [e.namePlain([o])])
      : tr('угол {{0}} общий', [e.namePlain([o])]);
    let lines: string[];
    let note: string;
    let arithmetic: string[];
    const scale: { unit: Seg | null } = { unit: null };
    const scaledArithmetic = (build: () => string[]): string[] => {
      const result = this.scaled(build);
      scale.unit = result.unit;
      return result.lines;
    };
    if (use.second) {
      // Two sides and the angle between them: the parallel is the conclusion, not a premise.
      arithmetic = scaledArithmetic(() => [...premiseLines(use.premise!), ...premiseLines(use.second!)]);
      lines = [ratioLine([0, 1]), similarTex, parallelTex];
      if (use.used.has(2)) lines.push(ratioLine([2]));
      const sidesPlain = congruent
        ? `${e.segPlain(pairs[0][0])} = ${e.segPlain(pairs[0][1])}, ${e.segPlain(pairs[1][0])} = ${e.segPlain(pairs[1][1])}`
        : `${e.segPlain(pairs[0][0])} : ${e.segPlain(pairs[0][1])} = ${e.segPlain(pairs[1][0])} : ${e.segPlain(pairs[1][1])}`;
      note = congruent
        ? tr('{{0}}, а {{1}}, поэтому треугольники {{2}} и {{3}} равны по двум сторонам и углу между ними; отсюда {{4}} ∥ {{5}}.', [
            sidesPlain,
            angle,
            tri1,
            tri2,
            e.segPlain([a, b]),
            e.segPlain([a2, b2]),
          ])
        : tr('{{0}}, а {{1}}, поэтому треугольники {{2}} и {{3}} подобны по двум сторонам и углу между ними; отсюда {{4}} ∥ {{5}}.', [
            sidesPlain,
            angle,
            tri1,
            tri2,
            e.segPlain([a, b]),
            e.segPlain([a2, b2]),
          ]);
    } else {
      const premise = use.premise!;
      const known = config.pairs.findIndex(([p, q]) => segKey(p) === segKey(premise.from) && segKey(q) === segKey(premise.to));
      arithmetic = scaledArithmetic(() => premiseLines(premise));
      const otherPairs = [...use.used].filter((index) => index !== known);
      lines =
        config.hourglass && congruent
          ? [parallelTex, ratioLine([known]), similarTex, ratioLine(otherPairs)].filter(Boolean)
          : [parallelTex, similarTex, ratioLine([...use.used, known])];
      const why = config.why ? this.whyWords(config.why, [a, b], [a2, b2]) : tr('доказано выше');
      const noteWith = (reason: string): string =>
        config.hourglass && congruent
          ? tr(
              '{{0}} ∥ {{1}}{{2}}. Накрест лежащие углы равны, как и вертикальные углы. Стороны {{3}} и {{4}} равны, поэтому треугольники {{5}} и {{6}} равны по стороне и двум прилежащим углам.',
              [
                e.segPlain([a, b]),
                e.segPlain([a2, b2]),
                reason,
                e.segPlain(pairs[shownIndex(known)][0]),
                e.segPlain(pairs[shownIndex(known)][1]),
                tri1,
                tri2,
              ],
            )
          : config.hourglass
            ? tr('{{0}} ∥ {{1}}{{2}}, поэтому треугольники {{3}} и {{4}} подобны по двум углам, и {{5}} : {{6}} = {{7}} : {{8}}.', [
                e.segPlain([a, b]),
                e.segPlain([a2, b2]),
                reason,
                tri1,
                tri2,
                e.segPlain(pairs[0][0]),
                e.segPlain(pairs[0][1]),
                e.segPlain([a, b]),
                e.segPlain([a2, b2]),
              ])
            : tr('Прямая {{0}} параллельна стороне {{1}}{{2}}, поэтому отсекает от сторон угла {{3}} пропорциональные отрезки{{4}}.', [
                e.segPlain(small ? [a, b] : [a2, b2]),
                e.segPlain(small ? [a2, b2] : [a, b]),
                reason,
                e.namePlain([o]),
                midline ? tr(' — вдвое меньшие: это средняя линия') : '',
              ]);
      note = fitNote(noteWith(` (${why})`), noteWith(''));
      if (config.hourglass && congruent && (known === 0 || known === 1) && config.why?.kind === 'figure') {
        let [anchor, hit, opposite, source] = shownIndex(known) === 0 ? [a, b, a2, b2] : [b, a, b2, a2];
        const sides = [config.why.first, config.why.second];
        let hitSide = sides.find((side) => side.includes(anchor));
        let sourceSide = sides.find((side) => side.includes(opposite));
        if (hitSide && e.givenInside(hit, hitSide)) {
          [anchor, hit, opposite, source] = [opposite, source, anchor, hit];
          [hitSide, sourceSide] = [sourceSide, hitSide];
        }
        if (hitSide && sourceSide && hitSide !== sourceSide) {
          const matching = e.path(hitSide, sourceSide);
          const end = hitSide.find((id) => id !== anchor)!;
          const sourceEnd = sourceSide.find((id) => id !== opposite)!;
          if (
            matching?.hops.length === 1 &&
            matching.hops[0].edge.source.kind === 'definition' &&
            radEq(matching.coef, RAD_ONE) &&
            e.givenInside(source, sourceSide) &&
            vEq(vSub(e.pt(end).position, e.pt(anchor).position), vSub(e.pt(opposite).position, e.pt(sourceEnd).position))
          ) {
            const onEdge = `${e.nameTex([hit])}\\in[${e.segTex(hitSide)}]`;
            lines = [...lines, onEdge];
            const midpointProved = this.claims
              .slice(0, precedingClaims)
              .some(
                (claim) =>
                  claim.kind === 'ratio' &&
                  radEq(radAdd(claim.value, claim.value), RAD_ONE) &&
                  segKey([claim.second[0].id, claim.second[1].id]) === segKey([anchor, opposite]) &&
                  [anchor, opposite].some((id) => segKey([claim.first[0].id, claim.first[1].id]) === segKey([id, o])),
              );
            if (midpointProved)
              this.symmetricLandings.push({
                point: e.pt(hit),
                edge: [e.pt(hitSide[0]), e.pt(hitSide[1])],
                stepId: `planar-${config.id}`,
                lines: [onEdge, `${e.segTex([anchor, hit])}=${e.segTex([opposite, source])}`],
                title: tr('Симметрия относительно точки {{0}}', [e.namePlain([o])]),
              });
            note = tr(
              'Отрезки {{2}} и {{3}} равны и параллельны, поэтому {{7}} — параллелограмм. Точка {{0}} — середина его диагонали {{1}}, то есть центр симметрии. Эта симметрия переводит {{3}} в {{2}}, а {{4}} — в точку {{6}} на прямой {{5}}.',
              [
                e.namePlain([o]),
                e.segPlain([anchor, opposite]),
                e.segPlain(hitSide),
                e.segPlain(sourceSide),
                e.namePlain([source]),
                e.segPlain([source, o]),
                e.namePlain([hit]),
                e.namePlain([anchor, end, opposite, sourceEnd]),
              ],
            );
          }
        }
      }
    }
    const diagonalMidline = midline && config.carrier.diagonal;
    const cues: Cue[] = [
      ...sides(
        e,
        t1,
        'a',
        diagonalMidline
          ? small
            ? [[a, b]]
            : [
                [o, a],
                [o, b],
                [a, b],
              ]
          : [],
      ),
      ...sides(
        e,
        t2,
        'b',
        diagonalMidline
          ? small
            ? [
                [o, a2],
                [o, b2],
                [a2, b2],
              ]
            : [[a2, b2]]
          : [],
      ),
      { kind: 'point', at: e.pt(o).position, label: displayName(e.pt(o).name), color: 'result' },
    ];
    if (config.hourglass) {
      for (const id of [a, b, a2, b2]) cues.push({ kind: 'point', at: e.pt(id).position, label: displayName(e.pt(id).name), color: 'a' });
    }
    const view = carrierView(config.carrier);
    const before: SolutionStep | undefined =
      arithmetic.length > 3
        ? {
            id: `planar-lengths-${config.id}`,
            title: tr('Отрезки для подобия треугольников {{0}} и {{1}}', [tri1, tri2]),
            lines: arithmetic,
            note: scale.unit
              ? tr(
                  'Выражаем длины нужных отрезков через {{0}}: длины равных отрезков совпадают, а на одной прямой отрезки складываем или вычитаем.',
                  [e.segPlain(scale.unit)],
                )
              : tr(
                  'Выражаем длины нужных отрезков через уже известные равные отрезки и их части. На одной прямой складываем соседние отрезки или вычитаем часть из целого.',
                ),
            cues: [
              { kind: 'polygon', points: config.carrier.points.map((point) => point.position), color: 'aux' },
              ...[use.premise!, ...(use.second ? [use.second] : [])].flatMap((path) =>
                [path.from, path.to, ...path.hops.flatMap((hop) => [hop.edge.a, hop.edge.b])].map((seg) => segment(e, seg, 'a')),
              ),
            ],
            view,
          }
        : undefined;
    return {
      kind: 'lemma',
      before,
      step: {
        id: `planar-${config.id}`,
        title,
        lines: before ? lines : [...arithmetic, ...lines],
        note,
        cues,
        view,
        ...(before ? { dependsOn: [before.id] } : {}),
      },
    };
  }

  private quadStep(use: Use, config: Quad): { step: SolutionStep; kind: StepKind } {
    const e = this.engine;
    const [c1, c2, c3, c4] = config.corners;
    const name = e.namePlain(config.corners);
    const sides2: [Seg, Seg][] = [
      [
        [c1, c2],
        [c4, c3],
      ],
      [
        [c2, c3],
        [c1, c4],
      ],
    ];
    const parallelTex = ([p, q]: [Seg, Seg]): string => `${e.segTex(p)}\\parallel ${e.segTex(q)}`;
    const equal = (pairs: [Seg, Seg][]): { tex: string; plain: string } => {
      for (const [p, q] of pairs) this.ratio(p, q, RAD_ONE);
      return {
        tex: pairs.map(([p, q]) => `${e.segTex(p)}=${e.segTex(q)}`).join(',\\ '),
        plain: pairs.map(([p, q]) => `${e.segPlain(p)} = ${e.segPlain(q)}`).join(', '),
      };
    };
    for (const pair of sides2) this.parallel(pair[0], pair[1]);
    const reason = (index: number): string => {
      const [p, q] = sides2[index];
      return `${e.segPlain(p)} ∥ ${e.segPlain(q)} — ${this.whyWords(config.whys[index]!, p, q)}`;
    };
    const cues: Cue[] = sides(e, config.corners, 'a');
    const view = carrierView(config.carrier);
    const id = `planar-${config.id}`;
    if (config.whys.includes(null)) {
      // The converse: one pair of sides equal and parallel.
      const known = config.whys[0] ? 0 : 1,
        other = 1 - known;
      const given = equal([sides2[known]]),
        found = equal(use.used.has(other) ? [sides2[other]] : []);
      const premise = use.premise!;
      const lines = [
        ...(premise.hops.length === 1 && premise.hops[0].edge.source.kind !== 'sum' ? [] : this.pathLines(premise)),
        `${parallelTex(sides2[known])},\\ ${given.tex}`,
        [parallelTex(sides2[other]), ...(found.tex ? [found.tex] : [])].join(',\\ '),
      ];
      const [p, q] = sides2[other];
      const conclusion = `${e.segPlain(p)} ∥ ${e.segPlain(q)}${found.plain ? tr(' и {{0}}', [found.plain]) : ''}`;
      const note = fitNote(
        tr('В четырёхугольнике {{0}} стороны {{1}} и параллельны ({{2}}) — это параллелограмм, поэтому {{3}}.', [
          name,
          given.plain,
          reason(known),
          conclusion,
        ]),
        tr('В четырёхугольнике {{0}} две противоположные стороны равны и параллельны — это параллелограмм, поэтому {{1}}.', [
          name,
          conclusion,
        ]),
      );
      return { kind: 'lemma', step: { id, title: tr('Параллелограмм {{0}}', [name]), lines, note, cues, view } };
    }
    // A carrier that is a parallelogram by definition is the quadrilateral itself: its own reason, said once.
    const own = config.whys.every(
      (why) =>
        why?.kind === 'carrier' &&
        why.carrier.parallelogram &&
        why.carrier.points.length === 4 &&
        why.carrier.points.every((p) => config.corners.includes(p.id)),
    );
    const reasons = own ? (config.whys[0] as Extract<Why, { kind: 'carrier' }>).carrier.parallelogram! : `${reason(0)}; ${reason(1)}`;
    const sidesTex = `${parallelTex(sides2[0])},\\ ${parallelTex(sides2[1])}`;
    const shown = equal([...use.used].sort().map((index) => config.pairs[index]));
    if (config.kind === 'parallelogram') {
      const note = fitNote(
        tr('Противоположные стороны {{0}} попарно параллельны ({{1}}) — это параллелограмм, и {{2}}.', [name, reasons, shown.plain]),
        tr('Противоположные стороны {{0}} попарно параллельны — это параллелограмм, и {{1}}.', [name, shown.plain]),
      );
      return { kind: 'lemma', step: { id, title: tr('Параллелограмм {{0}}', [name]), lines: [sidesTex, shown.tex], note, cues, view } };
    }
    const o = config.o!;
    cues.push(segment(e, [c1, c3], 'b'), segment(e, [c2, c4], 'b'), {
      kind: 'point',
      at: e.pt(o).position,
      label: displayName(e.pt(o).name),
      color: 'result',
    });
    const note = fitNote(
      tr('{{0}} — параллелограмм ({{1}}), а диагонали параллелограмма точкой пересечения делятся пополам.', [name, reasons]),
      tr('{{0}} — параллелограмм, а диагонали параллелограмма точкой пересечения делятся пополам.', [name]),
    );
    return {
      kind: 'lemma',
      step: { id, title: tr('Диагонали параллелограмма {{0}}', [name]), lines: [sidesTex, shown.tex], note, cues, view },
    };
  }
}

function segment(e: Engine, s: Seg, color: Cue['color']): Cue {
  return { kind: 'segment', from: e.pt(s[0]).position, to: e.pt(s[1]).position, color };
}

function sides(e: Engine, corners: readonly string[], color: Cue['color'], labels: readonly Seg[] = []): Cue[] {
  return corners.map((id, index) => {
    const side: Seg = [id, corners[(index + 1) % corners.length]];
    const label = labels.find((ends) => segKey(side) === segKey(ends));
    const cue = segment(e, side, color);
    return label ? { ...cue, label: e.segPlain(label) } : cue;
  });
}

// ─────────────────────────────── running ───────────────────────────────

function targetSegs(target: PlanarTarget): [Seg, Seg] {
  return target.kind === 'division'
    ? [
        [target.from.id, target.point.id],
        [target.point.id, target.to.id],
      ]
    : [
        [target.first[0].id, target.first[1].id],
        [target.second[0].id, target.second[1].id],
      ];
}

function run(input: PlanarRatioInput, max: number, aux: readonly KnownPoint[]): Run {
  const engine = new Engine(input, max, aux);
  const target = input.target;
  const [first, second] = targetSegs(target);
  for (const id of [...first, ...second]) if (!engine.pts.has(id)) throw new Defect(MISMATCH);
  let cutting: string[] = [];
  if (target.kind === 'division') {
    const line = engine.lineOf(target.from.id, target.to.id);
    if (!engine.members(line).includes(target.point.id)) throw new Defect(MISMATCH);
    const how = engine.how(target.point.id);
    const through = how?.kind === 'join' ? how.through[0].id : how?.kind === 'parallel' ? how.through.id : null;
    if (through) cutting = engine.members(engine.lineOf(target.point.id, through)).filter((id) => id !== target.point.id);
  } else {
    engine.certifyParallel(first, second);
  }
  const also = input.also ? targetSegs(input.also) : null;
  if (input.also && also) {
    for (const id of [...also[0], ...also[1]]) if (!engine.pts.has(id)) throw new Defect(MISMATCH);
    if (
      target.kind !== 'division' ||
      input.also.point.id !== target.point.id ||
      !engine.members(engine.lineOf(input.also.from.id, input.also.to.id)).includes(input.also.point.id)
    )
      throw new Defect(MISMATCH);
  }
  engine.saturate();
  const path = engine.path(first, second);
  const alsoPath = also ? engine.path(also[0], also[1]) : null;
  const missing = missingFact(engine, first, second);
  const failed = (limited: boolean): Run => ({ derivation: null, limited, missing, cutting, long: engine.long() });
  if (!path || path.lemmas.size > max) return failed(engine.limited || Boolean(path));
  if (also && (!alsoPath || alsoPath.lemmas.size > max)) return failed(engine.limited || Boolean(alsoPath));
  const auxIds = new Set(aux.map((known) => known.point.id));
  const lemmas = [...path.lemmas, ...(alsoPath?.lemmas ?? [])];
  const usedAux = new Set(lemmas.flatMap((id) => configPoints(engine.uses.get(id)!.config).filter((point) => auxIds.has(point))));
  // An auxiliary line that did not make the ratio is not drawn: that is the derivation without it.
  if (aux.length > 0 && usedAux.size === 0) return failed(engine.limited);
  const writer = new Writer(engine);
  writer.collect(path);
  if (alsoPath) writer.collect(alsoPath);
  const equation = input.equation && target.kind === 'parallel-segments' ? equationPlan(engine, path, first, second, max) : null;
  if (equation) for (const known of [equation.wholePath, equation.otherPath]) writer.collect(known);
  const steps: SolutionStep[] = [];
  const shape: StepKind[] = [];
  const auxPoints = aux.filter((known) => usedAux.has(known.point.id));
  if (auxPoints.length > 0) {
    // The letters go to the points the argument uses, in the order the line meets them.
    const taken = [...input.points.map((known) => known.point), ...(input.names ?? [])];
    for (const known of auxPoints) {
      const name = freshPointName(taken, AUX_NAMES);
      const named = { ...known.point, name };
      engine.pts.set(named.id, named);
      taken.push(named);
    }
    const onLine = auxPoints.filter((known) => known.how.kind === 'parallel');
    if (onLine.length > 0) {
      steps.push(
        auxLineStep(
          engine,
          writer,
          input.carrier,
          onLine.map((known) => engine.pt(known.point.id)),
          onLine[0].how as ParallelHow,
        ),
      );
      shape.push('aux-line');
      for (const known of onLine) if (!insideCarrier(input.carrier, known.point.position)) shape.push('outside-point');
    }
    for (const known of auxPoints) {
      if (known.how.kind !== 'join') continue;
      const inside = insideCarrier(input.carrier, known.point.position);
      steps.push(continuationStep(engine, input.carrier, engine.pt(known.point.id), known.how, inside));
      shape.push(inside ? 'trace' : 'outside-point');
    }
  }
  for (const id of writer.order) {
    const { step, kind, before } = writer.step(id);
    if (before) {
      steps.push(before);
      shape.push('listing');
    }
    steps.push(step);
    shape.push(kind);
  }
  const closingOf = (found: Path, [one, other]: [Seg, Seg]): string[] => {
    const lines = writer.pathLines(found);
    writer.ratio(one, other, found.coef);
    return [...lines, `\\dfrac{${engine.segTex(one)}}{${engine.segTex(other)}}=${radToTex(found.coef)}`];
  };
  const stepClaims = [...writer.claims];
  const closing = equation ? equationClosing(engine, writer, equation, path.coef) : closingOf(path, [first, second]);
  const derivation: PlanarDerivation = {
    steps,
    value: path.coef,
    shape,
    closing,
    ...(equation ? { equation: true as const } : {}),
    ...(alsoPath && also ? { also: { value: alsoPath.coef, closing: closingOf(alsoPath, also) } } : {}),
    stepClaims,
    symmetricLandings: writer.symmetricLandings,
    claims: writer.claims,
    aux: auxPoints.map((known) => engine.pt(known.point.id)),
  };
  return { derivation, limited: engine.limited, missing, cutting, long: engine.long() };
}

/**
 * The sum the textbook writes as an equation (§8 пр. 5): the ratio reaches the second segment
 * last through `whole = second + other`, and the whole and the other part are both measured in
 * units of the first segment.
 */
interface EquationPlan {
  first: Seg;
  second: Seg;
  /** The whole of the sum, on whose line `middle` cuts `second` and `other`. */
  whole: Seg;
  other: Seg;
  middle: string;
  /** `|whole| = a · |first|` and `|other| = b · |first|`. */
  wholePath: Path;
  otherPath: Path;
}

function equationPlan(engine: Engine, path: Path, first: Seg, second: Seg, max: number): EquationPlan | null {
  const last = path.hops.at(-1);
  if (!last || last.forward) return null;
  const { edge } = last;
  const source = edge.source;
  // `second` is a part of the sum and the reference its whole; a whole found as a sum of parts needs no equation.
  if (source.kind !== 'sum' || segKey(edge.a) !== segKey(second) || segKey(edge.b) !== segKey(source.whole)) return null;
  const whole = source.whole,
    other = source.premise.from;
  const wholePath = engine.path(whole, first),
    otherPath = engine.path(other, first);
  if (!wholePath || !otherPath || wholePath.lemmas.size > max || otherPath.lemmas.size > max) return null;
  return { first, second, whole, other, middle: source.middle, wholePath, otherPath };
}

/**
 * The closing lines of an equation plan: x and y named, the whole and the other part in x, the
 * sum, the equation, and x : y. Every relation is certified as it is written (D-069).
 */
function equationClosing(engine: Engine, writer: Writer, plan: EquationPlan, value: Rad): string[] {
  const { first, second, whole, other, middle } = plan;
  const a = plan.wholePath.coef,
    b = plan.otherPath.coef;
  const y = radSub(a, b);
  const ratio = radSign(y) > 0 ? coefOver(RAD_ONE, y) : null;
  if (!ratio || !radEq(ratio, value) || !engine.between(whole[0], middle, whole[1])) throw new Defect(MISMATCH);
  const lines = [...writer.pathLines(plan.wholePath), ...writer.pathLines(plan.otherPath)];
  for (const [segment, coef] of [
    [whole, a],
    [other, b],
    [second, y],
  ] as const)
    writer.ratio(segment, first, coef);
  writer.ratio(first, second, value);
  writer.claims.push({ kind: 'between', whole: engine.seg(whole), middle: engine.pt(middle) });
  const tex = (s: Seg): string => engine.segTex(s);
  const inX = (coef: Rad): string => (radEq(coef, RAD_ONE) ? 'x' : `${valueInContextTex(coef, 'factor')}x`);
  // The parts in the order the line runs, as the textbook adds them: «CR = CM + MR».
  const parts: Seg[] = [
    [whole[0], middle],
    [middle, whole[1]],
  ];
  const partX = (part: Seg): string => (segKey(part) === segKey(second) ? 'y' : inX(b));
  return [
    ...new Set([
      ...lines,
      `${tex(first)}=x,\\ ${tex(second)}=y`,
      `${tex(whole)}=${inX(a)},\\ ${tex(other)}=${inX(b)}`,
      `${tex(whole)}=${parts.map(tex).join('+')}`,
      `${inX(a)}=${parts.map(partX).join('+')}`,
      `y=${inX(y)}`,
      `\\dfrac{${tex(first)}}{${tex(second)}}=${radToTex(value)}`,
    ]),
  ];
}

type ParallelHow = Extract<PointHow, { kind: 'parallel' }>;
/** Auxiliary letters: the textbook's, before the solver's meeting letters. */
const AUX_NAMES = ['T', 'Q', 'R', 'F', 'E', 'G', 'H', ...MEETING_POINT_NAMES];

/**
 * The carrier's outline: the plane a construction step draws in. Its lines alone need not meet
 * in the step, and the face-on view then has a figure to stand on.
 */
function carrierCue(carrier: CarrierRef): Cue {
  return { kind: 'polygon', points: carrier.points.map((point) => point.position), color: 'aux' };
}

/** The step that extends a line of the carrier to another: the textbook's continuation. */
function continuationStep(
  engine: Engine,
  carrier: CarrierRef,
  point: Pt,
  how: Extract<PointHow, { kind: 'join' }>,
  inside: boolean,
): SolutionStep {
  const line: Seg = [how.through[0].id, how.through[1].id],
    on: Seg = [how.on[0].id, how.on[1].id];
  const name = displayName(point.name);
  const nearest = [how.through[0], how.through[1]].reduce((best, candidate) =>
    radSign(radSub(vLenSq(vSub(candidate.position, point.position)), vLenSq(vSub(best.position, point.position)))) < 0 ? candidate : best,
  );
  return {
    id: `planar-continuation-${line.join('-')}-${on.join('-')}`,
    title: inside
      ? tr('Точка {{0}} на прямой {{1}}', [name, engine.segPlain(on)])
      : tr('Точка {{0}} на продолжении {{1}}', [name, engine.segPlain(line)]),
    lines: [`${texPoint(point)}=${engine.segTex(line)}\\cap ${engine.segTex(on)}`],
    note: inside
      ? tr('Прямая {{0}} пересекает прямую {{1}} в точке {{2}}.', [engine.segPlain(line), engine.segPlain(on), name])
      : tr('Продолжим прямую {{0}} до пересечения с прямой {{1}} в точке {{2}}.', [engine.segPlain(line), engine.segPlain(on), name]),
    cues: [
      carrierCue(carrier),
      { kind: 'segment', from: nearest.position, to: point.position, color: 'result', dashed: true },
      { kind: 'point', at: point.position, label: name, color: 'result' },
    ],
    view: carrierView(carrier),
    defines: name,
  };
}

/** The step that draws the auxiliary line of L6 and marks where the argument cuts it. */
function auxLineStep(engine: Engine, writer: Writer, carrier: CarrierRef, points: Pt[], how: ParallelHow): SolutionStep {
  const through = how.through.id,
    along: Seg = [how.along[0].id, how.along[1].id];
  const q: Seg = [through, points[0].id];
  writer.parallel(q, along);
  const cuts = points.map((point) => {
    const on = (engine.how(point.id) as ParallelHow).on;
    return { point, on: [on[0].id, on[1].id] as Seg };
  });
  const qPlain = engine.segPlain(q),
    alongPlain = engine.segPlain(along);
  const cutsPlain = cuts
    .map(({ point, on }) => tr('с прямой {{0}} — в точке {{1}}', [engine.segPlain(on), displayName(point.name)]))
    .join(', ');
  return {
    id: `planar-aux-${through}-${along.join('-')}`,
    title: tr('Вспомогательная прямая {{0}} ∥ {{1}}', [qPlain, alongPlain]),
    lines: [
      [
        `${engine.segTex(q)}\\parallel ${engine.segTex(along)}`,
        ...cuts.map(({ point, on }) => `${texPoint(point)}\\in ${engine.segTex(on)}`),
      ].join(',\\ '),
    ],
    note: fitNote(
      tr('Через {{0}} проводим прямую, параллельную {{1}}: она пересекается {{2}}. Параллельные прямые дают пары подобных треугольников.', [
        displayName(how.through.name),
        alongPlain,
        cutsPlain,
      ]),
    ),
    cues: [
      carrierCue(carrier),
      ...points.map((point): Cue => ({ kind: 'segment', from: how.through.position, to: point.position, color: 'result', dashed: true })),
      ...points.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'result' })),
      segment(engine, along, 'aux'),
    ],
    view: carrierView(carrier),
    defines: displayName(points[0].name),
  };
}

/** What the argument lacks, said as a fact the class would need. */
function missingFact(engine: Engine, first: Seg, second: Seg): string {
  const wanted = (pair: [Seg, Seg]) =>
    (segKey(pair[0]) === segKey(first) && segKey(pair[1]) === segKey(second)) ||
    (segKey(pair[0]) === segKey(second) && segKey(pair[1]) === segKey(first));
  const config = engine.similarConfigs().find((candidate) => candidate.pairs.some(wanted));
  if (!config)
    return tr('нет пары параллельных прямых, которая дала бы подобные треугольники со сторонами {{0}} и {{1}}', [
      engine.segPlain(first),
      engine.segPlain(second),
    ]);
  const other = config.pairs.find((pair) => !wanted(pair))!;
  return tr('неизвестно отношение {{0}} : {{1}}', [engine.segPlain(other[0]), engine.segPlain(other[1])]);
}

/**
 * The candidate auxiliary lines of L6, each with the points where it is cut.
 *
 * The line goes through an end of the segment or a known point of the cutting line, parallel
 * to a line that already carries known lengths: a line with three or more known points, or
 * the line from the other end to a point of the cutting line — the textbook's «через C
 * прямую, параллельную AP». It is cut by every line of the carrier with three or more known
 * points: where it meets the cutting line it gives the hourglass at K, and where it meets
 * another line the similarity that measures it.
 */
function auxLines(input: PlanarRatioInput, base: Run): KnownPoint[][] {
  const target = input.target;
  if (target.kind !== 'division') return [];
  const byId = new Map(input.points.map((known) => [known.point.id, known.point]));
  const normal = carrierNormal(input.carrier)!;
  const corner = input.carrier.points[0].position;
  const inPlane = (id: string): boolean => radIsZero(vDot(vSub(byId.get(id)!.position, corner), normal));
  const lines = base.long.filter((members) => members.every(inPlane));
  const directions: Seg[] = [
    ...lines.map((members): Seg => [members[0], members[1]]),
    ...base.cutting.flatMap((t): Seg[] => [
      [target.from.id, t],
      [target.to.id, t],
    ]),
  ];
  const candidates: KnownPoint[][] = [];
  for (const pivot of [target.to.id, target.from.id, ...base.cutting]) {
    const through = byId.get(pivot)!;
    const taken: V3[] = [];
    for (const direction of directions) {
      const [d0, d1] = direction.map((id) => byId.get(id)!);
      const d = vSub(d1.position, d0.position);
      if (vParallel(vSub(through.position, d0.position), d) || taken.some((other) => vParallel(other, d))) continue;
      taken.push(d);
      const points: KnownPoint[] = [];
      for (const members of lines) {
        if (members.includes(pivot)) continue;
        const [m0, m1] = members.map((id) => byId.get(id)!);
        const meet = crossLines(through.position, d, m0.position, vSub(m1.position, m0.position));
        if (
          !meet.ok ||
          input.points.some((known) => vEq(known.point.position, meet.at)) ||
          points.some((known) => vEq(known.point.position, meet.at))
        )
          continue;
        const id = `planar-aux-${candidates.length}-${points.length}`;
        points.push({
          point: { id, name: id, position: meet.at },
          how: { kind: 'parallel', through, along: [d0, d1], on: [m0, m1], carrier: input.carrier },
        });
      }
      if (points.length > 0) candidates.push(points);
    }
  }
  return candidates;
}

/**
 * The cutting line, named by two points the argument has already defined. The target point is
 * on it too, but it is found only by the answer step, so the line is not written through it
 * while another known point of the line is at hand.
 */
function cuttingLine(byId: ReadonlyMap<string, Pt>, cutting: readonly string[], target: Pt): [Pt, Pt] {
  return [byId.get(cutting[0])!, cutting.length > 1 ? byId.get(cutting[1])! : target];
}

/**
 * The continuations: where the cutting line and the segment's own line, extended, meet the
 * other lines of the carrier that carry three or more known points.
 */
function continuations(input: PlanarRatioInput, base: Run): KnownPoint[] {
  const target = input.target;
  const byId = new Map(input.points.map((known) => [known.point.id, known.point]));
  // A division extends its cutting line and the segment; two parallel segments extend their own lines (§8 пр. 5: CM to AK′).
  const extended: [Pt, Pt][] =
    target.kind === 'parallel-segments'
      ? [target.first, target.second]
      : base.cutting.length > 0
        ? [cuttingLine(byId, base.cutting, target.point), [target.from, target.to]]
        : [];
  if (extended.length === 0) return [];
  const normal = carrierNormal(input.carrier)!;
  const corner = input.carrier.points[0].position;
  const lines = base.long.filter((members) => members.every((id) => radIsZero(vDot(vSub(byId.get(id)!.position, corner), normal))));
  const points: KnownPoint[] = [];
  for (const [p, r] of extended) {
    for (const members of lines) {
      if (members.includes(p.id) && members.includes(r.id)) continue;
      const [m0, m1] = members.map((id) => byId.get(id)!);
      const meet = crossLines(p.position, vSub(r.position, p.position), m0.position, vSub(m1.position, m0.position));
      if (
        !meet.ok ||
        input.points.some((known) => vEq(known.point.position, meet.at)) ||
        points.some((known) => vEq(known.point.position, meet.at))
      )
        continue;
      const id = `planar-continuation-${points.length}`;
      points.push({
        point: { id, name: id, position: meet.at },
        how: { kind: 'join', through: [p, r], on: [m0, m1], carrier: input.carrier },
      });
    }
  }
  return points;
}

/** Whether the point lies in the plane of the carrier. */
export const inPlaneOf = (carrier: CarrierRef, at: V3): boolean => {
  const [a, b, c] = carrier.points.map((p) => p.position);
  return radIsZero(vDot(vSub(at, a), vCross(vSub(b, a), vSub(c, a))));
};

/**
 * The known points a lemma can use: those in the carrier or in a carrier of some point's
 * provenance, and every point a kept provenance names. A lemma is drawn in one of those planes, so
 * the others only cost the engine its search time.
 */
export function relevantKnown(points: readonly KnownPoint[], carrier: CarrierRef): KnownPoint[] {
  const carriers = [carrier, ...points.flatMap(({ how }) => (how.kind === 'join' || how.kind === 'parallel' ? [how.carrier] : []))];
  const kept = new Set(points.filter(({ point }) => carriers.some((c) => inPlaneOf(c, point.position))).map(({ point }) => point.id));
  const byId = new Map(points.map((entry) => [entry.point.id, entry]));
  for (let grown = true; grown;) {
    grown = false;
    for (const id of [...kept]) {
      const how = byId.get(id)?.how;
      if (!how || how.kind === 'vertex') continue;
      const named = [...how.on, ...(how.kind === 'join' ? how.through : how.kind === 'parallel' ? [how.through, ...how.along] : [])];
      for (const point of named)
        if (byId.has(point.id) && !kept.has(point.id)) {
          kept.add(point.id);
          grown = true;
        }
    }
  }
  return points.filter(({ point }) => kept.has(point.id));
}

/** The §4.2 cost of a shape, for ordering the derivations this engine returns. */
function shapeCost(shape: readonly StepKind[]): number {
  return shape.reduce((sum, kind) => sum + STEP_WEIGHT[kind], 0);
}

/**
 * Derive the target ratio in the carrier.
 *
 * Without an auxiliary line first. Only when that fails — a derivation that needs none is
 * cheaper than any that draws one, and an auxiliary line is not a route of its own — every
 * auxiliary line of L6 (`auxLines`) is tried, one at a time.
 */
export function planarRatio(input: PlanarRatioInput): PlanarRatioResult {
  const key = memoKey(input);
  if (key === null) return derive(input);
  const known = memo.get(key);
  if (known) return structuredClone(known);
  const result = derive(input);
  // First in, first out: a sweep over many figures must not keep every derivation alive.
  if (memo.size >= MEMO_LIMIT) memo.delete(memo.keys().next().value!);
  memo.set(key, structuredClone(result));
  return result;
}

/**
 * The same derivation is asked for many times: the method list, the chosen method and every
 * route that shares a plane pose the same question over the same points. The answer is a pure
 * function of the input and the interface language (which words the steps are written in), so
 * it is kept under that key. A hit hands out a copy, because callers add to the steps they get,
 * and the copy is equal to a fresh derivation, which is why the memo changes no output.
 */
const memo = new Map<string, PlanarRatioResult>();
const MEMO_LIMIT = 400;

/** The key of an input, or null when it holds something that cannot be compared by value. */
function memoKey(input: PlanarRatioInput): string | null {
  let comparable = true;
  const key = JSON.stringify([appLocale(), input], (_name, value: unknown) => {
    if (typeof value === 'bigint') return `${value}n`;
    if (typeof value === 'function') comparable = false;
    return value;
  });
  return comparable ? key : null;
}

function derive(input: PlanarRatioInput): PlanarRatioResult {
  const max = input.maxLemmas ?? MAX_LEMMAS;
  const target = input.target;
  const [first, second] = targetSegs(target);
  let base: Run;
  try {
    base = run(input, max, []);
  } catch (error) {
    if (error instanceof Defect) return { ok: false, error: error.message, limited: false };
    throw error;
  }
  if (base.derivation) return { ok: true, derivations: [base.derivation] };
  const derivations: PlanarDerivation[] = [];
  const found = new Set<string>();
  let limited = base.limited;
  const extended = continuations(input, base);
  const attempts = [
    ...(extended.length > 0 ? [extended] : []),
    ...(input.auxiliaryLine === false ? [] : auxLines(input, base)).map((line) => [
      ...line,
      ...extended.filter((point) => !line.some((other) => vEq(other.point.position, point.point.position))),
    ]),
  ];
  for (const aux of attempts) {
    try {
      const attempt = run(input, max, aux);
      limited ||= attempt.limited;
      const key = attempt.derivation?.steps.map((step) => step.id).join('>');
      if (attempt.derivation && key && !found.has(key)) {
        found.add(key);
        derivations.push(attempt.derivation);
      }
    } catch (error) {
      if (!(error instanceof Defect)) throw error;
    }
  }
  if (derivations.length === 0) {
    const names = `${plainSeg(input, first)} : ${plainSeg(input, second)}`;
    return {
      ok: false,
      limited,
      // The step limit is a detail of the search, not of the mathematics: the reason names what the class would need.
      error: tr('Геометрическое решение пока не выводит отношение {{0}} из подобия треугольников в плоскости {{1}}: {{2}}.', [
        names,
        carrierName(input.carrier),
        base.missing,
      ]),
    };
  }
  derivations.sort((a, b) => shapeCost(a.shape) - shapeCost(b.shape) || a.steps.length - b.steps.length);
  return { ok: true, derivations: derivations.slice(0, MAX_DERIVATIONS) };
}

function plainSeg(input: PlanarRatioInput, s: Seg): string {
  const byId = new Map(input.points.map((known) => [known.point.id, known.point]));
  return s.map((id) => displayName(byId.get(id)?.name ?? '')).join('');
}
