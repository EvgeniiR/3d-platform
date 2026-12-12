/**
 * The coordinate argument of a section: the plane, the signs of the vertices, the crossings of the
 * edges (the coordinate method), and the shorter transition the trace method makes after its own
 * construction (`traceCoordinateSteps`).
 */
import { tr } from '../i18n/messages';
import { crossLines } from '../geometry/cross';
import { polygonArea, polygonAreaVector, type Plane } from '../geometry/section';
import { classifyPolygon, polygonKindLabel } from '../geometry/polygonKind';
import { displayName, escapeName, plainName, radToTex, rootValue, vecToTex, valueInContextTex, simplifyDirection } from '../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radIsZero,
  radMul,
  radSquare,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import {
  V3_ZERO,
  beyondEdge,
  insideConvex,
  vAdd,
  vCentroid,
  vCross,
  vDot,
  vEq,
  vIsZero,
  vLenSq,
  vParallel,
  vScale,
  vSub,
} from '../math/vec3';
import type { CoordinateOperations } from './coordinateOperations';
import { coordinateSymbols } from './dimensions';
import { planeOfSlot } from './givenPlane';
import { cuttingPlaneStep, supportingPlaneInequality } from './planeSteps';
import { coordinateSteps, divisionParameterReading } from './constructedPoints';
import {
  approximateWidth,
  areaFromVectorLines,
  dotSubstitutionLines,
  equalityChainTex,
  structuralPolygonAreaVectorLines,
  CHAIN_GLYPHS,
  freshPointName,
  lengthDerivation,
  polygonAreaLines,
  polygonAreaVectorLines,
  productSubstitutionTex,
  sectionAreaNote,
  sectionLabels,
  quotientSubstitutionTex,
  vectorTex,
  type PolygonLabel,
} from './helpers';

import { NOTE_BUDGET, type Cue, type GivenPlane, type Pt, type SolutionStep, type SolveInput } from './types';
import type { V3 } from '../math/vec3';
import { STEP_ROW_LIMIT, physicalRows } from './claim/stepRows';
import { readFigure, type FigureReading } from './figureParallels';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import { tracePrismParallelogramHeight } from './tracePrismHeightReading';
import { sectionProjectionAreaSteps } from './sectionProjectionArea';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { lookAcross } from './stepViews';
import { readFaces } from './traceFaces';

/**
 * The plane function `f(X)=n\cdot(X-P)`, with the dot product hung under the normal when
 * both do not fit on one row of the explanation column.
 */
function planeFunctionTex(name: string, normal: string, product: string): string {
  if (approximateWidth(`${name}=${normal}${product}`) <= CHAIN_GLYPHS) return `${name}=${normal}${product}`;
  return `\\begin{aligned}${name}&=${normal}\\\\&{}${product}\\end{aligned}`;
}

export function sectionCoordinatePoints(input: SolveInput): Pt[] {
  const vertices = (input.faces ?? []).flat().filter((point, index, all) => all.findIndex((other) => vEq(point, other)) === index);
  const labels = sectionLabels(vertices, input.allPoints);
  return vertices.map(
    (position, index) =>
      input.allPoints?.find((point) => vEq(point.position, position)) ?? {
        id: `section-vertex-${index}`,
        name: labels[index].display,
        position,
      },
  );
}

function divisionFrom(input: SolveInput, point: Pt, from: string): { to: string; t: Rad } | null {
  const def = input.scene?.points.find(({ id }) => id === point.id)?.def;
  if (
    !def ||
    (def.kind !== 'midpoint' && def.kind !== 'ratio' && !(def.kind === 'on-line' && def.axis === undefined)) ||
    (def.a !== from && def.b !== from)
  )
    return null;
  const division = divisionParameterReading(def, def.b === from);
  return division && radSign(division.t) > 0 && radCmp(division.t, RAD_ONE) < 0
    ? { to: def.a === from ? def.b : def.a, t: division.t }
    : null;
}

/** The intercept triangle lies entirely inside the box: the positive intercepts precede its opposite faces. */
function cornerBoxSection(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  figure: FigureReading,
): SolutionStep[] | null {
  if (!['box', 'cube'].includes(figure.templateId) || polygon.length !== 3) return null;
  const points = sectionCoordinatePoints(input);
  const [origin, ...ends] = [0, 1, 3, 4].map((index) => points.find(({ position }) => vEq(position, figure.vertices[index])));
  if (!origin || !vIsZero(origin.position) || ends.some((end) => !end)) return null;
  const [x, y, z] = coordinateSymbols(input.scale);
  const axes = ['x', 'y', 'z'] as const;
  const intercepts = (ends as Pt[]).flatMap((end, i) => {
    const axis = axes[i];
    if (axes.some((other) => other !== axis && !radIsZero(end.position[other])) || radSign(end.position[axis]) <= 0) return [];
    const point = given.through.find((candidate) => divisionFrom(input, candidate, origin.id)?.to === end.id);
    if (!point || !polygon.some((at) => vEq(at, point.position))) return [];
    const value = point.position[axis];
    return radSign(value) > 0 && radCmp(value, end.position[axis]) < 0 ? [value] : [];
  });
  if (intercepts.length !== 3) return null;
  const variables = [x, y, z];
  return [
    ...coordinateSteps(input, given.through),
    {
      id: 'section-positive-intercepts',
      title: tr('Сечение у вершины {{0}}', [displayName(origin.name)]),
      lines: [
        `${intercepts.map((value, index) => `\\frac{${variables[index]}}{${radToTex(value)}}`).join('+')}=1`,
        labels.map(({ tex }) => tex).join('\\to '),
      ],
      note: tr(
        'Уравнение выполняется в трёх заданных точках. В первом октанте оно описывает треугольник с этими вершинами: неотрицательные дроби в сумме дают 1. Каждая координата ограничена своим осевым отрезком, поэтому весь треугольник помещается в фигуре.',
      ),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      ],
    },
  ];
}

function regularPyramidLevelSection(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  figure: FigureReading,
  operations: CoordinateOperations,
): SolutionStep[] | null {
  const params = input.scene?.template?.params;
  const n = figure.n;
  if (
    figure.templateId !== 'pyramid' ||
    ![4, 6].includes(n) ||
    polygon.length !== n ||
    (params?.heightMode && params.heightMode !== 'height') ||
    (params?.baseMeasure && params.baseMeasure !== 'side')
  )
    return null;
  const native = sectionCoordinatePoints(input);
  const apex = native.find(({ position }) => vEq(position, figure.vertices[n]));
  const base = figure.vertices.slice(0, n).flatMap((vertex) => native.find(({ position }) => vEq(position, vertex)) ?? []);
  if (!apex || base.length !== n || base.some(({ position }) => !radIsZero(position.z))) return null;
  const divisions = given.through.map((point) => divisionFrom(input, point, apex.id));
  const first = divisions[0];
  if (!first || divisions.some((entry) => !entry || !radEq(entry.t, first.t))) return null;
  const support = divisions.flatMap((entry) => base.find(({ id }) => id === entry?.to) ?? []);
  if (support.length !== 3 || new Set(support).size !== 3) return null;
  const t = first.t;
  const z = coordinateSymbols(input.scale)[2];
  const height = apex.position.z;
  const level = radMul(radSub(RAD_ONE, t), height);
  const ring = polygon.map((corner) =>
    base.find((point) => vEq(corner, vAdd(apex.position, vScale(vSub(point.position, apex.position), t)))),
  );
  if (ring.some((point) => !point) || new Set(ring).size !== n) return null;

  const apexName = escapeName(apex.name);
  const anchors = given.through.map(({ name }) => escapeName(name));
  const firstSide = vSub(base[1].position, base[0].position);
  const side = rootValue(vLenSq(firstSide));
  const area = polygonArea(polygon);
  const baseArea = polygonArea(base.map(({ position }) => position));
  if (!area.exact || !baseArea.exact || !radEq(area.exact, radMul(radSquare(t), baseArea.exact)) || !side.exact) return null;
  const areaId = 'section-area';
  const areaProof = operations.areaStructure(
    polygon.map((at, index) => operations.point(at, labels[index].display)),
    areaId,
  );
  if (!areaProof) return null;
  const { product, structure } = areaProof;
  const [[center, firstCorner], [, secondCorner]] = product.operation.operands;
  const areaNote =
    structure.kind === 'equal-central-triangles'
      ? tr(
          'При гомотетии с центром в вершине и коэффициентом t центр основания переходит в центр сечения {{0}}. Он делит правильный шестиугольник на шесть равносторонних треугольников. Длина векторного произведения соседних радиусов — удвоенная площадь одного треугольника.',
          [displayName(center.name)],
        )
      : tr(
          'Сечение подобно квадратному основанию с коэффициентом t. Длина векторного произведения двух соседних сторон квадрата равна его площади.',
        );
  const edgeLength = radMul(t, side.exact);
  const productSymbol = product.operation.symbol;
  const productNorm = `|${productSymbol}|`;
  const areaLines = [
    `\\ell=${side.tex},\\quad \\ell_s=t\\ell=${radToTex(edgeLength)}`,
    `${productSymbol}=${vectorTex(center, firstCorner)}\\times${vectorTex(center, secondCorner)}`,
    ...(structure.kind === 'equal-central-triangles'
      ? [`${productNorm}=\\ell_s^2\\sin 60^{\\circ}`, `S=\\frac{6}{2}${productNorm}=${area.tex}`]
      : [`S=${productNorm}=\\ell_s^2=${area.tex}`]),
  ];
  const authored = (label: PolygonLabel) => input.allPoints?.some(({ name }) => displayName(name) === label.display);
  const introduced = labels.filter((label) => !authored(label));
  const namesInUse = [...(input.allPoints ?? []), ...labels.map(({ display: name }) => ({ name }))];
  const baseVertex = freshPointName(namesInUse, ['Y', 'U', 'V']);
  const edgePoint = freshPointName([...namesInUse, { name: baseVertex }], ['X', 'T', 'W']);
  const lateralEdge = apexName + escapeName(baseVertex);
  const intersection = escapeName(edgePoint);
  const witnesses: Cue[] = ring.map((point, index) => ({
    kind: 'segment',
    from: apex.position,
    to: point!.position,
    label: displayName(apex.name) + displayName(point!.name),
    color: authored(labels[index]) ? 'aux' : 'a',
  }));
  const cues: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const polygonCue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  return [
    {
      id: 'section-common-level',
      title: tr('Высота секущей плоскости'),
      lines: [
        `${z}_{${apexName}}=h=${radToTex(height)},\\quad ${z}_{${escapeName(base[0].name)}}=0`,
        `t=${radToTex(t)},\\quad ${anchors.map((name) => `${z}_{${name}}`).join('=')}=(1-t)h=${radToTex(level)}`,
        `${vectorTex(given.through[0], given.through[1])}=t\\,${vectorTex(support[0], support[1])}`,
        `${vectorTex(given.through[1], given.through[2])}=t\\,${vectorTex(support[1], support[2])}`,
        `\\alpha:\\quad ${z}=${radToTex(level)}`,
      ],
      note: tr(
        'Основание лежит в Oxy. Вычитаем радиус-векторы заданных точек: векторы между ними получаются из соответствующих векторов основания умножением на t. Три разные вершины правильного основания лежат на одной окружности и неколлинеарны. Заданные точки определяют плоскость на общей высоте.',
      ),
      cues: [
        { kind: 'coordinate-frame', color: 'a' },
        { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'a' },
        ...given.through.map(({ position: at, name }): Cue => ({ kind: 'point', at, label: displayName(name), color: 'result' })),
        ...support.map(({ position: at, name }): Cue => ({ kind: 'point', at, label: displayName(name), color: 'aux' })),
      ],
    },
    {
      id: 'section-common-share',
      title: tr('Одна доля на боковых рёбрах'),
      lines: [
        `\\overrightarrow{${apexName}${intersection}}=t\\,\\overrightarrow{${lateralEdge}},\\quad ${z}_{${intersection}}=(1-t)h`,
        `\\alpha\\cap[${lateralEdge}]=\\{${intersection}\\},\\quad t=${radToTex(t)}`,
        ...Array.from({ length: Math.ceil(n / 3) }, (_, row) =>
          labels
            .slice(row * 3, row * 3 + 3)
            .map(({ tex }, index) => {
              const vertex = ring[row * 3 + index]!;
              return `${tex}\\in[${apexName}${escapeName(vertex.name)}]`;
            })
            .join(',\\quad '),
        ),
        [...labels, labels[0]].map(({ tex }) => tex).join('\\to '),
      ],
      note: tr(
        'Для каждой вершины {{0}} основания обозначим через {{1}} точку пересечения ребра {{2}} с плоскостью α. Высота даёт одну долю t на всех боковых рёбрах. Плоскость не пересекает основание, а соседние точки на боковых гранях замыкают контур.',
        [displayName(baseVertex), displayName(edgePoint), displayName(apex.name) + displayName(baseVertex)],
      ),
      ...(introduced.length ? { definedPoints: introduced.map(({ display }) => display) } : {}),
      cues: [polygonCue, ...cues, ...witnesses],
    },
    {
      id: areaId,
      title: tr('Площадь сечения'),
      lines: areaLines,
      note: areaNote,
      ...(areaProof.introducesCenter ? { defines: displayName(center.name) } : {}),
      cues: [
        polygonCue,
        { kind: 'polygon', points: base.map(({ position }) => position), filled: false, color: 'aux' },
        ...cues,
        ...(areaProof.introducesCenter
          ? [{ kind: 'point' as const, at: center.position, label: displayName(center.name), color: 'b' as const }]
          : []),
        ...[firstCorner, secondCorner].map((point): Cue => ({
          kind: 'vector',
          from: center.position,
          to: point.position,
          label: displayName(center.name) + displayName(point.name),
          color: 'a',
        })),
      ],
    },
  ];
}

