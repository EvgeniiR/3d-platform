/**
 * Bench-local witnesses: exact truth of selected assertions, never a school proof replay.
 * Trusted dependencies are source template/scene resolution and exact scalar/vector primitives.
 * Section boundaries and solid measures use the template topology below, independently of the
 * production hull, section walk, measurement pipeline, solve(), and task-book expected strings.
 * Assumptions and teaching paragraphs remain unparsed and pedagogically unreviewed.
 */
import type { BodyGeometry } from '../../model/bodies';
import { bodyInvariant, roundAnswerMatches, roundMeasure } from './references.round-validation';
import { footOnLine } from '../../geometry/section';
import { radAbs, radAdd, radEq, radIsZero, radMul, radMulRat, radSign, radSqrt, radSquare, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub, vTriple, type V3 } from '../../math/vec3';
import type { LibraryTask } from '../../tasks/library';
import type { TaskKind } from '../types';
import { area2, checkSectionBoundary, dist2, div, facesOf, len2, need, polygonArea2, q, sourcePlane, vol2 } from './references.geometry';
import { validateQualitativeExpected } from './references.qualitative';
import { selectedReferenceSolidFaces } from './references.selected-solid-validation';
import type { MetricReferenceExpected } from './references.expected';
import type { TeacherReference } from './references';
import type { ReferenceCheck } from './references.validation';

export type ReferencePoint =
  | string
  | { readonly mean: readonly ReferencePoint[] }
  | { readonly along: readonly [ReferencePoint, ReferencePoint, Rad] }
  | { readonly footLine: readonly [ReferencePoint, ReferencePoint, ReferencePoint] };
export type Pair = readonly [ReferencePoint, ReferencePoint];
export type Triple = readonly [ReferencePoint, ReferencePoint, ReferencePoint];
export type ReferenceAssertion =
  | { readonly claim: string; readonly kind: 'body-radius2' | 'body-radius6' | 'body-slant2'; readonly body: string; readonly value: Rad }
  | { readonly claim: string; readonly kind: 'length2'; readonly points: Pair; readonly value: Rad }
  | { readonly claim: string; readonly kind: 'area2'; readonly points: Triple; readonly value: Rad }
  | {
      readonly claim: string;
      readonly kind: 'volume2';
      readonly points: readonly [ReferencePoint, ReferencePoint, ReferencePoint, ReferencePoint];
      readonly value: Rad;
    }
  | { readonly claim: string; readonly kind: 'dot'; readonly lines: readonly [Pair, Pair]; readonly value: Rad }
  | { readonly claim: string; readonly kind: 'perpendicular' | 'parallel'; readonly lines: readonly [Pair, Pair] };
export interface ReferenceEvidence {
  readonly kind: TaskKind;
  /** Mathematical conventions and givens relied on by this draft; these are not parsed. */
  readonly assumptions: readonly string[];
  readonly constructions?: readonly { readonly name: string; readonly at: ReferencePoint }[];
  readonly assertions: readonly ReferenceAssertion[];
  /** Full cyclic boundary, not merely three points defining the plane. */
  readonly section?: readonly ReferencePoint[];
  /** Complete supporting facet cycles, tied to the authored selected-body field. */
  readonly solidFaces?: readonly (readonly string[])[];
}

