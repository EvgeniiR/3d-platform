import { tr } from '../i18n/messages';
/**
 * The coordinate proofs of the proof tasks (`claims.ts` decides the claim first).
 *
 * Every solver here receives a claim that holds — `solve` refused a false one before any method
 * ran — so each argument only exhibits the certificate: the vector relation, the vanishing scalar
 * product, the mixed product, the parameters. The certificate is exact arithmetic on the given
 * coordinates; a step states its conclusion in words beside the formula.
 */

import { displayName, escapeName, radToTex, valueInContextTex, vecToTex } from '../math/format';
import { RAD_ONE, type Rad, radDiv, radIsOne, radIsZero, radMul, radSub, radToNumber } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vScale, vSub, vTriple } from '../math/vec3';
import { concurrency, concurrencyAnswer, concurrencyPointName, type ClaimKind } from './claims';
import { coordinateSteps } from './constructedPoints';
import { planeOfSlot } from './givenPlane';
import { dotSubstitutionLines, factorTex, quotientSubstitutionTex, tripleDeterminantTex, vectorTex, type ExactOrApprox } from './helpers';
import { meetingLines } from './lineMeeting';
import { cuttingPlaneStep, vectorLine } from './planeSteps';

import type { Cue, Pt, SolutionStep, SolveOutcome, SolveInput, PerpendicularTaskKind } from './types';

const label = (a: Pt, b: Pt): string => `${displayName(a.name)}${displayName(b.name)}`;
const tex = (a: Pt, b: Pt): string => `${escapeName(a.name)}${escapeName(b.name)}`;

const notExact = (what: string): SolveOutcome => ({ ok: false, error: tr('{{0}} не удаётся записать точно.', [what]) });

/** `k` with `v = k·u` for parallel non-zero vectors, read off the first non-zero component; null when not expressible. */
function factorBetween(u: V3, v: V3): Rad | null {
  const axis = (['x', 'y', 'z'] as const).find((name) => !radIsZero(u[name]));
  if (axis === undefined) return null;
  const k = radDiv(v[axis], u[axis]);
  return k !== null && vEq(vScale(u, k), v) ? k : null;
}

/** `k\,` in front of a vector, with a unit factor left out. */
const factorPrefix = (k: Rad): string => (radIsOne(k) ? '' : `${factorTex(k)}\\,`);

function lineCue(from: Pt, to: Pt, color: 'a' | 'b'): Cue {
  return { kind: 'line', through: from.position, direction: vSub(to.position, from.position), color, label: label(from, to) };
}

function vectorCue(from: Pt, to: Pt, color: 'a' | 'b'): Cue {
  return { kind: 'vector', from: from.position, to: to.position, color, label: label(from, to) };
}

/** The recolouring of a plane step's cue: the second plane of a claim is drawn in the second colour. */
function recolour(step: SolutionStep, color: 'a' | 'b'): SolutionStep {
  return { ...step, cues: step.cues.map((cue) => (cue.kind === 'plane' ? { ...cue, color } : cue)) };
}

export function solveProof(kind: Exclude<ClaimKind, PerpendicularTaskKind>, input: SolveInput): SolveOutcome {
  switch (kind) {
    case 'prove-lines-parallel':
      return solveLinesParallel(input);
    case 'prove-line-plane-parallel':
      return solveLinePlane(input);
    case 'prove-planes-parallel':
      return solvePlanes(input);
    case 'prove-lines-skew':
      return solveLinesSkew(input);
    case 'prove-segments-concurrent':
      return solveConcurrent(input);
  }
}

/** The step every two-line proof opens with, after the coordinates. */
function directionStep(a1: Pt, a2: Pt, c1: Pt, c2: Pt, cues: Cue[]): SolutionStep {
  return {
    id: 'direction-vectors',
    title: tr('Направляющие векторы'),
    lines: [
      `\\vec{a}=${vectorLine(a1, a2, vSub(a2.position, a1.position))}`,
      `\\vec{b}=${vectorLine(c1, c2, vSub(c2.position, c1.position))}`,
    ],
    note: tr('Направляющий вектор прямой — вектор между двумя её точками: разность их координат.'),
    cues: [...cues, vectorCue(a1, a2, 'a'), vectorCue(c1, c2, 'b')],
  };
}

