/**
 * Independent answer oracle for the coverage atlas. It reads only the resolved source scene (the
 * authored points) and never calls a solver, a rule, a proof or the exact classifier, so a verified
 * answer is a genuine cross-check of the public result. Numbers are floating point on purpose: the
 * oracle decides which answer is correct, not which proof is complete (a coordinate oracle cannot
 * establish synthetic proof completeness).
 */
import { radToNumber } from '../../math/rad';
import { resolveScene } from '../../model/resolveScene';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';

export type Vec = readonly [number, number, number];
const EPS = 1e-9;
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec): number => Math.sqrt(dot(a, a));
const dist = (a: Vec, b: Vec): number => norm(sub(a, b));
const centroid = (points: readonly Vec[]): Vec => mul(points.reduce<Vec>(add, [0, 0, 0]), 1 / points.length);
const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));

/** The authored points of a task, in floating point, with its polyhedra and the template vertices. */
export interface AtlasGeometry {
  readonly point: (name: string) => Vec;
  readonly has: (name: string) => boolean;
  readonly vertexNames: readonly string[];
  /** The point names of the n-th authored polyhedron (`polyhedron-n` tokens are 1-based). */
  readonly polyhedron: (n: number) => readonly string[];
}

export function atlasGeometry(task: LibraryTask): AtlasGeometry {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(`Atlas oracle: ${loaded.error}`);
  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length) throw new Error('Atlas oracle: unresolved source points');
  const points = new Map<string, Vec>();
  for (const p of resolved.valid) points.set(p.name, [radToNumber(p.position.x), radToNumber(p.position.y), radToNumber(p.position.z)]);
  const vertexNames = loaded.loaded.scene.points.filter((p) => p.role === 'vertex').map((p) => p.name);
  return {
    point: (name) => {
      const found = points.get(name);
      if (!found) throw new Error(`Atlas oracle: unknown point ${name}`);
      return found;
    },
    has: (name) => points.has(name),
    vertexNames,
    polyhedron: (n) => {
      const names = task.polyhedra?.[n - 1];
      if (!names) throw new Error(`Atlas oracle: no polyhedron ${n}`);
      return names;
    },
  };
}

// ---- convex hull, volume, area, plane section -------------------------------------------------

export interface HullFace {
  /** Indices into the input points, in boundary order. */
  readonly ring: readonly number[];
  readonly normal: Vec;
}
function orderRing(points: readonly Vec[], indices: readonly number[], normal: Vec): number[] {
  const c = centroid(indices.map((i) => points[i]));
  const first = sub(points[indices[0]], c);
  const u = mul(first, 1 / norm(first));
  const v = cross(normal, u);
  return [...indices].sort((a, b) => {
    const pa = sub(points[a], c);
    const pb = sub(points[b], c);
    return Math.atan2(dot(pa, v), dot(pa, u)) - Math.atan2(dot(pb, v), dot(pb, u));
  });
}
/** Brute-force hull faces (supporting planes through point triples), outward oriented. */
export function hullFaces(points: readonly Vec[]): HullFace[] {
  const centre = centroid(points);
  const seen = new Set<string>();
  const faces: HullFace[] = [];
  for (let i = 0; i < points.length; i += 1)
    for (let j = i + 1; j < points.length; j += 1)
      for (let k = j + 1; k < points.length; k += 1) {
        let normal = cross(sub(points[j], points[i]), sub(points[k], points[i]));
        const length = norm(normal);
        if (length < EPS) continue;
        normal = mul(normal, 1 / length);
        const side = points.map((p) => dot(sub(p, points[i]), normal));
        if (!(side.every((s) => s <= 1e-7) || side.every((s) => s >= -1e-7))) continue;
        const members = side.flatMap((s, index) => (Math.abs(s) <= 1e-7 ? [index] : []));
        const key = members.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        const outward = dot(sub(points[i], centre), normal) >= 0 ? normal : mul(normal, -1);
        faces.push({ ring: orderRing(points, members, outward), normal: outward });
      }
  return faces;
}
export function hullMeasures(points: readonly Vec[]): { volume: number; area: number; faces: number; vertices: number } {
  const faces = hullFaces(points);
  const centre = centroid(points);
  let volume = 0;
  let area = 0;
  for (const face of faces) {
    const ring = face.ring.map((i) => points[i]);
    for (let k = 1; k + 1 < ring.length; k += 1) {
      const n = cross(sub(ring[k], ring[0]), sub(ring[k + 1], ring[0]));
      area += norm(n) / 2;
      volume += Math.abs(dot(sub(ring[0], centre), n)) / 6;
    }
  }
  return { volume, area, faces: faces.length, vertices: new Set(faces.flatMap((f) => f.ring)).size };
}
/** The polygon in which a plane cuts the hull of the points; fewer than three corners means no section. */
export function planeSection(points: readonly Vec[], planePoint: Vec, normal: Vec): Vec[] {
  const unit = mul(normal, 1 / norm(normal));
  const s = (p: Vec) => dot(sub(p, planePoint), unit);
  const hits: Vec[] = [];
  const push = (p: Vec) => {
    if (!hits.some((h) => dist(h, p) < 1e-7)) hits.push(p);
  };
  for (const face of hullFaces(points)) {
    face.ring.forEach((a, index) => {
      const b = face.ring[(index + 1) % face.ring.length];
      const sa = s(points[a]);
      const sb = s(points[b]);
      if (Math.abs(sa) <= 1e-7) push(points[a]);
      if (sa * sb < -1e-14 && Math.abs(sa) > 1e-7 && Math.abs(sb) > 1e-7)
        push(add(points[a], mul(sub(points[b], points[a]), sa / (sa - sb))));
    });
  }
  if (hits.length < 3) return hits;
  const ordered = orderRing(
    hits,
    hits.map((_, i) => i),
    unit,
  );
  return ordered.map((i) => hits[i]);
}

