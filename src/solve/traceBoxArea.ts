/** Read adjacent side vectors from the checked edge shares of a box section. */
import { tr } from '../i18n/messages';
import { polygonArea } from '../geometry/section';
import { displayName, escapeName, radToTex, valueInContextTex, vecToTex } from '../math/format';
import { RAD_ONE, RAD_ZERO, radAdd, radCmp, radDiv, radEq, radMul, radNeg, radSign, radSquare, radSub } from '../math/rad';
import { v3, vAdd, vCross, vEq, vIsZero, vLen, vScale, vSub, vTriple, type V3 } from '../math/vec3';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { edgesOf, type FigureReading } from './figureParallels';
import { areaFromVectorLines, crossDeterminantTex, lengthDerivation, vectorTex, type PolygonLabel } from './helpers';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import { templateCoordinateSteps } from './templateCoordinates';
import { segmentCue } from './tracePrimitives';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

function edgePlacement(position: V3, from: Pt, to: Pt, route: ConstructionRoute, proof: ConstructionRatios) {
  const entry = route.known.find(({ point }) => vEq(point.position, position));
  const derived = proof.ratios.find(({ corner }) => vEq(corner.position, position));
  if (entry?.how.kind === 'vertex' && vEq(position, to.position)) return { share: RAD_ONE };
  const placement = derived ?? (entry?.how.kind === 'given' ? { edge: entry.how.on, t: entry.how.share } : null);
  if (!placement) return null;
  const [a, b] = placement.edge.map((point) => point.position);
  const share =
    vEq(a, from.position) && vEq(b, to.position)
      ? placement.t
      : vEq(a, to.position) && vEq(b, from.position)
        ? radSub(RAD_ONE, placement.t)
        : null;
  if (
    !share ||
    radSign(share) <= 0 ||
    radCmp(share, RAD_ONE) >= 0 ||
    !vEq(vAdd(from.position, vScale(vSub(to.position, from.position), share)), position)
  )
    return null;
  const closing = derived?.closing;
  return { share, redundantClosing: closing?.shareStarts.some((start) => vEq(start.position, from.position)) ? closing.id : undefined };
}

function sectionSideCues(polygon: readonly V3[], labels: readonly PolygonLabel[], sides: readonly number[]): Cue[] {
  return [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    ...sides.map((index): Cue => ({
      kind: 'vector',
      from: polygon[0],
      to: polygon[index],
      label: labels[0].display + labels[index].display,
      color: index === sides[0] ? 'a' : 'b',
    })),
  ];
}