function solveLinesParallel(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const u = vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  const k = factorBetween(u, v);
  if (k === null) return notExact(tr('Коэффициент пропорциональности векторов'));
  const first = label(a1, a2);
  const second = label(c1, c2);
  const ab = vectorTex(a1, a2);
  const cd = vectorTex(c1, c2);
  const ac = vSub(c1.position, a1.position);
  const lines: Cue[] = [lineCue(a1, a2, 'a'), lineCue(c1, c2, 'b')];
  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [a1, a2, c1, c2]),
    directionStep(a1, a2, c1, c2, lines),
    {
      id: 'collinear-directions',
      title: tr('Направления коллинеарны'),
      lines: [`${cd}=k\\,${ab}`, `k=${radToTex(k)}`, `${factorTex(k)}\\cdot${vecToTex(u)}=${vecToTex(v)}`],
      note: tr(
        'Каждая координата вектора {{0}} равна соответствующей координате вектора {{1}}, умноженной на k, поэтому векторы коллинеарны: прямые параллельны или совпадают.',
        [second, first],
      ),
      cues: lines,
    },
    {
      id: 'not-coincident',
      title: tr('Прямые не совпадают'),
      lines: [`${vectorTex(a1, c1)}=${vecToTex(ac)}`, `${vectorTex(a1, c1)}\\times${ab}=${vecToTex(vCross(ac, u))}\\ne\\vec{0}`],
      note: tr('Произведение не равно нулю: точка {{0}} не лежит на прямой {{1}}, поэтому прямые различны, а значит, параллельны.', [
        displayName(c1.name),
        first,
      ]),
      cues: [...lines, { kind: 'segment', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: tr('Доказательство: прямые {{0}} и {{1}} параллельны', [first, second]),
      steps,
      answerText: tr('Прямые {{0}} и {{1}} параллельны', [first, second]),
      answerTex: `${cd}=${factorPrefix(k)}${ab},\\ ${escapeName(c1.name)}\\notin ${tex(a1, a2)}`,
      cues: lines,
      warnings: [],
    },
  };
}

function solveLinePlane(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [m, n] = input.slots.line;
  const cutting = cuttingPlaneStep(given, input.scale, undefined, {
    id: 'claim-plane',
    title: tr('Плоскость {{0}}', [given.name.display]),
    pointsNote: tr('Задаём плоскость уравнением: по нему проверим направление прямой и положение её точки.'),
  });
  if (!cutting) return { ok: false, error: tr('Плоскость не определена') };
  const planeName = given.name.display;
  const line = label(m, n);
  const u = vSub(n.position, m.position);
  const [p0] = given.through;
  const off = vSub(m.position, p0.position);
  const planeCue = cutting.step.cues[0];
  const lineCues: Cue[] = [lineCue(m, n, 'b')];
  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [...cutting.points, m, n]),
    cutting.step,
    {
      id: 'direction-vector',
      title: tr('Направляющий вектор прямой'),
      lines: [vectorLine(m, n, u)],
      note: tr('Направляющий вектор прямой {{0}} — разность координат второй и первой её точек.', [line]),
      cues: [planeCue, ...lineCues, vectorCue(m, n, 'b')],
    },
    {
      id: 'normal-dot',
      title: tr('Направление параллельно плоскости'),
      lines: dotSubstitutionLines(`\\vec{n}\\cdot${vectorTex(m, n)}`, cutting.normal, u, vDot(cutting.normal, u)),
      note: tr(
        'Скалярное произведение нормали плоскости и направляющего вектора равно нулю: прямая {{0}} параллельна плоскости {{1}} или лежит в ней.',
        [line, planeName],
      ),
      cues: [planeCue, ...lineCues],
    },
    {
      id: 'point-off-plane',
      title: tr('Точка {{0}} не лежит в плоскости', [displayName(m.name)]),
      lines: [
        `${vectorTex(p0, m)}=${vecToTex(off)}`,
        ...dotSubstitutionLines(`\\vec{n}\\cdot${vectorTex(p0, m)}`, cutting.normal, off, vDot(cutting.normal, off)),
      ],
      note: tr(
        'Скалярное произведение не равно нулю: точка {{0}} не лежит в плоскости {{1}}, поэтому прямая {{2}} не лежит в ней, а значит, параллельна ей.',
        [displayName(m.name), planeName, line],
      ),
      cues: [planeCue, ...lineCues, { kind: 'point', at: m.position, label: displayName(m.name), color: 'result' }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [line, planeName]),
      steps,
      answerText: tr('Прямая {{0}} параллельна плоскости {{1}}', [line, planeName]),
      answerTex: `\\vec{n}\\cdot${vectorTex(m, n)}=0,\\ ${escapeName(m.name)}\\notin ${given.name.tex}`,
      cues: [planeCue, ...lineCues],
      warnings: [],
    },
  };
}

