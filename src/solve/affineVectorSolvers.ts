/** Affine demands use vector coefficients and incidence; Euclidean lengths never enter. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, linearFormTex, radToTex, toSmallestIntegers, vecToTex } from '../math/format';
import {
  RAD_ONE,
  type Rad,
  radAbs,
  radAdd,
  radAsRat,
  radDiv,
  radEq,
  radFromInt,
  radFromRat,
  radIsZero,
  radMul,
  radNeg,
  radSign,
  radSub,
  radToNumber,
} from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vAdd, vCross, vDot, vEq, vIsZero, vNeg, vScale, vSub, vTriple } from '../math/vec3';
import {
  prepareAffineCoordinates,
  affineCoefficients,
  affinePairElimination,
  affineSystem,
  type AffineCoordinates,
  type AffinePlane,
} from './affineCoordinates';
import { interceptMeeting, interceptOrigin } from './affineIntercepts';
import { concurrencyAnswer, concurrencyPointName } from './claims';
import { authoredRelativeDefinition } from './definitions/declarations';
import { planeOfSlot } from './givenPlane';
import { equalityChainTex, linearInT, quotientSubstitutionTex, ratioAnswerTex, tripleDeterminantTex, vectorTex } from './helpers';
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
  // An authored parallel intersection has already established the multiplying factor.
  const alongReference = [
    [a, b],
    [b, a],
  ].some(([origin, end]) => {
    const definition = input.scene?.points.find((point) => point.id === end.id)?.def;
    return (
      definition?.kind === 'cross-lines' &&
      definition.a === origin.id &&
      definition.b === undefined &&
      definition.along.includes(c.id) &&
      definition.along.includes(d.id)
    );
  });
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
            ...(alongReference ? [] : [`${vectorTex(a, b)}=${vecToTex(u)}`, `${vectorTex(c, d)}=${vecToTex(v)}`]),
            `${vectorTex(a, b)}=${radToTex(k)}\\,${vectorTex(c, d)}`,
            `\\dfrac{${segment(a, b)}}{${segment(c, d)}}=\\left|${radToTex(k)}\\right|=${radToTex(absolute)}`,
          ],
          note: alongReference
            ? tr('При переходе от направленных векторов к длинам берём модуль коэффициента пропорциональности.')
            : tr(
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

const affineAxes = ['x', 'y', 'z'] as const;

/** Read just one coordinate of a box when the plane reaches its axis at a given division point. */
function axisDivisionFrame(
  input: SolveInput,
  frame: AffineCoordinates,
  carrier: AffinePlane,
  segmentEnds: readonly Pt[],
  axis: (typeof affineAxes)[number],
): SolutionStep | undefined {
  if (frame.source !== 'box') return;
  const [origin, ...ends] = frame.basis;
  const along = ends[affineAxes.indexOf(axis)];
  const transverse = ends.filter((end) => end !== along);
  if (
    !transverse.every((end) => carrier.pairs.some((pair) => pair.includes(origin) && pair.includes(end))) ||
    !segmentEnds.every((point) => input.scene?.points.some(({ id, role }) => id === point.id && role === 'vertex'))
  )
    return;
  const source = input.scene?.points.find(({ id }) => id === carrier.origin.id);
  const division = source && authoredRelativeDefinition(source.def);
  if (division?.kind !== 'division' || ![division.a, division.b].includes(origin.id) || ![division.a, division.b].includes(along.id))
    return;
  const t = division.a === origin.id ? division.t : radSub(RAD_ONE, division.t);
  const q = radAsRat(t);
  if (!q || q.n <= 0n || q.n >= q.d || !radEq(t, frame.position(carrier.origin)[axis])) return;

  return {
    id: 'affine-basis',
    title: tr('Координата вдоль ребра {{0}}', [label(origin, along)]),
    lines: [
      `\\left(${ends.map((end) => vectorTex(origin, end)).join(',\\;')}\\right)`,
      `${axis}(${escapeName(carrier.origin.name)})=\\dfrac{${segment(origin, carrier.origin)}}{${segment(origin, along)}}=\\dfrac{${q.n}}{${q.n}+${q.d - q.n}}=${radToTex(t)}`,
    ],
    note: tr(
      'Берём {{0}} за начало, а три выходящих из неё ребра — за векторы базиса. Координата {{1}} — коэффициент при векторе {{2}}. У вершин он получается сложением векторов рёбер, а у {{3}} — из заданного деления ребра {{2}}.',
      [displayName(origin.name), axis, label(origin, along), displayName(carrier.origin.name)],
    ),
    cues: [...frame.basis, carrier.origin].map((p) => ({ ...pointCue(p), color: 'aux' })),
  };
}

