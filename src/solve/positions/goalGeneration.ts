import { generateConcurrentGoals } from './concurrentGoalGeneration';
/** Source incidences and school direction criteria generate position witnesses without native recipe identities. */
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, Triple } from '../claim/types';
import type { ClaimDemand } from '../planning/demandTypes';
import { MetricSpine } from '../planning/metricDemands';
import { appendNativeDirectedEquality, appendParallelDirections } from '../planning/schoolConstructions';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { boundConstructedPlans } from '../planning/sourceGoalGeneration';
import { collinear, transferTriangle } from './closureStrategies';
import type { PositionQuestion, PositionRecipe } from './types';
const key = (l: LineRef) => stableKey(canonicalLine(l));
const parallel = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'parallel-directions', first, second });
const member = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const direction = (line: LineRef, plane: string): ClaimDemand => ({ kind: 'direction-in-plane', line, plane });
/** A midline parallel to the third side of its triangle: `end` lies on the side `apex`–`side`, the target is `side`–`other`. */
interface Midline {
  readonly apex: string;
  readonly side: string;
  readonly other: string;
  readonly end: string;
  readonly authored: LineRef;
  readonly target: LineRef;
}
export function proveParallel(s: MetricSpine, first: LineRef, second: LineRef): boolean {
  return parallelRoute(s, first, second) !== null;
}
function parallelRoute(s: MetricSpine, first: LineRef, second: LineRef): { readonly midline?: Midline } | null {
  if (key(first) === key(second)) return null;
  if (appendParallelDirections(s, first, second)) return {};
  // Two diagonals of faces that a native edge translates onto each other are opposite sides of a parallelogram.
  if (appendNativeDirectedEquality(s, first, second) ?? appendNativeDirectedEquality(s, first, [second[1], second[0]])) return {};
  for (const [authored, target] of [
    [first, second],
    [second, first],
  ] as const) {
    const [m, n] = authored,
      md = s.division(m),
      nd = s.division(n);
    if (!md || !nd) continue;
    const apex = [md.a, md.b].find((p) => [nd.a, nd.b].includes(p));
    if (!apex) continue;
    const a = md.a === apex ? md.b : md.a,
      b = nd.a === apex ? nd.b : nd.a;
    const mt = md.a === apex ? md.t : radSub(RAD_ONE, md.t),
      nt = nd.a === apex ? nd.t : radSub(RAD_ONE, nd.t);
    if (a === b || radIsZero(mt) || !radEq(mt, nt)) continue;
    const face = sectionNativeFaces(s.base.figure!).find((c) => [apex, a, b].every((p) => c.includes(p)));
    if (!face) continue;
    const reference: LineRef = [a, b],
      triangle: Triple = [apex, a, b],
      plane = s.carrier(face.slice(0, 3) as unknown as Triple);
    if (!s.construct(m) || !s.construct(n)) continue;
    s.add({ kind: 'section.native-face', cycle: face, plane });
    s.add({ kind: 'section.noncollinear', cycle: face, triangle }, [{ kind: 'convex-polygon', cycle: face }]);
    s.add({ kind: 'section.thales-converse', apex, first: reference, second: authored }, [{ kind: 'noncollinear', triangle }, md, nd]);
    if (key(reference) === key(target)) return { midline: { apex, side: a, other: b, end: m, authored, target } };
    if (!appendParallelDirections(s, reference, target)) continue;
    s.add({ kind: 'parallel.transitive', first: authored, via: reference, second: target }, [
      parallel(authored, reference),
      parallel(reference, target),
    ]);
    return {};
  }
  return null;
}
export function outside(s: MetricSpine, point: string, face: Cycle, plane: string): boolean {
  const vertices = new Set(sectionNativeFaces(s.base.figure!).flat());
  if (vertices.has(point) && !face.includes(point)) {
    s.add({ kind: 'position.native-outside', point, face, plane });
    return true;
  }
  const d = s.division(point);
  if (!d) return false;
  const a = face.includes(d.a) ? d.a : face.includes(d.b) ? d.b : null,
    b = a === d.a ? d.b : d.a;
  if (!a || !vertices.has(b) || face.includes(b) || !s.construct(point) || !s.membership(a, { kind: 'plane', plane })) return false;
  const t = a === d.a ? d.t : radSub(RAD_ONE, d.t);
  if (radIsZero(t)) return false;
  s.add({ kind: 'position.native-outside', point: b, face, plane });
  s.add({ kind: 'position.division-outside', point, a, b, plane }, [d, member(a, plane), { kind: 'not-in-plane', point: b, plane }]);
  return true;
}
function containedDirection(s: MetricSpine, line: LineRef, plane: string): boolean {
  if (!s.contained(line, plane)) return false;
  s.add({ kind: 'section.direction-contained', line, plane }, [{ kind: 'line-in-plane', line, plane }]);
  return true;
}
function transfer(s: MetricSpine, line: LineRef, reference: LineRef, plane: string): boolean {
  if (!containedDirection(s, reference, plane) || !proveParallel(s, line, reference)) return false;
  s.add({ kind: 'section.direction-transfer', line, reference, plane }, [parallel(line, reference), direction(reference, plane)]);
  return true;
}
/** Two independent shared directions certify all directions of either carrier plane. */
function nativePlaneDirections(s: MetricSpine, first: Cycle, firstPlane: string, second: Cycle, secondPlane: string): boolean {
  const triangle: Triple = [first[0], first[1], first[first.length - 1]],
    directions = [canonicalLine([triangle[0], triangle[1]]), canonicalLine([triangle[0], triangle[2]])] as const;
  for (const carrier of directions) {
    let reference: LineRef | undefined;
    for (let i = 0; i < second.length && !reference; i++)
      for (let j = i + 1; j < second.length; j++)
        if (proveParallel(s, carrier, [second[i], second[j]])) {
          reference = [second[i], second[j]];
          break;
        }
    if (!reference || !containedDirection(s, carrier, firstPlane) || !transfer(s, carrier, reference, secondPlane)) return false;
  }
  s.add({ kind: 'section.native-face', cycle: first, plane: firstPlane });
  s.add({ kind: 'section.noncollinear', cycle: first, triangle }, [{ kind: 'convex-polygon', cycle: first }]);
  s.add({ kind: 'section.nonparallel', first: directions[0], second: directions[1], triangle }, [{ kind: 'noncollinear', triangle }]);
  s.add({ kind: 'position.plane-directions', first: firstPlane, second: secondPlane, directions }, [
    ...directions.flatMap((line) => [direction(line, firstPlane), direction(line, secondPlane)]),
    { kind: 'not-parallel-directions', first: directions[0], second: directions[1] },
  ]);
  return true;
}
export function generatePositionGoals(
  base: import('../claim/types').ProofSnapshot,
  question: PositionQuestion,
  limits = { candidates: 8, auxiliaries: 3 },
) {
  question =
    question.kind === 'prove-line-plane-parallel'
      ? { ...question, line: canonicalLine(question.line) }
      : question.kind === 'prove-planes-parallel' || question.kind === 'prove-segments-concurrent'
        ? question
        : { ...question, first: canonicalLine(question.first), second: canonicalLine(question.second) };
  const plans: (PositionRecipe | null)[] = [],
    faces = sectionNativeFaces(base.figure!);
  const finish = (s: MetricSpine) => plans.push(s.finish(`goal.position.${plans.length}`));
  if (question.kind === 'prove-segments-concurrent') return generateConcurrentGoals(base, question, limits);
  const faceOf = (plane: string) => {
    const t = planeTriple(base, plane);
    return t && faces.find((f) => t.every((p) => f.includes(p)));
  };
  if (question.kind === 'prove-line-plane-parallel') {
    const face = faceOf(question.plane);
    if (!face) return boundConstructedPlans<PositionRecipe>([null], limits);
    for (let i = 0; i < face.length; i++)
      for (let j = i + 1; j < face.length; j++) {
        const s = new MetricSpine(base),
          reference: LineRef = [face[i], face[j]];
        if (!transfer(s, question.line, reference, question.plane)) {
          plans.push(null);
          continue;
        }
        const witness = question.line.find((point) => outside(s, point, face, question.plane));
        if (!witness || !s.membership(witness, { kind: 'line', line: question.line })) {
          plans.push(null);
          continue;
        }
        s.add({ kind: 'position.parallel-line-plane', line: question.line, plane: question.plane, witness }, [
          direction(question.line, question.plane),
          on(witness, question.line),
          { kind: 'not-in-plane', point: witness, plane: question.plane },
        ]);
        finish(s);
      }
    for (const carrierFace of faces) {
      if (carrierFace === face) continue;
      const s = new MetricSpine(base),
        carrierPlane = s.carrier(carrierFace.slice(0, 3) as unknown as Triple);
      if (
        !containedDirection(s, question.line, carrierPlane) ||
        !nativePlaneDirections(s, carrierFace, carrierPlane, face, question.plane)
      ) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'section.plane-direction-transfer', line: question.line, first: carrierPlane, second: question.plane }, [
        { kind: 'parallel-plane-directions', first: carrierPlane, second: question.plane },
        direction(question.line, carrierPlane),
      ]);
      const witness = question.line.find((point) => outside(s, point, face, question.plane));
      if (!witness || !s.membership(witness, { kind: 'line', line: question.line })) {
        plans.push(null);
        continue;
      }
      s.add({ kind: 'position.parallel-line-plane', line: question.line, plane: question.plane, witness }, [
        direction(question.line, question.plane),
        on(witness, question.line),
        { kind: 'not-in-plane', point: witness, plane: question.plane },
      ]);
      finish(s);
    }
  } else if (question.kind === 'prove-planes-parallel') {
    const first = faceOf(question.first),
      second = faceOf(question.second),
      t = planeTriple(base, question.first);
    if (!first || !second || !t) return boundConstructedPlans<PositionRecipe>([null], limits);
    const s = new MetricSpine(base);
    if (nativePlaneDirections(s, first, question.first, second, question.second)) {
      const witness = first.find((point) => outside(s, point, second, question.second));
      if (witness && s.membership(witness, { kind: 'plane', plane: question.first })) {
        s.add({ kind: 'position.parallel-planes', first: question.first, second: question.second, witness }, [
          { kind: 'parallel-plane-directions', first: question.first, second: question.second },
          member(witness, question.first),
          { kind: 'not-in-plane', point: witness, plane: question.second },
        ]);
        finish(s);
      } else plans.push(null);
    } else plans.push(null);
  } else {
    // A midline lies in the plane of its triangle, so no plane through the third side excludes a point of the midline.
    // The strict exclusion is the triangle's noncollinearity: the end of the midline on a side is not on the third side.
    if (question.kind !== 'prove-lines-skew') {
      const s = new MetricSpine(base),
        route = parallelRoute(s, question.first, question.second);
      const midline = route?.midline;
      if (midline) {
        const { apex, side, other, end, authored, target } = midline;
        if (
          s.membership(end, { kind: 'line', line: authored }) &&
          collinear(s, [side, end], [side, apex], [side, apex]) &&
          collinear(s, [side, other], [side, other], [side, other])
        ) {
          transferTriangle(s, [side, other, end], [side, other, apex]);
          s.add({ kind: 'position.parallel-lines', first: authored, second: target, witness: { kind: 'noncollinear', point: end } }, [
            parallel(authored, target),
            on(end, authored),
            { kind: 'noncollinear', triangle: [end, ...target] },
          ]);
          finish(s);
        }
      }
    }
    for (const [first, second] of [
      [question.first, question.second],
      [question.second, question.first],
    ] as const)
      for (const face of faces) {
        const s = new MetricSpine(base),
          plane = s.carrier(face.slice(0, 3) as unknown as Triple);
        if (!s.contained(second, plane)) {
          plans.push(null);
          continue;
        }
        const witness = first.find((point) => outside(s, point, face, plane));
        if (!witness || !s.membership(witness, { kind: 'line', line: first })) {
          plans.push(null);
          continue;
        }
        if (question.kind !== 'prove-lines-skew' && proveParallel(s, first, second)) {
          s.add({ kind: 'position.parallel-lines', first, second, witness: { kind: 'outside-plane', point: witness, plane } }, [
            parallel(first, second),
            on(witness, first),
            { kind: 'line-in-plane', line: second, plane },
            { kind: 'not-in-plane', point: witness, plane },
          ]);
          finish(s);
          continue;
        }
        const intersection = first.find((point) => point !== witness && s.membership(point, { kind: 'plane', plane }));
        if (!intersection || !s.membership(intersection, { kind: 'line', line: first }) || !s.noncollinear(intersection, ...second)) {
          plans.push(null);
          continue;
        }
        s.add({ kind: 'section.native-face', cycle: face, plane });
        s.add({ kind: 'section.noncollinear', cycle: face, triangle: [intersection, ...second] }, [
          { kind: 'convex-polygon', cycle: face },
        ]);
        s.add({ kind: 'position.skew', first, second, plane, intersection, outside: witness }, [
          { kind: 'line-in-plane', line: second, plane },
          on(intersection, first),
          member(intersection, plane),
          on(witness, first),
          { kind: 'not-in-plane', point: witness, plane },
          { kind: 'noncollinear', triangle: [intersection, ...second] },
        ]);
        finish(s);
      }
  }
  return boundConstructedPlans<PositionRecipe>(plans, limits);
}
