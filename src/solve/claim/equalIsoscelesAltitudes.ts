import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, stableKey } from './identity';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { RuleBinding } from './types';

const half = radFromRat(rat(1, 2));

type CheckedAltitude = {
  readonly binding: RuleBinding;
  readonly premises: readonly { readonly claim: SemanticInference['premises'][number]['claim'] }[];
};

/** These two checked median theorems concern congruent triangles on the same base.
 * Compare the original side premises, so matching printed heights cannot establish congruence. */
export function equalIsoscelesAltitudes(first: CheckedAltitude, second: CheckedAltitude): boolean {
  const x = first.binding,
    y = second.binding;
  if (
    x.kind !== 'metric.isosceles-altitude' ||
    y.kind !== 'metric.isosceles-altitude' ||
    x.vertex === y.vertex ||
    x.midpoint !== y.midpoint ||
    ![y.a, y.b].includes(x.a) ||
    ![y.a, y.b].includes(x.b)
  )
    return false;
  const sides = (inference: CheckedAltitude, vertex: string) => {
    const claims = inference.premises.map((premise) => premise.claim);
    if (
      !claims.some(
        (d) => d.kind === 'division' && d.point === x.midpoint && [d.a, d.b].includes(x.a) && [d.a, d.b].includes(x.b) && radEq(d.t, half),
      )
    )
      return;
    return [
      [vertex, x.a],
      [vertex, x.b],
      [x.a, x.b],
    ].map(([a, b]) => {
      const side = claims.find((c) => c.kind === 'length-sq' && c.segment.includes(a) && c.segment.includes(b));
      return side?.kind === 'length-sq' ? side.value : undefined;
    });
  };
  const firstSides = sides(first, x.vertex),
    secondSides = sides(second, y.vertex);
  return (
    !!firstSides &&
    !!secondSides &&
    firstSides.every((value, at) => {
      const other = secondSides[at];
      return !!value && !!other && radEq(value, other);
    })
  );
}

/** A shared explanation applies only in a paragraph that prints both lengths. */
export function pairedAltitudes(node: SemanticExplanationNode) {
  const earlier: SemanticInference[] = [];
  const representative = new Map<string, Extract<RuleBinding, { kind: 'metric.isosceles-altitude' }>>();
  const explainedTogether = new Set<string>();
  const altitudes = node.inferences.filter((inference) => inference.binding.kind === 'metric.isosceles-altitude');
  if (altitudes.length < 2) return { representative, explainedTogether };
  for (const owner of node.owners) {
    const inference = altitudes.find((candidate) => candidate.owner === owner);
    if (!inference || !node.assertions.some(({ evidence, claim }) => evidence.app === owner && claim.kind === 'length-sq')) continue;
    const prior = earlier.find((other) => equalIsoscelesAltitudes(other, inference));
    if (prior?.binding.kind === 'metric.isosceles-altitude') {
      representative.set(inference.owner, prior.binding);
      explainedTogether.add(prior.owner);
    } else earlier.push(inference);
  }
  return { representative, explainedTogether };
}

type SideAltitude = Extract<RuleBinding, { kind: 'regular.side-altitude' }>;

/** Equilateral triangles with the same measured side and its midpoint share a median length. */
export function previousEquilateralMedians(node: SemanticExplanationNode, previous: readonly SemanticExplanationNode[]) {
  const representative = new Map<string, SideAltitude>();
  if (!node.inferences.some(({ binding }) => binding.kind === 'regular.side-altitude' && binding.cycle.length === 3)) return representative;
  type SquaredLength = Extract<SemanticInference['premises'][number]['claim'], { kind: 'length-sq' }>;
  const seen: { binding: SideAltitude; side: string; square: SquaredLength['value'] }[] = [];
  for (const paragraph of [...previous, node]) {
    for (const owner of paragraph.owners) {
      const inference = paragraph.inferences.find((entry) => entry.owner === owner);
      if (!inference) continue;
      const b = inference.binding;
      if (
        b.kind !== 'regular.side-altitude' ||
        b.cycle.length !== 3 ||
        !paragraph.assertions.some(({ claim, evidence }) => evidence.app === owner && claim.kind === 'length-sq') ||
        !inference.premises.some(({ claim }) => claim.kind === 'regular-polygon')
      )
        continue;
      const side = stableKey(canonicalLine(b.side));
      const metric = inference.premises.find(
        ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === side,
      )?.claim;
      if (metric?.kind !== 'length-sq') continue;
      const prior = seen.find(
        (entry) =>
          entry.binding.vertex !== b.vertex && entry.binding.foot === b.foot && entry.side === side && radEq(entry.square, metric.value),
      );
      if (prior && paragraph === node) representative.set(owner, prior.binding);
      // A given vertex can be named again from the other inference's fragment.
      if (!prior && inference.definitions.some(({ point, origin }) => point === b.vertex && origin === 'given'))
        seen.push({ binding: b, side, square: metric.value });
    }
  }
  return representative;
}
