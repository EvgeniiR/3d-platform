import { CoordinateOperations } from './coordinateOperations';
/** Coordinate arguments for the ratio of the volumes of two bodies. */
import { tr } from '../i18n/messages';
import { convexHullFaces } from '../geometry/hull';
import { classifyPolygon } from '../geometry/polygonKind';
import { polygonAreaVector } from '../geometry/section';
import { displayName, escapeName, linearFormTex, radToTex, toSmallestIntegers, vecToTex } from '../math/format';
import {
  RAD_ONE,
  radAbs,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radFromInt,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { v3, vCross, vDot, vEq, vIsZero, vSub, vTriple } from '../math/vec3';
import { coordinateVolumePartition } from './coordinateVolumePartition';
import { coordinatePrismRatio } from './coordinatePrismRatio';
import { coordinatePrismCutRatio } from './coordinatePrismCutRatio';
import { coordinateTetrahedronCutRatio } from './coordinateTetrahedronCutRatio';
import { coordinateSteps } from './constructedPoints';
import { coordinateSymbols } from './dimensions';
import { squareFrustumMeasureSteps } from './squareFrustumMeasure';
import { prepareAffineCoordinates } from './affineCoordinates';
import { measuresOfPolyhedron, type PolyhedronMeasures } from '../model/polyhedronMeasures';
import { traversalForDisplay } from '../model/sceneNames';
import { abbreviatedName, factorTex, sumLines, tripleDeterminantTex, vectorTex } from './helpers';
import { solvePolyhedronMeasure } from './polyhedronMeasureSteps';
import { segmentMeetsPlane } from './segmentPlane';
import type { V3 } from '../math/vec3';
import { FIGURE_TARGET, type Cue, type CueColor, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';

interface Body {
  readonly id: string;
  readonly faces: readonly (readonly V3[])[];
  /** The plain name of the body in a heading. */
  readonly name: string;
  /** The volume symbol of the body: V with its vertices as an index. */
  readonly volumeTex: string;
  readonly sourcePoints?: readonly Pt[] | null;
}

/** The body a ratio field names: the figure itself or a polyhedron on chosen points, or the sentence that says why there is none. */
function bodyOf(input: SolveInput, id: string): Body | string {
  if (id === FIGURE_TARGET) {
    const name = tr('основной многогранник');
    return { id, faces: input.faces ?? [], name, volumeTex: `V_{\\text{${tr('фигуры')}}}` };
  }
  const found = input.polyhedra?.find((candidate) => candidate.id === id);
  if (!found) return tr('Выбранный многогранник больше не существует');
  if (found.error !== null) return found.error;
  const letters = found.refs.map((ref) => escapeName(input.allPoints?.find((point) => point.id === ref)?.name ?? ref));
  const sourcePoints = found.refs.map((ref) => input.allPoints?.find((point) => point.id === ref));
  return {
    id,
    faces: found.faces,
    name: found.name,
    volumeTex: `V_{${abbreviatedName(letters)}}`,
    sourcePoints: sourcePoints.every((p) => p) ? (sourcePoints as Pt[]) : null,
  };
}

/** The steps of the second body that the first body's steps do not already hold: shared frame and points are written once. */
function combine(first: readonly SolutionStep[], second: readonly SolutionStep[]): SolutionStep[] {
  const merged = first.map((step) => ({ ...step, lines: [...step.lines] }));
  for (const step of second) {
    const same = merged.find((candidate) => candidate.id === step.id);
    if (!same) merged.push({ ...step, lines: [...step.lines] });
    else same.lines.push(...step.lines.filter((line) => !same.lines.includes(line)));
  }
  return merged;
}

/** Ratios of determinants in one exact affine frame share the same conversion to volume. */
function affineTetrahedraRatio(input: SolveInput, bodies: readonly [Body, Body], vertices: readonly Pt[][]): SolveOutcome | null {
  if (
    bodies.some((body, i) => {
      const points = vertices[i];
      return (
        points.length !== 4 ||
        body.faces.length !== 4 ||
        body.faces.some((face) => face.length !== 3 || face.some((corner) => !points.some((p) => vEq(p.position, corner))))
      );
    })
  )
    return null;
  const origin = vertices[0].find((point) => vertices[1].some((other) => point.id === other.id && vEq(point.position, other.position)));
  if (!origin) return null;
  const affine = prepareAffineCoordinates(input, vertices.flat(), origin.id, true);
  if (!affine) return null;
  const determinants = vertices.map((points) => {
    const ends = points.filter((point) => point.id !== origin.id);
    const [a, b, c] = ends.map((point) => affine.vector(origin, point));
    return { ends, tex: tripleDeterminantTex(a, b, c), value: vTriple(a, b, c) };
  });
  const ratio = radDiv(radAbs(determinants[0].value), radAbs(determinants[1].value));
  const volumes = bodies.map((body) => measuresOfPolyhedron(body.faces)?.volume);
  if (!ratio || radIsZero(ratio) || !volumes[0] || !volumes[1]) return null;
  const hullRatio = radDiv(volumes[0], volumes[1]);
  if (!hullRatio || !radEq(ratio, hullRatio)) return null;
  const [numerator, denominator] = bodies;
  const quotient = '\\dfrac{' + numerator.volumeTex + '}{' + denominator.volumeTex + '}';
  const answerTex = quotient + '=' + radToTex(ratio);
  const cues: Cue[] = [
    { kind: 'body', id: numerator.id, color: 'a' },
    { kind: 'body', id: denominator.id, color: 'b' },
  ];
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Отношение объёмов'),
      steps: [
        ...affine.steps(),
        {
          id: 'compare-tetrahedra-determinants',
          title: tr('Отношение определителей'),
          lines: [
            ...determinants.flatMap(({ ends, tex, value }, index) => {
              const symbol = '\\Delta_' + (index + 1);
              return [
                symbol + '=\\det(' + ends.map((p) => vectorTex(origin, p)).join(',') + ')',
                symbol + '=' + tex + '=' + radToTex(value),
              ];
            }),
            quotient + '=\\dfrac{|\\Delta_1|}{|\\Delta_2|}',
            answerTex,
          ],
          note: tr(
            'Объём каждого тетраэдра пропорционален модулю определителя трёх векторов из общей вершины. Множитель перехода от определителя к объёму одинаков для обоих тел и сокращается.',
          ),
          cues,
        },
      ],
      answerTex,
      cues,
      warnings: [],
    },
  };
}

