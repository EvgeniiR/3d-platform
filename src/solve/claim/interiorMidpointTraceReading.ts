/** Keep the two interior trace cuts with the similarities that locate them on their edges. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radMul, radSign, radSub } from '../../math/rad';
import { directedScaleValue } from '../rules/sectionRatios';
import type { SemanticAssertion, SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, LineRef } from './types';
import type { PresentationView } from '../planning/techniques/presentationView';

export function interiorMidpointTraceGroups(
  view: PresentationView,
  boundary: Application,
  ancestry: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const goal = view.root.binding;
  if (boundary.binding.kind !== 'section.boundary' || (goal.kind !== 'section.kind-goal' && goal.kind !== 'section.area-goal')) return;
  const { cycle, plane } = boundary.binding;
  const inside = ancestry.get(boundary.id);
  const cuts = view
    .bound('construction.parallel-intersection')
    .filter(({ app, binding }) => inside?.has(app.id) && cycle.includes(binding.point));
  if (cuts.length !== 2 || cuts[0].binding.through !== cuts[1].binding.through || cuts[0].binding.plane !== cuts[1].binding.plane) return;
  const seed = cuts[0].binding.through;
  const midpoint = (point: string) => view.bound('construction.midpoint').find(({ binding }) => binding.point === point)?.app;
  const membership = (point: string) =>
    view.bound('section.parallel-membership').find(({ binding }) => binding.point === point && binding.plane === plane)?.app;
  const diagonal = view.bound('construction.midpoint').find(({ binding }) => binding.point === seed);
  const seedMembership = membership(seed);
  if (!diagonal || !seedMembership) return;
  const rear = cycle.find((point) => midpoint(point));
  const rearMembership = rear && membership(rear);
  if (!rearMembership || !cuts.every(({ binding }) => binding.direction.includes(rear))) return;
  const shares = view.parentsOf(boundary, 'division');
  const placements = cuts.map(({ binding }) =>
    shares.find(({ outputs }) => outputs.some((c) => c.kind === 'division' && c.point === binding.point)),
  );
  if (!placements[0] || !placements[1]) return;
  const triangles = view
    .bound('section.triangle-scale')
    .filter(({ app }) => placements.some((placement) => placement && ancestry.get(placement.id)?.has(app.id)));
  if (triangles.length !== 2 || !triangles.every(({ binding }) => binding.first.includes(seed))) return;
  const [a, b] = [diagonal.binding.a, diagonal.binding.b];
  const rearDiagonal = triangles[0].binding.knownSecond;
  const frame = view
    .bound('section.parallelogram')
    .find(({ binding }) => [a, b, ...rearDiagonal].every((point) => binding.cycle.includes(point)));
  const tail = [[view.root]];
  if (goal.kind === 'section.area-goal') {
    const area = view.parentsOf(view.root, 'polygon-area-sq').find(({ binding }) => binding.kind === 'section.area-parallelogram');
    if (!area) return;
    const lengths = view.parentsOf(area, 'length-sq');
    if (lengths.length !== 3) return;
    tail.unshift(view.parentsOf(area, 'shape'), lengths.slice(0, 2), lengths.slice(2));
  }
  const [first, second] = ancestry.get(placements[0].id)?.has(placements[1].id) ? [1, 0] : [0, 1];
  const groups = view.stages(
    [rearMembership],
    [seedMembership, ...(frame ? [frame.app] : [])],
    [placements[first]!, membership(cuts[first].binding.point) ?? cuts[first].app],
    [placements[second]!, membership(cuts[second].binding.point) ?? cuts[second].app],
    [boundary],
    ...tail,
  );
  return groups.every((group) => view.introductions(group) <= 1) ? groups : undefined;
}

type TraceNames = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};

const sameLine = (a: LineRef, b: LineRef) => a.every((p) => b.includes(p));

/** Read both adjacent lengths from their right triangles and the checked opposite-side equality. */
export function interiorMidpointSideReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: TraceNames,
) {
  const parent = (premise: SemanticAssertion | undefined) => premise && inferences.get(premise.evidence.app);
  const area = parent(goal.premises.find(({ claim }) => claim.kind === 'polygon-area-sq'));
  if (area?.binding.kind !== 'section.area-parallelogram' || node.introductions.length) return;
  const [first, second] = area.premises.filter(({ claim }) => claim.kind === 'length-sq');
  const transfer = parent(second);
  const equality = parent(transfer?.premises.find(({ claim }) => claim.kind === 'equal-directed-segments'));
  if (
    transfer?.binding.kind !== 'metric.equal-segment' ||
    !node.owners.includes(transfer.owner) ||
    equality?.binding.kind !== 'section.parallelogram'
  )
    return;
  const parallels = equality.premises.filter(({ claim }) => claim.kind === 'parallel-directions');
  if (parallels.length !== 2 || parallels.some((premise) => parent(premise)?.binding.kind !== 'position.parallel-plane-traces')) return;
  const opposite = transfer.premises.find(({ claim }) => claim.kind === 'length-sq');
  const { plain, polygon } = names;
  const triangles = [first, opposite].map((side) => {
    const measurement = parent(side);
    if (side?.claim.kind !== 'length-sq' || measurement?.binding.kind !== 'metric.pythagoras' || !node.owners.includes(measurement.owner))
      return;
    const { at, a, b } = measurement.binding;
    const legs = measurement.premises.flatMap(({ claim }) => (claim.kind === 'length-sq' ? [claim] : []));
    const edgePart = measurement.premises.find((premise) => parent(premise)?.binding.kind === 'metric.division-length');
    const division = parent(edgePart)?.premises.find(({ claim }) => claim.kind === 'division')?.claim;
    if (
      legs.length !== 2 ||
      edgePart?.claim.kind !== 'length-sq' ||
      division?.kind !== 'division' ||
      ![division.a, division.b].includes(at)
    )
      return;
    const share = radAbs(at === division.a ? division.t : radSub(RAD_ONE, division.t));
    const part = edgePart.claim.segment;
    const edge: LineRef = [at, division.a === at ? division.b : division.a];
    const squared = (segment: LineRef) => polygon(segment) + '^2';
    return {
      triangle: [a, at, b] as const,
      placement: `${polygon(part)}=${radToTex(share)}\\cdot ${polygon(edge)}=${rootValue(edgePart.claim.value).tex}`,
      pythagoras: `${squared(side.claim.segment)}=${legs.map(({ segment }) => squared(segment)).join('+')}=${radToTex(side.claim.value)}`,
    };
  });
  const [firstTriangle, secondTriangle] = triangles;
  if (!firstTriangle || !secondTriangle || second?.claim.kind !== 'length-sq' || opposite?.claim.kind !== 'length-sq') return;
  return {
    title: tr('Соседние стороны сечения'),
    note: tr(
      'В прямоугольных треугольниках {{0}} и {{1}} один катет — ребро, другой — найденная часть ребра. Применяем теорему Пифагора. Стороны {{2}} и {{3}} равны как противоположные стороны параллелограмма.',
      [plain(firstTriangle.triangle), plain(secondTriangle.triangle), plain(second.claim.segment), plain(opposite.claim.segment)],
    ),
    lines: [
      firstTriangle.placement,
      secondTriangle.placement,
      firstTriangle.pythagoras,
      secondTriangle.pythagoras,
      `${polygon(second.claim.segment)}=${polygon(opposite.claim.segment)}=${rootValue(second.claim.value).tex}`,
    ],
  };
}

