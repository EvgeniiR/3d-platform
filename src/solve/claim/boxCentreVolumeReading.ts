/** Read the common base once and add the two heights of a checked face-centre bipyramid. */
import { tr } from '../../i18n/messages';
import { rootValue, valueInContextTex } from '../../math/format';
import { presentationView } from '../planning/techniques/presentationView';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { EvidenceRef, ReplayedProof } from './types';

/** The complete proof of the equator area forms the first paragraph. Its complement proves and sums the two pyramids. */
export function boxCentreAreaOwner(proof: ReplayedProof) {
  const rule = proof.applications.find((app) => app.id === proof.root.app)?.rule;
  if (rule !== 'volume.bipyramid-sum' && rule !== 'volume.bipyramid-common-altitude') return undefined;
  if (!proof.applications.some((app) => app.rule === 'structure.box-centre-frame')) return undefined;
  if (rule === 'volume.bipyramid-common-altitude') {
    const view = presentationView(proof);
    return view.parentsOf(view.root, 'polygon-area-sq').find((app) => app.rule === 'section.area-perpendicular-diagonals')?.id;
  }
  return proof.applications.find((app) => app.rule === 'section.area-perpendicular-diagonals')?.id;
}

export function boxCentreVolumeReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: { plain: (ids: readonly string[]) => string; polygon: (ids: readonly string[]) => string },
) {
  if (!root) return undefined;
  const sum = inferences.get(root.app);
  if (sum?.binding.kind !== 'volume.bipyramid-sum' && sum?.binding.kind !== 'volume.bipyramid-common-altitude') return undefined;
  const frame = sum.binding;
  const compact = frame.kind === 'volume.bipyramid-common-altitude';
  const commonArea = compact ? sum.premises.find(({ claim }) => claim.kind === 'polygon-area-sq') : undefined;
  const partition = sum.premises.find(({ claim }) => claim.kind === 'bipyramid-partition');
  const split = partition && inferences.get(partition.evidence.app);
  if (split?.binding.kind !== 'volume.bipyramid-partition') return undefined;
  const diagonalMidpoints = split.premises.filter(
    ({ claim, evidence }) =>
      claim.kind === 'division' && claim.point === frame.centre && inferences.get(evidence.app)?.rule === 'structure.box-centre-frame',
  );
  if (diagonalMidpoints.length !== 2) return undefined;
  const nativeLength = (evidence: EvidenceRef) => {
    const transfer = inferences.get(evidence.app);
    const length = transfer?.premises.find(({ claim }) => claim.kind === 'length-sq');
    const translation = transfer?.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
    if (transfer?.rule !== 'metric.equal-segment' || length?.claim.kind !== 'length-sq' || !translation) return undefined;
    if (inferences.get(translation.evidence.app)?.rule !== 'structure.box-centre-frame' || !inferences.get(length.evidence.app)?.source)
      return undefined;
    return length.claim;
  };
  const area = node.inferences.find(
    (inference) => inference.rule === 'section.area-perpendicular-diagonals' && (!compact || inference.owner === commonArea?.evidence.app),
  );
  if (area && node.inferences.some((inference) => inference.rule === 'structure.box-centre-frame')) {
    if (
      !node.inferences.every(({ rule }) =>
        [
          'source.admit',
          'construction.midpoint',
          'structure.box-centre-frame',
          'metric.equal-segment',
          'section.area-perpendicular-diagonals',
        ].includes(rule),
      )
    )
      return undefined;
    const diagonals = area.premises.flatMap(({ claim, evidence }) => {
      const edge = claim.kind === 'length-sq' && nativeLength(evidence);
      return edge && claim.kind === 'length-sq' ? [{ diagonal: claim, edge }] : [];
    });
    const areaClaim = node.assertions.find(
      ({ evidence, claim }) =>
        evidence.app === area.owner && (!compact || evidence.output === commonArea?.evidence.output) && claim.kind === 'polygon-area-sq',
    )?.claim;
    if (diagonals.length !== 2 || areaClaim?.kind !== 'polygon-area-sq') return undefined;
    const factors = diagonals.map(({ edge }) => valueInContextTex(rootValue(edge.value), 'factor'));
    return {
      title: tr('Площадь общего основания'),
      note: tr(
        'Центры боковых граней — середины сторон среднего прямоугольника. Попарный перенос вдоль его сторон даёт две перпендикулярные диагонали ромба между противоположными серединами. Сдвигаем каждый центр основания вдоль боковых рёбер на полувысоту к середине. Получаем центр {{0}}, который делит диагонали пополам.',
        [names.plain([frame.centre])],
      ),
      lines: [
        ...diagonals.map(
          ({ diagonal, edge }) => `${names.polygon(diagonal.segment)}=${names.polygon(edge.segment)}=${rootValue(edge.value).tex}`,
        ),
        `S_{${names.polygon(frame.equator)}}=\\dfrac{${diagonals.map(({ diagonal }) => names.polygon(diagonal.segment)).join('\\cdot ')}}{2}=\\dfrac{${factors.join('\\cdot ')}}{2}=${rootValue(areaClaim.value).tex}`,
      ],
    };
  }
  if (
    !node.owners.includes(sum.owner) ||
    !node.inferences.every(({ rule }) =>
      [
        'source.admit',
        'metric.equal-segment',
        'metric.division-length',
        'body.pyramid',
        'solid.pyramid-volume',
        'volume.bipyramid-partition',
        'volume.bipyramid-sum',
        'volume.bipyramid-common-altitude',
      ].includes(rule),
    )
  )
    return undefined;
  const findMeasures = () => {
    if (compact)
      return {
        baseArea: commonArea,
        axis: sum.premises.find(({ claim }) => claim.kind === 'length-sq'),
      };
    const pyramids = sum.premises
      .filter(({ claim }) => claim.kind === 'polyhedron-volume-sq')
      .map(({ evidence }) => inferences.get(evidence.app));
    if (
      pyramids.length !== 2 ||
      !pyramids.every(
        (pyramid) =>
          pyramid?.binding.kind === 'solid.pyramid-volume' &&
          node.owners.includes(pyramid.owner) &&
          pyramid.binding.foot === frame.centre &&
          frame.poles.includes(pyramid.binding.apex) &&
          pyramid.binding.base.length === frame.equator.length &&
          pyramid.binding.base.every((id) => frame.equator.includes(id)),
      )
    )
      return undefined;
    const [first, second] = pyramids;
    if (!first || !second) return undefined;
    const baseArea = first.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
    if (
      !baseArea ||
      !second.premises.some(({ evidence }) => evidence.app === baseArea.evidence.app && evidence.output === baseArea.evidence.output)
    )
      return undefined;
    const half = first.premises.find(({ claim }) => claim.kind === 'length-sq');
    const halves = half && inferences.get(half.evidence.app);
    if (
      halves?.rule !== 'metric.division-length' ||
      !second.premises.some(({ evidence, claim }) => claim.kind === 'length-sq' && evidence.app === halves.owner)
    )
      return undefined;
    return { baseArea, axis: halves.premises.find(({ claim }) => claim.kind === 'length-sq') };
  };
  const { baseArea, axis } = findMeasures() ?? {};
  if (baseArea?.claim.kind !== 'polygon-area-sq' || axis?.claim.kind !== 'length-sq') return undefined;
  const axisSegment = axis.claim.segment;
  const edge = nativeLength(axis.evidence);
  const total = node.assertions.find(({ evidence }) => evidence.app === sum.owner && evidence.output === root.output)?.claim;
  if (!edge || !frame.poles.every((id) => axisSegment.includes(id)) || total?.kind !== 'polyhedron-volume-sq') return undefined;
  const [p, q] = frame.poles;
  const heightSum = `${names.polygon([p, frame.centre])}+${names.polygon([frame.centre, q])}`;
  const baseName = `S_{${names.polygon(frame.equator)}}`;
  return {
    title: tr('Сумма объёмов двух пирамид'),
    note: tr(
      'В выпуклой комбинации разделим вершины ромба и концы оси {{1}}. Получаем отрезок от ромба к одной из половин оси. Так как {{0}} внутри ромба, отрезок в одной из пирамид. Обе пирамиды лежат в оболочке по выпуклости. Они по разные стороны основания, поэтому их объёмы складываются. Ось перпендикулярна основанию, её половины — высоты.',
      [names.plain([frame.centre]), names.plain(frame.poles)],
    ),
    lines: [
      `${heightSum}=${names.polygon(frame.poles)}=${names.polygon(edge.segment)}=${rootValue(edge.value).tex}`,
      ...(compact
        ? [
            `V=V_1+V_2=\\dfrac{${baseName}\\cdot ${names.polygon([p, frame.centre])}}{3}+\\dfrac{${baseName}\\cdot ${names.polygon([frame.centre, q])}}{3}`,
          ]
        : []),
      `V=\\dfrac{${baseName}}{3}\\left(${heightSum}\\right)=\\dfrac{${valueInContextTex(rootValue(baseArea.claim.value), 'factor')}\\cdot ${valueInContextTex(rootValue(edge.value), 'factor')}}{3}=${rootValue(total.value).tex}`,
    ],
  };
}
