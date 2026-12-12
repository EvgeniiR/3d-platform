/** Read the verified face-centre body as two pyramids before comparing its edges. */
import { classifyPolyhedron, polyhedronKindLabel } from '../geometry/polyhedronKind';
import { squareBipyramidEdges, squareBipyramidFaces } from '../geometry/squareBipyramid';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { radAdd, radDiv, radEq, radFromInt, radSquare } from '../math/rad';
import { vEq } from '../math/vec3';
import { auxiliaryId, factKey, planeId, stableKey } from './claim/identity';
import { holds, resolvePoint } from './claim/truth';
import type { Claim, LineRef, Triple } from './claim/types';
import { abbreviatedLabel, abbreviatedName, relationChain } from './helpers';
import { requestedPartBody } from './parts/authority';
import type { PolyhedronKindSolution } from './polyhedronKind';
import { bipyramidPartition, boxCentreBody, boxCentreFrame, centreFrameSources } from './rules/faceCentreBodies';
import { createFigureSnapshot } from './rules/figureSources';
import { sameLine } from './rules/pilotIncidence';
import { constructionMidpoint } from './rules/pilotSquarePyramid';
import type { Cue, Pt, SolveInput } from './types';

const setKey = (ids: readonly string[]) => stableKey([...ids].sort());
const TWO = radFromInt(2);

