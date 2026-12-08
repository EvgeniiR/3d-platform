/** Read the height of a sloped strip from its verified lateral-edge shares. */
import { footOnLine, polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, radToTex, rootValue, valueInContextTex } from '../math/format';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ONE, radAdd, radEq, radMul, radNeg, radSign, radSqrt, radSquare, radSub, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { beyondEdge, vDot, vEq, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { freshPointName, type PolygonLabel } from './helpers';
import type { ConstructionRoute } from './sectionVertexRatios';
import { segmentCue, texPoint } from './tracePrimitives';
import { fitsNote, type Cue, type Pt, type SolutionStep } from './types';

type Ends = readonly [Pt, Pt];

interface StripReading {
  readonly lower: Ends;
  readonly upper: Ends;
  readonly lowerEdges: readonly [Ends, Ends];
  readonly shares: Rad;
  readonly polygon: readonly V3[];
  readonly labels: readonly PolygonLabel[];
}

const same = (a: Pt, b: Pt) => vEq(a.position, b.position);
const sameEdge = ([a, b]: Ends, [p, q]: Ends) => (same(a, p) && same(b, q)) || (same(a, q) && same(b, p));
const names = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const symbol = (points: readonly Pt[]) => points.map(texPoint).join('');
const mark = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: names([point]), color: 'aux' });

/** Relate the single reached edge directly to the given trace and close with the four actual face sides. */
function stripConstruction(route: ConstructionRoute, strip: StripReading, anchors: readonly Pt[]): SolutionStep[] | undefined {
  if (route.built.length !== 1) return;
  const [made] = route.built;
  const draw = made.how;
  if (made.kind !== 'corner' || draw.kind !== 'parallel' || draw.carrier.kind !== 'face') return;
  const at = strip.lower.findIndex((point) => vEq(point.position, made.at));
  if (at < 0) return;
  const placed = strip.lower[at],
    given = strip.lower[1 - at];
  const placedEdge = strip.lowerEdges[at],
    givenEdge = strip.lowerEdges[1 - at];
  const [placedBase, placedTop] = placedEdge,
    [givenBase, givenTop] = givenEdge;
  const authored = route.known.find(({ point }) => same(point, given))?.how;
  const face = draw.carrier.points;
  const direction = draw.named ?? draw.along;
  if (
    authored?.kind !== 'given' ||
    ![given, ...strip.upper].every((point) => anchors.some((anchor) => same(point, anchor))) ||
    !same(draw.through, given) ||
    !sameEdge(draw.on, placedEdge) ||
    !sameEdge(authored.on, givenEdge) ||
    face.length !== 4 ||
    ![...placedEdge, ...givenEdge].every((point) => face.some((p) => same(p, point))) ||
    ![strip.upper, [placedTop, givenTop] as const, [placedBase, givenBase] as const].some((edge) => sameEdge(direction, edge))
  )
    return;
  const [u, v] = [strip.upper[at], strip.upper[1 - at]];
  const contour = [u, v, given, placed];
  const parallel = symbol([given, placed]),
    ground = symbol([givenBase, placedBase]),
    base = symbol([u, v]);
  const part = (start: Pt, point: Pt, end: Pt) => `\\dfrac{${symbol([start, point])}}{${symbol([start, end])}}`;
  return [
    {
      id: 'traces-strip-lateral-face',
      title: tr('След в грани {{0}}', [names(face)]),
      note: tr(
        'Через {{0}} проводим параллель к {{1}} до встречи с ребром {{2}} в точке {{3}}. Направление {{1}} совпадает с направлением ребра {{4}} секущей плоскости. В параллелограмме {{5}} параллель переносит долю с одного бокового ребра на другое.',
        [names([given]), names([givenBase, placedBase]), names(placedEdge), names([placed]), names([u, v]), names(face)],
      ),
      lines: [
        `${parallel}\\parallel ${ground}\\parallel ${base},\\quad ${symbol([placed])}\\in[${symbol(placedEdge)}]`,
        `${part(placedBase, placed, placedTop)}=${part(givenBase, given, givenTop)}=${radToTex(strip.shares)}`,
      ],
      cues: [
        { kind: 'polygon', points: face.map((point) => point.position), color: 'aux' },
        segmentCue(...placedEdge),
        segmentCue(...givenEdge),
        segmentCue(given, placed, 'result'),
        mark(placed),
      ],
      definedPoints: [names([placed])],
    },
    {
      id: 'traces-strip-contour',
      title: tr('Замыкаем многоугольник сечения'),
      note: tr(
        'Следы {{0}} замыкают контур сечения. Сторона {{1}} равна {{2}} как противоположная сторона параллелограмма {{3}}. Она также равна и параллельна противоположной стороне {{4}}, поэтому сечение — параллелограмм.',
        [
          contour.map((point, i) => names([point, contour[(i + 1) % 4]])).join(', '),
          names([given, placed]),
          names([givenTop, placedTop]),
          names([given, placed, placedTop, givenTop]),
          names([u, v]),
        ],
      ),
      lines: [
        `${parallel}=${symbol([givenTop, placedTop])}=${base},\\quad ${parallel}\\parallel ${base}`,
        `${symbol(contour)}\\text{ — ${tr('параллелограмм')}}`,
      ],
      cues: [
        { kind: 'polygon', points: contour.map((point) => point.position), color: 'result', filled: true },
        ...contour.map((point, i) => segmentCue(point, contour[(i + 1) % 4], 'result')),
      ],
      dependsOn: ['traces-strip-lateral-face'],
    },
  ];
}

