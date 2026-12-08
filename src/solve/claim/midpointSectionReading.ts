/** A closed face walk through four edge midpoints with perpendicular, equal base directions. */
import { tr } from '../../i18n/messages';
import { rootValue, valueInContextTex } from '../../math/format';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { fitsNote } from '../types';
import { canonicalLine } from './identity';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from './types';

type Inference = { id: string; binding: RuleBinding; premises: readonly { claim: Claim; evidence: EvidenceRef }[] };
const HALF = radFromRat(rat(1, 2));
const sameLine = (a: LineRef, b: LineRef) => a.every((point) => b.includes(point));
const connects = (side: LineRef, axis: LineRef, midpoints: ReadonlyMap<string, LineRef>) => {
  const first = midpoints.get(side[0]),
    second = midpoints.get(side[1]);
  if (!first || !second) return false;
  const shared = first.find((point) => second.includes(point));
  return !!shared && axis.every((point) => point !== shared && (first.includes(point) || second.includes(point)));
};

function roles(lookup: (id: string) => Inference | undefined, root: string) {
  const goal = lookup(root);
  if (goal?.binding.kind !== 'section.area-goal') return undefined;
  const producer = (app: Inference, kind: Claim['kind']) =>
    lookup(app.premises.find(({ claim }) => claim.kind === kind)?.evidence.app ?? '');
  const boundary = producer(goal, 'section-boundary');
  const area = producer(goal, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || area?.binding.kind !== 'section.area-rectangle') return undefined;
  const rectangle = producer(area, 'shape');
  if (rectangle?.binding.kind !== 'section.shape' || rectangle.binding.property !== 'rectangle') return undefined;

  const placements = new Map<string, LineRef>();
  for (const { point, edge } of boundary.binding.placements) {
    if (
      !boundary.premises.some(
        ({ claim }) => claim.kind === 'division' && claim.point === point && sameLine(edge, [claim.a, claim.b]) && radEq(claim.t, HALF),
      )
    )
      return undefined;
    placements.set(point, edge);
  }
  const middle = boundary.premises.find(
    ({ claim, evidence }) => claim.kind === 'in-plane' && lookup(evidence.app)?.binding.kind === 'section.parallel-membership',
  );
  const placement = middle && lookup(middle.evidence.app);
  if (placement?.binding.kind !== 'section.parallel-membership') return undefined;
  const { point, through, direction } = placement.binding;
  const corner = placements.get(point);
  const construction = producer(placement, 'parallel-directions');
  if (
    construction?.binding.kind !== 'construction.parallel-intersection' ||
    !corner ||
    !sameLine(corner, construction.binding.carrier) ||
    construction.binding.point !== point
  )
    return undefined;
  const half = boundary.premises.find(({ claim }) => claim.kind === 'division' && claim.point === point);
  const division = half && lookup(half.evidence.app);
  if (division?.binding.kind !== 'section.thales') return undefined;

  const cycle = boundary.binding.cycle;
  const at = cycle.indexOf(through);
  if (cycle.length !== 4 || at < 0) return undefined;
  const next = cycle[(at + 1) % 4],
    prev = cycle[(at + 3) % 4];
  if (next !== point && prev !== point) return undefined;
  const other = next === point ? prev : next;
  const opposite = cycle[(at + 2) % 4];
  const oppositeSide: LineRef = [other, opposite];
  if (!connects([through, point], direction, placements) || !connects(oppositeSide, direction, placements)) return undefined;

  const transfer = producer(rectangle, 'orthogonal-directions');
  const original = transfer && producer(transfer, 'orthogonal-directions');
  const perpendicular = original && producer(original, 'orthogonal-directions');
  if (perpendicular?.binding.kind !== 'relation.equidistant-axis') return undefined;
  const { axis, ends } = perpendicular.binding;
  const transverse = sameLine(axis, direction) ? ends : axis;
  if (
    (!sameLine(axis, direction) && !sameLine(ends, direction)) ||
    !connects([through, other], transverse, placements) ||
    !connects([point, opposite], transverse, placements)
  )
    return undefined;

  const sides = area.premises.flatMap(({ claim, evidence }) => {
    if (claim.kind !== 'length-sq') return [];
    const transfer = lookup(evidence.app);
    if (transfer?.binding.kind !== 'metric.equal-segment') return [];
    const midline = transfer.premises.find(({ claim }) => claim.kind === 'length-sq');
    const similarity = midline && lookup(midline.evidence.app);
    const edge = similarity?.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
    return similarity?.binding.kind === 'similarity.parallel-division' &&
      midline?.claim.kind === 'length-sq' &&
      edge?.kind === 'length-sq' &&
      connects(claim.segment, edge.segment, placements) &&
      connects(midline.claim.segment, edge.segment, placements)
      ? [{ side: claim, midline: midline.claim, edge, transfer, similarity }]
      : [];
  });
  if (sides.length !== 2 || !radEq(sides[0].edge.value, sides[1].edge.value)) return undefined;
  return {
    boundary,
    area,
    rectangle,
    placement,
    division,
    cycle,
    point,
    through,
    corner,
    oppositeSide,
    axis,
    ends,
    transverse,
    direction,
    sides,
    other,
    opposite,
  };
}

