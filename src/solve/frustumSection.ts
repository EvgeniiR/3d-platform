import { polygonArea } from '../geometry/section';
import { tr } from '../i18n/messages';
import { escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, radAdd, radEq, radMul, radMulRat, radSign, radSqrt, radSqrtRat, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vDot, vEq, vLenSq, vParallel, vScale, vSub } from '../math/vec3';
import { divisionParameterReading } from './constructedPoints';
import { productSubstitutionTex, vectorTex, type PolygonLabel } from './helpers';
import { segmentCue } from './tracePrimitives';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

const has = (points: readonly V3[], at: V3) => points.some((point) => vEq(point, at));
const sideSquared = (a: V3, b: V3) => vLenSq(vSub(a, b));

/** Affine interpolation measures the three traces of an equal-share cut without assigning coordinates to six vertices. */
export function traceTriangularFrustumArea(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  const faces = input.faces;
  if (polygon.length !== 3 || given.form !== 'points' || !input.scene || faces?.length !== 5) return null;
  const triangles = faces.filter((face) => face.length === 3);
  if (triangles.length !== 2 || faces.some((face) => face.length !== 3 && face.length !== 4)) return null;
  const [a, b] = triangles;
  const order = radSign(radSub(sideSquared(a[0], a[1]), sideSquared(b[0], b[1])));
  if (order === 0) return null;
  const [lower, upper] = order > 0 ? [a, b] : [b, a];
  if (lower.some((point) => has(upper, point))) return null;

  const { scene } = input;
  const readings = polygon.map((at) => {
    const corner = given.through.find((point) => vEq(point.position, at));
    const def = scene.points.find(({ id }) => id === corner?.id)?.def;
    if (!corner || !def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line')) return null;
    const from = input.allPoints?.find(({ id }) => id === def.a);
    const to = input.allPoints?.find(({ id }) => id === def.b);
    if (!from || !to) return null;

    const reverse = has(lower, to.position);
    const [base, top] = reverse ? [to, from] : [from, to];
    if (!has(lower, base.position) || !has(upper, top.position)) return null;
    const division = divisionParameterReading(def, reverse);
    if (!division || !vEq(vAdd(base.position, vScale(vSub(top.position, base.position), division.t)), at)) return null;
    // Corresponding corners have a common edge on two lateral faces.
    if (faces.filter((face) => has(face, base.position) && has(face, top.position)).length !== 2) return null;
    return { base, top, division };
  });
  const [first, second, third] = readings;
  if (!first || !second || !third) return null;

  const t = first.division.t;
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || !radEq(second.division.t, t) || !radEq(third.division.t, t)) return null;

  const baseSide = sideSquared(first.base.position, second.base.position);
  const topSide = sideSquared(first.top.position, second.top.position);
  for (const [source, target] of [
    [first, second],
    [second, third],
    [third, first],
  ] as const) {
    const u = vSub(target.base.position, source.base.position);
    const v = vSub(target.top.position, source.top.position);
    if (!radEq(vLenSq(u), baseSide) || !radEq(vLenSq(v), topSide) || !vParallel(u, v) || radSign(vDot(u, v)) <= 0) return null;
  }
  const large = radSqrt(baseSide);
  const small = radSqrt(topSide);
  if (!large || !small) return null;
  const rest = radSub(RAD_ONE, t);
  const length = radAdd(radMul(rest, large), radMul(t, small));
  const area = radMulRat(radMul(radMul(length, length), radSqrtRat(rat(3n))), rat(1n, 4n));
  const expected = polygonArea(polygon);
  if (expected.exact === null || !radEq(expected.exact, area)) return null;

  const edge = (p: Pt, q: Pt) => escapeName(p.name) + escapeName(q.name);
  const [m, n, p] = labels;
  const traces: Cue[] = [
    { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
    ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
  ];
  const segment = (from: number, to: number): Cue => ({
    kind: 'segment',
    from: polygon[from],
    to: polygon[to],
    label: labels[from].display + labels[to].display,
    color: 'result',
  });
  const side = m.tex + n.tex;
  return [
    {
      id: 'traces-frustum-section-side',
      title: tr('Длина стороны сечения'),
      lines: [
        first.division.row,
        `\\overrightarrow{${side}}=(1-t)${vectorTex(first.base, second.base)}+t${vectorTex(first.top, second.top)}`,
        `${side}=(1-t)${edge(first.base, second.base)}+t${edge(first.top, second.top)}`,
        `${side}=${productSubstitutionTex([rest, large])}+${productSubstitutionTex([t, small])}=${radToTex(length)}`,
      ],
      note: tr(
        'Точки делят соответствующие боковые рёбра в одной доле t от большего основания. Положение каждой точки — среднее её концов с весами 1 − t и t. Вычитаем эти выражения. Векторы соответствующих сторон оснований сонаправлены, поэтому длина стороны сечения равна взвешенной сумме их длин.',
      ),
      cues: [
        ...traces,
        segment(0, 1),
        segmentCue(first.base, second.base, 'a'),
        segmentCue(first.top, second.top, 'b'),
        segmentCue(first.base, first.top),
        segmentCue(second.base, second.top),
      ],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [
        `${m.tex}${n.tex}=${n.tex}${p.tex}=${p.tex}${m.tex}=${radToTex(length)}`,
        `S=\\dfrac{\\sqrt{3}}{4}\\cdot${valueInContextTex(length, 'power-base')}^2=${radToTex(area)}`,
      ],
      note: tr(
        'То же выражение для двух остальных сторон даёт такую же длину, потому что оба основания равносторонние. Сечение — равносторонний треугольник.',
      ),
      cues: [...traces, segment(0, 1), segment(1, 2), segment(2, 0)],
    },
  ];
}
