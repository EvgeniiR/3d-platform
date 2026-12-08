/** The coordinate method for the length of a segment, the ratio of two segments and the position of two lines. */
import { tr } from '../i18n/messages';

import { radAbs, radDiv, radIsZero, radToNumber } from '../math/rad';
import { radToTex, vecToTex, displayName, escapeName, lengthAnswer } from '../math/format';
import { vCross, vEq, vIsZero, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import {
  crossDeterminantTex,
  divideRoots,
  factorTex,
  type ExactOrApprox,
  lengthDerivation,
  ratioAnswerTex,
  tripleDeterminantTex,
  vectorTex,
} from './helpers';
import { type Cue, type CueColor, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { diagonalMeetingAnswer, meetingLines, meetingParameterLines, positionAnswer, relateLines } from './lineMeeting';
import { coordinateSteps } from './constructedPoints';
import { vectorLine } from './planeSteps';
import { checkedFigureSource } from './rules/figureSources';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { dividedTex, hasGivenCoordinates } from './coordinateShared';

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
  const points = [p, q, c, m];
  const steps: SolutionStep[] = hasGivenCoordinates(input, points) ? [] : coordinateSteps(input, points);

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
          `k = ${dividedTex(radToTex(u[axis]), radToTex(w[axis]))} = ${radToTex(k)}`,
          `${vecToTex(u)} = ${factorTex(k)}\\cdot${vecToTex(w)}`,
          `\\dfrac{${first}}{${second}} = \\left|k\\right| = ${value.tex}`,
        ],
        note: tr(
          'Находим k по первой ненулевой координате второго вектора. Проверяем равенство всех координат после умножения на k. Отношение длин равно модулю k.',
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
    note: tr('Направляющий вектор прямой — вектор между двумя её точками: разность их координат.'),
    cues: [
      ...lineCues,
      { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: first },
      { kind: 'vector', from: c1.position, to: c2.position, color: 'b', label: second },
    ],
  });

  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const answer = positionAnswer(a1, a2, c1, c2, relation, known);
  let answerTex = answer.tex;
  let answerText = answer.text;
  const resultCues: Cue[] = [...lineCues];

  if (relation.kind === 'coincident' || relation.kind === 'parallel') {
    const shifted = vCross(ac, u);
    const same = relation.kind === 'coincident';
    steps.push({
      id: 'directions-cross',
      title: tr('Коллинеарны ли направления?'),
      lines: [`\\vec{a}\\times\\vec{b}=${crossDeterminantTex(u, v)}`, `\\vec{a}\\times\\vec{b}=${vecToTex(vCross(u, v))}`],
      note: tr('Векторное произведение равно нулю: направляющие векторы коллинеарны, прямые параллельны или совпадают.'),
      cues: lineCues,
    });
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
    const { name, sceneName } = answer.meeting!;
    const nameTex = escapeName(name);
    const pointCoordinates = vecToTex(relation.point);
    const coordinateAnswer =
      input.scale?.kind === 'symbol'
        ? `\\left(x_{${nameTex}};\\ y_{${nameTex}};\\ z_{${nameTex}}\\right)=${input.scale.symbol}\\,${pointCoordinates}`
        : `${nameTex}${pointCoordinates}`;
    const center = diagonalMeetingAnswer([a1, a2], [c1, c2], relation.point, name, () => {
      if (!input.scene?.template) return null;
      const { byId } = resolveScene(input.scene);
      if (
        ![a1, a2, c1, c2].every(({ id, position }) => {
          const actual = byId.get(id)?.position;
          return actual && vEq(actual, position);
        })
      )
        return null;
      return checkedFigureSource(input.scene);
    });
    answerText = center?.text ?? answerText;
    answerTex = center?.tex ?? `\\begin{gathered}${answer.tex}\\\\${coordinateAnswer}\\end{gathered}`;
    const direct = meetingParameterLines(a1, u, c1, v, relation, nameTex);
    if (!direct) {
      // The exact intersection can still be expressible when a row-reduction quotient is too wide.
      steps.push({
        id: 'mixed-product',
        title: tr('Смешанное произведение'),
        lines: [
          `\\vec{a}\\times\\vec{b}=${vecToTex(vCross(u, v))}\\ne 0`,
          `${between}=${vecToTex(ac)}`,
          `${mixed}=${tripleDeterminantTex(ac, u, v)}=0`,
        ],
        note: tr(
          'Смешанное произведение равно нулю: векторы лежат в одной плоскости, значит, прямые {{0}} и {{1}} лежат в одной плоскости. Они не параллельны, поэтому пересекаются.',
          [first, second],
        ),
        cues: [...lineCues, ...betweenCue('aux')],
      });
    }
    resultCues.push({ kind: 'point', at: relation.point, label: displayName(name), color: 'result' });
    steps.push({
      id: 'meeting-point',
      title: tr('Точка пересечения'),
      lines: direct ?? meetingLines(a1, a2, c1, c2, relation, nameTex),
      note: direct
        ? tr(
            'Параметр t относится к прямой {{0}}, а s — к прямой {{1}}. Приравниваем координаты. Два независимых уравнения однозначно определяют параметры. Подстановка в обе прямые даёт одинаковые три координаты, поэтому {{2}} — их единственная общая точка.',
            [first, second, displayName(name)],
          )
        : tr(
            'Параметр t относится к прямой {{0}}, а s — к прямой {{1}}. Равенство координат даёт векторное уравнение. Умножив его векторно на b, исключаем s и находим t. Подстановка t в уравнение прямой {{0}} даёт координаты общей точки.',
            [first, second],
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
      answerText,
      answerTex,
      cues: resultCues,
      warnings: [],
    },
  };
}

// ──────────────────── planes, areas, volumes ────────────────────
