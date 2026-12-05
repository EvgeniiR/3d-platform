import { tr } from '../../i18n/messages';
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { canonicalLine, factKey } from './identity';
import type { SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef } from './types';

function sourceOf(owner: SemanticInference, kind: Claim['kind'], inferences: ReadonlyMap<string, SemanticInference>) {
  const premise = owner.premises.find(({ claim }) => claim.kind === kind);
  return premise && inferences.get(premise.evidence.app);
}

/** Read the original volume, base side, included angle and perpendicular height for an unknown base edge. */
export function inverseParallelogramPremises(inference: SemanticInference) {
  const binding = inference.binding;
  if (binding.kind !== 'inverse.volume-length' || inference.premises.length !== 4) return;
  const volume = inference.premises.find(({ claim }) => claim.kind === 'polyhedron-volume-sq')?.claim;
  const knownSide = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const angle = inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
  const height = inference.premises.find(({ claim }) => claim.kind === 'distance-sq')?.claim;
  if (
    volume?.kind !== 'polyhedron-volume-sq' ||
    volume.vertices.length !== 8 ||
    knownSide?.kind !== 'length-sq' ||
    height?.kind !== 'distance-sq' ||
    angle?.kind !== 'angle' ||
    angle.target.kind !== 'rays'
  )
    return;
  const target = angle.target;
  const expected = [target.first, target.second].map((end) => canonicalLine([target.at, end]));
  if (
    ![knownSide.segment, binding.segment].every((segment) => expected.some((side) => side.every((point) => segment.includes(point)))) ||
    knownSide.segment.every((point) => binding.segment.includes(point))
  )
    return;
  return { angle, target, knownSide, height, volume };
}

/** Both choices of base use the same edge in their base-area formulas. */
export function sharedVolumeBase(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  if (inference.binding.kind !== 'distance.from-volume') return;
  const solid = sourceOf(inference, 'tetra-volume-sq', inferences);
  if (!solid || solid.binding.kind !== 'volume.base-height') return;
  const original = solid.binding;
  const volume = inference.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq');
  if (volume?.claim.kind !== 'tetra-volume-sq') return;
  const { point, base } = inference.binding;
  const volumeKey = factKey(volume.claim);
  if (
    volumeKey !== factKey({ ...volume.claim, tetra: original.tetra }) ||
    volumeKey !== factKey({ ...volume.claim, tetra: [point, ...base] })
  )
    return;
  const groundArea = sourceOf(solid, 'triangle-area-sq', inferences);
  const faceArea = sourceOf(inference, 'triangle-area-sq', inferences);
  if (groundArea?.binding.kind !== 'area.right-triangle' || faceArea?.binding.kind !== 'area.base-altitude') return;
  const ground = groundArea.binding;
  const face = faceArea.binding;
  const triangleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  if (triangleKey(ground.triangle) !== triangleKey(original.base) || triangleKey(face.triangle) !== triangleKey(inference.binding.base))
    return;
  const shared = face.triangle.filter((point) => point !== face.vertex);
  if (shared.length !== 2 || !shared.includes(ground.rightVertex) || !shared.every((point) => ground.triangle.includes(point))) return;
  const opposite = ground.triangle.find((point) => !shared.includes(point));
  if (!opposite) return;
  const height = solid.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const leg = groundArea.premises.find(
    ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(ground.rightVertex) && claim.segment.includes(opposite),
  )?.claim;
  const slant = faceArea.premises.find(
    ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(face.vertex) && claim.segment.includes(face.foot),
  )?.claim;
  if (height?.kind !== 'length-sq' || leg?.kind !== 'length-sq' || slant?.kind !== 'length-sq' || radSign(slant.value) <= 0) return;
  return {
    volume: volume.evidence,
    edge: [shared[0], shared[1]] as LineRef,
    leg,
    height,
    slant,
  };
}