export function tracePrismParallelogramHeight(
  strip: StripReading,
  angle: number,
  route: ConstructionRoute,
  occupied: readonly Pt[],
  anchors: readonly Pt[],
): { steps: SolutionStep[]; construction?: SolutionStep[] } | undefined {
  const [point] = strip.lower;
  const [a, d] = strip.upper;
  const [edge] = strip.lowerEdges;
  const [bottom, projection] = edge;
  const baseDirection = vSub(d.position, a.position),
    horizontal = vSub(projection.position, a.position);
  const lateral = vSub(projection.position, bottom.position);
  const mainSide = radSqrt(vLenSq(horizontal)),
    base = radSqrt(vLenSq(baseDirection)),
    fullHeight = radSqrt(vLenSq(lateral));
  if (!mainSide || !base || !fullHeight) return;
  const cosine = radMul(radMul(mainSide, base), cosDeg(rat(angle)));
  const dot = vDot(horizontal, baseDirection);
  if (!radEq(dot, cosine) && !radEq(dot, radNeg(cosine))) return;
  const degree = radEq(dot, cosine) ? angle : 180 - angle;
  const sine = sinDeg(rat(degree));
  const groundLeg = radMul(mainSide, sine);
  const remaining = radSub(RAD_ONE, strip.shares),
    verticalLeg = radMul(remaining, fullHeight);
  const foot = footOnLine(projection.position, a.position, d.position);
  if (!foot || radSign(groundLeg) <= 0 || radSign(verticalLeg) <= 0) return;
  const across = vSub(projection.position, foot),
    vertical = vSub(point.position, projection.position);
  const heightSquared = radAdd(radSquare(groundLeg), radSquare(verticalLeg));
  const area = polygonArea(strip.polygon);
  if (
    !radEq(vLenSq(across), radSquare(groundLeg)) ||
    !radEq(vLenSq(vertical), radSquare(verticalLeg)) ||
    !radEq(vLenSq(vSub(point.position, foot)), heightSquared) ||
    !vEq(vertical, vScale(lateral, radNeg(remaining))) ||
    radSign(vDot(across, vertical)) !== 0 ||
    radSign(vDot(vertical, baseDirection)) !== 0 ||
    !radEq(area.underRoot, radMul(radSquare(base), heightSquared))
  )
    return;
  const existing = occupied.find(({ position }) => vEq(position, foot));
  const reserved = [...occupied, ...strip.labels.map(({ display }) => ({ name: display }))];
  const h: Pt = existing ?? { id: 'traces-strip-altitude-foot', name: freshPointName(reserved, ['H', 'T', 'F']), position: foot };
  const plane = [a, projection, d];
  const topSide = symbol([a, d]),
    horiz = symbol([projection, h]),
    vert = symbol([projection, point]),
    height = symbol([point, h]);
  const heightValue = rootValue(heightSquared);
  const positivePower = (value: Rad) => valueInContextTex(value, 'power-base') + '^2';
  const notes = tr(
    'Опустим из {{0}} перпендикуляр {{1}} на прямую {{2}} в верхнем основании. Ребро {{3}} перпендикулярно основанию, поэтому по теореме о трёх перпендикулярах {{4}} — высота сечения. Угол {{5}} находим по равенству верхнего и нижнего оснований.',
    [names([projection]), names([projection, h]), names([a, d]), names(edge), names([point, h]), names([projection, a, d])],
  );
  const extension = beyondEdge({ from: a.position, to: d.position }, foot);
  const cues: Cue[] = [
    { kind: 'polygon', points: [...strip.polygon], color: 'aux' },
    segmentCue(a, d, 'a'),
    segmentCue(projection, h, 'a'),
    segmentCue(projection, point, 'b'),
    segmentCue(point, h, 'b'),
    mark(projection),
    mark(h),
    { kind: 'angle', at: projection.position, toward1: point.position, toward2: foot, color: 'b' },
    ...(extension
      ? [{ kind: 'segment' as const, from: extension === 'from' ? a.position : d.position, to: foot, dashed: true, color: 'aux' as const }]
      : []),
  ];
  const proposed = stripConstruction(route, strip, anchors);
  const fits = ({ note, lines }: SolutionStep) => !!note && fitsNote(note) && physicalRows(lines) <= STEP_ROW_LIMIT;
  const construction = proposed?.every(fits) ? proposed : undefined;
  const steps: SolutionStep[] = [
    {
      id: 'traces-strip-height-construction',
      title: tr('Высота сечения'),
      note: notes,
      lines: [
        `${horiz}\\perp ${topSide},\\quad ${symbol(edge)}\\perp (${symbol(plane)})\\quad\\Rightarrow\\quad ${height}\\perp ${topSide}`,
        `\\angle ${symbol([projection, a, d])}=${degree}^{\\circ}`,
        `${horiz}=${symbol([a, projection])}\\sin ${degree}^{\\circ}=${radToTex(mainSide)}\\cdot${radToTex(sine)}=${radToTex(groundLeg)}`,
        `${vert}=\\left(1-${radToTex(strip.shares)}\\right)${symbol(edge)}=${radToTex(remaining)}\\cdot${radToTex(fullHeight)}=${radToTex(verticalLeg)}`,
      ],
      cues,
      ...(!existing ? { definedPoints: [displayName(h.name)] } : {}),
      ...(construction ? { dependsOn: ['traces-strip-contour'] } : {}),
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      note: tr(
        'Возьмём {{0}} за начало координат в плоскости треугольника {{1}}. Направим оси вдоль {{2}} и вверх. Из двух компонент получаем длину высоты и умножаем её на сторону параллелограмма {{3}}.',
        [names([h]), names([h, projection, point]), names([h, projection]), names([a, d])],
      ),
      lines: [
        `\\overrightarrow{${symbol([h, point])}}=\\left(${horiz};-${vert}\\right)=\\left(${radToTex(groundLeg)};${radToTex(radNeg(verticalLeg))}\\right)`,
        `${height}=\\sqrt{${horiz}^2+${vert}^2}=\\sqrt{${positivePower(groundLeg)}+${positivePower(verticalLeg)}}=${heightValue.tex}`,
        `S=${topSide}\\cdot${height}=${radToTex(base)}\\cdot${valueInContextTex(heightValue, 'factor')}=${area.tex}`,
      ],
      cues,
      dependsOn: ['traces-strip-height-construction'],
    },
  ];
  if (steps.every(fits)) return { steps, ...(construction ? { construction } : {}) };
}
