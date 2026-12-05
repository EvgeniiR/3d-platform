import { tr } from '../../i18n/messages';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { sectionKindLabel } from './schoolProofNames';
import { pairedTransfers, translatedBaseTrace } from './translatedBaseTrace';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  vector(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
  plainPlane(id: string): string;
};
type SectionGoal = Extract<RuleBinding, { kind: 'section.kind-goal' | 'section.area-goal' }>;
const HALF = radFromRat(rat(1, 2));

/** Stage the lower trace before introducing both endpoints of the translated trace together. */
export function translatedBaseTraceGroups(proof: ReplayedProof) {
  const lift = translatedBaseTrace(proof);
  if (!lift) return;
  const { upper, plane, first, second, trace, boundary, area } = lift;
  const view = presentationView(proof);
  const memberships = view.parentsOf(boundary, 'in-plane');
  const membership = (point: string) =>
    memberships.find((app) => app.outputs.some((claim) => claim.kind === 'in-plane' && claim.point === point && claim.plane === plane));
  const lead = membership(trace.binding.second[0]);
  const divisions = [...new Set([first, second].flatMap((app) => view.parentsOf(app, 'division')))];
  const lowerDivision = divisions.find(
    (app) => app !== trace.app && app.outputs.some((claim) => claim.kind === 'division' && claim.point === trace.binding.second[0]),
  );
  const placement = membership(trace.binding.second[1]);
  const upperMemberships = upper.map(membership).filter((app): app is Application => !!app);
  if (!area) {
    const parallelTraces = view
      .bound('position.parallel-plane-traces')
      .find(
        ({ binding }) =>
          binding.cutting === plane &&
          [binding.first, binding.second].some((line) => sameLine(line, lift.lower)) &&
          [binding.first, binding.second].some((line) => sameLine(line, upper)),
      );
    return view.stages(
      [trace.app, ...(placement ? [placement] : []), ...(lead ? [lead] : [])],
      [first, second, ...upperMemberships, ...(parallelTraces ? [parallelTraces.app] : [])],
      [boundary],
      [view.root],
    );
  }
  return view.stages(
    [...(lowerDivision ? [lowerDivision] : []), ...(lead ? [lead] : [])],
    [trace.app, ...(placement ? [placement] : [])],
    [first, second, ...upperMemberships],
    [boundary],
    view.parentsOf(area, 'shape'),
    view.parentsOf(area, 'length-sq'),
    [view.root],
  );
}

function startsAtMidpoint(inference: SemanticInference, point: string, edge: LineRef) {
  return inference.premises.some(
    ({ claim }) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], edge) && radEq(claim.t, HALF),
  );
}

/** Read the source direction itself or its checked transfer to the construction's native edge. */
function directionBasis(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>, direction: LineRef) {
  const source = inference.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
  const producer = source && inferences.get(source.evidence.app);
  if (producer?.binding.kind === 'section.plane-definition') return direction;
  if (
    producer?.binding.kind === 'section.direction-transfer' &&
    sameLine(producer.binding.line, direction) &&
    producer.premises.some(
      ({ claim, evidence }) =>
        claim.kind === 'direction-in-plane' && inferences.get(evidence.app)?.binding.kind === 'section.plane-definition',
    )
  )
    return producer.binding.reference;
}