/** Follow exclusive, positive longitudinal volume transfers back to their measured tetrahedron. */
export function longitudinalVolumeChain(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  const stages: {
    short: LineRef;
    full: LineRef;
    share: ReturnType<typeof radSub>;
    previous: Extract<Claim, { kind: 'tetra-volume-sq' }>;
  }[] = [];
  const held: EvidenceRef[] = [];
  let current = inference;
  while (current.binding.kind === 'volume.affine-scale') {
    const { fixed, a, b, point } = current.binding;
    const division = current.premises.find(({ claim }) => claim.kind === 'division')?.claim;
    const volume = current.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq');
    if (division?.kind !== 'division' || volume?.claim.kind !== 'tetra-volume-sq') return;
    if (factKey(volume.claim) !== factKey({ ...volume.claim, tetra: [...fixed, b] })) return;
    const share = division.a === a ? division.t : radSub(RAD_ONE, division.t);
    if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) < 0) return;
    stages.unshift({ short: [a, point], full: [a, b], share, previous: volume.claim });
    const source = inferences.get(volume.evidence.app);
    if (source?.binding.kind === 'volume.base-height')
      return stages.length > 1 ? { stages, held, original: volume.claim, producer: source.owner } : undefined;
    if (!source || held.some((ref) => ref.app === source.owner) || source.owner === inference.owner) return;
    if ([...inferences.values()].some((entry) => entry !== current && entry.premises.some(({ evidence }) => evidence.app === source.owner)))
      return;
    held.push(volume.evidence);
    current = source;
  }
}

/** Group a complete exterior made of the same proved equilateral triangle. */
export function equalTriangularSurface(inferences: ReadonlyMap<string, SemanticInference>) {
  for (const sum of inferences.values()) {
    if (!sum.surfaceSum || sum.surfaceSum.operands.length < 4) continue;
    const operands = sum.surfaceSum.operands;
    const transfer = operands
      .map(({ evidence }) => inferences.get(evidence.app))
      .find((entry) => entry?.binding.kind === 'area.native-congruent-faces');
    if (transfer?.binding.kind !== 'area.native-congruent-faces') continue;
    const representative = transfer.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
    if (!representative || representative.claim.kind !== 'polygon-area-sq' || representative.claim.cycle.length !== 3) continue;
    const producer = inferences.get(representative.evidence.app);
    const triangle = producer?.premises.find(({ claim }) => claim.kind === 'triangle-area-sq');
    if (!triangle || inferences.get(triangle.evidence.app)?.binding.kind !== 'area.equilateral') continue;
    const key = factKey(representative.claim);
    const covered = operands.every(({ claim, evidence }) => factKey(claim) === key || evidence.app === transfer.owner);
    if (
      !covered ||
      [...inferences.values()].some((app) => app !== sum && app.premises.some(({ evidence }) => evidence.app === transfer.owner))
    )
      continue;
    return { sum: sum.owner, transfer: transfer.owner, representative: representative.claim.cycle, count: operands.length };
  }
  return undefined;
}

/** When equilateral bases with checked equal sides have equal area, the volume share is also the height share. */
export function equalAreaVolumeHeight(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  if (inference.binding.kind !== 'distance.from-volume') return;
  const scaled = sourceOf(inference, 'tetra-volume-sq', inferences);
  if (!scaled || scaled.binding.kind !== 'volume.affine-scale') return;
  const { a, b, point } = scaled.binding;
  const whole = sourceOf(scaled, 'tetra-volume-sq', inferences);
  if (!whole || whole.binding.kind !== 'volume.base-height') return;
  const originalVolume = scaled.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq')?.claim;
  if (originalVolume?.kind !== 'tetra-volume-sq' || !originalVolume.tetra.includes(b) || originalVolume.tetra.includes(point)) return;
  const originalArea = sourceOf(whole, 'triangle-area-sq', inferences);
  const finalArea = sourceOf(inference, 'triangle-area-sq', inferences);
  if (originalArea?.binding.kind !== 'area.equilateral' || finalArea?.binding.kind !== 'area.equilateral') return;
  const originalSide = originalArea.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const finalSide = finalArea.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  if (originalSide?.kind !== 'length-sq' || finalSide?.kind !== 'length-sq' || !radEq(originalSide.value, finalSide.value)) return;
  const height = whole.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const division = scaled.premises.find(({ claim }) => claim.kind === 'division')?.claim;
  if (height?.kind !== 'length-sq' || division?.kind !== 'division') return;
  const share = division.a === a ? division.t : radSub(RAD_ONE, division.t);
  if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) < 0) return;
  return {
    originalBase: whole.binding.base,
    scale: { short: [point, a] as LineRef, full: [b, a] as LineRef, share },
    height,
  };
}