/** Read the exact products of face-diagonal similarity from the original theorem premises. */
export function interiorMidpointTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  plane: string,
  names: TraceNames,
) {
  if (node.introductions.length !== 1) return;
  const { point, owner } = node.introductions[0];
  const construct = inferences.get(owner)?.binding;
  if (construct?.kind !== 'construction.midpoint' && construct?.kind !== 'construction.parallel-intersection') return;
  const original = [...inferences.values()];
  const parallelCuts = original.flatMap(({ binding }) => (binding.kind === 'construction.parallel-intersection' ? [binding] : []));
  if (
    parallelCuts.length !== 2 ||
    parallelCuts[0].through !== parallelCuts[1].through ||
    !sameLine(parallelCuts[0].direction, parallelCuts[1].direction)
  )
    return;
  if (construct.kind === 'construction.midpoint' && point !== parallelCuts[0].through && !parallelCuts[0].direction.includes(point)) return;
  const member = node.inferences.find(
    ({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === point && binding.plane === plane,
  );
  if (member?.binding.kind !== 'section.parallel-membership') return;
  const { plain, polygon } = names;
  const trace: LineRef = [member.binding.through, point];
  const direction = member.binding.direction;
  const membership = `${polygon(trace)}\\parallel ${polygon(direction)},\\quad ${polygon(trace)}\\subset ${names.plane(plane, true)}`;
  const ratio = (a: LineRef, b: LineRef) => `\\dfrac{${polygon(a)}}{${polygon(b)}}`;
  const parents = (inference: SemanticInference) => inference.premises.map(({ evidence }) => inferences.get(evidence.app));

  if (construct?.kind === 'construction.midpoint') {
    const parent = parents(member).find((premise) => premise?.binding.kind === 'section.parallelogram');
    if (parent?.binding.kind !== 'section.parallelogram' || !parent.binding.cycle.includes(point)) return;
    const cycle = parent.binding.cycle;
    const first: LineRef = [cycle[0], cycle[1]];
    const second: LineRef = [cycle[3], cycle[2]];
    const midline = node.inferences.find(
      ({ binding }) => binding.kind === 'section.thales-converse' && binding.second.includes(point),
    )?.binding;
    const native = midline?.kind === 'section.thales-converse' ? midline.first : null;
    const diagonal: LineRef = [construct.a, construct.b];
    const rearDiagonal = original.find(
      ({ binding }) => binding.kind === 'section.triangle-scale' && binding.first.includes(point),
    )?.binding;
    const comparisonFrame =
      rearDiagonal?.kind === 'section.triangle-scale'
        ? original.find(
            ({ binding }) =>
              binding.kind === 'section.parallelogram' &&
              [...diagonal, ...rearDiagonal.knownSecond].every((end) => binding.cycle.includes(end)),
          )?.binding
        : undefined;
    const oppositeDiagonal =
      comparisonFrame?.kind === 'section.parallelogram' && rearDiagonal?.kind === 'section.triangle-scale'
        ? rearDiagonal.knownSecond
        : undefined;
    const note =
      midline?.kind === 'section.thales-converse'
        ? tr(
            'Отрезок {{0}} — средняя линия треугольника {{1}}. Он равен половине {{2}} и параллелен ему. {{3}} — половина равного параллельного ребра. Поэтому {{4}} — параллелограмм.',
            [plain(first), plain([midline.apex, ...midline.first]), plain(midline.first), plain(second), plain(cycle)],
          )
        : tr('Отрезки {{0}} и {{1}} — половины равных параллельных рёбер. Поэтому {{2}} — параллелограмм.', [
            plain(first),
            plain(second),
            plain(cycle),
          ]);
    return {
      title: tr('{{0}} — середина отрезка {{1}}', [plain([point]), plain([construct.a, construct.b])]),
      note:
        oppositeDiagonal && comparisonFrame?.kind === 'section.parallelogram'
          ? `${note} ${tr('Диагонали граней {{0}} и {{1}} — противоположные стороны параллелограмма {{2}}, поэтому они равны.', [plain(diagonal), plain(oppositeDiagonal), plain(comparisonFrame.cycle)])}`
          : note,
      lines: [
        ...(native
          ? [`${polygon(first)}=\\tfrac12${polygon(native)}`]
          : [`${ratio([construct.a, point], [construct.a, construct.b])}=\\tfrac12`]),
        `\\overrightarrow{${polygon(first)}}=\\overrightarrow{${polygon(second)}}`,
        membership,
        ...(oppositeDiagonal ? [`${polygon(diagonal)}=${polygon(oppositeDiagonal)}`] : []),
      ],
    };
  }

  if (construct?.kind !== 'construction.parallel-intersection') return;
  const seed = construct.through;
  if (!original.some(({ binding }) => binding.kind === 'construction.midpoint' && binding.point === seed)) return;
  const placement = node.inferences.find(({ binding }) => binding.kind === 'section.scale-as-division' && binding.point === point);
  const final = placement && parents(placement)[0];
  if (final?.binding.kind !== 'section.scale-compose') return;
  const intermediate = parents(final).find((app) => app?.binding.kind === 'section.scale-compose');
  if (intermediate?.binding.kind !== 'section.scale-compose') return;
  const comparison = parents(intermediate).find((app) => app?.binding.kind === 'section.triangle-scale');
  if (comparison?.binding.kind !== 'section.triangle-scale' || comparison.binding.first[0] !== seed) return;
  const { first, second, knownFirst, knownSecond } = comparison.binding;
  const { first: rise, second: edge, via: rear } = final.binding;
  const share = node.assertions.find(
    ({ claim }) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], edge),
  )?.claim;
  if (share?.kind !== 'division' || share.a !== edge[0]) return;
  const scale = (proof: SemanticInference, u: LineRef, v: LineRef) => {
    for (const { claim } of proof.premises)
      if (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') {
        const value = directedScaleValue(claim, u, v);
        if (value) return value;
      }
  };
  const reference = intermediate.binding.via;
  const diagonalScale = scale(comparison, knownFirst, knownSecond);
  const similarity = scale(intermediate, rise, reference);
  const proportion = scale(intermediate, reference, rear);
  const native = scale(final, rear, edge);
  if (!diagonalScale || !similarity || !proportion || !native || !radEq(radMul(radMul(similarity, proportion), native), share.t)) return;
  const reversed = radSign(similarity) < 0 && radSign(native) < 0;
  const note = [
    tr('Следы на противоположных гранях параллельны. Треугольники {{0}} и {{1}} подобны по параллельным сторонам.', [
      plain(first),
      plain(second),
    ]),
    ...(reversed
      ? [
          tr(
            'Направления {{0}} и {{1}} противоположны. Соответствующие стороны {{2}} и {{3}} также направлены противоположно. Рёбра {{4}} и {{5}} имеют противоположные направления.',
            [plain(knownFirst), plain(knownSecond), plain(rise), plain(reference), plain(rear), plain(edge)],
          ),
        ]
      : []),
  ].join(' ');
  const complement = radSub(RAD_ONE, share.t);
  const riseAlongRear = radMul(similarity, proportion);
  const vector = (segment: LineRef) => `\\overrightarrow{${polygon(segment)}}`;
  return {
    title: tr('точка {{0}} на прямой {{1}}, {{2}} ∥ {{3}}', [plain([point]), plain(construct.carrier), plain(trace), plain(direction)]),
    note,
    lines: [
      membership,
      `\\triangle ${polygon(first)}\\sim\\triangle ${polygon(second)},\\quad ${vector(knownFirst)}=${radToTex(diagonalScale)}${vector(knownSecond)}`,
      `${ratio(rise, reference)}=${ratio(knownFirst, knownSecond)},\\quad ${ratio(reference, rear)}=${radToTex(radAbs(proportion))}`,
      `${vector(rise)}=${radToTex(riseAlongRear)}${vector(rear)},\\quad ${vector(rear)}=${radToTex(native)}${vector(edge)}`,
      `${vector(rise)}=${radToTex(share.t)}${vector(edge)},\\quad ${polygon([point])}\\in[${polygon(edge)}]`,
      ...(radSign(native) < 0 ? [`${ratio([edge[1], point], [edge[1], edge[0]])}=1-${radToTex(share.t)}=${radToTex(complement)}`] : []),
    ],
    triangles: [first, second],
  };
}