// ---- polygon classification, strongest class first --------------------------------------------

export type PolygonClass =
  | 'equilateral-triangle'
  | 'right-isosceles-triangle'
  | 'isosceles-triangle'
  | 'right-triangle'
  | 'triangle'
  | 'square'
  | 'rhombus'
  | 'rectangle'
  | 'parallelogram'
  | 'isosceles-trapezoid'
  | 'trapezoid'
  | 'quadrilateral'
  | 'regular-pentagon'
  | 'pentagon'
  | 'regular-hexagon'
  | 'hexagon'
  | 'polygon';
/** Russian keywords of the printed word for each class; a printed answer containing one of them names that class. */
export const POLYGON_WORDS: Record<PolygonClass, string> = {
  'equilateral-triangle': 'равносторонний треугольник',
  'right-isosceles-triangle': 'прямоугольный равнобедренный треугольник',
  'isosceles-triangle': 'равнобедренный треугольник',
  'right-triangle': 'прямоугольный треугольник',
  triangle: 'треугольник',
  square: 'квадрат',
  rhombus: 'ромб',
  rectangle: 'прямоугольник',
  parallelogram: 'параллелограмм',
  'isosceles-trapezoid': 'равнобедренная трапеция',
  trapezoid: 'трапеция',
  quadrilateral: 'четырёхугольник',
  'regular-pentagon': 'правильный пятиугольник',
  pentagon: 'пятиугольник',
  'regular-hexagon': 'правильный шестиугольник',
  hexagon: 'шестиугольник',
  polygon: 'многоугольник',
};
/** Every strictly weaker (still true) name of a class; the atlas reports such answers as weaker, never as wrong. */
export const WEAKER_CLASSES: Record<PolygonClass, readonly PolygonClass[]> = {
  'equilateral-triangle': ['isosceles-triangle', 'triangle'],
  'right-isosceles-triangle': ['right-triangle', 'isosceles-triangle', 'triangle'],
  'isosceles-triangle': ['triangle'],
  'right-triangle': ['triangle'],
  triangle: [],
  square: ['rhombus', 'rectangle', 'parallelogram', 'trapezoid', 'quadrilateral'],
  rhombus: ['parallelogram', 'trapezoid', 'quadrilateral'],
  rectangle: ['parallelogram', 'isosceles-trapezoid', 'trapezoid', 'quadrilateral'],
  parallelogram: ['quadrilateral'],
  'isosceles-trapezoid': ['trapezoid', 'quadrilateral'],
  trapezoid: ['quadrilateral'],
  quadrilateral: [],
  'regular-pentagon': ['pentagon'],
  pentagon: [],
  'regular-hexagon': ['hexagon'],
  hexagon: [],
  polygon: [],
};
export function classifyCorners(corners: readonly Vec[]): PolygonClass {
  const n = corners.length;
  const side = corners.map((p, i) => dist(p, corners[(i + 1) % n]));
  const diagonal = (i: number, j: number) => dist(corners[i], corners[j]);
  const parallel = (i: number, j: number) => {
    const a = sub(corners[(i + 1) % n], corners[i]);
    const b = sub(corners[(j + 1) % n], corners[j]);
    return norm(cross(a, b)) < 1e-7 * norm(a) * norm(b);
  };
  const right = (i: number) => {
    const a = sub(corners[(i + n - 1) % n], corners[i]);
    const b = sub(corners[(i + 1) % n], corners[i]);
    return Math.abs(dot(a, b)) < 1e-7 * norm(a) * norm(b);
  };
  const allEqual = side.every((s) => close(s, side[0]));
  if (n === 3) {
    const [a, b, c] = side;
    const isosceles = close(a, b) || close(b, c) || close(a, c);
    const rightAngle = [0, 1, 2].some(right);
    if (close(a, b) && close(b, c)) return 'equilateral-triangle';
    if (isosceles && rightAngle) return 'right-isosceles-triangle';
    if (isosceles) return 'isosceles-triangle';
    return rightAngle ? 'right-triangle' : 'triangle';
  }
  if (n === 4) {
    const par = parallel(0, 2) && parallel(1, 3);
    if (par) {
      const rect = right(0);
      if (rect && allEqual) return 'square';
      if (allEqual) return 'rhombus';
      return rect ? 'rectangle' : 'parallelogram';
    }
    if (parallel(0, 2) || parallel(1, 3)) {
      const legs = parallel(0, 2) ? [side[1], side[3]] : [side[0], side[2]];
      return close(legs[0], legs[1]) && close(diagonal(0, 2), diagonal(1, 3)) ? 'isosceles-trapezoid' : 'trapezoid';
    }
    return 'quadrilateral';
  }
  const regular = allEqual && corners.every((_, i) => close(diagonal(i, (i + 2) % n), diagonal(0, 2)));
  if (n === 5) return regular ? 'regular-pentagon' : 'pentagon';
  if (n === 6) return regular && close(diagonal(0, 3), 2 * side[0]) ? 'regular-hexagon' : 'hexagon';
  return 'polygon';
}

