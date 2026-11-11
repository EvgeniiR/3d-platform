/** The coordinate method for distances: a point to a plane, a point to a line, two skew lines. */
import { tr } from '../i18n/messages';

import { footOnPlane, type Plane } from '../geometry/section';
import { radAbs, radDiv, radFromInt, radIsZero, radMul, radNeg, radSign, radSub } from '../math/rad';
import {
  linearFormTex,
  planeEquationTex,
  type CoordinateSymbols,
  radToTex,
  valueInContextTex,
  toSmallestIntegers,
  vecToTex,
  displayName,
  escapeName,
} from '../math/format';
import { type V3, vAdd, vCross, vDot, vIsZero, vScale, vSub, vTriple, vEq } from '../math/vec3';
import {
  absTex,
  crossDeterminantTex,
  divideByRoot,
  divideRoots,
  dotSubstitutionLines,
  factorTex,
  lengthDerivation,
  valueAnswerTex,
  vectorTex,
  approximateWidth,
} from './helpers';
import { type Cue, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { coordinateSteps } from './constructedPoints';
import { normalOfPlane, planeOutline, vectorLine } from './planeSteps';
import { coordinateSymbols } from './dimensions';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { substituteEquation } from './coordinateMeasures';
import { arrowTip, dividedTex, footOnLine } from './coordinateShared';

export function solveDistancePointPlane(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, 'n');
  if (!normal) return { ok: false, error: tr('Три точки плоскости лежат на одной прямой') };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [m, p, q, r]);

  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);
  // The plane is a coordinate plane exactly when its equation is one coordinate equal to zero.
  const nonzeroAxes = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(normal.normal[axis]));
  const coordinateAxis = nonzeroAxes.length === 1 && radIsZero(dValue) ? ['x', 'y', 'z'].indexOf(nonzeroAxes[0]) : -1;

  const numerator = vDot(normal.normal, vSub(m.position, p.position));
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  const distance = divideByRoot(radAbs(numerator), lengthN.value);

  /*
   * The sought perpendicular. It is computed before the steps, not after them, because the step
   * where d is obtained shows exactly it: the numeric substitution is the answer, and breaking
   * the drawing off there would end the solution with an empty board.
   */
  const foot = footOnPlane(m.position, plane);
  const resultCues: Cue[] = [
    {
      kind: 'plane',
      plane,
      outline: planeOutline(p, q, r),
      color: 'a',
      label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
    },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  if (coordinateAxis >= 0) {
    /*
     * A plane that is a coordinate plane has the coordinate itself for its distance: the normal
     * (0; 0; 1), the equation z = 0 and the quotient by √1 would only restate "the distance to
     * Oxy is the z-coordinate". The solution says that and reads the number off.
     */
    const symbol = coordinateSymbols(input.scale)[coordinateAxis];
    const planeName = ['Oyz', 'Ozx', 'Oxy'][coordinateAxis];
    const coordinate = m.position[['x', 'y', 'z'][coordinateAxis] as 'x' | 'y' | 'z'];
    steps.push({
      id: 'distance-coordinate-plane',
      title: tr('Расстояние до координатной плоскости'),
      lines: [
        `(${displayName(p.name)}${displayName(q.name)}${displayName(r.name)})=${planeName}:\\ ${symbol}=0`,
        `d=\\left|${symbol}_{${escapeName(m.name)}}\\right|=\\left|${radToTex(coordinate)}\\right|=${distance.tex}`,
      ],
      note:
        tr(
          'Плоскость {{0}} — координатная плоскость {{1}}, её уравнение {{2}} = 0. Расстояние от точки до неё равно модулю соответствующей координаты {{3}}.',
          [`${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`, planeName, symbol, displayName(m.name)],
        ) + (radIsZero(numerator) ? tr(' Числитель равен нулю: точка лежит в плоскости, расстояние равно нулю.') : ''),
      cues: resultCues,
    });
  } else {
    steps.push({
      id: 'plane-normal',
      title: tr('Нормаль плоскости'),
      lines: [vectorLine(p, q, vSub(q.position, p.position)), vectorLine(p, r, vSub(r.position, p.position)), ...normal.lines],
      note: normal.note,
      cues: [
        {
          kind: 'plane',
          plane,
          outline: planeOutline(p, q, r),
          color: 'a',
          label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
        },
        { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'a', label: 'n' },
      ],
    });
    if (integers) {
      const [A, B, C, D] = integers;
      const symbols = coordinateSymbols(input.scale);
      const ofPoint: CoordinateSymbols = [
        `${symbols[0]}_{${escapeName(m.name)}}`,
        `${symbols[1]}_{${escapeName(m.name)}}`,
        `${symbols[2]}_{${escapeName(m.name)}}`,
      ];
      // The integer coefficients are the normal scaled so that the free term is an integer too: when
      // that scaling changes the normal printed one step above, the scaled vector is named n₁ and
      // its factor is shown, so no letter stands for two different vectors.
      const integerNormal = { x: radFromInt(A), y: radFromInt(B), z: radFromInt(C) };
      const axis = (['x', 'y', 'z'] as const).find((name) => !radIsZero(normal.normal[name]))!;
      const scale = vEq(integerNormal, normal.normal) ? null : radDiv(integerNormal[axis], normal.normal[axis]);
      steps.push({
        id: 'plane-equation',
        title: tr('Уравнение плоскости'),
        lines: [
          scale
            ? `\\vec{n}_1 = ${valueInContextTex(scale, 'factor')}\\cdot\\vec{n} = ${vecToTex(integerNormal)}`
            : `\\vec{n} = ${vecToTex(integerNormal)}`,
          pointNormalEquationTex([A, B, C], p.position, symbols),
          planeEquationTex(A, B, C, D, symbols),
        ],
        note: scale
          ? tr(
              'Плоскость проходит через точку {{0}} перпендикулярно вектору n₁, пропорциональному нормали n: n₁·(X − {{0}}) = 0; раскрываем скобки.',
              [displayName(p.name)],
            )
          : tr('Плоскость проходит через точку {{0}} перпендикулярно нормали n: n·(X − {{0}}) = 0; раскрываем скобки.', [
              displayName(p.name),
            ]),
        cues: [
          { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' },
          {
            kind: 'vector',
            from: p.position,
            to: arrowTip(p.position, integerNormal, input.allPoints),
            color: 'result',
            label: scale ? 'n₁' : 'n',
          },
        ],
      });
      steps.push({
        id: 'substitute-distance',
        title: tr('Подстановка точки в формулу расстояния'),
        note:
          tr('Левая часть уравнения в точке {{0}} — скалярное произведение нормали на вектор от плоскости ', [displayName(m.name)]) +
          tr('к точке, то есть его проекция на нормаль, увеличенная в |n| раз. Деление на |n| оставляет длину ') +
          tr('перпендикуляра, а модуль снимает зависимость от стороны плоскости.') +
          (radIsZero(numerator) ? tr(' Числитель равен нулю: точка лежит в плоскости, расстояние равно нулю.') : ''),
        lines: [
          `\\rho\\left(${escapeName(m.name)};\\ ${escapeName(p.name)}${escapeName(q.name)}${escapeName(r.name)}\\right) = ${dividedTex(
            `\\left|${linearFormTex(A, B, C, D, ofPoint)}\\right|`,
            `\\sqrt{${squaresOfIntegersTex([A, B, C])}}`,
          )}`,
          `d = ${dividedTex(
            `\\left|${substituteEquation(A, B, C, D, m.position, true)}\\right|`,
            `\\sqrt{${squaresOfIntegersTex([A, B, C])}}`,
          )} = ${distance.tex}`,
        ],
        cues: resultCues,
      });
    } else {
      steps.push({
        id: 'distance-via-projection',
        title: tr('Расстояние через проекцию на нормаль'),
        lines: [
          `d = \\dfrac{\\left|${vectorTex(p, m)} \\cdot \\vec{n}\\right|}{\\left|\\vec{n}\\right|}`,
          ...dotSubstitutionLines(`${vectorTex(p, m)} \\cdot \\vec{n}`, vSub(m.position, p.position), normal.normal, numerator),
          ...lengthN.lines,
          `d = ${dividedTex(absTex(numerator), lengthN.value.tex)} = ${distance.tex}`,
        ],
        note:
          tr('Перпендикуляр из точки {{0}} к плоскости идёт вдоль нормали, поэтому расстояние — длина ', [displayName(m.name)]) +
          tr('проекции вектора {{0}}{{1}} на нормаль. Скалярное произведение даёт её, умноженную на |n|: ', [
            displayName(p.name),
            displayName(m.name),
          ]) +
          tr('делим на |n| и берём модуль.') +
          (radIsZero(numerator) ? tr(' Числитель равен нулю: точка лежит в плоскости, расстояние равно нулю.') : ''),
        cues: resultCues,
      });
    }
  }

  return {
    ok: true,
    solution: {
      question: tr('Расстояние от точки {{0}} до плоскости {{1}}{{2}}{{3}}', [
        displayName(m.name),
        displayName(p.name),
        displayName(q.name),
        displayName(r.name),
      ]),
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

/**
 * The plane through `point` with the normal `(a; b; c)`: `a(x - x_0) + b(y - y_0) + c(z - z_0) = 0`
 * with the actual numbers. A coefficient of 1 is written and a zero coefficient is left out.
 */
function pointNormalEquationTex(normal: readonly [bigint, bigint, bigint], point: V3, symbols: CoordinateSymbols): string {
  const terms: string[] = [];
  const coordinates = [point.x, point.y, point.z];
  normal.forEach((coefficient, axis) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : terms.length === 0 ? '' : '+';
    const value = coordinates[axis];
    const shift = radIsZero(value) ? '-0' : radSign(value) < 0 ? `+${factorTex(radNeg(value))}` : `-${factorTex(value)}`;
    terms.push(`${sign}${coefficient < 0n ? -coefficient : coefficient}\\cdot\\left(${symbols[axis]}${shift}\\right)`);
  });
  const whole = `${terms.join('')} = 0`;
  // Three terms with their numbers are wider than the narrowest board (a compact whiteboard
  // panel). Such a sum breaks after its second term into an `aligned` block, the continuation
  // hanging under the first row, the shape `alignedSumTex` gives a long substitution; the
  // equation itself is unchanged.
  if (terms.length < 3 || approximateWidth(whole) <= POINT_NORMAL_GLYPHS) return whole;
  return `\\begin{aligned}&${terms.slice(0, 2).join('')}\\\\&{}${terms.slice(2).join('')} = 0\\end{aligned}`;
}
/** The longest point-normal equation, in glyphs (`approximateWidth`), kept on one line. */
const POINT_NORMAL_GLYPHS = 24;

/** A² + B² + C² with correct brackets around negative coefficients. */
function squaresOfIntegersTex(values: bigint[]): string {
  return values.map((v) => (v < 0n ? `\\left(${v}\\right)^2` : `${v}^2`)).join('+');
}

export function solveDistancePointLine(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [a1, a2] = input.slots.line;
  const direction = vSub(a2.position, a1.position);
  if (vIsZero(direction)) return { ok: false, error: tr('Точки, задающие прямую, совпадают') };

  const am = vSub(m.position, a1.position);
  const cross = vCross(am, direction);
  const steps: SolutionStep[] = coordinateSteps(input, [m, a1, a2]);

  // The line and the vector to the point: what is multiplied as a cross product at the next step.
  const setupCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: a1.position, to: m.position, color: 'b' },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];

  // The sought perpendicular is computed before the steps: the solution ends with it, and the
  // «Расстояние» step shows it rather than an empty drawing.
  const foot = footOnLine(m.position, a1.position, direction);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  steps.push({
    id: 'direction-and-offset',
    title: tr('Направляющий вектор и вектор к точке'),
    lines: [vectorLine(a1, a2, direction), vectorLine(a1, m, am)],
    note: tr('Направляющий вектор прямой — {{0}}{{1}}. Берём на прямой точку {{0}} и вектор {{0}}{{2}} от неё к данной точке {{2}}.', [
      displayName(a1.name),
      displayName(a2.name),
      displayName(m.name),
    ]),
    cues: setupCues,
  });

  const lengthCross = lengthDerivation('\\vec{w}', cross);
  const lengthDirection = lengthDerivation(vectorTex(a1, a2), direction);
  steps.push({
    id: 'cross-product',
    title: tr('Векторное произведение'),
    lines: [
      `\\vec{w} = ${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}`,
      `\\vec{w} = ${crossDeterminantTex(am, direction)}`,
      `\\vec{w} = ${vecToTex(cross)}`,
      ...lengthCross.lines,
      ...lengthDirection.lines,
    ],
    note: tr('Длина векторного произведения — площадь параллелограмма; разделив её на основание, получаем высоту.'),
    cues: setupCues,
  });

  const exactDistance = divideRoots(lengthCross.value, lengthDirection.value);

  steps.push({
    id: 'distance',
    title: tr('Расстояние'),
    lines: [
      `d = \\dfrac{\\left|${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right|} = ${dividedTex(lengthCross.value.tex, lengthDirection.value.tex)} = ${exactDistance.tex}`,
    ],
    note:
      tr('Площадь параллелограмма равна произведению основания на высоту, поэтому высота — частное его площади и ') +
      tr('основания. Основание здесь — сама прямая, а высота и есть расстояние от точки до неё.'),
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: tr('Расстояние от точки {{0}} до прямой {{1}}{{2}}', [displayName(m.name), displayName(a1.name), displayName(a2.name)]),
      steps,
      answerTex: `d = ${valueAnswerTex(exactDistance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

export function solveDistanceSkewLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(c2.position, c1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: tr('Точки, задающие прямую, совпадают') };

  const normal = vCross(a, b);
  if (vIsZero(normal)) {
    return {
      ok: false,
      // One policy for the three arguments: a method refuses only where its own argument
      // degenerates, says which one, and names the argument that answers instead.
      error: tr(
        'Прямые параллельны: их направляющие векторы коллинеарны, и векторное произведение, на котором держится этот вывод, равно нулю. Расстояние между параллельными прямыми находит геометрический метод.',
      ),
    };
  }

  const ac = vSub(c1.position, a1.position);
  const triple = vTriple(ac, a, b);
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, c1, c2]);

  // The letters u and v: a and b are the edges of a box or the sides of a base in the template steps above.
  // Three vectors but two roles: the direction vectors give the directions of the lines, and the
  // third joins the points taken on them. The heading names both — it is not the direction vector
  // of a line for either of them, and without it the triple product cannot be formed.
  steps.push({
    id: 'direction-vectors',
    title: tr('Направляющие векторы и вектор между точками прямых'),
    lines: [`\\vec{u} = ${vectorLine(a1, a2, a)}`, `\\vec{v} = ${vectorLine(c1, c2, b)}`, vectorLine(a1, c1, ac)],
    note:
      tr(
        'Направляющий вектор прямой — вектор между двумя её точками, разность их координат; он задаёт направление, но не положение прямой. ',
      ) +
      tr('Поэтому к двум направляющим добавлен вектор {{0}}{{1}}, соединяющий взятые на прямых точки. ', [
        displayName(a1.name),
        displayName(c1.name),
      ]) +
      tr('На этих трёх векторах строится параллелепипед, через который и считается расстояние.'),
    cues: [
      { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
      { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: `${displayName(a1.name)}${displayName(c1.name)}` },
    ],
  });

  const lengthNormal = lengthDerivation('\\vec{n}', normal);
  steps.push({
    id: 'common-perpendicular',
    title: radIsZero(triple) ? tr('Векторное произведение направляющих векторов') : tr('Направление общего перпендикуляра'),
    lines: [
      `\\vec{n} = \\vec{u} \\times \\vec{v}`,
      `\\vec{n} = ${crossDeterminantTex(a, b)}`,
      `\\vec{n} = ${vecToTex(normal)}`,
      ...lengthNormal.lines,
    ],
    note: radIsZero(triple)
      ? tr('Векторное произведение направляющих векторов перпендикулярно обеим прямым; его длина входит в знаменатель формулы расстояния.')
      : tr('Векторное произведение направляющих векторов перпендикулярно обеим прямым — это направление общего перпендикуляра.'),
    cues: [
      { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
      { kind: 'vector', from: a1.position, to: arrowTip(a1.position, normal, input.allPoints), color: 'result', label: 'u×v' },
    ],
  });

  // The common perpendicular is the answer of this task, and it is found before the step that computes it.
  const perpendicular = commonPerpendicular(a1.position, a, c1.position, b);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
  ];
  if (perpendicular) {
    resultCues.push({ kind: 'segment', from: perpendicular[0], to: perpendicular[1], color: 'result', label: 'd' });
    resultCues.push({ kind: 'point', at: perpendicular[0], color: 'result' });
    resultCues.push({ kind: 'point', at: perpendicular[1], color: 'result' });
  }

  const distance = divideByRoot(radAbs(triple), lengthNormal.value);
  const mixed = `\\left(${vectorTex(a1, c1)}, \\vec{u}, \\vec{v}\\right)`;
  steps.push({
    id: 'distance',
    title: tr('Расстояние'),
    lines: [
      `d = \\dfrac{\\left|\\left(${vectorTex(a1, c1)}, \\vec{u}, \\vec{v}\\right)\\right|}{\\left|\\vec{u} \\times \\vec{v}\\right|}`,
      // The mixed product is the scalar product with the cross product just found: its determinant would repeat that cross product's minors.
      `${mixed} = ${vectorTex(a1, c1)} \\cdot \\vec{n}`,
      ...dotSubstitutionLines(mixed, ac, normal, triple),
      `d = ${dividedTex(absTex(triple), lengthNormal.value.tex)} = ${distance.tex}`,
    ],
    note: radIsZero(triple)
      ? tr('Смешанное произведение равно нулю — прямые лежат в одной плоскости и пересекаются.')
      : tr('Модуль смешанного произведения — объём параллелепипеда; делим его на площадь основания и получаем высоту.'),
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: tr('Расстояние между прямыми {{0}}{{1}} и {{2}}{{3}}', [
        displayName(a1.name),
        displayName(a2.name),
        displayName(c1.name),
        displayName(c2.name),
      ]),
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

/** The ends of the common perpendicular of two skew lines (for the drawing). */
function commonPerpendicular(p1: V3, d1: V3, p2: V3, d2: V3): [V3, V3] | null {
  const w = vSub(p1, p2);
  const a = vDot(d1, d1);
  const b = vDot(d1, d2);
  const c = vDot(d2, d2);
  const d = vDot(d1, w);
  const e = vDot(d2, w);
  const denominator = radSub(radMul(a, c), radMul(b, b));
  if (radIsZero(denominator)) return null;
  const t = radDiv(radSub(radMul(b, e), radMul(c, d)), denominator);
  const s = radDiv(radSub(radMul(a, e), radMul(b, d)), denominator);
  if (t === null || s === null) return null;
  return [vAdd(p1, vScale(d1, t)), vAdd(p2, vScale(d2, s))];
}

// ──────────────── lengths and ratios: a segment, two segments ────────────────
