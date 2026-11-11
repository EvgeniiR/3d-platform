/** The coordinate method for the length of a segment, the ratio of two segments and the position of two lines. */
import { tr } from '../i18n/messages';

import { radAbs, radDiv, radIsZero, radToNumber, RAD_ZERO } from '../math/rad';
import { radToTex, vecToTex, displayName, escapeName, lengthAnswer } from '../math/format';
import { vCross, vIsZero, vSub } from '../math/vec3';
import {
  crossDeterminantTex,
  divideRoots,
  dotSubstitutionLines,
  type ExactOrApprox,
  lengthDerivation,
  ratioAnswerTex,
  tripleDeterminantTex,
  vectorTex,
} from './helpers';
import { type Cue, type CueColor, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { meetingLines, positionAnswer, relateLines } from './lineMeeting';
import { coordinateSteps } from './constructedPoints';
import { vectorLine } from './planeSteps';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { dividedTex } from './coordinateShared';

/** A segment's name inside a formula: `AB`, `AC_{1}`. */
function segmentTex(from: Pt, to: Pt): string {
  return `${escapeName(from.name)}${escapeName(to.name)}`;
}

function segmentLabel(from: Pt, to: Pt): string {
  return `${displayName(from.name)}${displayName(to.name)}`;
}

export function solveSegmentLength(input: SolveInput): SolveOutcome {
  const [a, b] = input.slots.segment;
  const v = vSub(b.position, a.position);
  if (vIsZero(v)) return { ok: false, error: tr('Концы отрезка совпадают') };

  const name = segmentTex(a, b);
  const label = segmentLabel(a, b);
  const length = lengthDerivation(vectorTex(a, b), v);
  const resultCues: Cue[] = [{ kind: 'segment', from: a.position, to: b.position, color: 'result', label }];
  return {
    ok: true,
    solution: {
      question: tr('Длина отрезка {{0}}', [label]),
      steps: [
        ...coordinateSteps(input, [a, b]),
        {
          id: 'segment-vector',
          title: tr('Вектор {{0}}', [label]),
          lines: [vectorLine(a, b, v)],
          note: tr('Координаты вектора — разности координат конца и начала отрезка.'),
          cues: [{ kind: 'vector', from: a.position, to: b.position, color: 'a', label }],
        },
        {
          id: 'segment-length',
          title: tr('Длина отрезка'),
          lines: length.lines,
          note: tr(
            'Длина отрезка {{0}} равна длине вектора {{1}}, а она — корню из суммы квадратов его координат: это теорема Пифагора, применённая дважды.',
            [label, label],
          ),
          cues: resultCues,
        },
      ],
      answerTex: `${name} = ${lengthAnswer(length.value)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

export function solveSegmentRatio(input: SolveInput): SolveOutcome {
  const [p, q] = input.slots.s1;
  const [c, m] = input.slots.s2;
  const u = vSub(q.position, p.position);
  const w = vSub(m.position, c.position);
  if (vIsZero(u) || vIsZero(w)) return { ok: false, error: tr('Концы отрезка совпадают') };

  const first = segmentTex(p, q);
  const second = segmentTex(c, m);
  const cues: Cue[] = [
    { kind: 'vector', from: p.position, to: q.position, color: 'a', label: segmentLabel(p, q) },
    { kind: 'vector', from: c.position, to: m.position, color: 'b', label: segmentLabel(c, m) },
  ];
  const steps: SolutionStep[] = coordinateSteps(input, [p, q, c, m]);

  /*
   * Parallel segments: the vectors are collinear and the ratio is the factor between them,
   * which needs no lengths at all — `PQ = 2·CM` says it in one line where two square roots
   * would have to be divided back into the same number.
   */
  let value: ExactOrApprox | null = null;
  if (vIsZero(vCross(u, w))) {
    const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(w[key]))!;
    const k = radDiv(u[axis], w[axis]);
    if (k !== null) {
      value = { exact: radAbs(k), tex: radToTex(radAbs(k)), approx: Math.abs(radToNumber(k)) };
      steps.push({
        id: 'collinear-vectors',
        title: tr('Векторы {{0}} и {{1}} коллинеарны', [segmentLabel(p, q), segmentLabel(c, m)]),
        lines: [
          `${vectorTex(p, q)} = ${vecToTex(u)}`,
          `${vectorTex(c, m)} = ${vecToTex(w)}`,
          `${vectorTex(p, q)} = k\\,${vectorTex(c, m)}`,
          `k = ${dividedTex(radToTex(u[axis]), radToTex(w[axis]))} = ${radToTex(k)}`,
          `\\dfrac{${first}}{${second}} = \\left|k\\right| = ${value.tex}`,
        ],
        note: tr(
          'Векторы сонаправлены или противоположно направлены, поэтому один получается из другого умножением на число k; отношение длин равно его модулю.',
        ),
        cues,
      });
    }
  }
  if (value === null) {
    const one = lengthDerivation(vectorTex(p, q), u);
    const two = lengthDerivation(vectorTex(c, m), w);
    value = divideRoots(one.value, two.value);
    steps.push({
      id: 'first-length',
      title: tr('Длина {{0}}', [segmentLabel(p, q)]),
      lines: one.lines,
      note: tr('Длина вектора — корень из суммы квадратов его координат.'),
      cues: [cues[0]],
    });
    steps.push({
      id: 'second-length',
      title: tr('Длина {{0}}', [segmentLabel(c, m)]),
      lines: two.lines,
      note: tr('Так же находим длину второго отрезка.'),
      cues: [cues[1]],
    });
    steps.push({
      id: 'lengths-ratio',
      title: tr('Отношение длин'),
      lines: [`\\dfrac{${first}}{${second}} = ${dividedTex(one.value.tex, two.value.tex)} = ${value.tex}`],
      note: tr('Делим длину первого отрезка на длину второго.'),
      cues,
    });
  }
  return {
    ok: true,
    solution: {
      question: tr('Отношение длин отрезков {{0}} и {{1}}', [segmentLabel(p, q), segmentLabel(c, m)]),
      steps,
      answerTex: ratioAnswerTex(first, second, value),
      cues,
      warnings: [],
    },
  };
}

export function solveLinesPosition(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const u = vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  if (vIsZero(u) || vIsZero(v)) return { ok: false, error: tr('Точки, задающие прямую, совпадают') };

  const first = segmentLabel(a1, a2);
  const second = segmentLabel(c1, c2);
  const relation = relateLines(a1.position, u, c1.position, v);
  if (relation.kind === 'inexpressible') {
    return { ok: false, error: tr('Точку пересечения прямых {{0}} и {{1}} не удаётся записать точно.', [first, second]) };
  }

  const ac = vSub(c1.position, a1.position);
  const lineCues: Cue[] = [
    { kind: 'line', through: a1.position, direction: u, color: 'a', label: first },
    { kind: 'line', through: c1.position, direction: v, color: 'b', label: second },
  ];
  const between = vectorTex(a1, c1);
  const mixed = `\\left(${between},\\vec{a},\\vec{b}\\right)`;
  const betweenCue = (color: CueColor): Cue[] =>
    vIsZero(ac) ? [] : [{ kind: 'vector', from: a1.position, to: c1.position, color, label: segmentLabel(a1, c1) }];
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, c1, c2]);

  steps.push({
    id: 'direction-vectors',
    title: tr('Направляющие векторы'),
    lines: [`\\vec{a}=${vectorLine(a1, a2, u)}`, `\\vec{b}=${vectorLine(c1, c2, v)}`],
    note: tr(
      'Направляющий вектор прямой — вектор между двумя её точками: разность их координат. Прямые параллельны или совпадают ровно тогда, когда их направляющие векторы коллинеарны.',
    ),
    cues: [
      ...lineCues,
      { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: first },
      { kind: 'vector', from: c1.position, to: c2.position, color: 'b', label: second },
    ],
  });

  const directions = vCross(u, v);
  const collinear = vIsZero(directions);
  // Lines that are not in one plane are skew whatever their directions: the mixed product alone settles it.
  if (relation.kind !== 'skew')
    steps.push({
      id: 'directions-cross',
      title: tr('Коллинеарны ли направления?'),
      lines: [`\\vec{a}\\times\\vec{b}=${crossDeterminantTex(u, v)}`, `\\vec{a}\\times\\vec{b}=${vecToTex(directions)}`],
      note: collinear
        ? tr('Векторное произведение равно нулю: направляющие векторы коллинеарны, прямые параллельны или совпадают.')
        : tr('Векторное произведение не равно нулю: направляющие векторы не коллинеарны, поэтому прямые не параллельны и не совпадают.'),
      cues: lineCues,
    });

  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const answer = positionAnswer(a1, a2, c1, c2, relation, known);
  const resultCues: Cue[] = [...lineCues];

  if (relation.kind === 'coincident' || relation.kind === 'parallel') {
    const shifted = vCross(ac, u);
    const same = relation.kind === 'coincident';
    steps.push({
      id: 'parallel-or-same',
      title: tr('Параллельны или совпадают'),
      lines: [`${between}=${vecToTex(ac)}`, `${between}\\times\\vec{a}=${vecToTex(shifted)}`],
      note: same
        ? tr('Произведение равно нулю: точка {{0}} лежит на прямой {{1}}, поэтому прямые {{2}} и {{3}} совпадают.', [
            displayName(c1.name),
            first,
            first,
            second,
          ])
        : tr('Произведение не равно нулю: точка {{0}} не лежит на прямой {{1}}, поэтому прямые {{2}} и {{3}} параллельны и различны.', [
            displayName(c1.name),
            first,
            first,
            second,
          ]),
      cues: [...lineCues, ...betweenCue('aux')],
    });
  } else if (relation.kind === 'skew') {
    steps.push({
      id: 'mixed-product',
      title: tr('Смешанное произведение'),
      lines: [`${between}=${vecToTex(ac)}`, `${mixed}=${tripleDeterminantTex(ac, u, v)}=${radToTex(relation.triple)}`],
      note: tr(
        'Смешанное произведение не равно нулю: три вектора не лежат в одной плоскости, поэтому и прямые {{0}} и {{1}} не лежат в одной плоскости. Значит, они скрещиваются.',
        [first, second],
      ),
      cues: [...lineCues, ...betweenCue('aux')],
    });
  } else {
    steps.push({
      id: 'mixed-product',
      title: tr('Смешанное произведение'),
      lines: [
        `${between}=${vecToTex(ac)}`,
        // The mixed product is the scalar product with the cross product of the directions found above.
        `${mixed}=${between}\\cdot\\left(\\vec{a}\\times\\vec{b}\\right)`,
        ...dotSubstitutionLines(mixed, ac, directions, RAD_ZERO),
      ],
      note: tr(
        'Смешанное произведение равно нулю: векторы лежат в одной плоскости, значит, прямые {{0}} и {{1}} лежат в одной плоскости. Они не параллельны, поэтому пересекаются.',
        [first, second],
      ),
      cues: [...lineCues, ...betweenCue('aux')],
    });
    // The point the lines share is named the way the scene names it, or gets a fresh letter.
    const { name, sceneName } = answer.meeting!;
    const nameTex = escapeName(name);
    resultCues.push({ kind: 'point', at: relation.point, label: displayName(name), color: 'result' });
    steps.push({
      id: 'meeting-point',
      title: tr('Точка пересечения'),
      lines: meetingLines(a1, a2, c1, c2, relation, nameTex),
      note: tr(
        'Общая точка — решение уравнения {{0}} + t·a = {{1}} + s·b: умножив его векторно на b, исключаем s и находим параметр t. Подставив t в уравнение прямой {{2}}, получаем координаты точки; она лежит и на прямой {{3}}.',
        [displayName(a1.name), displayName(c1.name), first, second],
      ),
      cues: [...lineCues, { kind: 'point', at: relation.point, label: displayName(name), color: 'result' }],
      ...(sceneName === null ? { defines: displayName(name) } : {}),
    });
  }

  return {
    ok: true,
    solution: {
      question: tr('Взаимное расположение прямых {{0}} и {{1}}', [first, second]),
      steps,
      answerText: answer.text,
      answerTex: answer.tex,
      cues: resultCues,
      warnings: [],
    },
  };
}

// ──────────────────── planes, areas, volumes ────────────────────
