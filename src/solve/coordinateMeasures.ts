/** The coordinate method for the equation of a plane, the area of a triangle and the volume of a tetrahedron. */
import { tr } from '../i18n/messages';
import { coordinateList } from '../i18n/numbers';

import { type Plane } from '../geometry/section';
import { type Rad, radAbs, radFromRat, radIsOne, radIsZero, radMul, radNeg, radSign } from '../math/rad';
import {
  planeEquationTex,
  radToTex,
  rootValue,
  valueInContextTex,
  toSmallestIntegers,
  vecToTex,
  displayName,
  escapeName,
  lengthAnswer,
} from '../math/format';
import { rat } from '../math/rational';
import { type V3, vCross, vDot, vIsZero, vSub, vTriple } from '../math/vec3';
import {
  absTex,
  crossDeterminantTex,
  factorTex,
  lengthDerivation,
  scaleExact,
  tripleDeterminantTex,
  valueAnswerTex,
  vectorTex,
} from './helpers';
import { type Cue, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { coordinateSteps } from './constructedPoints';
import { normalOfPlane, planeOutline, vectorLine } from './planeSteps';
import { coordinateSymbols } from './dimensions';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { arrowTip, dividedTex } from './coordinateShared';

/**
 * `Ax + By + Cz + D` with exact coefficients that need not be integers: a term subtracted as
 * `- 24\sqrt{3}`, never added as a parenthesised negative; a coefficient of 1 is not written.
 */
function irrationalEquationTex(terms: readonly (readonly [Rad, string])[]): string {
  const parts: string[] = [];
  for (const [coefficient, variable] of terms) {
    if (radIsZero(coefficient)) continue;
    const negative = radSign(coefficient) < 0;
    const magnitude = negative ? radNeg(coefficient) : coefficient;
    const shown =
      variable !== '' && radIsOne(magnitude) ? '' : variable === '' ? radToTex(magnitude) : valueInContextTex(magnitude, 'factor');
    parts.push(`${negative ? ' - ' : parts.length === 0 ? '' : ' + '}${shown}${variable}`);
  }
  return parts.join('') || '0';
}

/** Substitution of a point's coordinates into Ax + By + Cz + D: 2·0 − 1·4 + 2·6 − 4 */
export function substituteEquation(a: bigint, b: bigint, c: bigint, d: bigint, point: V3, explicit = false): string {
  const parts: string[] = [];
  const push = (coefficient: bigint, value: Rad) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : parts.length === 0 ? '' : '+';
    const abs = coefficient < 0n ? -coefficient : coefficient;
    // In a distance formula every coefficient is written: `4·3 − 3·0 + 1·12 + 0`, not `… + 12`.
    const multiplier = abs === 1n && !explicit ? '' : `${abs}\\cdot`;
    parts.push(`${sign}${multiplier}${factorTex(value)}`);
  };
  push(a, point.x);
  push(b, point.y);
  push(c, point.z);
  // A zero free term is written too, so that no summand can be mistaken for it.
  if (d !== 0n || (explicit && parts.length > 0)) {
    parts.push(`${d < 0n ? '-' : parts.length === 0 ? '' : '+'}${d < 0n ? -d : d}`);
  }
  return parts.length > 0 ? parts.join('') : '0';
}