export function midpointSectionGroups(proof: ReplayedProof) {
  const view = presentationView(proof);
  const found = roles((id) => {
    const app = view.archive.get(id);
    return (
      app && {
        ...app,
        premises: app.premises.map((evidence) => ({
          evidence,
          claim: view.archive.get(evidence.app)!.outputs[evidence.output],
        })),
      }
    );
  }, proof.root.app);
  if (!found) return undefined;
  const app = (inference: Inference) => view.archive.get(inference.id)!;
  return view.stages(
    [app(found.placement), app(found.division)],
    [app(found.boundary)],
    [app(found.rectangle), ...found.sides.map(({ transfer }) => app(transfer))],
    [view.root],
  );
}

export function midpointSectionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: { plain: (ids: readonly string[]) => string; polygon: (ids: readonly string[]) => string; plane: (id: string) => string },
) {
  if (!root) return undefined;
  const found = roles((id) => {
    const inference = inferences.get(id);
    return inference && { ...inference, id: inference.owner };
  }, root.app);
  if (!found) return undefined;

  const {
    boundary,
    area,
    rectangle,
    placement,
    division,
    cycle,
    point,
    corner,
    through,
    other,
    opposite,
    oppositeSide,
    axis,
    ends,
    transverse,
    direction,
    sides,
  } = found;
  if (boundary.binding.kind !== 'section.boundary') return undefined;
  const { plain, polygon: tex } = names;
  const title = (str: string) => tr(str, [plain(cycle)]);
  const plane = names.plane(boundary.binding.plane);
  const owns = (app: Inference) => node.owners.includes(app.id);
  const lengths = () => {
    const direct = sides.filter(({ similarity }) => owns(similarity));
    const given = direct.length ? [`${direct.map(({ edge }) => tex(edge.segment)).join('=')}=${rootValue(direct[0].edge.value).tex}`] : [];
    return [
      ...given,
      ...sides.flatMap(({ side, midline, edge, transfer, similarity }) => {
        const value = rootValue(side.value).tex;
        if (owns(similarity)) {
          const equal = owns(transfer) ? `=${tex(side.segment)}` : '';
          return [`${tex(midline.segment)}${equal}=\\dfrac{${tex(edge.segment)}}{2}=${value}`];
        }
        return owns(transfer) ? [`${tex(side.segment)}=${tex(midline.segment)}=${value}`] : [];
      }),
    ];
  };

  // Each specialized paragraph covers its own part of the evidence chain. Other groupings use the general renderer.
  if (owns(division) && !owns(boundary) && !owns(rectangle) && !owns(area)) {
    return {
      title: tr('Четвёртая вершина сечения'),
      note: tr(
        'Средняя линия {{0}} параллельна {{1}}. В секущей плоскости проводим через {{2}} параллельную ей прямую до пересечения с {{3}} в точке {{4}}. По теореме о средней линии она делит {{3}} пополам.',
        [plain(oppositeSide), plain(direction), plain([through]), plain(corner), plain([point])],
      ),
      lines: [
        `${tex(oppositeSide)}\\parallel ${tex(direction)},\\quad ${tex([through, point])}\\parallel ${tex(oppositeSide)}`,
        `${tex([point])}\\in[${tex(corner)}]\\cap ${plane},\\quad ${tex([corner[0], point])}=${tex([point, corner[1]])}`,
      ],
      introduces: true,
    };
  }
  if (owns(boundary) && !owns(division) && !owns(rectangle) && !owns(area)) {
    return {
      title: title('Граница сечения {{0}}'),
      note: tr('Соединяем вершины по общим граням {{0}}. Полученный замкнутый контур ограничивает всё сечение выпуклого многогранника.', [
        boundary.binding.faces.map(plain).join(', '),
      ]),
      lines: [`\\text{${tr('многогранник')}}\\cap ${plane}=${tex(cycle)}`],
    };
  }
  if (owns(rectangle) && !owns(placement) && !owns(boundary) && !owns(area)) {
    const [a, d] = axis,
      [b, c] = ends;
    return {
      title: title('Почему {{0}} — прямоугольник'),
      note: tr(
        'Противоположные стороны попарно параллельны как средние линии. Точки {{0}} и {{1}} равноудалены от концов {{2}} и лежат в плоскости, перпендикулярной {{2}} в его середине. Значит, {{3}} перпендикулярно {{2}}, как и соседние стороны сечения.',
        [plain([a]), plain([d]), plain(ends), plain(axis)],
      ),
      lines: [
        `${tex([through, other])}\\parallel ${tex([point, opposite])}\\parallel ${tex(transverse)}`,
        `${tex([a, b])}=${tex([a, c])},\\quad ${tex([d, b])}=${tex([d, c])}\\quad\\Longrightarrow\\quad ${tex(axis)}\\perp ${tex(ends)}`,
        `${tex([through, point])}\\perp ${tex([through, other])},\\quad ${tex(cycle)}\\text{ — ${tr('прямоугольник')}}`,
        ...lengths(),
      ],
    };
  }
  if (owns(area) && node.owners.includes(root.app) && !owns(rectangle) && !owns(boundary) && !owns(placement)) {
    const scalar = node.assertions.find(({ evidence, claim }) => evidence.app === root.app && claim.kind === 'section-area-sq')?.claim;
    if (scalar?.kind !== 'section-area-sq') return undefined;
    const length = rootValue(sides[0].side.value);
    const [first, second] = sides.map(({ side }) => canonicalLine(side.segment));
    return {
      title: title('Площадь квадрата {{0}}'),
      note: tr(
        'Смежные стороны прямоугольника равны половинам равных рёбер, поэтому сечение — квадрат. Возводим длину его стороны в квадрат.',
      ),
      lines: [
        ...lengths(),
        `S_{${tex(cycle)}}=${tex(first)}\\cdot ${tex(second)}=${valueInContextTex(length, 'power-base')}^{2}=${rootValue(scalar.value).tex}`,
      ],
    };
  }
  return undefined;
}

