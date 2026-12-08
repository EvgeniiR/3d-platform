import { polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, radAdd, radCmp, radDiv, radEq, radFromInt, radMul, radSign, radSqrt, radSquare, radSub, type Rad } from '../math/rad';
import { vAdd, vCentroid, vEq, vLen, vLenSq, vMid, vScale, vSub, type V3 } from '../math/vec3';
import { divisionParameterReading } from './constructedPoints';
import type { PointDef } from '../model/types';
import type { FigureReading } from './figureParallels';
import { freshPointName, type PolygonLabel } from './helpers';
import type { ConstructionRoute } from './sectionVertexRatios';
import { segmentCue } from './tracePrimitives';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

const two = radFromInt(2);
const three = radFromInt(3);
const plain = (...points: Pt[]) => points.map(({ name }) => displayName(name)).join('');
const tex = (...points: Pt[]) => points.map(({ name }) => escapeName(name)).join('');
const mark = (point: Pt, color: Cue['color'] = 'aux'): Cue => ({ kind: 'point', at: point.position, label: plain(point), color });
const divided = (numerator: string, denominator: string) => `\\dfrac{${numerator}}{${denominator}}`;

/** Both readings of a lateral cut use the original base, height and authored edge share. */
export function triangularPyramidReferenceFrame(
  input: SolveInput,
  figure: FigureReading,
  native: readonly Pt[],
  reference: readonly Pt[],
  definitions: ReadonlyMap<string, PointDef>,
) {
  const params = input.scene?.template?.params;
  if (
    figure.templateId !== 'pyramid' ||
    figure.n !== 3 ||
    !params ||
    reference.length !== 3 ||
    (params.baseMeasure && params.baseMeasure !== 'side') ||
    (params.heightMode && params.heightMode !== 'height') ||
    (params.volumeUnknown && params.volumeUnknown !== 'none')
  )
    return null;

  const [a, b] = native.slice(0, 3).filter(({ id }) => reference.some((point) => point.id === id));
  const apex = native[3];
  if (!a || !b || !apex) return null;
  const c = native.slice(0, 3).find(({ id }) => id !== a.id && id !== b.id)!;
  const k = reference.find(({ id }) => id !== a.id && id !== b.id)!;
  const definition = definitions.get(k.id);
  if (definition?.kind !== 'midpoint' && definition?.kind !== 'ratio' && definition?.kind !== 'on-line') return null;
  if (![definition.a, definition.b].includes(apex.id) || ![definition.a, definition.b].includes(c.id)) return null;
  const reading = divisionParameterReading(definition, definition.b === apex.id);
  if (
    !reading ||
    radSign(reading.t) <= 0 ||
    radCmp(reading.t, RAD_ONE) >= 0 ||
    !vEq(k.position, vAdd(apex.position, vScale(vSub(c.position, apex.position), reading.t)))
  )
    return null;

  const fAt = vMid(a.position, b.position),
    oAt = vCentroid([a.position, b.position, c.position]);
  const side = vLen(vSub(a.position, b.position)),
    height = vLen(vSub(apex.position, oAt));
  if (!side || !height) return null;
  const median = radDiv(radMul(side, radSqrt(three)!), two)!;
  return { a, b, c, apex, k, fAt, oAt, side, height, median, reading };
}