/** Measure the three cones from a hull vertex in one common coordinate frame. */
function frustumPartFan(part: Body & { vertices: readonly Pt[] }, measures: PolyhedronMeasures): SolutionStep[] | null {
  if (measures.pyramids.length !== 3 || measures.pyramids.some(({ face }) => face.polygon.length !== 4)) return null;
  const at = (position: V3) => part.vertices.find((point) => vEq(point.position, position))!;
  const apex = at(measures.apex);
  if (!apex || measures.pyramids.some(({ face }) => face.polygon.some((corner) => !at(corner)))) return null;
  const pieces = measures.pyramids.map((piece, index) => {
    const points = traversalForDisplay(piece.face.polygon.map(at), ({ name, id }) => [name, id]);
    const [a, b, c, d] = points;
    const vector = vCross(vSub(c.position, a.position), vSub(d.position, b.position));
    const reach = vSub(a.position, apex.position);
    const product = radAbs(vDot(vector, reach));
    const polygon = points.map(({ position }) => position);
    if (!vEq(vector, polygonAreaVector(polygon)) || !radEq(product, radAbs(piece.sixTimesVolume))) return null;
    const label = points.map(({ name }) => displayName(name)).join('');
    const color: CueColor = index === 0 ? 'a' : index === 1 ? 'b' : 'aux';
    const base: Cue = { kind: 'polygon', points: polygon, label, color };
    const vectors = [
      [a, c],
      [b, d],
      [apex, a],
    ].map(([from, to]): Cue => ({
      kind: 'vector',
      from: from.position,
      to: to.position,
      label: displayName(from.name) + displayName(to.name),
      color,
    }));
    return { points, vector, reach, product, label, base, vectors };
  });
  if (!pieces.every((piece) => piece !== null)) return null;
  const volume = radMulRat(pieces.map(({ product }) => product).reduce(radAdd), rat(1n, 6n));
  if (!radEq(volume, measures.volume)) return null;
  const apexCue: Cue = { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'result' };
  return [
    {
      id: 'frustum-part-volume-faces',
      title: tr('Три основания пирамид'),
      lines: pieces.map(
        ({ points: [a, b, c, d], vector }, i) =>
          '\\vec w_' + (i + 1) + '=' + vectorTex(a, c) + '\\times ' + vectorTex(b, d) + '=' + vecToTex(vector),
      ),
      note: tr(
        'Лучи из вершины {{0}}, направленные внутрь тела, выходят через три грани {{1}}, {{2}} и {{3}}. Пирамиды с этими основаниями заполняют часть без перекрытий. Для четырёхугольника произведение векторов диагоналей равно сумме произведений двух треугольников, поэтому его длина — удвоенная площадь.',
        [displayName(apex.name), ...pieces.map(({ label }) => label)],
      ),
      cues: [apexCue, ...pieces.flatMap(({ base, vectors }) => [base, ...vectors.slice(0, 2)])],
    },
    {
      id: 'frustum-part-volume',
      title: tr('Объём отсечённой части'),
      lines: [
        ...pieces.map(
          ({ points, reach, product }, i) =>
            'd_' +
            (i + 1) +
            '=\\left|\\vec w_' +
            (i + 1) +
            '\\cdot ' +
            vectorTex(apex, points[0]) +
            '\\right|' +
            '=\\left|\\vec w_' +
            (i + 1) +
            '\\cdot ' +
            vecToTex(reach) +
            '\\right|=' +
            radToTex(product),
        ),
        ...sumLines(
          'D',
          pieces.map(({ product }) => radToTex(product)),
          null,
        ),
        'V=\\dfrac{D}{6}=\\dfrac{' + radToTex(radMulRat(volume, rat(6n))) + '}{6}=' + radToTex(volume),
      ],
      note: tr(
        'Модуль каждого скалярного произведения равен удвоенной площади грани, умноженной на высоту из вершины. Складываем три модуля и делим сумму на шесть.',
      ),
      cues: [apexCue, ...pieces.flatMap(({ base, vectors }) => [base, vectors[2]])],
    },
  ];
}