export function compactCoordinateSection(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  operations: CoordinateOperations,
): { steps: SolutionStep[]; areaIncluded: boolean } | null {
  const scene = input.scene;
  if (
    !scene ||
    given.form !== 'points' ||
    !scene.template ||
    !['pyramid', 'cube', 'box'].includes(scene.template.id) ||
    !figureFollowsTemplate(scene)
  )
    return null;
  const figure = readFigure(scene, input.faces ?? []);
  if (!figure) return null;
  const corner = cornerBoxSection(input, given, polygon, labels, figure);
  if (corner) return { steps: corner, areaIncluded: false };
  const level = regularPyramidLevelSection(input, given, polygon, labels, figure, operations);
  return level ? { steps: level, areaIncluded: true } : null;
}

/** A level through two pairs of vertices needs only one affine parameter and two side vectors. */
export function tetrahedronLevelSection(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  if (given.form !== 'points' || polygon.length !== 4 || input.faces?.length !== 4 || input.faces.some((face) => face.length !== 3))
    return null;
  const vertices = sectionCoordinatePoints(input);
  const raw = new Set(input.scene?.points.filter(({ def }) => def.kind === 'coords').map(({ id }) => id));
  if (vertices.length !== 4 || vertices.some(({ id }) => !raw.has(id))) return null;
  const ordered = [...vertices].sort((a, b) => radCmp(a.position.z, b.position.z));
  const lower = ordered.slice(0, 2);
  const upper = ordered.slice(2);
  const bottom = lower[0].position.z;
  const top = upper[0].position.z;
  if (!radEq(lower[1].position.z, bottom) || !radEq(upper[1].position.z, top) || radEq(bottom, top)) return null;
  const level = given.through[0].position.z;
  const t = radDiv(radSub(level, bottom), radSub(top, bottom));
  if (!t || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) return null;
  const pairs = polygon.map(
    (at) =>
      lower.flatMap((a) => upper.flatMap((b) => (vEq(at, vAdd(a.position, vScale(vSub(b.position, a.position), t))) ? [{ a, b }] : [])))[0],
  );
  if (pairs.some((entry) => !entry)) return null;
  const givenNames = given.through.flatMap((point) => {
    const index = polygon.findIndex((at) => vEq(at, point.position));
    if (index < 0) return [];
    const { a, b } = pairs[index];
    const division = divisionFrom(input, point, a.id);
    return division?.to === b.id && radEq(division.t, t) ? [escapeName(point.name)] : [];
  });
  if (givenNames.length !== 3) return null;
  const kind = classifyPolygon(polygon);
  if (!['parallelogram', 'rhombus', 'rectangle', 'square'].includes(kind.code)) return null;
  const sectionSide = (from: number, to: number) => `\\overrightarrow{${labels[from].tex}${labels[to].tex}}`;
  const side = (index: number, opposite: number, end: number, symbol: string) => {
    const first = pairs[0];
    const second = pairs[index];
    const commonA = first.a.id === second.a.id;
    if (!commonA && first.b.id !== second.b.id) return null;
    const factor = commonA ? 't' : '(1-t)';
    const direction = commonA ? vectorTex(first.b, second.b) : vectorTex(first.a, second.a);
    return `${symbol}=${sectionSide(0, index)}=${sectionSide(opposite, end)}=${factor}\\,${direction}`;
  };
  const first = side(1, 3, 2, '\\vec u');
  const second = side(3, 1, 2, '\\vec v');
  if (!first || !second) return null;
  const u = vSub(polygon[1], polygon[0]);
  const v = vSub(polygon[3], polygon[0]);
  const valueU = vLenSq(u);
  const valueV = vLenSq(v);
  const z = coordinateSymbols(input.scale)[2];
  const levelName = (point: Pt) => `${z}_{${escapeName(point.name)}}`;
  const cues: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const outline: Cue = { kind: 'polygon', points: [...polygon], color: 'aux', filled: false };
  const created = labels.filter(({ display }) => !input.allPoints?.some(({ name }) => displayName(name) === display));
  return [
    ...coordinateSteps(input, vertices),
    {
      id: 'section-common-level',
      title: tr('Высота секущей плоскости'),
      lines: [
        `${lower.map(levelName).join('=')}=${radToTex(bottom)},\\quad ${upper.map(levelName).join('=')}=${radToTex(top)}`,
        `t=${radToTex(t)},\\quad ${givenNames.map((name) => `${z}_{${name}}`).join('=')}=${radToTex(level)}`,
        `\\alpha:\\quad ${z}=${radToTex(level)}`,
      ],
      note: tr(
        'На рёбрах между нижней и верхней парами вершин высота меняется линейно между одними и теми же значениями. Три заданные неколлинеарные точки делят эти рёбра в одинаковой доле t снизу, поэтому плоскость через них имеет постоянную высоту.',
      ),
      cues: given.through.map(({ position: at, name }) => ({ kind: 'point', at, label: displayName(name), color: 'result' })),
    },
    {
      id: 'section-common-share',
      title: tr('Вершины сечения'),
      lines: [
        `${z}_X=(1-t)\\cdot${valueInContextTex(bottom, 'factor')}+t\\cdot${valueInContextTex(top, 'factor')}=${radToTex(level)}`,
        ...pairs.map(({ a, b }, index) => `${labels[index].tex}=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`),
        labels.map(({ tex }) => tex).join('\\to '),
      ],
      note: tr(
        'По одному уравнению высоты получаем все четыре точки сечения на рёбрах между двумя уровнями. Рёбра внутри каждого уровня не пересекаются с плоскостью. Точки соединяем по граням тетраэдра.',
      ),
      ...(created.length ? { definedPoints: created.map(({ display }) => display) } : {}),
      cues: [outline, ...cues, ...pairs.map(({ a, b }): Cue => ({ kind: 'segment', from: a.position, to: b.position, color: 'aux' }))],
    },
    {
      id: 'section-kind',
      title: tr('Вид сечения'),
      lines: [
        first,
        `\\vec u=${vecToTex(u)},\\quad |\\vec u|^2=${radToTex(valueU)}`,
        second,
        `\\vec v=${vecToTex(v)},\\quad |\\vec v|^2=${radToTex(valueV)}`,
        `\\vec u\\cdot\\vec v=${radToTex(vDot(u, v))}`,
      ],
      note: tr(
        'Вычитаем формулы соседних вершин и получаем равные векторы противоположных сторон. По квадратам длин сравниваем соседние стороны, а по скалярному произведению проверяем прямой угол. По этим признакам сечение — {{0}}.',
        [polygonKindLabel(kind)],
      ),
      cues: [
        outline,
        ...cues,
        ...[1, 3].map((index): Cue => ({
          kind: 'vector',
          from: polygon[0],
          to: polygon[index],
          label: labels[0].display + labels[index].display,
          color: index === 1 ? 'a' : 'b',
        })),
      ],
    },
  ];
}

/** The projection of a full lateral cut of a regular pyramid has one radial triangle per base side. */
export function regularPyramidRadialArea(
  input: SolveInput,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  normal: V3,
): SolutionStep[] | null {
  const scene = input.scene;
  if (scene?.template?.id !== 'pyramid' || radIsZero(normal.z) || ![4, 6].includes(polygon.length) || !figureFollowsTemplate(scene))
    return null;
  const figure = readFigure(scene, input.faces ?? []);
  if (!figure || figure.n !== polygon.length) return null;
  const n = figure.n;
  const base = figure.vertices.slice(0, n);
  const apex = figure.vertices[n];
  const center = vCentroid(base);
  if (!vIsZero(center) || !vEq(center, { ...apex, z: RAD_ZERO })) return null;
  const height = apex.z;
  const axisHeight = radDiv(vDot(normal, polygon[0]), normal.z);
  if (!axisHeight || radSign(axisHeight) <= 0 || radCmp(axisHeight, height) >= 0) return null;
  const footNames = polygon.map((_, i) => displayName(`X_${i + 1}′`));
  if (
    footNames.some(
      (name) =>
        input.allPoints?.some((point) => plainName(point.name) === plainName(name)) ||
        labels.some(({ display }) => plainName(display) === plainName(name)),
    )
  )
    return null;
  const parameters = polygon.map((point) => radDiv(radSub(height, point.z), height));
  if (parameters.some((t) => !t || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0)) return null;
  const shares = parameters as Rad[];
  const supports = polygon.map((corner, i) => base.findIndex((point) => vEq(corner, vAdd(apex, vScale(vSub(point, apex), shares[i])))));
  if (
    supports.some((index, i) => index < 0 || ![1, n - 1].includes((supports[(i + 1) % n] - index + n) % n)) ||
    new Set(supports).size !== n
  )
    return null;

  const factors = shares.map((share, i) => radMul(share, shares[(i + 1) % n]));
  const factorSum = factors.reduce(radAdd, RAD_ZERO);
  const baseTwiceArea = radAbs(vCross(vSub(base[0], center), vSub(base[1], center)).z);
  const projected = polygon.map((at) => ({ ...at, z: RAD_ZERO }));
  const area = radMulRat(radMul(baseTwiceArea, factorSum), rat(1n, 2n));
  const exactProjection = polygonArea(projected).exact;
  const length = radSqrt(vLenSq(normal));
  const weight = radAbs(normal.z);
  if (!length || !exactProjection || !radEq(area, exactProjection)) return null;
  const recovered = radDiv(radMul(area, length), weight);
  const exactSection = polygonArea(polygon).exact;
  if (!recovered || !exactSection || !radEq(recovered, exactSection)) return null;
  const radius = rootValue(vLenSq(vSub(base[0], center))).tex;
  const variables = coordinateSymbols(input.scale);
  const name =
    input.allPoints?.find(({ position }) => vEq(position, center))?.name ?? freshPointName(input.allPoints ?? [], ['O', 'Q', 'T']);
  const centerTex = escapeName(name);
  const radiusFormula = n === 6 ? '\\ell' : '\\frac{\\ell\\sqrt2}{2}';
  const sideForm = `\\overrightarrow{${centerTex}X_i'}=t_i\\,\\overrightarrow{${centerTex}V_i}`;
  const projectionPlane: Cue = { kind: 'polygon', points: base, filled: false, color: 'aux' };
  const section: Cue = { kind: 'polygon', points: [...polygon], filled: false, color: 'result' };
  return [
    {
      id: 'section-area-projection',
      title: tr('Площадь проекции сечения'),
      lines: [
        `X_1,\\ldots,X_${n}:\\quad ${labels.map(({ tex }) => tex).join(',\\;')}`,
        `\\alpha\\cap Oz=\\left(0;0;\\frac{\\vec n\\cdot\\vec r_{X_1}}{n_z}\\right)=(0;0;${radToTex(axisHeight)})`,
        `t_i=1-\\frac{${variables[2]}_{X_i}}{h},\\quad ${sideForm}`,
        ...Array.from({ length: Math.ceil(n / 3) }, (_, row) =>
          shares
            .slice(row * 3, row * 3 + 3)
            .map((share, i) => `t_{${row * 3 + i + 1}}=${radToTex(share)}`)
            .join(',\\quad '),
        ),
        `r=${radiusFormula}=${radius},\\quad \\theta=${360 / n}^{\\circ}`,
        `S_{xy}=\\frac{r^2\\sin\\theta}{2}\\sum_{i=1}^{${n}} t_it_{i+1}=${radToTex(area)}`,
      ],
      note: tr(
        'На оси получаем высоту между 0 и h, поэтому центр основания {{0}} — внутри проекции. Проекция однозначна, так как n_z ≠ 0. Суммируем площади треугольников с лучами к Xᵢ′ и центральным углом θ. После tₙ снова берём t₁.',
        [displayName(name)],
      ),
      definedPoints: footNames,
      cues: [
        projectionPlane,
        { kind: 'polygon', points: projected, filled: false, color: 'result' },
        { kind: 'point', at: center, label: displayName(name), color: 'a' },
        ...projected.flatMap((to, index): Cue[] => [
          { kind: 'segment', from: center, to, color: 'a' },
          { kind: 'point', at: to, label: footNames[index], color: 'result' },
        ]),
        { kind: 'polygon', points: [center, projected[0], projected[1]], filled: true, color: 'b' },
      ],
      view: lookAcross({ ...V3_ZERO, z: RAD_ONE }, tr('на плоскость {{0}}', ['(Oxy)']), center, {
        full: tr('проекция сечения на {{0}}', ['(Oxy)']),
        short: '(Oxy)',
      }),
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [
        `\\cos\\varphi=\\frac{|n_z|}{|\\vec n|}=\\frac{${radToTex(weight)}}{${radToTex(length)}}`,
        `S=\\frac{S_{xy}}{\\cos\\varphi}=${radToTex(area)}\\cdot\\frac{${radToTex(length)}}{${radToTex(weight)}}=${radToTex(recovered)}`,
      ],
      note: tr(
        'Угол между плоскостями равен меньшему углу между прямыми их нормалей. При ортогональном проектировании площадь умножается на косинус этого угла.',
      ),
      cues: [
        section,
        projectionPlane,
        { kind: 'polygon', points: projected, filled: false, color: 'a' },
        { kind: 'plane', plane: { point: polygon[0], normal }, outline: [...polygon], color: 'aux' },
      ],
    },
  ];
}