function solvePlanes(input: SolveInput): SolveOutcome {
  const one = planeOfSlot(input, 'plane1');
  const two = planeOfSlot(input, 'plane2');
  if (typeof one === 'string') return { ok: false, error: one };
  if (typeof two === 'string') return { ok: false, error: two };
  const first = cuttingPlaneStep(one, input.scale, undefined, {
    id: 'plane-one',
    title: tr('Плоскость {{0}}', [one.name.display]),
    pointsNote: tr('Задаём плоскость уравнением: нормаль перпендикулярна двум векторам плоскости.'),
  });
  const second = cuttingPlaneStep(two, input.scale, undefined, {
    id: 'plane-two',
    title: tr('Плоскость {{0}}', [two.name.display]),
    pointsNote: tr('Так же задаём вторую плоскость: нормаль и уравнение.'),
  });
  if (!first || !second) return { ok: false, error: tr('Плоскость не определена') };
  const k = factorBetween(first.normal, second.normal);
  if (k === null) return notExact(tr('Коэффициент пропорциональности нормалей'));
  const names = [one.name.display, two.name.display];
  const [p0] = one.through;
  const [q0] = two.through;
  const off = vSub(q0.position, p0.position);
  const planeCues: Cue[] = [first.step.cues[0], recolour(second.step, 'b').cues[0]];
  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [...first.points, ...second.points]),
    first.step,
    recolour(second.step, 'b'),
    {
      id: 'normals-collinear',
      title: tr('Нормали коллинеарны'),
      lines: [
        `\\vec{n}_1=${vecToTex(first.normal)},\\ \\vec{n}_2=${vecToTex(second.normal)}`,
        `\\vec{n}_2=k\\,\\vec{n}_1,\\ k=${radToTex(k)}`,
        `${factorTex(k)}\\cdot${vecToTex(first.normal)}=${vecToTex(second.normal)}`,
      ],
      note: tr('Нормали плоскостей {{0}} и {{1}} пропорциональны, поэтому плоскости параллельны или совпадают.', [names[0], names[1]]),
      cues: planeCues,
    },
    {
      id: 'point-off-plane',
      title: tr('Плоскости не совпадают'),
      lines: [
        `${vectorTex(p0, q0)}=${vecToTex(off)}`,
        ...dotSubstitutionLines(`\\vec{n}_1\\cdot${vectorTex(p0, q0)}`, first.normal, off, vDot(first.normal, off)),
      ],
      note: tr(
        'Скалярное произведение не равно нулю: точка {{0}} плоскости {{1}} не лежит в плоскости {{2}}, поэтому плоскости различны, а значит, параллельны.',
        [displayName(q0.name), names[1], names[0]],
      ),
      cues: [...planeCues, { kind: 'point', at: q0.position, label: displayName(q0.name), color: 'result' }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [names[0], names[1]]),
      steps,
      answerText: tr('Плоскости {{0}} и {{1}} параллельны', [names[0], names[1]]),
      answerTex: `\\vec{n}_2=${factorPrefix(k)}\\vec{n}_1,\\ ${escapeName(q0.name)}\\notin ${one.name.tex}`,
      cues: planeCues,
      warnings: [],
    },
  };
}