/** The band between the central plane and an interior parallel cut is a right prism. */
function centeredFrustumBand(
  input: SolveInput,
  bases: readonly (readonly V3[])[],
  axis: V3,
  normal: V3,
  cutPoint: V3,
  total: Rad,
  smaller: Rad,
  larger: Rad,
): { step: SolutionStep; half: Rad; band: Rad } | null {
  const axes = ['x', 'y', 'z'] as const;
  type Axis = (typeof axes)[number];
  const [along, ...otherAxis] = axes.filter((key) => !radIsZero(axis[key]));
  const [across, ...otherNormal] = axes.filter((key) => !radIsZero(normal[key]));
  const width = axes.find((key) => key !== along && key !== across);
  if (!along || !across || along === across || !width || otherAxis.length || otherNormal.length) return null;
  const range = (points: readonly V3[], key: Axis) => {
    const sorted = points.map((point) => point[key]).sort(radCmp);
    return [sorted[0], sorted.at(-1)!] as const;
  };
  const layers = bases.map((points) => {
    const [lo, hi] = range(points, across),
      [left, right] = range(points, width);
    const height = points[0][along];
    const side = radSub(right, left);
    if (
      radIsZero(side) ||
      !radEq(side, radSub(hi, lo)) ||
      points.some(
        (point) =>
          !radEq(point[along], height) ||
          (!radEq(point[across], lo) && !radEq(point[across], hi)) ||
          (!radEq(point[width], left) && !radEq(point[width], right)),
      )
    )
      return null;
    return { center: radMulRat(radAdd(lo, hi), rat(1n, 2n)), radius: radMulRat(side, rat(1n, 2n)), side, height, left, right };
  });
  if (!layers.every((layer) => layer !== null)) return null;
  const [first, second] = [...layers].sort((a, b) => radCmp(b.side, a.side));
  if (!radEq(first.center, second.center)) return null;
  const d = radAbs(radSub(cutPoint[across], first.center));
  if (radIsZero(d) || layers.some(({ radius }) => radCmp(d, radius) >= 0)) return null;
  const height = radAbs(radSub(first.height, second.height));
  const area = radMulRat(radMul(radAdd(first.side, second.side), height), rat(1n, 2n));
  const band = radMul(area, d);
  const half = radMulRat(total, rat(1n, 2n));
  if (!radEq(radSub(half, band), smaller) || !radEq(radAdd(half, band), larger)) return null;

  const section = (center: Rad): V3[] => {
    const at = (layer: typeof first, distance: Rad): V3 => {
      const coordinate = (key: Axis) => (key === along ? layer.height : key === across ? center : distance);
      return v3(coordinate('x'), coordinate('y'), coordinate('z'));
    };
    return [at(first, first.left), at(first, first.right), at(second, second.right), at(second, second.left)];
  };
  const midsection = section(first.center);
  const cutSection = section(cutPoint[across]);
  const symbol = coordinateSymbols(input.scale)[axes.indexOf(across)];
  const centerEq = symbol + '=' + radToTex(first.center);
  const cutEq = symbol + '=' + radToTex(cutPoint[across]);
  const smallerRadius = radToTex(second.radius);
  return {
    half,
    band,
    step: {
      id: 'frustum-centered-band',
      title: tr('Призма между плоскостями'),
      lines: [
        centerEq + ',\\qquad ' + cutEq,
        'd=\\left|' +
          radToTex(cutPoint[across]) +
          '-' +
          factorTex(first.center) +
          '\\right|=' +
          radToTex(d) +
          '<' +
          smallerRadius +
          '=s_2/2',
        'S=\\dfrac{s_1+s_2}{2}h=\\dfrac{' +
          radToTex(first.side) +
          '+' +
          radToTex(second.side) +
          '}{2}\\cdot ' +
          radToTex(height) +
          '=' +
          radToTex(area),
        'V_* =d S=' + factorTex(d) + '\\cdot ' + factorTex(area) + '=' + radToTex(band),
      ],
      note: tr(
        'Плоскость через центры делит тело пополам. Полусторона линейно меняется между основаниями, поэтому на каждом уровне она больше d. Полоса между плоскостями — прямая призма высоты d. Её равные трапеции имеют основания s₁, s₂ и высоту h.',
      ),
      cues: [
        { kind: 'polygon', points: midsection, color: 'a', label: centerEq, filled: true },
        { kind: 'polygon', points: cutSection, color: 'b', label: cutEq },
        { kind: 'segment', from: midsection[0], to: cutSection[0], color: 'result', label: 'd' },
      ],
    },
  };
}