export function solvePlaneEquation(input: SolveInput): SolveOutcome {
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, 'n');
  if (!normal) return { ok: false, error: tr('Три точки лежат на одной прямой — плоскость не определена') };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);

  const planeCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'a', label: 'n' },
  ];
  // A ready equation: the normal becomes the answer, so it changes the colour role.
  const answerCues: Cue[] = [
    {
      kind: 'plane',
      plane,
      outline: planeOutline(p, q, r),
      color: 'a',
      label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
    },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'result', label: 'n' },
  ];
  const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'b' });

  const steps: SolutionStep[] = coordinateSteps(input, [p, q, r]);
  steps.push({
    id: 'plane-normal',
    title: tr('Нормаль плоскости'),
    lines: [vectorLine(p, q, vSub(q.position, p.position)), vectorLine(p, r, vSub(r.position, p.position)), ...normal.lines],
    // The «Уравнение плоскости» step that follows says the coefficients are the normal's
    // coordinates; repeating it here made the longest note in the whole task book.
    note: normal.note,
    cues: planeCues,
  });

  let answerTex: string;
  if (integers) {
    const [A, B, C, D] = integers;
    steps.push({
      id: 'free-term',
      title: tr('Свободный член'),
      lines: [
        // The free term is `d`, a lowercase letter: `D` is a vertex of the figure in half of these tasks.
        planeEquationTex(A, B, C, 0n, coordinateSymbols(input.scale)).replace(/\s*=\s*0$/, '+d=0'),
        `${escapeName(p.name)}:\\ ${substituteEquation(A, B, C, 0n, p.position)}+d=0`,
        `d=${radToTex(dValue)}`,
        planeEquationTex(A, B, C, D, coordinateSymbols(input.scale)),
      ],
      note: tr(
        'Коэффициенты при {{0}}, {{1}}, {{2}} — координаты нормали n. Свободный член d находим, подставив в уравнение координаты точки {{3}} плоскости.',
        [...coordinateSymbols(input.scale), displayName(p.name)],
      ),
      // Exactly this point is substituted — it is the one highlighted among the three.
      cues: [...planeCues, pointCue(p)],
    });
    steps.push({
      id: 'check',
      title: tr('Проверка'),
      lines: [p, q, r].map((point) => `${escapeName(point.name)}:\\ ${substituteEquation(A, B, C, D, point.position)} = 0`),
      note: tr('Подставляем каждую из трёх точек — все они должны обращать уравнение в верное равенство.'),
      cues: [...planeCues, pointCue(p), pointCue(q), pointCue(r)],
    });
    answerTex = planeEquationTex(A, B, C, D, coordinateSymbols(input.scale));
  } else {
    const n = normal.normal;
    const [x, y, z] = coordinateSymbols(input.scale);
    answerTex = `${irrationalEquationTex([
      [n.x, x],
      [n.y, y],
      [n.z, z],
      [dValue, ''],
    ])} = 0`;
    steps.push({
      id: 'plane-equation',
      title: tr('Уравнение плоскости'),
      lines: [answerTex],
      note:
        tr('Точка {{0}} лежит в плоскости тогда и только тогда, когда вектор из {{1}} в неё ', [
          coordinateList(coordinateSymbols(input.scale)),
          displayName(p.name),
        ]) +
        tr('перпендикулярен нормали: скалярное произведение равно нулю. ') +
        tr('Оно даёт уравнение первой степени: коэффициенты — координаты нормали, ') +
        tr(
          'свободный член — минус скалярное произведение нормали на радиус-вектор {{0}}. Коэффициенты не приводятся к целым числам, отсюда корни.',
          [displayName(p.name)],
        ),
      cues: answerCues,
    });
  }

  return {
    ok: true,
    solution: {
      question: tr('Уравнение плоскости {{0}}{{1}}{{2}}', [displayName(p.name), displayName(q.name), displayName(r.name)]),
      steps,
      answerTex,
      cues: answerCues,
      warnings: [],
    },
  };
}

