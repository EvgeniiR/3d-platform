import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import type { SemanticExplanationNode } from './semanticExplanationTypes';
import type { EvidenceRef, LineRef } from './types';

/** Cancel the base of two similar triangles when the ratio divides the very length obtained by scaling that base. */
export function similarSidesReading(node: SemanticExplanationNode, root?: EvidenceRef) {
  const ratio = node.inferences.find(({ owner }) => owner === root?.app);
  if (ratio?.binding.kind !== 'measure.ratio-lengths') return;
  const result = node.assertions.find(({ evidence }) => evidence.app === ratio.owner && evidence.output === root?.output)?.claim;
  if (result?.kind !== 'length-ratio-sq') return;
  for (const [at, operand] of ratio.premises.entries()) {
    const similarity = node.inferences.find(({ owner }) => owner === operand.evidence.app);
    const b = similarity?.binding;
    if (!similarity || b?.kind !== 'similarity.parallel-division') continue;
    const [first, second, base] = similarity.premises.map(({ claim }) => claim);
    const other = ratio.premises[1 - at].claim;
    if (
      first.kind !== 'division' ||
      second.kind !== 'division' ||
      base.kind !== 'length-sq' ||
      other.kind !== 'length-sq' ||
      !base.segment.every((point) => other.segment.includes(point))
    )
      continue;
    const share = first.a === b.vertex ? first.t : radSub(RAD_ONE, first.t);
    const secondShare = second.a === b.vertex ? second.t : radSub(RAD_ONE, second.t);
    // Only internal divisions have the same included angle and ordinary shares between zero and one.
    if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0 || !radEq(share, secondShare)) continue;
    const medians = similarity.premises.slice(0, 2).map(({ evidence }) => evidence.app);
    const medianOwners = node.owners.filter(
      (owner) =>
        medians.includes(owner) &&
        node.inferences.some(
          (inf) => inf.owner === owner && inf.binding.kind === 'centre.triangle-median' && inf.binding.midpoint === b.vertex,
        ),
    );
    return {
      medianOwners: medianOwners.length === 2 ? medianOwners : [],
      owner: similarity.owner,
      rows(names: { line(ids: LineRef): string; plain(ids: readonly string[]): string }) {
        const fraction = (p: string, q: string) => `\\dfrac{${names.line([b.vertex, p])}}{${names.line([b.vertex, q])}}`;
        const complement = first.a === b.vertex ? '' : `1-${valueInContextTex(first.t, 'subtrahend')}=`;
        const sideRatio = at === 0 ? fraction(b.point, b.first) : fraction(b.first, b.point);
        return {
          medians: `\\dfrac{${names.line([b.first, b.point])}}{${names.line([b.first, b.vertex])}}=\\dfrac{${names.line([b.second, b.image])}}{${names.line([b.second, b.vertex])}}=${radToTex(radSub(RAD_ONE, share))}`,
          shares: `${fraction(b.point, b.first)}=${fraction(b.image, b.second)}=${complement}${radToTex(share)}`,
          result: `\\dfrac{${names.line(result.numerator)}}{${names.line(result.denominator)}}=${sideRatio}=${rootValue(result.value).tex}`,
          medianNote: tr(
            'Точки {{0}} и {{1}} — точки пересечения медиан своих граней. Поэтому они делят медианы {{2}} и {{3}} в отношении 2 : 1 от вершин {{4}} и {{5}} соответственно.',
            [
              names.plain([b.point]),
              names.plain([b.image]),
              names.plain([b.first, b.vertex]),
              names.plain([b.second, b.vertex]),
              names.plain([b.first]),
              names.plain([b.second]),
            ],
          ),
          note: tr(
            'У треугольников {{0}} и {{1}} угол при {{2}} общий, а прилежащие к нему стороны пропорциональны. Значит, треугольники подобны.',
            [names.plain([b.vertex, b.point, b.image]), names.plain([b.vertex, b.first, b.second]), names.plain([b.vertex])],
          ),
        };
      },
    };
  }
}