/** Measure one side of a plane cut and recover the other from the entire square frustum. */
function frustumCutRatio(
  input: SolveInput,
  first: Body & { readonly vertices: readonly Pt[] },
  second: Body & { readonly vertices: readonly Pt[] },
  operations: CoordinateOperations,
): SolveOutcome | null {
  if (first.vertices.length !== 8 || second.vertices.length !== 8) return null;
  const same = (a: Pt, b: Pt) => a.id === b.id && vEq(a.position, b.position);
  const common = first.vertices.filter((point) => second.vertices.some((other) => same(point, other)));
  if (common.length !== 4) return null;
  const [a, b, c] = common;
  const normal = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
  const side = (position: V3) => radSign(vDot(normal, vSub(position, a.position)));
  if (vIsZero(normal) || common.some((point) => side(point.position) !== 0)) return null;
  const firstRest = first.vertices.filter((point) => !common.some((candidate) => same(point, candidate)));
  const secondRest = second.vertices.filter((point) => !common.some((candidate) => same(point, candidate)));
  const orientation = side(firstRest[0].position);
  if (
    !orientation ||
    firstRest.some((point) => side(point.position) !== orientation) ||
    secondRest.some((point) => side(point.position) !== -orientation)
  )
    return null;

  const corners = [...firstRest, ...secondRest];
  const hull = convexHullFaces(corners);
  if (hull.warning) return null;
  const positions = new Map(corners.map((point) => [point.id, point]));
  const faces = hull.faces.map((face) => face.map((id) => positions.get(id)!.position));
  const whole = measuresOfPolyhedron(faces);
  const one = measuresOfPolyhedron(first.faces);
  const two = measuresOfPolyhedron(second.faces);
  if (!whole || !one || !two || !radEq(radSub(whole.volume, one.volume), two.volume)) return null;
  // Every edge crossing must be a supplied corner of the shared section.
  const crossed = new Map<string, readonly [V3, V3]>();
  for (const face of faces) {
    for (let index = 0; index < face.length; index += 1) {
      const start = face[index],
        end = face[(index + 1) % face.length];
      if (side(start) === side(end)) continue;
      const crossing = segmentMeetsPlane(start, end, { point: a.position, normal });
      if (!crossing.ok || crossing.where !== 'inside') return null;
      const found = common.find((point) => vEq(point.position, crossing.point));
      if (!found) return null;
      crossed.set(found.id, [start, end]);
    }
  }
  if (crossed.size !== common.length) return null;
  const coefficients = toSmallestIntegers([normal.x, normal.y, normal.z, radNeg(vDot(normal, a.position))]);
  if (!coefficients) return null;
  const nameAt = (position: V3) => corners.find((point) => vEq(point.position, position))!.name;
  const label = (position: V3) => displayName(nameAt(position));
  const signedNormal = v3(radFromInt(coefficients[0]), radFromInt(coefficients[1]), radFromInt(coefficients[2]));
  const positiveFirst = radSign(vDot(signedNormal, normal)) === orientation;
  const coord = (points: readonly Pt[]) => points.map(({ name }) => 'f(' + escapeName(name) + ')').join(',\\ ');
  const edgeRows = common.map(({ id, name }) => {
    const [start, end] = crossed.get(id)!;
    return escapeName(name) + '\\in ' + escapeName(nameAt(start)) + escapeName(nameAt(end));
  });

  const wholeSteps = squareFrustumMeasureSteps(
    input,
    'volume',
    faces,
    corners.map(({ position }) => position),
    whole,
    (face) => face.map((point) => escapeName(corners.find((corner) => vEq(corner.position, point))!.name)).join(''),
  );
  if (!wholeSteps) return null;
  const bases = faces.filter((face) => classifyPolygon(face).code === 'square');
  const [p, q, r] = bases[0];
  const axis = vCross(vSub(q, p), vSub(r, p));
  // The complementary derivation is for side cuts. A horizontal cut produces two similar frusta.
  if (!radIsZero(vDot(axis, normal))) return null;
  const given = [...bases.flat().map((position) => corners.find((point) => vEq(point.position, position))!), ...common];

  const useFirst = radSign(radSub(two.volume, one.volume)) >= 0;
  const part = useFirst ? first : second;
  const complement = useFirst ? second : first;
  const ratio = radDiv(one.volume, two.volume);
  if (!ratio) return null;
  const partVolume = useFirst ? one.volume : two.volume;
  const otherVolume = useFirst ? two.volume : one.volume;
  const band = centeredFrustumBand(input, bases, axis, normal, a.position, whole.volume, partVolume, otherVolume);
  let partSteps = band ? [band.step] : frustumPartFan(part, useFirst ? one : two);
  if (!partSteps) {
    const measured = solvePolyhedronMeasure(
      { ...input, faces: part.faces.map((face) => [...face]), surfaceError: null },
      'volume',
      operations,
      '-frustum-part',
      part.vertices,
    );
    if (!measured.ok) return null;
    partSteps = measured.solution.steps
      .filter((step) => step.id.startsWith('polyhedron-') && !step.id.startsWith('polyhedron-supporting-planes'))
      .map((step) => ({ ...step, title: part.name + ': ' + step.title }));
  }
  const cut = part.faces.find(
    (face) => face.length === common.length && common.every((point) => face.some((position) => vEq(position, point.position))),
  );
  if (!cut) return null;
  const answer = '\\dfrac{' + first.volumeTex + '}{' + second.volumeTex + '}=' + radToTex(ratio);
  const solidCues: Cue[] = [
    { kind: 'body', id: first.id, color: 'a' },
    { kind: 'body', id: second.id, color: 'b' },
  ];
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Отношение объёмов'),
      steps: [
        ...coordinateSteps(input, given),
        {
          id: 'frustum-volume-cut',
          title: tr('Плоскость разреза усечённой пирамиды'),
          lines: [
            'f=' + linearFormTex(coefficients[0], coefficients[1], coefficients[2], coefficients[3], coordinateSymbols(input.scale)),
            '0<\\min\\left(' + coord(positiveFirst ? firstRest : secondRest) + '\\right)',
            '\\max\\left(' + coord(positiveFirst ? secondRest : firstRest) + '\\right)<0',
            edgeRows.slice(0, 2).join(',\\qquad '),
            edgeRows.slice(2).join(',\\qquad '),
          ],
          note: tr(
            'Плоскость разреза задана уравнением f = 0. Она пересекает рёбра с концами разных знаков. Каждая выпуклая часть имеет своими вершинами сохранённые углы пирамиды и эти четыре пересечения. Вместе обе части заполняют усечённую пирамиду.',
          ),
          cues: [
            ...solidCues,
            { kind: 'polygon', points: [...cut], label: common.map(({ name }) => displayName(name)).join(''), color: 'aux', filled: true },
            ...faces
              .filter((face) => face.every((position) => side(position) === side(face[0])))
              .map((face): Cue => ({
                kind: 'polygon',
                points: face,
                color: 'aux',
                label: face.map(label).join(''),
              })),
          ],
        },
        ...wholeSteps.map((step) => ({
          ...step,
          lines: step.lines.map((line) => line.replace(/^V=/, 'V_0=')),
        })),
        ...partSteps,
        {
          id: 'volume-ratio',
          title: tr('Отношение объёмов'),
          lines: band
            ? [
                'V_h=\\dfrac{V_0}{2}=' + radToTex(band.half),
                part.volumeTex + '=V_h-V_*=' + radToTex(band.half) + '-' + factorTex(band.band) + '=' + radToTex(partVolume),
                complement.volumeTex + '=V_h+V_*=' + radToTex(band.half) + '+' + factorTex(band.band) + '=' + radToTex(otherVolume),
                answer,
              ]
            : [
                part.volumeTex + '=V=' + radToTex(partVolume),
                complement.volumeTex + '=V_0-' + part.volumeTex,
                complement.volumeTex + '=' + radToTex(whole.volume) + '-' + factorTex(partVolume) + '=' + radToTex(otherVolume),
                answer,
              ],
          note: band
            ? tr('От одной половины объёма отнимаем призму, к другой прибавляем её. Делим объёмы получившихся частей в заданном порядке.')
            : tr('Вычитаем объём измеренной части из объёма всей усечённой пирамиды. Делим полученные объёмы в заданном порядке.'),
          cues: solidCues,
        },
      ],
      answerTex: answer,
      cues: solidCues,
      warnings: [],
    },
  };
}