/** A rational linear form in the basis coefficients cuts out the plane through the three points. */
function pointPlaneReading(
  frame: AffineCoordinates,
  carrier: AffinePlane,
  from: Pt,
  to: Pt,
  point: Pt,
  fraction: Rad,
): Pick<SolutionStep, 'lines' | 'note'> | undefined {
  if (carrier.given.form !== 'points') return;
  const normal = vCross(...carrier.directions);
  const normalized = toSmallestIntegers([normal.x, normal.y, normal.z, vDot(normal, frame.position(carrier.origin))]);
  if (!normalized) return;
  const [x, y, z, rhs] = normalized;
  const form = { x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) };
  const value = (p: Pt) => vDot(form, frame.position(p));
  const target = radFromInt(rhs);
  const slope = radSub(value(to), value(from));
  if (
    radIsZero(slope) ||
    !carrier.given.through.every((p) => radEq(value(p), target)) ||
    !radEq(radAdd(value(from), radMul(fraction, slope)), target)
  )
    return;
  const names = carrier.given.through.map((p) => displayName(p.name)).join(', ');
  const fromPosition = frame.position(from);
  const direction = frame.vector(from, to);
  const parameterized = affineAxes.map((axis) => linearInT(fromPosition[axis], direction[axis])).join(';\\ ');
  return {
    lines: [
      `f(x,y,z)=${linearFormTex(x, y, z, 0n)},\\quad ${carrier.given.name.tex}: f=${rhs}`,
      carrier.given.through.map((p) => `f(${escapeName(p.name)})`).join('=') + `=${rhs}`,
      `${escapeName(point.name)}=${escapeName(from.name)}+t\\,${vectorTex(from, to)}`,
      `${escapeName(point.name)}=\\left(${parameterized}\\right)`,
      `f(${escapeName(point.name)})=${linearInT(value(from), slope)}=${rhs},\\quad t=${radToTex(fraction)}`,
    ],
    note: tr(
      'Три неколлинеарные точки {{0}} удовлетворяют уравнению плоскости. Вдоль прямой {{1}} значение линейной формы меняется линейно с t, поэтому уравнение даёт единственную точку пересечения.',
      [names, label(from, to)],
    ),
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
  const origin = interceptOrigin(input, given, [a, b]);
  const frame = prepareAffineCoordinates(input, [a, b, ...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])], origin?.id);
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
  const intercepts = origin && interceptMeeting(frame, given, origin, a, b, point, solution[0]);
  const axis = affineAxes.find(
    (coordinate) => carrier.directions.every((v) => radIsZero(v[coordinate])) && !radIsZero(direction[coordinate]),
  );
  const reading = axis && given.form === 'parallel-lines' ? axisDivisionFrame(input, frame, carrier, [a, b], axis) : undefined;
  let axisMeeting: Pick<SolutionStep, 'lines' | 'note'> | undefined;
  if (axis && given.form === 'parallel-lines') {
    const coordinate = (p: Pt) => frame.position(p)[axis];
    const axisOf = (p: Pt) => `${axis}(${escapeName(p.name)})`;
    const constant = coordinate(carrier.origin);
    const planeValue = radToTex(constant);
    const checks = reading ? [frame.basis[0]] : [...new Set(carrier.pairs.map(([start]) => start))];
    const strict = checks.every((start) => !radEq(coordinate(start), constant));
    const parameter = linearInT(coordinate(a), direction[axis]);
    const t = radToTex(solution[0]);
    axisMeeting = {
      lines: [
        reading ? `${axis}=${planeValue}` : `${axis}=${axisOf(carrier.origin)}=${planeValue}`,
        ...(strict ? [checks.map((start) => `${axisOf(start)}=${radToTex(coordinate(start))}\\ne${planeValue}`).join(',\\quad ')] : []),
        `${axisOf(a)}=${radToTex(coordinate(a))},\\quad ${axisOf(b)}=${radToTex(coordinate(b))}`,
        `${escapeName(name)}=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
        `${axisOf(point)}=${parameter}=${planeValue}${parameter === 't' ? '' : `\\quad\\Longrightarrow\\quad t=${t}`}`,
      ],
      note:
        tr(
          'У обоих независимых направлений нулевая координата {{0}}. В плоскости эта координата постоянна, а на прямой {{1}} меняется с t, поэтому пересечение единственно.',
          [axis, label(a, b)],
        ) +
        (reading && strict
          ? tr(' Обе заданные прямые проходят через {{0}}, где эта координата другая, поэтому они лежат вне плоскости.', [
              displayName(checks[0].name),
            ])
          : strict
            ? tr(' Проверка координат точек на заданных прямых показывает, что обе прямые лежат вне плоскости.')
            : ''),
    };
  }
  const pointMeeting = !intercepts && pointPlaneReading(frame, carrier, a, b, point, solution[0]);
  const portion = value.exact && radAsRat(value.exact);
  const ratio = portion ? `${portion.n}:${portion.d}` : value.tex;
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
        ...(reading ? [reading] : frame.steps()),
        {
          id: 'affine-plane-meeting',
          title: tr('Точка пересечения с плоскостью'),
          ...(intercepts ||
            axisMeeting ||
            pointMeeting || {
              lines: [
                `${escapeName(name)}=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
                `${escapeName(name)}-${escapeName(carrier.origin.name)}=s\\,${carrier.names[0]}+r\\,${carrier.names[1]}`,
                ...affineSystem(columns, target, ['t', 's', 'r']),
                solution.map((v, index) => `${['t', 's', 'r'][index]}=${radToTex(v)}`).join(',\\quad '),
              ],
              note: tr(
                'Точка принадлежит прямой и заданной плоскости, когда её разложения, полученные из уравнения прямой и из уравнения плоскости, имеют равные коэффициенты при трёх базисных векторах. Решаем эту линейную систему; единственность решения доказывает единственность пересечения.',
              ),
            }),
          cues: [...cues, { ...pointCue(carrier.origin), color: 'a' }, ...carrier.pairs.map(([from, to]) => vectorCue(from, to, 'a'))],
          ...(fromScene ? {} : { defines: displayName(name) }),
        },
        {
          id: 'affine-division-ratio',
          title: tr('Отношение {{0}}{{1}} : {{2}}{{3}}', [displayName(a.name), displayName(name), displayName(name), displayName(b.name)]),
          lines: [
            `0<t=${radToTex(solution[0])}<1`,
            `${first}:${second}=t:(1-t)=${radToTex(solution[0])}:${radToTex(radSub(RAD_ONE, solution[0]))}=${ratio}`,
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
  const axis = affineAxes.find((coordinate) => carrier.directions.every((direction) => radIsZero(direction[coordinate])));
  const level = axis && frame.position(carrier.origin)[axis];
  const pointLevel = axis && frame.position(a)[axis];
  const pointCues = [...cues, pointCue(carrier.origin), pointCue(a)];
  const off: SolutionStep | null =
    axis && level && pointLevel && !radEq(level, pointLevel)
      ? {
          id: 'affine-point-off-plane',
          title: tr('Точка {{0}} не лежит в плоскости', [displayName(a.name)]),
          lines: [`${axis}=${radToTex(level)}`, `${axis}(${escapeName(a.name)})=${radToTex(pointLevel)}\\ne${radToTex(level)}`],
          note: tr(
            'У двух независимых направлений плоскости нулевая координата {{0}}, поэтому эта координата постоянна во всей плоскости. У точки {{1}} она другая, значит, прямая параллельна плоскости и не лежит в ней.',
            [axis, displayName(a.name)],
          ),
          cues: pointCues,
        }
      : offPlaneStep(frame, carrier, a, pointCues);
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
          cues: [...cues, ...carrier.pairs.map(([from, to]) => vectorCue(from, to, 'a'))],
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
  const cues = [planeCue(one, 'a'), planeCue(two, 'b')];
  const planes = [first, second];
  // Each plane has two independent directions. If both have zero coefficient on one
  // axis, the whole plane is exactly the set with its origin's coefficient on that axis.
  const axis = (['x', 'y', 'z'] as const).find((axis) => planes.every(({ directions }) => directions.every((dir) => radIsZero(dir[axis]))));
  let proof: SolutionStep[];
  if (axis) {
    const [a, b] = planes.map(({ origin }) => frame.position(origin)[axis]);
    if (radEq(a, b)) return null;
    proof = [
      {
        id: 'affine-parallel-levels',
        title: tr('Уравнения параллельных плоскостей'),
        lines: [`${one.name.tex}:\\quad ${axis}=${radToTex(a)}`, `${two.name.tex}:\\quad ${axis}=${radToTex(b)}`],
        note: tr(
          'Векторы {{0}} и {{1}} непропорциональны, как и векторы {{2}} и {{3}}. У всех четырёх приращение координаты {{4}} равно нулю. Поэтому в каждой плоскости эта координата постоянна. Её значения различны, значит, плоскости параллельны.',
          [...planes.flatMap(({ pairs }) => pairs.map(([a, b]) => label(a, b))), axis],
        ),
        cues,
      },
    ];
  } else {
    const coefficients = second.directions.map((direction) => affineCoefficients(first.directions, direction));
    if (coefficients.some((value) => value === null)) return null;
    const off = offPlaneStep(frame, first, second.origin, cues);
    if (!off) return null;
    proof = [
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
    ];
  }
  return {
    ok: true,
    solution: {
      coordinateFrame: 'affine',
      question: tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [one.name.display, two.name.display]),
      steps: [...frame.steps(), ...proof],
      answerText: tr('Плоскости {{0}} и {{1}} параллельны', [one.name.display, two.name.display]),
      answerTex: `${one.name.tex}\\parallel ${two.name.tex}`,
      cues,
      warnings: [],
    },
  };
}