export function validateExactEvidence(
  reference: TeacherReference,
  source: LibraryTask,
  sourcePoints: ReadonlyMap<string, V3>,
  sourceBodies: ReadonlyMap<string, BodyGeometry> = new Map(),
): ReferenceCheck[] {
  const evidence = need(reference.evidence, 'missing typed evidence');
  if (evidence.kind !== source.kind) throw new Error('Reference validation: task kind mismatch');
  if (!evidence.assumptions.length || !evidence.assertions.length) throw new Error('Reference validation: empty evidence');
  const points = new Map(sourcePoints);
  const p = (point: ReferencePoint): V3 => {
    if (typeof point === 'string') return need(points.get(point), `missing point ${point}`);
    if ('mean' in point) {
      if (!point.mean.length) throw new Error('Reference validation: empty centroid');
      return vCentroid(point.mean.map(p));
    }
    if ('along' in point) {
      const [a, b, t] = point.along;
      return vAdd(p(a), vScale(vSub(p(b), p(a)), t));
    }
    return need(footOnLine(...(point.footLine.map(p) as [V3, V3, V3])), 'degenerate foot line');
  };
  const checks: ReferenceCheck[] = [];
  const check = (claim: string, holds: boolean, role: ReferenceCheck['role'] = 'intermediate'): void => {
    checks.push({ claim, holds, role });
  };
  check('The reference method is advertised by the source task', !!source.methods?.includes(reference.method));
  const constructed = new Set<string>();
  for (const { name, at } of evidence.constructions ?? []) {
    if (constructed.has(name)) throw new Error(`Reference validation: duplicate construction ${name}`);
    constructed.add(name);
    const value = p(at);
    if (points.has(name)) check(`${name} agrees with its given construction`, vEq(p(name), value), 'construction');
    else points.set(name, value);
  }
  const direction = (pair: Pair): V3 => vSub(p(pair[1]), p(pair[0]));
  for (const assertion of evidence.assertions) {
    let holds: boolean;
    switch (assertion.kind) {
      case 'body-radius2':
      case 'body-radius6':
      case 'body-slant2':
        holds = radEq(bodyInvariant(need(sourceBodies.get(assertion.body), 'missing source body'), assertion.kind), assertion.value);
        break;
      case 'length2':
        holds = radEq(len2(...(assertion.points.map(p) as [V3, V3])), assertion.value);
        break;
      case 'area2':
        holds = radEq(area2(...(assertion.points.map(p) as [V3, V3, V3])), assertion.value);
        break;
      case 'volume2':
        holds = radEq(vol2(...(assertion.points.map(p) as [V3, V3, V3, V3])), assertion.value);
        break;
      case 'dot':
        holds = radEq(vDot(...(assertion.lines.map(direction) as [V3, V3])), assertion.value);
        break;
      case 'parallel':
      case 'perpendicular': {
        const [u, v] = assertion.lines.map(direction);
        holds = !vIsZero(u) && !vIsZero(v) && (assertion.kind === 'parallel' ? vParallel(u, v) : radIsZero(vDot(u, v)));
        break;
      }
    }
    check(assertion.claim, holds);
  }
  const slot = (key: string, count: number): V3[] => {
    const names = source.slots[key];
    if (!Array.isArray(names) || names.length !== count) throw new Error(`Reference validation: unsupported ${key} slot`);
    return names.map(p);
  };
  const target = (key = 'plane') => sourcePlane(source, p, key);
  const line = (key: string): V3 => {
    const [a, b] = slot(key, 2);
    const u = vSub(b, a);
    if (vIsZero(u)) throw new Error('Reference validation: degenerate line');
    return u;
  };
  if (!('squared' in reference.expected)) {
    const holds = validateQualitativeExpected(reference.expected, { source, p, slot, target, line, check });
    check('The exact answer agrees with independent source geometry', holds, 'answer');
    return checks;
  }
  const bodySlot = source.kind === 'section' ? source.slots.target : source.slots.body;
  if (Array.isArray(bodySlot) && bodySlot.length === 1 && sourceBodies.has(bodySlot[0])) {
    const body = need(sourceBodies.get(bodySlot[0]), 'missing selected body');
    const actual = roundMeasure(body, { source, p, slot, target, line, check });
    check('The exact answer agrees with independent source geometry', roundAnswerMatches(reference.expected, actual), 'answer');
    return checks;
  }
  let answer: Rad;
  let orientationHolds = true;
  let quantity: MetricReferenceExpected['quantity'];
  switch (source.kind) {
    case 'distance-point-plane':
      quantity = 'distance';
      answer = dist2(slot('point', 1)[0], target());
      break;
    case 'distance-point-line': {
      quantity = 'distance';
      const from = slot('point', 1)[0];
      const [a, b] = slot('line', 2);
      answer = len2(from, need(footOnLine(from, a, b), 'degenerate line'));
      break;
    }
    case 'distance-skew-lines': {
      quantity = 'distance';
      const [a] = slot('l1', 2);
      const [b] = slot('l2', 2);
      const normal = vCross(line('l1'), line('l2'));
      answer = div(radSquare(vDot(vSub(b, a), normal)), vLenSq(normal));
      check('The specified lines are genuinely skew', radSign(answer) > 0);
      break;
    }
    case 'angle-line-plane': {
      quantity = 'sine-angle';
      const u = line('line');
      const n = target().normal;
      answer = div(radSquare(vDot(u, n)), radMul(vLenSq(u), vLenSq(n)));
      break;
    }
    case 'angle-lines':
    case 'angle-planes':
    case 'dihedral-edge': {
      quantity = 'cosine-angle';
      let u: V3;
      let v: V3;
      if (source.kind === 'angle-lines') {
        u = line('l1');
        v = line('l2');
      } else if (source.kind === 'angle-planes') {
        u = target('plane1').normal;
        v = target('plane2').normal;
      } else {
        const [a, b] = slot('edge', 2);
        const edge = vSub(b, a);
        const ray = (key: string): V3 => {
          const w = vSub(slot(key, 1)[0], a);
          return vSub(w, vScale(edge, div(vDot(w, edge), vLenSq(edge))));
        };
        u = ray('p1');
        v = ray('p2');
        orientationHolds = reference.expected.cosineSign !== undefined && radSign(vDot(u, v)) === reference.expected.cosineSign;
        check('The cosine sign retains the specified dihedral half-planes', orientationHolds);
      }
      answer = div(radSquare(vDot(u, v)), radMul(vLenSq(u), vLenSq(v)));
      break;
    }
    case 'triangle-area':
      quantity = 'area';
      answer = area2(...(slot('tri', 3) as [V3, V3, V3]));
      break;
    case 'tetrahedron-volume':
      quantity = 'volume';
      answer = vol2(...(slot('tetra', 4) as [V3, V3, V3, V3]));
      break;
    case 'segment-length':
      quantity = 'length';
      answer = len2(...(slot('segment', 2) as [V3, V3]));
      break;
    case 'segment-plane-length':
    case 'segment-plane-ratio': {
      const from = slot('from', 1)[0],
        to = slot('to', 1)[0];
      const u = vSub(to, from),
        cut = target();
      if (vIsZero(u)) throw new Error('Reference validation: degenerate target segment');
      const denominator = vDot(u, cut.normal);
      if (radIsZero(denominator)) throw new Error('Reference validation: nonunique segment–plane intersection');
      const t = div(vDot(vSub(cut.point, from), cut.normal), denominator);
      const remaining = radAdd(q(1), radMulRat(t, rat(-1)));
      if (radSign(t) < 0 || radSign(remaining) < 0) throw new Error('Reference validation: intersection outside the target segment');
      check('The unique cutting point lies on the directed source segment', true, 'construction');
      if (source.kind === 'segment-plane-ratio') {
        quantity = 'ratio';
        answer = radSquare(div(t, remaining));
      } else {
        quantity = 'length';
        answer = radMul(radSquare(t), vLenSq(u));
      }
      break;
    }
    case 'segment-ratio':
      quantity = 'ratio';
      answer = div(len2(...(slot('s1', 2) as [V3, V3])), len2(...(slot('s2', 2) as [V3, V3])));
      break;
    case 'section': {
      if (source.slots.target) throw new Error('Reference validation: only the template section is supported');
      quantity = 'area';
      const cut = target();
      const corners = need(evidence.section, 'missing complete section boundary').map(p);
      checkSectionBoundary(source, p, cut, corners, check);
      answer = polygonArea2(corners);
      break;
    }
    case 'solid-volume':
    case 'solid-surface-area': {
      if (!Object.keys(source.slots).length && evidence.solidFaces)
        throw new Error('Reference validation: declared selected boundary requires an authored body target');
      const selected = Object.keys(source.slots).length
        ? selectedReferenceSolidFaces(source, p, need(evidence.solidFaces, 'missing complete selected solid boundary'), check)
        : { faces: facesOf(source), valid: true };
      orientationHolds &&= selected.valid;
      const faces = selected.faces.map((f) => f.map(p));
      const centre = vCentroid([...new Set(selected.faces.flat())].map(p));
      let measure = q(0);
      for (const face of faces) {
        if (source.kind === 'solid-surface-area')
          measure = radAdd(measure, need(radSqrt(polygonArea2(face)), 'unsupported exact face area'));
        else
          for (let i = 1; i + 1 < face.length; i++)
            measure = radAdd(
              measure,
              radMulRat(radAbs(vTriple(vSub(face[0], centre), vSub(face[i], centre), vSub(face[i + 1], centre))), rat(1, 6)),
            );
      }
      quantity = source.kind === 'solid-volume' ? 'volume' : 'area';
      answer = radSquare(measure);
      break;
    }
    default:
      throw new Error(`Reference validation: unsupported answer kind ${source.kind}`);
  }
  if (quantity !== reference.expected.quantity) throw new Error('Reference validation: quantity kind mismatch');
  check(
    'The exact answer agrees with independent source geometry',
    radEq(answer, reference.expected.squared) && orientationHolds && reference.expected.piPower === undefined,
    'answer',
  );
  return checks;
}