/** The cyclic base plus the rays to the single apex exhaust a pyramid's hull edges. */
function pyramidCrossingExplanation(
  input: SolveInput,
  vertices: readonly Pt[],
  crossings: readonly [Pt, Pt][],
  signOf: (point: Pt) => Rad,
  scalar: string,
): { lines: string[]; note: string; baseCue: Cue; apex: Pt } | null {
  const faces = input.faces;
  if (!faces || faces.length !== vertices.length || vertices.length < 5 || vertices.length > 7) return null;
  const base = faces.find((face) => face.length === vertices.length - 1);
  if (!base) return null;
  const ring = base.flatMap((at) => vertices.find(({ position }) => vEq(at, position)) ?? []);
  const apex = vertices.find((vertex) => !ring.includes(vertex));
  if (
    !apex ||
    ring.length !== base.length ||
    faces.some((face) => face !== base && (face.length !== 3 || !face.some((point) => vEq(point, apex.position)))) ||
    crossings.some(([from, to]) => from.id !== apex.id && to.id !== apex.id)
  )
    return null;
  const signs = ring.map((point) => ({ '-1': '-', 0: '0', 1: '+' })[radSign(signOf(point))]);
  return {
    lines: [
      `\\operatorname{sgn}${scalar}(${ring.map(({ name }) => escapeName(name)).join(',')})=(${signs.join(',')})`,
      `${scalar}(${escapeName(apex.name)})${radSign(signOf(apex)) > 0 ? '>0' : '<0'}`,
    ],
    note: tr(
      'В порядке обхода основания нет соседних противоположных знаков. Остальные рёбра идут из вершины: только на перечисленных боковых рёбрах знаки противоположны. Вершины сечения могут находиться только на рёбрах многогранника или совпадать с его вершинами.',
    ),
    baseCue: { kind: 'polygon', points: [...base], color: 'aux', filled: false },
    apex,
  };
}

/** Vertex coordinates on the three axes give the octahedron's entire edge inventory. */
function axisOctahedronStep(input: SolveInput, vertices: readonly Pt[], prefix: string): SolutionStep | null {
  const faces = input.faces;
  if (input.scene?.template || vertices.length !== 6 || faces?.length !== 8) return null;
  const axes = ['x', 'y', 'z'] as const;
  const pairs = axes.map((axis) =>
    vertices.filter(({ position }) => !radIsZero(position[axis]) && axes.every((other) => other === axis || radIsZero(position[other]))),
  );
  if (pairs.some((pair, index) => pair.length !== 2 || radSign(pair[0].position[axes[index]]) === radSign(pair[1].position[axes[index]])))
    return null;
  const triangles = pairs[0].flatMap((p) => pairs[1].flatMap((q) => pairs[2].map((r) => [p, q, r])));
  const hasTriangle = (triangle: readonly Pt[]) =>
    faces.some((face) => face.length === 3 && triangle.every(({ position }) => face.some((point) => vEq(point, position))));
  if (!triangles.every(hasTriangle)) return null;
  const [x, y, z] = coordinateSymbols(input.scale);
  return {
    id: `${prefix}section-axis-hull`,
    title: tr('Грани по координатам вершин'),
    lines: [
      ...pairs.map((pair, index) => `${pair.map(({ name }) => escapeName(name)).join(',\\;')}\\in O${axes[index]}`),
      `\\dfrac{${x}}{${x}_P}+\\dfrac{${y}}{${y}_Q}+\\dfrac{${z}}{${z}_R}=1`,
      'V-E+F=2,\\quad 3F\\leq 2E\\quad\\Longrightarrow\\quad F\\leq 2V-4=8',
    ],
    note: tr(
      'Выбираем по одной вершине P, Q, R на осях Ox, Oy, Oz. Левая часть уравнения равна 1 в выбранных вершинах и отрицательна в остальных. Поэтому каждая из восьми троек задаёт грань. По формуле Эйлера и подсчёту сторон граней их не больше восьми. Стороны этих треугольников — все рёбра многогранника.',
    ),
    cues: [
      { kind: 'coordinate-frame', color: 'aux' },
      ...pairs.flatMap((pair, index) =>
        pair.map(({ position, name }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: index === 2 ? 'b' : 'a' })),
      ),
    ],
  };
}

/** A bounded custom hull can establish its complete edge inventory by its supporting faces. */
function sectionSupportingFacesStep(input: SolveInput, vertices: Pt[], prefix: string): SolutionStep | null {
  const faces = input.faces ?? [];
  if (!faces.length || faces.length > STEP_ROW_LIMIT || (input.scene?.template && figureFollowsTemplate(input.scene))) return null;
  const namedFaces = readFaces({ ...input, allPoints: vertices }, faces, '');
  if (!namedFaces.ok) return null;
  const positions = vertices.map(({ position }) => position);
  const variables = coordinateSymbols(input.scale);
  const lines: string[] = [];
  for (const face of namedFaces.faces) {
    const inequality = supportingPlaneInequality(face.vertices, positions, variables);
    if (inequality === null) return null;
    lines.push(`${face.name.tex}:\\quad ${inequality}`);
  }
  if (physicalRows(lines) > STEP_ROW_LIMIT) return null;
  return {
    id: `${prefix}section-supporting-faces`,
    title: tr('Опорные плоскости граней'),
    lines,
    note: tr(
      'У вершин каждой грани выполняется равенство, у остальных — строгое неравенство. Каждое ребро принадлежит двум указанным граням, поэтому они замыкают всю поверхность.',
    ),
    cues: namedFaces.faces.map((face, index): Cue => ({
      kind: 'polygon',
      points: [...face.vertices],
      filled: false,
      color: index % 2 === 0 ? 'a' : 'b',
      label: face.name.display,
    })),
  };
}