/** Each authored endpoint is the average of the three vertices opposite its starting vertex. */
function tetrahedronCentroid(frame: AffineCoordinates, input: SolveInput, ends: readonly [Pt, Pt][], point: Pt) {
  if (frame.source !== 'tetrahedron' || new Set(ends.map(([from]) => from.id)).size !== ends.length) return;
  const vertices = new Set(frame.basis.map(({ id }) => id));
  const faceCentres = ends.every(([from, to]) => {
    const definition = input.scene?.points.find(({ id }) => id === to.id)?.def;
    return (
      vertices.has(from.id) &&
      definition?.kind === 'face-center' &&
      definition.definition !== 'parallelogram-diagonals' &&
      definition.refs.length === 3 &&
      new Set(definition.refs).size === 3 &&
      definition.refs.every((id) => id !== from.id && vertices.has(id))
    );
  });
  if (!faceCentres) return;
  const share = radFromRat(rat(3n, 4n));
  const center = vScale(
    frame.basis.reduce((sum, vertex) => vAdd(sum, vertex.position), v3int(0, 0, 0)),
    radFromRat(rat(1n, 4n)),
  );
  if (
    !vEq(center, point.position) ||
    !ends.every(([from, to]) => vEq(vSub(center, from.position), vScale(vSub(to.position, from.position), share)))
  )
    return;
  const name = escapeName(point.name);
  const verticesTex = frame.basis.map((vertex) => escapeName(vertex.name)).join('+');
  return {
    title: tr('Среднее четырёх вершин'),
    lines: [
      `${name}=\\dfrac{${verticesTex}}{4}`,
      ...ends.map(
        ([from, to]) =>
          `${name}=\\dfrac{${escapeName(from.name)}+3${escapeName(to.name)}}{4}=${escapeName(from.name)}+\\dfrac{3}{4}\\,${vectorTex(from, to)}`,
      ),
    ],
    note: tr(
      'Буквы обозначают радиус-векторы относительно одного начала. Центр грани лежит на двух третях медианы от вершины. В его формуле берём треть от вершины и две трети от середины противоположной стороны. Значит, вес каждой вершины грани равен 1/3.',
    ),
  };
}

