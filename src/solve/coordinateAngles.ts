/** The coordinate method for the angle between two lines, a line and a plane, two planes and the dihedral angle. */
import { tr } from '../i18n/messages';

import { footOnPlane, type Plane } from '../geometry/section';
import { RAD_ZERO, type Rad, radAbs, radAdd, radDiv, radEq, radFromRat, radIsOne, radIsZero, radMul, radNeg, radSign } from '../math/rad';
import { radToTex, rootValue, valueInContextTex, vecToTex, displayName, escapeName } from '../math/format';
import { cosDeg } from '../math/parse';
import { rat, ratIsInt } from '../math/rational';
import { type V3, vAdd, vDot, vIsZero, vScale, vSub, vCentroid, vEq, vLenSq } from '../math/vec3';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { getTemplate } from '../model/templates';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { regularTemplateDimensionSteps } from './templateDimensionSteps';
import {
  absTex,
  angleFromValue,
  conversionLines,
  conversionNote,
  divideByRoot,
  dotSubstitutionLines,
  equalityChainTex,
  freshPointName,
  lengthDerivation,
  productOfLengths,
  vectorTex,
} from './helpers';
import { type Cue, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { coordinateSteps } from './constructedPoints';
import { cuttingPlaneStep, normalOfPlane, planeOutline, vectorLine } from './planeSteps';
import { planeOfSlot } from './givenPlane';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { arrowTip, dividedTex, nonObtuseDirection } from './coordinateShared';

/** For diagonals of lateral faces, the regular base and the common perpendicular extrusion give the scalar product. */
function prismDiagonals(input: SolveInput, pairs: readonly [readonly [Pt, Pt], readonly [Pt, Pt]]) {
  const scene = input.scene;
  const state = scene?.template;
  if (!scene || !state || (state.id !== 'prism' && state.id !== 'cube') || !figureFollowsTemplate(scene)) return null;
  const template = getTemplate(state.id);
  const native = template ? templateNativeSlots(template, scene) : null;
  if (!native?.complete) return null;
  const n = native.points.length / 2;
  const indexOf = (point: Pt) =>
    native.points.findIndex((record, index) => record?.id === point.id && vEq(native.built.points[index].position, point.position));
  const vertex = (index: number): Pt => ({
    id: native.points[index]!.id,
    name: native.points[index]!.name,
    position: native.built.points[index].position,
  });
  const split = ([from, to]: readonly [Pt, Pt]) => {
    const start = indexOf(from);
    const end = indexOf(to);
    const rises = start < n;
    if (start < 0 || end < 0 || rises === end < n) return null;
    const a = start % n,
      b = end % n;
    const gap = (b - a + n) % n;
    if (gap !== 1 && gap !== n - 1) return null;
    // A reversed side points half a turn away from its direction in the base cycle.
    const heading = gap === 1 ? 2 * a : 2 * b + n;
    const lateral = rises ? b : a;
    return {
      heading,
      againstCycle: gap !== 1,
      rises,
      base: [vertex(a), vertex(b)] as const,
      lateral: [vertex(lateral), vertex(lateral + n)] as const,
    };
  };
  const first = split(pairs[0]),
    second = split(pairs[1]);
  if (!first || !second) return null;
  const turn = (((second.heading - first.heading) % (2 * n)) + 2 * n) % (2 * n);
  const angle = rat(180 * Math.min(turn, 2 * n - turn), n);
  // The exact cosine table covers the representable steps of the polygon.
  if (!ratIsInt(rat(angle.n, 15n * angle.d))) return null;
  const cosine = cosDeg(angle);
  const angleTex = radToTex(radFromRat(angle));
  const side = rootValue(vLenSq(vSub(first.base[1].position, first.base[0].position)));
  const height = rootValue(vLenSq(vSub(first.lateral[1].position, first.lateral[0].position)));
  if (!side.exact || !height.exact) return null;
  const dimensionSteps = regularTemplateDimensionSteps(
    state,
    native.points.map((_, index) => vertex(index)),
    { a: side.exact, h: height.exact },
    input.scale,
  );
  const lengthSquared = radAdd(side.underRoot, height.underRoot);
  const sameSense = first.rises === second.rises;
  const baseDot = radMul(side.underRoot, cosine);
  const dot = radAdd(baseDot, sameSense ? height.underRoot : radNeg(height.underRoot));
  const angleTerm = `\\cos ${angleTex}^\\circ`;
  return {
    n,
    dot,
    lengthSquared,
    dimensions: [...dimensionSteps.sides, ...dimensionSteps.height],
    components: [first, second],
    reversesBaseDirection: first.againstCycle !== second.againstCycle,
    vectors: [
      ...[first, second].map((part, index) => {
        const label = index === 0 ? '\\vec u' : '\\vec v';
        return `${label}=${vectorTex(...pairs[index])}=${vectorTex(...part.base)}${part.rises ? '+' : '-'}${vectorTex(...part.lateral)}`;
      }),
      `\\alpha=\\angle(${vectorTex(...first.base)},${vectorTex(...second.base)})=${angleTex}^\\circ`,
      `\\ell=${side.tex},\\quad h=${height.tex}`,
    ],
    product: equalityChainTex([
      '\\vec u\\cdot\\vec v',
      `\\ell^2\\cos\\alpha${sameSense ? '+' : '-'}h^2`,
      `${valueInContextTex(side, 'power-base')}^2\\,${angleTerm}${sameSense ? '+' : '-'}${valueInContextTex(height, 'power-base')}^2`,
      radToTex(dot),
    ]),
    norm: equalityChainTex([
      '|\\vec u|^2=|\\vec v|^2',
      '\\ell^2+h^2',
      `${valueInContextTex(side, 'power-base')}^2+${valueInContextTex(height, 'power-base')}^2`,
      radToTex(lengthSquared),
    ]),
  };
}

export function solveAngleLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [b1, b2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(b2.position, b1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: tr('Точки, задающие прямую, совпадают') };

  const dot = vDot(a, b);
  const diagonalReading = prismDiagonals(input, [
    [a1, a2],
    [b1, b2],
  ]);
  const prism =
    diagonalReading &&
    radEq(diagonalReading.dot, dot) &&
    radEq(diagonalReading.lengthSquared, vLenSq(a)) &&
    radEq(diagonalReading.lengthSquared, vLenSq(b))
      ? diagonalReading
      : null;
  const steps: SolutionStep[] = prism ? [...prism.dimensions] : coordinateSteps(input, [a1, a2, b1, b2]);

  /*
   * The drawing of the three middle steps.
   *
   * The scalar product and the lengths are arithmetic over the coordinates of these very
   * vectors, and the subject of discussion is the same. Every step has its own set of cues, so
   * the common set is declared once: two steps about one thing must not diverge in their picture.
   */
  const directionCues: Cue[] = [
    { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
  ];

  steps.push({
    id: 'direction-vectors',
    title: tr('Направляющие векторы'),
    lines: prism?.vectors ?? [vectorLine(a1, a2, a), vectorLine(b1, b2, b)],
    note: prism
      ? tr(
          'Пусть ℓ — сторона основания, h — боковое ребро. Разложим векторы по сторонам основания и боковым рёбрам. Направление при обходе основания поворачивается на 360°/{{0}} у каждой вершины.',
          [String(prism.n)],
        ) + (prism.reversesBaseDirection ? tr(' Для стороны, взятой против обхода, добавляем поворот на 180°.') : '')
      : tr('Направляющий вектор прямой — вектор между двумя её точками: разность их координат.'),
    cues: prism
      ? [
          ...directionCues,
          ...prism.components.flatMap(({ base, lateral }) =>
            [base, lateral].map(([p, q]): Cue => ({ kind: 'segment', from: p.position, to: q.position, color: 'aux' })),
          ),
        ]
      : directionCues,
  });

  steps.push({
    id: 'dot-product',
    title: prism && !radIsZero(dot) ? tr('Скалярное произведение и длины векторов') : tr('Скалярное произведение'),
    lines: prism
      ? [prism.product, ...(radIsZero(dot) ? [] : [prism.norm])]
      : dotSubstitutionLines(`${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)}`, a, b, dot, true),
    note:
      (prism
        ? tr(
            'Боковые рёбра перпендикулярны основанию, поэтому в произведении остаются только два слагаемых — от сторон основания и от боковых рёбер.',
          ) + (radIsZero(dot) ? '' : tr(' Теорема Пифагора даёт один и тот же квадрат длины для обеих диагоналей.'))
        : tr('Перемножаем соответствующие координаты и складываем ненулевые произведения.')) +
      (radIsZero(dot) ? tr(' Здесь оно равно нулю — значит, прямые перпендикулярны.') : ''),
    cues: directionCues,
  });

  if (radIsZero(dot)) {
    const translated = vAdd(a1.position, b);
    const closing: Cue[] = [
      ...directionCues,
      { kind: 'vector', from: a1.position, to: translated, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
      { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
    ];
    // The zero scalar product settles the angle of two nonzero vectors without lengths.
    steps[steps.length - 1] = {
      ...steps[steps.length - 1],
      lines: [...steps[steps.length - 1].lines, '\\varphi=90^\\circ'],
      cues: closing,
    };
    return {
      ok: true,
      solution: {
        question: tr('Угол между прямыми {{0}}{{1}} и {{2}}{{3}}', [
          displayName(a1.name),
          displayName(a2.name),
          displayName(b1.name),
          displayName(b2.name),
        ]),
        steps,
        answerTex: '\\varphi = 90^\\circ',
        cues: closing,
        warnings: [],
      },
    };
  }

  const lengthA = lengthDerivation(vectorTex(a1, a2), a, true);
  const lengthB = prism ? lengthA : lengthDerivation(vectorTex(b1, b2), b, true);
  if (!prism)
    steps.push({
      id: 'lengths',
      title: tr('Длины векторов'),
      lines: [...lengthA.lines, ...lengthB.lines],
      note: tr('Длина каждого вектора равна корню из суммы квадратов его координат.'),
      cues: directionCues,
    });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex = prism
    ? radToTex(prism.lengthSquared)
    : lengthA.value.exact && lengthB.value.exact
      ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthB.value, 'factor')}`
      : denominator.tex;

  const collinear = cos.exact !== null && radIsOne(cos.exact);
  const chosen = nonObtuseDirection(a, b);
  const translated = vAdd(a1.position, chosen.direction);
  const transferredName = chosen.reversed
    ? `${displayName(b2.name)}${displayName(b1.name)}`
    : `${displayName(b1.name)}${displayName(b2.name)}`;
  steps.push({
    id: 'cos-angle',
    title: tr('Косинус угла'),
    lines: [
      prism
        ? `\\cos\\varphi=\\dfrac{|\\vec u\\cdot\\vec v|}{|\\vec u|\\,|\\vec v|}=${dividedTex(absTex(dot), productTex)}=${cos.tex}`
        : `\\cos\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)}\\right|}{\\left|${vectorTex(
            a1,
            a2,
          )}\\right| \\cdot \\left|${vectorTex(b1, b2)}\\right|} = ${dividedTex(absTex(dot), productTex)} = ${cos.tex}`,
      ...(collinear ? ['\\varphi = \\arccos 1 = 0^\\circ'] : []),
      ...conversionLines('arccos', cos),
    ],
    note:
      tr('Угол между прямыми не больше 90°, поэтому в числителе модуль. ') +
      (collinear ? tr('Косинус равен 1: векторы коллинеарны, прямые параллельны или совпадают, угол между ними 0°. ') : '') +
      (chosen.reversed
        ? tr(
            'Скалярное произведение отрицательно: берём противоположный вектор {{0}} той же прямой и переносим его к началу первого, чтобы отметить угол φ ≤ 90°.',
            [transferredName],
          )
        : // Vectors that already start at one point need no transfer.
          vEq(a1.position, b1.position)
          ? ''
          : tr('Вектор {{0}} переносим к началу первого; его направление сохраняется, исходная прямая показана штриховой линией.', [
              transferredName,
            ])) +
      conversionNote('arccos', cos),
    cues: [
      { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'vector', from: a1.position, to: translated, color: 'b', label: transferredName },
      { kind: 'segment', from: b1.position, to: b2.position, color: 'b', dashed: true },
      { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: tr('Угол между прямыми {{0}}{{1}} и {{2}}{{3}}', [
        displayName(a1.name),
        displayName(a2.name),
        displayName(b1.name),
        displayName(b2.name),
      ]),
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        { kind: 'segment', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
        { kind: 'vector', from: a1.position, to: translated, color: 'b', label: transferredName },
        { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

export function solveAngleLinePlane(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.line;
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [p, q, r] = given.through;
  const relative =
    given.form !== 'points'
      ? cuttingPlaneStep(given, input.scale, undefined, {
          id: 'plane-normal',
          title: tr('Нормаль плоскости'),
          pointsNote: '',
        })
      : null;
  const planeDirection =
    given.form === 'parallel-lines'
      ? given.lines[0]
      : given.form === 'parallel-plane'
        ? [given.parallelTo![0], given.parallelTo![1]]
        : [p, q];
  const outline = given.form === 'points' ? planeOutline(p, q, r) : undefined;
  const question = tr('Угол между прямой {{0}} и плоскостью {{1}}', [displayName(a1.name) + displayName(a2.name), given.name.display]);
  const a = vSub(a2.position, a1.position);
  if (vIsZero(a)) return { ok: false, error: tr('Точки, задающие прямую, совпадают') };
  const normal = given.form === 'points' ? normalOfPlane(p, q, r, 'n') : relative;
  if (!normal) return { ok: false, error: tr('Три точки плоскости лежат на одной прямой') };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, ...(relative?.points ?? [p, q, r])]);

  const lineCue: Cue = {
    kind: 'vector',
    from: a1.position,
    to: a2.position,
    color: 'a',
    label: `${displayName(a1.name)}${displayName(a2.name)}`,
  };
  const planeCues: Cue[] = [
    {
      kind: 'plane',
      plane,
      outline,
      color: 'b',
      label: given.name.display,
    },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'b', label: 'n' },
  ];

  steps.push({
    id: 'line-direction',
    title: tr('Направляющий вектор прямой'),
    lines: [vectorLine(a1, a2, a)],
    note:
      tr('Направляющий вектор прямой — вектор между двумя её точками: разность их координат. Он задаёт направление прямой, ') +
      tr('и угол зависит только от него, а не от того, какие две точки прямой взяты.'),
    cues: [lineCue],
  });

  if (relative) steps.push(relative.step);
  else {
    const ordinary = normalOfPlane(p, q, r, 'n')!;
    steps.push({
      id: 'plane-normal',
      title: tr('Нормаль плоскости'),
      lines: [
        ...(ordinary.coordinatePlane
          ? []
          : [vectorLine(p, q, vSub(q.position, p.position)), vectorLine(p, r, vSub(r.position, p.position))]),
        ...ordinary.lines,
      ],
      note: ordinary.note,
      cues: planeCues,
    });
  }

  const dot = vDot(a, normal.normal);
  if (radIsZero(dot)) {
    const offset = vSub(a1.position, p.position);
    const offsetDot = vDot(offset, normal.normal);
    const lies = radIsZero(offsetDot);
    const closing: Cue[] = [lineCue, ...planeCues];
    steps.push(
      {
        id: 'parallel-direction-dot',
        title: tr('Скалярное произведение'),
        lines: [...dotSubstitutionLines(`${vectorTex(a1, a2)} \\cdot \\vec{n}`, a, normal.normal, dot), '\\sin\\varphi=0'],
        note: tr('Синус равен 0: направляющий вектор перпендикулярен нормали, поэтому угол равен 0°. '),
        cues: closing,
      },
      {
        id: 'line-position-to-plane',
        title: lies ? tr('Прямая лежит в плоскости') : tr('Прямая параллельна плоскости'),
        lines: [
          ...dotSubstitutionLines(`${vectorTex(p, a1)} \\cdot \\vec{n}`, offset, normal.normal, offsetDot),
          '\\varphi = \\arcsin 0 = 0^\\circ',
        ],
        note: lies
          ? tr(
              'Точка {{0}} прямой удовлетворяет уравнению плоскости (скалярное произведение равно нулю), а направление прямой перпендикулярно нормали, поэтому вся прямая лежит в плоскости. Угол равен 0°.',
              [displayName(a1.name)],
            )
          : tr(
              'Точка {{0}} прямой не лежит в плоскости (скалярное произведение не равно нулю), а направление прямой перпендикулярно нормали, поэтому прямая параллельна плоскости и не лежит в ней. Угол равен 0°.',
              [displayName(a1.name)],
            ),
        cues: closing,
      },
    );
    return {
      ok: true,
      solution: {
        question,
        steps,
        answerTex: '\\varphi = 0^\\circ',
        cues: closing,
        warnings: [],
      },
    };
  }
  const lengthA = lengthDerivation(vectorTex(a1, a2), a);
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: tr('Скалярное произведение и длины'),
    lines: [...dotSubstitutionLines(`${vectorTex(a1, a2)} \\cdot \\vec{n}`, a, normal.normal, dot), ...lengthA.lines, ...lengthN.lines],
    note:
      tr('Скалярное произведение — сумма произведений одноимённых координат, длина каждого вектора — корень из ') +
      tr('суммы квадратов его координат. Это числитель и знаменатель формулы следующего шага.'),
    // The direction vector and the normal are multiplied — both stand in the drawing: the step
    // is arithmetic, but it speaks about exactly these two vectors.
    cues: [lineCue, ...planeCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthN.lengthSquared);
  const sin = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthN.value.exact
      ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthN.value, 'factor')}`
      : denominator.tex;

  const parallelToPlane = sin.exact !== null && radIsZero(sin.exact);
  const perpendicularToPlane = sin.exact !== null && radIsOne(sin.exact);
  const footB = footOnPlane(a2.position, plane);
  const footA = footOnPlane(a1.position, plane);
  const projectionCues: Cue[] = [];
  if (footA && footB) {
    const projection = vSub(footB, footA);
    if (vIsZero(projection)) {
      projectionCues.push(
        { kind: 'vector', from: footA, to: vAdd(footA, a), color: 'a' },
        {
          kind: 'vector',
          from: footA,
          to: vAdd(footA, vSub(planeDirection[1].position, planeDirection[0].position)),
          color: 'aux',
          label: `${displayName(planeDirection[0].name)}${displayName(planeDirection[1].name)}`,
        },
        {
          kind: 'angle',
          at: footA,
          toward1: vAdd(footA, a),
          toward2: vAdd(footA, vSub(planeDirection[1].position, planeDirection[0].position)),
          color: 'result',
          label: 'φ',
        },
      );
    } else {
      const projected = vAdd(a1.position, projection);
      projectionCues.push(
        { kind: 'segment', from: a2.position, to: footB, color: 'aux', dashed: true },
        { kind: 'vector', from: a1.position, to: projected, color: 'aux', label: tr('проекция') },
        { kind: 'angle', at: a1.position, toward1: a2.position, toward2: projected, color: 'result', label: 'φ' },
      );
    }
  }

  // The direction is perpendicular to the normal: the line is parallel to the plane or lies in it, and one substitution of a point of the line decides which.
  if (parallelToPlane) {
    const base = given.through.find((point) => !vEq(point.position, a1.position)) ?? p;
    const offset = vSub(a1.position, base.position);
    const offsetDot = vDot(offset, normal.normal);
    const lies = radIsZero(offsetDot);
    steps.push({
      id: 'line-position-to-plane',
      title: lies ? tr('Прямая лежит в плоскости') : tr('Прямая параллельна плоскости'),
      lines: dotSubstitutionLines(`${vectorTex(base, a1)} \\cdot \\vec{n}`, offset, normal.normal, offsetDot),
      note: lies
        ? tr(
            'Точка {{0}} прямой удовлетворяет уравнению плоскости (скалярное произведение равно нулю), а направление прямой перпендикулярно нормали, поэтому вся прямая лежит в плоскости. Угол равен 0°.',
            [displayName(a1.name)],
          )
        : tr(
            'Точка {{0}} прямой не лежит в плоскости (скалярное произведение не равно нулю), а направление прямой перпендикулярно нормали, поэтому прямая параллельна плоскости и не лежит в ней. Угол равен 0°.',
            [displayName(a1.name)],
          ),
      cues: [lineCue, ...planeCues],
    });
  }

  steps.push({
    id: 'sin-angle',
    title: tr('Синус угла'),
    lines: [
      `\\sin\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot \\vec{n}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right| \\cdot \\left|\\vec{n}\\right|}`,
      `\\sin\\varphi = ${dividedTex(absTex(dot), productTex)} = ${sin.tex}`,
      ...(parallelToPlane ? ['\\varphi = \\arcsin 0 = 0^\\circ'] : []),
      ...(perpendicularToPlane ? ['\\varphi = \\arcsin 1 = 90^\\circ'] : []),
      ...conversionLines('arcsin', sin),
    ],
    note:
      tr('Нормаль перпендикулярна плоскости, поэтому угол между прямой и нормалью дополняет искомый угол до 90°. ') +
      (parallelToPlane ? tr('Синус равен 0: направляющий вектор перпендикулярен нормали, поэтому угол равен 0°. ') : '') +
      (footA && footB && vEq(footA, footB)
        ? tr('Проекция прямой — точка: прямая перпендикулярна плоскости. Отмечаем прямой угол φ с направлением {{0}}{{1}} в плоскости.', [
            displayName(planeDirection[0].name),
            displayName(planeDirection[1].name),
          ])
        : tr('На чертеже φ — угол между направляющим вектором и его ненулевой проекцией на плоскость.')) +
      conversionNote('arcsin', sin),
    cues: [
      { kind: 'plane', plane, outline, color: 'b' },
      { kind: 'segment', from: a1.position, to: a2.position, color: 'a' },
      ...projectionCues,
    ],
  });

  const angle = angleFromValue('arcsin', sin);
  return {
    ok: true,
    solution: {
      question,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'plane', plane, outline, color: 'b' },
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        ...projectionCues,
      ],
      warnings: [],
    },
  };
}