export function sectionCoordinateSteps(
  input: SolveInput,
  plane: Plane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  options: {
    idPrefix?: string;
    planeSymbol?: string;
    faceSection?: boolean;
    given?: GivenPlane | string;
    showSupportingFaces?: boolean;
  } = {},
): SolutionStep[] {
  const vertices = sectionCoordinatePoints(input);
  const at = (position: V3) => vertices.find((point) => vEq(point.position, position))!;
  const prefix = options.idPrefix ?? '';
  const planeSymbol = options.planeSymbol ?? '\\alpha';
  const scalar = planeSymbol === '\\alpha' ? 'f' : 'g';
  const normal = simplifyDirection(plane.normal).vector;
  const signs = new Map(vertices.map((point) => [point.id, vDot(normal, vSub(point.position, plane.point))]));
  const sign = (point: Pt) => signs.get(point.id)!;
  const pointCues: Cue[] = vertices.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
  const given = options.given ?? planeOfSlot(input, 'plane');
  const hull =
    axisOctahedronStep(input, vertices, prefix) ??
    (options.showSupportingFaces && !options.faceSection ? sectionSupportingFacesStep(input, vertices, prefix) : null);
  const steps: SolutionStep[] = hull ? [hull] : [];
  const symbols = coordinateSymbols(input.scale);
  const scalarGroups: { value: ReturnType<typeof sign>; points: Pt[] }[] = [];
  for (const point of vertices) {
    const value = sign(point);
    const group = scalarGroups.find((group) => radEq(group.value, value));
    if (group) group.points.push(point);
    else scalarGroups.push({ value, points: [point] });
  }
  const signRows: string[] = [];
  for (const group of scalarGroups)
    for (let index = 0; index < group.points.length; index += 3) {
      signRows.push(
        `${group.points
          .slice(index, index + 3)
          .map((point) => `${scalar}(${escapeName(point.name)})`)
          .join('=')}=${radToTex(group.value)}`,
      );
    }
  steps.push({
    id: `${prefix}section-signs`,
    title: tr('Положение вершин относительно плоскости'),
    lines: [
      planeFunctionTex(`${scalar}(${symbols.join(';')})`, vecToTex(normal), `\\cdot((${symbols.join(';')})-${vecToTex(plane.point)})`),
      ...signRows,
    ],
    note: tr(
      'Подставляем координаты вершин в уравнение плоскости. Нулевое значение означает принадлежность плоскости; ребро с разными знаками на концах пересекает её внутри отрезка. При двух нулях всё ребро лежит в плоскости.',
    ),
    cues: pointCues,
  });
  const edges: [Pt, Pt][] = [];
  for (const face of input.faces ?? [])
    for (let index = 0; index < face.length; index += 1) {
      const a = at(face[index]),
        b = at(face[(index + 1) % face.length]);
      if (!edges.some(([c, d]) => (c.id === a.id && d.id === b.id) || (c.id === b.id && d.id === a.id))) edges.push([a, b]);
    }
  const crossings = edges.filter(([a, b]) => radSign(sign(a)) * radSign(sign(b)) < 0);
  const onPlane = vertices.filter((point) => radIsZero(sign(point)));
  // A section that is a face needs no list of what lies in the plane: the zeros above are its corners, and the next step names the face.
  if (onPlane.length && !options.faceSection) {
    const contained = edges.filter(([a, b]) => radIsZero(sign(a)) && radIsZero(sign(b)));
    steps.push({
      id: `${prefix}section-on-plane`,
      title: tr('Вершины и рёбра в плоскости'),
      lines: [
        ...Array.from(
          { length: Math.ceil(onPlane.length / 3) },
          (_, index) =>
            `${onPlane
              .slice(index * 3, index * 3 + 3)
              .map((point) => escapeName(point.name))
              .join(',\\;')}\\in${planeSymbol}`,
        ),
        ...Array.from(
          { length: Math.ceil(contained.length / 3) },
          (_, index) =>
            `${contained
              .slice(index * 3, index * 3 + 3)
              .map(([a, b]) => `${escapeName(a.name)}${escapeName(b.name)}`)
              .join(',\\;')}\\subset${planeSymbol}`,
        ),
      ],
      note: !crossings.length
        ? tr(
            'Ни одно ребро не имеет противоположных знаков на концах. Поэтому на рёбрах нет новых точек пересечения: вершины сечения — перечисленные вершины с нулевыми значениями.',
          )
        : contained.length
          ? tr(
              'Вершины, при подстановке которых получается нуль, уже принадлежат сечению. Если оба конца ребра лежат в плоскости, всё ребро входит в пересечение; его концы учитываем по одному разу.',
            )
          : tr('Нулевые значения отмечают вершины, уже лежащие в секущей плоскости.'),
      cues: [
        ...onPlane.map((point) => ({
          kind: 'point' as const,
          at: point.position,
          label: displayName(point.name),
          color: 'result' as const,
        })),
        ...contained.map(([a, b]) => ({ kind: 'segment' as const, from: a.position, to: b.position, color: 'result' as const })),
      ],
    });
  }
  const pyramid = crossings.length ? pyramidCrossingExplanation(input, vertices, crossings, sign, scalar) : null;
  const crossingCues = crossings.map(([a, b]): Cue => ({
    kind: 'segment',
    from: a.position,
    to: b.position,
    color: 'a',
    label: displayName(a.name) + displayName(b.name),
  }));
  const crossingNames = crossings.map(([a, b]) => `${escapeName(a.name)}${escapeName(b.name)}`);
  const crossingRows = Array.from({ length: Math.ceil(crossingNames.length / 3) }, (_, index) =>
    crossingNames.slice(index * 3, index * 3 + 3).join(',\\;'),
  );
  for (let offset = 0; offset < crossingRows.length; offset += STEP_ROW_LIMIT - 2) {
    const first = offset === 0;
    steps.push({
      id: `${prefix}section-intersection-rule${first ? '' : `-${offset}`}`,
      title: first ? tr('Пересечение ребра с плоскостью') : tr('Рёбра с противоположными знаками на концах'),
      lines: [
        ...(first && pyramid ? pyramid.lines : []),
        ...crossingRows.slice(offset, offset + STEP_ROW_LIMIT - 2),
        ...(first
          ? [
              '\\vec r(t)=\\vec a+t(\\vec b-\\vec a),\\qquad 0\\le t\\le1',
              `${scalar}(\\vec r(t))=${scalar}(\\vec a)+t(${scalar}(\\vec b)-${scalar}(\\vec a))=0`,
            ]
          : []),
      ],
      note: first
        ? (pyramid?.note ??
          tr(
            'Проверяем все рёбра многогранника и перечисляем те, у которых знаки на концах противоположны. На каждом таком ребре параметр t точки пересечения находим из линейного уравнения.',
          ))
        : tr('На каждом из этих рёбер значения на концах имеют противоположные знаки, поэтому плоскость пересекает ребро внутри отрезка.'),
      cues: [
        ...(first && pyramid ? [pyramid.baseCue] : []),
        ...pointCues,
        ...crossingCues.slice(offset * 3, (offset + STEP_ROW_LIMIT - 2) * 3),
      ],
    });
  }
  const settled = [...onPlane.map((point) => point.position)];
  const provided: { index: number; edge: [Pt, Pt] }[] = [];
  const edgeParameters: { first: Rad; second: Rad; value: Rad }[] = [];
  // The corners are found in the order of the polygon, so that P₁ is met before P₂ whatever the order of the edges.
  const meetings: { index: number; a: Pt; b: Pt; sa: Rad; sb: Rad; t: Rad; step: SolutionStep }[] = [];
  for (const edge of crossings) {
    const [a, b] = pyramid && edge[1] === pyramid.apex ? [edge[1], edge[0]] : edge;
    const sa = sign(a),
      sb = sign(b);
    const known = edgeParameters.find(
      (entry) => (radEq(entry.first, sa) && radEq(entry.second, sb)) || (radEq(entry.first, sb) && radEq(entry.second, sa)),
    );
    const t = known ? (radEq(known.first, sa) ? known.value : radSub(RAD_ONE, known.value)) : radDiv(radNeg(sa), radSub(sb, sa));
    if (!t || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) continue;
    if (!known) edgeParameters.push({ first: sa, second: sb, value: t });
    const meeting = { t, point: vAdd(a.position, vScale(vSub(b.position, a.position), t)) };
    if (settled.some((point) => vEq(point, meeting.point))) continue;
    const index = polygon.findIndex((point) => vEq(point, meeting.point));
    if (index < 0) continue;
    settled.push(meeting.point);
    const name = labels[index];
    if (
      typeof given !== 'string' &&
      given.through.some((point) => vEq(point.position, meeting.point) && displayName(point.name) === name.display)
    ) {
      provided.push({ index, edge: [a, b] });
      continue;
    }
    const pair = `${escapeName(a.name)}${escapeName(b.name)}`;
    const slope = radSub(sb, sa);
    const ids = [a.id, b.id].sort().join('-');
    meetings.push({
      index,
      a,
      b,
      sa,
      sb,
      t: meeting.t,
      step: {
        id: `${prefix}section-edge-${ids}`,
        title: tr('Пересечение с ребром {{0}}', [`${displayName(a.name)}${displayName(b.name)}`]),
        lines: [
          `${name.tex}=${escapeName(a.name)}+t\\,\\overrightarrow{${pair}}`,
          `${radToTex(sa)}+t\\cdot${valueInContextTex(slope, 'factor')}=0`,
          `t=${quotientSubstitutionTex([{ tex: radToTex(radNeg(sa)) }], [radToTex(slope)])}=${radToTex(meeting.t)}`,
          '0<t<1',
          ...(['x', 'y', 'z'] as const).flatMap((axis, index) =>
            radEq(a.position[axis], b.position[axis])
              ? []
              : [
                  `${symbols[index]}_{${name.tex}}=${radToTex(a.position[axis])}+${valueInContextTex(meeting.t, 'factor')}\\cdot${valueInContextTex(vSub(b.position, a.position)[axis], 'factor')}=${radToTex(meeting.point[axis])}`,
                ],
          ),
          `${name.tex}=${vecToTex(meeting.point)}`,
        ],
        note: tr(
          'Подстановка даёт параметр между 0 и 1: точка лежит на самом ребре. Вычисляем меняющиеся координаты; остальные совпадают с координатами обоих концов.',
        ),
        cues: [
          { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
          { kind: 'point', at: meeting.point, label: name.display, color: 'result' },
        ],
      },
    });
  }
  const parameters: typeof meetings = [];
  steps.push(
    ...meetings
      .sort((x, y) => x.index - y.index)
      .map((meeting) => {
        if (pyramid && radEq(meeting.sa, radNeg(meeting.sb))) {
          const first = escapeName(meeting.a.name);
          const second = escapeName(meeting.b.name);
          return {
            ...meeting.step,
            lines: [
              `${scalar}(${first})+${scalar}(${second})=0`,
              `${labels[meeting.index].tex}=\\frac{${first}+${second}}2=${vecToTex(polygon[meeting.index])}`,
            ],
            note: tr(
              'На середине ребра значение линейной функции равно среднему значений на концах. Оно равно нулю, значит середина — единственная точка пересечения этого ребра.',
            ),
          };
        }
        const previous = parameters.find(
          (p) => (radEq(p.sa, meeting.sa) && radEq(p.sb, meeting.sb)) || (radEq(p.sa, meeting.sb) && radEq(p.sb, meeting.sa)),
        );
        const parameter = (p: typeof meeting) => `t_{${escapeName(p.a.name)}${escapeName(p.b.name)}}`;
        const ownParameter = parameter(meeting);
        const placement = `${labels[meeting.index].tex}=${escapeName(meeting.a.name)}+${ownParameter}\\,\\overrightarrow{${escapeName(meeting.a.name)}${escapeName(meeting.b.name)}}`;
        const anchor =
          pyramid && meeting.a === pyramid.apex && typeof given !== 'string'
            ? given.through.flatMap((point) => {
                const division = divisionFrom(input, point, pyramid.apex.id);
                const end = vertices.find(({ id }) => id === division?.to);
                return division && end && radEq(sign(end), meeting.sb) && radEq(division.t, meeting.t) ? [{ point, end }] : [];
              })[0]
            : undefined;
        if (anchor) {
          const a = escapeName(meeting.a.name);
          return {
            ...meeting.step,
            lines: [
              `${scalar}(${escapeName(meeting.b.name)})=${scalar}(${escapeName(anchor.end.name)})`,
              `${ownParameter}=\\frac{${a}${escapeName(anchor.point.name)}}{${a}${escapeName(anchor.end.name)}}=${radToTex(meeting.t)}`,
              `${placement}=${vecToTex(polygon[meeting.index])}`,
            ],
            note: tr(
              'На обоих рёбрах отсчитываем долю от вершины. На другом конце значения функции совпадают, поэтому доля пересечения та же, что у заданной точки.',
            ),
          };
        }
        if (!previous) {
          parameters.push(meeting);
          const slope = radSub(meeting.sb, meeting.sa);
          return {
            ...meeting.step,
            lines: [
              placement,
              `${radToTex(meeting.sa)}+${ownParameter}\\cdot${valueInContextTex(slope, 'factor')}=0`,
              `${ownParameter}=${quotientSubstitutionTex([{ tex: radToTex(radNeg(meeting.sa)) }], [radToTex(slope)])}=${radToTex(meeting.t)}`,
              `0<${ownParameter}<1`,
              ...meeting.step.lines.slice(4),
            ],
          };
        }
        const same = radEq(previous.sa, meeting.sa) && radEq(previous.sb, meeting.sb);
        return {
          ...meeting.step,
          lines: [
            placement,
            `${scalar}(${escapeName(meeting.a.name)})=${scalar}(${escapeName((same ? previous.a : previous.b).name)}),\\quad ${scalar}(${escapeName(meeting.b.name)})=${scalar}(${escapeName((same ? previous.b : previous.a).name)})`,
            `${ownParameter}=${same ? '' : '1-'}${parameter(previous)}=${radToTex(meeting.t)}`,
            ...meeting.step.lines.slice(4),
          ],
          note: tr(
            'Значения линейной функции на концах совпадают с уже рассмотренной парой, поэтому повторять решение уравнения не нужно. При обратном порядке концов параметр заменяем на 1 − t. Подставляем параметр в координаты нового ребра.',
          ),
        };
      }),
  );
  if (provided.length)
    steps.push({
      id: `${prefix}section-given-corners`,
      title: tr('Заданные вершины сечения'),
      lines: provided.map(
        ({ index, edge: [a, b] }) =>
          `${labels[index].tex}\\in ${escapeName(a.name)}${escapeName(b.name)},\\qquad ${labels[index].tex}\\in${planeSymbol}`,
      ),
      note: tr(
        'Координаты этих точек уже получены из их определений, а секущая плоскость проходит через них по условию. На каждом указанном ребре это единственная точка пересечения.',
      ),
      cues: provided.flatMap(({ index, edge: [a, b] }): Cue[] => [
        { kind: 'point', at: polygon[index], label: labels[index].display, color: 'result' },
        { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
      ]),
    });
  return steps;
}

/** Where on the boundary of the figure a corner of the section stands: a point already named, or inside an edge. */
interface Corner {
  known: Pt | undefined;
  edge?: [Pt, Pt];
}

/** The point of the scene or the figure at a position, for the coordinates a step writes. */
function pointAtPosition(input: SolveInput): (position: V3) => Pt | undefined {
  const vertices = sectionCoordinatePoints(input);
  return (position) =>
    (input.allPoints ?? []).find((point) => vEq(point.position, position)) ?? vertices.find((point) => vEq(point.position, position));
}

/** The corners of the polygon as the figure and the scene know them; null when a corner lies on no edge (never for a true section). */
function cornersOf(input: SolveInput, polygon: readonly V3[]): Corner[] | null {
  const pointAt = pointAtPosition(input);
  const edges = (input.faces ?? []).flatMap((face) => face.map((from, index) => ({ from, to: face[(index + 1) % face.length] })));
  const corners: Corner[] = [];
  for (const position of polygon) {
    const known = pointAt(position);
    if (known) {
      corners.push({ known });
      continue;
    }
    const edge = edges.find(
      ({ from, to }) =>
        !vEq(from, to) &&
        vIsZero(vCross(vSub(position, from), vSub(to, from))) &&
        radSign(vDot(vSub(position, from), vSub(to, from))) > 0 &&
        radSign(vDot(vSub(position, to), vSub(from, to))) > 0,
    );
    const ends = edge && [pointAt(edge.from), pointAt(edge.to)];
    if (!ends || !ends[0] || !ends[1]) return null;
    corners.push({ known: undefined, edge: [ends[0], ends[1]] });
  }
  return corners;
}

/** A corner the construction placed on its edge by similarity: its index in the polygon, the edge's ends and the share `edge[0]corner / edge[0]edge[1]`. */
export interface DerivedCorner {
  index: number;
  edge: [Pt, Pt];
  t: Rad;
}

/**
 * Adjacent coordinate steps and the area of the section are one step as far as they fit the nine rows and the note of a
 * step: the trace method spends its steps on the metric part only, like the coordinate argument. A step keeps the id of
 * the area it ends with, else the id of its first part.
 */
export function foldMetricSteps(steps: readonly SolutionStep[]): SolutionStep[] {
  const foldable = (step: SolutionStep) => /(^|-)coordinate-[a-z-]+$|^section-area(-vector)?$/.test(step.id);
  const rowsOf = (group: readonly SolutionStep[]) => physicalRows(group.flatMap((step) => step.lines));
  const noteOf = (group: readonly SolutionStep[]) =>
    group
      .map((step) => step.note)
      .filter(Boolean)
      .join(' ');
  const named = (cue: Cue) => (cue.kind === 'point' ? (cue.label ?? '') : null);
  const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  const merged = (group: readonly SolutionStep[]): SolutionStep => {
    if (group.length === 1) return group[0];
    const first = group[0];
    const last = group[group.length - 1];
    const cues = group
      .flatMap((step) => step.cues)
      .filter((cue, at, all) => named(cue) === null || all.findIndex((other) => named(other) === named(cue)) === at);
    return {
      ...first,
      id: last.id.startsWith('section-area') ? last.id : first.id,
      title: tr('{{0}} и {{1}}', [first.title, lowerFirst(last.title)]),
      lines: group.flatMap((step) => step.lines),
      note: noteOf(group),
      cues,
    };
  };
  const out: SolutionStep[] = [];
  let group: SolutionStep[] = [];
  const flush = () => {
    if (group.length > 0) out.push(merged(group));
    group = [];
  };
  for (const step of steps) {
    const joined = [...group, step];
    if (group.length > 0 && foldable(step) && rowsOf(joined) <= STEP_ROW_LIMIT && noteOf(joined).length <= NOTE_BUDGET) group = joined;
    else {
      flush();
      group = [step];
    }
    if (!foldable(step)) flush();
  }
  flush();
  return out;
}

/** Lift a horizontal trace using the known point of the section at a different height. */
function traceSliceEquation(input: SolveInput, given: GivenPlane, polygon: readonly V3[], route: ConstructionRoute) {
  if (given.form !== 'parallel-line') return null;
  const [reference] = given.lines;
  const [p, q] = given.through;
  const [low, high] = radIsZero(p.position.z) ? [p, q] : [q, p];
  if (!radIsZero(low.position.z) || radIsZero(high.position.z)) return null;
  const direction = vSub(reference[1].position, reference[0].position);
  // The horizontal trace has a particularly simple invariant for either diagonal of an axis-aligned square.
  if (!radIsZero(direction.z) || radIsZero(direction.x) || !radEq(radAbs(direction.x), radAbs(direction.y))) return null;
  const sign = radEq(direction.x, direction.y) ? radNeg(RAD_ONE) : RAD_ONE;
  const carrier = route.built.find(
    ({ how, stepId }) =>
      stepId &&
      how.kind === 'parallel' &&
      how.carrier.kind === 'face' &&
      vEq(how.through.position, low.position) &&
      how.carrier.points.every(({ position }) => radIsZero(position.z)) &&
      vParallel(vSub(how.along[1].position, how.along[0].position), direction),
  );
  if (!carrier?.stepId) return null;
  const g = (at: V3) => radAdd(at.x, radMul(sign, at.y));
  const level = g(low.position);
  const elevated = g(high.position);
  const slope = radDiv(radSub(level, elevated), high.position.z);
  if (!slope) return null;
  const normal = { x: RAD_ONE, y: sign, z: slope };
  if (!polygon.every((at) => radIsZero(vDot(normal, vSub(at, low.position))))) return null;
  const [x, y, z] = coordinateSymbols(input.scale);
  const highName = escapeName(high.name);
  const lowName = escapeName(low.name);
  const form = `${x}${radSign(sign) > 0 ? '+' : '-'}${y}`;
  const negativeLevel = radNeg(level);
  const term = (coefficient: Rad, variable = '') => {
    const prefix = radSign(coefficient) > 0 ? '+' : radSign(coefficient) < 0 ? '-' : '';
    const magnitude = radAbs(coefficient);
    const formatted = variable && radEq(magnitude, RAD_ONE) ? '' : valueInContextTex(magnitude, 'factor');
    return prefix && `${prefix}${formatted}${variable}`;
  };
  const step: SolutionStep = {
    id: 'cutting-plane',
    title: tr('Уравнение плоскости по следу'),
    lines: [
      `${vectorTex(...reference)}=${vecToTex(direction)},\\quad g(${x};${y})=${form}`,
      `g(${lowName})=${radToTex(level)},\\quad g(${highName})=${radToTex(elevated)}`,
      `\\alpha:\\quad g(${x};${y})+c${z}=${radToTex(level)}`,
      `c=\\dfrac{g(${lowName})-g(${highName})}{${z}_{${highName}}}=${radToTex(slope)}`,
      `f(${x};${y};${z})=${form}${term(slope, z)}${term(negativeLevel)},\\quad \\alpha:\\ f=0`,
    ],
    note: tr(
      'На горизонтальном следе величина g постоянна: её приращение вдоль указанного направления равно нулю. Параллельные этому следу прямые плоскости сохраняют g и высоту, поэтому уравнение имеет вид g + cz = const. Подставляем точку вне горизонтальной плоскости и находим коэффициент при вертикальной координате.',
    ),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'aux' },
      {
        kind: 'vector',
        from: reference[0].position,
        to: reference[1].position,
        label: reference.map(({ name }) => displayName(name)).join(''),
        color: 'b',
      },
      ...[low, high].map(({ position, name }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'result' })),
    ],
    dependsOn: [carrier.stepId],
  };
  if (physicalRows(step.lines) > STEP_ROW_LIMIT) return null;
  return { points: [...given.through, ...reference], normal, steps: [step] };
}

