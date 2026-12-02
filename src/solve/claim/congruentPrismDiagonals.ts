import { radEq } from '../../math/rad';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { LineRef, Triple } from './types';

/** Identify the two right triangles feeding an isosceles altitude on a prism.
 * Both right angles and the matching leg lengths come from the retained proof. */
export function congruentPrismDiagonals(nodes: readonly SemanticExplanationNode[], inferences: ReadonlyMap<string, SemanticInference>) {
  const order = new Map(nodes.flatMap(({ owners }) => owners).map((owner, index) => [owner, index]));
  const pairs = new Map<
    string,
    {
      readonly representative: LineRef;
      readonly triangles: readonly [Triple, Triple];
      readonly legs: readonly [readonly [LineRef, LineRef], readonly [LineRef, LineRef]];
    }
  >();
  for (const inference of inferences.values()) {
    const triangle = inference.binding;
    if (triangle.kind !== 'metric.isosceles-altitude') continue;
    const apex = triangle.vertex;
    const diagonal = (endpoint: string) => {
      const side = inference.premises.find(
        ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(endpoint) && claim.segment.includes(apex),
      );
      const theorem = side && inferences.get(side.evidence.app);
      if (!theorem || theorem.binding.kind !== 'metric.pythagoras') return;
      const { at } = theorem.binding;
      const normal = theorem.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
      const direction = normal && inferences.get(normal.evidence.app);
      if (direction?.binding.kind !== 'perpendicular.plane-direction') return;
      const prism = direction.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
      if (!prism || inferences.get(prism.evidence.app)?.binding.kind !== 'definition.prism') return;
      const found = direction.binding;
      if (!found.normal.includes(endpoint) || !found.normal.includes(at) || !found.line.includes(at) || !found.line.includes(apex)) return;
      const from = (segment: LineRef) =>
        theorem.premises
          .map(({ claim }) => claim)
          .find((claim) => claim.kind === 'length-sq' && segment.every((id) => claim.segment.includes(id)));
      const edge = from(found.normal);
      const base = from(found.line);
      if (edge?.kind !== 'length-sq' || base?.kind !== 'length-sq') return;
      return { owner: theorem.owner, at, endpoint, edge, base };
    };
    const left = diagonal(triangle.a);
    const right = diagonal(triangle.b);
    if (!left || !right || left.at === right.at || !radEq(left.edge.value, right.edge.value) || !radEq(left.base.value, right.base.value))
      continue;
    const leftIndex = order.get(left.owner);
    const rightIndex = order.get(right.owner);
    if (leftIndex === undefined || rightIndex === undefined) continue;
    const [first, second] = leftIndex < rightIndex ? [left, right] : [right, left];
    pairs.set(second.owner, {
      representative: [first.endpoint, apex],
      triangles: [
        [first.endpoint, first.at, apex],
        [second.endpoint, second.at, apex],
      ],
      legs: [
        [first.edge.segment, second.edge.segment],
        [first.base.segment, second.base.segment],
      ],
    });
  }
  return pairs;
}