/** The first face contains the given diagonal midpoint and the native translation direction. */
function translatedFrontTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  names: Names,
) {
  if (
    root.kind !== 'section.area-goal' ||
    node.introductions.length !== 1 ||
    node.inferences.some(
      ({ binding }) => binding.kind === 'section.boundary' || binding.kind === 'section.shape' || binding.kind === 'section.area-goal',
    )
  )
    return;
  const [{ point, owner }] = node.introductions;
  const construction = inferences.get(owner)?.binding;
  if (construction?.kind !== 'construction.parallel-intersection') return;
  const face = [...inferences.values()].find(
    ({ binding }) => binding.kind === 'section.native-face' && binding.plane === construction.plane,
  )?.binding;
  if (face?.kind !== 'section.native-face' || face.cycle.length !== 4) return;
  const { through, carrier, direction } = construction;
  const membership = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      binding.point === point &&
      binding.plane === root.plane &&
      binding.through === through &&
      sameLine(binding.direction, direction),
  );
  if (!membership || !directionBasis(membership, inferences, direction)) return;
  for (const inference of node.inferences) {
    const b = inference.binding;
    if (
      b.kind !== 'section.thales' ||
      b.second[0] !== through ||
      b.second[1] !== point ||
      !sameLine(b.first, direction) ||
      !sameLine([b.apex, b.first[1]], carrier)
    )
      continue;
    const diagonal: LineRef = [b.apex, b.first[0]];
    const corner = face.cycle.indexOf(diagonal[0]);
    if (corner < 0 || face.cycle[(corner + 2) % 4] !== diagonal[1]) continue;
    if (!startsAtMidpoint(inference, through, diagonal) || !pairedTransfers([...inferences.values()], (lower) => lower.includes(point)))
      continue;
    return {
      title: tr('След в плоскости ({{0}})', [names.plainPlane(construction.plane)]),
      note: tr(
        'Секущая плоскость содержит направление {{2}}. Параллель к {{2}} через середину {{0}} диагонали {{1}} лежит в этой плоскости. В треугольнике {{3}} она пересекает сторону {{4}} в её середине {{5}} по теореме Фалеса.',
        [
          names.plain([through]),
          names.plain(diagonal),
          names.plain(direction),
          names.plain([b.apex, ...b.first]),
          names.plain(carrier),
          names.plain([point]),
        ],
      ),
      lines: [
        `${names.line(b.second)}\\parallel ${names.line(direction)},\\quad ${names.line(b.second)}\\subset ${names.plane(root.plane, true)}`,
        `\\dfrac{${names.line([b.apex, point])}}{${names.line(carrier)}}=\\dfrac{${names.line([b.apex, through])}}{${names.line(diagonal)}}=\\dfrac{1}{2}`,
      ],
    };
  }
}

/** The lower midpoint and its placement in the cutting plane belong to the same construction. */
function translatedLowerTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  names: Names,
) {
  if (
    node.introductions.length !== 1 ||
    node.inferences.some(
      ({ binding }) => binding.kind === 'section.boundary' || binding.kind === 'section.shape' || binding.kind === 'section.kind-goal',
    )
  )
    return;
  const [{ point, definition }] = node.introductions;
  if (definition.kind !== 'parallel-intersection') return;
  const { through, direction, carrier } = definition;
  const placement = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      binding.point === point &&
      binding.plane === root.plane &&
      binding.through === through &&
      sameLine(binding.direction, direction),
  );
  const reference = placement && directionBasis(placement, inferences, direction);
  if (!reference) return;
  for (const inference of node.inferences) {
    const b = inference.binding;
    if (
      b.kind !== 'section.thales' ||
      b.second[0] !== through ||
      b.second[1] !== point ||
      !sameLine(b.first, direction) ||
      !sameLine([b.apex, b.first[1]], carrier)
    )
      continue;
    const from: LineRef = [b.apex, b.first[0]];
    if (!startsAtMidpoint(inference, through, from) || !pairedTransfers([...inferences.values()], (lower) => sameLine(lower, b.second)))
      continue;
    const [left, right] = [names.line([b.apex, point]), names.line([b.apex, through])];
    return {
      title: tr('След в нижнем основании'),
      note: sameLine(reference, direction)
        ? tr(
            'По условию секущая плоскость содержит направление {{0}}. Параллель к {{0}} через {{1}} пересекает ребро {{2}} в точке {{3}}. Так как {{1}} — середина {{4}}, по теореме Фалеса {{3}} — середина {{2}}.',
            [names.plain(direction), names.plain([through]), names.plain(carrier), names.plain([point]), names.plain(from)],
          )
        : tr(
            'В секущей плоскости есть направление {{0}}, параллельное {{1}}. Через {{2}} проводим параллель к {{1}} до ребра {{3}}. По теореме Фалеса середина {{2}} стороны {{4}} даёт середину {{5}} стороны {{3}}.',
            [
              names.plain(reference),
              names.plain(direction),
              names.plain([through]),
              names.plain(carrier),
              names.plain(from),
              names.plain([point]),
            ],
          ),
      lines: [
        `${names.line(b.second)}\\parallel ${names.line(direction)}`,
        `\\dfrac{${left}}{${names.line(carrier)}}=\\dfrac{${right}}{${names.line(from)}}=\\dfrac{1}{2}`,
      ],
    };
  }
}

