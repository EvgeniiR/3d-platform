/**
 * The coordinate proofs of the proof tasks (`claims.ts` decides the claim first).
 *
 * Every solver here receives a claim that holds — `solve` refused a false one before any method
 * ran — so each argument only exhibits the certificate: the vector relation, the vanishing scalar
 * product, the mixed product, the parameters. The certificate is exact arithmetic on the given
 * coordinates; a step states its conclusion in words beside the formula.
 */

import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { RAD_ONE, type Rad, radAsRat, radDiv, radIsOne, radIsZero, radSub, radToNumber } from '../math/rad';
import { type V3, vCross, vDot, vEq, vScale, vSub, vTriple } from '../math/vec3';
import { concurrency, type ClaimKind } from './claims';
import { coordinateSteps } from './constructedPoints';
import { planeOfSlot } from './givenPlane';
import {
  MEETING_POINT_NAMES,
  dotSubstitutionLines,
  factorTex,
  freshPointName,
  nameAmong,
  quotientSubstitutionTex,
  ratioAnswerTex,
  tripleDeterminantTex,
  vectorTex,
  type ExactOrApprox,
} from './helpers';
import { meetingLines } from './lineMeeting';
import { cuttingPlaneStep, vectorLine } from './planeSteps';
import type { SolveInput } from './solvers';
import type { Cue, Pt, SolutionStep, SolveOutcome } from './types';

const label = (a: Pt, b: Pt): string => `${displayName(a.name)}${displayName(b.name)}`;
const tex = (a: Pt, b: Pt): string => `${escapeName(a.name)}${escapeName(b.name)}`;

const notExact = (what: string): SolveOutcome => ({ ok: false, error: `${what} не удаётся записать точно.` });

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

export function solveProof(kind: ClaimKind, input: SolveInput): SolveOutcome {
  switch (kind) {
    case 'prove-lines-parallel': return solveLinesParallel(input);
    case 'prove-line-plane-parallel': return solveLinePlane(input);
    case 'prove-planes-parallel': return solvePlanes(input);
    case 'prove-lines-skew': return solveLinesSkew(input);
    case 'prove-segments-concurrent': return solveConcurrent(input);
  }
}

/** The step every two-line proof opens with, after the coordinates. */
function directionStep(a1: Pt, a2: Pt, c1: Pt, c2: Pt, cues: Cue[]): SolutionStep {
  return {
    id: 'direction-vectors',
    title: 'Направляющие векторы',
    lines: [`\\vec{a}=${vectorLine(a1, a2, vSub(a2.position, a1.position))}`, `\\vec{b}=${vectorLine(c1, c2, vSub(c2.position, c1.position))}`],
    note: 'Направляющий вектор прямой — разность координат конца и начала.',
    cues: [...cues, vectorCue(a1, a2, 'a'), vectorCue(c1, c2, 'b')],
  };
}

