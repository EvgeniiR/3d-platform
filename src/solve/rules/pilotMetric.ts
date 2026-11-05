import { theoremLength } from './theoremDeclaration';
import { heldPythagoras } from './heldPythagoras';
import { pythagorasBackward } from './backwardMetric';
import { incrementalDistanceRoots } from './incrementalDistances';
import { compare } from '../claim/identity';
import { constructionDefinitionMatches, definitionIntroduces, definitionOutputs } from '../definitions/declarations';
import type { BoundRuleView, Claim, LineRef, ProofSnapshot } from '../claim/types';
import { RAD_ZERO, RAD_ONE, radSub, radAdd, radDiv, radIsZero, radMul, radSign } from '../../math/rad';
import { vCross, vIsZero, vSub } from '../../math/vec3';
import {
  boundExistence,
  boundPremises,
  direction,
  existence,
  findClaim,
  line,
  makeRule,
  orthogonal,
  planeNormal,
  position,
  result,
  sameLine,
} from './pilotIncidence';

function length(facts: readonly Claim[], a: string, b: string) {
  return findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(a, b)) && radSign(claim.value) > 0);
}
/** All positive actual metric witnesses, including alternatives hidden by legacy first matches. */
function boundLengths(view: BoundRuleView, segment: LineRef) {
  return view.matching('length-sq', (claim) => sameLine(claim.segment, segment) && radSign(claim.value) > 0);
}
export const constructionFootLine = makeRule({
  id: 'construction.foot-line',
  family: 'construction',
  chapter: 'perpendicularity',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [foot, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b)))
      if (record.definition.kind === 'foot-line')
        yield { kind: 'construction.foot-line', point: record.definition.point, line: record.definition.line, foot };
  },
  bound: {
    domain(view, binding) {
      const record = view.snapshot.points[binding.foot],
        definition = record?.definition;
      if (
        definition?.kind !== 'foot-line' ||
        !constructionDefinitionMatches(view.snapshot, binding.foot, { kind: 'foot-line', point: binding.point, line: binding.line })
      )
        return false;
      const point = position(view.snapshot, binding.point),
        a = position(view.snapshot, binding.line[0]),
        vector = direction(view.snapshot, binding.line);
      return !!(point && a && vector && !vIsZero(vCross(vSub(point, a), vector)) && position(view.snapshot, binding.foot));
    },
    select: (view, binding) => boundExistence(view, [binding.point, ...binding.line]),
  },
  hypotheses: (snapshot, binding, facts) => existence(snapshot, [binding.point, ...binding.line], facts),
  conclude(snapshot, binding) {
    const record = snapshot.points[binding.foot],
      definition = record?.definition;
    if (
      definition?.kind !== 'foot-line' ||
      !constructionDefinitionMatches(snapshot, binding.foot, { kind: 'foot-line', point: binding.point, line: binding.line })
    )
      return null;
    const point = position(snapshot, binding.point),
      a = position(snapshot, binding.line[0]),
      vector = direction(snapshot, binding.line);
    if (!point || !a || !vector || vIsZero(vCross(vSub(point, a), vector)) || !position(snapshot, binding.foot)) return null;
    return {
      outputs: definitionOutputs(binding.foot, { kind: 'foot-line', point: binding.point, line: binding.line }),
      introduces: definitionIntroduces(record, binding.foot),
    };
  },
});
/** A declared perpendicular to a plane keeps the same checked meaning for authored and generated feet. */
export const constructionFootPlane = makeRule({
  id: 'construction.foot-plane',
  family: 'construction',
  chapter: 'perpendicularity',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [foot, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b))) {
      if (!view.spend()) return;
      if (record.definition.kind !== 'foot-plane') continue;
      for (const [plane, carrier] of Object.entries(view.snapshot.planes)) {
        if (!view.spend()) return;
        if (
          'triple' in carrier &&
          constructionDefinitionMatches(view.snapshot, foot, { kind: 'foot-plane', point: record.definition.point, plane: carrier.triple })
        )
          yield { kind: 'construction.foot-plane', point: record.definition.point, plane, foot };
      }
    }
  },
  hypotheses(snapshot, binding, facts) {
    const plane = snapshot.planes[binding.plane];
    return plane &&
      'triple' in plane &&
      constructionDefinitionMatches(snapshot, binding.foot, { kind: 'foot-plane', point: binding.point, plane: plane.triple }) &&
      direction(snapshot, [binding.point, binding.foot]) &&
      planeNormal(snapshot, binding.plane)
      ? existence(snapshot, [binding.point, ...plane.triple], facts)
      : null;
  },
  conclude(snapshot, binding) {
    const plane = snapshot.planes[binding.plane],
      record = snapshot.points[binding.foot];
    if (!plane || !('triple' in plane) || !record) return null;
    return {
      outputs: definitionOutputs(binding.foot, { kind: 'foot-plane', point: binding.point, plane: plane.triple }, binding.plane),
      introduces: definitionIntroduces(record, binding.foot),
    };
  },
});
export const metricPythagoras = makeRule({
  id: 'metric.pythagoras',
  theorem: {
    inverse: heldPythagoras,
    backwardEarly: true,
    outputKinds: ['length-sq'],
    reads: ['orthogonal-directions', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.a, binding.b)];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  backward: pythagorasBackward('metric.pythagoras'),
  backwardKinds: ['length-sq'],
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'orthogonal-directions') {
        for (const at of claim.first.filter((point) => claim.second.includes(point))) {
          const a = claim.first.find((point) => point !== at)!,
            b = claim.second.find((point) => point !== at)!;
          yield { kind: 'metric.pythagoras', at, a, b };
        }
      }
  },
  bound: {
    domain: (_view, binding) => binding.at !== binding.a && binding.at !== binding.b && binding.a !== binding.b,
    *select(view, binding) {
      const fixed = boundPremises(view, [orthogonal(line(binding.at, binding.a), line(binding.at, binding.b))]);
      if (!fixed) return;
      for (const first of boundLengths(view, line(binding.at, binding.a)))
        for (const second of boundLengths(view, line(binding.at, binding.b))) {
          if (!view.spend()) return;
          yield [...fixed, first, second];
        }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const first = length(facts, binding.at, binding.a),
      second = length(facts, binding.at, binding.b);
    return first && second ? [orthogonal(line(binding.at, binding.a), line(binding.at, binding.b)), first, second] : null;
  },
  conclude(_snapshot, binding, premises) {
    const first = premises[1],
      second = premises[2];
    return first.kind === 'length-sq' && second.kind === 'length-sq'
      ? result(theoremLength(binding.a, binding.b, radAdd(first.value, second.value)))
      : null;
  },
});
/** Pythagoras solved for a leg; the right angle is evidence, never inferred from lengths. */
export const metricPythagorasLeg = makeRule({
  id: 'metric.pythagoras-leg',
  theorem: {
    inverse: heldPythagoras,
    backwardEarly: true,
    outputKinds: ['length-sq'],
    reads: ['orthogonal-directions', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.at, binding.b)];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b], planes: [] }),
  },
  backward: pythagorasBackward('metric.pythagoras-leg'),
  backwardKinds: ['length-sq'],
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'orthogonal-directions') continue;
      for (const at of claim.first.filter((point) => claim.second.includes(point))) {
        const a = claim.first.find((point) => point !== at)!,
          b = claim.second.find((point) => point !== at)!;
        yield { kind: 'metric.pythagoras-leg', at, a, b };
        yield { kind: 'metric.pythagoras-leg', at, a: b, b: a };
      }
    }
  },
  bound: {
    domain: (_view, binding) => binding.at !== binding.a && binding.at !== binding.b && binding.a !== binding.b,
    *select(view, binding) {
      const fixed = boundPremises(view, [orthogonal(line(binding.at, binding.a), line(binding.at, binding.b))]);
      if (!fixed) return;
      for (const leg of boundLengths(view, line(binding.at, binding.a)))
        for (const hypotenuse of boundLengths(view, line(binding.a, binding.b))) {
          if (!view.spend()) return;
          if (radSign(radSub(hypotenuse.value, leg.value)) > 0) yield [...fixed, leg, hypotenuse];
        }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const leg = length(facts, binding.at, binding.a),
      hypotenuse = length(facts, binding.a, binding.b);
    return leg && hypotenuse ? [orthogonal(line(binding.at, binding.a), line(binding.at, binding.b)), leg, hypotenuse] : null;
  },
  conclude(_snapshot, binding, premises) {
    const leg = premises[1],
      hypotenuse = premises[2];
    if (leg.kind !== 'length-sq' || hypotenuse.kind !== 'length-sq') return null;
    const value = radSub(hypotenuse.value, leg.value);
    return radSign(value) > 0 ? result(theoremLength(binding.at, binding.b, value)) : null;
  },
});
export const metricRightTriangleAltitude = makeRule({
  id: 'metric.right-triangle-altitude',
  theorem: {
    outputKinds: ['length-sq'],
    reads: ['foot-line', 'orthogonal-directions', 'length-sq'],
    outputs: (binding) => {
      return [theoremLength(binding.at, binding.foot)];
    },
    dependencies: (binding) => ({ points: [binding.at, binding.a, binding.b, binding.foot], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'foot-line')
        yield { kind: 'metric.right-triangle-altitude', at: claim.point, a: claim.line[0], b: claim.line[1], foot: claim.foot };
  },
  bound: {
    domain: (_view, binding) => binding.at !== binding.a && binding.at !== binding.b && binding.a !== binding.b,
    *select(view, binding) {
      const fixed = boundPremises(view, [
        orthogonal(line(binding.at, binding.a), line(binding.at, binding.b)),
        { kind: 'foot-line', point: binding.at, line: line(binding.a, binding.b), foot: binding.foot },
      ]);
      if (!fixed) return;
      for (const first of boundLengths(view, line(binding.at, binding.a)))
        for (const second of boundLengths(view, line(binding.at, binding.b)))
          for (const hypotenuse of boundLengths(view, line(binding.a, binding.b))) {
            if (!view.spend()) return;
            yield [fixed[0], first, second, hypotenuse, fixed[1]];
          }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const first = length(facts, binding.at, binding.a),
      second = length(facts, binding.at, binding.b),
      hypotenuse = length(facts, binding.a, binding.b);
    return first && second && hypotenuse
      ? [
          orthogonal(line(binding.at, binding.a), line(binding.at, binding.b)),
          first,
          second,
          hypotenuse,
          { kind: 'foot-line', point: binding.at, line: line(binding.a, binding.b), foot: binding.foot },
        ]
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const first = premises[1],
      second = premises[2],
      hypotenuse = premises[3];
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq' || hypotenuse.kind !== 'length-sq' || radSign(hypotenuse.value) <= 0)
      return null;
    const value = radDiv(radMul(first.value, second.value), hypotenuse.value);
    return value ? result({ kind: 'length-sq', segment: line(binding.at, binding.foot), value }) : null;
  },
});
export const distancePerpendicular = makeRule({
  id: 'distance.perpendicular',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['in-plane', 'line-perp-plane', 'length-sq'],
    outputs: (binding) => {
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.foot], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'line-perp-plane')
        for (const foot of claim.line) {
          const point = claim.line.find((id) => id !== foot)!;
          yield { kind: 'distance.perpendicular', point, foot, plane: claim.plane };
        }
  },
  bound: {
    domain: (view, binding) => binding.point !== binding.foot && !!planeNormal(view.snapshot, binding.plane),
    *select(view, binding) {
      const fixed = boundPremises(view, [
        { kind: 'in-plane', point: binding.foot, plane: binding.plane },
        { kind: 'line-perp-plane', line: line(binding.point, binding.foot), plane: binding.plane },
      ]);
      if (!fixed) return;
      for (const metric of boundLengths(view, line(binding.point, binding.foot))) {
        if (!view.spend()) return;
        yield [...fixed, metric];
      }
    },
  },
  hypotheses(snapshot, binding, facts) {
    const metric = length(facts, binding.point, binding.foot);
    return metric && planeNormal(snapshot, binding.plane)
      ? [
          { kind: 'in-plane', point: binding.foot, plane: binding.plane },
          { kind: 'line-perp-plane', line: line(binding.point, binding.foot), plane: binding.plane },
          metric,
        ]
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const metric = premises[2];
    return metric.kind === 'length-sq'
      ? result({ kind: 'distance-sq', point: binding.point, plane: binding.plane, value: metric.value })
      : null;
  },
});
export const distanceZero = makeRule({
  id: 'distance.zero',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['in-plane'],
    outputs: (binding) => {
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point], planes: [binding.plane] }),
  },
  family: 'definition',
  chapter: 'perpendicularity',
  cost: 0,
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'in-plane') yield { kind: 'distance.zero', point: claim.point, plane: claim.plane };
  },
  bound: {
    domain: (view, binding) => !!planeNormal(view.snapshot, binding.plane),
    *select(view, binding) {
      const premises = boundPremises(view, [{ kind: 'in-plane', point: binding.point, plane: binding.plane }]);
      if (premises) yield premises;
    },
  },
  hypotheses: (snapshot, binding) =>
    planeNormal(snapshot, binding.plane) ? [{ kind: 'in-plane', point: binding.point, plane: binding.plane }] : null,
  conclude: (_snapshot, binding) => result({ kind: 'distance-sq', point: binding.point, plane: binding.plane, value: RAD_ZERO }),
});
type ScaleBinding = { readonly point: string; readonly a: string; readonly b: string; readonly plane: string };
type ScaleView = BoundRuleView;