export function solveVolumeRatio(input: SolveInput): SolveOutcome {
  const targets = (['numerator', 'denominator'] as const).map((key) => input.targetSlots?.[key]);
  if (!targets[0] || !targets[1]) return { ok: false, error: tr('Выберите оба тела, объёмы которых сравниваются') };
  const bodies = targets.map((id) => bodyOf(input, id!));
  const refusal = bodies.find((body) => typeof body === 'string');
  if (typeof refusal === 'string') return { ok: false, error: refusal };
  const [numerator, denominator] = bodies as Body[];
  const same = numerator.id === denominator.id;
  const operations = new CoordinateOperations(input);
  const verticesOf = (body: Body) =>
    body.sourcePoints ??
    body.faces
      .flat()
      .filter((p, i, all) => all.findIndex((q) => vEq(p, q)) === i)
      .map((position) => input.allPoints?.find((p) => vEq(p.position, position)));
  const vertices = [verticesOf(numerator), verticesOf(denominator)];
  const partition =
    !same && vertices.every((points) => points.every((p) => p))
      ? coordinateVolumePartition(vertices[0] as Pt[], vertices[1] as Pt[])
      : null;
  if (partition) {
    const homothetic = partition.cut.length > 3;
    const step = homothetic ? 'volume-homothetic-pyramid' : 'volume-determinant-ratio';
    const checked = operations.volumePartition(partition, step);
    const [apex, ...ends] = checked.whole;
    const name = (p: Pt) => escapeName(p.name);
    const arrow = (p: Pt) => `\\overrightarrow{${name(apex)}${name(p)}}`;
    const smallFirst = vertices[0].some((p) => p?.id === apex.id);
    const weight = smallFirst ? checked.fraction : radSub(RAD_ONE, checked.fraction);
    const other = smallFirst ? radSub(RAD_ONE, checked.fraction) : checked.fraction;
    const ratio = radDiv(weight, other)!;
    const quotient = `\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(ratio)}`;
    const cues: Cue[] = [
      { kind: 'body', id: numerator.id, color: 'a' },
      { kind: 'body', id: denominator.id, color: 'b' },
    ];
    if (homothetic) {
      const scale = factorTex(checked.shares[0]);
      const base = traversalForDisplay(ends, (p) => [p.name, p.id]);
      const cut = base.map((point) => checked.cut[ends.indexOf(point)]);
      const whole = 'V_{' + abbreviatedName([apex, ...base].map(name)) + '}';
      const small = (smallFirst ? numerator : denominator).volumeTex;
      const remainder = (smallFirst ? denominator : numerator).volumeTex;
      const fractionTex = radToTex(checked.fraction);
      const remainderTex = radToTex(radSub(RAD_ONE, checked.fraction));
      const contour = (points: readonly Pt[], color: 'a' | 'b'): Cue => ({
        kind: 'polygon',
        points: points.map((point) => point.position),
        ...(points.length <= 6 ? { label: points.map((point) => displayName(point.name)).join('') } : {}),
        color,
        filled: true,
      });
      const correspondences = (cut.length <= 6 ? cut : cut.slice(0, 1)).map((p, i) => arrow(p) + '=' + scale + '\\,' + arrow(base[i]));
      return {
        ok: true,
        solution: {
          coordinateOperations: operations.evidence(),
          question: tr('Отношение объёмов'),
          steps: [
            {
              id: step,
              title: tr('Подобие пирамид'),
              lines: [...correspondences, '\\dfrac{' + small + '}{' + whole + '}=\\left(' + scale + '\\right)^3=' + fractionTex],
              note: tr(
                'По разностям координат проверяем один коэффициент для всех векторов от вершины к точкам сечения. Гомотетия с центром в вершине переводит основание в сечение. Поэтому объёмы подобных пирамид относятся как куб коэффициента.',
              ),
              cues: [
                { kind: 'point', at: apex.position, label: displayName(apex.name), color: 'aux' },
                contour(cut, smallFirst ? 'a' : 'b'),
                contour(base, smallFirst ? 'b' : 'a'),
                ...ends.map((point): Cue => ({ kind: 'segment', from: apex.position, to: point.position, color: 'aux' })),
              ],
            },
            {
              id: 'volume-ratio',
              title: tr('Отношение объёмов'),
              lines: [
                '\\dfrac{' + remainder + '}{' + whole + '}=1-' + fractionTex + '=' + remainderTex,
                numerator.volumeTex + ':' + denominator.volumeTex + '=' + radToTex(weight) + ':' + radToTex(other),
                quotient,
              ],
              note: tr(
                'Оставшаяся часть дополняет малую пирамиду до всей пирамиды. Вычитаем найденную долю из единицы и сохраняем заданный порядок объёмов.',
              ),
              cues,
            },
          ],
          answerTex: quotient,
          cues,
          warnings: [],
        },
      };
    }
    const whole = `V_{${abbreviatedName(checked.whole.map(name))}}`;
    const small = `V_{${abbreviatedName(checked.small.map(name))}}`;
    const remainder = `V_{${abbreviatedName(checked.remainder.map(name))}}`;
    const affine = prepareAffineCoordinates(input, [...checked.whole, ...checked.cut]);
    return {
      ok: true,
      solution: {
        coordinateOperations: operations.evidence(),
        ...(affine ? { coordinateFrame: 'affine' as const } : {}),
        question: tr('Отношение объёмов'),
        steps: [
          ...(affine?.steps() ?? coordinateSteps(input, [...checked.whole, ...checked.cut])),
          {
            id: 'volume-determinant-ratio',
            title: tr('Отношение определителей'),
            lines: [
              ...checked.cut.map((p, i) => `${arrow(p)}=${factorTex(checked.shares[i])}\\,${arrow(ends[i])}`),
              `\\Delta=\\det(${ends.map(arrow).join(',')})`,
              `\\delta=\\det(${checked.cut.map(arrow).join(',')})`,
              `\\delta=${checked.shares.map(factorTex).join('\\cdot')}\\,\\Delta`,
              `\\dfrac{${small}}{${whole}}=\\dfrac{|\\delta|}{|\\Delta|}=${radToTex(checked.fraction)}`,
            ],
            note: tr(
              'В одном и том же базисе объёмы тетраэдров пропорциональны модулям определителей трёх векторов из общей вершины. Из столбцов малого определителя выносим доли рёбер. Общий определитель и множитель, зависящий от базиса, сокращаются.',
            ),
            cues,
          },
          {
            id: 'volume-ratio',
            title: tr('Отношение объёмов'),
            lines: [
              `${remainder}=${whole}-${small}`,
              `${numerator.volumeTex}:${denominator.volumeTex}=${radToTex(weight)}:${radToTex(other)}`,
              quotient,
            ],
            note: tr(
              'Внутренние точки трёх рёбер, выходящих из одной вершины, отсекают тетраэдр при этой вершине. Два выпуклых тела заполняют исходный тетраэдр без наложений; доля остатка равна единице минус найденная доля. Сохраняем порядок тел в отношении.',
            ),
            cues,
          },
        ],
        answerTex: quotient,
        cues,
        warnings: [],
      },
    };
  }
  if (!same && vertices.every((points) => points.every((point) => point !== undefined))) {
    const tetrahedra = affineTetrahedraRatio(input, [numerator, denominator], vertices as Pt[][]);
    if (tetrahedra) return tetrahedra;
    const first = { ...numerator, vertices: vertices[0] as Pt[] };
    const second = { ...denominator, vertices: vertices[1] as Pt[] };
    const cornerCuts = coordinateTetrahedronCutRatio(input, first, second);
    if (cornerCuts) return cornerCuts;
    const cutPrism = coordinatePrismCutRatio(input, first, second);
    if (cutPrism) return cutPrism;
    const cutFrustum = frustumCutRatio(input, first, second, operations);
    if (cutFrustum) return cutFrustum;
    const sharedHeight = coordinatePrismRatio(
      input,
      first,
      second,
      `\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}`,
      operations,
    );
    if (sharedHeight) return sharedHeight;
  }
  const measured = (same ? [numerator] : [numerator, denominator]).map((body, index) => ({
    body,
    outcome: solvePolyhedronMeasure(
      { ...input, faces: body.faces.map((face) => [...face]), surfaceError: null },
      'volume',
      operations,
      index === 0 ? '-numerator' : '-denominator',
      body.sourcePoints,
    ),
  }));
  for (const { outcome } of measured) if (!outcome.ok) return outcome;
  const [first, second] = measured.map(({ outcome }) => (outcome.ok ? outcome.solution : null)!);
  const [vNumerator, vDenominator] = (same ? [numerator, numerator] : [numerator, denominator]).map(
    (body) => measuresOfPolyhedron(body.faces)!.volume,
  );
  const ratio = same ? null : radDiv(vNumerator, vDenominator);
  if (!same && ratio === null) return { ok: false, error: tr('Отношение объёмов этих тел не записывается точным числом') };

  // The steps that measure one body keep their own identity: `-numerator` and `-denominator` tell two bodies' volume steps apart.
  const own = (solution: typeof first, body: Body): SolutionStep[] =>
    solution.steps.map((step) => (step.id.startsWith('polyhedron-') ? { ...step, title: `${body.name}: ${step.title}` } : step));
  const stepsOf = same ? own(first, numerator) : combine(own(first, numerator), own(second, denominator));
  // Shared steps (frame, vertices) come first, then each body's volume steps in its own order.
  const shared = stepsOf.filter((step) => !step.id.startsWith('polyhedron-'));
  const volumeSteps = stepsOf.filter((step) => step.id.startsWith('polyhedron-'));
  const cues: Cue[] = same
    ? [{ kind: 'body', id: numerator.id, color: 'result' }]
    : [
        { kind: 'body', id: numerator.id, color: 'a' },
        { kind: 'body', id: denominator.id, color: 'b' },
      ];
  const quotient = same
    ? `\\dfrac{${numerator.volumeTex}}{${numerator.volumeTex}}=1`
    : `\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(ratio!)}`;
  const last: SolutionStep = {
    id: 'volume-ratio',
    title: tr('Отношение объёмов'),
    lines: same
      ? [quotient]
      : [`\\dfrac{${numerator.volumeTex}}{${denominator.volumeTex}}=${radToTex(vNumerator)}:${radToTex(vDenominator)}`, quotient],
    note: same
      ? tr('Тело названо дважды, поэтому отношение его объёма к самому себе равно единице.')
      : tr('Подставляем найденные объёмы и сокращаем дробь.'),
    cues,
  };
  return {
    ok: true,
    solution: {
      coordinateOperations: operations.evidence(),
      question: tr('Отношение объёмов'),
      steps: [...shared, ...volumeSteps, last],
      answerTex: quotient,
      cues,
      warnings: [],
    },
  };
}
