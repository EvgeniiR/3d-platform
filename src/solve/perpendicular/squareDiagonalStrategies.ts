/** Structural square diagonals and native normals suffice without metric work. */
import { radEq } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import { MetricSpine, orthogonalDemand } from '../planning/metricDemands';
import type { LineRef, Square } from '../claim/types';
import type { PerpendicularPlannerInput, PerpendicularRecipe } from './types';

const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));

export function planSquareDiagonalPerpendicular({ base, context, question }: PerpendicularPlannerInput): readonly PerpendicularRecipe[] {
  const f = base.figure;
  if (
    !base.admission ||
    f?.kind !== 'box' ||
    f.mode !== 'edges' ||
    context.method !== 'synthetic' ||
    base.section ||
    question.kind !== 'prove-lines-perpendicular'
  )
    return [];
  const b = f.bottom,
    t = f.top;
  const faces: { cycle: Square; axis: number }[] = [
    { cycle: b, axis: 2 },
    { cycle: t, axis: 2 },
    ...b.map((point, i) => ({ cycle: [point, b[(i + 1) % 4], t[(i + 1) % 4], t[i]] as Square, axis: i % 2 === 0 ? 1 : 0 })),
  ];
  const bits = new Map(
    [...b, ...t].map((point, index) => [
      point,
      [Number([1, 2].includes(index % 4)), Number([2, 3].includes(index % 4)), Number(index >= 4)],
    ]),
  );
  const recipes: PerpendicularRecipe[] = [];
  for (const { cycle: square, axis } of faces) {
    const adjacent = [0, 1, 2].filter((i) => i !== axis);
    if (!radEq(f.edges[adjacent[0]], f.edges[adjacent[1]])) continue;
    const diagonals: LineRef[] = [
      [square[0], square[2]],
      [square[1], square[3]],
    ];
    for (const [normal, target] of [
      [question.first, question.second],
      [question.second, question.first],
    ]) {
      const diagonal = diagonals.findIndex((line) => same(line, normal));
      if (diagonal < 0) continue;
      const cross = canonicalLine(diagonals[1 - diagonal]);
      const spine = new MetricSpine(base);
      spine.add({ kind: 'square.diagonal-directions', square }, [{ kind: 'square', cycle: square }]);
      if (!same(target, cross)) {
        // A target joins a corner of the other diagonal to the corresponding
        // opposite-layer corner. Its diagonal plane is spanned at that corner.
        const oppositeOf = (point: string) =>
          [...bits].find(([, tuple]) =>
            tuple.every((value, i) => (i === axis ? value !== bits.get(point)![i] : value === bits.get(point)![i])),
          )?.[0];
        const at = cross.find((point) => {
          const opposite = oppositeOf(point),
            other = cross.find((candidate) => candidate !== point)!;
          return opposite && same(target, [other, opposite]);
        });
        if (!at) continue;
        const opposite = oppositeOf(at)!,
          other = cross.find((point) => point !== at)!;
        const vertical = canonicalLine([at, opposite]),
          plane = spine.carrier([at, other, opposite]);
        const contained = (line: LineRef) => {
          for (const point of line) {
            if ([at, other, opposite].includes(point))
              spine.add({ kind: 'incidence.definition', point, carrier: { kind: 'plane', plane } });
            else return false;
          }
          spine.add(
            { kind: 'incidence.line-in-plane', line, plane },
            line.map((point) => ({ kind: 'in-plane', point, plane })),
          );
          return true;
        };
        if (!contained(cross) || !contained(vertical) || !contained(target) || !spine.orthogonal(normal, vertical)) continue;
        for (const line of [cross, vertical]) spine.add({ kind: 'incidence.definition', point: at, carrier: { kind: 'line', line } });
        spine.add(
          { kind: 'perpendicular.two-directions', line: canonicalLine(normal), first: cross, second: vertical, plane, intersection: at },
          [
            orthogonalDemand(normal, cross),
            orthogonalDemand(normal, vertical),
            { kind: 'line-in-plane', line: cross, plane },
            { kind: 'line-in-plane', line: vertical, plane },
            { kind: 'on-line', point: at, line: cross },
            { kind: 'on-line', point: at, line: vertical },
          ],
        );
        spine.add({ kind: 'perpendicular.plane-direction', normal: canonicalLine(normal), line: canonicalLine(target), plane }, [
          { kind: 'line-perp-plane', line: canonicalLine(normal), plane },
          { kind: 'line-in-plane', line: canonicalLine(target), plane },
        ]);
      }
      const recipe = spine.finish(`perpendicular.square-diagonal.${recipes.length}`);
      if (recipe) recipes.push(recipe);
    }
  }
  return recipes;
}