function solveLinesSkew(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const u = vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  const ac = vSub(c1.position, a1.position);
  const triple = vTriple(ac, u, v);
  const first = label(a1, a2);
  const second = label(c1, c2);
  const between = vectorTex(a1, c1);
  const lines: Cue[] = [lineCue(a1, a2, 'a'), lineCue(c1, c2, 'b')];
  const direction = directionStep(a1, a2, c1, c2, lines);
  const flat = (['x', 'y', 'z'] as const).find(
    (axis) =>
      radIsZero(u[axis]) && !radIsZero(v[axis]) && (['x', 'y', 'z'] as const).every((other) => other === axis || radIsZero(v[other])),
  );
  const perpendicularMeet =
    flat &&
    (() => {
      const [p, q] = (['x', 'y', 'z'] as const).filter((axis) => axis !== flat);
      const minor = radSub(radMul(ac[p], u[q]), radMul(ac[q], u[p]));
      if (radIsZero(minor)) return;
      const level = radToTex(a1.position[flat]);
      const pair = (v: V3) => `\\left(${radToTex(v[p])};\\ ${radToTex(v[q])}\\right)`;
      const projected = { ...c1.position, [flat]: a1.position[flat] };
      const factor = (value: Rad) => valueInContextTex(value, 'factor');
      const firstProduct = `${factor(ac[p])}\\cdot${factor(u[q])}`;
      const secondProduct = `${factor(ac[q])}\\cdot${factor(u[p])}`;
      return {
        id: 'skew-axis-plane',
        title: tr('Пересечение с плоскостью {{0}} = {{1}}', [flat, level]),
        lines: [
          `${tex(a1, a2)}\\subset\\{${flat}=${level}\\}`,
          `${tex(c1, c2)}\\cap\\{${flat}=${level}\\}=\\bigl\\{${vecToTex(projected)}\\bigr\\}`,
          `(\\Delta ${p},\\Delta ${q}):\\quad ${pair(ac)},\\quad ${pair(u)}`,
          `${firstProduct}-${secondProduct}=${radToTex(minor)}\\ne0`,
        ],
        note: tr(
          'У {{0}} координата {{1}} постоянна, а у {{2}} меняется только она. Прямые непараллельны. Приращения от {{3}} до точки пересечения и вдоль {{0}} непропорциональны, поэтому единственная точка {{2}} в плоскости лежит вне {{0}}. Значит, прямые скрещиваются.',
          [first, flat, second, displayName(a1.name)],
        ),
        cues: lines,
      };
    })();
  const scene = input.scene;
  const authoredCoordinates =
    scene?.template === null &&
    [a1, a2, c1, c2].every((point) => scene.points.some((source) => source.id === point.id && source.def.kind === 'coords'));
  const steps: SolutionStep[] = perpendicularMeet
    ? [...(authoredCoordinates ? [] : coordinateSteps(input, [a1, a2, c1, c2])), direction, perpendicularMeet]
    : [
        ...coordinateSteps(input, [a1, a2, c1, c2]),
        direction,
        {
          id: 'joining-vector',
          title: tr('Вектор между точками прямых'),
          lines: [vectorLine(a1, c1, ac)],
          note: tr('Вектор от точки {{0}} прямой {{1}} к точке {{2}} прямой {{3}}.', [
            displayName(a1.name),
            first,
            displayName(c1.name),
            second,
          ]),
          cues: [...lines, { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
        },
        {
          id: 'mixed-product',
          title: tr('Смешанное произведение'),
          // The determinant and its value on two lines: on one the row overflowed a phone's column.
          lines: [
            `\\left(${between},\\vec{a},\\vec{b}\\right)=${tripleDeterminantTex(ac, u, v)}`,
            `\\left(${between},\\vec{a},\\vec{b}\\right)=${radToTex(triple)}\\ne 0`,
          ],
          note: tr(
            'Смешанное произведение не равно нулю: три вектора не лежат в одной плоскости, поэтому и прямые {{0}} и {{1}} не лежат в одной плоскости. Значит, они скрещиваются.',
            [first, second],
          ),
          cues: [...lines, { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
        },
      ];
  return {
    ok: true,
    solution: {
      question: tr('Доказательство: прямые {{0}} и {{1}} скрещиваются', [first, second]),
      steps,
      answerText: tr('Прямые {{0}} и {{1}} скрещиваются', [first, second]),
      answerTex: perpendicularMeet
        ? `${tex(a1, a2)}\\cap ${tex(c1, c2)}=\\varnothing,\\quad ${tex(a1, a2)}\\nparallel ${tex(c1, c2)}`
        : `\\left(${between},${vectorTex(a1, a2)},${vectorTex(c1, c2)}\\right)\\ne 0`,
      cues: lines,
      warnings: [],
    },
  };
}

function solveConcurrent(input: SolveInput): SolveOutcome {
  const found = concurrency(input);
  if (!found) return notExact(tr('Точку пересечения отрезков'));
  const [[a, a1], [b, b1], [c, c1]] = ['s1', 's2', 's3'].map((key) => input.slots[key]);
  const ends: [Pt, Pt][] = [
    [a, a1],
    [b, b1],
    [c, c1],
  ];
  const { name, fromScene } = concurrencyPointName(input, found.point);
  const nameTex = escapeName(name);
  const display = displayName(name);
  const g: Pt = { id: 'claim-common-point', name, position: found.point };
  const labels = ends.map(([from, to]) => label(from, to));
  const colours = ['a', 'b', 'aux'] as const;
  const segmentCues: Cue[] = ends.map(([from, to], i) => ({
    kind: 'segment',
    from: from.position,
    to: to.position,
    color: colours[i],
    label: labels[i],
  }));
  const pointCue: Cue = { kind: 'point', at: found.point, label: display, color: 'result' };
  const [w, wEnd] = ends[2];
  const ab = vSub(b.position, a.position);
  const u = vSub(a1.position, a.position);
  const v = vSub(b1.position, b.position);
  const onSecond = vSub(found.point, b.position);
  // The claim holds, so the first two lines meet: the proof shows exactly that, and a pair that does not is refused.
  if (vIsZero(vCross(u, v)) || !radIsZero(vTriple(ab, u, v))) return notExact(tr('Точку пересечения отрезков'));
  const cg = vSub(found.point, w.position);
  const cc1 = vSub(wEnd.position, w.position);
  const ratio = (t: Rad): ExactOrApprox | null => {
    const value = radDiv(t, radSub(RAD_ONE, t));
    return value === null ? null : { exact: value, tex: radToTex(value), approx: radToNumber(value) };
  };
  const values = found.ts.map(ratio);
  if (values.some((value) => value === null)) return notExact(tr('Отношение деления'));
  const parts = ends.map(([from, to]) => ({ first: `${escapeName(from.name)}${nameTex}`, second: `${nameTex}${escapeName(to.name)}` }));

  const steps: SolutionStep[] = [
    ...coordinateSteps(input, ends.flat()),
    {
      id: 'lines-coplanar',
      title: tr('Прямые {{0}} и {{1}} лежат в одной плоскости и не параллельны', [labels[0], labels[1]]),
      lines: [
        vectorLine(a, a1, u),
        vectorLine(b, b1, v),
        `${vectorTex(a, a1)}\\times${vectorTex(b, b1)}=${vecToTex(vCross(u, v))}\\ne\\vec{0}`,
        vectorLine(a, b, ab),
        // The determinant and its value on two lines: on one the row overflows a phone's column.
        `\\left(${vectorTex(a, b)},${vectorTex(a, a1)},${vectorTex(b, b1)}\\right)=${tripleDeterminantTex(ab, u, v)}`,
        `\\left(${vectorTex(a, b)},${vectorTex(a, a1)},${vectorTex(b, b1)}\\right)=0`,
      ],
      note: tr(
        'Векторное произведение направляющих векторов не равно нулю, поэтому прямые {{0}} и {{1}} не параллельны. Смешанное произведение равно нулю: три вектора лежат в одной плоскости, поэтому и прямые лежат в одной плоскости и пересекаются.',
        [labels[0], labels[1]],
      ),
      cues: [segmentCues[0], segmentCues[1]],
    },
    {
      id: 'meeting-point',
      title: tr('Точка пересечения {{0}} и {{1}}', [labels[0], labels[1]]),
      lines: [
        ...meetingLines(a, a1, b, b1, { t: found.ts[0], point: found.point }, nameTex),
        vectorLine(b, g, onSecond),
        `${vectorTex(b, g)}=t_2\\,${vectorTex(b, b1)},\\ t_2=${radToTex(found.ts[1])}`,
      ],
      note: tr(
        'Прямые пересекаются: умножив уравнение {{2}} + t·a = {{3}} + s·b векторно на b, находим t = t₁ (параметр на {{0}}) и подставляем в уравнение первой прямой. Вектор {{4}} пропорционален вектору {{5}} с коэффициентом t₂: точка лежит и на прямой {{1}}.',
        [labels[0], labels[1], displayName(a.name), displayName(b.name), `${displayName(b.name)}${display}`, labels[1]],
      ),
      cues: [segmentCues[0], segmentCues[1], pointCue],
      ...(fromScene ? {} : { defines: display }),
    },
    {
      id: 'third-through',
      title: tr('Отрезок {{0}} проходит через {{1}}', [labels[2], display]),
      lines: [
        // Two lines: both vectors on one did not fit the explanation column of a phone or a board.
        `${vectorTex(w, g)}=${vecToTex(cg)}`,
        `${vectorTex(w, wEnd)}=${vecToTex(cc1)}`,
        `${vectorTex(w, g)}=t_3\\,${vectorTex(w, wEnd)},\\ t_3=${radToTex(found.ts[2])}\\in\\left(0;\\,1\\right)`,
      ],
      note: tr(
        'Вектор от {{0}} к {{1}} пропорционален вектору {{2}} с коэффициентом строго между 0 и 1: точка {{3}} лежит строго внутри отрезка {{4}}.',
        [displayName(w.name), display, labels[2], display, labels[2]],
      ),
      cues: [...segmentCues, pointCue],
    },
    {
      id: 'division-ratios',
      title: tr('В каком отношении {{0}} делит отрезки', [display]),
      lines: ends.map((_, i) => {
        const t = found.ts[i];
        const rest = radSub(RAD_ONE, t);
        const value = values[i] as ExactOrApprox;
        return `${parts[i].first}:${parts[i].second}=t_${i + 1}:\\left(1-t_${i + 1}\\right)=${quotientSubstitutionTex([{ tex: radToTex(t) }], [radToTex(rest)])}=${value.tex}`;
      }),
      note: tr(
        'Параметр tᵢ — доля отрезка от его первого конца до точки {{0}}: части относятся как tᵢ : (1 − tᵢ). Все три параметра лежат строго между 0 и 1, поэтому {{1}} внутри каждого из отрезков.',
        [display, display],
      ),
      cues: [...segmentCues, pointCue],
    },
  ];

  const answer = concurrencyAnswer(
    ends,
    name,
    values.map((value) => (value as ExactOrApprox).exact as Rad),
  );

  return {
    ok: true,
    solution: {
      question: tr('Доказательство: отрезки {{0}} пересекаются в одной точке', [labels.join(', ')]),
      steps,
      ...answer,
      cues: [...segmentCues, pointCue],
      warnings: [],
    },
  };
}
