/** A closed trace can measure a corresponding contour before scaling its area. */
import { polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, valueInContextTex, vecToTex } from '../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radFromInt,
  radMul,
  radSign,
  radSquare,
  radSub,
  type Rad,
} from '../math/rad';
import { beyondEdge, vAdd, vEq, vLen, vLenSq, vMid, vScale, vSub, type V3 } from '../math/vec3';
import { sinDeg } from '../math/parse';
import { rat } from '../math/rational';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import type { PointDef } from '../model/types';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { coordinateSteps, divisionParameterReading } from './constructedPoints';
import { coordinateSymbols } from './dimensions';
import { isPyramidLike, type FigureReading } from './figureParallels';
import { areaFromVectorLines, freshPointName, nameLabel, polygonAreaVectorLines, vectorTex, type PolygonLabel } from './helpers';
import { pyramidTrapezoidTraceReading } from './templates/pyramidTrapezoidTraceReading';
import { tracePyramidReferenceHeight, triangularPyramidReferenceFrame } from './tracePyramidReferenceHeight';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import { segmentCue } from './tracePrimitives';
import { templateCoordinateSteps } from './templateCoordinates';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

type Ray = { end: Pt; share: Rad };

const isInterior = (share: Rad) => radSign(share) > 0 && radCmp(share, RAD_ONE) < 0;
const atShare = (centre: Pt, end: Pt, share: Rad) => vAdd(centre.position, vScale(vSub(end.position, centre.position), share));
const pointCue = ({ position, name }: Pt, color: Cue['color'] = 'aux'): Cue => ({
  kind: 'point',
  at: position,
  label: displayName(name),
  color,
});

function orientedReading(def: PointDef | undefined, centre: Pt, end: Pt) {
  if (def?.kind !== 'midpoint' && def?.kind !== 'ratio' && def?.kind !== 'on-line') return null;
  if (def.a === centre.id && def.b === end.id) return divisionParameterReading(def);
  if (def.b === centre.id && def.a === end.id) return divisionParameterReading(def, true);
  return null;
}

function provedRay(
  point: Pt,
  centre: Pt,
  ends: readonly Pt[],
  definitions: ReadonlyMap<string, PointDef>,
  ratios?: ConstructionRatios,
): Ray | null {
  const retained = ratios?.ratios.find(({ corner }) => vEq(corner.position, point.position));
  for (const end of ends) {
    if (end.id === centre.id) continue;
    if (vEq(end.position, point.position)) return { end, share: RAD_ONE };
    const reading = orientedReading(definitions.get(point.id), centre, end);
    const t =
      retained && retained.edge.every(({ id }) => id === centre.id || id === end.id)
        ? retained.edge[0].id === centre.id
          ? retained.t
          : radSub(RAD_ONE, retained.t)
        : reading?.t;
    if (t && isInterior(t) && vEq(atShare(centre, end, t), point.position)) return { end, share: t };
  }
  return null;
}

function referencePoints(given: GivenPlane) {
  if (given.form === 'parallel-plane') return given.parallelTo ?? [];
  if (given.form === 'parallel-lines') return [...new Map(given.lines.flat().map((p) => [p.id, p])).values()];
  return [];
}