/** The native base median and the projection of the authored edge division form an altitude triangle. */
export function tracePyramidReferenceHeight(
  input: SolveInput,
  route: ConstructionRoute,
  given: GivenPlane,
  native: readonly Pt[],
  frame: NonNullable<ReturnType<typeof triangularPyramidReferenceFrame>>,
  homothety: { centre: Pt; corners: Pt[]; reference: Pt[]; scale: Rad },
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  expected: Rad,
): { contour: SolutionStep; steps: SolutionStep[] } | null {
  const {
    a,
    b,
    c,
    apex,
    k,
    fAt,
    oAt,
    side,
    height,
    median,
    reading: { t: part },
  } = frame;
  if (
    (given.form !== 'parallel-lines' && given.form !== 'parallel-plane') ||
    homothety.centre.id !== apex.id ||
    radCmp(homothety.scale, RAD_ONE) >= 0 ||
    (input.route?.kind === 'traces' && input.route.sections.length > 0)
  )
    return null;

  const anchor = homothety.corners.findIndex(({ id }) => id === given.through[0]?.id);
  if (anchor < 0) return null;
  const otherCorners = homothety.corners.filter((_, index) => index !== anchor);
  if (!otherCorners.every((corner) => route.built.some(({ kind, at }) => kind === 'corner' && vEq(at, corner.position)))) return null;
  const jAt = vAdd(oAt, vScale(vSub(c.position, oAt), part));
  const fromBaseCentre = radDiv(median, three)!;
  const run = radMul(radAdd(RAD_ONE, radMul(two, part)), fromBaseCentre);
  const rise = radMul(radSub(RAD_ONE, part), height);
  const slant = radSqrt(radAdd(radSquare(run), radSquare(rise)));
  const referenceArea = slant && radDiv(radMul(side, slant), two);
  const area = referenceArea && radMul(radSquare(homothety.scale), referenceArea);
  const sourceArea = polygonArea([a.position, b.position, k.position]).exact;
  if (
    !slant ||
    !referenceArea ||
    !area ||
    !sourceArea ||
    !radEq(referenceArea, sourceArea) ||
    !radEq(area, expected) ||
    !radEq(radSquare(slant), vLenSq(vSub(k.position, fAt)))
  )
    return null;

  const taken = [...(input.allPoints ?? []), ...route.known.map(({ point }) => point)];
  const fresh = (position: V3, preferred: string): Pt => {
    const name = freshPointName(taken, [preferred]);
    const point = { id: `trace-reference-height-${name}`, name, position };
    taken.push(point);
    return point;
  };
  const f = fresh(fAt, 'H'),
    o = fresh(oAt, 'O'),
    j = fresh(jAt, 'J');
  const base = tex(a, b),
    runLabel = tex(f, j),
    riseLabel = tex(k, j),
    heightLabel = tex(k, f);
  const reference = `S_{${tex(a, b, k)}}`,
    contour = labels.map(({ tex }) => tex).join('');
  const ratio = (at: number) => divided(tex(apex, homothety.corners[at]), tex(apex, homothety.reference[at]));
  const otherRatios = homothety.reference.flatMap((_, at) => (at === anchor ? [] : [ratio(at)]));
  const compare = (point: Pt) => segmentCue(apex, point, 'b');
  const referenceCue: Cue = {
    kind: 'polygon',
    points: [a.position, b.position, k.position],
    label: plain(a, b, k),
    filled: true,
    color: 'aux',
  };
  const section: Cue = {
    kind: 'polygon',
    points: [...polygon],
    label: labels.map(({ display }) => display).join(''),
    filled: true,
    color: 'result',
  };
  const landmarks = [a, b, c, k, apex].map((point) => mark(point));
  const heightDrawing: Cue[] = [
    ...landmarks,
    mark(f),
    mark(o),
    mark(j),
    referenceCue,
    segmentCue(a, b, 'aux'),
    segmentCue(c, f, 'b'),
    segmentCue(apex, o, 'aux'),
    segmentCue(k, j, 'b'),
    segmentCue(k, f, 'a'),
    { kind: 'angle', at: jAt, toward1: fAt, toward2: k.position, color: 'b' },
  ];
  const planeReason =
    given.form === 'parallel-lines'
      ? tr('Секущая плоскость параллельна двум пересекающимся прямым в плоскости ({{0}}), поэтому эти плоскости параллельны.', [
          plain(a, b, k),
        ])
      : tr('Секущая плоскость параллельна плоскости ({{0}}) по условию.', [plain(a, b, k)]);
  const contourStep: SolutionStep = {
    id: 'traces-close',
    title: tr('Построение сечения гомотетией'),
    definedPoints: otherCorners.map((point) => plain(point)),
    lines: [
      `\\alpha=${given.name.tex},\\quad \\alpha\\parallel (${tex(a, b, k)})`,
      `\\lambda=${ratio(anchor)}=${radToTex(homothety.scale)},\\quad ${otherRatios.join('=')}=\\lambda`,
      `\\alpha\\cap ${tex(...native)}=\\triangle ${contour}`,
    ],
    note: `${planeReason} ${tr(
      'Гомотетия с центром {{0}} переводит {{1}} в данную точку {{2}}, а две другие вершины — в {{3}}. Отрезки в боковых гранях замыкают контур сечения.',
      [
        plain(apex),
        plain(homothety.reference[anchor]),
        plain(homothety.corners[anchor]),
        otherCorners.map((point) => plain(point)).join(', '),
      ],
    )}`,
    cues: [...landmarks, ...homothety.corners.map((point) => mark(point, 'result')), referenceCue, section, ...[a, b, c].map(compare)],
  };
  const steps: SolutionStep[] = [
    {
      id: 'traces-reference-altitude-projection',
      title: tr('Построение высоты опорного треугольника'),
      definedPoints: [plain(f), plain(o), plain(j)],
      lines: [
        `${tex(c, f)}=${divided(`${base}\\sqrt3`, '2')}=${radToTex(median)},\\quad ${tex(o, f)}=${divided(tex(c, f), '3')}=${radToTex(fromBaseCentre)}`,
        `${tex(o, c)}=2${tex(o, f)},\\quad ${tex(apex, o)}=${radToTex(height)},\\quad ${riseLabel}\\parallel ${tex(apex, o)}`,
        `${divided(tex(o, j), tex(o, c))}=${divided(tex(apex, k), tex(apex, c))}=${radToTex(part)}`,
        `${riseLabel}=${divided(tex(c, k), tex(c, apex))}\\cdot ${tex(apex, o)}=${radToTex(rise)},\\quad ${runLabel}=${tex(f, o)}+${tex(o, j)}=${radToTex(run)}`,
        `${runLabel}\\perp ${base}\\quad\\Rightarrow\\quad ${heightLabel}\\perp ${base}`,
      ],
      note: tr(
        'Пусть {{0}} — середина {{1}}, а {{2}} — центр основания и проекция вершины {{3}}. Проекция точки {{4}} — точка {{5}} на медиане. При проекции доля на ребре сохраняется. Медиана перпендикулярна {{1}}, поэтому {{6}} — высота по теореме о трёх перпендикулярах.',
        [plain(f), plain(a, b), plain(o), plain(apex), plain(k), plain(j), plain(k, f)],
      ),
      cues: heightDrawing,
    },
    {
      id: 'traces-reference-area-1',
      title: tr('Площадь многоугольника {{0}}', [plain(a, b, k)]),
      lines: [
        `${heightLabel}=\\sqrt{${riseLabel}^2+${runLabel}^2}=\\sqrt{${valueInContextTex(rise, 'power-base')}^2+${valueInContextTex(run, 'power-base')}^2}=${radToTex(slant)}`,
        `${reference}=${divided(`${base}\\cdot ${heightLabel}`, '2')}=${divided(`${valueInContextTex(side, 'factor')}\\cdot ${valueInContextTex(slant, 'factor')}`, '2')}=${radToTex(referenceArea)}`,
      ],
      note: tr('Находим высоту {{0}} по теореме Пифагора и умножаем её на половину основания {{1}}.', [plain(k, f), plain(a, b)]),
      cues: heightDrawing,
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения при гомотетии'),
      lines: [
        `S_{${contour}}=\\lambda^2\\cdot ${reference}=${valueInContextTex(homothety.scale, 'power-base')}^2\\cdot ${valueInContextTex(referenceArea, 'factor')}=${radToTex(area)}`,
      ],
      note: tr('Площади подобных треугольников относятся как квадрат коэффициента подобия.'),
      cues: [...landmarks, ...homothety.corners.map((point) => mark(point, 'result')), referenceCue, section],
    },
  ];
  return { contour: contourStep, steps };
}