export function solveAnglePlanes(input: SolveInput): SolveOutcome {
  const [p1, q1, r1] = input.slots.plane1;
  const [p2, q2, r2] = input.slots.plane2;
  const first = normalOfPlane(p1, q1, r1, 'n_1');
  const second = normalOfPlane(p2, q2, r2, 'n_2');
  if (!first) return { ok: false, error: tr('Три точки, задающие первую плоскость, лежат на одной прямой') };
  if (!second) return { ok: false, error: tr('Три точки, задающие вторую плоскость, лежат на одной прямой') };

  const planeA: Plane = { point: p1.position, normal: first.normal };
  const planeB: Plane = { point: p2.position, normal: second.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [p1, q1, r1, p2, q2, r2]);

  const planeName = (...points: Pt[]) => points.map(({ name }) => displayName(name)).join('');
  const planeCueA: Cue = { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a', label: planeName(p1, q1, r1) };
  const planeCueB: Cue = { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b', label: planeName(p2, q2, r2) };
  const directions = (from: Pt, q: Pt, r: Pt, color: Cue['color']): Cue[] =>
    [q, r].map((to) => ({ kind: 'vector', from: from.position, to: to.position, color, label: planeName(from, to) }));
  const firstCues: Cue[] = [
    planeCueA,
    { kind: 'vector', from: p1.position, to: arrowTip(p1.position, first.normal, input.allPoints), color: 'a', label: 'n₁' },
  ];
  const secondCues: Cue[] = [
    planeCueB,
    { kind: 'vector', from: p2.position, to: arrowTip(p2.position, second.normal, input.allPoints), color: 'b', label: 'n₂' },
  ];

  steps.push({
    id: 'normal-1',
    title: tr('Нормаль первой плоскости'),
    lines: [
      ...(first.coordinatePlane
        ? []
        : [vectorLine(p1, q1, vSub(q1.position, p1.position)), vectorLine(p1, r1, vSub(r1.position, p1.position))]),
      ...first.lines,
    ],
    note: first.note,
    cues: [...firstCues, ...(first.coordinatePlane ? [] : directions(p1, q1, r1, 'a'))],
  });

  steps.push({
    id: 'normal-2',
    title: tr('Нормаль второй плоскости'),
    lines: [
      ...(second.coordinatePlane
        ? []
        : [vectorLine(p2, q2, vSub(q2.position, p2.position)), vectorLine(p2, r2, vSub(r2.position, p2.position))]),
      ...second.lines,
    ],
    note: second.note,
    cues: [...secondCues, ...(second.coordinatePlane ? [] : directions(p2, q2, r2, 'b'))],
  });

  const dot = vDot(first.normal, second.normal);
  if (radIsZero(dot)) {
    const anchor = vCentroid([p1.position, q1.position, r1.position]);
    const tip1 = arrowTip(anchor, first.normal, input.allPoints);
    const tip2 = arrowTip(anchor, second.normal, input.allPoints);
    const closing: Cue[] = [
      planeCueA,
      planeCueB,
      { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
      { kind: 'vector', from: anchor, to: tip2, color: 'b', label: 'n₂' },
      { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
    ];
    steps.push({
      id: 'perpendicular-normals',
      title: tr('Скалярное произведение'),
      lines: [...dotSubstitutionLines('\\vec{n_1} \\cdot \\vec{n_2}', first.normal, second.normal, dot), '\\varphi=90^\\circ'],
      note: tr('Ненулевые нормали перпендикулярны, поэтому угол между плоскостями равен 90°.'),
      cues: closing,
    });
    return {
      ok: true,
      solution: {
        question: tr('Угол между плоскостями {{0}}{{1}}{{2}} и {{3}}{{4}}{{5}}', [
          displayName(p1.name),
          displayName(q1.name),
          displayName(r1.name),
          displayName(p2.name),
          displayName(q2.name),
          displayName(r2.name),
        ]),
        steps,
        answerTex: '\\varphi = 90^\\circ',
        cues: closing,
        warnings: [],
      },
    };
  }
  const lengthA = lengthDerivation('\\vec{n_1}', first.normal);
  const lengthB = lengthDerivation('\\vec{n_2}', second.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: tr('Скалярное произведение и длины нормалей'),
    lines: [...dotSubstitutionLines('\\vec{n_1} \\cdot \\vec{n_2}', first.normal, second.normal, dot), ...lengthA.lines, ...lengthB.lines],
    note:
      tr('Скалярное произведение нормалей — сумма произведений одноимённых координат, длина каждой — корень из ') +
      tr('суммы квадратов её координат. Отсюда получится косинус угла между нормалями.'),
    // Both normals at once: it is their coordinates that are multiplied in this line.
    cues: [...firstCues, ...secondCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthB.value.exact
      ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthB.value, 'factor')}`
      : denominator.tex;

  const parallelPlanes = cos.exact !== null && radIsOne(cos.exact);
  const anchor = vCentroid([p1.position, q1.position, r1.position]);
  const tip1 = arrowTip(anchor, first.normal, input.allPoints);
  const chosen = nonObtuseDirection(first.normal, second.normal);
  const tip2 = arrowTip(anchor, chosen.direction, input.allPoints);
  const secondNormalLabel = chosen.reversed ? '−n₂' : 'n₂';
  steps.push({
    id: 'cos-planes',
    title: tr('Косинус угла между плоскостями'),
    lines: [
      `\\cos\\varphi = \\dfrac{\\left|\\vec{n_1} \\cdot \\vec{n_2}\\right|}{\\left|\\vec{n_1}\\right| \\cdot \\left|\\vec{n_2}\\right|} = ${dividedTex(absTex(dot), productTex)} = ${cos.tex}`,
      ...(parallelPlanes ? ['\\varphi = \\arccos 1 = 0^\\circ'] : []),
      ...conversionLines('arccos', cos),
    ],
    note:
      tr('Для угла между плоскостями берём угол между нормалями не больше 90°. ') +
      (parallelPlanes ? tr('Косинус равен 1: нормали коллинеарны, плоскости параллельны или совпадают, угол равен 0°. ') : '') +
      (chosen.reversed
        ? tr(
            'Скалярное произведение отрицательно: вместо n₂ берём противоположную нормаль −n₂ — она перпендикулярна той же плоскости; угол φ между n₁ и −n₂ соответствует модулю в формуле.',
          )
        : tr(
            'Скалярное произведение положительно. Переносим нормали к общему началу и отмечаем угол φ не больше 90°, равный углу между плоскостями.',
          )) +
      conversionNote('arccos', cos),
    cues: [
      planeCueA,
      planeCueB,
      { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
      { kind: 'vector', from: anchor, to: tip2, color: 'b', label: secondNormalLabel },
      { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: tr('Угол между плоскостями {{0}}{{1}}{{2}} и {{3}}{{4}}{{5}}', [
        displayName(p1.name),
        displayName(q1.name),
        displayName(r1.name),
        displayName(p2.name),
        displayName(q2.name),
        displayName(r2.name),
      ]),
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        planeCueA,
        planeCueB,
        { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
        { kind: 'vector', from: anchor, to: tip2, color: 'b', label: secondNormalLabel },
        { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

export function solveDihedralEdge(input: SolveInput): SolveOutcome {
  const [m, n] = input.slots.edge;
  const [first] = input.slots.p1;
  const [second] = input.slots.p2;
  const edge = vSub(n.position, m.position);
  if (vIsZero(edge)) return { ok: false, error: tr('Точки, задающие ребро, совпадают') };

  const coordinates = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(edge[axis]));
  const axis = coordinates.length === 1 ? coordinates[0] : undefined;
  const edgeLengthSquared = vDot(edge, edge);
  const perpendicular = (point: Pt): { vector: V3; k: Rad | null; foot: V3 | null } => {
    const offset = vSub(point.position, m.position);
    if (axis) {
      return {
        vector: { ...offset, [axis]: RAD_ZERO },
        foot: { ...m.position, [axis]: point.position[axis] },
        k: null,
      };
    }
    const along = vDot(offset, edge);
    const k = radDiv(along, edgeLengthSquared);
    if (k === null) {
      // No division: take a vector proportional to the perpendicular — the angle is the same.
      const scaled = vSub(vScale(offset, edgeLengthSquared), vScale(edge, along));
      return { vector: scaled, k: null, foot: null };
    }
    const foot = vAdd(m.position, vScale(edge, k));
    return { vector: vSub(point.position, foot), k, foot };
  };

  const u = perpendicular(first);
  const v = perpendicular(second);
  if (vIsZero(u.vector) || vIsZero(v.vector)) {
    return { ok: false, error: tr('Выбранная точка лежит на самом ребре — возьмите точку внутри грани') };
  }

  const points = [m, n, first, second];
  const authoredCoordinates =
    !!axis &&
    !input.scene?.template &&
    points.every((point) => input.scene?.points.some(({ id, def }) => id === point.id && def.kind === 'coords'));
  const steps: SolutionStep[] = authoredCoordinates ? [] : coordinateSteps(input, points);
  const edgeName = `${displayName(m.name)}${displayName(n.name)}`;
  const edgeCue: Cue = { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: edgeName };
  const firstHalf: Cue = { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true };
  const secondHalf: Cue = { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true };
  const exactFeet = u.k !== null && v.k !== null && u.foot !== null && v.foot !== null;
  let separatedFeet: { feet: [Pt, Pt]; anchor: Pt; definedPoints: string[] } | undefined;
  if (!axis && u.foot && v.foot && !vEq(u.foot, v.foot)) {
    const known = [...points, ...(input.allPoints ?? [])];
    const definedPoints: string[] = [];
    const foot = (position: V3): Pt => {
      const existing = known.find((point) => vEq(point.position, position));
      if (existing) return existing;
      const name = freshPointName(known, ['H', 'H1', 'H2']);
      const point = { name, id: 'dihedral-foot-' + name, position };
      known.push(point);
      definedPoints.push(displayName(name));
      return point;
    };
    const feet: [Pt, Pt] = [foot(u.foot), foot(v.foot)];
    const anchor = [m, n].find((point) => feet.includes(point)) ?? feet[0];
    separatedFeet = { feet, anchor, definedPoints };
  }
  const rayAnchor = separatedFeet?.anchor;
  const anchor = rayAnchor?.position ?? (axis ? m.position : (u.foot ?? m.position));
  const uTip = vAdd(anchor, u.vector);
  const vTip = vAdd(anchor, v.vector);
  const rayOrigin: Cue[] = rayAnchor
    ? [{ kind: 'point', at: rayAnchor.position, label: displayName(rayAnchor.name), color: 'aux', keepMarkerClear: true }]
    : [];

  if (separatedFeet) {
    const { feet, definedPoints } = separatedFeet;
    const normalLeg = (foot: Pt, point: Pt, color: 'a' | 'b'): Cue => ({
      kind: 'segment',
      from: foot.position,
      to: point.position,
      label: displayName(foot.name) + displayName(point.name),
      color,
    });
    const along = vectorTex(m, n);
    const projection = (foot: Pt, point: Pt, share: Rad): string[] => {
      const t = `t_{${escapeName(point.name)}}`;
      const factor = `${t}=\\dfrac{${vectorTex(m, point)}\\cdot${along}}{\\left|${along}\\right|^2}=${radToTex(share)}`;
      const footName = escapeName(foot.name);
      if (foot === m || foot === n)
        return [`${factor},\\quad \\operatorname{proj}_{${escapeName(m.name)}${escapeName(n.name)}}${escapeName(point.name)}=${footName}`];
      return [factor, `${footName}=${escapeName(m.name)}+${t}\\cdot${along}=${vecToTex(foot.position)}`];
    };
    steps.push({
      id: 'edge-and-face-points',
      title: tr('Основания перпендикуляров к ребру'),
      lines: [vectorLine(m, n, edge), ...projection(feet[0], first, u.k!), ...projection(feet[1], second, v.k!)],
      note: tr(
        'Опускаем из {{0}} и {{1}} перпендикуляры на прямую {{2}}. Найдём их основания {{3}} и {{4}}, проектируя векторы из {{5}} на направление ребра.',
        [displayName(first.name), displayName(second.name), edgeName, ...feet.map((f) => displayName(f.name)), displayName(m.name)],
      ),
      ...(definedPoints.length ? { definedPoints } : {}),
      cues: [
        edgeCue,
        firstHalf,
        secondHalf,
        normalLeg(feet[0], first, 'a'),
        normalLeg(feet[1], second, 'b'),
        ...feet.map((f): Cue => ({ kind: 'point', at: f.position, label: displayName(f.name), color: 'aux', keepMarkerClear: true })),
      ],
    });
  } else if (!axis)
    steps.push({
      id: 'edge-and-face-points',
      title: tr('Ребро и точки в гранях'),
      lines: [
        vectorLine(m, n, edge),
        vectorLine(m, first, vSub(first.position, m.position)),
        vectorLine(m, second, vSub(second.position, m.position)),
      ],
      note: tr('Двугранный угол измеряется между перпендикулярами к ребру, проведёнными в каждой грани.'),
      cues: [edgeCue, firstHalf, secondHalf],
    });

  const perpendicularLines: string[] = [];
  if (axis) {
    perpendicularLines.push(
      vectorLine(m, n, edge),
      `${axis} = ${radToTex(m.position[axis])}`,
      `\\vec{u} = ${vecToTex(u.vector)}`,
      `\\vec{v} = ${vecToTex(v.vector)}`,
      '\\varphi=\\angle(\\vec{u},\\vec{v})',
    );
  } else if (separatedFeet) {
    perpendicularLines.push(
      `\\vec{u}=${vectorTex(separatedFeet.feet[0], first)}=${vecToTex(u.vector)}`,
      `\\vec{v}=${vectorTex(separatedFeet.feet[1], second)}=${vecToTex(v.vector)}`,
      '\\varphi=\\angle(\\vec{u},\\vec{v})',
    );
  } else if (exactFeet) {
    perpendicularLines.push(
      `\\vec{u} = ${vectorTex(m, first)} - \\dfrac{${vectorTex(m, first)} \\cdot ${vectorTex(m, n)}}{\\left|${vectorTex(
        m,
        n,
      )}\\right|^2}\\cdot${vectorTex(m, n)}`,
      `\\vec{u} = ${vecToTex(u.vector)}`,
      `\\vec{v} = ${vectorTex(m, second)} - \\dfrac{${vectorTex(m, second)} \\cdot ${vectorTex(
        m,
        n,
      )}}{\\left|${vectorTex(m, n)}\\right|^2}\\cdot${vectorTex(m, n)}`,
      `\\vec{v} = ${vecToTex(v.vector)}`,
    );
  } else {
    perpendicularLines.push(`\\vec{u} = ${vecToTex(u.vector)}`, `\\vec{v} = ${vecToTex(v.vector)}`);
  }

  steps.push({
    id: 'perpendiculars',
    title: axis ? tr('Сечение, перпендикулярное ребру') : tr('Перпендикуляры к ребру'),
    lines: perpendicularLines,
    note: axis
      ? tr(
          '{{0}} ∥ O{{1}}. Проекции {{2}} и {{3}} вдоль ребра на плоскость через {{4}} остаются в своих полуплоскостях. Векторы из {{4}} к проекциям образуют линейный угол.',
          [edgeName, axis, displayName(first.name), displayName(second.name), displayName(m.name)],
        )
      : rayAnchor
        ? tr(
            'Переносим оба вектора вдоль ребра к общему началу {{0}}. Перенос сохраняет каждую полуплоскость. Теперь оба луча лежат в одном перпендикулярном сечении и образуют линейный угол.',
            [displayName(rayAnchor.name)],
          )
        : (exactFeet
            ? tr('Из вектора убираем составляющую вдоль ребра — остаётся перпендикуляр к ребру, лежащий в грани.')
            : tr('Взяты векторы, пропорциональные перпендикулярам: угол между ними тот же.')) +
          tr(' Каждый вектор направлен от ребра в свою грань.'),
    cues: [
      edgeCue,
      ...(axis ? [firstHalf, secondHalf] : []),
      ...rayOrigin,
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
    ],
  });

  const dot = vDot(u.vector, v.vector);
  if (radIsZero(dot)) {
    const closing: Cue[] = [
      { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
      { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
      { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
      ...rayOrigin,
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
      { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
    ];
    steps.push({
      id: 'perpendicular-face-directions',
      title: tr('Скалярное произведение'),
      lines: [...dotSubstitutionLines('\\vec{u} \\cdot \\vec{v}', u.vector, v.vector, dot), '\\cos\\varphi=0', '\\varphi=90^\\circ'],
      note: tr('Косинус равен нулю — двугранный угол прямой.'),
      cues: closing,
    });
    return {
      ok: true,
      solution: {
        question: tr('Двугранный угол при ребре {{0}}{{1}} между гранями с точками {{2}} и {{3}}', [
          displayName(m.name),
          displayName(n.name),
          displayName(first.name),
          displayName(second.name),
        ]),
        steps,
        answerTex: '\\varphi = 90^\\circ',
        cues: closing,
        warnings: [],
      },
    };
  }
  const lengthU = lengthDerivation('\\vec{u}', u.vector, !!axis);
  const lengthV = lengthDerivation('\\vec{v}', v.vector, !!axis);
  const denominator = productOfLengths(lengthU.lengthSquared, lengthV.lengthSquared);
  const cos = divideByRoot(dot, denominator);
  const productTex =
    lengthU.value.exact && lengthV.value.exact
      ? `${valueInContextTex(lengthU.value, 'factor')}\\cdot${valueInContextTex(lengthV.value, 'factor')}`
      : denominator.tex;

  const coincidentFaces = cos.exact !== null && radIsOne(cos.exact);
  const straightAngle = cos.exact !== null && radIsOne(radNeg(cos.exact));
  steps.push({
    id: 'cos-dihedral',
    title: tr('Косинус двугранного угла'),
    lines: [
      ...dotSubstitutionLines('\\vec{u} \\cdot \\vec{v}', u.vector, v.vector, dot, !!axis),
      ...lengthU.lines,
      ...lengthV.lines,
      `\\cos\\varphi = \\dfrac{\\vec{u} \\cdot \\vec{v}}{\\left|\\vec{u}\\right| \\cdot \\left|\\vec{v}\\right|} = ${dividedTex(radToTex(dot), productTex)} = ${cos.tex}`,
      ...(coincidentFaces ? ['\\varphi = \\arccos 1 = 0^\\circ'] : []),
      ...(straightAngle ? ['\\varphi = \\arccos(-1) = 180^\\circ'] : []),
      ...conversionLines('arccos', cos),
    ],
    note:
      tr('Здесь модуль не ставим: знак косинуса и должен показать, тупой угол или острый. ') +
      (coincidentFaces
        ? tr(
            'Косинус равен 1: перпендикуляры к ребру сонаправлены, обе точки лежат в одной полуплоскости с границей на ребре, и угол между гранями равен 0°.',
          )
        : straightAngle
          ? tr(
              'Косинус равен −1: перпендикуляры к ребру противоположно направлены, грани лежат в одной плоскости по разные стороны от ребра, и двугранный угол развёрнутый, 180°.',
            )
          : radIsZero(dot)
            ? tr('Косинус равен нулю — двугранный угол прямой.')
            : radSign(dot) < 0
              ? tr('Косинус отрицательный — двугранный угол тупой.')
              : tr('Косинус положительный — угол острый.')) +
      conversionNote('arccos', cos),
    cues: [
      ...(rayAnchor ? [edgeCue, ...rayOrigin] : []),
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
      { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: tr('Двугранный угол при ребре {{0}}{{1}} между гранями с точками {{2}} и {{3}}', [
        displayName(m.name),
        displayName(n.name),
        displayName(first.name),
        displayName(second.name),
      ]),
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
        { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
        { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
        ...rayOrigin,
        { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
        { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
        { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

// ───────────────────────────── distances ─────────────────────────────