/** A complete band of congruent side faces in the checked surface sum. Individual areas that feed
 * another argument keep their own rows there. The two remaining disjoint faces are the bases. */
export function lateralFaceAreas(inferences: ReadonlyMap<string, SemanticInference>) {
  const cycleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  for (const sum of inferences.values()) {
    if (!sum.surfaceSum) continue;
    for (const { evidence } of sum.surfaceSum.operands) {
      const transfer = inferences.get(evidence.app);
      if (transfer?.binding.kind !== 'area.native-congruent-faces') continue;
      const { faces, representative } = transfer.binding;
      if (faces.length < 3 || !faces.every((face) => face.length === 4)) continue;
      const sideKeys = new Set(faces.map(cycleKey));
      const sides = sum.surfaceSum.operands.filter(({ claim }) => sideKeys.has(cycleKey(claim.cycle)));
      const bases = sum.surfaceSum.operands.filter(({ claim }) => !sideKeys.has(cycleKey(claim.cycle)));
      if (
        sides.length !== faces.length ||
        bases.length !== 2 ||
        bases.some(({ claim }) => claim.cycle.length !== sides.length) ||
        bases[0].claim.cycle.some((id) => bases[1].claim.cycle.includes(id)) ||
        !sides.every(
          ({ claim, evidence: ref }) =>
            (ref.app === transfer.owner || cycleKey(claim.cycle) === cycleKey(representative)) &&
            bases.every(({ claim: base }) => claim.cycle.filter((id) => base.cycle.includes(id)).length === 2),
        ) ||
        [...inferences.values()].some((app) => app !== sum && app.premises.some(({ evidence: ref }) => ref.app === transfer.owner))
      )
        continue;
      return {
        transfer: transfer.owner,
        sum: sum.owner,
        sides: sideKeys,
        representative,
        count: sides.length,
        bases: bases.map(({ claim }) => cycleKey(claim.cycle)),
      };
    }
  }
  return undefined;
}