// ---- line and plane quantities ----------------------------------------------------------------

export function lineLineRelation(p1: Vec, p2: Vec, q1: Vec, q2: Vec): 'parallel' | 'coincident' | 'intersecting' | 'skew' {
  const d1 = sub(p2, p1);
  const d2 = sub(q2, q1);
  const n = cross(d1, d2);
  if (norm(n) < 1e-7 * norm(d1) * norm(d2)) return norm(cross(sub(q1, p1), d1)) < 1e-7 * norm(d1) ? 'coincident' : 'parallel';
  return Math.abs(dot(sub(q1, p1), n)) < 1e-7 * norm(n) * Math.max(1, norm(sub(q1, p1))) ? 'intersecting' : 'skew';
}
/** Distance between two lines (zero when they meet, the parallel distance when parallel). */
export function lineLineDistance(p1: Vec, p2: Vec, q1: Vec, q2: Vec): number {
  const d1 = sub(p2, p1);
  const d2 = sub(q2, q1);
  const n = cross(d1, d2);
  if (norm(n) < 1e-7 * norm(d1) * norm(d2)) return norm(cross(sub(q1, p1), d1)) / norm(d1);
  return Math.abs(dot(sub(q1, p1), n)) / norm(n);
}
/** The angle in degrees between a line and a plane (zero for a parallel or contained line). */
export function linePlaneAngle(p1: Vec, p2: Vec, normal: Vec): number {
  const d = sub(p2, p1);
  return (Math.asin(Math.min(1, Math.abs(dot(d, normal)) / (norm(d) * norm(normal)))) * 180) / Math.PI;
}
export const linePlaneRelation = (p1: Vec, p2: Vec, planePoint: Vec, normal: Vec): 'crossing' | 'parallel' | 'contained' => {
  const d = sub(p2, p1);
  if (Math.abs(dot(d, normal)) > 1e-7 * norm(d) * norm(normal)) return 'crossing';
  return Math.abs(dot(sub(p1, planePoint), normal)) < 1e-7 * norm(normal) ? 'contained' : 'parallel';
};
/** Parameter t of the point p1 + t(p2 - p1) in the plane; null when the line is parallel to it. */
export function segmentPlaneParameter(p1: Vec, p2: Vec, planePoint: Vec, normal: Vec): number | null {
  const d = sub(p2, p1);
  const denominator = dot(d, normal);
  if (Math.abs(denominator) < 1e-9 * norm(d) * norm(normal)) return null;
  return dot(sub(planePoint, p1), normal) / denominator;
}
export const planeNormal = (a: Vec, b: Vec, c: Vec): Vec => cross(sub(b, a), sub(c, a));
export { dist, sub };