export function solveTriangleArea(input: SolveInput): SolveOutcome {
  const [a, b, c] = input.slots.tri;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const cross = vCross(ab, ac);

  // A triangle and two vectors from a common vertex: their product is what computes the area.
  const sideCues: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'a', filled: true },
    { kind: 'vector', from: a.position, to: b.position, color: 'a' },
    { kind: 'vector', from: a.position, to: c.position, color: 'b' },
  ];

  const steps: SolutionStep[] = coordinateSteps(input, [a, b, c]);
  steps.push({
    id: 'side-vectors',
    title: tr('Векторы сторон'),
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac)],
    note:
      tr('Две стороны треугольника берём как векторы из общей вершины {{0}} — разности координат конца и начала. ', [displayName(a.name)]) +
      tr('Треугольник — половина построенного на них параллелограмма.'),
    cues: sideCues,
  });

  if (vIsZero(cross)) {
    /*
     * There is no triangle — and exactly that must be shown: two codirectional vectors from a
     * common vertex. An empty drawing «no area» does not explain, it hides the reason.
     */
    const collinearCues: Cue[] = [
      { kind: 'vector', from: a.position, to: b.position, color: 'a', label: `${displayName(a.name)}${displayName(b.name)}` },
      { kind: 'vector', from: a.position, to: c.position, color: 'b', label: `${displayName(a.name)}${displayName(c.name)}` },
      { kind: 'point', at: a.position, label: displayName(a.name), color: 'result' },
      { kind: 'point', at: b.position, label: displayName(b.name), color: 'result' },
      { kind: 'point', at: c.position, label: displayName(c.name), color: 'result' },
    ];
    return {
      ok: true,
      solution: {
        question: tr('Площадь треугольника {{0}}{{1}}{{2}}', [displayName(a.name), displayName(b.name), displayName(c.name)]),
        steps: [
          ...steps,
          {
            id: 'degenerate-cross-product',
            title: tr('Векторное произведение'),
            lines: [`${vectorTex(a, b)} \\times ${vectorTex(a, c)} = \\vec{0}`],
            note: tr('Векторное произведение нулевое — точки лежат на одной прямой, треугольника нет.'),
            cues: collinearCues,
          },
        ],
        answerTex: 'S = 0',
        cues: collinearCues,
        warnings: [],
      },
    };
  }

  const lengthCross = lengthDerivation('\\vec{w}', cross);
  // S = ½|AB × AC|, so under the root we take a quarter of the squared length.
  const area = rootValue(radMul(lengthCross.lengthSquared, radFromRat(rat(1n, 4n))));

  steps.push({
    id: 'cross-product',
    title: tr('Векторное произведение'),
    lines: [
      `\\vec{w} = ${vectorTex(a, b)} \\times ${vectorTex(a, c)}`,
      `\\vec{w} = ${crossDeterminantTex(ab, ac)}`,
      `\\vec{w} = ${vecToTex(cross)}`,
      ...lengthCross.lines,
    ],
    note: tr('Длина векторного произведения равна площади параллелограмма на этих векторах.'),
    cues: sideCues,
  });

  steps.push({
    id: 'area',
    title: tr('Площадь'),
    lines: [
      `S = \\dfrac{1}{2}\\left|${vectorTex(a, b)} \\times ${vectorTex(a, c)}\\right| = \\dfrac{1}{2}\\cdot${valueInContextTex(
        lengthCross.value,
        'factor',
      )} = ${area.tex}`,
    ],
    note: tr('Треугольник занимает половину параллелограмма, построенного на тех же двух сторонах, — берём половину его площади.'),
    cues: [{ kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true }],
  });

  return {
    ok: true,
    solution: {
      question: tr('Площадь треугольника {{0}}{{1}}{{2}}', [displayName(a.name), displayName(b.name), displayName(c.name)]),
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
        { kind: 'vector', from: a.position, to: b.position, color: 'a' },
        { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      ],
      warnings: [],
    },
  };
}

export function solveTetrahedronVolume(input: SolveInput): SolveOutcome {
  const [a, b, c, d] = input.slots.tetra;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const ad = vSub(d.position, a.position);
  const triple = vTriple(ab, ac, ad);

  const steps: SolutionStep[] = coordinateSteps(input, [a, b, c, d]);
  steps.push({
    id: 'edge-vectors',
    title: tr('Векторы из одной вершины'),
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac), vectorLine(a, d, ad)],
    note:
      tr('Три ребра тетраэдра, выходящие из вершины {{0}}, берём как векторы — разности координат конца и начала. ', [
        displayName(a.name),
      ]) + tr('На них строится параллелепипед, шестую часть объёма которого и занимает тетраэдр.'),
    cues: [
      { kind: 'vector', from: a.position, to: b.position, color: 'a' },
      { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      { kind: 'vector', from: a.position, to: d.position, color: 'aux' },
    ],
  });

  const faces: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, b.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, c.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [b.position, c.position, d.position], color: 'result', filled: true },
  ];

  steps.push({
    id: 'triple-product',
    title: tr('Смешанное произведение'),
    lines: [
      `\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right) = ${tripleDeterminantTex(ab, ac, ad)}`,
      `\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right) = ${radToTex(triple)}`,
    ],
    note: radIsZero(triple)
      ? tr('Смешанное произведение равно нулю — четыре точки лежат в одной плоскости, объём нулевой.')
      : tr('Модуль смешанного произведения — объём параллелепипеда на этих трёх векторах.'),
    cues: faces,
  });

  const volume = scaleExact(radAbs(triple), rat(1n, 6n));
  steps.push({
    id: 'volume',
    title: tr('Объём'),
    lines: [
      `V = \\dfrac{1}{6}\\left|\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right)\\right|`,
      `V = ${dividedTex(absTex(triple), '6')} = ${volume.tex}`,
    ],
    note: tr('Объём тетраэдра — шестая часть объёма параллелепипеда.'),
    cues: faces,
  });

  return {
    ok: true,
    solution: {
      question: tr('Объём тетраэдра {{0}}{{1}}{{2}}{{3}}', [
        displayName(a.name),
        displayName(b.name),
        displayName(c.name),
        displayName(d.name),
      ]),
      steps,
      answerTex: `V = ${valueAnswerTex(volume)}`,
      cues: faces,
      warnings: [],
    },
  };
}

// ─────────────────────────────── sections ───────────────────────────────
