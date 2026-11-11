/** Affine demands use vector coefficients and incidence; Euclidean lengths never enter. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { RAD_ONE, type Rad, radAbs, radIsZero, radNeg, radSign, radSub, radToNumber } from '../math/rad';
import { vAdd, vCross, vEq, vIsZero, vScale, vSub, vTriple } from '../math/vec3';
import { prepareAffineCoordinates, affineCoefficients, affineSystem, type AffineCoordinates, type AffinePlane } from './affineCoordinates';
import { concurrencyAnswer, concurrencyPointName } from './claims';
import { planeOfSlot } from './givenPlane';
import { quotientSubstitutionTex, ratioAnswerTex, tripleDeterminantTex, vectorTex } from './helpers';
import { divisionRatio, meetingPointName, segmentMeetsPlane } from './segmentPlane';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput, SolveOutcome, TaskKind } from './types';

const label = (a: Pt, b: Pt): string => `${displayName(a.name)}${displayName(b.name)}`;
const segment = (a: Pt, b: Pt): string => `${escapeName(a.name)}${escapeName(b.name)}`;
const pointCue = (p: Pt): Cue => ({ kind: 'point', at: p.position, label: displayName(p.name), color: 'result' });
const vectorCue = (a: Pt, b: Pt, color: 'a' | 'b'): Cue => ({
  kind: 'vector',
  from: a.position,
  to: b.position,
  label: label(a, b),
  color,
});
const planeCue = (plane: GivenPlane, color: 'a' | 'b'): Cue => ({
  kind: 'plane',
  plane: plane.plane,
  color,
  ...(plane.form === 'points' ? { outline: plane.through.map((p) => p.position) } : {}),
});
const span = (frame: AffineCoordinates, plane: AffinePlane, from: Pt, to: Pt) =>
  affineCoefficients(plane.directions, frame.vector(from, to));
const combination = (coefficients: readonly Rad[], names: readonly string[]): string =>
  coefficients
    .map((coefficient, index) => `${radToTex(coefficient)}\\cdot ${names[index]}`)
    .join('+')
    .replaceAll('+-', '-');

function ratio(input: SolveInput): SolveOutcome | null {
  const [a, b] = input.slots.s1,
    [c, d] = input.slots.s2;
  const frame = prepareAffineCoordinates(input, [a, b, c, d]);
  if (!frame) return null;
  const u = frame.vector(a, b),
    v = frame.vector(c, d);
  if (vIsZero(u) || vIsZero(v)) return null;
  const coefficients = affineCoefficients([v], u);
  if (!coefficients) return null;
  const k = coefficients[0],
    absolute = radAbs(k);
  const cues = [vectorCue(a, b, 'a'), vectorCue(c, d, 'b')];
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Отношение длин отрезков {{0}} и {{1}}', [label(a, b), label(c, d)]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-collinear-vectors',
          title: tr('Векторы {{0}} и {{1}} коллинеарны', [label(a, b), label(c, d)]),
          lines: [
            `${vectorTex(a, b)}=${vecToTex(u)}`,
            `${vectorTex(c, d)}=${vecToTex(v)}`,
            `${vectorTex(a, b)}=${radToTex(k)}\\,${vectorTex(c, d)}`,
            `\\dfrac{${segment(a, b)}}{${segment(c, d)}}=\\left|${radToTex(k)}\\right|=${radToTex(absolute)}`,
          ],
          note: tr(
            'Равенство коэффициентов в независимом базисе доказывает равенство векторов. Длина при умножении вектора на число умножается на модуль этого числа.',
          ),
          cues,
        },
      ],
      answerTex: ratioAnswerTex(segment(a, b), segment(c, d), { exact: absolute, tex: radToTex(absolute), approx: radToNumber(absolute) }),
      cues,
      warnings: [],
    },
  };
}

function segmentPlane(input: SolveInput): SolveOutcome | null {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const [a] = input.slots.from,
    [b] = input.slots.to;
  // A share already named as a point of the plane has a shorter direct vector argument.
  const namedMeeting = segmentMeetsPlane(a.position, b.position, given.plane);
  if (
    namedMeeting.ok &&
    given.through.some((point) => {
      if (!vEq(point.position, namedMeeting.point)) return false;
      const definition = input.scene?.points.find((record) => record.id === point.id)?.def;
      if (!definition || (definition.kind !== 'midpoint' && definition.kind !== 'ratio' && definition.kind !== 'on-line')) return false;
      const ends = [definition.a, definition.b].map((id) => input.allPoints?.find((candidate) => candidate.id === id));
      return ends.every((end) => end && vIsZero(vCross(vSub(end.position, a.position), vSub(b.position, a.position))));
    })
  )
    return null;
  const frame = prepareAffineCoordinates(input, [a, b, ...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])]);
  if (!frame) return null;
  const carrier = frame.plane(given);
  const direction = frame.vector(a, b);
  if (vIsZero(direction)) return null;
  const columns = [direction, ...carrier.directions.map((v) => vScale(v, radNeg(RAD_ONE)))];
  const target = vSub(frame.position(carrier.origin), frame.position(a));
  const solution = affineCoefficients(columns, target);
  const meeting = segmentMeetsPlane(a.position, b.position, given.plane);
  if (
    !solution ||
    !meeting.ok ||
    meeting.where !== 'inside' ||
    !vEq(vAdd(a.position, vScale(vSub(b.position, a.position), solution[0])), meeting.point)
  )
    return null;
  const value = divisionRatio(solution[0]);
  if (!value) return null;
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const { name, fromScene } = meetingPointName(known, meeting);
  const point: Pt = { id: 'affine-plane-meeting', name, position: meeting.point };
  const first = segment(a, point),
    second = segment(point, b);
  const cues: Cue[] = [
    planeCue(given, 'a'),
    { kind: 'segment', from: a.position, to: b.position, label: label(a, b), color: 'b' },
    pointCue(point),
  ];
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Отношение, в котором плоскость {{0}} делит отрезок {{1}}, считая от {{2}}', [
        given.name.display,
        label(a, b),
        displayName(a.name),
      ]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-plane-meeting',
          title: tr('Точка пересечения с плоскостью'),
          lines: [
            `${escapeName(name)}=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
            `${escapeName(name)}-${escapeName(carrier.origin.name)}=s\\,${carrier.names[0]}+r\\,${carrier.names[1]}`,
            ...affineSystem(columns, target, ['t', 's', 'r']),
            solution.map((v, index) => `${['t', 's', 'r'][index]}=${radToTex(v)}`).join(',\\quad '),
          ],
          note: tr(
            'Точка принадлежит прямой и заданной плоскости, когда её разложения, полученные из уравнения прямой и из уравнения плоскости, имеют равные коэффициенты при трёх базисных векторах. Решаем эту линейную систему; единственность решения доказывает единственность пересечения.',
          ),
          cues,
          ...(fromScene ? {} : { defines: displayName(name) }),
        },
        {
          id: 'affine-division-ratio',
          title: tr('Отношение {{0}}{{1}} : {{2}}{{3}}', [displayName(a.name), displayName(name), displayName(name), displayName(b.name)]),
          lines: [
            `0<t=${radToTex(solution[0])}<1`,
            `${first}:${second}=t:(1-t)=${radToTex(solution[0])}:${radToTex(radSub(RAD_ONE, solution[0]))}=${value.tex}`,
          ],
          note: tr('Параметр t задаёт долю отрезка от первого конца до точки пересечения; оставшаяся доля равна 1 − t.'),
          cues,
        },
      ],
      answerTex: ratioAnswerTex(first, second, value),
      cues,
      warnings: [],
    },
  };
}

function parallelLines(input: SolveInput): SolveOutcome | null {
  const [a, b] = input.slots.l1,
    [c, d] = input.slots.l2;
  const frame = prepareAffineCoordinates(input, [a, b, c, d]);
  if (!frame) return null;
  const u = frame.vector(a, b),
    v = frame.vector(c, d),
    off = frame.vector(a, c);
  if (vIsZero(u) || vIsZero(v) || vIsZero(vCross(u, off))) return null;
  const coefficients = affineCoefficients([u], v);
  if (!coefficients) return null;
  const k = coefficients[0];
  const cues = [vectorCue(a, b, 'a'), vectorCue(c, d, 'b')];
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Доказательство: прямые {{0}} и {{1}} параллельны', [label(a, b), label(c, d)]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-parallel-lines',
          title: tr('Направления коллинеарны'),
          lines: [
            `${vectorTex(a, b)}=${vecToTex(u)}`,
            `${vectorTex(c, d)}=${vecToTex(v)}`,
            `${vectorTex(c, d)}=${radToTex(k)}\\,${vectorTex(a, b)}`,
            `${vectorTex(a, c)}=${vecToTex(off)}`,
            `${vectorTex(a, c)}\\notin\\operatorname{span}\\{${vectorTex(a, b)}\\}`,
          ],
          note: tr(
            'Направляющие векторы пропорциональны. Вектор между точками прямых им не пропорционален, поэтому прямые различны и параллельны.',
          ),
          cues,
        },
      ],
      answerText: tr('Прямые {{0}} и {{1}} параллельны', [label(a, b), label(c, d)]),
      answerTex: `${vectorTex(c, d)}=${radToTex(k)}\\,${vectorTex(a, b)},\\ ${escapeName(c.name)}\\notin ${segment(a, b)}`,
      cues,
      warnings: [],
    },
  };
}

/** A nonzero determinant of affine coefficients establishes nonincidence, not a metric volume. */
function offPlaneStep(frame: AffineCoordinates, carrier: AffinePlane, point: Pt, cues: Cue[]): SolutionStep | null {
  const offset = frame.vector(carrier.origin, point);
  const determinant = vTriple(...carrier.directions, offset);
  if (radIsZero(determinant)) return null;
  return {
    id: 'affine-point-off-plane',
    title: tr('Точка {{0}} не лежит в плоскости', [displayName(point.name)]),
    lines: [
      `${vectorTex(carrier.origin, point)}=${vecToTex(offset)}`,
      `\\Delta=${tripleDeterminantTex(...carrier.directions, offset)}`,
      `\\Delta=${radToTex(determinant)}\\ne0`,
    ],
    note: tr(
      'Определитель коэффициентов не равен нулю: вектор к этой точке не раскладывается по двум направлениям плоскости. Следовательно, точка не лежит в плоскости.',
    ),
    cues,
  };
}