/**
 * The coordinates a trace construction needs once it has found the section, and no more.
 *
 * The construction has already said which corners are given points or vertices of the figure
 * and which lie inside an edge, and its similarity has said where on its edge each of those lies
 * (`derived`). The metric part (an area, the sides of a kind) needs their coordinates and nothing
 * else of the coordinate argument: the frame and the points the polygon is built from, then one
 * step that writes each derived corner as `X = U + t·UV` from its share. The signs of the other
 * vertices, the edges lying in the plane and the crossings that miss the polygon are not repeated:
 * the traces have settled which points are corners, and presenting that arithmetic again would be
 * a second construction under the first one's name (D-091).
 *
 * The cutting plane is written, and a corner read off it, only for a corner inside an edge that
 * no similarity reached (it is not in `derived`): that vertex alone is found by substituting the
 * edge into the plane equation (owner's decision, Oct 2026). A plane that is a face needs no plane
 * equation at all, since its corners are vertices.
 *
 * Null when a corner lies on no edge or its position on the edge is not what the construction
 * found: the caller refuses (D-069).
 */
export function traceCoordinateSteps(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  options: { idPrefix?: string; derived?: readonly DerivedCorner[]; additionalPoints?: readonly Pt[]; route?: ConstructionRoute } = {},
): SolutionStep[] | null {
  const prefix = options.idPrefix ?? 'traces-';
  const derived = options.derived ?? [];
  const corners = cornersOf(input, polygon);
  if (!corners) return null;
  const found = corners.flatMap((corner, index) =>
    corner.edge && !derived.some((entry) => entry.index === index) ? [{ index, edge: corner.edge }] : [],
  );
  const sliced = found.length > 0 && found.length <= 2 && options.route ? traceSliceEquation(input, given, polygon, options.route) : null;
  const cutting =
    found.length > 0
      ? (sliced ??
        cuttingPlaneStep(given, input.scale, [...polygon], {
          id: 'cutting-plane',
          title: tr('Секущая плоскость'),
          pointsNote: tr('Плоскость сечения задаём уравнением — по нему находим вершины сечения на рёбрах.'),
        }))
      : null;
  if (found.length > 0 && !cutting) return null;
  const needed: Pt[] = [];
  for (const point of [
    ...corners.flatMap((corner) => (corner.known ? [corner.known] : [])),
    ...derived.flatMap(({ edge }) => edge),
    ...found.flatMap(({ edge }) => edge),
    ...(cutting?.points ?? []),
    ...(options.additionalPoints ?? []),
  ]) {
    if (!needed.some((other) => other.id === point.id)) needed.push(point);
  }
  const givenCorners = !cutting ? traceGivenDivisionCoordinates(input, needed, corners, prefix) : null;
  const steps: SolutionStep[] = coordinateSteps(input, givenCorners?.needed ?? needed).map((step) => ({
    ...step,
    id: `${prefix}${step.id}`,
  }));
  if (givenCorners) steps.push(givenCorners.step);
  if (derived.length > 0) {
    const placed = ratioCornerStep(input, polygon, labels, derived, prefix);
    if (!placed) return null;
    steps.push(placed);
  }
  if (!cutting) return steps;
  steps.push(...cutting.steps.map((step) => ({ ...step, id: `${prefix}${step.id}` })));

  const normal = cutting.normal;
  const origin = given.plane.point;
  const f = (point: Pt) => vDot(normal, vSub(point.position, origin));
  const symbols = coordinateSymbols(input.scale);
  const lines = sliced
    ? []
    : [planeFunctionTex(`f(${symbols.join(';')})`, vecToTex(normal), `\\cdot((${symbols.join(';')})-${vecToTex(origin)})`)];
  const cues: Cue[] = [];
  for (const {
    index,
    edge: [a, b],
  } of found) {
    const fa = f(a),
      fb = f(b);
    const slope = radSub(fb, fa);
    const t = radDiv(radNeg(fa), slope);
    if (t === null || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) return null;
    const at = vAdd(a.position, vScale(vSub(b.position, a.position), t));
    if (!vEq(at, polygon[index])) return null;
    const pair = `${escapeName(a.name)}${escapeName(b.name)}`;
    lines.push(
      `${labels[index].tex}=${escapeName(a.name)}+t\\,\\overrightarrow{${pair}}`,
      `f(${escapeName(a.name)})=${radToTex(fa)},\\quad f(${escapeName(b.name)})=${radToTex(fb)}`,
      ...(sliced ? [] : [`${radToTex(fa)}+t\\cdot${valueInContextTex(slope, 'factor')}=0`]),
      `t=${quotientSubstitutionTex([{ tex: radToTex(radNeg(fa)) }], [radToTex(slope)])}=${radToTex(t)},\\quad 0<t<1`,
      `${labels[index].tex}=${vecToTex(at)}`,
    );
    cues.push(
      { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
      { kind: 'point', at, label: labels[index].display, color: 'result' },
    );
  }
  if (sliced && physicalRows(lines) > STEP_ROW_LIMIT)
    return traceCoordinateSteps(input, given, polygon, labels, { ...options, route: undefined });
  const edgeNames = found.map(({ edge: [a, b] }) => `${displayName(a.name)}${displayName(b.name)}`);
  steps.push({
    id: `${prefix}section-corners`,
    title: found.length === 1 ? tr('Пересечение с ребром {{0}}', [edgeNames[0]]) : tr('Вершины сечения на рёбрах'),
    lines,
    ...(sliced ? { dependsOn: [`${prefix}cutting-plane`] } : {}),
    note: sliced
      ? tr(
          'Рёбра уже найдены построением. Подставляем точку ребра в f = 0. Так как f линейна вдоль ребра, доля t равна −f в начале, делённому на разность значений на конце и в начале.',
        )
      : found.length === 1
        ? tr(
            'Найденная вершина лежит на ребре и в плоскости α. Подставляем {{0}} = {{1}} + t·({{2}} − {{1}}) в f({{0}}) = 0 и получаем линейное уравнение для t; значение 0 < t < 1 подтверждает, что точка лежит на самом ребре, а по t находим её координаты.',
            [labels[found[0].index].display, displayName(found[0].edge[0].name), displayName(found[0].edge[1].name)],
          )
        : tr(
            'Каждая найденная вершина лежит на ребре и в плоскости α. Подставляем, например, {{0}} = {{1}} + t·({{2}} − {{1}}) в f({{0}}) = 0 и получаем линейное уравнение для t; значение 0 < t < 1 подтверждает, что точка лежит на самом ребре, а по t находим её координаты. Остальные вершины находим так же.',
            [labels[found[0].index].display, displayName(found[0].edge[0].name), displayName(found[0].edge[1].name)],
          ),
    cues,
  });
  return steps;
}

/** Read independent authored edge divisions together, reusing the frame coordinates of their endpoints. */
function traceGivenDivisionCoordinates(input: SolveInput, needed: readonly Pt[], corners: readonly Corner[], prefix: string) {
  const native = new Map(sectionCoordinatePoints(input).map((point) => [point.id, point]));
  const definitions = new Map(input.scene?.points.map((point) => [point.id, point.def]));
  const selected = new Set<string>();
  const parents = new Map<string, Pt>();
  const lines: string[] = [];
  for (const { known: point } of corners) {
    if (!point || native.has(point.id)) continue;
    const def = definitions.get(point.id);
    if (def?.kind !== 'ratio' && def?.kind !== 'midpoint') continue;
    const a = native.get(def.a),
      b = native.get(def.b);
    const division = divisionParameterReading(def);
    if (!a || !b || !division || !vEq(vAdd(a.position, vScale(vSub(b.position, a.position), division.t)), point.position)) continue;
    selected.add(point.id);
    parents.set(a.id, a).set(b.id, b);
    const name = escapeName(point.name);
    if (def.kind === 'ratio') lines.push(division.row.replace(/^t=/, `t_{${name}}=`));
    lines.push(`${name}=${escapeName(a.name)}+${radToTex(division.t)}\\,${vectorTex(a, b)}=${vecToTex(point.position)}`);
  }
  if (selected.size < 2 || needed.some(({ id }) => !native.has(id) && !selected.has(id)) || physicalRows(lines) > STEP_ROW_LIMIT)
    return null;
  return {
    needed: [...new Map([...needed.filter(({ id }) => !selected.has(id)).map((point) => [point.id, point] as const), ...parents]).values()],
    step: {
      id: `${prefix}given-divisions`,
      title: tr('Координаты заданных точек сечения'),
      lines,
      note: tr('Доля t отсчитывается от первого конца ребра. Для середины t = 1/2, а для деления в отношении m : n берём t = m/(m+n).'),
      cues: corners.flatMap(({ known }): Cue[] =>
        known && selected.has(known.id) ? [{ kind: 'point', at: known.position, label: displayName(known.name), color: 'result' }] : [],
      ),
    } satisfies SolutionStep,
  };
}

/**
 * The vertices of the section that the construction placed on edges by similarity, written as
 * points of the edge: `P = B + t·BB₁` with the share the ratio steps found. Null when a point so
 * written is not the corner the construction drew (D-069).
 */
function ratioCornerStep(
  input: SolveInput,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  derived: readonly DerivedCorner[],
  prefix: string,
): SolutionStep | null {
  const pointAt = pointAtPosition(input);
  const lines: string[] = [];
  const cues: Cue[] = [];
  for (const {
    index,
    edge: [a, b],
    t,
  } of derived) {
    const from = pointAt(a.position) ?? a,
      to = pointAt(b.position) ?? b;
    const at = vAdd(from.position, vScale(vSub(to.position, from.position), t));
    if (!vEq(at, polygon[index])) return null;
    lines.push(
      `${labels[index].tex}=${escapeName(from.name)}+${valueInContextTex(t, 'factor')}\\,\\overrightarrow{${escapeName(from.name)}${escapeName(to.name)}}=${vecToTex(at)}`,
    );
    cues.push(
      { kind: 'segment', from: from.position, to: to.position, color: 'aux' },
      { kind: 'point', at, label: labels[index].display, color: 'result' },
    );
  }
  const single = derived.length === 1;
  return {
    id: `${prefix}ratio-corners`,
    title: single ? tr('Вершина сечения из построения') : tr('Вершины сечения из построения'),
    lines,
    note: single
      ? tr('Вершину сечения на ребре берём из построения: отношение, в котором она делит ребро, найдено выше.')
      : tr('Вершины сечения на рёбрах берём из построения: отношения, в которых они делят рёбра, найдены выше.'),
    cues,
  };
}

/**
 * The area of a section polygon from the coordinates the steps before it printed, in the fewest
 * steps that keep each mathematical action apart: the vector whose length is twice the area,
 * and its length. A triangle is one step, since its vector is a single cross product; so is a
 * quadrilateral, whose two cross products fit on a line each.
 */
function quadrilateralAreaLines(names: readonly string[], polygon: readonly V3[]): string[] {
  const side = (corner: number) => vSub(polygon[corner], polygon[0]);
  const arrow = (corner: number) => `\\overrightarrow{${names[0]}${names[corner]}}`;
  const crosses = [1, 2].map((corner) => ({
    piece: `\\vec{u_{${corner}}}`,
    tex: `\\vec{u_{${corner}}}=${arrow(corner)}\\times ${arrow(corner + 1)}=${vecToTex(vCross(side(corner), side(corner + 1)))}`,
  }));
  const sum = polygonAreaVector(polygon);
  return [
    ...crosses.map(({ tex }) => tex),
    `\\vec{u}=${crosses.map(({ piece }) => piece).join('+')}=${vecToTex(sum)}`,
    ...areaFromVectorLines('u', 'S', sum).lines.slice(1),
  ];
}

/** The two diagonals of a strictly convex section cross inside it. One splits it into two triangles. */
function perpendicularDiagonalsAreaSteps(labels: readonly PolygonLabel[], polygon: readonly V3[]): SolutionStep[] | null {
  if (polygon.length !== 4) return null;
  const diagonals = (
    [
      [0, 2],
      [1, 3],
    ] as const
  ).map(([from, to], index) => ({
    from: polygon[from],
    to: polygon[to],
    direction: vSub(polygon[to], polygon[from]),
    name: labels[from].tex + labels[to].tex,
    label: labels[from].display + labels[to].display,
    symbol: `\\vec{d}_{${index + 1}}`,
  }));
  const [first, second] = diagonals;
  const dot = vDot(first.direction, second.direction);
  if (!radIsZero(dot)) return null;
  const crossing = crossLines(first.from, first.direction, second.from, second.direction);
  if (!crossing.ok || !insideConvex(polygon, vCross(first.direction, second.direction), crossing.at, { strict: true })) return null;

  const lengths = diagonals.map(({ direction }) => rootValue(vLenSq(direction)));
  const twiceAreaSquared = radMul(lengths[0].underRoot, lengths[1].underRoot);
  if (!radEq(twiceAreaSquared, vLenSq(polygonAreaVector(polygon)))) return null;
  const area = rootValue(radMulRat(twiceAreaSquared, rat(1n, 4n)));
  const cues: Cue[] = [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    { kind: 'segment', from: first.from, to: first.to, label: first.label, color: 'a' },
    { kind: 'segment', from: second.from, to: second.to, label: second.label, color: 'b' },
    { kind: 'angle', at: crossing.at, toward1: first.to, toward2: second.to, color: 'result' },
  ];
  const perpendicular = {
    id: 'section-area-diagonals',
    title: tr('Перпендикулярные диагонали сечения'),
    lines: [
      ...diagonals.map(({ name, symbol, direction }) => `${symbol}=\\overrightarrow{${name}}=${vecToTex(direction)}`),
      ...dotSubstitutionLines(`${first.symbol}\\cdot${second.symbol}`, first.direction, second.direction, dot, true),
    ],
    note: tr('Вычитаем координаты концов каждой диагонали. Скалярное произведение полученных векторов равно нулю.'),
    cues,
  } satisfies SolutionStep;
  const measurement = {
    id: 'section-area',
    title: tr('Площадь сечения'),
    lines: [
      ...lengths.map((length, index) => equalityChainTex([diagonals[index].name, `\\sqrt{${radToTex(length.underRoot)}}`, length.tex])),
      `S=\\frac12\\cdot ${first.name}\\cdot ${second.name}`,
      `S=\\frac12\\cdot ${productSubstitutionTex(lengths)}=${area.tex}`,
    ],
    note: tr(
      'Диагональ {{0}} делит выпуклое сечение на два треугольника. Части перпендикулярной диагонали {{1}} — их высоты к общему основанию. Сумма площадей равна половине произведения длин диагоналей.',
      [first.label, second.label],
    ),
    cues,
  } satisfies SolutionStep;
  const lines = [...perpendicular.lines, ...measurement.lines];
  const note = perpendicular.note + ' ' + measurement.note;
  return physicalRows(lines) <= STEP_ROW_LIMIT && note.length <= NOTE_BUDGET
    ? [{ ...measurement, lines, note }]
    : [perpendicular, measurement];
}

interface TrapezoidSimilarity {
  reference: [Pt, Pt];
  proofs: ConstructionRatios['similarities'];
}

/** A proof of each base as a share of the same reference line makes the other two corner coordinates redundant. */
function trapezoidBaseShares(polygon: readonly V3[], bases: readonly (readonly [number, number])[], source: TrapezoidSimilarity) {
  const same = ([a, b]: readonly [V3, V3], [c, d]: readonly [V3, V3]) => (vEq(a, c) && vEq(b, d)) || (vEq(a, d) && vEq(b, c));
  const [from, to] = source.reference;
  const direction = vSub(to.position, from.position);
  const shares = bases.map(([a, b]) => {
    const first = [polygon[a], polygon[b]] as const;
    const found = source.proofs.find(
      ({ first: smaller, second: larger }) => same(first, smaller) && same([from.position, to.position], larger),
    );
    if (!found) return null;
    const scaled = vScale(direction, found.k);
    return vEq(scaled, vSub(first[1], first[0])) || vEq(scaled, vSub(first[0], first[1])) ? radAbs(found.k) : null;
  });
  const [a, b] = shares;
  return a && b ? { direction, shares: [a, b] as const } : null;
}

/** The co-directed sum of the bases has their total length. Its cross product with a leg measures twice the trapezoid area. */
function trapezoidAreaStep(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  source?: TrapezoidSimilarity,
): {
  step: SolutionStep;
  coordinateCorners?: readonly [number, number];
} | null {
  if (polygon.length !== 4) return null;
  const { parallelSides, rightAngles } = classifyPolygon(polygon);
  if (parallelSides.length !== 1) return null;
  const [first, second] = parallelSides[0];
  if (second !== first + 2) return null;
  const next = (index: number) => (index + 1) % 4;
  // In a right trapezoid read the height at the endpoint of the perpendicular leg.
  const [a, b, c, d] = rightAngles.includes(next(first))
    ? [next(first), first, next(second), second]
    : [first, next(first), second, next(second)];
  const vector = (from: number, to: number) => vSub(polygon[to], polygon[from]);
  const arrow = (from: number, to: number) => `\\overrightarrow{${labels[from].tex}${labels[to].tex}}`;
  const edge = (from: number, to: number) => `${labels[from].tex}${labels[to].tex}`;
  const base = vector(a, b),
    other = vector(d, c),
    leg = vector(a, d);
  const share = radDiv(vDot(base, other), vLenSq(base));
  if (!share || radSign(share) <= 0 || !vEq(other, vScale(base, share))) return null;
  const twiceArea = vCross(vAdd(base, other), leg);
  const squared = vLenSq(twiceArea);
  if (radIsZero(squared) || !radEq(squared, vLenSq(polygonAreaVector(polygon)))) return null;

  const firstArrow = arrow(a, b),
    secondArrow = arrow(d, c),
    legArrow = arrow(a, d);
  const firstEdge = edge(a, b),
    secondEdge = edge(d, c),
    legEdge = edge(a, d);
  const legLabel = labels[a].display + labels[d].display;
  const perpendicularLeg = radIsZero(vDot(base, leg));
  const similarity =
    source &&
    trapezoidBaseShares(
      polygon,
      [
        [a, b],
        [d, c],
      ],
      source,
    );
  const lines = similarity
    ? []
    : [
        `${firstArrow}=${vecToTex(base)}`,
        `${secondArrow}=${vecToTex(other)}=${valueInContextTex(share, 'factor')}\\,${firstArrow}`,
        `${legArrow}=${vecToTex(leg)}`,
      ];
  const cues: Cue[] = [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    { kind: 'vector', from: polygon[a], to: polygon[b], color: 'a' },
    { kind: 'vector', from: polygon[d], to: polygon[c], color: 'a' },
    similarity || !perpendicularLeg
      ? { kind: 'vector', from: polygon[a], to: polygon[d], color: 'b', label: legLabel }
      : { kind: 'segment', from: polygon[a], to: polygon[d], color: 'b' },
  ];
  let note: string;
  let coordinateCorners: readonly [number, number] | undefined;
  const area = rootValue(radMulRat(squared, rat(1n, 4n)));
  if (source && similarity) {
    const [firstShare, secondShare] = similarity.shares;
    const carrier = vectorTex(...source.reference);
    const carrierLength = source.reference.map(({ name }) => escapeName(name)).join('');
    const carrierLabel = source.reference.map(({ name }) => displayName(name)).join('');
    const cross = vCross(similarity.direction, leg);
    const repeated = vScale(cross, radAdd(firstShare, secondShare));
    if (!radEq(vLenSq(repeated), squared)) return null;
    const length = lengthDerivation('\\vec u', cross, true);
    lines.push(
      `${firstEdge}=${radToTex(firstShare)}\\,${carrierLength},\\quad ${secondEdge}=${radToTex(secondShare)}\\,${carrierLength}`,
      `${carrier}=${vecToTex(similarity.direction)}`,
      `${legArrow}=${vecToTex(leg)}`,
      `\\vec u=${carrier}\\times${legArrow}=${vecToTex(cross)}`,
      ...length.lines,
      `S=\\frac{${radToTex(firstShare)}+${radToTex(secondShare)}}2\\left|\\vec u\\right|=${area.tex}`,
    );
    note = tr(
      'Из подобия получаем длины оснований в долях {{0}}. Высота трапеции — длина составляющей вектора {{1}}, перпендикулярной основаниям. Модуль векторного произведения равен длине {{0}}, умноженной на эту высоту. Умножаем его на полусумму долей.',
      [carrierLabel, legLabel],
    );
    cues.push(
      { kind: 'vector', from: source.reference[0].position, to: source.reference[1].position, color: 'aux', label: carrierLabel },
      ...source.reference.map(({ position: at, name }): Cue => ({ kind: 'point', at, label: displayName(name), color: 'aux' })),
    );
    coordinateCorners = [a, d];
  } else if (perpendicularLeg) {
    const height = lengthDerivation(legArrow, leg, true);
    const firstLength = rootValue(vLenSq(base)),
      secondLength = rootValue(vLenSq(other));
    lines.push(
      `${firstArrow}\\cdot${legArrow}=0`,
      `${firstEdge}=${firstLength.tex},\\quad ${secondEdge}=${secondLength.tex}`,
      ...height.lines,
      `S=\\frac{${firstEdge}+${secondEdge}}2\\cdot ${legEdge}`,
      `S=\\frac{${firstLength.tex}+${secondLength.tex}}2\\cdot ${valueInContextTex(height.value, 'factor')}=${area.tex}`,
    );
    note = tr(
      'Векторы оснований пропорциональны. Боковая сторона {{0}} перпендикулярна основаниям, поэтому её длина — высота. Умножаем полусумму оснований на высоту.',
      [legLabel],
    );
    cues.push({ kind: 'angle', at: polygon[a], toward1: polygon[b], toward2: polygon[d], color: 'b' });
  } else {
    const length = lengthDerivation('\\vec u', twiceArea, true);
    lines.push(
      `\\vec u=\\left(${firstArrow}+${secondArrow}\\right)\\times${legArrow}`,
      `\\vec u=${vecToTex(twiceArea)}`,
      ...length.lines,
      `S=\\frac12\\left|\\vec u\\right|=${area.tex}`,
    );
    note = tr(
      'Сонаправленные векторы оснований складываются в вектор длиной в сумму оснований. Высота трапеции — длина составляющей вектора {{0}}, перпендикулярной основаниям. Поэтому модуль векторного произведения равен удвоенной площади.',
      [legLabel],
    );
  }
  if (physicalRows(lines) > STEP_ROW_LIMIT) return null;
  return { step: { id: 'section-area', title: tr('Площадь трапеции'), lines, note, cues }, coordinateCorners };
}

/**
 * Two coplanar parallel bases and a vector between them determine the area. If the plane was
 * given by a base and an opposite corner, the normal card already computed their cross product.
 */
export function trapezoidAreaFromPlaneProduct(
  given: GivenPlane,
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  operations: CoordinateOperations,
): SolutionStep | null {
  if (given.form !== 'points' || polygon.length !== 4) return null;
  const { parallelSides } = classifyPolygon(polygon);
  if (parallelSides.length !== 1) return null;
  const [p, q, r] = given.through;
  const indexOf = (point: Pt) => polygon.findIndex((at) => vEq(at, point.position));
  const a = indexOf(p);
  const atQ = indexOf(q);
  const atR = indexOf(r);
  if ([a, atQ, atR].some((index) => index < 0)) return null;
  const base = parallelSides[0].find((start) => start === a || (start + 1) % 4 === a);
  if (base === undefined) return null;
  const b = base === a ? (base + 1) % 4 : base;
  if (b !== atQ && b !== atR) return null;
  const direction = (a + 1) % 4 === b ? 1 : -1;
  const c = (a + 2 * direction + 4) % 4;
  const d = (a + 3 * direction + 4) % 4;
  const u = vSub(polygon[b], polygon[a]);
  const v = vSub(polygon[c], polygon[d]);
  const ratio = radDiv(vDot(u, v), vLenSq(u));
  if (!ratio || radSign(ratio) <= 0 || !vEq(v, vScale(u, ratio))) return null;

  const raw = vCross(vSub(q.position, p.position), vSub(r.position, p.position));
  const factor = radAdd(RAD_ONE, ratio);
  const area = polygonArea(polygon);
  const squared = radMulRat(radMul(vLenSq(raw), radSquare(factor)), rat(1n, 4n));
  if (!radEq(area.underRoot, squared)) return null;
  const id = 'section-area';
  const { operation } = operations.cross([p, q], [p, r], id);
  const arrow = (from: number, to: number) => `\\overrightarrow{${labels[from].tex}${labels[to].tex}}`;
  return {
    id,
    title: tr('Площадь трапеции'),
    lines: [
      `${arrow(a, b)}=${vecToTex(u)}`,
      `${arrow(d, c)}=${vecToTex(v)}=${radToTex(ratio)}\\,${arrow(a, b)}`,
      ...lengthDerivation(operation.symbol, raw, true).lines,
      `S=\\frac{1+${radToTex(ratio)}}2\\left|${operation.symbol}\\right|=${area.tex}`,
    ],
    note: tr(
      'Векторы оснований сонаправлены и пропорциональны. Длина уже вычисленного векторного произведения равна длине первого основания, умноженной на высоту. Второе основание даёт тот же вклад с множителем из равенства векторов. Берём полусумму.',
    ),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      ...[
        [a, b],
        [d, c],
        [a, atQ === b ? atR : atQ],
      ].map(([from, to], index): Cue => ({
        kind: 'vector',
        from: polygon[from],
        to: polygon[to],
        label: labels[from].display + labels[to].display,
        color: index < 2 ? 'a' : 'b',
      })),
    ],
  };
}

