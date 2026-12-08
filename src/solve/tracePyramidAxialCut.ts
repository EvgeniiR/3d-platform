import { polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, radAdd, radCmp, radDiv, radEq, radFromInt, radMul, radSign, radSqrt, radSquare, radSub, type Rad } from '../math/rad';
import { vAdd, vEq, vLen, vLenSq, vMid, vScale, vSub, type V3 } from '../math/vec3';
import { divisionParameterReading } from './constructedPoints';
import type { FigureReading } from './figureParallels';
import { freshPointName, type PolygonLabel } from './helpers';
import type { ConstructionRoute } from './sectionVertexRatios';
import { segmentCue } from './tracePrimitives';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

const two = radFromInt(2);
const plain = (...points: Pt[]) => points.map(({ name }) => displayName(name)).join('');
const tex = (...points: Pt[]) => points.map(({ name }) => escapeName(name)).join('');
const mark = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: plain(point), color: 'aux' });
const divided = (numerator: string, denominator: string) => `\\dfrac{${numerator}}{${denominator}}`;
const sharePoint = (from: V3, to: V3, share: Rad) => vAdd(from, vScale(vSub(to, from), share));

/** A native diagonal carries the first trace, and the perpendicular axial plane carries the other diagonal. */
export function tracePyramidAxialCut(
  input: SolveInput,
  figure: FigureReading | null,
  route: ConstructionRoute,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  const params = input.scene?.template?.params;
  if (
    figure?.templateId !== 'pyramid' ||
    figure.n !== 4 ||
    !params ||
    polygon.length !== 4 ||
    given.form !== 'parallel-line' ||
    (params.baseMeasure && params.baseMeasure !== 'side') ||
    (params.heightMode && params.heightMode !== 'height') ||
    (params.volumeUnknown && params.volumeUnknown !== 'none') ||
    (input.route?.kind === 'traces' && input.route.sections.length > 0)
  )
    return null;

  const sourceVertices = new Set(input.scene?.points.filter(({ role }) => role === 'vertex').map(({ id }) => id));
  const native = figure.vertices.flatMap(
    (at) => input.allPoints?.find(({ id, position }) => sourceVertices.has(id) && vEq(position, at)) ?? [],
  );
  if (native.length !== 5) return null;
  const base = native.slice(0, 4),
    apex = native[4];
  const c = given.through.find((point) => base.some(({ id }) => id === point.id));
  const m = given.through.find(({ id }) => id !== c?.id);
  if (!c || !m) return null;
  const opposite = base[(base.findIndex(({ id }) => id === c.id) + 2) % 4];
  const along = given.lines[0];
  if (!along || !along.every(({ id }) => base.some((p) => p.id === id) && id !== c.id && id !== opposite.id)) return null;

  const authored = input.scene?.points.find(({ id }) => id === m.id)?.def;
  if (authored?.kind !== 'midpoint' && authored?.kind !== 'ratio' && authored?.kind !== 'on-line') return null;
  if (authored.a !== apex.id && authored.b !== apex.id) return null;
  const b = along.find(({ id }) => id === (authored.a === apex.id ? authored.b : authored.a));
  const d = along.find(({ id }) => id !== b?.id);
  if (!b || !d) return null;
  const u = divisionParameterReading(authored, authored.b === apex.id)?.t;
  if (!u || radSign(u) <= 0 || radCmp(u, RAD_ONE) >= 0 || !vEq(m.position, sharePoint(apex.position, b.position, u))) return null;

  // Menelaus in the axial triangle supplies the share of the far lateral edge.
  const v = radDiv(u, radSub(two, u));
  if (!v) return null;
  const nAt = sharePoint(apex.position, d.position, u),
    pAt = sharePoint(apex.position, opposite.position, v);
  const n = route.known.find(({ point }) => vEq(point.position, nAt))?.point;
  const p = route.known.find(({ point }) => vEq(point.position, pAt))?.point;
  const boundCorners = route.built.filter(({ kind }) => kind === 'corner');
  if (!n || !p || !boundCorners.some(({ at }) => vEq(at, nAt)) || !boundCorners.some(({ at }) => vEq(at, pAt))) return null;
  const cycle = [c, m, p, n];
  const first = polygon.findIndex((at) => vEq(at, c.position));
  if (
    first < 0 ||
    ![1, -1].some((direction) => cycle.every(({ position }, at) => vEq(position, polygon[(first + 4 + direction * at) % 4])))
  )
    return null;

  const taken = [...(input.allPoints ?? []), ...route.known.map(({ point }) => point)];
  const fresh = (position: V3, preferred: string): Pt => {
    const name = freshPointName(taken, [preferred]);
    const point = { id: `trace-pyramid-axial-${name}`, name, position };
    taken.push(point);
    return point;
  };
  const o = fresh(vMid(c.position, opposite.position), 'O');
  const h = fresh(sharePoint(apex.position, o.position, u), 'H');
  const x = fresh(sharePoint(o.position, opposite.position, v), 'T');
  if (!vEq(h.position, vMid(m.position, n.position))) return null;
  const baseSide = vLen(vSub(c.position, b.position)),
    height = vLen(vSub(apex.position, o.position));
  if (!baseSide || !height) return null;
  const dBase = radMul(baseSide, radSqrt(two)!);
  const width = radMul(u, dBase),
    rise = radMul(radSub(RAD_ONE, v), height);
  const offset = radMul(radDiv(dBase, two)!, radAdd(RAD_ONE, v));
  const diagonal = radSqrt(radAdd(radSquare(rise), radSquare(offset)));
  const expected = polygonArea(polygon).exact;
  const area = diagonal && radDiv(radMul(width, diagonal), two);
  if (!area || !diagonal || !expected || !radEq(area, expected) || !radEq(radSquare(diagonal), vLenSq(vSub(p.position, c.position))))
    return null;

  const contour = labels.map(({ tex }) => tex).join('');
  const baseCues = [c, m, b, d, opposite, apex].map(mark);
  const axialCues: Cue[] = [
    ...baseCues,
    mark(n),
    mark(o),
    mark(h),
    mark(p),
    segmentCue(m, n, 'a'),
    segmentCue(c, p, 'b'),
    segmentCue(apex, o, 'aux'),
    { kind: 'polygon', points: [opposite.position, c.position, apex.position], label: plain(opposite, c, apex), color: 'aux' },
  ];
  const section: Cue = {
    kind: 'polygon',
    points: [...polygon],
    label: labels.map(({ display }) => display).join(''),
    color: 'result',
    filled: true,
  };
  const side = tex(c, b),
    short = tex(m, n),
    long = tex(c, p),
    above = tex(p, x),
    across = tex(c, x);
  const power = (value: Rad) => `${valueInContextTex(value, 'power-base')}^2`;
  return [
    {
      id: 'traces-axial-parallel-cut',
      title: tr('След, параллельный диагонали основания'),
      definedPoints: [plain(n)],
      lines: [
        `\\alpha=${given.name.tex}`,
        `${short}\\parallel ${tex(b, d)},\\quad ${tex(n)}\\in[${tex(apex, d)}]`,
        `${divided(tex(apex, n), tex(apex, d))}=${divided(tex(apex, m), tex(apex, b))}=${radToTex(u)}`,
      ],
      note: tr(
        'В треугольнике {{0}} проводим через {{1}} прямую, параллельную {{2}}. Она лежит в секущей плоскости и пересекает {{3}} в {{4}}. По подобию получаем равные доли рёбер.',
        [plain(apex, b, d), plain(m), plain(b, d), plain(apex, d), plain(n)],
      ),
      cues: [...baseCues, mark(n), segmentCue(b, d, 'aux'), segmentCue(m, n, 'a')],
    },
    {
      id: 'traces-axial-crossing',
      title: tr('След в осевом сечении'),
      definedPoints: [plain(o), plain(h), plain(p)],
      lines: [
        `${tex(opposite, c)}\\cap ${tex(b, d)}=${tex(o)},\\quad ${tex(m, n)}\\cap ${tex(apex, o)}=${tex(h)}`,
        `${divided(tex(apex, h), tex(apex, o))}=${radToTex(u)},\\quad ${tex(p)}=${tex(c, h)}\\cap ${tex(apex, opposite)}`,
        `${divided(tex(opposite, c), tex(c, o))}\\cdot ${divided(tex(o, h), tex(h, apex))}\\cdot ${divided(tex(apex, p), tex(p, opposite))}=1`,
        `${divided(tex(apex, p), tex(apex, opposite))}=${radToTex(v)}`,
      ],
      note: tr(
        'Пусть {{0}} — центр основания. След {{1}} пересекает высоту в {{2}}. Гомотетия с центром {{3}} переносит на высоту ту же долю. След в плоскости ({{4}}) — прямая {{5}}. Она пересекает {{6}} в {{7}}. Применяем теорему Менелая в треугольнике {{8}}.',
        [
          plain(o),
          plain(m, n),
          plain(h),
          plain(apex),
          plain(opposite, c, apex),
          plain(c, h),
          plain(apex, opposite),
          plain(p),
          plain(opposite, o, apex),
        ],
      ),
      cues: axialCues,
    },
    {
      id: 'traces-close',
      title: tr('Замыкаем многоугольник сечения'),
      lines: [`\\alpha\\cap ${tex(...native)}=${contour}`, `${tex(b, d)}\\perp (${tex(opposite, c, apex)}),\\quad ${short}\\perp ${long}`],
      note: tr(
        'Стороны {{0}} лежат в боковых гранях и замыкают контур сечения. Диагональ основания {{1}} перпендикулярна {{2}} и {{3}}, поэтому ортогональна плоскости ({{4}}). Так как {{5}} ∥ {{1}}, диагонали сечения перпендикулярны.',
        [
          labels.map(({ display }) => display).join(''),
          plain(b, d),
          plain(opposite, c),
          plain(apex, o),
          plain(opposite, c, apex),
          plain(m, n),
        ],
      ),
      cues: [...axialCues, section, segmentCue(b, d, 'aux')],
    },
    {
      id: 'traces-axial-diagonal-lengths',
      title: tr('Длины диагоналей сечения'),
      definedPoints: [plain(x)],
      lines: [
        `${tex(opposite, c)}=${tex(b, d)}=${side}\\sqrt 2=${radToTex(dBase)},\\quad ${short}=${valueInContextTex(u, 'factor')}\\cdot ${tex(b, d)}=${radToTex(width)}`,
        `${tex(opposite, o)}=${divided(tex(opposite, c), '2')}=${radToTex(radDiv(dBase, two)!)},\\quad ${tex(apex, o)}=${radToTex(height)}`,
        `${divided(above, tex(apex, o))}=${divided(tex(opposite, x), tex(opposite, o))}=${divided(tex(opposite, p), tex(opposite, apex))}=${radToTex(radSub(RAD_ONE, v))}`,
        `${above}=${radToTex(rise)},\\quad ${across}=${tex(opposite, c)}-${tex(opposite, x)}=${radToTex(offset)}`,
        `${long}=\\sqrt{${above}^2+${across}^2}=\\sqrt{${power(rise)}+${power(offset)}}=${radToTex(diagonal)}`,
      ],
      note: tr(
        'Проекция {{0}} на прямую {{1}} — точка {{2}}. Из подобия треугольников {{3}} и {{4}} получаем {{5}} и {{6}}. Длину {{7}} находим по теореме Пифагора.',
        [
          plain(p),
          plain(opposite, c),
          plain(x),
          plain(opposite, p, x),
          plain(opposite, apex, o),
          plain(p, x),
          plain(opposite, x),
          plain(c, p),
        ],
      ),
      cues: [
        ...axialCues,
        section,
        mark(x),
        segmentCue(p, x, 'b'),
        segmentCue(x, c, 'b'),
        { kind: 'angle', at: x.position, toward1: p.position, toward2: c.position, color: 'b' },
      ],
    },
    {
      id: 'traces-axial-area',
      title: tr('Площадь по перпендикулярным диагоналям'),
      lines: [
        `S_{${contour}}=${divided(`${short}\\cdot ${long}`, '2')}=${divided(`${valueInContextTex(width, 'factor')}\\cdot ${valueInContextTex(diagonal, 'factor')}`, '2')}=${radToTex(area)}`,
      ],
      note: tr(
        'Одна диагональ делит сечение на два треугольника. Их высоты к общей стороне составляют вторую диагональ, поэтому площадь равна половине произведения диагоналей.',
      ),
      cues: [...axialCues, section],
    },
  ];
}