/** Each checked face supports one side of the closed transverse contour. */
function translatedBoundaryReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  names: Names,
) {
  if (node.introductions.length || node.assertions.some(({ claim }) => claim.kind === 'shape' || claim.kind === 'section-kind')) return;
  const boundary = node.inferences.find(({ binding }) => binding.kind === 'section.boundary' && binding.plane === root.plane)?.binding;
  if (boundary?.kind !== 'section.boundary' || boundary.cycle.length !== 4) return;
  const { cycle, faces, plane } = boundary;
  const sides = cycle.map((a, at): LineRef => [a, cycle[(at + 1) % cycle.length]]);
  const lift = pairedTransfers([...inferences.values()], (lower, upper) =>
    sides.some((side, at) => sameLine(side, lower) && sameLine(sides[(at + 2) % 4], upper)),
  );
  if (!lift || [lift.first.app, lift.second.app].some(({ owner }) => node.owners.includes(owner))) return;
  const joins = sides.map((side, at) => `[${names.line(side)}]\\subset (${names.polygon(faces[at])})`);
  const contour = names.plain(cycle);
  return {
    title: tr('граница сечения {{0}}', [contour]),
    note: tr(
      'Четыре следа на опорных гранях замыкают контур {{0}}. Пересечение внутренних полуплоскостей этих следов — четырёхугольник {{0}}, содержащий всё сечение. Его вершины принадлежат сечению, поэтому по выпуклости сечение содержит и весь четырёхугольник.',
      [contour],
    ),
    lines: [
      `${joins[0]},\\quad ${joins[1]}`,
      `${joins[2]},\\quad ${joins[3]}`,
      `\\text{${tr('многогранник')}}\\cap ${names.plane(plane, true)}=${names.polygon(cycle)}`,
    ],
  };
}

/** The last card uses the translated sides and the native perpendicular to the base. */
function translatedRectangleReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  rootOwner: string,
  names: Names,
) {
  if (
    node.introductions.length ||
    node.owners.includes(rootOwner) !== (root.kind === 'section.kind-goal') ||
    node.inferences.some(({ binding }) => binding.kind === 'section.boundary') ||
    node.assertions.some(({ claim }) => claim.kind === 'length-sq')
  )
    return;
  const rectangle = node.inferences.find(({ binding }) => binding.kind === 'section.shape' && binding.property === 'rectangle');
  if (!rectangle?.premises.some(({ claim }) => claim.kind === 'shape' && claim.property === 'parallelogram')) return;
  const angleRef = rectangle.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
  const angle = angleRef && inferences.get(angleRef.evidence.app)?.binding;
  if (angle?.kind !== 'perpendicular.plane-direction') return;
  const normalTransfer = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'perpendicular.parallel-normal' && sameLine(binding.line, angle.normal) && binding.plane === angle.plane,
  )?.binding;
  if (normalTransfer?.kind !== 'perpendicular.parallel-normal') return;
  const sides = root.cycle.map((a, at): LineRef => [a, root.cycle[(at + 1) % root.cycle.length]]);
  const lift = pairedTransfers(
    [...inferences.values()],
    (lower, upper) =>
      sameLine(angle.line, lower) &&
      ([lower, upper, [lower[0], upper[0]], [lower[1], upper[1]]] as const).every((line) => sides.some((side) => sameLine(side, line))),
  );
  if (!lift || !sameLine(lift.shift, normalTransfer.normal)) return;
  const { lower, upper, shift } = lift;
  const [left, right] = [
    [lower[0], upper[0]],
    [lower[1], upper[1]],
  ] as const;
  if (![left, right].some((line) => sameLine(line, angle.normal))) return;
  const cycle = names.plain(root.cycle);
  return {
    title: tr('Сечение {{0}} — прямоугольник', [cycle]),
    note: tr(
      'Перенос сохраняет направление нижнего следа. Оба боковых отрезка параллельны {{0}}, поэтому сечение — параллелограмм. Направление {{0}} перпендикулярно основанию ({{1}}), значит, {{2}} перпендикулярен нижнему следу {{3}}. Параллелограмм с прямым углом — прямоугольник.',
      [names.plain(shift), names.plainPlane(angle.plane), names.plain(angle.normal), names.plain(lower)],
    ),
    lines: [
      `${names.line(lower)}\\parallel ${names.line(upper)},\\quad ${names.line(left)}\\parallel ${names.line(right)}`,
      `${names.line(shift)}\\perp ${names.plane(angle.plane, true)},\\quad ${names.line(angle.normal)}\\perp ${names.line(lower)}`,
      `${names.polygon(root.cycle)}\\text{ — ${sectionKindLabel('rectangle')}}`,
    ],
  };
}