// ---- expectations and answer verification ------------------------------------------------------

type ExpectedQuantity = 'angle-degrees' | 'length' | 'ratio' | 'area' | 'volume';
export type AtlasExpectation =
  | { readonly type: 'value'; readonly quantity: ExpectedQuantity; readonly value: number; readonly source: 'coordinate-oracle' }
  | {
      readonly type: 'text';
      /** Any of these printed words names the expected class. */
      readonly anyOf: readonly string[];
      /** Printed words of true but weaker classes; reported as `weaker`, never as a mismatch. */
      readonly weaker?: readonly string[];
      readonly source: 'coordinate-oracle' | 'construction';
    }
  /** A statement to prove: its truth is known; a false statement must never be proved. */
  | { readonly type: 'verdict'; readonly holds: boolean; readonly source: 'coordinate-oracle' | 'construction' }
  /** The task contract does not define the answer (for example a skew-distance of meeting lines); the outcome is only recorded. */
  | { readonly type: 'contract-probe'; readonly note: string; readonly oracle?: number };

export interface PrintedAnswer {
  readonly tex: string;
  readonly text: string | null;
}
export type AnswerCheck = 'verified' | 'weaker' | 'mismatch' | 'unparsed';

// A small recursive-descent evaluator for the printed answer subset: numbers, \dfrac, \sqrt, \pi,
// products, sums, a:b ratios and the inverse trigonometric functions of an angle.
interface Token {
  readonly kind: 'num' | 'cmd' | 'sym';
  readonly text: string;
}
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const text = source.replace(/\\left|\\right|\\,|\\;|\\!|\\ /g, '').replace(/\s+/g, '');
  for (let i = 0; i < text.length;) {
    const rest = text.slice(i);
    const number = /^\d+(?:[.,]\d+)?/.exec(rest);
    const command = /^\\[A-Za-z]+/.exec(rest);
    if (number) {
      tokens.push({ kind: 'num', text: number[0].replace(',', '.') });
      i += number[0].length;
    } else if (command) {
      tokens.push({ kind: 'cmd', text: command[0] });
      i += command[0].length;
    } else {
      tokens.push({ kind: 'sym', text: text[i] });
      i += 1;
    }
  }
  return tokens;
}
class Evaluator {
  degrees = false;
  private position = 0;
  constructor(private readonly tokens: Token[]) {}
  private peek = () => this.tokens[this.position];
  private eat(): Token {
    return this.tokens[this.position++];
  }
  private isSym(text: string): boolean {
    const token = this.peek();
    return token?.kind === 'sym' && token.text === text;
  }
  done(): boolean {
    return this.position >= this.tokens.length;
  }
  ratio(): number {
    let value = this.sum();
    while (this.isSym(':')) {
      this.eat();
      value /= this.sum();
    }
    return value;
  }
  private sum(): number {
    let value = this.term();
    for (;;) {
      if (this.isSym('+')) {
        this.eat();
        value += this.term();
      } else if (this.isSym('-')) {
        this.eat();
        value -= this.term();
      } else return value;
    }
  }
  private startsAtom(): boolean {
    const token = this.peek();
    if (!token) return false;
    if (token.kind === 'num') return true;
    if (token.kind === 'sym') return token.text === '{' || token.text === '(';
    return !['\\approx', '\\circ', '\\cdot', '\\times', '\\prime'].includes(token.text);
  }
  private term(): number {
    let value = this.unary();
    for (;;) {
      const token = this.peek();
      if (token && (token.text === '\\cdot' || token.text === '\\times' || (token.kind === 'sym' && token.text === '*'))) {
        this.eat();
        value *= this.unary();
      } else if (this.isSym('/')) {
        this.eat();
        value /= this.unary();
      } else if (this.startsAtom()) value *= this.unary();
      else return value;
    }
  }
  private unary(): number {
    if (this.isSym('-')) {
      this.eat();
      return -this.unary();
    }
    if (this.isSym('+')) {
      this.eat();
      return this.unary();
    }
    let value = this.atom();
    if (this.isSym('^')) {
      this.eat();
      const token = this.peek();
      if (token?.text === '\\circ') {
        this.eat();
        this.degrees = true;
      } else if (this.isSym('{')) {
        const exponent = this.group();
        value **= exponent;
      } else value **= this.atom();
    }
    // Degrees and minutes written as 35^\circ16^{\prime}: only the exact part before \approx is evaluated.
    return value;
  }
  private group(): number {
    if (!this.isSym('{')) throw new Error('expected {');
    this.eat();
    const value = this.ratio();
    if (!this.isSym('}')) throw new Error('expected }');
    this.eat();
    return value;
  }
  private atom(): number {
    const token = this.eat();
    if (!token) throw new Error('unexpected end');
    if (token.kind === 'num') return Number(token.text);
    if (token.kind === 'sym') {
      if (token.text === '{') {
        this.position -= 1;
        return this.group();
      }
      if (token.text === '(') {
        const value = this.ratio();
        if (!this.isSym(')')) throw new Error('expected )');
        this.eat();
        return value;
      }
      throw new Error(`unexpected ${token.text}`);
    }
    switch (token.text) {
      case '\\dfrac':
      case '\\frac': {
        const numerator = this.group();
        return numerator / this.group();
      }
      case '\\sqrt': {
        let index = 2;
        if (this.isSym('[')) {
          this.eat();
          index = Number(this.eat().text);
          this.eat();
        }
        return Math.pow(this.group(), 1 / index);
      }
      case '\\pi':
        return Math.PI;
      case '\\operatorname': {
        const name = this.group2();
        return this.inverseTrigonometric(name);
      }
      case '\\arcsin':
      case '\\arccos':
      case '\\arctan':
      case '\\arctg':
        return this.inverseTrigonometric(token.text.slice(1));
      default:
        throw new Error(`unsupported ${token.text}`);
    }
  }
  /** `{arcsin}` of \operatorname: the letters arrive as symbols. */
  private group2(): string {
    this.eat();
    let name = '';
    while (!this.isSym('}')) name += this.eat().text;
    this.eat();
    return name;
  }
  private inverseTrigonometric(name: string): number {
    const functions: Record<string, (x: number) => number> = {
      arcsin: Math.asin,
      arccos: Math.acos,
      arctan: Math.atan,
      arctg: Math.atan,
      arcctg: (x) => Math.atan(1 / x),
      arccot: (x) => Math.atan(1 / x),
    };
    const apply = functions[name];
    if (!apply) throw new Error(`unsupported function ${name}`);
    const argument = this.atom();
    this.degrees = true;
    return (apply(argument) * 180) / Math.PI;
  }
}
/** The exact part of a printed numeric answer (after the last `=`, before `\approx`), or null when it is outside the supported subset. */
export function texValue(tex: string): { value: number; degrees: boolean } | null {
  const beforeApprox = tex.split('\\approx')[0];
  const exact = beforeApprox.slice(beforeApprox.lastIndexOf('=') + 1);
  try {
    const evaluator = new Evaluator(tokenize(exact));
    const value = evaluator.ratio();
    return evaluator.done() && Number.isFinite(value) ? { value, degrees: evaluator.degrees } : null;
  } catch {
    return null;
  }
}

