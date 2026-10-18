/** Finite inverse-dimension spines; patterns request evidence, never its numeric value. */
import { RAD_ZERO } from '../../math/rad';
import type { Claim, FigureSource, RuleBinding } from '../claim/types';
import { boxAxes, boxAxisDirectedEdges, inverseBoxInputs } from '../rules/inverseDimensions';
import { orthogonal } from '../rules/pilotIncidence';

export function inverseBoxDemands(figure: FigureSource | undefined): readonly { binding: RuleBinding; facts: readonly Claim[] }[] {
  if (figure?.kind !== 'box' || figure.mode === 'edges') return [];
  const [x, y, z] = boxAxes(figure);
  const facts: Claim[] = [
    orthogonal(x, y),
    orthogonal(x, z),
    orthogonal(y, z),
    ...inverseBoxInputs(figure).map((segment) => ({ kind: 'length-sq' as const, segment, value: RAD_ZERO })),
  ];
  const result: { binding: RuleBinding; facts: readonly Claim[] }[] = [
    { binding: { kind: 'definition.box', source: 'figure' }, facts: [] },
    ...([0, 1, 2] as const)
      .filter((axis) => figure.mode !== 'space-diagonal' || axis === 2)
      .map((axis) => ({ binding: { kind: 'inverse.box-edge' as const, axis }, facts })),
  ];
  if (figure.mode === 'space-diagonal') {
    for (const axis of [0, 1] as const) {
      const [first, ...others] = boxAxisDirectedEdges(figure, axis);
      for (const second of others)
        result.push({
          binding: {
            kind: 'metric.equal-segment',
            first: [...first].sort() as unknown as typeof first,
            second: [...second].sort() as unknown as typeof second,
          },
          facts: [
            { kind: 'equal-directed-segments', first, second },
            { kind: 'length-sq', segment: first, value: RAD_ZERO },
          ],
        });
    }
  }
  return result;
}