/** The checked pairs of equal directed segments justify one translation of the whole trace. */
export function translatedBaseTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  rootEvidence: EvidenceRef | undefined,
  names: Names,
) {
  const root = rootEvidence && inferences.get(rootEvidence.app);
  const classification = root?.binding.kind === 'section.kind-goal' && root.binding.value === 'rectangle';
  const area =
    root?.binding.kind === 'section.area-goal' &&
    root.premises.some(
      ({ claim, evidence }) => claim.kind === 'polygon-area-sq' && inferences.get(evidence.app)?.binding.kind === 'section.area-rectangle',
    );
  if (root && (classification || area) && (root.binding.kind === 'section.kind-goal' || root.binding.kind === 'section.area-goal')) {
    const reading =
      translatedFrontTraceReading(node, inferences, root.binding, names) ??
      translatedLowerTraceReading(node, inferences, root.binding, names) ??
      translatedBoundaryReading(node, inferences, root.binding, names) ??
      translatedRectangleReading(node, inferences, root.binding, root.owner, names);
    if (reading) return reading;
  }
  if (
    node.introductions.length !== 2 ||
    node.assertions.some(({ claim }) => claim.kind === 'section-boundary' || claim.kind === 'length-sq' || claim.kind === 'shape')
  )
    return;
  const lift = pairedTransfers(node.inferences, (_lower, upper) =>
    upper.every((point) =>
      node.introductions.some(({ point: introduced, definition }) => introduced === point && definition.kind === 'parallel-intersection'),
    ),
  );
  if (!lift) return;
  const { lower, upper, shift, first, second } = lift;
  const shiftName = names.plain(shift);
  const midpointBridge =
    (classification || area) &&
    [first, second].every(({ app, from, lowerEdge }) => startsAtMidpoint(app, from, lowerEdge)) &&
    [first, second].every(({ upperEdge, to }) =>
      node.introductions.some(
        ({ point, definition }) => point === to && definition.kind === 'parallel-intersection' && sameLine(definition.carrier, upperEdge),
      ),
    );
  const cutting = root?.binding.kind === 'section.kind-goal' || root?.binding.kind === 'section.area-goal' ? root.binding.plane : undefined;
  const transfer = cutting
    ? [...inferences.values()].find(
        ({ binding, premises }) =>
          binding.kind === 'section.direction-transfer' &&
          binding.plane === cutting &&
          sameLine(binding.line, shift) &&
          premises.some(
            ({ claim, evidence }) =>
              claim.kind === 'direction-in-plane' && inferences.get(evidence.app)?.binding.kind === 'section.plane-definition',
          ),
      )?.binding
    : undefined;
  return {
    title: tr('Перенос следа на верхнее основание'),
    note:
      midpointBridge && transfer?.kind === 'section.direction-transfer'
        ? tr(
            'По условию секущая плоскость содержит направление {{0}}, а {{1}} ∥ {{0}}. Перенос на вектор {{1}} переводит рёбра {{2}} и {{3}} в {{4}} и {{5}}, а их середины {{6}} и {{7}} — в середины {{8}} и {{9}}. Так нижний след переходит в верхний.',
            [
              names.plain(transfer.reference),
              shiftName,
              names.plain(first.lowerEdge),
              names.plain(second.lowerEdge),
              names.plain(first.upperEdge),
              names.plain(second.upperEdge),
              names.plain([lower[0]]),
              names.plain([lower[1]]),
              names.plain([upper[0]]),
              names.plain([upper[1]]),
            ],
          )
        : midpointBridge
          ? tr(
              'Секущая плоскость содержит направление {{0}}. Перенос на вектор {{0}} переводит рёбра {{1}} и {{2}} в {{3}} и {{4}}, а их середины {{5}} и {{6}} — в середины {{7}} и {{8}}. Так нижний след переходит в верхний.',
              [
                shiftName,
                names.plain(first.lowerEdge),
                names.plain(second.lowerEdge),
                names.plain(first.upperEdge),
                names.plain(second.upperEdge),
                names.plain([lower[0]]),
                names.plain([lower[1]]),
                names.plain([upper[0]]),
                names.plain([upper[1]]),
              ],
            )
          : classification
            ? tr(
                'Секущая плоскость содержит направление {{0}}. Перенос на вектор {{0}} переводит концы нижнего следа {{1}} и {{2}} в точки {{3}} и {{4}} на соответствующих верхних рёбрах.',
                [shiftName, names.plain([lower[0]]), names.plain([lower[1]]), names.plain([upper[0]]), names.plain([upper[1]])],
              )
            : tr(
                'Секущая плоскость содержит направление {{0}}, поэтому перенос на вектор {{0}} сохраняет её. Обозначим через {{3}} и {{4}} образы концов {{1}} и {{2}} на соответствующих верхних рёбрах. Получаем верхний след {{3}}{{4}} той же длины.',
                [shiftName, names.plain([lower[0]]), names.plain([lower[1]]), names.plain([upper[0]]), names.plain([upper[1]])],
              ),
    lines: [
      [names.vector([lower[0], upper[0]]), names.vector([lower[1], upper[1]]), names.vector(shift)].join('='),
      ...(classification ? [] : [names.line(lower) + '=' + names.line(upper)]),
    ],
  };
}
