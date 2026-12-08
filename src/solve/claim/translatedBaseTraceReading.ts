import { tr } from '../../i18n/messages';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { sectionKindLabel } from './schoolProofNames';
import { pairedTransfers, translatedBaseTrace } from './translatedBaseTrace';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from './types';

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

type Lift = NonNullable<ReturnType<typeof translatedBaseTrace>>;

const midpoint = (claim: Claim, point: string, edge: LineRef) =>
  claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], edge) && radEq(claim.t, HALF);

/** Match the specific boundary and right angle that the checked rectangle area consumes. */
export function translatedRectangleArea(proof: ReplayedProof, lift: Lift | undefined = translatedBaseTrace(proof)) {
  const area = lift?.area;
  if (!lift || !area) return;
  const view = presentationView(proof);
  const rectangle = view
    .parentsOf(area, 'shape')
    .find(({ binding }) => binding.kind === 'section.shape' && binding.property === 'rectangle');
  if (!rectangle) return;
  const angle = view.parentsOf(rectangle, 'orthogonal-directions').find(({ binding }) => binding.kind === 'perpendicular.plane-direction');
  if (!angle || angle.binding.kind !== 'perpendicular.plane-direction' || !sameLine(angle.binding.line, lift.lower)) return;
  const side = angle.binding.normal;
  if (!lift.lower.some((point, at) => sameLine(side, [point, lift.upper[at]]))) return;
  const normal = view
    .parentsOf(angle, 'line-perp-plane')
    .find(
      ({ binding }) =>
        binding.kind === 'perpendicular.parallel-normal' && sameLine(binding.line, side) && sameLine(binding.normal, lift.shift),
    );
  if (!normal) return;

  const transfer = pairedTransfers([lift.first, lift.second], (lower, upper) => sameLine(lower, lift.lower) && sameLine(upper, lift.upper));
  if (
    !transfer ||
    ![transfer.first, transfer.second].every(({ from, lowerEdge, app }) =>
      app.premises.some(({ app: premise, output }) => midpoint(view.archive.get(premise)!.outputs[output], from, lowerEdge)),
    )
  )
    return;
  const memberships = view.parentsOf(lift.boundary, 'in-plane');
  const membership = (point: string) =>
    memberships.find(({ outputs }) =>
      outputs.some((claim) => claim.kind === 'in-plane' && claim.point === point && claim.plane === lift.plane),
    );
  const [start, finish] = lift.trace.binding.second;
  const lead = membership(start);
  const placement = membership(finish);
  const upper = lift.upper.map(membership);
  if (!lead || !placement || !upper.every((app): app is Application => !!app)) return;
  // In the face of a prism the starting point is given. A diagonal midpoint of a box first gives a base-edge midpoint.
  const front = view
    .parentsOf(lift.trace.app, 'division')
    .find(({ outputs }) => outputs.some((claim) => midpoint(claim, start, [lift.trace.binding.apex, lift.trace.binding.first[0]])));
  if (!front) return;
  const frontPoint = proof.applications.find((app) => app.introduces.includes(start));
  if (frontPoint && (front.binding.kind !== 'section.thales' || frontPoint.binding.kind !== 'construction.parallel-intersection')) return;

  return {
    lower: [front, lead, lift.trace.app, placement],
    contour: [lift.first, lift.second, ...upper, lift.boundary, rectangle],
    dimensions: view.parentsOf(area, 'length-sq'),
    boundary: lift.boundary.id,
    rectangle: rectangle.id,
    transfers: [lift.first.id, lift.second.id],
  };
}