/**
 * The two directions of scaling a distance along the line a-b with a in the plane. `inverse` measures at the
 * dividing point and scales back to the far end b; otherwise the dividing point is the asked one and the
 * known distance is that of b.
 */
const scaleDomain = (view: ScaleView, binding: ScaleBinding) =>
  !!direction(view.snapshot, line(binding.a, binding.b)) && !!planeNormal(view.snapshot, binding.plane);
const onLine = (binding: ScaleBinding) => (claim: { readonly point: string; readonly a: string; readonly b: string }) =>
  claim.point === binding.point && ((claim.a === binding.a && claim.b === binding.b) || (claim.a === binding.b && claim.b === binding.a));
const share = (division: Extract<Claim, { kind: 'division' }>, binding: ScaleBinding) =>
  division.a === binding.a ? division.t : radSub(RAD_ONE, division.t);
const knownPoint = (binding: ScaleBinding, inverse: boolean) => (inverse ? binding.point : binding.b);
function* scaleSelect(view: ScaleView, binding: ScaleBinding, inverse: boolean) {
  const fixed = boundPremises(view, [{ kind: 'in-plane', point: binding.a, plane: binding.plane }]);
  if (!fixed) return;
  for (const division of view.matching('division', onLine(binding))) {
    if (inverse && radIsZero(share(division, binding))) continue;
    for (const metric of view.matching(
      'distance-sq',
      (claim) => claim.point === knownPoint(binding, inverse) && claim.plane === binding.plane && radSign(claim.value) >= 0,
    )) {
      if (!view.spend()) return;
      yield [...fixed, division, metric];
    }
  }
}
function scaleHypotheses(snapshot: ProofSnapshot, binding: ScaleBinding, facts: readonly Claim[], inverse: boolean) {
  const division = findClaim(facts, 'division', onLine(binding));
  const metric = findClaim(
    facts,
    'distance-sq',
    (claim) => claim.point === knownPoint(binding, inverse) && claim.plane === binding.plane && radSign(claim.value) >= 0,
  );
  if (!division || !metric || !direction(snapshot, line(binding.a, binding.b)) || !planeNormal(snapshot, binding.plane)) return null;
  return [{ kind: 'in-plane', point: binding.a, plane: binding.plane } as const, division, metric];
}
function scaleConclude(binding: ScaleBinding, premises: readonly Claim[], inverse: boolean) {
  const division = premises[1],
    metric = premises[2];
  if (division.kind !== 'division' || metric.kind !== 'distance-sq') return null;
  const t = share(division, binding);
  if (inverse && radIsZero(t)) return null;
  const square = radMul(t, t),
    value = inverse ? radDiv(metric.value, square) : radMul(square, metric.value);
  return value ? result({ kind: 'distance-sq', point: inverse ? binding.b : binding.point, plane: binding.plane, value }) : null;
}