function homotheticContour(
  polygon: readonly V3[],
  route: ConstructionRoute,
  ratios: ConstructionRatios,
  given: GivenPlane,
  native: readonly Pt[],
  definitions: ReadonlyMap<string, PointDef>,
) {
  const corners = polygon.flatMap((at) => route.known.find(({ point }) => vEq(at, point.position))?.point ?? []);
  if (corners.length !== polygon.length) return null;
  const supplied = referencePoints(given);
  // In a tetrahedral pyramid, any native vertex can be opposite the reference face.
  const centres = native.length === 4 ? native : native.slice(-1);
  for (const centre of centres) {
    const images = corners.flatMap((corner) => provedRay(corner, centre, native, definitions, ratios) ?? []);
    if (images.length !== corners.length || new Set(images.map(({ end }) => end.id)).size !== corners.length) continue;
    const ends = images.map(({ end }) => end);
    const candidates = supplied.length === corners.length ? [supplied, ends] : [ends];
    for (const candidate of candidates) {
      const references = candidate.map((point) => ({ point, ray: provedRay(point, centre, native, definitions) }));
      const matched = images.map((image) => references.find(({ ray }) => ray?.end.id === image.end.id));
      const shares = matched.map((entry, index) => entry?.ray && radDiv(images[index].share, entry.ray.share));
      const scale = shares[0];
      if (!scale || radSign(scale) <= 0 || radEq(scale, RAD_ONE) || !shares.every((share) => share && radEq(share, scale))) continue;
      return { centre, scale, corners, reference: matched.map((entry) => entry!.point) };
    }
  }
  return null;
}

/** Use just the two area vectors when their components follow from a regular triangular base and one side-ray share. */
function triangularReferenceVectors(
  input: SolveInput,
  route: ConstructionRoute,
  frame: NonNullable<ReturnType<typeof triangularPyramidReferenceFrame>>,
) {
  const { a, b, c, k, apex, side, fAt, oAt, median: altitude, height, reading } = frame;

  const taken = [...(input.allPoints ?? []), ...route.known.map(({ point }) => point)];
  const named = (position: V3, preferred: readonly string[]): Pt => {
    const name = freshPointName(taken, preferred);
    const point = { id: `reference-${name}`, name, position };
    taken.push(point);
    return point;
  };
  const h = named(fAt, ['H', 'N']);
  const o = named(oAt, ['O', 'T']);
  const ha = escapeName(h.name);
  const ca = escapeName(o.name);
  const [first, second] = coordinateSymbols(input.scale);
  const shareSymbol = '\\mu';
  const proportion = `\\dfrac{${escapeName(apex.name)}${escapeName(k.name)}}{${escapeName(apex.name)}${escapeName(c.name)}}`;
  const separation = radDiv(radAdd(RAD_ONE, radMul(radFromInt(2), reading.t)), radFromInt(3))!;
  const firstVector = { x: side, y: RAD_ZERO, z: RAD_ZERO };
  const secondVector = {
    x: radDiv(side, radFromInt(2))!,
    y: radMul(separation, altitude),
    z: radMul(radSub(RAD_ONE, reading.t), height),
  };
  // The metric presentation below uses this local rectangular frame, independent of the scene origin.
  const local = [{ x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO }, firstVector, secondVector];
  const referenceArea = polygonArea([a.position, b.position, k.position]).exact;
  const localArea = polygonArea(local).exact;
  if (!referenceArea || !localArea || !radEq(localArea, referenceArea)) return null;

  const step: SolutionStep = {
    id: 'traces-reference-vectors',
    title: tr('Векторы для площади треугольника {{0}}', [[a, b, k].map(({ name }) => displayName(name)).join('')]),
    definedPoints: [displayName(h.name), displayName(o.name)],
    lines: [
      `${ha}${escapeName(c.name)}=d=\\dfrac{${escapeName(a.name)}${escapeName(b.name)}\\sqrt3}{2}=${radToTex(altitude)}`,
      `${ha}${ca}=\\dfrac{d}{3},\\quad ${escapeName(apex.name)}${ca}=${radToTex(height)}`,
      `${proportion}=${reading.row.replace(/^t/, shareSymbol)}`,
      `${vectorTex(a, b)}=${vecToTex(firstVector)}`,
      `${vectorTex(a, k)}=\\left(\\dfrac{${escapeName(a.name)}${escapeName(b.name)}}2;\\dfrac{1+2\\mu}{3}d;(1-\\mu)${escapeName(apex.name)}${ca}\\right)`,
      `${vectorTex(a, k)}=${vecToTex(secondVector)}`,
    ],
    note: tr(
      'Пусть {{0}} — середина {{1}}, а {{2}} — центр равностороннего основания. Из {{0}} направим оси {{3}} и {{4}} вдоль {{1}} и {{5}}, третью — перпендикулярно основанию к вершине. {{2}} делит медиану в отношении 2 : 1. Координаты {{6}} меняются линейно от {{7}} до {{8}} вдоль ребра.',
      [
        displayName(h.name),
        displayName(a.name) + displayName(b.name),
        displayName(o.name),
        first,
        second,
        displayName(h.name) + displayName(c.name),
        displayName(k.name),
        displayName(apex.name),
        displayName(c.name),
      ],
    ),
    cues: [
      ...[a, b, c, apex, k, h, o].map((point) => pointCue(point)),
      segmentCue(a, b, 'a'),
      segmentCue(h, c, 'b'),
      segmentCue(o, apex, 'b'),
      segmentCue(apex, c, 'aux'),
      segmentCue(a, k, 'a'),
    ],
  };
  return { steps: [step], points: [a, b, k], positions: local };
}

