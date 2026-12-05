import { tr } from '../i18n/messages';
/**
 * «Отношение, в котором плоскость делит отрезок» and «Длина отрезка до точки пересечения
 * с плоскостью» in coordinates: one derivation of where the line of the segment meets the
 * plane, and two ways to end it. The refusals were decided before this runs
 * (`segmentPlaneGate`), so the meeting exists and, for the ratio, lies inside the segment.
 *
 * The coordinate method calls it alone; the trace method calls it after the trace that draws
 * the meeting (`before`), and then the construction is not repeated: the line's own
 * parametric form is left out and a point the traces named is not given a second letter.
 *
 * A meeting point the statement itself gives — a midpoint or a point of the line by a share,
 * through which the plane is drawn — is not solved for: it IS the meeting, and its share is
 * the ratio. Solving for it would name one letter twice, as the given point and as the
 * «found» one.
 */

import { RAD_ONE, type Rad, radAbs, radAdd, radAsRat, radFromRat, radIsZero, radNeg, radSub } from '../math/rad';
import { displayName, escapeName, lengthAnswer, linearFormTex, radToTex, toSmallestIntegers } from '../math/format';
import { rat } from '../math/rational';
import { type V3, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { coordinateSteps } from './constructedPoints';
import { planeOfSlot } from './givenPlane';
import { lengthDerivation, linearInT, productSubstitutionTex, quotientSubstitutionTex, ratioAnswerTex, vectorTex } from './helpers';
import { coordinateSymbols } from './dimensions';
import { hasGivenCoordinates, substituteEquation } from './coordinateShared';
import { cuttingPlaneStep, vectorLine } from './planeSteps';
import {
  divisionRatio,
  meetingDistance,
  meetingPointName,
  planeMeetingLines,
  segmentMeetsPlane,
  segmentPlaneRefusal,
  type SegmentPlaneKind,
} from './segmentPlane';

import type { Cue, GivenPlane, Pt, SolutionStep, SolveOutcome, SolveInput } from './types';

/** Two short orthogonality equations can give the normal directly in the chosen frame. */
function normalByElimination(directions: readonly V3[], [a, b, c]: readonly bigint[]): { lines: string[]; multiplier: string } | undefined {
  if (a !== 1n) return undefined;
  const integer = (value: Rad): bigint | undefined => {
    const q = radAsRat(value);
    return q?.d === 1n ? q.n : undefined;
  };
  const [[x1, y1, z1], [x2, y2, z2]] = directions.map(({ x, y, z }) => [integer(x), integer(y), integer(z)]);
  if (x1 === undefined || (y1 !== 1n && y1 !== -1n) || z1 === undefined || x2 === undefined || y2 === undefined || z2 === undefined)
    return undefined;
  const factor = -y2 / y1;
  const coefficient = factor * z1 + z2;
  if (coefficient === 0n || factor === 0n) return undefined;
  const linear = (y: bigint, z: bigint) => linearFormTex(0n, y, z, 0n, ['', 'u', 'v']);
  return {
    multiplier: String(factor),
    lines: [
      '\\vec n=(1;u;v)',
      `\\begin{cases}${linear(y1, z1)}=${-x1}\\\\${linear(y2, z2)}=${-x2}\\end{cases}`,
      `${linear(0n, coefficient)}=${-factor * x1 - x2}`,
      `v=${c},\\quad u=${b},\\quad \\vec n=(1;${b};${c})`,
    ],
  };
}

function planeValue([a, b, c, d]: readonly bigint[], point: V3): Rad {
  const asRad = (n: bigint) => radFromRat(rat(n));
  return radAdd(vDot({ x: asRad(a), y: asRad(b), z: asRad(c) }, point), asRad(d));
}

/**
 * The point the plane field passes through that the statement puts on the line of the segment
 * by a share (a midpoint, a ratio, a point of a line), when that point is the meeting itself.
 */
function statedMeeting(input: SolveInput, given: GivenPlane, a: Pt, b: Pt, meeting: V3): Pt | null {
  const through = given.through.find((point) => vEq(point.position, meeting));
  const def = through && input.scene?.points.find((point) => point.id === through.id)?.def;
  if (!through || !def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line')) return null;
  // The line the definition names is the line of the segment, not another line through the same place.
  const ends = [def.a, def.b].map((id) => (input.allPoints ?? []).find((point) => point.id === id));
  if (ends.some((end) => !end)) return null;
  const along = vSub(b.position, a.position);
  return ends.every((end) => vIsZero(vCross(vSub(end!.position, a.position), along))) ? through : null;
}

export function solveSegmentPlane(
  input: SolveInput,
  kind: SegmentPlaneKind,
  options: { before?: readonly SolutionStep[]; prefix?: string } = {},
): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const meeting = segmentMeetsPlane(a.position, b.position, given.plane);
  if (!meeting.ok) {
    return {
      ok: false,
      error:
        segmentPlaneRefusal(kind, meeting, { from: displayName(a.name), to: displayName(b.name), plane: given.name.display }) ??
        tr('Точка пересечения не найдена'),
    };
  }
  const tracing = options.before !== undefined;
  const id = (name: string) => `${options.prefix ?? ''}${name}`;
  const parallelReference = !tracing && given.form === 'parallel-plane' ? given.parallelTo : null;
  const planeName = parallelReference ? 'α' : given.name.display;
  const start = displayName(a.name);
  const end = displayName(b.name);
  const label = `${start}${end}`;
  const line = `${escapeName(a.name)}${escapeName(b.name)}`;
  const u = vSub(b.position, a.position);
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  // The meeting point is named as the scene names it, or gets a fresh letter. A meeting at
  // the start is the start itself, and a second name for it would say nothing.
  const { name, fromScene } = meetingPointName(known, meeting);
  const sceneName = fromScene ? name : null;
  const display = displayName(name);
  const nameTex = escapeName(name);
  const stated = meeting.where === 'inside' ? statedMeeting(input, given, a, b, meeting.point) : null;
  const [p0] = given.through;
  let endpointReading = false;

  const lineCues: Cue[] = [
    { kind: 'line', through: a.position, direction: u, color: 'b', label },
    { kind: 'segment', from: a.position, to: b.position, color: 'b', label },
  ];
  const meetingCue: Cue = { kind: 'point', at: meeting.point, label: display, color: 'result' };
  const steps: SolutionStep[] = [...(options.before ?? [])];
  let planeCue: Cue = { kind: 'plane', plane: given.plane, color: 'a', ...(parallelReference ? { label: planeName } : {}) };

  if (stated) {
    if (!tracing) {
      steps.push({
        id: id('meeting-given'),
        title: tr('Точка {{0}} — пересечение {{1}} с плоскостью {{2}}', [display, label, planeName]),
        // The meeting lies strictly inside the segment, so the start is a point of the line off the plane.
        lines: [`${nameTex}\\in ${line}`, `${nameTex}\\in\\alpha`, `${escapeName(a.name)}\\notin\\alpha`, `${line}\\cap\\alpha=${nameTex}`],
        note: tr(
          'Точка {{0}} лежит на прямой {{1}} по условию и в плоскости {{2}}, так как плоскость проведена через неё. Прямая {{1}} не лежит в плоскости {{2}}: её точка {{3}} плоскости не принадлежит. Значит, {{0}} — их единственная общая точка.',
          [display, label, planeName, start],
        ),
        cues: [planeCue, ...lineCues, meetingCue],
      });
    }
  } else {
    const cutting = cuttingPlaneStep(given, input.scale, undefined, {
      id: 'plane-equation',
      title: tr('Плоскость {{0}}', [planeName]),
      pointsNote: tr('Нормаль перпендикулярна двум векторам плоскости, а точка плоскости — любая из трёх заданных.'),
    });
    if (!cutting) return { ok: false, error: tr('Плоскость не определена') };
    planeCue = cutting.step.cues[0];
    if (given.form === 'parallel-plane' && planeCue.kind === 'plane') planeCue = { ...planeCue, label: planeName };
    const planeAnchorCue: Cue[] =
      given.form === 'parallel-plane' ? [{ kind: 'point', at: p0.position, label: displayName(p0.name), color: 'a' }] : [];
    const { x, y, z } = cutting.normal;
    const coefficients =
      !tracing &&
      meeting.where === 'inside' &&
      (given.form === 'parallel-plane' || (given.form === 'parallel-lines' && kind === 'segment-plane-length'))
        ? toSmallestIntegers([x, y, z, radNeg(vDot(cutting.normal, p0.position))])
        : null;
    endpointReading = coefficients !== null && kind === 'segment-plane-length';
    const givenPoints = [...cutting.points, a, b];
    if ((!endpointReading && given.form !== 'parallel-plane') || !hasGivenCoordinates(input, givenPoints)) {
      steps.push(...coordinateSteps(input, givenPoints).map((step) => ({ ...step, id: id(step.id) })));
    }
    if (coefficients && given.form === 'parallel-lines') {
      const directionVectors = given.lines.map(([first, last]) => vSub(last.position, first.position));
      const directions = given.lines.map(([first, last], index) => vectorLine(first, last, directionVectors[index]));
      const [normalStep, equationStep] = cutting.steps;
      const compactNormal = normalByElimination(directionVectors, coefficients);
      if (compactNormal) {
        const [A, B, C, D] = coefficients;
        const planeLeft = linearFormTex(A, B, C, 0n, coordinateSymbols(input.scale));
        const starts = [...new Set(given.lines.map(([first]) => first))];
        const checks = starts.map((point) => ({ point, value: planeValue(coefficients, point.position) }));
        const strictlyParallel = checks.every(({ value }) => !radIsZero(value));
        const outside = strictlyParallel ? checks.map(({ point, value }) => `f(${escapeName(point.name)})=${radToTex(value)}\\ne0`) : [];
        steps.push({
          ...equationStep,
          id: id(equationStep.id),
          title: tr('Нормаль и уравнение плоскости'),
          lines: [
            ...directions,
            ...compactNormal.lines,
            `${planeLeft}+s=0`,
            `${escapeName(p0.name)}:\\ ${substituteEquation(A, B, C, 0n, p0.position)}+s=0,\\quad s=${D}`,
            equationStep.lines.at(-1)!,
            ...outside,
          ],
          note:
            tr(
              'Нормаль с первой координатой 1 перпендикулярна обоим направлениям. Умножаем первое уравнение на {{0}} и прибавляем второе. Подстановка точки {{1}} даёт свободный член.',
              [compactNormal.multiplier, displayName(p0.name)],
            ) +
            (strictlyParallel
              ? tr(' Здесь f — левая часть уравнения. На каждой прямой есть точка вне плоскости, поэтому обе прямые параллельны плоскости.')
              : ''),
        });
      } else {
        steps.push({ ...normalStep, id: id(normalStep.id), lines: [...directions, ...normalStep.lines] });
        steps.push({ ...equationStep, id: id(equationStep.id), title: tr('Уравнение плоскости') });
      }
    } else {
      steps.push(
        ...cutting.steps.map((step) => ({
          ...step,
          id: id(step.id),
          ...(parallelReference && step.id === 'plane-equation'
            ? {
                lines: [
                  `\\alpha\\parallel (${parallelReference.map(({ name }) => escapeName(name)).join('')}),\\quad ${escapeName(p0.name)}\\in\\alpha`,
                  ...step.lines,
                ],
              }
            : {}),
          cues:
            given.form === 'parallel-plane' && step.id === 'plane-equation'
              ? [planeCue, ...step.cues.slice(1), ...planeAnchorCue]
              : step.cues,
        })),
      );
    }
    // The trace method has drawn the line and named the point; the parameter alone is left to find.
    if (!tracing && !endpointReading) {
      steps.push({
        id: id('line-parameter'),
        title: tr('Прямая {{0}} в параметрической форме', [label]),
        lines: [
          vectorLine(a, b, u),
          `X(t)=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
          `X(t)=\\left(${linearInT(a.position.x, u.x)};\\ ${linearInT(a.position.y, u.y)};\\ ${linearInT(a.position.z, u.z)}\\right)`,
        ],
        note: tr('Точка X(t) прямой {{0}}: при t = 0 это {{1}}, при t = 1 — {{2}}, между ними лежит отрезок.', [label, start, end]),
        cues: lineCues,
      });
    }
    let intersection: Pick<SolutionStep, 'lines' | 'note'>;
    if (coefficients && given.form === 'parallel-plane') {
      const [A, B, C, D] = coefficients;
      const coordinates = [linearInT(a.position.x, u.x), linearInT(a.position.y, u.y), linearInT(a.position.z, u.z)] as const;
      const substituted = linearFormTex(A, B, C, D, coordinates.map((part) => `\\left(${part}\\right)`) as [string, string, string]);
      const startValue = planeValue(coefficients, a.position);
      const rate = planeValue([A, B, C, 0n], u);
      const parameter = linearInT(startValue, rate);
      intersection = {
        lines: [
          ...(endpointReading ? [`X(t)=${escapeName(a.name)}+t\\,${vectorTex(a, b)}=\\left(${coordinates.join(';\\ ')}\\right)`] : []),
          `${substituted}=${parameter}=0`,
          `t=${radToTex(meeting.t)},\\quad 0<t<1,\\quad ${nameTex}=X(t)`,
        ],
        note: tr(
          'Подставим координаты точки X(t) прямой {{0}} в уравнение плоскости {{1}}. Корень находится между 0 и 1, поэтому точка {{2}} лежит на отрезке.',
          [label, planeName, display],
        ),
      };
    } else if (coefficients) {
      const [A, B, C, D] = coefficients;
      const startValue = planeValue(coefficients, a.position);
      const endValue = planeValue(coefficients, b.position);
      const parameter = linearInT(startValue, radSub(endValue, startValue));
      intersection = {
        lines: [
          `f=${linearFormTex(A, B, C, D, coordinateSymbols(input.scale))}`,
          `f(${escapeName(a.name)})=${substituteEquation(A, B, C, D, a.position)}=${radToTex(startValue)}`,
          `f(${escapeName(b.name)})=${substituteEquation(A, B, C, D, b.position)}=${radToTex(endValue)}`,
          `${nameTex}=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
          `f(${nameTex})=${parameter}=0`,
          `t=${radToTex(meeting.t)},\\quad 0<t<1`,
        ],
        note: tr(
          'Обозначим левую часть уравнения плоскости через f. Вдоль прямой {{0}} она линейна по t и принимает значения f({{1}}), f({{2}}) при t = 0 и t = 1. Значение t для точки {{3}} находим из f = 0.',
          [label, start, end, display],
        ),
      };
    } else {
      intersection = {
        lines: planeMeetingLines(a, { tex: vectorTex(a, b), vec: u }, p0, cutting.normal, meeting, nameTex),
        note: tr(
          'Точка {{0}} прямой лежит в плоскости {{1}}, когда вектор от точки {{2}} плоскости к ней перпендикулярен нормали. Это линейное уравнение относительно t.',
          [display, planeName, displayName(p0.name)],
        ),
      };
    }
    steps.push({
      id: id('meeting-parameter'),
      title:
        sceneName === null && !tracing ? tr('{{0}} — точка пересечения с плоскостью', [display]) : tr('Точка пересечения с плоскостью'),
      ...intersection,
      cues: [planeCue, ...planeAnchorCue, ...lineCues, meetingCue],
      ...(sceneName === null && !tracing ? { defines: display } : {}),
    });
  }

  const first = `${escapeName(a.name)}${nameTex}`;
  const second = `${nameTex}${escapeName(b.name)}`;
  const atStart = vEq(a.position, meeting.point);
  const partCue = (from: V3, to: V3, text: string): Cue => ({ kind: 'segment', from, to, color: 'result', label: text });
  // A stated point is the plane's by statement; after a trace the same is said in the step that uses it.
  const statedLine = stated ? [`\\overrightarrow{${first}}=t\\,${vectorTex(a, b)},\\qquad t=${radToTex(meeting.t)}`] : [];
  const statedNote =
    stated && tracing
      ? tr('{{0}} задана на {{1}} условием и лежит в плоскости α, а след α на грани не совпадает с {{1}}: это точка их пересечения. ', [
          display,
          label,
        ])
      : '';
  let answerTex: string;
  let closing: Cue[];

  if (kind === 'segment-plane-ratio') {
    const rest = radSub(RAD_ONE, meeting.t);
    const value = divisionRatio(meeting.t);
    if (value === null) return { ok: false, error: tr('Отношение не удаётся записать точно') };
    closing = [partCue(a.position, meeting.point, `${start}${display}`), partCue(meeting.point, b.position, `${display}${end}`)];
    steps.push({
      id: id('division-ratio'),
      title: tr('Отношение {{0}}{{1}} : {{2}}{{3}}', [start, display, display, end]),
      lines: [
        ...statedLine,
        `\\dfrac{${first}}{${second}}=\\dfrac{t}{1-t}=${quotientSubstitutionTex([{ tex: radToTex(meeting.t) }], [radToTex(rest)])}=${value.tex}`,
      ],
      note: stated
        ? statedNote +
          tr(
            'Положение {{0}} на отрезке задано условием: {{1}}{{0}} = t·{{1}}{{2}}, а {{0}}{{2}} = (1 − t)·{{1}}{{2}}, поэтому {{1}}{{0}} : {{0}}{{2}} = t : (1 − t).',
            [display, start, end],
          )
        : tr(
            'Параметр t — доля отрезка {{0}} от {{1}} до {{2}}: {{3}}{{4}} = t·{{5}}, а {{6}}{{7}} = (1 − t)·{{8}}. Точка {{9}} лежит внутри отрезка, 0 < t < 1.',
            [label, start, display, start, display, label, display, end, label, display],
          ),
      cues: [planeCue, ...closing, meetingCue],
    });
    answerTex = ratioAnswerTex(first, second, value);
  } else {
    // A stated point has no coordinates before this step: the frame is printed here, for the segment alone.
    if (stated) steps.push(...coordinateSteps(input, [a, b]).map((step) => ({ ...step, id: id(step.id) })));
    const length = lengthDerivation(vectorTex(a, b), u);
    const distance = meetingDistance(meeting.t, length.lengthSquared);
    const where =
      meeting.where === 'from'
        ? tr('Плоскость проходит через {{0}}: точка пересечения совпадает с {{1}}, длина равна нулю.', [start, start])
        : meeting.where === 'inside'
          ? tr('Точка {{0}} лежит на отрезке {{1}}.', [display, label])
          : meeting.where === 'to'
            ? tr('Точка {{0}} совпадает с {{1}}.', [display, end])
            : tr('Точка {{0}} лежит на продолжении отрезка {{1}} за точкой {{2}}.', [
                display,
                label,
                meeting.where === 'before' ? start : end,
              ]);
    closing = atStart ? [] : [partCue(a.position, meeting.point, `${start}${display}`)];
    steps.push({
      id: id('meeting-distance'),
      title: tr('Длина {{0}}{{1}}', [start, display]),
      lines: [
        ...statedLine,
        ...(endpointReading ? [vectorLine(a, b, u)] : []),
        ...length.lines,
        `${first}=\\left|t\\right|\\cdot ${line}=${productSubstitutionTex([radAbs(meeting.t), length.value])}=${distance.tex}`,
      ],
      note: stated
        ? statedNote +
          tr('Положение {{0}} на отрезке задано условием: {{1}}{{0}} = t·{{1}}{{2}}, поэтому {{1}}{{0}} = |t|·{{1}}{{2}}. {{3}}', [
            display,
            start,
            end,
            where,
          ])
        : tr('{{0}}{{1}} = |t|·{{2}}, так как {{3}} = {{4}} + t·{{5}}. {{6}}', [start, display, label, display, start, label, where]),
      cues: [planeCue, ...closing, meetingCue],
    });
    answerTex = `${first} = ${lengthAnswer(distance)}`;
  }

  return {
    ok: true,
    solution: {
      ...(kind === 'segment-plane-ratio' && stated ? { coordinateFrame: 'affine' as const } : {}),
      question:
        kind === 'segment-plane-ratio'
          ? tr('Отношение, в котором плоскость {{0}} делит отрезок {{1}}, считая от {{2}}', [planeName, label, start])
          : tr('Длина отрезка от {{0}} до точки пересечения прямой {{1}} с плоскостью {{2}}', [start, label, planeName]),
      steps,
      answerTex,
      cues: [planeCue, { kind: 'segment', from: a.position, to: b.position, color: 'b', label }, ...closing, meetingCue],
      warnings: [],
    },
  };
}