/** Read the three central sections as one cube symmetry when all its midpoint witnesses are retained. */
function centralHexagonRoles(lookup: (id: string) => Inference | undefined, all: readonly Inference[], root: string) {
  const goal = lookup(root);
  if (goal?.binding.kind !== 'section.area-goal' && goal?.binding.kind !== 'section.kind-goal') return;
  const parent = (app: Inference, kind: Claim['kind']) => lookup(app.premises.find(({ claim }) => claim.kind === kind)?.evidence.app ?? '');
  const boundary = parent(goal, 'section-boundary');
  const area = goal.binding.kind === 'section.area-goal' ? parent(goal, 'polygon-area-sq') : undefined;
  if (
    boundary?.binding.kind !== 'section.boundary' ||
    (goal.binding.kind === 'section.area-goal' && area?.binding.kind !== 'area.regular-hexagon')
  )
    return;
  const regular = area ? parent(area, 'regular-polygon') : goal;
  if (regular?.binding.kind !== 'section.kind-goal' || regular.binding.value !== 'regular-polygon') return;
  const chords = regular && parent(regular, 'equal-length');
  if (!regular || chords?.binding.kind !== 'section.cube-midpoint-chords') return;
  const { cycle, plane } = boundary.binding;
  if (cycle.length !== 6) return;
  const squares = chords.premises.flatMap(({ claim }) => (claim.kind === 'square' ? [claim.cycle] : []));
  const cubeVertices = new Set(squares.flat());
  const opposite = ([a, b]: LineRef) =>
    a !== b && cubeVertices.has(a) && cubeVertices.has(b) && squares.every((face) => !face.includes(a) || !face.includes(b));
  if (squares.length !== 6 || cubeVertices.size !== 8) return;

  const reflections = all.flatMap((app) => {
    const b = app.binding;
    if (b.kind !== 'section.parallelogram-bimedian') return [];
    const [a, c, d, e] = b.cycle;
    if (!opposite([a, d]) || !opposite([c, e])) return [];
    const at = cycle.indexOf(b.first);
    if (at < 0 || cycle[(at + 3) % 6] !== b.second) return [];
    const introduced = all.some(({ binding }) => binding.kind === 'construction.midpoint' && binding.point === b.second);
    if (!introduced) return [];
    const membership = boundary.premises.find(
      ({ claim }) => claim.kind === 'in-plane' && claim.point === b.second && claim.plane === plane,
    );
    const inPlane = membership && lookup(membership.evidence.app);
    if (!inPlane) return [];
    return [{ app, centre: b.centre, pair: [b.first, b.second] as LineRef, edge: [d, e] as LineRef, inPlane }];
  });
  if (reflections.length !== 3 || new Set(reflections.flatMap(({ pair }) => pair)).size !== 6) return;
  const centre = reflections[0].centre;
  if (reflections.some((reflection) => reflection.centre !== centre)) return;
  const lead = all.find(
    ({ binding }) => binding.kind === 'section.parallel-membership' && binding.plane === plane && binding.point === centre,
  );
  if (lead?.binding.kind !== 'section.parallel-membership') return;
  const { through, direction } = lead.binding;
  const checkedAncestors = new Map<string, Inference>();
  const visit = (app: Inference) => {
    if (checkedAncestors.has(app.id)) return;
    checkedAncestors.set(app.id, app);
    for (const { evidence } of app.premises) {
      const source = lookup(evidence.app);
      if (source) visit(source);
    }
  };
  visit(lead);
  const midlines = [...checkedAncestors.values()].flatMap((app) => {
    const b = app.binding;
    if (b.kind !== 'section.thales-converse') return [];
    if (app.premises.filter(({ claim }) => claim.kind === 'division' && radEq(claim.t, HALF)).length !== 2) return [];
    return [{ triangle: [b.apex, ...b.first], line: b.second, reference: b.first, app }];
  });
  const central = midlines.find((entry) => sameLine(entry.line, [centre, through]));
  const given = midlines.find((entry) => sameLine(entry.line, direction));
  if (!central || !given || !sameLine(central.reference, given.reference)) return;
  const centreDefinition = central.app.premises.find(({ claim }) => claim.kind === 'division' && claim.point === centre)?.claim;
  if (centreDefinition?.kind !== 'division' || !opposite([centreDefinition.a, centreDefinition.b])) return;
  return { boundary, area, regular, chords, centre, centreDefinition, central, given, lead, reflections, plane, through, cycle };
}