/** An axis-parallel trapezoid has an in-plane altitude given by just the two transverse coordinate differences. */
export function axisTrapezoidAreaStep(input: SolveInput, labels: readonly PolygonLabel[], polygon: readonly V3[]): SolutionStep | null {
  if (polygon.length !== 4) return null;
  const { parallelSides } = classifyPolygon(polygon);
  if (parallelSides.length !== 1) return null;
  const [a, d] = parallelSides[0];
  const b = (a + 1) % 4;
  const c = (d + 1) % 4;
  const first = vSub(polygon[b], polygon[a]);
  const second = vSub(polygon[d], polygon[c]);
  const axes = ['x', 'y', 'z'] as const;
  const axis = axes.find((axis) => !radIsZero(first[axis]) && axes.every((other) => other === axis || radIsZero(first[other])));
  if (!axis) return null;
  const leg = vSub(polygon[d], polygon[a]);
  const height = { ...leg, [axis]: RAD_ZERO };
  const foot = vAdd(polygon[a], height);
  const extension = beyondEdge({ from: polygon[d], to: polygon[c] }, foot);
  const firstLength = radAbs(first[axis]);
  const secondLength = radAbs(second[axis]);
  const altitude = rootValue(vLenSq(height));
  const area = polygonArea(polygon);
  if (!radEq(area.underRoot, radMulRat(radMul(radSquare(radAdd(firstLength, secondLength)), altitude.underRoot), rat(1n, 4n)))) return null;
  const coordinates = coordinateSymbols(input.scale);
  const side = (a: number, b: number) => labels[a].tex + labels[b].tex;
  const displacement = axes.flatMap((key, index) =>
    key === axis ? [] : [`(${coordinates[index]}_{${labels[d].tex}}-${coordinates[index]}_{${labels[a].tex}})^2`],
  );
  const terms = axes.flatMap((key) => (key === axis ? [] : [`${valueInContextTex(leg[key], 'power-base')}^2`]));
  return {
    id: 'section-area',
    title: tr('Площадь трапеции'),
    lines: [
      `\\overrightarrow{${side(a, b)}}=${vecToTex(first)},\\quad \\overrightarrow{${side(c, d)}}=${vecToTex(second)}`,
      `${side(a, b)}=${radToTex(firstLength)},\\quad ${side(c, d)}=${radToTex(secondLength)}`,
      `h_s^2=${displacement.join('+')}`,
      `h_s^2=${terms.join('+')}=${radToTex(altitude.underRoot)},\\quad h_s=${altitude.tex}`,
      `S=\\frac{${radToTex(firstLength)}+${radToTex(secondLength)}}2\\cdot${altitude.tex}=${area.tex}`,
    ],
    note: tr(
      'Векторы оснований направлены вдоль одной оси. Высота соединяет их прямые перпендикулярно этой оси, поэтому её длину дают разности двух остальных координат. Умножаем высоту на полусумму оснований.',
    ),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'aux', filled: false },
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      ...[
        [a, b],
        [c, d],
      ].map(([from, to]): Cue => ({
        kind: 'segment',
        from: polygon[from],
        to: polygon[to],
        label: labels[from].display + labels[to].display,
        color: 'a',
      })),
      ...(extension
        ? [
            {
              kind: 'segment' as const,
              from: polygon[extension === 'from' ? d : c],
              to: foot,
              color: 'aux' as const,
              dashed: true,
            },
          ]
        : []),
      { kind: 'segment', from: polygon[a], to: foot, label: 'hₛ', color: 'b' },
      { kind: 'angle', at: polygon[a], toward1: polygon[b], toward2: foot, color: 'b' },
    ],
  };
}