/** Read one vertex-to-centroid segment and two opposite-edge midpoint carriers from authored definitions. */
function mixedTetrahedronCentroid(frame: AffineCoordinates, input: SolveInput, ends: readonly [Pt, Pt][], point: Pt) {
  if (frame.source !== 'tetrahedron' || !input.scene) return;
  const vertices = new Map(frame.basis.map((vertex) => [vertex.id, vertex]));
  const definitions = new Map(input.scene.points.map(({ id, def }) => [id, def]));
  const known = new Map((input.allPoints ?? []).map((p) => [p.id, p]));
  const half = radFromRat(rat(1n, 2n));
  const name = escapeName(point.name);
  const average = `\\dfrac{${frame.basis.map(({ name }) => escapeName(name)).join('+')}}{4}`;
  const observedCenter = vScale(
    frame.basis.reduce((sum, vertex) => vAdd(sum, vertex.position), v3int(0, 0, 0)),
    radFromRat(rat(1n, 4n)),
  );
  if (!vEq(observedCenter, point.position)) return;

  const pairOfVertices = (p: Pt) => {
    const def = definitions.get(p.id);
    return def?.kind === 'midpoint' && def.a !== def.b && vertices.has(def.a) && vertices.has(def.b) ? [def.a, def.b] : undefined;
  };
  const bimedian = (a: Pt, b: Pt) => {
    const first = pairOfVertices(a);
    if (!first) return;
    const def = definitions.get(b.id);
    const division = def && authoredRelativeDefinition(def);
    const other = division?.kind === 'division' && division.a === a.id ? known.get(division.b) : undefined;
    const carrierEnd = other ?? b;
    const second = pairOfVertices(carrierEnd);
    if (!second || first.some((id) => second.includes(id))) return;
    const share = other && division?.kind === 'division' ? division.t : RAD_ONE;
    if (radSign(radSub(share, half)) <= 0) return;
    return { a, b, carrierEnd, share, edges: [first, second] };
  };
  const mids = ends.map(([a, b]) => bimedian(a, b) ?? bimedian(b, a)).filter((carrier) => carrier !== undefined);
  const cevian = (a: Pt, b: Pt) => {
    const def = definitions.get(b.id);
    return vertices.has(a.id) &&
      def?.kind === 'face-center' &&
      def.definition !== 'parallelogram-diagonals' &&
      new Set(def.refs).size === 3 &&
      def.refs.length === 3 &&
      def.refs.every((id) => id !== a.id && vertices.has(id))
      ? { a, b, refs: def.refs.map((id) => vertices.get(id)!) }
      : undefined;
  };
  const cevians = ends.map(([a, b]) => cevian(a, b) ?? cevian(b, a)).filter((segment) => segment !== undefined);
  if (mids.length !== 2 || cevians.length !== 1) return;
  const [{ a, b, refs }] = cevians;
  const [firstCarrier] = mids;
  const [first, second] = firstCarrier.edges;
  const onFirstEdge = first.includes(a.id);
  const incidentMidpoint = onFirstEdge ? firstCarrier.a : firstCarrier.carrierEnd;
  const alongEdge = (onFirstEdge ? first : second).find((id) => id !== a.id)!;
  const vertex = vertices.get(alongEdge)!;
  const cues = mids.flatMap(({ a, b, carrierEnd }): Cue[] =>
    carrierEnd === b
      ? []
      : [pointCue(carrierEnd), { kind: 'segment', from: a.position, to: carrierEnd.position, color: 'aux', label: label(a, carrierEnd) }],
  );
  return {
    title: tr('Среднее четырёх вершин'),
    lines: [
      `${name}=${average}`,
      `${escapeName(b.name)}=\\dfrac{${refs.map(({ name }) => escapeName(name)).join('+')}}{3}`,
      equalityChainTex([
        name,
        `\\dfrac{${escapeName(a.name)}+3${escapeName(b.name)}}{4}`,
        `${escapeName(a.name)}+\\dfrac{3}{4}\\,${vectorTex(a, b)}`,
      ]),
      ...mids.flatMap(({ a, b, carrierEnd, share }) => [
        `${name}=\\dfrac{${escapeName(a.name)}+${escapeName(carrierEnd.name)}}{2}=${average}`,
        ...(carrierEnd === b
          ? []
          : [
              `${vectorTex(a, b)}=${radToTex(share)}\\,${vectorTex(a, carrierEnd)}`,
              `${vectorTex(a, point)}=\\dfrac12\\,${vectorTex(a, carrierEnd)}=${radToTex(radDiv(half, share)!)}\\,${vectorTex(a, b)}`,
            ]),
      ]),
    ],
    note: tr(
      'Буквы — радиус-векторы. Центр грани делит медиану как 2 : 1, поэтому равен среднему трёх вершин. Прямые {{0}} и {{1}} различны: первая проходит через {{2}}, а вторая пересекает ребро {{3}} только в середине {{4}}. Значит, общая точка единственна.',
      [
        label(a, b),
        label(firstCarrier.a, firstCarrier.carrierEnd),
        displayName(a.name),
        label(a, vertex),
        displayName(incidentMidpoint.name),
      ],
    ),
    cues,
  };
}