function parallelLinePlane(input: SolveInput): SolveOutcome | null {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return null;
  const [a, b] = input.slots.line;
  const frame = prepareAffineCoordinates(input, [a, b, ...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])]);
  if (!frame) return null;
  const carrier = frame.plane(given),
    coefficients = span(frame, carrier, a, b);
  if (!coefficients || vIsZero(frame.vector(a, b))) return null;
  const cues = [planeCue(given, 'a'), vectorCue(a, b, 'b')];
  const off = offPlaneStep(frame, carrier, a, cues);
  if (!off) return null;
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [label(a, b), given.name.display]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-direction-in-plane',
          title: tr('Направление параллельно плоскости'),
          lines: carrier.directions
            .map((direction, index) => `${carrier.names[index]}=${vecToTex(direction)}`)
            .concat([
              `${vectorTex(a, b)}=${vecToTex(frame.vector(a, b))}`,
              `${vectorTex(a, b)}=${combination(coefficients, carrier.names)}`,
            ]),
          note: tr(
            'Направляющий вектор прямой раскладывается по двум независимым направлениям заданной плоскости, поэтому прямая параллельна плоскости или лежит в ней.',
          ),
          cues,
        },
        off,
      ],
      answerText: tr('Прямая {{0}} параллельна плоскости {{1}}', [label(a, b), given.name.display]),
      answerTex: `${vectorTex(a, b)}=${combination(coefficients, carrier.names)},\\ ${escapeName(a.name)}\\notin ${given.name.tex}`,
      cues,
      warnings: [],
    },
  };
}