/**
 * Distance scaling along a line (roadmap 1.4): the measurement is moved to a convenient point and scaled back
 * to the asked far end. A school technique that is one printed step, priced as itself.
 */
export const distanceAffineScale = makeRule({
  id: 'distance.affine-scale',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['division', 'in-plane', 'distance-sq'],
    outputs: (binding) => {
      return [{ kind: 'distance-sq', point: binding.inverse ? binding.b : binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.a, binding.b], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'division')
        for (const plane of Object.keys(view.snapshot.planes).sort(compare)) {
          yield { kind: 'distance.affine-scale', point: claim.point, a: claim.a, b: claim.b, plane, inverse: true };
          yield { kind: 'distance.affine-scale', point: claim.point, a: claim.b, b: claim.a, plane, inverse: true };
        }
  },
  bound: {
    domain: scaleDomain,
    *select(view, binding) {
      if (binding.inverse) yield* scaleSelect(view, binding, true);
    },
  },
  hypotheses: (snapshot, binding, facts) => (binding.inverse ? scaleHypotheses(snapshot, binding, facts, true) : null),
  conclude: (_snapshot, binding, premises) => (binding.inverse ? scaleConclude(binding, premises, true) : null),
});

/**
 * The height share: the asked point divides a segment from a point of the plane and the distance of the far
 * end is known. The rule packages the projection point (2), the parallel by similarity (1) and the perpendicular
 * transferred to it (1) with the projection lemma the curriculum does not state (1), and it is priced as that work.
 * It is a candidate like any other: the objective decides, and the packaged proof wins when it is shorter or needs
 * less arithmetic than the similarity derivation.
 */
export const distanceShareScale = makeRule({
  id: 'distance.share-scale',
  theorem: {
    inverse: incrementalDistanceRoots,
    outputKinds: ['distance-sq'],
    reads: ['division', 'in-plane', 'distance-sq'],
    outputs: (binding) => {
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    },
    dependencies: (binding) => ({ points: [binding.point, binding.a, binding.b], planes: [binding.plane] }),
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 5,
  print: 'step',
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'division')
        for (const plane of Object.keys(view.snapshot.planes).sort(compare)) {
          yield { kind: 'distance.share-scale', point: claim.point, a: claim.a, b: claim.b, plane };
          yield { kind: 'distance.share-scale', point: claim.point, a: claim.b, b: claim.a, plane };
        }
  },
  bound: {
    domain: scaleDomain,
    select: (view, binding) => scaleSelect(view, binding, false),
  },
  hypotheses: (snapshot, binding, facts) => scaleHypotheses(snapshot, binding, facts, false),
  conclude: (_snapshot, binding, premises) => scaleConclude(binding, premises, false),
});
