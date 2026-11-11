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

import { RAD_ONE, type Rad, radAbs, radIsOne, radIsZero, radNeg, radSign, radSub } from '../math/rad';
import { displayName, escapeName, lengthAnswer, radToTex, valueInContextTex } from '../math/format';
import { type V3, vCross, vEq, vIsZero, vSub } from '../math/vec3';
import { coordinateSteps } from './constructedPoints';
import { planeOfSlot } from './givenPlane';
import { lengthDerivation, productSubstitutionTex, quotientSubstitutionTex, ratioAnswerTex, vectorTex } from './helpers';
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

/** `a + b·t` as a formula: a zero part is left out, a unit coefficient is not written. */
function linearInT(a: Rad, b: Rad): string {
  if (radIsZero(b)) return radToTex(a);
  const negative = radSign(b) < 0;
  const size = negative ? radNeg(b) : b;
  const term = `${radIsOne(size) ? '' : valueInContextTex(size, 'factor')}t`;
  if (radIsZero(a)) return negative ? `-${term}` : term;
  return `${radToTex(a)}${negative ? '-' : '+'}${term}`;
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

  const planeName = given.name.display;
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

  const lineCues: Cue[] = [
    { kind: 'line', through: a.position, direction: u, color: 'b', label },
    { kind: 'segment', from: a.position, to: b.position, color: 'b', label },
  ];
  const meetingCue: Cue = { kind: 'point', at: meeting.point, label: display, color: 'result' };
  const steps: SolutionStep[] = [...(options.before ?? [])];
  let planeCue: Cue = { kind: 'plane', plane: given.plane, color: 'a' };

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
    steps.push(...coordinateSteps(input, [...cutting.points, a, b]).map((step) => ({ ...step, id: id(step.id) })));
    steps.push(...cutting.steps.map((step) => ({ ...step, id: id(step.id) })));
    // The trace method has drawn the line and named the point; the parameter alone is left to find.
    if (!tracing) {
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
    steps.push({
      id: id('meeting-parameter'),
      title: tr('Точка пересечения с плоскостью'),
      lines: planeMeetingLines(a, { tex: vectorTex(a, b), vec: u }, p0, cutting.normal, meeting, nameTex),
      note: tr(
        'Точка {{0}} прямой лежит в плоскости {{1}}, когда вектор от точки {{2}} плоскости к ней перпендикулярен нормали. Это линейное уравнение относительно t.',
        [display, planeName, displayName(p0.name)],
      ),
      cues: [planeCue, ...lineCues, meetingCue],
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