function parallelPlanes(input: SolveInput): SolveOutcome | null {
  const one = planeOfSlot(input, 'plane1'),
    two = planeOfSlot(input, 'plane2');
  if (typeof one === 'string' || typeof two === 'string') return null;
  const demanded = (given: GivenPlane) => [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])];
  const frame = prepareAffineCoordinates(input, [...demanded(one), ...demanded(two)]);
  if (!frame) return null;
  const first = frame.plane(one),
    second = frame.plane(two);
  const coefficients = second.directions.map((direction) => affineCoefficients(first.directions, direction));
  if (coefficients.some((value) => value === null)) return null;
  const cues = [planeCue(one, 'a'), planeCue(two, 'b')];
  const off = offPlaneStep(frame, first, second.origin, cues);
  if (!off) return null;
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [one.name.display, two.name.display]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-parallel-planes',
          title: tr('Направления плоскостей'),
          lines: [
            ...first.directions.map((direction, index) => `${first.names[index]}=${vecToTex(direction)}`),
            ...second.directions.flatMap((direction, index) => [
              `${second.names[index]}=${vecToTex(direction)}`,
              `${second.names[index]}=${combination(coefficients[index]!, first.names)}`,
            ]),
          ],
          note: tr(
            'Два независимых направления второй плоскости раскладываются по двум направлениям первой. Плоскости имеют одни и те же направления; проверяем, что они различны.',
          ),
          cues,
        },
        off,
      ],
      answerText: tr('Плоскости {{0}} и {{1}} параллельны', [one.name.display, two.name.display]),
      answerTex: `${one.name.tex}\\parallel ${two.name.tex}`,
      cues,
      warnings: [],
    },
  };
}