export function coordinateBoxFaceCentreKind(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly number[][],
  name: string,
  centreName: string,
): PolyhedronKindSolution | null {
  const scene = input.scene;
  const bodyId = input.targetSlots?.body ?? input.targets?.['polyhedron-kind'];
  if (!scene || !bodyId || points.length !== 6 || faces.length !== 8 || faces.some((face) => face.length !== 3)) return null;
  const selected = requestedPartBody(scene, bodyId, undefined);
  if (!selected || setKey(selected.vertices) !== setKey(points.map(({ id }) => id))) return null;
  const source = createFigureSnapshot(scene, selected.vertices, {}, {});
  const body = source && boxCentreBody(source, selected.vertices);
  if (!body) return null;
  const { equator, poles } = body;
  const definition = { kind: 'midpoint' as const, a: poles[0], b: poles[1] };
  const centre = auxiliaryId(definition);
  const triple: Triple = [equator[0], equator[1], equator[2]];
  const plane = planeId(triple);
  const snapshot = createFigureSnapshot(
    scene,
    selected.vertices,
    { [plane]: { triple } },
    { [centre]: { origin: 'auxiliary', definition, preferredName: centreName } },
  );
  if (snapshot?.figure?.kind !== 'box' || snapshot.figure.mode !== 'edges') return null;
  const centreAt = resolvePoint(snapshot, centre);
  if (
    !centreAt ||
    !points.every((point) => {
      const at = resolvePoint(snapshot, point.id);
      return !!at && vEq(at, point.position);
    })
  )
    return null;

  const frame = { ...body, centre, plane };
  const premises = centreFrameSources(snapshot, frame);
  const middle = constructionMidpoint.check(
    snapshot,
    { kind: 'construction.midpoint', point: centre, a: definition.a, b: definition.b },
    [],
  );
  if (!premises || !middle) return null;
  const frameProof = boxCentreFrame.check(snapshot, { kind: 'structure.box-centre-frame', ...frame }, premises);
  if (!frameProof) return null;
  const partitionBinding = { kind: 'volume.bipyramid-partition' as const, ...frame };
  const facts = [...middle.outputs, ...frameProof.outputs].map((claim) => ({ key: factKey(claim), claim }));
  const byKey = new Map(facts.map((fact) => [fact.key, fact]));
  const [proposal] = bipyramidPartition.propose({ snapshot, facts, byKey, requestedBindings: [partitionBinding], spend: () => true });
  const partitionPremises = proposal?.premises.map((key) => byKey.get(key)?.claim);
  if (!partitionPremises || !partitionPremises.every((claim): claim is Claim => claim !== undefined)) return null;
  const partition = bipyramidPartition.check(snapshot, partitionBinding, partitionPremises)?.outputs[0];
  if (!partition || !holds(snapshot, partition)) return null;

  const fans = squareBipyramidFaces(equator, poles);
  const actual = new Set(faces.map((face) => setKey(face.map((index) => points[index].id))));
  if (actual.size !== fans.length || !fans.every((face) => actual.has(setKey(face)))) return null;
  const axes: readonly LineRef[] = [[equator[0], equator[2]], [equator[1], equator[3]], poles];
  const { bottom, top, edges } = snapshot.figure;
  const nativeEdges: readonly LineRef[] = [
    [bottom[0], bottom[1]],
    [bottom[0], bottom[3]],
    [bottom[0], top[0]],
  ];
  const givens = Object.values(snapshot.sources).map(({ claim }) => claim);
  const dimensions = axes.map((axis) => {
    const transfer = frameProof.outputs.find((claim) => claim.kind === 'equal-directed-segments' && sameLine(claim.first, axis));
    if (transfer?.kind !== 'equal-directed-segments') return null;
    const sourceLength = givens.find((claim) => claim.kind === 'length-sq' && sameLine(claim.segment, transfer.second));
    const length = edges[nativeEdges.findIndex((edge) => sameLine(edge, transfer.second))];
    if (!length || sourceLength?.kind !== 'length-sq' || !radEq(sourceLength.value, radSquare(length))) return null;
    const radius = radDiv(length, TWO)!;
    return { radius, radiusSquared: radSquare(radius), length: radToTex(length) };
  });
  const [first, second, height] = dimensions;
  if (!first || !second || !height) return null;
  const representative = [equator[0], equator[1], poles[0]] as const;
  const metric = [
    { edge: [representative[0], representative[1]] as const, legs: [first, second] },
    { edge: [representative[0], representative[2]] as const, legs: [first, height] },
    { edge: [representative[1], representative[2]] as const, legs: [second, height] },
  ].map(({ edge, legs: [left, right] }) => ({ edge, left, right, squared: radAdd(left.radiusSquared, right.radiusSquared) }));
  if (!metric.every(({ edge, squared }) => holds(snapshot, { kind: 'length-sq', segment: edge, value: squared }))) return null;
  const a = radEq(metric[0].squared, metric[1].squared);
  const b = radEq(metric[1].squared, metric[2].squared);
  const regular = a && b;
  const kind = classifyPolyhedron(
    points.map(({ position }) => position),
    faces,
  );
  if (kind.code !== (regular ? 'regular-octahedron' : 'octahedron')) return null;
  const triangle = regular
    ? tr('равносторонний треугольник')
    : a || b || radEq(metric[0].squared, metric[2].squared)
      ? tr('равнобедренный треугольник')
      : tr('разносторонний треугольник');

  const byId = new Map([...points, { id: centre, position: centreAt, name: centreName }].map((point) => [point.id, point]));
  const at = (id: string) => byId.get(id)!;
  const plain = (ids: readonly string[]) => ids.map((id) => displayName(at(id).name)).join('');
  const tex = (ids: readonly string[]) => ids.map((id) => escapeName(at(id).name)).join('');
  const segment = ([from, to]: LineRef, color: Cue['color']): Cue => ({
    kind: 'segment',
    from: at(from).position,
    to: at(to).position,
    label: plain([from, to]),
    color,
  });
  const polygon = (ids: readonly string[], color: Cue['color']): Cue => ({
    kind: 'polygon',
    points: ids.map((id) => at(id).position),
    label: plain(ids),
    color,
  });
  const O = tex([centre]);
  const centreCue: Cue = { kind: 'point', at: centreAt, label: displayName(centreName), color: 'aux' };
  const base = polygon(equator, 'a');
  const label = polyhedronKindLabel(kind);
  const region = abbreviatedLabel(points.map(({ name }) => displayName(name)));
  const allFaces = fans.map((face) => polygon(face, 'result'));
  const note = tr(
    'Каждая грань соединяет концы трёх взаимно перпендикулярных отрезков с общей серединой {{0}}. По теореме Пифагора вычислим стороны треугольника {{1}}. Эти длины повторяются у всех граней, поэтому каждая грань — {{2}}.',
    [displayName(centreName), plain(representative), triangle],
  );
  return {
    kind,
    answerText: tr('Многогранник {{0}} — {{1}}', [name || region, label]),
    answerTex: regular
      ? relationChain(squareBipyramidEdges(equator, poles).map(tex), '=')
      : abbreviatedName(points.map(({ name }) => escapeName(name))),
    cues: allFaces,
    steps: [
      {
        id: 'face-centre-coordinates',
        defines: displayName(centreName),
        title: tr('Ромб через центры боковых граней'),
        note: tr(
          'Сечение на половине высоты — прямоугольник. Центры боковых граней — середины его сторон. Отрезки между противоположными серединами перпендикулярны и делятся пополам, поэтому {{0}} — ромб.',
          [plain(equator)],
        ),
        lines: [
          `${O}=${tex(axes[0])}\\cap ${tex(axes[1])},\\qquad ${tex(axes[0])}\\perp ${tex(axes[1])}`,
          `${tex(axes[0])}=${first.length},\\qquad ${tex(axes[1])}=${second.length}`,
        ],
        cues: [base, centreCue, segment(axes[0], 'b'), segment(axes[1], 'aux')],
      },
      {
        id: 'hull-faces',
        title: tr('Две пирамиды с общим основанием'),
        note: tr(
          'Отрезок {{0}} проходит через центр {{2}} ромба {{1}}. Представим точку оболочки как взвешенное среднее вершин. Из обоих весов концов {{0}} вычтем меньший из них и перенесём эти доли в {{2}}. Останется не более одной вершины вне ромба. Значит, оболочка — две пирамиды, и их восемь боковых граней образуют её поверхность.',
          [plain(poles), plain(equator), displayName(centreName)],
        ),
        lines: [
          `${tex(poles)}\\perp(${tex(triple)}),\\qquad ${tex([poles[0], centre])}=${tex([centre, poles[1]])}=${radToTex(height.radius)}`,
          '4+4=8',
        ],
        cues: [base, centreCue, segment(poles, 'b'), ...allFaces],
      },
      {
        id: 'kind-facts',
        title: tr('Стороны треугольника {{0}}', [plain(representative)]),
        note: tr('{{0}} Многогранник {{1}} — {{2}}.', [note, region, label]),
        lines: metric.map(
          ({ edge, left, right, squared }) =>
            `${tex(edge)}=\\sqrt{${valueInContextTex(left.radius, 'power-base')}^2+${valueInContextTex(right.radius, 'power-base')}^2}=${rootValue(squared).tex}`,
        ),
        cues: [polygon(representative, 'a'), centreCue, ...representative.map((id) => segment([centre, id], 'aux'))],
      },
    ],
  };
}
