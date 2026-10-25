/** Shared pieces of the dihedral planners: plane membership, the edge of two planes, and feet on the edge. */
import { planeTriple } from '../claim/planes';
import { footOnLine } from '../../geometry/section';
import { RAD_ONE, radDiv, radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { auxiliaryId, compare, stableKey } from '../claim/identity';
import { resolvePoint, resolvePlane } from '../claim/truth';
import type { LineRef, PointDefinition, ProofSnapshot } from '../claim/types';
import type { AngleStrategyInput, ClaimDemand } from './types';
import type { AngleMetricSpine } from './metricDemands';
import { figureStructure } from '../planning/structure/figureStructure';

export const length = (segment: LineRef): ClaimDemand => ({ kind: 'length-sq', segment });
export const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
export const inside = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
export const ortho = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'orthogonal-directions', first, second });
export const pair = (a: string, b: string): LineRef => [a, b].sort(compare) as unknown as LineRef;
const samePair = (a: LineRef, b: LineRef) => stableKey(pair(...a)) === stableKey(pair(...b));
export const HALF = radFromRat(rat(1, 2));

/** A plane witness comes from its definition, a native face, or admitted affine ancestry. */
function membership(snapshot: ProofSnapshot, point: string, plane: string, active = new Set<string>()): boolean {
  const triple = planeTriple(snapshot, plane);
  if (!triple || active.has(point)) return false;
  if (triple.includes(point)) return true;
  const structure = figureStructure(snapshot.figure);
  const faces: readonly (readonly string[])[] = [...structure.faces, ...structure.rings.map((ring) => ring.cycle)];
  if (faces.some((face) => face.includes(point) && triple.every((p) => face.includes(p)))) return true;
  const d = snapshot.points[point]?.definition;
  if (!d || (d.kind !== 'midpoint' && d.kind !== 'division')) return false;
  const next = new Set([...active, point]);
  const t = d.kind === 'midpoint' ? HALF : d.t;
  return radIsZero(t)
    ? membership(snapshot, d.a, plane, next)
    : radEq(t, RAD_ONE)
      ? membership(snapshot, d.b, plane, next)
      : membership(snapshot, d.a, plane, next) && membership(snapshot, d.b, plane, next);
}
export function offEdge(snapshot: ProofSnapshot, point: string, edge: LineRef): boolean {
  const p = resolvePoint(snapshot, point),
    a = resolvePoint(snapshot, edge[0]),
    b = resolvePoint(snapshot, edge[1]);
  return !!p && !!a && !!b && !vIsZero(vCross(vSub(p, a), vSub(b, a)));
}
export interface SectionQuestion {
  readonly edge: LineRef;
  readonly first: string;
  readonly second: string;
  readonly planes?: readonly [string, string];
}
export function sectionQuestion(input: AngleStrategyInput): SectionQuestion | null {
  const { question, base } = input;
  if (question.kind === 'dihedral-edge')
    return { edge: pair(...question.target.edge), first: question.target.first, second: question.target.second };
  if (question.kind !== 'angle-planes') return null;
  const { first, second } = question.target,
    firstPlane = resolvePlane(base, first),
    secondPlane = resolvePlane(base, second);
  if (!firstPlane || !secondPlane || vIsZero(vCross(firstPlane.normal, secondPlane.normal))) return null;
  const common = Object.keys(base.points)
    .sort(compare)
    .filter((point) => membership(base, point, first) && membership(base, point, second));
  // Only independently admitted common points may name the intersection. No coordinate intersection is admitted.
  for (let i = 0; i < common.length; i++)
    for (let j = i + 1; j < common.length; j++) {
      const edge = pair(common[i], common[j]);
      const a = resolvePoint(base, edge[0]),
        b = resolvePoint(base, edge[1]);
      if (!a || !b || vEq(a, b)) continue;
      const firstSide = [...(planeTriple(base, first) ?? [])].sort(compare).find((p) => offEdge(base, p, edge));
      const secondSide = [...(planeTriple(base, second) ?? [])].sort(compare).find((p) => offEdge(base, p, edge));
      if (firstSide && secondSide) return { edge, first: firstSide, second: secondSide, planes: [first, second] };
    }
  return null;
}

/** Choose a semantic endpoint or midpoint before a new foot; coordinates only select a candidate. */
export function footDefinition(base: ProofSnapshot, point: string, edge: LineRef): string | PointDefinition | null {
  const p = resolvePoint(base, point),
    a = resolvePoint(base, edge[0]),
    b = resolvePoint(base, edge[1]);
  if (!p || !a || !b) return null;
  const foot = footOnLine(p, a, b);
  if (!foot || vEq(foot, p)) return null;
  if (vEq(foot, a)) return edge[0];
  if (vEq(foot, b)) return edge[1];
  const definition: PointDefinition = { kind: 'midpoint', a: edge[0], b: edge[1] };
  const candidate = auxiliaryId(definition),
    snapshot = { ...base, points: { ...base.points, [candidate]: { origin: 'auxiliary' as const, definition } } };
  const midpoint = resolvePoint(snapshot, candidate);
  if (midpoint && vEq(foot, midpoint)) {
    const existing = Object.keys(base.points)
      .sort(compare)
      .find((id) => {
        const d = base.points[id].definition;
        return (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, HALF))) && samePair([d.a, d.b], edge);
      });
    return existing ?? definition;
  }
  return { kind: 'foot-line', point, line: edge };
}

export function prepareFoot(spine: AngleMetricSpine, side: string, edge: LineRef, selected: string | PointDefinition): string | null {
  const foot = typeof selected === 'string' ? selected : spine.addAux(selected, 'H');
  if (!spine.construct(foot) || !spine.ensureLength(...edge) || !edge.every((point) => spine.ensureLength(side, point))) return null;
  if (edge.includes(foot)) {
    const other = edge.find((point) => point !== foot)!;
    if (!spine.orthogonal([foot, side], edge))
      for (const [a, b] of [
        [side, other],
        [other, side],
      ])
        spine.add({ kind: 'metric.pythagoras-converse', at: foot, a, b }, [length([foot, a]), length([foot, b]), length([a, b])]);
  } else {
    const definition = spine.snapshot.points[foot].definition;
    if (definition.kind === 'foot-line') {
      spine.add({ kind: 'metric.foot-line-lengths', point: side, a: edge[0], b: edge[1], foot }, [
        { kind: 'foot-line', point: side, line: edge, foot },
        length(edge),
        ...edge.map((point) => length([side, point])),
      ]);
      const p = resolvePoint(spine.snapshot, foot),
        a = resolvePoint(spine.snapshot, edge[0]),
        b = resolvePoint(spine.snapshot, edge[1]);
      if (!p || !a || !b) return null;
      const direction = vSub(b, a),
        t = radDiv(vDot(vSub(p, a), direction), vDot(direction, direction));
      if (!t) return null;
      // This requests the output of the measured-foot theorem above, never an admitted coordinate metric.
      spine.registerDivision(foot, edge[0], edge[1], t);
    } else {
      const division = spine.division(foot);
      if (!division || !radEq(division.t, HALF)) return null;
      spine.add({ kind: 'metric.isosceles-altitude', vertex: side, a: division.a, b: division.b, midpoint: foot }, [
        division,
        length([side, division.a]),
        length([side, division.b]),
        length([division.a, division.b]),
      ]);
    }
  }
  if (!spine.membership(foot, { kind: 'line', line: edge })) return null;
  return foot;
}
