/** Typed fixture constructors; all asserted numbers are authored, never read from a solver. */
import { radFromRat, radSqrtRat, radAdd, radMulRat, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { ReferenceDraft, TeacherReference } from './references';
import type { MetricReferenceExpected } from './references.expected';
import type { ReferenceAssertion, ReferenceEvidence, ReferencePoint } from './references.exact';
import type { SolutionMethod } from '../types';
export const q = (n: number, d = 1): Rad => radFromRat(rat(n, d));
export const radicalSum = (n: number, coefficient: number, root: number): Rad =>
  radAdd(q(n), radMulRat(radSqrtRat(rat(root)), rat(coefficient)));
export const mid = (a: ReferencePoint, b: ReferencePoint): ReferencePoint => ({ mean: [a, b] });
export const mean = (...points: ReferencePoint[]): ReferencePoint => ({ mean: points });
export const along = (a: ReferencePoint, b: ReferencePoint, n: number, d = 1): ReferencePoint => ({ along: [a, b, q(n, d)] });
export const foot = (from: ReferencePoint, a: ReferencePoint, b: ReferencePoint): ReferencePoint => ({ footLine: [from, a, b] });
function pointLabel(point: ReferencePoint): string {
  if (typeof point === 'string') return point;
  if ('mean' in point) return `mean(${point.mean.map(pointLabel).join(',')})`;
  if ('along' in point) return `division(${pointLabel(point.along[0])},${pointLabel(point.along[1])})`;
  return `foot(${point.footLine.map(pointLabel).join(',')})`;
}
const labels = (...points: ReferencePoint[]): string => points.map(pointLabel).join(', ');
export const length = (a: ReferencePoint, b: ReferencePoint, n: number, d = 1): ReferenceAssertion => ({
  claim: `Squared length (${labels(a, b)}) is ${n}/${d}`,
  kind: 'length2',
  points: [a, b],
  value: q(n, d),
});
export const area = (a: ReferencePoint, b: ReferencePoint, c: ReferencePoint, n: number, d = 1): ReferenceAssertion => ({
  claim: `Squared area (${labels(a, b, c)}) is ${n}/${d}`,
  kind: 'area2',
  points: [a, b, c],
  value: q(n, d),
});
export const volume = (
  a: ReferencePoint,
  b: ReferencePoint,
  c: ReferencePoint,
  e: ReferencePoint,
  n: number,
  d = 1,
): ReferenceAssertion => ({
  claim: `Squared volume (${labels(a, b, c, e)}) is ${n}/${d}`,
  kind: 'volume2',
  points: [a, b, c, e],
  value: q(n, d),
});
export const perpendicular = (a: ReferencePoint, b: ReferencePoint, c: ReferencePoint, d: ReferencePoint): ReferenceAssertion => ({
  claim: `Nonzero directions (${labels(a, b)}) and (${labels(c, d)}) are perpendicular`,
  kind: 'perpendicular',
  lines: [
    [a, b],
    [c, d],
  ],
});
export const parallel = (a: ReferencePoint, b: ReferencePoint, c: ReferencePoint, d: ReferencePoint): ReferenceAssertion => ({
  claim: `Nonzero directions (${labels(a, b)}) and (${labels(c, d)}) are parallel`,
  kind: 'parallel',
  lines: [
    [a, b],
    [c, d],
  ],
});
export const dot = (
  a: ReferencePoint,
  b: ReferencePoint,
  c: ReferencePoint,
  d: ReferencePoint,
  n: number,
  denominator = 1,
): ReferenceAssertion => ({
  claim: `Directed scalar product (${labels(a, b)})·(${labels(c, d)}) is ${n}/${denominator}`,
  kind: 'dot',
  lines: [
    [a, b],
    [c, d],
  ],
  value: q(n, denominator),
});
export type ExpandedReferenceDraft = ReferenceDraft & { readonly evidence: ReferenceEvidence };
export function draft(
  task: string,
  method: SolutionMethod,
  teacherSteps: readonly string[],
  keyRules: readonly string[],
  expected: TeacherReference['expected'],
  evidence: ReferenceEvidence,
  source?: TeacherReference['provenance']['source'],
): ExpandedReferenceDraft {
  return { task, method, teacherSteps, keyRules, expected, evidence, source };
}
export const answer = (
  quantity: MetricReferenceExpected['quantity'],
  n: number,
  d: number,
  tex: string,
  cosineSign?: -1 | 0 | 1,
): MetricReferenceExpected => ({ quantity, squared: q(n, d), tex, ...(cosineSign === undefined ? {} : { cosineSign }) });