/** Identify the base and perpendicular that the checked volume formula actually consumes. */
export function volumeJustification(
  inference: SemanticInference,
  inferences: ReadonlyMap<string, SemanticInference>,
  plain: (points: readonly string[]) => string,
) {
  const b = inference.binding;
  if (
    b.kind === 'section.area-rectangle' &&
    [...inferences.values()].some(
      (use) => use.binding.kind === 'solid.pyramid-stated-height-volume' && use.premises[0]?.evidence.app === inference.owner,
    )
  )
    return tr('Основание правильной четырёхугольной пирамиды — квадрат, поэтому {{0}} = {{1}}.', [
      plain([b.cycle[0], b.cycle[1]]),
      plain([b.cycle[1], b.cycle[2]]),
    ]);
  if (b.kind === 'pyramid.stated-height')
    return tr('Высота правильной пирамиды проходит через центр основания {{0}}, поэтому {{1}} равен высоте из условия.', [
      plain([b.centre]),
      plain([b.apex, b.centre]),
    ]);
  if (b.kind !== 'solid.prism-volume' && b.kind !== 'solid.pyramid-volume' && b.kind !== 'volume.base-height') return undefined;
  const height = plain(canonicalLine([b.apex, b.foot]));
  const base = plain(b.base);
  const normal = inference.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
  const normalInference = normal && inferences.get(normal.evidence.app);
  if (b.kind === 'volume.base-height' && normalInference?.binding.kind === 'pyramid.height-direction') {
    for (const { evidence } of normalInference.premises) {
      const centre = inferences.get(evidence.app)?.binding;
      const square =
        centre?.kind === 'square.centre'
          ? centre.square
          : centre?.kind === 'regular.centre' && centre.cycle.length === 4
            ? centre.cycle
            : undefined;
      if (!square || !b.base.every((point) => square.includes(point))) continue;
      const diagonals = [
        [square[0], square[2]],
        [square[1], square[3]],
      ];
      const diagonal = diagonals.find((ends) => ends.every((point) => b.base.includes(point)));
      if (diagonal)
        return tr('Диагональ {{0}} делит квадратное основание пополам. Тетраэдр с основанием {{1}} и пирамида имеют общую высоту {{2}}.', [
          plain(diagonal),
          base,
          height,
        ]);
    }
  }
  const stated = inference.premises.some(
    ({ evidence, claim }) => claim.kind === 'length-sq' && inferences.get(evidence.app)?.rule === 'pyramid.stated-height',
  );
  if (stated && b.kind !== 'solid.prism-volume')
    return tr('Высота {{0}} дана в условии. Объём равен трети произведения площади основания {{1}} на {{0}}.', [height, base]);
  const normalRule = normalInference?.rule;
  if (b.kind === 'solid.pyramid-volume' && normalRule === 'definition.box') {
    const sameEdge = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));
    const isPart = (edge: LineRef) =>
      sameEdge(edge, [b.apex, b.foot]) || b.base.some((point, i) => sameEdge(edge, [point, b.base[(i + 1) % b.base.length]]));
    const substitutions = [...inferences.values()].flatMap(({ binding, premises }) => {
      if (binding.kind !== 'metric.equal-segment' || !isPart(binding.second) || sameEdge(binding.first, binding.second)) return [];
      const checked = premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'equal-directed-segments' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
      );
      return checked ? [`${plain(binding.second)} = ${plain(binding.first)}`] : [];
    });
    if (substitutions.length)
      return tr(
        'Параллельные рёбра прямоугольного параллелепипеда равны: {{0}}. Ребро {{1}} перпендикулярно основанию {{2}}. Подставим его длину как высоту пирамиды.',
        [[...new Set(substitutions)].join(', '), height, base],
      );
  }
  if (b.kind === 'solid.prism-volume' && normalRule === 'definition.prism')
    return tr('В прямой призме боковое ребро {{0}} перпендикулярно основанию {{1}}. Его длина — высота в формуле объёма.', [height, base]);
  if (b.kind === 'volume.base-height' && normalRule === 'definition.box' && b.base.includes(b.foot)) {
    const edges = b.base.filter((point) => point !== b.foot).map((point) => canonicalLine([b.foot, point]));
    const givenEdges = [...inferences.values()].flatMap(({ source }) =>
      source?.fact.origin.kind === 'template' && source.fact.origin.clause === 'stated-box-edge' && source.fact.claim.kind === 'length-sq'
        ? [source.fact.claim.segment]
        : [],
    );
    if (edges.every((edge) => givenEdges.some((given) => given.includes(edge[0]) && given.includes(edge[1]))))
      return tr(
        'Ребро {{0}} перпендикулярно рёбрам {{1}} и {{2}}. Эти рёбра пересекаются в плоскости основания {{3}}, поэтому {{0}} — высота тетраэдра.',
        [height, plain(edges[0]), plain(edges[1]), base],
      );
  }
  if (b.kind === 'solid.prism-volume')
    return tr('Отрезок {{0}} перпендикулярен плоскости основания {{1}}, поэтому это высота призмы. Умножаем площадь основания на {{0}}.', [
      height,
      base,
    ]);
  if (b.kind === 'volume.base-height')
    return tr('За основание возьмём треугольник {{0}}. Отрезок {{1}} перпендикулярен его плоскости, поэтому это высота тетраэдра.', [
      base,
      height,
    ]);
  return tr(
    'К плоскости основания {{0}} проведена высота {{1}}. Объём пирамиды равен трети произведения площади основания на эту высоту.',
    [base, height],
  );
}
