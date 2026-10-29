/** Ordered conclusion schemes for a checked signed linear angle and its owning plane-angle question. */
import type { AngleTarget, ClaimPattern, LineRef } from '../../claim/types';
import type { TechniqueProposal } from './types';
import { canonicalLine } from '../../claim/identity';
export const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line });
export const inPlane = (point: string, plane: string): ClaimPattern => ({ kind: 'in-plane', point, plane });
export const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
export const orthogonal = (first: LineRef, second: LineRef): ClaimPattern => ({
  kind: 'orthogonal-directions',
  first: canonicalLine(first),
  second: canonicalLine(second),
});
export function dihedralConclusionRows(
  target: Extract<AngleTarget, { kind: 'planes' | 'dihedral' }>,
  edge: LineRef,
  first: string,
  second: string,
  at: string,
): TechniqueProposal['rows'] {
  const linear: ClaimPattern = { kind: 'angle', target: { kind: 'dihedral', edge, first, second } };
  const rows: TechniqueProposal['rows'][number][] = [
    {
      target: linear,
      obligation: {
        binding: { kind: 'angle.linear-dihedral', edge, first, second, firstFoot: at, secondFoot: at, translated: second },
        // These are two different ordered half-plane roles even when both use the same foot.
        premises: [
          on(at, edge),
          orthogonal([at, first], edge),
          on(at, edge),
          orthogonal([at, second], edge),
          { kind: 'angle', target: { kind: 'rays', at, first, second } },
        ],
        conditions: [],
      },
    },
  ];
  if (target.kind === 'planes')
    rows.push({
      target: { kind: 'angle', target },
      obligation: {
        binding: { kind: 'angle.planes', first: target.first, second: target.second, edge, firstSide: first, secondSide: second },
        premises: [
          ...edge.map((point) => inPlane(point, target.first)),
          ...edge.map((point) => inPlane(point, target.second)),
          inPlane(first, target.first),
          inPlane(second, target.second),
          linear,
        ],
        conditions: [],
      },
    });
  return rows;
}