/** Every vertex of a corner cut is placed on a distinct native edge incident to the same vertex. */
export function traceBoxTriangleArea(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): { steps: SolutionStep[]; redundantClosings: string[] } | null {
  if (!figure || !['box', 'cube'].includes(figure.templateId) || polygon.length !== 3 || proof.missing.length) return null;
  const native = figure.vertices.flatMap((position) => input.allPoints?.find((point) => vEq(point.position, position)) ?? []);
  if (native.length !== figure.vertices.length) return null;
  const edges = edgesOf(figure);
  for (const [originIndex, origin] of native.entries()) {
    const ends = edges.flatMap(([a, b]) => (a === originIndex ? [native[b]] : b === originIndex ? [native[a]] : []));
    const located = polygon.map((position) =>
      ends.flatMap((end) => {
        const placed = edgePlacement(position, origin, end, route, proof);
        const edge = vSub(end.position, origin.position);
        const length = vLen(edge);
        return placed && length ? [{ ...placed, end, edge, length, distance: radMul(length, placed.share) }] : [];
      }),
    );
    if (located.some((placements) => placements.length !== 1)) continue;
    const [first, second, third] = located.map(([placement]) => placement);
    if (new Set([first.end, second.end, third.end]).size !== 3) continue;
    const orientation = radSign(vTriple(first.edge, second.edge, third.edge));
    if (orientation === 0) continue;
    // The determinant for the cross product uses a right-handed basis.
    const basis = orientation > 0 ? [first, second, third] : [first, third, second];
    const sideVector = (end: typeof first) => {
      const [x, y, z] = basis.map((entry) => (entry === first ? radNeg(first.distance) : entry === end ? end.distance : RAD_ZERO));
      return v3(x, y, z);
    };
    const u = sideVector(second);
    const v = sideVector(third);
    const cross = vCross(u, v);
    if (vIsZero(cross)) continue;

    const premises = templateCoordinateSteps(input, [origin]).steps;
    if (!premises.some(({ id }) => id === 'coordinate-frame')) return null;
    const originTex = escapeName(origin.name);
    const displacement = (index: number) => originTex + labels[index].tex;
    const directedSide = (index: number) => `\\overrightarrow{${labels[0].tex}${labels[index].tex}}`;
    const directionNames = basis.map(({ end }) => displayName(origin.name) + displayName(end.name));
    const cues = sectionSideCues(polygon, labels, [1, 2]);
    const area = areaFromVectorLines('u', 'S', cross, true);
    return {
      redundantClosings: [first, second, third].flatMap(({ redundantClosing }) => redundantClosing ?? []),
      steps: [
        ...premises
          .filter(({ id }) => id !== 'coordinate-frame' && id !== 'coordinate-box')
          .map((step) => ({
            ...step,
            id: `traces-${step.id}`,
          })),
        {
          id: 'traces-corner-triangle-vectors',
          title: tr('Векторы сторон треугольного сечения'),
          lines: [
            ...[first, second, third].map(({ share, length, distance }, index) => {
              const tex = radToTex(distance);
              const factor = radCmp(share, RAD_ONE) === 0 ? '' : `${radToTex(share)}\\cdot${valueInContextTex(length, 'factor')}=`;
              return `${displacement(index)}=${factor}${tex}`;
            }),
            ...[1, 2].flatMap((index) => [
              `${directedSide(index)}=\\overrightarrow{${displacement(index)}}-\\overrightarrow{${displacement(0)}}`,
              `${directedSide(index)}=${vecToTex(index === 1 ? u : v)}`,
            ]),
            `\\vec{u}=${directedSide(1)}\\times${directedSide(2)}`,
          ],
          note: tr(
            'Сечение построено методом следов. Для площади направляем единичные векторы i, j, k соответственно вдоль взаимно перпендикулярных рёбер {{0}}, {{1}}, {{2}}. Доли этих рёбер дают длины от общей вершины, а разности направленных отрезков — компоненты сторон.',
            directionNames,
          ),
          cues: [
            ...cues,
            { kind: 'point', at: origin.position, label: displayName(origin.name), color: 'aux' },
            ...basis
              .flatMap(({ end }, index): Cue[] => [
                { kind: 'segment', from: origin.position, to: end.position, label: directionNames[index], color: 'aux' },
                { kind: 'point', at: end.position, label: displayName(end.name), color: 'aux' },
              ])
              .filter((cue) => cue.kind !== 'point' || !polygon.some((position) => vEq(position, cue.at))),
          ],
        },
        {
          id: 'section-area',
          title: tr('Площадь сечения'),
          lines: [`\\vec{u}=${crossDeterminantTex(u, v)}`, ...area.lines],
          note: tr('Длина векторного произведения двух сторон равна удвоенной площади треугольника.'),
          cues,
        },
      ],
    };
  }
  return null;
}