export function centralHexagonGroups(proof: ReplayedProof) {
  if (!proof.applications.some(({ binding }) => binding.kind === 'section.cube-midpoint-chords')) return;
  const view = presentationView(proof);
  const all = proof.applications.map((app) => ({
    ...app,
    premises: app.premises.map((evidence) => ({ evidence, claim: view.archive.get(evidence.app)!.outputs[evidence.output] })),
  }));
  const byId = new Map(all.map((app) => [app.id, app]));
  const roles = centralHexagonRoles((id) => byId.get(id), all, view.root.id);
  if (!roles) return;
  const app = (entry: Inference) => view.archive.get(entry.id)!;
  return view.stages(
    [app(roles.lead)],
    roles.reflections.flatMap(({ app: reflection, inPlane }) => [app(reflection), app(inPlane)]),
    [app(roles.boundary)],
    [app(roles.chords), app(roles.regular)],
    ...(roles.area ? [view.parentsOf(app(roles.area), 'length-sq'), [view.root]] : []),
  );
}

export function centralHexagonReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: { plain: (ids: readonly string[]) => string; polygon: (ids: readonly string[]) => string; plane: (id: string) => string },
  sectionOrder?: readonly string[],
) {
  if (!root) return;
  const goal = inferences.get(root.app);
  if (goal?.binding.kind === 'section.area-goal') {
    const area = goal.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
    if (!area || inferences.get(area.evidence.app)?.binding.kind !== 'area.regular-hexagon') return;
  } else if (goal?.binding.kind !== 'section.kind-goal' || goal.binding.value !== 'regular-polygon') return;
  const all = [...inferences.values()].map((inference) => ({ ...inference, id: inference.owner }));
  const byId = new Map(all.map((app) => [app.id, app]));
  const roles = centralHexagonRoles((id) => byId.get(id), all, root.app);
  if (!roles || node.owners.includes(roles.boundary.id)) return;
  const { lead, centre, centreDefinition, central, given, through, plane } = roles;
  const cycle = sectionOrder ?? roles.cycle;
  const reflections = [...roles.reflections].sort((a, b) => cycle.indexOf(a.pair[1]) - cycle.indexOf(b.pair[1]));
  const { plain, polygon: tex } = names;
  const bounded = <T extends { note: string }>(paragraph: T) => (fitsNote(paragraph.note) ? paragraph : undefined);
  if (
    [lead, central.app, given.app].every(({ id }) => node.owners.includes(id)) &&
    node.introductions.every(({ point }) => point === centre) &&
    !reflections.some(({ app }) => node.owners.includes(app.id))
  )
    return bounded({
      title: tr('Центр куба в секущей плоскости'),
      note: tr(
        'Пусть {{0}} — центр куба, середина диагонали {{1}}. В треугольниках {{2}} и {{3}} средние линии {{4}} и {{5}} параллельны {{6}}. Поэтому {{5}} проходит через {{7}} параллельно {{4}} в секущей плоскости. Значит, {{0}} лежит в этой плоскости.',
        [
          plain([centre]),
          plain([centreDefinition.a, centreDefinition.b]),
          plain(given.triangle),
          plain(central.triangle),
          plain(given.line),
          plain(central.line),
          plain(given.reference),
          plain([through]),
        ],
      ),
      lines: [
        tex(given.line) + '\\parallel ' + tex(given.reference) + ',\\quad ' + tex(central.line) + '\\parallel ' + tex(given.reference),
        tex([centre]) + '\\in ' + names.plane(plane),
      ],
      introduces: true,
    });
  if (
    !node.owners.includes(lead.id) &&
    node.introductions.every(({ point }) => reflections.some(({ pair }) => pair[1] === point)) &&
    reflections.every(({ app, inPlane }) => node.owners.includes(app.id) && node.owners.includes(inPlane.id))
  )
    return bounded({
      title: tr('Противоположные вершины сечения'),
      note: tr(
        'Центральная симметрия куба относительно {{0}} переводит {{1}} в точки {{2}} — середины рёбер {{3}} соответственно. Плоскость проходит через {{0}}, поэтому отражённые точки лежат в ней. Точка {{0}} делит все три хорды пополам.',
        [
          plain([centre]),
          reflections.map(({ pair }) => plain([pair[0]])).join(', '),
          reflections.map(({ pair }) => plain([pair[1]])).join(', '),
          reflections.map(({ edge }) => plain(edge)).join(', '),
        ],
      ),
      lines: reflections.map(
        ({ pair: [a, b] }) => tex([a, centre]) + '=' + tex([centre, b]) + ',\\quad ' + tex([centre]) + '\\in[' + tex([a, b]) + ']',
      ),
      introduces: true,
    });
  if (node.owners.includes(roles.chords.id) && node.owners.includes(roles.regular.id) && !node.introductions.length) {
    const [a, b, c] = cycle;
    const sides = cycle.map((point, index) => tex([point, cycle[(index + 1) % 6]]));
    return bounded({
      title: tr('Почему сечение — правильный шестиугольник'),
      note: tr(
        'Середины рёбер равноудалены от центра куба {{0}}. Стороны сечения — половины диагоналей квадратных граней. Эти равные хорды стягивают равные углы, по 60° вокруг центра внутри сечения. Малые диагонали стягивают углы по 120° и тоже равны. Поэтому сечение — правильный шестиугольник.',
        [plain([centre])],
      ),
      lines: [sides.join('='), `\\angle ${tex([a, centre, b])}=360^\\circ/6=60^\\circ,\\quad \\angle ${tex([a, centre, c])}=120^\\circ`],
      introduces: false,
    });
  }
  if (roles.area && node.owners.includes(roles.area.id) && node.owners.includes(root.app) && !node.introductions.length) {
    const edge = roles.area.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
    const area = node.assertions.find(({ evidence, claim }) => evidence.app === root.app && claim.kind === 'section-area-sq')?.claim;
    if (edge?.kind !== 'length-sq' || area?.kind !== 'section-area-sq') return;
    const base = tex(edge.segment);
    const areaName = `S_{${tex(cycle)}}`;
    return bounded({
      title: tr('Площадь сечения {{0}}', [plain(cycle)]),
      note: tr('Радиусы из {{0}} делят сечение на шесть равносторонних треугольников со стороной {{1}}. Складываем их площади.', [
        plain([centre]),
        plain(edge.segment),
      ]),
      lines: [
        `${areaName}=6\\cdot\\dfrac{\\sqrt{3}}{4}\\,\\left(${base}\\right)^2`,
        `${areaName}=6\\cdot\\dfrac{\\sqrt{3}}{4}\\cdot ${valueInContextTex(edge.value, 'factor')}=${rootValue(area.value).tex}`,
      ],
      introduces: false,
    });
  }
}
