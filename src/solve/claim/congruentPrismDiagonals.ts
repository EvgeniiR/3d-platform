import { radEq, type Rad } from '../../math/rad';
import { isoscelesTrapezoidRoles } from '../rules/isoscelesTrapezoidAltitude';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { LineRef, Triple } from './types';

/** Both right angles and the matching leg lengths come from the retained proof. */
export function congruentSolidDiagonals(
  nodes: readonly SemanticExplanationNode[],
  inferences: ReadonlyMap<string, SemanticInference>,
  root?: SemanticInference,
) {
  const order = new Map(nodes.flatMap(({ owners }) => owners).map((owner, index) => [owner, index]));
  const pairs = new Map<
    string,
    {
      readonly representative: LineRef;
      readonly triangles: readonly [Triple, Triple];
      readonly legs: readonly [readonly [LineRef, LineRef], readonly [LineRef, LineRef]];
    }
  >();
  const diagonal = (inference: SemanticInference, [first, second]: LineRef) => {
    const side = inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [first, second]));
    const theorem = side && inferences.get(side.evidence.app);
    if (theorem?.binding.kind !== 'metric.pythagoras') return;
    const { at } = theorem.binding;
    const normal = theorem.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
    const direction = normal && inferences.get(normal.evidence.app);
    if (direction?.binding.kind !== 'perpendicular.plane-direction') return;
    const prism = direction.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
    if (!prism || inferences.get(prism.evidence.app)?.binding.kind !== 'definition.prism') return;
    const found = direction.binding;
    const legEnd = (segment: LineRef) => segment.includes(at) && segment.find((id) => id !== at && (id === first || id === second));
    const vertical = legEnd(found.normal),
      horizontal = legEnd(found.line);
    if (!vertical || !horizontal || vertical === horizontal) return;
    const from = (segment: LineRef) =>
      theorem.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, segment))?.claim;
    const edge = from(found.normal);
    const base = from(found.line);
    if (edge?.kind !== 'length-sq' || base?.kind !== 'length-sq') return;
    return { owner: theorem.owner, triangle: [first, at, second] as const, side: [first, second] as const, edge, base };
  };
  for (const inference of inferences.values()) {
    const triangle = inference.binding;
    const roles =
      triangle.kind === 'metric.isosceles-altitude'
        ? [[triangle.vertex, triangle.a, triangle.b]]
        : triangle.kind === 'area.isosceles'
          ? [[triangle.vertex, ...triangle.triangle.filter((vertex) => vertex !== triangle.vertex)]]
          : triangle.kind === 'area.heron'
            ? triangle.triangle.map((apex) => [apex, ...triangle.triangle.filter((vertex) => vertex !== apex)])
            : triangle.kind === 'angle.cosine'
              ? [triangle.at, triangle.a, triangle.b].map((apex, _, vertices) => [apex, ...vertices.filter((vertex) => vertex !== apex)])
              : [];
    const comparisons: (readonly [LineRef, LineRef])[] = roles.map(([apex, first, second]) => [
      [first, apex],
      [second, apex],
    ]);
    const trapezoid = triangle.kind === 'metric.isosceles-trapezoid-altitude' && isoscelesTrapezoidRoles(triangle);
    if (trapezoid) comparisons.push(trapezoid.legs);
    for (const [firstSide, secondSide] of comparisons) {
      const left = diagonal(inference, firstSide);
      const right = diagonal(inference, secondSide);
      if (!left || !right || !radEq(left.edge.value, right.edge.value) || !radEq(left.base.value, right.base.value)) continue;
      const leftIndex = order.get(left.owner);
      const rightIndex = order.get(right.owner);
      if (leftIndex === undefined || rightIndex === undefined) continue;
      const [first, second] = leftIndex < rightIndex ? [left, right] : [right, left];
      pairs.set(second.owner, {
        representative: first.side,
        triangles: [first.triangle, second.triangle],
        legs: [
          [first.edge.segment, second.edge.segment],
          [first.base.segment, second.base.segment],
        ],
      });
    }
  }
  if (root?.binding.kind === 'measure.ratio-lengths') {
    // A space or divided diagonal may depend on the same face diagonal as the comparison length.
    const visited = new Set<string>();
    const corners: { owner: string; triangle: Triple; lengths: readonly [LineRef, LineRef]; values: readonly [Rad, Rad] }[] = [];
    const visit = (inference: SemanticInference) => {
      if (visited.has(inference.owner)) return;
      visited.add(inference.owner);
      const { binding, premises } = inference;
      const right = premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
      if (binding.kind === 'metric.pythagoras' && right && inferences.get(right.evidence.app)?.binding.kind === 'definition.box') {
        const [a, b] = premises.flatMap(({ claim }) => (claim.kind === 'length-sq' ? [claim] : []));
        if (a && b)
          corners.push({
            owner: inference.owner,
            triangle: [binding.a, binding.at, binding.b],
            lengths: [a.segment, b.segment],
            values: [a.value, b.value],
          });
      }
      for (const { claim, evidence } of premises) {
        const parent = claim.kind === 'length-sq' && inferences.get(evidence.app);
        if (parent) visit(parent);
      }
    };
    visit(root);
    const [first, second] = corners.sort((a, b) => order.get(a.owner)! - order.get(b.owner)!);
    if (corners.length === 2 && first && second && first.triangle[1] !== second.triangle[1]) {
      const forward = radEq(first.values[0], second.values[0]) && radEq(first.values[1], second.values[1]);
      const reverse = radEq(first.values[0], second.values[1]) && radEq(first.values[1], second.values[0]);
      if (forward || reverse)
        pairs.set(second.owner, {
          representative: [first.triangle[0], first.triangle[2]],
          triangles: [first.triangle, second.triangle],
          legs: forward
            ? [
                [first.lengths[0], second.lengths[0]],
                [first.lengths[1], second.lengths[1]],
              ]
            : [
                [first.lengths[0], second.lengths[1]],
                [first.lengths[1], second.lengths[0]],
              ],
        });
    }
  }
  return pairs;
}