export function tracePyramidHomotheticArea(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  ratios: ConstructionRatios,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): { contour?: SolutionStep; steps: SolutionStep[] } | null {
  if (
    !figure ||
    (!isPyramidLike(figure.templateId) && figure.templateId !== 'tetrahedron') ||
    !input.scene ||
    !figureFollowsTemplate(input.scene)
  )
    return null;
  const sceneVertices = new Set(input.scene.points.filter(({ role }) => role === 'vertex').map(({ id }) => id));
  const vertices = (input.allPoints ?? []).filter(({ id }) => sceneVertices.has(id));
  const native = figure.vertices.flatMap((at) => vertices.find(({ position }) => vEq(at, position)) ?? []);
  if (native.length !== figure.vertices.length) return null;
  const definitions = new Map(input.scene.points.map(({ id, def }) => [id, def]));
  const contour = homotheticContour(polygon, route, ratios, given, native, definitions);
  if (!contour) return null;

  const { centre, corners, reference, scale } = contour;
  const points = reference.map(({ position }) => position);
  const expected = polygonArea(polygon).exact;
  const original = polygonArea(points).exact;
  const area = original && radMul(radSquare(scale), original);
  if (!area || !expected || !radEq(area, expected)) return null;
  const frame = triangularPyramidReferenceFrame(input, figure, native, reference, definitions);
  const altitude = frame && tracePyramidReferenceHeight(input, route, given, native, frame, contour, polygon, labels, expected);
  if (altitude) return altitude;

  const compact = frame && triangularReferenceVectors(input, route, frame);
  const operands = compact?.points ?? reference;
  const positions = compact?.positions ?? points;
  const coords = compact?.steps ?? coordinateSteps(input, reference);
  const referenceTex = operands.map(({ name }) => escapeName(name)).join('');
  const referencePlain = operands.map(({ name }) => displayName(name)).join('');
  const referenceArea = `S_{${referenceTex}}`;
  const cross = polygonAreaVectorLines(
    operands.map(({ name }) => escapeName(name)),
    positions,
  );
  const closing = areaFromVectorLines('u', referenceArea, cross.sum, reference.length === 3);
  if (!closing.area.exact || !radEq(closing.area.exact, original)) return null;
  const painting: Cue[] = [
    { kind: 'polygon', points, filled: true, color: 'aux' },
    ...reference.map((point) => pointCue(point)),
    ...operands.slice(1).map((point) => segmentCue(operands[0], point, 'a')),
  ];
  const areaSteps: SolutionStep[] = [];
  const products = [...cross.lines];
  while (products.length > 0) {
    const lines = products.splice(0, 6);
    if (!products.length && physicalRows([...lines, ...closing.lines]) <= STEP_ROW_LIMIT) lines.push(...closing.lines);
    areaSteps.push({
      id: `traces-reference-area-${areaSteps.length + 1}`,
      title: tr('Векторное произведение для многоугольника {{0}}', [referencePlain]),
      lines,
      note:
        reference.length === 3
          ? tr('Длина векторного произведения двух сторон равна удвоенной площади треугольника.')
          : tr(
              'Разбиваем многоугольник на треугольники с общей вершиной. Их векторные произведения сонаправлены, поэтому половина длины суммы даёт площадь всего многоугольника.',
            ),
      cues: painting,
    });
  }
  if (!areaSteps.at(-1)!.lines.includes(closing.lines.at(-1)!)) {
    areaSteps.push({
      id: 'traces-reference-area',
      title: tr('Площадь многоугольника {{0}}', [referencePlain]),
      lines: closing.lines,
      note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
      cues: painting,
    });
  }

  const centreTex = escapeName(centre.name);
  const proportions = reference.map(({ name }, index) => `\\dfrac{${centreTex}${labels[index].tex}}{${centreTex}${escapeName(name)}}`);
  const ratioRows = proportions.flatMap((ratio, index) =>
    index % 2 ? [] : [[ratio, ...proportions.slice(index + 1, index + 2), radToTex(scale)].join('=')],
  );
  const anchor = reference.findIndex((point, index) => {
    const corner = corners[index];
    const def = definitions.get(corner.id);
    const reading = orientedReading(def, centre, point);
    return def?.kind === 'ratio' && !!reading && radEq(reading.t, scale);
  });
  if (anchor >= 0 && ratioRows.length < 7) {
    const reading = orientedReading(definitions.get(corners[anchor].id), centre, reference[anchor])!;
    ratioRows.unshift(reading.row.replace(/^t/, proportions[anchor]));
  }
  const final: SolutionStep = {
    id: 'section-area',
    title: tr('Площадь сечения при гомотетии'),
    lines: [
      ...ratioRows,
      `S=\\lambda^2\\cdot ${referenceArea},\\quad \\lambda=${radToTex(scale)}`,
      `S=${valueInContextTex(scale, 'power-base')}^2\\cdot ${valueInContextTex(original, 'factor')}=${radToTex(area)}`,
    ],
    note: tr(
      'Из заданных отношений и долей, найденных при построении, следует, что гомотетия с центром {{0}} переводит многоугольник {{1}} в построенное сечение. Площади относятся как квадрат коэффициента гомотетии.',
      [displayName(centre.name), referencePlain],
    ),
    cues: [
      ...painting,
      { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      pointCue(centre),
      ...reference.map((point) => segmentCue(centre, point, 'b')),
    ],
  };
  return { steps: [...coords, ...areaSteps, final] };
}

/** The traces give both bases. Only the displacement perpendicular to their direction needs coordinates. */
export function tracePyramidTrapezoidArea(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): { contour?: SolutionStep; steps: SolutionStep[] } | null {
  const params = input.scene?.template?.params;
  const angle = params?.angle;
  if (
    figure?.templateId !== 'parallelogram-pyramid' ||
    polygon.length !== 4 ||
    !params ||
    params.foot !== 'center' ||
    (params.baseMode && params.baseMode !== 'sas') ||
    (params.verticalMode && params.verticalMode !== 'height') ||
    (params.volumeUnknown && params.volumeUnknown !== 'none') ||
    !angle ||
    !/^\d+$/.test(angle)
  )
    return null;
  const native = figure.vertices.flatMap((position) => input.allPoints?.find((point) => vEq(point.position, position)) ?? []);
  if (native.length !== 5) return null;
  const [a, b, c, d, apex] = native;
  const aIndex = polygon.findIndex((at) => vEq(at, a.position));
  const bIndex = polygon.findIndex((at) => vEq(at, b.position));
  if (aIndex < 0 || bIndex < 0) return null;
  const direction = (aIndex + 1) % 4 === bIndex ? 1 : (aIndex + 3) % 4 === bIndex ? -1 : 0;
  if (!direction) return null;
  const kIndex = (aIndex + 2 * direction + 4) % 4;
  const pIndex = (aIndex + 3 * direction + 4) % 4;
  const k = route.known.find(({ point }) => vEq(point.position, polygon[kIndex]))?.point;
  if (!k) return null;
  const authored = input.scene?.points.find(({ id }) => id === k.id)?.def;
  const reading = orientedReading(authored, apex, c);
  if (!reading || !isInterior(reading.t) || !vEq(k.position, atShare(apex, c, reading.t))) return null;
  const same = ([u, v]: readonly [V3, V3], f: V3, t: V3) => (vEq(u, f) && vEq(v, t)) || (vEq(v, f) && vEq(u, t));
  const ratio = proof.similarities.find(
    ({ first, second, k: share }) =>
      same(first, polygon[kIndex], polygon[pIndex]) && same(second, c.position, d.position) && radEq(share, reading.t),
  );
  if (!ratio || !vEq(vSub(polygon[kIndex], polygon[pIndex]), vScale(vSub(b.position, a.position), reading.t))) return null;
  const p = route.known.find(({ point }) => vEq(point.position, polygon[pIndex]));
  const placement =
    p &&
    proof.ratios.find(
      ({ corner, edge, t }) =>
        vEq(corner.position, p.point.position) &&
        same([edge[0].position, edge[1].position], apex.position, d.position) &&
        radEq(edge[0].id === apex.id ? t : radSub(RAD_ONE, t), reading.t),
    );
  const cut = p?.how;
  const contour =
    p &&
    cut?.kind === 'parallel' &&
    cut.through.id === k.id &&
    same([cut.on[0].position, cut.on[1].position], apex.position, d.position) &&
    (same([cut.along[0].position, cut.along[1].position], c.position, d.position) ||
      same([cut.along[0].position, cut.along[1].position], a.position, b.position)) &&
    placement &&
    vEq(atShare(apex, d, reading.t), polygon[pIndex])
      ? ({
          id: 'traces-close',
          ...pyramidTrapezoidTraceReading(
            [labels[aIndex], labels[bIndex], labels[kIndex], labels[pIndex]],
            [nameLabel(apex.name), nameLabel(c.name), nameLabel(d.name)],
            reading.t,
          ),
          defines: p.point.name,
          cues: [
            { kind: 'polygon', points: [...polygon], color: 'result' },
            ...[a, b, k, p.point].map((point) => pointCue(point, 'result')),
            segmentCue(apex, d),
            segmentCue(c, d, 'aux'),
            segmentCue(k, p.point, 'result'),
          ],
        } satisfies SolutionStep)
      : undefined;
  const traceReference = contour?.id ?? ratio.step.id;
  const bottom = vLen(vSub(b.position, a.position));
  const oblique = vLen(vSub(d.position, a.position));
  const frame = templateCoordinateSteps(input, [a]).steps.find(({ id }) => id === 'coordinate-frame');
  if (!bottom || !oblique || !frame) return null;
  const depth = radMul(oblique, sinDeg(rat(BigInt(angle))));
  const half = radDiv(depth, radFromInt(2))!;
  if (!radEq(depth, c.position.y) || !radEq(half, apex.position.y)) return null;
  const height = apex.position.z;
  const complement = radSub(RAD_ONE, reading.t);
  const diagonalShare = radDiv(radAdd(RAD_ONE, reading.t), radFromInt(2))!;
  const yK = radMul(diagonalShare, depth);
  const zK = radMul(complement, height);
  if (!radEq(yK, k.position.y) || !radEq(zK, k.position.z)) return null;
  const top = radMul(reading.t, bottom);
  const crossSectionHeight = rootValue(radAdd(radSquare(yK), radSquare(zK)));
  const area = polygonArea(polygon);
  if (!radEq(area.underRoot, radMul(radSquare(radDiv(radAdd(bottom, top), radFromInt(2))!), crossSectionHeight.underRoot))) return null;

  const foot = { x: k.position.x, y: RAD_ZERO, z: RAD_ZERO };
  const centre = vMid(a.position, c.position);
  const projected = { ...k.position, z: RAD_ZERO };
  if (!vEq(atShare(a, c, diagonalShare), projected) || !radEq(vLenSq(vSub(k.position, foot)), crossSectionHeight.underRoot)) return null;
  const extension = beyondEdge({ from: a.position, to: b.position }, foot);
  const namedFoot = native.find(({ position }) => vEq(position, foot));
  const footName =
    namedFoot?.name ?? freshPointName([...(input.allPoints ?? []), ...route.known.map(({ point }) => point)], ['H', 'T', 'F']);
  const known = [...(input.allPoints ?? []), ...route.known.map(({ point }) => point)];
  const occupied = [...known, { name: footName }];
  const knownCentre = known.find(({ position }) => vEq(position, centre));
  const knownProjection = known.find(({ position }) => vEq(position, projected));
  const centreName = knownCentre?.name ?? freshPointName(occupied, ['O', 'Q']);
  const projectionName = knownProjection?.name ?? freshPointName([...occupied, { name: centreName }], ['T', 'U']);
  const introduced = [...(knownCentre ? [] : [centreName]), ...(knownProjection ? [] : [projectionName])];
  const o = escapeName(centreName);
  const t = escapeName(projectionName);
  const aName = escapeName(a.name);
  const centrePoint = { id: 'trapezoid-projection-centre', name: centreName, position: centre };
  const projectionPoint = { id: 'trapezoid-projection-corner', name: projectionName, position: projected };
  const side = (i: number, j: number) => labels[i].tex + labels[j].tex;
  const ab = side(aIndex, bIndex);
  const kp = side(kIndex, pIndex);
  const cd = escapeName(c.name) + escapeName(d.name);
  const ad = escapeName(a.name) + escapeName(d.name);
  const kName = labels[kIndex].tex;
  const s = escapeName(apex.name);
  const cName = escapeName(c.name);
  const dName = escapeName(d.name);
  const [x, y, z] = coordinateSymbols(input.scale);
  const transverse = {
    id: 'traces-trapezoid-transverse-coordinates',
    title: tr('Поперечные координаты вершины сечения'),
    ...(introduced.length ? { definedPoints: introduced.map(displayName) } : {}),
    lines: [
      `${ad}=${radToTex(oblique)},\\quad ${y}_{${cName}}=${y}_{${dName}}=${ad}\\sin ${angle}^\\circ=${radToTex(depth)}`,
      `\\dfrac{${o}${t}}{${o}${cName}}=\\dfrac{${s}${kName}}{${s}${cName}}=${radToTex(reading.t)},\\quad ${s}${o}=${radToTex(height)}`,
      `\\dfrac{${aName}${t}}{${aName}${cName}}=\\dfrac{${aName}${o}}{${aName}${cName}}+\\dfrac{${o}${t}}{${o}${cName}}\\cdot\\dfrac{${o}${cName}}{${aName}${cName}}=\\tfrac12+${valueInContextTex(reading.t, 'factor')}\\cdot\\tfrac12=${radToTex(diagonalShare)}`,
      `${y}_{${kName}}=${y}_{${t}}=${valueInContextTex(diagonalShare, 'factor')}\\,${y}_{${cName}}=${radToTex(yK)},\\quad ${z}_{${kName}}=${valueInContextTex(complement, 'factor')}\\cdot ${s}${o}=${radToTex(zK)}`,
    ],
    note: tr(
      'Обозначим через {{0}} и {{1}} проекции {{2}} и {{3}} на основание. {{0}} — середина диагонали {{4}}. Ортогональная проекция сохраняет долю на ребре, поэтому {{1}} лежит между {{0}} и {{5}}.',
      [
        displayName(centreName),
        displayName(projectionName),
        displayName(apex.name),
        displayName(k.name),
        displayName(a.name) + displayName(c.name),
        displayName(c.name),
      ],
    ),
    cues: [
      ...frame.cues,
      segmentCue(a, d),
      { kind: 'angle', at: a.position, toward1: b.position, toward2: d.position, color: 'aux', label: `${angle}°` },
      segmentCue(apex, c),
      pointCue(c),
      pointCue(k, 'result'),
      pointCue(centrePoint),
      pointCue(projectionPoint, 'result'),
      segmentCue(a, c),
      segmentCue(apex, centrePoint, 'aux'),
      segmentCue(k, projectionPoint, 'b'),
    ],
    dependsOn: [`traces-${frame.id}`, traceReference],
  } satisfies SolutionStep;
  const footTex = escapeName(footName);
  const metric = {
    id: 'section-area',
    title: tr('Площадь трапеции'),
    lines: [
      `${footTex}\\in\\overleftrightarrow{${ab}},\\quad ${kName}${footTex}\\perp ${ab}`,
      `${kName}${t}\\perp ${t}${footTex},\\quad ${t}${footTex}=${y}_{${kName}},\\quad ${kName}${t}=${z}_{${kName}}`,
      `${kName}${footTex}=\\sqrt{${t}${footTex}^2+${kName}${t}^2}=${crossSectionHeight.tex}`,
      `${ab}=${cd}=${radToTex(bottom)},\\quad ${kp}=${valueInContextTex(reading.t, 'factor')}\\,${cd}=${radToTex(top)}`,
      `S=\\dfrac{${radToTex(bottom)}+${radToTex(top)}}2\\cdot ${valueInContextTex(crossSectionHeight, 'factor')}=${area.tex}`,
    ],
    note: tr(
      'Высота трапеции — перпендикуляр {{0}} к прямой {{1}}. Его горизонтальная составляющая равна {{2}}, вертикальная — {{3}}. По теореме Пифагора находим высоту и умножаем её на полусумму оснований.',
      [
        displayName(k.name) + displayName(footName),
        displayName(a.name) + displayName(b.name),
        displayName(projectionName) + displayName(footName),
        displayName(k.name) + displayName(projectionName),
      ],
    ),
    ...(namedFoot ? {} : { defines: footName }),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'aux' },
      ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
      ...[
        [aIndex, bIndex],
        [kIndex, pIndex],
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
              from: extension === 'from' ? a.position : b.position,
              to: foot,
              color: 'aux' as const,
              dashed: true,
            },
          ]
        : []),
      { kind: 'segment', from: k.position, to: foot, label: displayName(k.name) + displayName(footName), color: 'b' },
      { kind: 'segment', from: k.position, to: projected, color: 'aux', dashed: true },
      { kind: 'segment', from: projected, to: foot, color: 'aux' },
      pointCue(projectionPoint),
      { kind: 'point', at: foot, label: displayName(footName), color: 'b' },
      { kind: 'angle', at: foot, toward1: vEq(foot, a.position) ? b.position : a.position, toward2: k.position, color: 'b' },
      { kind: 'angle', at: projected, toward1: foot, toward2: k.position, color: 'aux' },
    ],
    dependsOn: [transverse.id, traceReference],
  } satisfies SolutionStep;
  if ([transverse, metric].some(({ lines }) => physicalRows(lines) > STEP_ROW_LIMIT)) return null;
  return {
    contour,
    steps: [
      {
        ...frame,
        id: `traces-${frame.id}`,
        lines: [
          `${aName}=(0;0;0),\\quad \\vec e_{${x}}\\uparrow\\uparrow\\overrightarrow{${ab}}`,
          `\\vec e_{${x}}\\perp\\vec e_{${y}},\\quad \\vec e_{${z}}\\perp (${aName}${escapeName(b.name)}${cName}${dName})`,
          `|\\vec e_{${x}}|=|\\vec e_{${y}}|=|\\vec e_{${z}}|=1`,
        ],
        note: tr(
          'Начало координат — {{0}}. Ось {{1}} направлена вдоль {{2}}, ось {{3}} перпендикулярна основанию и направлена к вершине. Две поперечные координаты задают расстояние между основаниями трапеции.',
          [displayName(a.name), x, displayName(a.name) + displayName(b.name), z],
        ),
      },
      transverse,
      metric,
    ],
  };
}