export function traceBoxArea(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  if (!figure || !['box', 'cube'].includes(figure.templateId) || polygon.length !== 4 || proof.missing.length) return null;
  const vertices = figure.vertices.map((position) => input.allPoints?.find((point) => vEq(point.position, position)));
  if (vertices.some((point) => !point)) return null;
  const native = vertices as Pt[];
  const [origin, , , , summit] = native;
  const vertical = vSub(summit.position, origin.position);
  const placed = polygon.map((position) => {
    const corner = native.findIndex(({ position: at }, index) => index < 4 && vEq(at, { ...position, z: RAD_ZERO }));
    if (corner < 0) return null;
    const low = native[corner].position;
    const high = native[corner + 4].position;
    if (vEq(position, low)) return { corner, share: RAD_ZERO };
    if (vEq(position, high)) return { corner, share: RAD_ONE };

    const placement = edgePlacement(position, native[corner], native[corner + 4], route, proof);
    return placement ? { corner, share: placement.share } : null;
  });
  const [first, next, opposite, last] = placed;
  if (!first || !next || !opposite || !last || new Set(placed.map((point) => point?.corner)).size !== 4) return null;
  if (Math.abs(first.corner - next.corner) === 2 || Math.abs(first.corner - last.corner) === 2) return null;
  const sideVector = (end: typeof first) =>
    vAdd(vSub(native[end.corner].position, native[first.corner].position), vScale(vertical, radSub(end.share, first.share)));
  const u = sideVector(next);
  const v = sideVector(last);
  const cross = vCross(u, v);
  if (
    vIsZero(cross) ||
    !vEq(vSub(polygon[1], polygon[0]), u) ||
    !vEq(vSub(polygon[3], polygon[0]), v) ||
    !vEq(vSub(polygon[2], polygon[3]), u) ||
    !vEq(vSub(polygon[2], polygon[1]), v)
  )
    return null;

  const frame = templateCoordinateSteps(input, [origin]).steps.filter(({ id }) => id !== 'coordinate-box');
  if (!frame.some(({ id }) => id === 'coordinate-frame')) return null;
  const sideName = (index: number) => `\\overrightarrow{${labels[0].tex}${labels[index].tex}}`;
  const direction = vectorTex(origin, summit);
  const side = (index: number, corner: typeof first, directionValue: V3) => {
    const flat = vectorTex(native[first.corner], native[corner.corner]);
    const lift = radCmp(corner.share, first.share);
    const expansion = lift ? `${flat}+\\left(${radToTex(corner.share)}-${radToTex(first.share)}\\right)${direction}` : flat;
    return [`${sideName(index)}=${expansion}`, `${sideName(index)}=${vecToTex(directionValue)}`];
  };
  const cues = sectionSideCues(polygon, labels, [1, 3]);
  const product = '\\vec u';
  const norm = lengthDerivation(product, cross, true);
  return [
    ...frame.map((step) => ({ ...step, id: `traces-${step.id}` })),
    {
      id: 'traces-section-side-vectors',
      title: tr('Соседние стороны сечения'),
      lines: [...side(1, next, u), ...side(3, last, v)],
      note: tr(
        'Из найденных долей берём разность высот вдоль {{0}}. Горизонтальная составляющая каждой стороны равна вектору между основаниями её боковых рёбер.',
        [displayName(origin.name) + displayName(summit.name)],
      ),
      cues: [
        ...cues,
        ...[first, next, last].map(({ corner }): Cue => ({
          kind: 'segment',
          from: native[corner].position,
          to: native[corner + 4].position,
          color: 'aux',
        })),
      ],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [`${product}=${sideName(1)}\\times${sideName(3)}=${vecToTex(cross)}`, ...norm.lines, `S=|${product}|=${norm.value.tex}`],
      note: tr(
        'Следы в противоположных гранях параллельны, поэтому сечение — параллелограмм. Его площадь равна длине векторного произведения соседних сторон.',
      ),
      cues,
    },
  ];
}