function concurrent(input: SolveInput): SolveOutcome | null {
  const ends = ['s1', 's2', 's3'].map((slot) => input.slots[slot] as [Pt, Pt]);
  const frame = prepareAffineCoordinates(input, ends.flat());
  if (!frame) return null;
  const [[a, b], [c, d], [e, f]] = ends;
  const u = frame.vector(a, b),
    v = frame.vector(c, d);
  const columns = [u, vScale(v, radNeg(RAD_ONE))];
  const target = frame.vector(a, c);
  const first = affineCoefficients(columns, target);
  if (!first) return null;
  const coefficients = vAdd(frame.position(a), vScale(u, first[0]));
  const third = affineCoefficients([frame.vector(e, f)], vSub(coefficients, frame.position(e)));
  if (!third) return null;
  const parameters = [...first, third[0]];
  if (parameters.some((t) => radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0)) return null;
  const values = parameters.map((t) => divisionRatio(t));
  if (values.some((value) => !value?.exact)) return null;
  const meeting = vAdd(a.position, vScale(vSub(b.position, a.position), first[0]));
  const { name, fromScene } = concurrencyPointName(input, meeting);
  const point: Pt = { id: 'affine-concurrent-point', name, position: meeting };
  const nameTex = escapeName(name);
  const cues: Cue[] = [
    ...ends.map(([from, to], index): Cue => ({
      kind: 'segment',
      from: from.position,
      to: to.position,
      label: label(from, to),
      color: index === 0 ? 'a' : index === 1 ? 'b' : 'aux',
    })),
    pointCue(point),
  ];
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Доказательство: отрезки {{0}} пересекаются в одной точке', [ends.map(([from, to]) => label(from, to)).join(', ')]),
      steps: [
        ...frame.steps(),
        {
          id: 'affine-concurrent-meeting',
          title: tr('Точка пересечения {{0}} и {{1}}', [label(a, b), label(c, d)]),
          lines: [
            `${nameTex}=${escapeName(a.name)}+t_1\\,${vectorTex(a, b)}`,
            `${nameTex}=${escapeName(c.name)}+t_2\\,${vectorTex(c, d)}`,
            ...affineSystem(columns, target, ['t_1', 't_2']),
            `t_1=${radToTex(first[0])},\\quad t_2=${radToTex(first[1])}`,
            `${vectorTex(e, point)}=${vecToTex(vSub(coefficients, frame.position(e)))}`,
            `${vectorTex(e, point)}=${radToTex(third[0])}\\,${vectorTex(e, f)}`,
          ],
          note: tr(
            'Приравниваем коэффициенты независимых базисных векторов. Система имеет единственное решение, которое проверяем во всех исходных уравнениях пересечения.',
          ),
          cues,
          ...(fromScene ? {} : { defines: displayName(name) }),
        },
        {
          id: 'affine-concurrent-ratios',
          title: tr('В каком отношении {{0}} делит отрезки', [displayName(name)]),
          lines: parameters.flatMap((t, index) => [
            `0<t_${index + 1}=${radToTex(t)}<1`,
            `${segment(ends[index][0], point)}:${segment(point, ends[index][1])}=t_${index + 1}:(1-t_${index + 1})=${quotientSubstitutionTex([{ tex: radToTex(t) }], [radToTex(radSub(RAD_ONE, t))])}=${values[index]!.tex}`,
          ]),
          note: tr('Параметр t задаёт долю отрезка от первого конца до точки пересечения; оставшаяся доля равна 1 − t.'),
          cues,
        },
      ],
      ...concurrencyAnswer(
        ends,
        name,
        values.map((value) => value!.exact!),
      ),
      cues,
      warnings: [],
    },
  };
}

/** Outside this exact affine slice the selected coordinate method retains its metric argument. */
export function solveAffineVectorDemand(kind: TaskKind, input: SolveInput): SolveOutcome | null {
  try {
    switch (kind) {
      case 'prove-segments-concurrent':
        return concurrent(input);
      case 'segment-ratio':
        return ratio(input);
      case 'segment-plane-ratio':
        return segmentPlane(input);
      case 'prove-lines-parallel':
        return parallelLines(input);
      case 'prove-line-plane-parallel':
        return parallelLinePlane(input);
      case 'prove-planes-parallel':
        return parallelPlanes(input);
      default:
        return null;
    }
  } catch {
    return null;
  }
}