/** Compare a public printed answer with an oracle expectation. */
export function checkAnswer(expected: AtlasExpectation, answer: PrintedAnswer): AnswerCheck | 'not-applicable' {
  if (expected.type === 'contract-probe') return 'not-applicable';
  if (expected.type === 'verdict') return 'not-applicable';
  if (expected.type === 'text') {
    const printed = `${answer.text ?? ''} ${answer.tex}`.toLowerCase();
    if (expected.anyOf.some((word) => printed.includes(word.toLowerCase()))) return 'verified';
    if (expected.weaker?.some((word) => printed.includes(word.toLowerCase()))) return 'weaker';
    return answer.text === null && !answer.tex ? 'unparsed' : 'mismatch';
  }
  const parsed = texValue(answer.tex);
  if (!parsed) return 'unparsed';
  if (expected.quantity === 'angle-degrees' && !parsed.degrees) return 'unparsed';
  return close(parsed.value, expected.value) ? 'verified' : 'mismatch';
}

// ---- expectations derived from the authored slots ---------------------------------------------

type SlotValue = LibraryTask['slots'][string];
interface SlotPlane {
  readonly point: Vec;
  readonly normal: Vec;
}
function slotPlane(geometry: AtlasGeometry, value: SlotValue | undefined): SlotPlane | null {
  if (!value) return null;
  if (Array.isArray(value)) {
    if (value.length !== 3) return null;
    const [a, b, c] = value.map(geometry.point);
    return { point: a, normal: planeNormal(a, b, c) };
  }
  const r = value.refs.map(geometry.point);
  if (value.form === 'parallel-line' && r.length === 4) return { point: r[0], normal: cross(sub(r[1], r[0]), sub(r[3], r[2])) };
  if (value.form === 'parallel-lines' && r.length === 5) return { point: r[0], normal: cross(sub(r[2], r[1]), sub(r[4], r[3])) };
  if (value.form === 'parallel-plane' && r.length === 4) return { point: r[0], normal: cross(sub(r[2], r[1]), sub(r[3], r[1])) };
  return null;
}
const slotPoints = (geometry: AtlasGeometry, value: SlotValue | undefined, count: number): Vec[] | null =>
  Array.isArray(value) && value.length === count && !value.some((name) => name.startsWith('polyhedron-'))
    ? value.map(geometry.point)
    : null;