/** Two checked fractions on lateral edges supply the transverse displacement between parallel face traces. */
export function traceBoxTrapezoidArea(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  if (!figure || (figure.templateId !== 'box' && figure.templateId !== 'cube') || polygon.length !== 4) return null;
  const vertices = figure.vertices.flatMap((position) => input.allPoints?.find((point) => vEq(point.position, position)) ?? []);
  if (vertices.length !== 8) return null;
  const base = vertices.slice(0, 4);
  const top = vertices.slice(4);
  const [origin, east, , north] = base;
  const rise = vSub(top[0].position, origin.position);
  const vertical = vectorTex(origin, top[0]);
  const edges = edgesOf(figure);
  const frame = templateCoordinateSteps(input, [origin]).steps.filter(({ id }) => !/^coordinate-box(?:-|$)/.test(id));
  if (!frame.some(({ id }) => id === 'coordinate-frame')) return null;
  const matches = ([from, to]: readonly [V3, V3], first: number, second: number) =>
    (vEq(from, polygon[first]) && vEq(to, polygon[second])) || (vEq(to, polygon[first]) && vEq(from, polygon[second]));
  const side = (from: number, to: number) => labels[from].tex + labels[to].tex;
  const arrow = (from: number, to: number) => `\\overrightarrow{${side(from, to)}}`;
  const area = polygonArea(polygon);
  for (const [start, at] of polygon.entries()) {
    const lower = base.findIndex(({ position }) => vEq(position, { ...at, z: origin.position.z }));
    if (lower < 0) continue;
    const placement = edgePlacement(at, base[lower], top[lower], route, proof);
    if (!placement) continue;
    for (const direction of [1, -1]) {
      const end = (start + direction + 4) % 4;
      const across = (start - direction + 4) % 4;
      const fourth = (start + 2) % 4;
      const comparison = proof.similarities.find(
        ({ first, second, k }) => matches(first, across, fourth) && matches(second, start, end) && radSign(k) > 0 && !radEq(k, RAD_ONE),
      );
      if (!comparison) continue;
      const other = base.findIndex(({ position }) => vEq(position, { ...polygon[across], z: origin.position.z }));
      if (other < 0 || other === lower) continue;
      const acrossPlacement = edgePlacement(polygon[across], base[other], top[other], route, proof);
      if (!acrossPlacement) continue;
      const roof = radEq(polygon[end].z, top[lower].position.z);
      const layer = roof ? top : base;
      const shift = roof ? 4 : 0;
      const withinLayer = edges.flatMap(([a, b]) => (a === lower + shift ? [b - shift] : b === lower + shift ? [a - shift] : []));
      const placementOnLayer = withinLayer.flatMap((index) => {
        if (!layer[index]) return [];
        const span = edgePlacement(polygon[end], layer[lower], layer[index], route, proof);
        return span ? [{ along: index, span }] : [];
      })[0];
      if (!placementOnLayer) continue;
      const { along, span } = placementOnLayer;
      const lift = roof ? radSub(RAD_ONE, placement.share) : radNeg(placement.share);
      const separation = radSub(acrossPlacement.share, placement.share);
      const u = vAdd(vScale(vSub(layer[along].position, layer[lower].position), span.share), vScale(rise, lift));
      const v = vAdd(vSub(base[other].position, base[lower].position), vScale(rise, separation));
      const ratio = comparison.k;
      const product = vCross(u, v);
      const norm = lengthDerivation('\\vec u', product, true);
      const factor = radDiv(radAdd(RAD_ONE, ratio), radAdd(RAD_ONE, RAD_ONE))!;
      if (
        !vEq(u, vSub(polygon[end], at)) ||
        !vEq(v, vSub(polygon[across], at)) ||
        !vEq(vScale(u, ratio), vSub(polygon[fourth], polygon[across])) ||
        !radEq(area.underRoot, radMul(radSquare(factor), norm.value.underRoot))
      )
        continue;

      const fromShare = valueInContextTex(placement.share, 'subtrahend');
      const liftShare = roof ? `1-${fromShare}` : `-${fromShare}`;
      const separationShare = `${radToTex(acrossPlacement.share)}-${fromShare}`;
      const lengths = [east, north, top[0]].map((point) => {
        const length = vLen(vSub(point.position, origin.position));
        return length && `${escapeName(origin.name)}${escapeName(point.name)}=${radToTex(length)}`;
      });
      if (lengths.some((value) => !value)) continue;
      const witnesses: Cue[] = [
        { kind: 'polygon', points: [...polygon], color: 'aux' },
        ...polygon.map((position, index): Cue => ({ kind: 'point', at: position, label: labels[index].display, color: 'result' })),
        ...[
          [start, end],
          [across, fourth],
          [start, across],
        ].map(([from, to], index): Cue => ({
          kind: 'vector',
          from: polygon[from],
          to: polygon[to],
          label: labels[from].display + labels[to].display,
          color: index === 2 ? 'b' : 'a',
        })),
      ];
      const vectors = {
        id: 'traces-trapezoid-vectors',
        title: tr('Векторы сторон трапеции'),
        lines: [
          lengths.join(',\\quad '),
          `${arrow(start, end)}=${valueInContextTex(span.share, 'factor')}\\,${vectorTex(layer[lower], layer[along])}+\\left(${liftShare}\\right)${vertical}`,
          `${arrow(start, end)}=${vecToTex(u)}`,
          `${arrow(start, across)}=${vectorTex(base[lower], base[other])}+\\left(${separationShare}\\right)${vertical}`,
          `${arrow(start, across)}=${vecToTex(v)}`,
        ],
        note: tr('Из долей рёбер, найденных при построении, берём горизонтальное смещение и разность высот для каждой стороны.'),
        cues: [...witnesses, segmentCue(layer[lower], layer[along]), segmentCue(base[lower], base[other]), segmentCue(origin, top[0])],
      } satisfies SolutionStep;
      const metric = {
        id: 'section-area',
        title: tr('Площадь трапеции'),
        lines: [
          `\\dfrac{${side(across, fourth)}}{${side(start, end)}}=${radToTex(ratio)}`,
          `\\vec u=${arrow(start, end)}\\times ${arrow(start, across)}=${vecToTex(product)}`,
          ...norm.lines,
          `S=\\frac{1+${radToTex(ratio)}}2\\,|\\vec u|=${area.tex}`,
        ],
        note: tr(
          'Отношение оснований следует из подобия, использованного при построении. Модуль векторного произведения равен произведению первого основания на высоту. Умножаем его на полусумму долей оснований.',
        ),
        cues: witnesses,
        dependsOn: [vectors.id, comparison.step.id],
      } satisfies SolutionStep;
      if ([vectors, metric].some(({ lines }) => physicalRows(lines) > STEP_ROW_LIMIT)) continue;
      return [...frame.map((step) => ({ ...step, id: `traces-${step.id}` })), vectors, metric];
    }
  }
  return null;
}