/** Both ratios are already proved by the walk. Compute coordinates of the reference and a connecting leg only. */
export function traceTrapezoidAreaSteps(
  input: SolveInput,
  given: GivenPlane,
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  derived: readonly DerivedCorner[],
  proofs: ConstructionRatios['similarities'],
): SolutionStep[] | null {
  if (given.form !== 'parallel-line' || !given.lines[0] || proofs.length < 2) return null;
  const reference = given.lines[0];
  const area = trapezoidAreaStep(labels, polygon, { reference, proofs });
  const indices = area?.coordinateCorners;
  if (!area || !indices) return null;
  const corners = indices.map((index) => polygon[index]);
  const names = indices.map((index) => labels[index]);
  const placed = derived.flatMap((corner) => {
    const index = indices.findIndex((i) => i === corner.index);
    return index < 0 ? [] : [{ ...corner, index }];
  });
  const coordinates = traceCoordinateSteps(input, given, corners, names, { derived: placed, additionalPoints: reference });
  return coordinates ? foldMetricSteps([...coordinates, area.step]) : null;
}

/** A section across opposite sides of a right parallelepiped needs two side vectors, not vertex triples. */
export function tracePrismParallelogramArea(
  input: SolveInput,
  given: GivenPlane,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): { steps: SolutionStep[]; construction?: SolutionStep[] } | null {
  const scene = input.scene;
  const params = scene?.template?.params;
  const angle = params?.angle;
  if (
    figure?.templateId !== 'parallelepiped' ||
    polygon.length !== 4 ||
    proof.missing.length ||
    !scene ||
    !params ||
    params.foot !== 'A' ||
    (params.baseMode && params.baseMode !== 'sas') ||
    (params.volumeUnknown && params.volumeUnknown !== 'none') ||
    !angle ||
    !/^\d+$/.test(angle) ||
    !figureFollowsTemplate(scene)
  )
    return null;
  const base = figure.vertices.slice(0, 4);
  const top = figure.vertices.slice(4);
  const rise = vSub(top[0], base[0]);
  if (!radIsZero(rise.x) || !radIsZero(rise.y) || radSign(rise.z) <= 0 || base.some(({ z }) => !radIsZero(z))) return null;
  const names = [...base, ...top].map((at) => input.allPoints?.find(({ position }) => vEq(at, position)));
  if (names.some((point) => !point)) return null;
  const native = names as Pt[];
  const places = polygon.map((at) => base.findIndex((corner) => vEq(corner, { ...at, z: RAD_ZERO })));
  if (places.some((index) => index < 0) || new Set(places).size !== 4) return null;
  const start = polygon.findIndex((at) => radCmp(at.z, rise.z) < 0);
  if (start < 0) return null;
  const near = (start + 1) % 4;
  const far = (start + 3) % 4;
  const level = radEq(polygon[start].z, polygon[near].z) ? near : far;
  const upper = level === near ? far : near;
  const opposite = (start + 2) % 4;
  if (!radEq(polygon[level].z, polygon[start].z) || [upper, opposite].some((i) => !vEq(polygon[i], top[places[i]]))) return null;
  const span = (index: number): Rad | null => {
    const position = polygon[index];
    const derived = proof.ratios.find(({ corner }) => vEq(corner.position, position));
    const given = route.known.find(({ point, how }) => how.kind === 'given' && vEq(point.position, position))?.how;
    const placement = derived
      ? { edge: derived.edge, share: derived.t }
      : given?.kind === 'given'
        ? { edge: given.on, share: given.share }
        : null;
    if (!placement) return null;
    const [a, b] = placement.edge.map(({ position }) => position);
    const foot = base[places[index]];
    const summit = top[places[index]];
    if (vEq(a, foot) && vEq(b, summit)) return placement.share;
    if (vEq(a, summit) && vEq(b, foot)) return radSub(RAD_ONE, placement.share);
    return null;
  };
  const share = span(start);
  const otherShare = span(level);
  if (!share || !otherShare || !radEq(share, otherShare) || !vEq(vAdd(base[places[start]], vScale(rise, share)), polygon[start]))
    return null;

  const flat = vSub(polygon[level], polygon[start]);
  const sloped = vSub(polygon[upper], polygon[start]);
  if (!vEq(vSub(polygon[opposite], polygon[upper]), flat) || !vEq(vSub(polygon[opposite], polygon[level]), sloped)) return null;
  const sectionPoint = (i: number): Pt => ({
    id: route.known.find(({ point }) => vEq(point.position, polygon[i]))?.point.id ?? `strip-corner-${i}`,
    name: labels[i].display,
    position: polygon[i],
  });
  const height = tracePrismParallelogramHeight(
    {
      lower: [sectionPoint(start), sectionPoint(level)],
      upper: [native[places[upper] + 4], native[places[opposite] + 4]],
      lowerEdges: [
        [native[places[start]], native[places[start] + 4]],
        [native[places[level]], native[places[level] + 4]],
      ],
      shares: share,
      polygon,
      labels,
    },
    Number(angle),
    route,
    input.allPoints ?? [],
    given.form === 'points' ? given.through : [],
  );
  if (height) return height;
  const vector = (index: number) => `\\overrightarrow{${labels[start].tex}${labels[index].tex}}`;
  const horizontal = (index: number) => vectorTex(native[places[start]], native[places[index]]);
  const topSide = `\\overrightarrow{${labels[upper].tex}${labels[opposite].tex}}`;
  const product = vCross(sloped, flat);
  const u = '\\vec{u}';
  const norm = lengthDerivation(u, product, true);
  const baseSide = vectorTex(native[0], native[1]);
  const otherSide = vectorTex(native[0], native[3]);
  const width = rootValue(vLenSq(vSub(base[3], base[0]))).tex;
  const witnesses: Cue[] = [
    { kind: 'polygon', points: [...polygon], color: 'aux', filled: false },
    ...[upper, level].map((i): Cue => ({
      kind: 'vector',
      from: polygon[start],
      to: polygon[i],
      label: labels[start].display + labels[i].display,
      color: i === upper ? 'a' : 'b',
    })),
    {
      kind: 'segment',
      from: polygon[upper],
      to: polygon[opposite],
      label: labels[upper].display + labels[opposite].display,
      color: 'b',
    },
    ...[start, upper, level, opposite].map((i): Cue => ({ kind: 'point', at: polygon[i], label: labels[i].display, color: 'result' })),
  ];
  return {
    steps: [
      {
        id: 'traces-section-side-vectors',
        title: tr('Соседние стороны сечения'),
        lines: [
          `${baseSide}=(${radToTex(base[1].x)};0;0),\\quad ${vectorTex(native[0], native[4])}=(0;0;${radToTex(rise.z)})`,
          `${otherSide}=(b\\cos${angle}^{\\circ};b\\sin${angle}^{\\circ};0)`,
          `b=${width},\\quad ${otherSide}=${vecToTex(vSub(base[3], base[0]))}`,
          `${vector(level)}=${horizontal(level)}=${topSide}`,
          `${vector(level)}=${vecToTex(flat)}`,
          `${vector(upper)}=${horizontal(upper)}+${radToTex(radSub(RAD_ONE, share))}\\,${vectorTex(native[0], native[4])}`,
          `${vector(upper)}=${vecToTex(sloped)}`,
        ],
        note: tr(
          'Направим Ox вдоль {{0}}, Oz вдоль {{1}}, а Oy направим в полуплоскость, содержащую сторону {{2}}. Две нижние точки сечения стоят на одинаковой доле боковых рёбер. Горизонтальные составляющие сторон — векторы основания; наклонная сторона поднимается на оставшуюся долю бокового ребра.',
          [
            displayName(native[0].name) + displayName(native[1].name),
            displayName(native[0].name) + displayName(native[4].name),
            displayName(native[0].name) + displayName(native[3].name),
          ],
        ),
        cues: witnesses,
      },
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: [`${u}=${vector(upper)}\\times${vector(level)}=${vecToTex(product)}`, ...norm.lines, `S=|${u}|=${norm.value.tex}`],
        note: tr(
          'Нижняя и противоположная верхняя стороны равны одному вектору основания. Одной пары равных параллельных противоположных сторон достаточно для параллелограмма. Его площадь равна длине векторного произведения соседних сторон.',
        ),
        cues: witnesses,
      },
    ],
  };
}

