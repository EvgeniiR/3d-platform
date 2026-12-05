import { tr } from '../../i18n/messages';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { sameLine } from '../rules/pilotIncidence';
import { fitNote } from '../types';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};
const half = radFromRat(rat(1, 2));

/** Read the centre and the native opposite vertex from their checked affine memberships. */
export function centralDiagonalTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  plane: string,
  names: Names,
) {
  const boundary = node.inferences.find(({ binding }) => binding.kind === 'section.boundary' && binding.plane === plane);
  if (
    boundary?.binding.kind !== 'section.boundary' ||
    boundary.binding.cycle.length !== 4 ||
    node.introductions.length ||
    node.inferences.some(({ binding }) => binding.kind === 'section.area-goal' || binding.kind.startsWith('metric.'))
  )
    return;
  const opposite = node.inferences.find(
    ({ binding, premises }) =>
      binding.kind === 'incidence.affine' &&
      binding.carrier.kind === 'plane' &&
      binding.carrier.plane === plane &&
      premises.some(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'section.division-solve'),
  );
  if (opposite?.binding.kind !== 'incidence.affine') return;
  const centre = opposite.premises
    .filter(({ claim }) => claim.kind === 'in-plane')
    .map(({ evidence }) => inferences.get(evidence.app))
    .find(
      (app) =>
        app?.binding.kind === 'incidence.affine' &&
        app.premises.some(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'section.parallelogram-bimedian'),
    );
  const reflection = centre?.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((app) => app?.binding.kind === 'section.parallelogram-bimedian');
  const inverse = opposite.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((app) => app?.binding.kind === 'section.division-solve');
  if (reflection?.binding.kind !== 'section.parallelogram-bimedian' || inverse?.binding.kind !== 'section.division-solve') return;
  const { centre: at, first, second } = reflection.binding;
  const { point, a: anchor, b } = inverse.binding.target;
  const original = inverse.premises.find(({ claim }) => claim.kind === 'division')?.claim;
  if (
    b !== at ||
    point !== opposite.binding.point ||
    original?.kind !== 'division' ||
    original.point !== at ||
    !sameLine([original.a, original.b], [anchor, point]) ||
    !radEq(original.t, half)
  )
    return;

  const common = reflection.premises.find(({ claim }) => claim.kind === 'division' && claim.point === at);
  const shared = common && inferences.get(common.evidence.app)?.binding;
  const trace = centre?.premises
    .filter(({ claim }) => claim.kind === 'in-plane')
    .map(({ evidence }) => inferences.get(evidence.app))
    .find(
      (app) =>
        app?.binding.kind === 'section.parallel-membership' &&
        app.binding.point === second &&
        app.binding.through === first &&
        app.binding.plane === plane,
    );
  const direction = trace?.premises.find(({ claim }) => claim.kind === 'parallel-directions');
  const parallel = direction && inferences.get(direction.evidence.app);
  const transfer = parallel?.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((app) => app?.binding.kind === 'parallel.midpoint-transfer')?.binding;
  if (
    common?.claim.kind !== 'division' ||
    shared?.kind !== 'section.diagonal-midpoints' ||
    trace?.binding.kind !== 'section.parallel-membership' ||
    parallel?.binding.kind !== 'parallel.transitive' ||
    transfer?.kind !== 'parallel.midpoint-transfer' ||
    transfer.h !== first ||
    transfer.m !== second
  )
    return;
  const shift = parallel.binding.via;
  if (!sameLine(shift, [transfer.a, transfer.p])) return;

  const { plain, polygon } = names;
  const { cycle, faces } = boundary.binding;
  const diagonal = [first, second];
  const { a: from, b: to } = common.claim;
  const [firstCorner, secondCorner, thirdCorner, fourthCorner] = shared.cycle;
  const diagonals = [
    [firstCorner, thirdCorner],
    [secondCorner, fourthCorner],
  ] as const;
  if (!diagonals.some((line, index) => sameLine(line, [anchor, point]) && sameLine(diagonals[1 - index], [from, to]))) return;
  // The checked boundary pairs consecutive corners with their complete chord's face.
  const faceChords = faces.map(
    (face, index) => `[${polygon([cycle[index], cycle[(index + 1) % cycle.length]])}]\\;(\\text{${tr('грань')} }${polygon(face)})`,
  );
  const lines = [
    `\\overrightarrow{${polygon(diagonal)}}=\\overrightarrow{${polygon([transfer.a, transfer.p])}},\\quad ${polygon(diagonal)}\\parallel ${polygon(shift)}\\parallel ${polygon(trace.binding.direction)}`,
    `${polygon([anchor, at])}=${polygon([at, point])},\\quad ${polygon([from, at])}=${polygon([at, to])},\\quad ${polygon([first, at])}=${polygon([at, second])}`,
    `${polygon([at])}\\in [${polygon(diagonal)}],\\quad ${polygon([anchor, at])}\\subset ${names.plane(plane, true)},\\quad ${polygon([point])}\\in \\overleftrightarrow{${polygon([anchor, at])}}`,
    faceChords.slice(0, 2).join(',\\quad '),
    faceChords.slice(2).join(',\\quad '),
    `\\text{${tr('многогранник')}}\\cap ${names.plane(plane, true)}=${polygon(cycle)}`,
  ];
  const translation = tr('Перенос совмещает рёбра и их середины. Параллель к {{0}} через {{1}} лежит в плоскости.', [
    plain(trace.binding.direction),
    plain([first]),
  ]);
  const symmetry = tr(
    '{{2}} — общая диагональ {{0}} и {{3}}. Диагонали делятся пополам, значит, {{1}} — центр обоих. Симметрия второго меняет местами {{4}} и {{5}}, середины противоположных сторон.',
    [plain(shared.cycle), plain([at]), plain([from, to]), plain(reflection.binding.cycle), plain([first]), plain([second])],
  );
  const locate = tr('Плоскость содержит {{0}}, прямую {{1}} и точку {{2}} на ней.', [plain([at]), plain([anchor, at]), plain([point])]);
  const compact = tr(
    'Перенос совмещает рёбра и их середины. Их прямая в плоскости по заданному направлению. Общая диагональ делится пополам в центре обоих параллелограммов. Симметрия второго меняет местами середины противоположных сторон.',
  );
  const oppositeVertex = tr('Прямая плоскости через центр и данную вершину содержит и противоположную вершину.');
  const close = tr('Полные следы замыкают границу сечения.');
  return {
    title: tr('граница сечения {{0}}', [plain(cycle)]),
    note: fitNote(
      `${translation} ${symmetry} ${locate} ${close}`,
      `${compact} ${locate} ${close}`,
      `${compact} ${oppositeVertex} ${close}`,
    ),
    lines,
  };
}