/** Stage the lower trace before introducing both endpoints of the translated trace together. */
export function translatedBaseTraceGroups(proof: ReplayedProof) {
  const lift = translatedBaseTrace(proof);
  if (!lift) return;
  const { upper, plane, first, second, trace, boundary, area } = lift;
  const view = presentationView(proof);
  const compact = translatedRectangleArea(proof, lift);
  if (compact) return view.stages(compact.lower, compact.contour, compact.dimensions, [view.root]);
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
  if (proof.context.method !== 'traces') return;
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
  return inference.premises.some(({ claim }) => midpoint(claim, point, edge));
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

/** Two cuts, first from the given diagonal to a base edge, then across the base. */
function compactLowerTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  names: Names,
) {
  if (node.introductions.length !== 2) return;
  const cuts = node.introductions.flatMap(({ point, owner }) => {
    const draw = inferences.get(owner)?.binding;
    if (draw?.kind !== 'construction.parallel-intersection') return [];
    const { through, direction, carrier } = draw;
    const placement = node.inferences.find(
      ({ binding }) =>
        binding.kind === 'section.parallel-membership' &&
        binding.point === point &&
        binding.plane === root.plane &&
        binding.through === through &&
        sameLine(binding.direction, direction),
    );
    const reference = placement && directionBasis(placement, inferences, direction);
    if (!reference) return [];
    return node.inferences.flatMap((inference) => {
      const thales = inference.binding;
      if (
        thales.kind !== 'section.thales' ||
        thales.second[0] !== through ||
        thales.second[1] !== point ||
        !sameLine(thales.first, direction) ||
        !sameLine([thales.apex, thales.first[1]], carrier)
      )
        return [];
      const incoming: LineRef = [thales.apex, thales.first[0]];
      if (!startsAtMidpoint(inference, through, incoming)) return [];
      return [{ draw, point, through, direction, reference, carrier, thales, incoming }];
    });
  });
  const first = cuts.find(({ point }) => cuts.some(({ through }) => through === point));
  const second = first && cuts.find(({ through }) => through === first.point);
  if (!first || !second || first.thales.apex !== second.thales.apex || !sameLine(first.carrier, second.incoming)) return;
  const face = [...inferences.values()].find(
    ({ binding }) => binding.kind === 'section.native-face' && binding.plane === first.draw.plane,
  )?.binding;
  if (face?.kind !== 'section.native-face' || face.cycle.length !== 4) return;
  const corner = face.cycle.indexOf(first.incoming[0]);
  if (corner < 0 || face.cycle[(corner + 2) % 4] !== first.incoming[1]) return;
  if (!pairedTransfers([...inferences.values()], (lower) => sameLine(lower, second.thales.second))) return;

  const directions = ({ thales, direction, reference }: typeof first) =>
    [thales.second, direction, ...(sameLine(direction, reference) ? [] : [reference])].map((line) => names.line(line)).join('\\parallel ');
  const share = ({ thales, point, carrier }: typeof first) => `\\dfrac{${names.line([thales.apex, point])}}{${names.line(carrier)}}`;
  return {
    title: tr('Построение нижнего следа'),
    note: tr(
      'Обозначим через {{0}} и {{1}} середины рёбер {{2}} и {{3}}. Через {{4}} проводим параллель к {{5}}, а затем через {{1}} — параллель к {{6}}. По теореме Фалеса первая прямая проходит через {{1}}, вторая — через {{0}}. Оба направления лежат в секущей плоскости.',
      [
        names.plain([second.point]),
        names.plain([first.point]),
        names.plain(second.carrier),
        names.plain(first.carrier),
        names.plain([first.through]),
        names.plain(first.direction),
        names.plain(second.direction),
      ],
    ),
    lines: [directions(first), directions(second), `${share(first)}=${share(second)}=\\dfrac{1}{2}`],
  };
}

/** The translation, the closed contour and its right angle are one drawing. */
function compactRectangleTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SectionGoal,
  names: Names,
) {
  if (node.introductions.length !== 2) return;
  const boundary = node.inferences.find(({ binding }) => binding.kind === 'section.boundary' && binding.plane === root.plane)?.binding;
  if (boundary?.kind !== 'section.boundary' || boundary.cycle.length !== 4) return;
  const sides = boundary.cycle.map((point, i): LineRef => [point, boundary.cycle[(i + 1) % 4]]);
  const lift = pairedTransfers(node.inferences, (lower, upper) => {
    const at = sides.findIndex((side) => sameLine(side, lower));
    return (
      at >= 0 && sameLine(sides[(at + 2) % 4], upper) && upper.every((point) => node.introductions.some(({ point: id }) => id === point))
    );
  });
  if (!lift) return;
  const rectangle = node.inferences.find(
    ({ binding, premises }) =>
      binding.kind === 'section.shape' &&
      binding.property === 'rectangle' &&
      premises.some(({ claim }) => claim.kind === 'shape' && claim.property === 'parallelogram'),
  );
  const right = rectangle?.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
  const angle = right && inferences.get(right.evidence.app);
  if (angle?.binding.kind !== 'perpendicular.plane-direction' || !sameLine(angle.binding.line, lift.lower)) return;
  const perpendicular = angle.binding.normal;
  const hasNormal = angle.premises.some(({ claim, evidence }) => {
    const normal = inferences.get(evidence.app)?.binding;
    return (
      claim.kind === 'line-perp-plane' &&
      normal?.kind === 'perpendicular.parallel-normal' &&
      sameLine(normal.line, perpendicular) &&
      sameLine(normal.normal, lift.shift)
    );
  });
  if (!hasNormal || !lift.lower.some((point, at) => sameLine([point, lift.upper[at]], perpendicular))) return;
  const [a, b] = [lift.first, lift.second].sort((first, second) => boundary.cycle.indexOf(first.to) - boundary.cycle.indexOf(second.to));
  return {
    title: tr('Перенос и граница сечения'),
    note: tr(
      'Перенос на вектор {{0}} сохраняет секущую плоскость и переводит {{1}} и {{2}} в {{3}} и {{4}}. Четыре отрезка в гранях замыкают контур. Боковые стороны параллельны {{0}}, перпендикулярному основанию, поэтому сечение — прямоугольник.',
      [names.plain(lift.shift), names.plain([a.from]), names.plain([b.from]), names.plain([a.to]), names.plain([b.to])],
    ),
    lines: [
      [names.vector([a.from, a.to]), names.vector([b.from, b.to]), names.vector(lift.shift)].join('='),
      `${names.line(perpendicular)}\\perp ${names.line(lift.lower)}`,
      `\\text{${tr('многогранник')}}\\cap ${names.plane(root.plane, true)}=${names.polygon(boundary.cycle)}`,
    ],
  };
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
      (area
        ? (compactRectangleTraceReading(node, inferences, root.binding, names) ??
          compactLowerTraceReading(node, inferences, root.binding, names))
        : undefined) ??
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