const numeric = (quantity: Extract<AtlasExpectation, { type: 'value' }>['quantity'], v: number): AtlasExpectation => ({
  type: 'value',
  quantity,
  value: v,
  source: 'coordinate-oracle',
});
/** The angle in degrees whose cosine is `projection` over the product of the lengths. */
const angleDegrees = (projection: number, a: Vec, b: Vec): number => {
  const cosine = projection / (norm(a) * norm(b));
  // Snap the rounding noise of a parallel pair: acos is ill-conditioned at 1.
  return cosine > 1 - 1e-12 ? 0 : cosine < -1 + 1e-12 ? 180 : (Math.acos(cosine) * 180) / Math.PI;
};
const POSITION_WORDS = { parallel: 'параллельны', intersecting: 'пересекаются', skew: 'скрещиваются', coincident: 'совпадают' } as const;

/**
 * The expected answer of an authored task, computed from its resolved points alone, or null when the
 * kind has no independent oracle here (constructions, classification of bodies, plane equations).
 * A configuration whose scene does not resolve (for example an unsolved inverse-volume parameter) has none.
 */
export function deriveExpectation(task: LibraryTask): AtlasExpectation | null {
  let geometry: AtlasGeometry;
  try {
    geometry = atlasGeometry(task);
  } catch {
    return null;
  }
  const body = (value: SlotValue | undefined): Vec[] | null => {
    const token = Array.isArray(value) && value.length === 1 ? /^polyhedron-(\d+)$/.exec(value[0]) : null;
    const names = token ? geometry.polyhedron(Number(token[1])) : Array.isArray(value) && value.length === 0 ? geometry.vertexNames : null;
    return names ? names.map(geometry.point) : null;
  };
  const whole = geometry.vertexNames.map(geometry.point);
  const { slots } = task;
  const lines = (): [Vec, Vec, Vec, Vec] | null => {
    const a = slotPoints(geometry, slots.l1, 2);
    const b = slotPoints(geometry, slots.l2, 2);
    return a && b ? [a[0], a[1], b[0], b[1]] : null;
  };
  try {
    switch (task.kind) {
      case 'angle-line-plane': {
        const line = slotPoints(geometry, slots.line, 2);
        const plane = slotPlane(geometry, slots.plane);
        if (!line || !plane) return null;
        if (linePlaneRelation(line[0], line[1], plane.point, plane.normal) !== 'crossing')
          return {
            type: 'contract-probe',
            note: 'line parallel to or in the plane',
            oracle: linePlaneAngle(line[0], line[1], plane.normal),
          };
        return numeric('angle-degrees', linePlaneAngle(line[0], line[1], plane.normal));
      }
      case 'distance-point-plane': {
        const point = slotPoints(geometry, slots.point, 1);
        const plane = slotPlane(geometry, slots.plane);
        if (!point || !plane) return null;
        return numeric('length', Math.abs(dot(sub(point[0], plane.point), plane.normal)) / norm(plane.normal));
      }
      case 'distance-point-line': {
        const point = slotPoints(geometry, slots.point, 1);
        const line = slotPoints(geometry, slots.line, 2);
        if (!point || !line) return null;
        return numeric('length', norm(cross(sub(point[0], line[0]), sub(line[1], line[0]))) / dist(line[0], line[1]));
      }
      case 'distance-skew-lines': {
        const l = lines();
        if (!l) return null;
        const relation = lineLineRelation(...l);
        return relation === 'skew'
          ? numeric('length', lineLineDistance(...l))
          : { type: 'contract-probe', note: `lines are ${relation}`, oracle: lineLineDistance(...l) };
      }
      case 'angle-lines': {
        const l = lines();
        if (!l) return null;
        return numeric('angle-degrees', angleDegrees(Math.abs(dot(sub(l[1], l[0]), sub(l[3], l[2]))), sub(l[1], l[0]), sub(l[3], l[2])));
      }
      case 'angle-planes': {
        const first = slotPlane(geometry, slots.plane1);
        const second = slotPlane(geometry, slots.plane2);
        if (!first || !second) return null;
        return numeric('angle-degrees', angleDegrees(Math.abs(dot(first.normal, second.normal)), first.normal, second.normal));
      }
      case 'dihedral-edge': {
        const edge = slotPoints(geometry, slots.edge, 2);
        const first = slotPoints(geometry, slots.p1, 1);
        const second = slotPoints(geometry, slots.p2, 1);
        if (!edge || !first || !second) return null;
        // The perpendiculars to the edge inside the two faces; the angle between them is the dihedral angle.
        const along = sub(edge[1], edge[0]);
        const away = (p: Vec): Vec => {
          const v = sub(p, edge[0]);
          return sub(v, mul(along, dot(v, along) / dot(along, along)));
        };
        const [u, v] = [away(first[0]), away(second[0])];
        if (norm(u) < EPS || norm(v) < EPS) return null;
        return numeric('angle-degrees', angleDegrees(dot(u, v), u, v));
      }
      case 'segment-length': {
        const s = slotPoints(geometry, slots.segment, 2);
        return s ? numeric('length', dist(s[0], s[1])) : null;
      }
      case 'segment-ratio': {
        const a = slotPoints(geometry, slots.s1, 2);
        const b = slotPoints(geometry, slots.s2, 2);
        return a && b ? numeric('ratio', dist(a[0], a[1]) / dist(b[0], b[1])) : null;
      }
      case 'segment-plane-ratio':
      case 'segment-plane-length': {
        const plane = slotPlane(geometry, slots.plane);
        const from = slotPoints(geometry, slots.from, 1);
        const to = slotPoints(geometry, slots.to, 1);
        if (!plane || !from || !to) return null;
        const t = segmentPlaneParameter(from[0], to[0], plane.point, plane.normal);
        if (t === null || t <= 1e-9 || t >= 1 - 1e-9)
          return {
            type: 'contract-probe',
            note: 'plane parallel to, or meeting an endpoint of, or outside the segment',
            oracle: t ?? undefined,
          };
        return task.kind === 'segment-plane-ratio' ? numeric('ratio', t / (1 - t)) : numeric('length', t * dist(from[0], to[0]));
      }
      case 'triangle-area': {
        const t = slotPoints(geometry, slots.tri, 3);
        return t ? numeric('area', norm(cross(sub(t[1], t[0]), sub(t[2], t[0]))) / 2) : null;
      }
      case 'tetrahedron-volume': {
        const t = slotPoints(geometry, slots.tetra, 4);
        return t ? numeric('volume', Math.abs(dot(cross(sub(t[1], t[0]), sub(t[2], t[0])), sub(t[3], t[0]))) / 6) : null;
      }
      case 'solid-volume':
      case 'solid-surface-area': {
        const points = body(slots.body);
        if (!points) return null;
        const measures = hullMeasures(points);
        return task.kind === 'solid-volume' ? numeric('volume', measures.volume) : numeric('area', measures.area);
      }
      case 'volume-ratio': {
        const top = body(slots.numerator);
        const bottom = slots.denominator === undefined ? whole : body(slots.denominator);
        return top && bottom ? numeric('ratio', hullMeasures(top).volume / hullMeasures(bottom).volume) : null;
      }
      case 'section': {
        const plane = slotPlane(geometry, slots.plane);
        if (!plane) return null;
        const polygon = planeSection(whole, plane.point, plane.normal);
        if (polygon.length < 3) return null;
        let area = 0;
        for (let i = 1; i + 1 < polygon.length; i += 1)
          area += norm(cross(sub(polygon[i], polygon[0]), sub(polygon[i + 1], polygon[0]))) / 2;
        return numeric('area', area);
      }
      case 'section-kind': {
        const plane = slotPlane(geometry, slots.plane);
        if (!plane) return null;
        const polygon = planeSection(whole, plane.point, plane.normal);
        if (polygon.length < 3) return null;
        const code = classifyCorners(polygon);
        return {
          type: 'text',
          anyOf: [POLYGON_WORDS[code]],
          weaker: WEAKER_CLASSES[code].map((weaker) => POLYGON_WORDS[weaker]),
          source: 'coordinate-oracle',
        };
      }
      case 'lines-position': {
        const l = lines();
        return l ? { type: 'text', anyOf: [POSITION_WORDS[lineLineRelation(...l)]], source: 'coordinate-oracle' } : null;
      }
      case 'prove-lines-parallel':
      case 'prove-lines-skew':
      case 'prove-lines-perpendicular': {
        const l = lines();
        if (!l) return null;
        const relation = lineLineRelation(...l);
        const holds =
          task.kind === 'prove-lines-parallel'
            ? relation === 'parallel'
            : task.kind === 'prove-lines-skew'
              ? relation === 'skew'
              : Math.abs(dot(sub(l[1], l[0]), sub(l[3], l[2]))) < 1e-7 * dist(l[0], l[1]) * dist(l[2], l[3]) &&
                relation !== 'parallel' &&
                relation !== 'coincident';
        return { type: 'verdict', holds, source: 'coordinate-oracle' };
      }
      case 'prove-line-plane-parallel':
      case 'prove-line-plane-perpendicular': {
        const line = slotPoints(geometry, slots.line, 2);
        const plane = slotPlane(geometry, slots.plane);
        if (!line || !plane) return null;
        const holds =
          task.kind === 'prove-line-plane-parallel'
            ? linePlaneRelation(line[0], line[1], plane.point, plane.normal) === 'parallel'
            : linePlaneAngle(line[0], line[1], plane.normal) > 90 - 1e-7;
        return { type: 'verdict', holds, source: 'coordinate-oracle' };
      }
      case 'prove-planes-parallel': {
        const first = slotPlane(geometry, slots.plane1);
        const second = slotPlane(geometry, slots.plane2);
        if (!first || !second) return null;
        const parallel = norm(cross(first.normal, second.normal)) < 1e-7 * norm(first.normal) * norm(second.normal);
        return {
          type: 'verdict',
          holds: parallel && Math.abs(dot(sub(second.point, first.point), first.normal)) > 1e-7 * norm(first.normal),
          source: 'coordinate-oracle',
        };
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}