export const TRACE_PROJECTED_AREA_STEP = 'traces-section-projected-area';

/** The trace continuation first derives the normal from its own three established points. */
function projectedAreaSteps(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  anchors: readonly Pt[],
  occupiedNames: readonly string[],
): SolutionStep[] | null {
  const [a, b, c] = anchors;
  const cross = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
  const { vector: n } = simplifyDirection(cross);
  if (polygon.some((point) => !radIsZero(vDot(n, vSub(point, a.position))))) return null;
  return sectionProjectionAreaSteps(labels, polygon, n, TRACE_PROJECTED_AREA_STEP, {
    occupiedNames,
    normalProof: {
      lines: [`${vectorTex(a, b)}\\times${vectorTex(a, c)}=${vecToTex(cross)}`, `\\vec n=${vecToTex(n)}`],
      cues: [
        { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
        { kind: 'segment', from: a.position, to: c.position, color: 'aux' },
      ],
    },
  });
}

export function sectionAreaSteps(
  labels: readonly PolygonLabel[],
  polygon: readonly V3[],
  anchors?: readonly Pt[],
  occupiedNames: readonly string[] = [],
): SolutionStep[] {
  const cue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const names = labels.map((label) => label.tex);
  const diagonals = perpendicularDiagonalsAreaSteps(labels, polygon);
  if (diagonals) return diagonals;
  const structural = structuralPolygonAreaVectorLines(labels, polygon, '\\vec{u}');
  if (structural)
    return [
      {
        id: 'section-area-vector',
        title: tr('Векторная площадь многоугольника'),
        lines: structural.lines,
        note: structural.note,
        ...(structural.defines ? { defines: structural.defines } : {}),
        cues: [cue, ...structural.cues],
      },
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: areaFromVectorLines('u', 'S', structural.sum).lines,
        note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
        cues: [cue],
      },
    ];
  const trapezoid = trapezoidAreaStep(labels, polygon);
  if (trapezoid) return [trapezoid.step];
  if (anchors?.length === 3 && polygon.length >= 4 && polygon.length <= 6) {
    const projection = projectedAreaSteps(labels, polygon, anchors, occupiedNames);
    if (projection) return projection;
  }
  if (polygon.length === 3) {
    return [
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: polygonAreaLines(names, polygon).lines,
        note: sectionAreaNote(labels[0].display, 3),
        cues: [cue],
      },
    ];
  }
  if (polygon.length === 4)
    return [
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: quadrilateralAreaLines(names, polygon),
        note: sectionAreaNote(labels[0].display, 4),
        cues: [cue],
      },
    ];
  const vector = polygonAreaVectorLines(names, polygon);
  return [
    {
      id: 'section-area-vector',
      title: tr('Векторное произведение для сечения'),
      lines: vector.lines,
      note: sectionAreaNote(labels[0].display, polygon.length),
      cues: [cue],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: areaFromVectorLines('u', 'S', vector.sum).lines,
      note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
      cues: [cue],
    },
  ];
}
