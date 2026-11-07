/** Independent bench geometry shared by numeric and qualitative reference witnesses. */
import { planeFromPoints, type Plane } from '../../geometry/section';
import { radDiv, radFromRat, radIsZero, radMulRat, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { V3_ZERO, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub, vTriple, type V3 } from '../../math/vec3';
import type { LibraryTask } from '../../tasks/library';
import type { ReferencePoint } from './references.exact';
import type { ReferenceCheck } from './references.validation';
export type RecordCheck = (claim: string, holds: boolean, role?: ReferenceCheck['role']) => void;
export interface ReferenceContext {
  readonly source: LibraryTask;
  readonly p: (point: ReferencePoint) => V3;
  readonly slot: (key: string, count: number) => V3[];
  readonly target: (key?: string) => Plane;
  readonly line: (key: string) => V3;
  readonly check: RecordCheck;
}
export const q = (n: number, d = 1): Rad => radFromRat(rat(n, d));
export function need<T>(value: T | null | undefined, reason: string): T {
  if (value == null) throw new Error(`Reference validation: ${reason}`);
  return value;
}
export const div = (a: Rad, b: Rad): Rad => need(radDiv(a, b), 'degenerate or unsupported exact quotient');
export const plane = (a: V3, b: V3, c: V3): Plane => need(planeFromPoints(a, b, c), 'degenerate plane');
export const len2 = (a: V3, b: V3): Rad => vLenSq(vSub(b, a));
export const area2 = (a: V3, b: V3, c: V3): Rad => radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
export const vol2 = (a: V3, b: V3, c: V3, d: V3): Rad => radMulRat(radSquare(vTriple(vSub(b, a), vSub(c, a), vSub(d, a))), rat(1, 36));
export const dist2 = (p: V3, target: Plane): Rad => div(radSquare(vDot(vSub(p, target.point), target.normal)), vLenSq(target.normal));
export function polygonArea2(corners: readonly V3[]): Rad {
  const origin = need(corners[0], 'empty polygon');
  let sum = V3_ZERO;
  for (let i = 1; i + 1 < corners.length; i++) sum = vAdd(sum, vCross(vSub(corners[i], origin), vSub(corners[i + 1], origin)));
  return radMulRat(vLenSq(sum), rat(1, 4));
}

/** Template topology is enumerated here, independently of hull/section/measure solvers. */
export function facesOf(source: LibraryTask): string[][] {
  const ring = (n: number): string[] => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N'].slice(0, n);
  const prism = (base: string[]): string[][] => [
    base,
    base.map((s) => `${s}1`),
    ...base.map((a, i) => {
      const b = base[(i + 1) % base.length];
      return [a, b, `${b}1`, `${a}1`];
    }),
  ];
  const pyramid = (base: string[], apex: string): string[][] => [base, ...base.map((a, i) => [a, base[(i + 1) % base.length], apex])];
  switch (source.template.id) {
    case 'cube':
    case 'box':
    case 'parallelepiped':
    case 'trapezoid-prism':
      return prism(ring(4));
    case 'prism':
    case 'frustum-pyramid':
      // The two rings of a truncated pyramid are joined by trapezoids with the same incidence as a prism's rectangles.
      return prism(ring(Number(source.template.params.n)));
    case 'general-prism':
      return prism(ring(3));
    case 'pyramid':
      return pyramid(ring(Number(source.template.params.n)), 'S');
    case 'parallelogram-pyramid':
      return pyramid(ring(4), 'S');
    case 'general-triangular-pyramid':
      return pyramid(ring(3), 'S');
    case 'tetrahedron':
    case 'general-tetrahedron':
      return pyramid(ring(3), 'D');
    case 'octahedron':
      return [...pyramid(ring(4), 'S').slice(1), ...pyramid(ring(4), 'S1').slice(1)];
    default:
      throw new Error(`Reference validation: unsupported topology ${source.template.id}`);
  }
}

/** Resolve a source plane by its typed definition, independently of solver plane planning. */
export function sourcePlane(source: LibraryTask, p: ReferenceContext['p'], key = 'plane'): Plane {
  const value = source.slots[key];
  if (Array.isArray(value)) {
    if (value.length !== 3) throw new Error('Reference validation: unsupported plane slot');
    return plane(...(value.map(p) as [V3, V3, V3]));
  }
  if (!value) throw new Error('Reference validation: missing plane slot');
  const r = value.refs.map(p);
  let normal: V3;
  if (value.form === 'parallel-line' && r.length === 4) normal = vCross(vSub(r[1], r[0]), vSub(r[3], r[2]));
  else if (value.form === 'parallel-lines' && r.length === 5) normal = vCross(vSub(r[2], r[1]), vSub(r[4], r[3]));
  else if (value.form === 'parallel-plane' && r.length === 4) normal = vCross(vSub(r[2], r[1]), vSub(r[3], r[1]));
  else throw new Error('Reference validation: unsupported plane definition');
  if (vIsZero(normal)) throw new Error('Reference validation: degenerate plane');
  return { point: r[0], normal };
}

export function checkSectionBoundary(
  source: LibraryTask,
  p: ReferenceContext['p'],
  cut: Plane,
  corners: readonly V3[],
  check: RecordCheck,
): boolean {
  let valid = true;
  const record: RecordCheck = (claim, holds, role) => {
    valid &&= holds;
    check(claim, holds, role);
  };
  if (corners.length < 3) throw new Error('Reference validation: incomplete section boundary');
  const faces = facesOf(source);
  const edges = new Map<string, readonly [string, string]>();
  for (const face of faces)
    face.forEach((a, i) => {
      const b = face[(i + 1) % face.length];
      edges.set([a, b].sort().join('/'), [a, b]);
    });
  const hits: V3[] = [];
  for (const [a, b] of edges.values()) {
    const u = p(a);
    const v = p(b);
    const su = vDot(vSub(u, cut.point), cut.normal);
    const sv = vDot(vSub(v, cut.point), cut.normal);
    if (radIsZero(su)) hits.push(u);
    if (radIsZero(sv)) hits.push(v);
    if (radSign(su) * radSign(sv) < 0) hits.push(vAdd(u, vScale(vSub(v, u), div(su, radSub(su, sv)))));
  }
  record(
    'Every cut edge meets a claimed boundary vertex and every vertex is reached',
    hits.length > 0 && hits.every((h) => corners.some((c) => vEq(h, c))) && corners.every((c) => hits.some((h) => vEq(h, c))),
    'construction',
  );
  record(
    'The boundary vertices are distinct and lie in the cutting plane',
    corners.every((c, i) => radIsZero(vDot(vSub(c, cut.point), cut.normal)) && corners.slice(i + 1).every((d) => !vEq(c, d))),
    'construction',
  );
  // All other vertices must lie strictly on the same side of each cyclic edge. This rejects
  // bow ties, repeated/collinear corners and an arbitrary permutation of the correct hit set.
  const sides = corners
    .map((a, i) => {
      const b = corners[(i + 1) % corners.length];
      return corners
        .filter((_, j) => j !== i && j !== (i + 1) % corners.length)
        .map((c) => radSign(vDot(vCross(vSub(b, a), vSub(c, a)), cut.normal)));
    })
    .flat();
  record('The stated cycle is a strictly convex section boundary', sides.every((s) => s > 0) || sides.every((s) => s < 0), 'construction');

  return valid;
}
