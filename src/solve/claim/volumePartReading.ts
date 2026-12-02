import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { dividedSubstitutionTex, relationChain } from '../helpers';
import { cutEdgeShares, pyramidPartVertices, volumePartVertices } from '../rules/partVertices';
import type { SemanticInference } from './semanticExplanationTypes';

interface Names {
  plain: (points: readonly string[]) => string;
  polygon: (points: readonly string[]) => string;
}

interface PartReading {
  note: string;
  rows?: (symbol: string, value: string) => string[];
}

/** Read the homothety only from equal oriented division premises. A general cut requires three successive height ratios. */
export function volumePartReading(
  inference: SemanticInference,
  names: Names,
  inferences: ReadonlyMap<string, SemanticInference>,
): PartReading | undefined {
  const b = inference.binding;
  if (b.kind === 'volume.affine-scale') {
    const original = inference.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq');
    const producer = original && inferences.get(original.evidence.app)?.binding;
    if (producer?.kind === 'volume.base-height' && producer.base.includes(b.a) && producer.base.includes(b.b)) {
      const part = producer.base.map((point) => (point === b.b ? b.point : point));
      return {
        note: tr(
          'У тетраэдров с вершиной {{0}} и основаниями {{1}} и {{2}} общая высота {{3}}. У этих треугольников общая высота к прямой {{4}}, поэтому отношение объёмов равно отношению оснований {{5}}/{{4}}.',
          [
            names.plain([producer.apex]),
            names.plain(part),
            names.plain(producer.base),
            names.plain([producer.apex, producer.foot]),
            names.plain([b.b, b.a]),
            names.plain([b.point, b.a]),
          ],
        ),
      };
    }
    return {
      note: tr(
        'Над общей гранью {{0}} высоты из {{1}} и {{2}} относятся как {{4}} : {{5}}, поскольку прямая {{5}} проходит через {{3}} в плоскости грани.',
        [
          names.plain(b.fixed),
          names.plain([b.point]),
          names.plain([b.b]),
          names.plain([b.a]),
          names.plain([b.a, b.point]),
          names.plain([b.a, b.b]),
        ],
      ),
    };
  }
  if (b.kind === 'volume.tetrahedron-cut' || b.kind === 'volume.pyramid-cut') {
    const [apex, ...base] = b.kind === 'volume.tetrahedron-cut' ? b.tetra : [b.apex, ...b.base];
    const divisions = cutEdgeShares(
      apex,
      base,
      b.cut,
      inference.premises.map(({ claim }) => claim),
    );
    if (!divisions) return undefined;
    const scale = divisions.shares[0];
    if (!divisions.shares.every((share) => radEq(share, scale)))
      return {
        note: tr(
          'Поочерёдно заменим вершины {{0}} точками {{1}}. На каждом шаге противоположная грань остаётся общей, а высота над ней меняется в той же пропорции, что и ребро из {{2}}. Три отношения объёмов перемножаются.',
          [base.map((id) => names.plain([id])).join(', '), b.cut.map((id) => names.plain([id])).join(', '), names.plain([apex])],
        ),
      };
    return {
      note: tr(
        'На рёбрах из {{0}} отложены равные доли. Гомотетия с центром {{0}} и коэффициентом {{1}} переводит {{2}} в {{3}}. При этом объём умножается на куб коэффициента.',
        [names.plain([apex]), radToPlain(scale), names.plain([apex, ...base]), names.plain([apex, ...b.cut])],
      ),
      rows: (symbol, value) => {
        const ratios = b.cut.map((point, at) => `\\dfrac{${names.polygon([apex, point])}}{${names.polygon([apex, base[at]])}}`);
        return [`${relationChain(ratios, '=')}=${radToTex(scale)}`, `${symbol}=${valueInContextTex(scale, 'power-base')}^{3}=${value}`];
      },
    };
  }
  if (b.kind !== 'volume.partition-ratio' && b.kind !== 'volume.pyramid-partition-ratio') return undefined;
  const proved = inference.premises.find(({ claim }) => claim.kind === 'volume-ratio')?.claim;
  if (proved?.kind !== 'volume-ratio') return undefined;
  const parts = b.kind === 'volume.partition-ratio' ? volumePartVertices(b.tetra, b.cut) : pyramidPartVertices(b.apex, b.base, b.cut);
  const weights = { whole: RAD_ONE, small: proved.value, remainder: radSub(RAD_ONE, proved.value) };
  const usesRemainder = b.numerator === 'remainder' || b.denominator === 'remainder';
  return {
    note: usesRemainder
      ? tr('Вычтем долю отсечённой части из единицы, чтобы получить долю оставшегося тела.')
      : tr('Чтобы найти отношение объёма целого тела к объёму отсечённой части, обращаем найденное отношение.'),
    rows: (symbol, value) => {
      const rows: string[] = [];
      if (usesRemainder) {
        const remainder = `\\dfrac{V_{${names.polygon(parts.remainder)}}}{V_{${names.polygon(parts.whole)}}}`;
        rows.push(`${remainder}=1-${valueInContextTex(weights.small, 'subtrahend')}=${radToTex(weights.remainder)}`);
      }
      if (b.numerator !== 'remainder' || b.denominator !== 'whole')
        rows.push(`${symbol}=${dividedSubstitutionTex(radToTex(weights[b.numerator]), radToTex(weights[b.denominator]))}=${value}`);
      return rows;
    },
  };
}