function concurrent(input: SolveInput): SolveOutcome | null {
  const ends = ['s1', 's2', 's3'].map((slot) => input.slots[slot] as [Pt, Pt]);
  const frame = prepareAffineCoordinates(input, ends.flat());
  if (!frame) return null;
  const [[a, b], [c, d], [e, f]] = ends;
  const u = frame.vector(a, b),
    v = frame.vector(c, d);
  const columns = [u, vNeg(v)];
  const target = frame.vector(a, c);
  const first = affineCoefficients(columns, target);
  if (!first) return null;
  const equations = affinePairElimination(columns[0], columns[1], target);
  if (!equations) return null;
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
  const meetingTex = vecToTex(coefficients);
  const centroid = tetrahedronCentroid(frame, input, ends, point);
  const mixedCentroid = centroid ? undefined : mixedTetrahedronCentroid(frame, input, ends, point);
  const average = centroid ?? mixedCentroid;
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
        ...(average ? [] : frame.steps()),
        {
          id: 'affine-concurrent-meeting',
          ...(average ?? {
            title: tr('Точка пересечения {{0}} и {{1}}', [label(a, b), label(c, d)]),
            lines: [
              `${escapeName(a.name)}+t_1\\,${vectorTex(a, b)}=${escapeName(c.name)}+t_2\\,${vectorTex(c, d)}`,
              ...equations,
              `t_1=${radToTex(first[0])},\\quad t_2=${radToTex(first[1])}`,
              `${nameTex}=${escapeName(a.name)}+${radToTex(first[0])}\\,${vectorTex(a, b)}=${meetingTex}`,
              `${escapeName(c.name)}+${radToTex(first[1])}\\,${vectorTex(c, d)}=${meetingTex}`,
            ],
            note: tr(
              'Из двух независимых уравнений находим единственные t₁ и t₂. При подстановке все три координаты совпадают, поэтому прямые пересекаются только в {{0}}.',
              [displayName(name)],
            ),
          }),
          cues: average ? [...cues, ...(mixedCentroid?.cues ?? [])] : [cues[0], cues[1], cues[3]],
          ...(fromScene ? {} : { defines: displayName(name) }),
        },
        ...(average
          ? []
          : [
              {
                id: 'affine-concurrent-third',
                title: tr('Отрезок {{0}} проходит через {{1}}', [label(e, f), displayName(name)]),
                lines: [
                  `t_3=${radToTex(third[0])}\\in\\left(0;\\,1\\right)`,
                  `${escapeName(e.name)}+t_3\\,${vectorTex(e, f)}=${meetingTex}=${nameTex}`,
                ],
                note: tr('При этом значении t₃ получаем те же три координаты. Точка {{0}} лежит внутри отрезка {{1}}.', [
                  displayName(name),
                  label(e, f),
                ]),
                cues,
              },
            ]),
        {
          id: 'affine-concurrent-ratios',
          title: tr('В каком отношении {{0}} делит отрезки', [displayName(name)]),
          lines: centroid
            ? [
                `0<\\dfrac{3}{4}<1,\\quad 1-\\dfrac{3}{4}=\\dfrac{1}{4}`,
                ...ends.map(([from, to]) => `${segment(from, point)}:${segment(point, to)}=\\dfrac{3}{4}:\\dfrac{1}{4}=3:1`),
              ]
            : mixedCentroid
              ? [
                  `t_1=${radToTex(parameters[0])},\\quad t_2=${radToTex(parameters[1])},\\quad t_3=${radToTex(parameters[2])}`,
                  't_1,t_2,t_3\\in(0;1)',
                  ...ends.map(([from, to], i) => ratioAnswerTex(segment(from, point), segment(point, to), values[i]!)),
                ]
              : parameters.flatMap((t, index) => [
                  `0<t_${index + 1}=${radToTex(t)}<1`,
                  `${segment(ends[index][0], point)}:${segment(point, ends[index][1])}=t_${index + 1}:(1-t_${index + 1})=${quotientSubstitutionTex([{ tex: radToTex(t) }], [radToTex(radSub(RAD_ONE, t))])}=${values[index]!.tex}`,
                ]),
          note: centroid
            ? tr(
                'До {{0}} от каждой вершины приходится три четверти отрезка. В среднем {{0}} все четыре вершины имеют положительный вес, поэтому {{0}} внутри тетраэдра, вне прямой ребра {{1}}. Значит, прямые {{2}} и {{3}} различны и пересекаются только в {{0}}.',
                [displayName(name), label(a, c), label(a, b), label(c, d)],
              )
            : mixedCentroid
              ? tr(
                  'Точка пересечения лежит внутри всех трёх отрезков, поскольку параметры между 0 и 1. Отношения частей равны t : (1 − t).',
                )
              : tr('Параметр t задаёт долю отрезка от первого конца до точки пересечения; оставшаяся доля равна 1 − t.'),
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