function solveLinesParallel(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const u = vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  const k = factorBetween(u, v);
  if (k === null) return notExact('Коэффициент пропорциональности векторов');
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
      title: 'Направления коллинеарны',
      lines: [`${cd}=k\\,${ab}`, `k=${radToTex(k)}`, `${factorTex(k)}\\cdot${vecToTex(u)}=${vecToTex(v)}`],
      note: `Каждая координата вектора ${second} равна соответствующей координате вектора ${first}, умноженной на k, поэтому векторы коллинеарны: прямые параллельны или совпадают.`,
      cues: lines,
    },
    {
      id: 'not-coincident',
      title: 'Прямые не совпадают',
      lines: [`${vectorTex(a1, c1)}=${vecToTex(ac)}`, `${vectorTex(a1, c1)}\\times${ab}=${vecToTex(vCross(ac, u))}\\ne\\vec{0}`],
      note: `Произведение не равно нулю: точка ${displayName(c1.name)} не лежит на прямой ${first}, поэтому прямые различны, а значит, параллельны.`,
      cues: [...lines, { kind: 'segment', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: `Доказательство: прямые ${first} и ${second} параллельны`,
      steps,
      answerText: `Прямые ${first} и ${second} параллельны`,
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
    title: `Плоскость ${given.name.display}`,
    pointsNote: 'Задаём плоскость уравнением: по нему проверим направление прямой и положение её точки.',
  });
  if (!cutting) return { ok: false, error: 'Плоскость не определена' };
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
      title: 'Направляющий вектор прямой',
      lines: [vectorLine(m, n, u)],
      note: `Направляющий вектор прямой ${line} — разность координат конца и начала.`,
      cues: [planeCue, ...lineCues, vectorCue(m, n, 'b')],
    },
    {
      id: 'normal-dot',
      title: 'Направление параллельно плоскости',
      lines: dotSubstitutionLines(`\\vec{n}\\cdot${vectorTex(m, n)}`, cutting.normal, u, vDot(cutting.normal, u)),
      note: `Скалярное произведение нормали плоскости и направляющего вектора равно нулю: прямая ${line} параллельна плоскости ${planeName} или лежит в ней.`,
      cues: [planeCue, ...lineCues],
    },
    {
      id: 'point-off-plane',
      title: `Точка ${displayName(m.name)} не лежит в плоскости`,
      lines: [
        `${vectorTex(p0, m)}=${vecToTex(off)}`,
        ...dotSubstitutionLines(`\\vec{n}\\cdot${vectorTex(p0, m)}`, cutting.normal, off, vDot(cutting.normal, off)),
      ],
      note: `Скалярное произведение не равно нулю: точка ${displayName(m.name)} не лежит в плоскости ${planeName}, поэтому прямая ${line} не лежит в ней, а значит, параллельна ей.`,
      cues: [planeCue, ...lineCues, { kind: 'point', at: m.position, label: displayName(m.name), color: 'result' }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: `Доказательство: прямая ${line} параллельна плоскости ${planeName}`,
      steps,
      answerText: `Прямая ${line} параллельна плоскости ${planeName}`,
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
    id: 'plane-one', title: `Плоскость ${one.name.display}`,
    pointsNote: 'Задаём плоскость уравнением: нормаль перпендикулярна двум векторам плоскости.',
  });
  const second = cuttingPlaneStep(two, input.scale, undefined, {
    id: 'plane-two', title: `Плоскость ${two.name.display}`,
    pointsNote: 'Так же задаём вторую плоскость: нормаль и уравнение.',
  });
  if (!first || !second) return { ok: false, error: 'Плоскость не определена' };
  const k = factorBetween(first.normal, second.normal);
  if (k === null) return notExact('Коэффициент пропорциональности нормалей');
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
      title: 'Нормали коллинеарны',
      lines: [`\\vec{n}_1=${vecToTex(first.normal)},\\ \\vec{n}_2=${vecToTex(second.normal)}`, `\\vec{n}_2=k\\,\\vec{n}_1,\\ k=${radToTex(k)}`, `${factorTex(k)}\\cdot${vecToTex(first.normal)}=${vecToTex(second.normal)}`],
      note: `Нормали плоскостей ${names[0]} и ${names[1]} пропорциональны, поэтому плоскости параллельны или совпадают.`,
      cues: planeCues,
    },
    {
      id: 'point-off-plane',
      title: 'Плоскости не совпадают',
      lines: [
        `${vectorTex(p0, q0)}=${vecToTex(off)}`,
        ...dotSubstitutionLines(`\\vec{n}_1\\cdot${vectorTex(p0, q0)}`, first.normal, off, vDot(first.normal, off)),
      ],
      note: `Скалярное произведение не равно нулю: точка ${displayName(q0.name)} плоскости ${names[1]} не лежит в плоскости ${names[0]}, поэтому плоскости различны, а значит, параллельны.`,
      cues: [...planeCues, { kind: 'point', at: q0.position, label: displayName(q0.name), color: 'result' }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: `Доказательство: плоскости ${names[0]} и ${names[1]} параллельны`,
      steps,
      answerText: `Плоскости ${names[0]} и ${names[1]} параллельны`,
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
  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [a1, a2, c1, c2]),
    directionStep(a1, a2, c1, c2, lines),
    {
      id: 'joining-vector',
      title: 'Вектор между точками прямых',
      lines: [vectorLine(a1, c1, ac)],
      note: `Вектор от точки ${displayName(a1.name)} прямой ${first} к точке ${displayName(c1.name)} прямой ${second}.`,
      cues: [...lines, { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
    },
    {
      id: 'mixed-product',
      title: 'Смешанное произведение',
      // The determinant and its value on two lines: on one the row overflowed a phone's column.
      lines: [`\\left(${between},\\vec{a},\\vec{b}\\right)=${tripleDeterminantTex(ac, u, v)}`, `\\left(${between},\\vec{a},\\vec{b}\\right)=${radToTex(triple)}\\ne 0`],
      note: `Смешанное произведение не равно нулю: три вектора не лежат в одной плоскости, поэтому и прямые ${first} и ${second} не лежат в одной плоскости. Значит, они скрещиваются.`,
      cues: [...lines, { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: label(a1, c1) }],
    },
  ];
  return {
    ok: true,
    solution: {
      question: `Доказательство: прямые ${first} и ${second} скрещиваются`,
      steps,
      answerText: `Прямые ${first} и ${second} скрещиваются`,
      answerTex: `\\left(${between},${vectorTex(a1, a2)},${vectorTex(c1, c2)}\\right)\\ne 0`,
      cues: lines,
      warnings: [],
    },
  };
}

function solveConcurrent(input: SolveInput): SolveOutcome {
  const found = concurrency(input);
  if (!found) return notExact('Точку пересечения отрезков');
  const [[a, a1], [b, b1], [c, c1]] = ['s1', 's2', 's3'].map((key) => input.slots[key]);
  const ends: [Pt, Pt][] = [[a, a1], [b, b1], [c, c1]];
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const sceneName = nameAmong(known)(found.point);
  const name = sceneName ?? freshPointName(known, MEETING_POINT_NAMES);
  const nameTex = escapeName(name);
  const display = displayName(name);
  const g: Pt = { id: 'claim-common-point', name, position: found.point };
  const labels = ends.map(([from, to]) => label(from, to));
  const colours = ['a', 'b', 'aux'] as const;
  const segmentCues: Cue[] = ends.map(([from, to], i) => ({ kind: 'segment', from: from.position, to: to.position, color: colours[i], label: labels[i] }));
  const pointCue: Cue = { kind: 'point', at: found.point, label: display, color: 'result' };
  const [w, wEnd] = ends[2];
  const cg = vSub(found.point, w.position);
  const cc1 = vSub(wEnd.position, w.position);
  const ratio = (t: Rad): ExactOrApprox | null => {
    const value = radDiv(t, radSub(RAD_ONE, t));
    return value === null ? null : { exact: value, tex: radToTex(value), approx: radToNumber(value) };
  };
  const values = found.ts.map(ratio);
  if (values.some((value) => value === null)) return notExact('Отношение деления');
  const parts = ends.map(([from, to]) => ({ first: `${escapeName(from.name)}${nameTex}`, second: `${nameTex}${escapeName(to.name)}` }));

  const steps: SolutionStep[] = [
    ...coordinateSteps(input, ends.flat()),
    {
      id: 'meeting-point',
      title: `Точка пересечения ${labels[0]} и ${labels[1]}`,
      lines: [
        ...meetingLines(a, a1, b, b1, { t: found.ts[0], point: found.point }, nameTex),
        `${vectorTex(b, g)}=t_2\\,${vectorTex(b, b1)},\\ t_2=${radToTex(found.ts[1])}`,
      ],
      note: `Общая точка прямых ${labels[0]} и ${labels[1]}: умножив уравнение ${displayName(a.name)} + t·a = ${displayName(b.name)} + s·b векторно на b, находим t = t₁ (параметр на ${labels[0]}) и подставляем в уравнение первой прямой. Параметр на ${labels[1]} — t₂.`,
      cues: [segmentCues[0], segmentCues[1], pointCue],
      ...(sceneName === null ? { defines: display } : {}),
    },
    {
      id: 'third-through',
      title: `Отрезок ${labels[2]} проходит через ${display}`,
      lines: [
        // Two lines: both vectors on one did not fit the explanation column of a phone or a board.
        `${vectorTex(w, g)}=${vecToTex(cg)}`,
        `${vectorTex(w, wEnd)}=${vecToTex(cc1)}`,
        `${vectorTex(w, g)}=t_3\\,${vectorTex(w, wEnd)},\\ t_3=${radToTex(found.ts[2])}\\in\\left(0;\\,1\\right)`,
      ],
      note: `Вектор от ${displayName(w.name)} к ${display} пропорционален вектору ${labels[2]} с коэффициентом между 0 и 1: точка ${display} лежит на отрезке ${labels[2]} строго внутри него.`,
      cues: [...segmentCues, pointCue],
    },
    {
      id: 'division-ratios',
      title: `В каком отношении ${display} делит отрезки`,
      lines: ends.map((_, i) => {
        const t = found.ts[i];
        const rest = radSub(RAD_ONE, t);
        const value = values[i] as ExactOrApprox;
        return `${parts[i].first}:${parts[i].second}=t_${i + 1}:\\left(1-t_${i + 1}\\right)=${quotientSubstitutionTex([{ tex: radToTex(t) }], [radToTex(rest)])}=${value.tex}`;
      }),
      note: `Параметр tᵢ — доля отрезка от его первого конца до точки ${display}: части относятся как tᵢ : (1 − tᵢ). Все три параметра лежат строго между 0 и 1, поэтому ${display} внутри каждого из отрезков.`,
      cues: [...segmentCues, pointCue],
    },
  ];

  const exact = values.map((value) => (value as ExactOrApprox).exact);
  const rational = exact.map((value) => (value === null ? null : ratioText(value)));
  const starts = ends.map(([from]) => displayName(from.name));
  const all = labels.join(', ').replace(/, ([^,]*)$/, ' и $1');
  let answerText: string;
  if (rational.some((text) => text === null)) answerText = `Отрезки ${all} пересекаются в точке ${display}`;
  else if (rational.every((text) => text === rational[0])) answerText = `Отрезки ${all} пересекаются в точке ${display} и делятся ею в отношении ${rational[0]}, считая от ${starts.join(', ').replace(/, ([^,]*)$/, ' и $1')}`;
  else answerText = `Отрезки ${all} пересекаются в точке ${display} и делятся ею в отношениях ${rational.join(', ').replace(/, ([^,]*)$/, ' и $1')}, считая от ${starts.join(', ').replace(/, ([^,]*)$/, ' и $1')}`;

  return {
    ok: true,
    solution: {
      question: `Доказательство: отрезки ${labels.join(', ')} пересекаются в одной точке`,
      steps,
      answerText,
      answerTex: `${ends.map(([from, to]) => tex(from, to)).join('\\cap ')}=${nameTex},\\ ${ends.map((_, i) => ratioAnswerTex(parts[i].first, parts[i].second, values[i] as ExactOrApprox)).join(',\\ ')}`,
      cues: [...segmentCues, pointCue],
      warnings: [],
    },
  };
}

/** «3 : 1» for a positive rational value, null otherwise. */
function ratioText(value: Rad): string | null {
  const q = radAsRat(value);
  return q !== null && q.n > 0n ? `${q.n} : ${q.d}` : null;
}
