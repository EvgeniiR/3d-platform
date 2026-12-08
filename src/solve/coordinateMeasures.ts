/** The coordinate method for the equation of a plane, the area of a triangle and the volume of a tetrahedron. */
import { tr } from '../i18n/messages';
import { coordinateList } from '../i18n/numbers';

import { type Plane } from '../geometry/section';
import { type Rad, radAbs, radEq, radFromRat, radIsOne, radIsZero, radMul, radNeg, radSign, radSub } from '../math/rad';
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
import { vAdd, vCross, vDot, vEq, vIsZero, vScaleRat, vSub, vTriple, type V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import {
  absTex,
  crossDeterminantTex,
  equalityChainTex,
  factorTex,
  lengthDerivation,
  scaleExact,
  tripleDeterminantTex,
  valueAnswerTex,
  vectorTex,
} from './helpers';
import { type Cue, type Pt, type SolutionStep, type SolveInput, type SolveOutcome } from './types';
import { coordinateSteps } from './constructedPoints';
import { authoredRelativeDefinition } from './definitions/declarations';
import { coordinatePrismCentreTriangle } from './coordinatePrismCentreTriangle';
import { coordinateTetrahedronFraction } from './coordinateTetrahedronFractions';
import { normalOfPlane, planeOutline, vectorLine } from './planeSteps';
import { coordinateSymbols } from './dimensions';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
import { arrowTip, dividedTex, hasGivenCoordinates, substituteEquation } from './coordinateShared';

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

/** Equal intercepts on two axes give equal coefficients, so just one coefficient remains to find. */
function equalInterceptStep(
  points: readonly Pt[],
  [a, b, c, d]: readonly bigint[],
  variables: ReturnType<typeof coordinateSymbols>,
  cues: Cue[],
): SolutionStep | undefined {
  const axes = ['x', 'y', 'z'] as const;
  const intercepts = points.flatMap((point) => {
    const nonzero = axes.filter((axis) => !radIsZero(point.position[axis]));
    return nonzero.length === 1 ? [{ point, axis: nonzero[0] }] : [];
  });
  if (intercepts.length !== 2) return undefined;
  const [first, second] = intercepts;
  if (first.axis === second.axis) return undefined;
  const intercept = first.point.position[first.axis];
  if (!radEq(intercept, second.point.position[second.axis])) return undefined;

  const third = points.find((point) => point !== first.point && point !== second.point)!;
  const axis = axes.find((axis) => axis !== first.axis && axis !== second.axis)!;
  const coefficients = { x: a, y: b, z: c };
  if (coefficients[first.axis] !== 1n || coefficients[second.axis] !== 1n || radIsZero(third.position[axis])) return undefined;

  const [u, v, w] = [first.axis, second.axis, axis].map((component) => variables[axes.indexOf(component)]);
  const p = factorTex(third.position[first.axis]);
  const q = factorTex(third.position[second.axis]);
  const r = factorTex(third.position[axis]);
  const cutoff = radToTex(intercept);
  return {
    id: 'equal-intercepts',
    title: tr('Уравнение плоскости по трём точкам'),
    lines: [
      `p${u}+q${v}+r${w}=s`,
      `${escapeName(first.point.name)}:\\ ${cutoff}p=s,\\quad ${escapeName(second.point.name)}:\\ ${cutoff}q=s`,
      `p=q=1,\\quad s=${cutoff}`,
      `${escapeName(third.name)}:\\ ${p}+${q}+r\\cdot${r}=${cutoff},\\quad r=${coefficients[axis]}`,
      planeEquationTex(a, b, c, d, variables),
    ],
    note: tr(
      'Подстановка {{0}} и {{1}} даёт p = q. Если p = 0, то q = s = 0, а подстановка {{2}} даёт и r = 0. Поэтому делим уравнение на p и находим r по координатам {{2}}. Коэффициенты итогового уравнения задают нормаль n = {{3}}.',
      [displayName(first.point.name), displayName(second.point.name), displayName(third.name), coordinateList([a, b, c].map(String))],
    ),
    cues,
  };
}

/** A division point and a selected endpoint name the division's entire supporting line. */
function* sameCarrierPlaneBases(input: SolveInput, requested: readonly Pt[]) {
  if (!input.scene || !input.allPoints) return;
  const definitions = input.scene.points;
  const divisions = requested.flatMap((point) => {
    const def = definitions.find((candidate) => candidate.id === point.id)?.def;
    const relative = def && authoredRelativeDefinition(def);
    return relative?.kind === 'division' ? [{ point, relative }] : [];
  });
  if (!divisions.length) return;

  const { byId } = resolveScene(input.scene);
  const authentic = (point: Pt) => {
    const resolved = byId.get(point.id);
    return resolved?.position && resolved.name === point.name && vEq(resolved.position, point.position);
  };
  if (!requested.every(authentic)) return;

  for (const { point, relative } of divisions) {
    const retained = requested.filter((item) => item !== point);
    const anchor = retained.find(({ id }) => id === relative.a || id === relative.b);
    if (!anchor) continue;
    const otherId = anchor.id === relative.a ? relative.b : relative.a;
    const other = input.allPoints.find(({ id }) => id === otherId);
    if (!other || !authentic(other) || vEq(anchor.position, other.position) || retained.some(({ id }) => id === other.id)) continue;
    const third = retained.find((item) => item !== anchor)!;
    yield { point, anchor, other, third, basis: requested.map((item) => (item === point ? other : item)) };
  }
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

  const variables = coordinateSymbols(input.scale);
  const requested = [p, q, r];
  let basis = requested;
  let samePlane: SolutionStep | undefined;
  const interceptOn = (points: Pt[]) =>
    integers
      ? equalInterceptStep(points, integers, variables, [
          { kind: 'plane', plane, outline: points.map(({ position }) => position), color: 'a' },
          {
            kind: 'vector',
            from: points[0].position,
            to: arrowTip(points[0].position, normal.normal, input.allPoints),
            color: 'a',
            label: 'n',
          },
          ...points.map(pointCue),
        ])
      : undefined;
  let interceptStep = interceptOn(requested);
  if (!interceptStep && integers) {
    for (const candidate of sameCarrierPlaneBases(input, requested)) {
      const intercept = interceptOn(candidate.basis);
      if (!intercept) continue;
      const { point, anchor, other, third } = candidate;
      const pointsTex = (points: Pt[]) => points.map(({ name }) => escapeName(name)).join('');
      const carrier = [anchor, other];
      const carrierLabel = displayName(anchor.name) + displayName(other.name);
      samePlane = {
        id: 'same-carrier-plane',
        title: tr('Та же плоскость через три точки'),
        lines: [`${escapeName(point.name)}\\in ${pointsTex(carrier)},\\qquad (${pointsTex(requested)})=(${pointsTex(candidate.basis)})`],
        note: tr(
          'По определению {{0}} лежит на прямой {{1}}. Точки {{0}} и {{2}} различны, поэтому прямые {{2}}{{0}} и {{1}} совпадают. Через эту прямую и точку {{3}} вне неё проходит одна плоскость.',
          [displayName(point.name), carrierLabel, displayName(anchor.name), displayName(third.name)],
        ),
        cues: [
          { kind: 'plane', plane, outline: candidate.basis.map(({ position }) => position), color: 'a' },
          {
            kind: 'line',
            through: anchor.position,
            direction: vSub(other.position, anchor.position),
            color: 'b',
            label: carrierLabel,
          },
          ...[...requested, other].map(pointCue),
        ],
      };
      basis = candidate.basis;
      interceptStep = intercept;
      break;
    }
  }
  const givenCoordinates = hasGivenCoordinates(input, basis);
  const coordinates = givenCoordinates ? [] : coordinateSteps(input, basis);
  const [frame, vertices] = coordinates;
  const steps =
    interceptStep && coordinates.length === 2 && frame.id === 'coordinate-frame' && vertices.id === 'coordinate-box'
      ? [{ ...vertices, note: [frame.note, vertices.note].filter(Boolean).join(' '), cues: frame.cues }]
      : coordinates;
  if (samePlane) steps.unshift(samePlane);
  if (interceptStep) steps.push(interceptStep);
  else
    steps.push({
      id: 'plane-normal',
      title: tr('Нормаль плоскости'),
      lines: [vectorLine(p, q, vSub(q.position, p.position)), vectorLine(p, r, vSub(r.position, p.position)), ...normal.lines],
      // The «Уравнение плоскости» step that follows says the coefficients are the normal's
      // coordinates; repeating it here made the longest note in the whole task book.
      note: normal.note,
      cues: [
        ...planeCues,
        ...[q, r].map((point): Cue => ({
          kind: 'vector',
          from: p.position,
          to: point.position,
          label: displayName(p.name) + displayName(point.name),
          color: 'b',
        })),
        pointCue(p),
        pointCue(q),
        pointCue(r),
      ],
    });

  let answerTex: string;
  if (integers) {
    const [A, B, C, D] = integers;
    if (!interceptStep)
      steps.push({
        id: 'free-term',
        title: tr('Свободный член'),
        lines: [
          // The free term is `d`, a lowercase letter: `D` is a vertex of the figure in half of these tasks.
          planeEquationTex(A, B, C, 0n, variables).replace(/\s*=\s*0$/, '+d=0'),
          `${escapeName(p.name)}:\\ ${substituteEquation(A, B, C, 0n, p.position)}+d=0`,
          `d=${D}`,
          planeEquationTex(A, B, C, D, variables),
        ],
        note: givenCoordinates
          ? tr(
              'Нормаль задаёт коэффициенты при {{0}}, {{1}}, {{2}}, а подстановка {{3}} даёт свободный член. Точки {{4}} и {{5}} удовлетворяют уравнению, потому что векторы из {{3}} к ним перпендикулярны нормали.',
              [...variables, displayName(p.name), displayName(q.name), displayName(r.name)],
            )
          : tr(
              'Коэффициенты при {{0}}, {{1}}, {{2}} — координаты нормали n. Свободный член d находим, подставив в уравнение координаты точки {{3}} плоскости.',
              [...variables, displayName(p.name)],
            ),
        // Exactly this point is substituted — it is the one highlighted among the three.
        cues: [...planeCues, pointCue(p)],
      });
    if (!interceptStep && !givenCoordinates)
      steps.push({
        id: 'check',
        title: tr('Проверка'),
        lines: [q, r].map((point) => `${escapeName(point.name)}:\\ ${substituteEquation(A, B, C, D, point.position)} = 0`),
        note: tr('Точку {{0}} уже подставили, чтобы найти свободный член. Проверяем, что уравнению удовлетворяют и {{1}}, и {{2}}.', [
          displayName(p.name),
          displayName(q.name),
          displayName(r.name),
        ]),
        cues: [...planeCues, pointCue(q), pointCue(r)],
      });
    answerTex = planeEquationTex(A, B, C, D, variables);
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

/** Difference vectors can use a stated midpoint without first finding its coordinates. */
function midpointSideSource(input: SolveInput, anchor: Pt, midpoint: Pt): Pt | undefined {
  const definition = input.scene?.points.find(({ id }) => id === midpoint.id)?.def;
  if (definition?.kind !== 'midpoint' || (definition.a !== anchor.id && definition.b !== anchor.id)) return;
  const end = definition.a === anchor.id ? definition.b : definition.a;
  const point = input.allPoints?.find(({ id }) => id === end);
  return point && vEq(vScaleRat(vSub(point.position, anchor.position), rat(1n, 2n)), vSub(midpoint.position, anchor.position))
    ? point
    : undefined;
}

export function solveTriangleArea(input: SolveInput): SolveOutcome {
  const requested = [input.slots.tri[0], input.slots.tri[1], input.slots.tri[2]] as const;
  const question = tr(
    'Площадь треугольника {{0}}{{1}}{{2}}',
    requested.map((point) => displayName(point.name)),
  );
  const compact = coordinatePrismCentreTriangle(input, requested);
  if (compact?.area) {
    return {
      ok: true,
      solution: {
        question,
        steps: compact.steps,
        answerTex: `S = ${lengthAnswer(rootValue(radMul(compact.area, compact.area)))}`,
        cues: [{ kind: 'polygon', points: requested.map((point) => point.position), color: 'result', filled: true }],
        warnings: [],
      },
    };
  }
  const midpointReading = compact
    ? undefined
    : requested
        .map((a, index) => {
          const b = requested[(index + 1) % 3];
          const c = requested[(index + 2) % 3];
          return { points: [a, b, c] as const, sources: [midpointSideSource(input, a, b), midpointSideSource(input, a, c)] };
        })
        .find(
          ({ points: [a, b, c], sources: [first, second] }) =>
            (first || second) && hasGivenCoordinates(input, [a, first ?? b, second ?? c]),
        );
  const [a, b, c] = compact?.points ?? midpointReading?.points ?? requested;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const cross = vCross(ab, ac);

  // A triangle and two vectors from a common vertex: their product is what computes the area.
  const sideCues: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'a', filled: true },
    { kind: 'vector', from: a.position, to: b.position, color: 'a', label: displayName(a.name) + displayName(b.name) },
    { kind: 'vector', from: a.position, to: c.position, color: 'b', label: displayName(a.name) + displayName(c.name) },
  ];

  const steps: SolutionStep[] = compact?.steps ?? (midpointReading ? [] : coordinateSteps(input, [a, b, c]));
  const [firstSource, secondSource] = midpointReading?.sources ?? [];
  const sideLine = (point: Pt, vector: V3, source?: Pt) =>
    source
      ? equalityChainTex([vectorTex(a, point), `\\dfrac12\\,${vectorTex(a, source)}`, vecToTex(vector)])
      : vectorLine(a, point, vector);
  if (!compact)
    steps.push({
      id: 'side-vectors',
      title: tr('Векторы сторон'),
      lines: [sideLine(b, ab, firstSource), sideLine(c, ac, secondSource)],
      note: midpointReading
        ? tr(
            'Вектор от {{0}} к середине отрезка вдвое короче вектора вдоль всего отрезка и сонаправлен с ним. Для остальных сторон берём разность координат конца и начала.',
            [displayName(a.name)],
          )
        : tr('Две стороны треугольника берём как векторы из общей вершины {{0}} — разности координат конца и начала.', [
            displayName(a.name),
          ]),
      cues: [
        ...sideCues,
        ...[...new Set([firstSource, secondSource])].flatMap((source): Cue[] =>
          source
            ? [
                {
                  kind: 'vector',
                  from: a.position,
                  to: source.position,
                  color: 'aux',
                  label: displayName(a.name) + displayName(source.name),
                },
                { kind: 'point', at: source.position, color: 'aux', label: displayName(source.name) },
              ]
            : [],
        ),
      ],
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
        question,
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

  const areaCues: Cue[] = [
    ...sideCues,
    { kind: 'polygon', points: [a.position, b.position, vAdd(b.position, ac), c.position], color: 'aux' },
    { kind: 'segment', from: b.position, to: c.position, color: 'result', label: displayName(b.name) + displayName(c.name) },
    ...[a, b, c].map((point): Cue => ({ kind: 'point', at: point.position, color: 'a', label: displayName(point.name) })),
  ];
  const lengthCross = lengthDerivation('\\vec{w}', cross);
  // S = ½|AB × AC|, so under the root we take a quarter of the squared length.
  const area = rootValue(radMul(lengthCross.lengthSquared, radFromRat(rat(1n, 4n))));

  if (!compact)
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
      cues: areaCues,
    });

  steps.push({
    id: 'area',
    title: tr('Площадь'),
    lines: [
      ...(compact
        ? [
            `\\vec{p}=${vectorTex(a, b)},\\quad\\vec{q}=${vectorTex(a, c)}`,
            equalityChainTex([
              'S',
              `\\dfrac12\\left|${vectorTex(a, b)}\\times${vectorTex(a, c)}\\right|`,
              '\\dfrac12\\left|p_xq_y-p_yq_x\\right|',
            ]),
            equalityChainTex([
              'S',
              `\\dfrac12\\left|${factorTex(ab.x)}\\cdot${factorTex(ac.y)}-${factorTex(ab.y)}\\cdot${factorTex(ac.x)}\\right|`,
              area.tex,
            ]),
          ]
        : [
            `S = \\dfrac{1}{2}\\left|${vectorTex(a, b)} \\times ${vectorTex(a, c)}\\right| = \\dfrac{1}{2}\\cdot${valueInContextTex(
              lengthCross.value,
              'factor',
            )} = ${area.tex}`,
          ]),
    ],
    note: compact
      ? tr(
          'У векторов сторон p и q третьи координаты нулевые. Модуль третьей координаты их векторного произведения равен удвоенной площади.',
        )
      : tr('Сторона {{0}} делит параллелограмм по диагонали на два равных треугольника. Берём половину его площади.', [
          displayName(b.name) + displayName(c.name),
        ]),
    cues: compact ? sideCues : areaCues,
  });

  return {
    ok: true,
    solution: {
      question,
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
  const fraction = coordinateTetrahedronFraction(input);
  if (fraction) return fraction;
  const [a, b, c, d] = input.slots.tetra;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const ad = vSub(d.position, a.position);
  const triple = vTriple(ab, ac, ad);

  const scene = input.scene;
  const authored =
    scene &&
    !scene.template &&
    [a, b, c, d].every(
      (point) =>
        scene.points.some(({ id, def }) => id === point.id && def.kind === 'coords') &&
        input.allPoints?.some(({ id, position }) => id === point.id && vEq(position, point.position)),
    );
  const levelBase = radIsZero(ab.z) && radIsZero(ac.z) && !radIsZero(triple);
  const steps: SolutionStep[] = authored && levelBase ? [] : coordinateSteps(input, [a, b, c, d]);
  const faces: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, b.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, c.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [b.position, c.position, d.position], color: 'result', filled: true },
  ];
  const volume = scaleExact(radAbs(triple), rat(1n, 6n));
  if (levelBase) {
    const z = coordinateSymbols(input.scale)[2];
    const area = scaleExact(radAbs(radSub(radMul(ab.x, ac.y), radMul(ab.y, ac.x))), rat(1n, 2n));
    const height = radAbs(ad.z);
    const baseName = [a, b, c].map(({ name }) => escapeName(name)).join('');
    const baseArea = `S_{${baseName}}`;
    const baseLabel = [a, b, c].map(({ name }) => displayName(name)).join('');
    steps.push({
      id: 'tetrahedron-base-area',
      title: tr('Площадь основания {{0}}', [baseLabel]),
      lines: [
        `${z}=${radToTex(a.position.z)}`,
        vectorLine(a, b, ab),
        vectorLine(a, c, ac),
        `${baseArea}=\\dfrac{1}{2}\\left|\\begin{vmatrix}${radToTex(ab.x)} & ${radToTex(ab.y)}\\\\${radToTex(ac.x)} & ${radToTex(ac.y)}\\end{vmatrix}\\right|`,
        `${baseArea}=\\dfrac{\\left|${factorTex(ab.x)}\\cdot ${factorTex(ac.y)}-${factorTex(ab.y)}\\cdot ${factorTex(ac.x)}\\right|}{2}=${area.tex}`,
      ],
      note: tr(
        'У трёх вершин {{0}} одинаковая высотная координата. В этой горизонтальной плоскости модуль определителя двух векторов из {{1}} даёт площадь параллелограмма. Треугольник занимает его половину.',
        [baseLabel, displayName(a.name)],
      ),
      cues: [
        faces[0],
        { kind: 'vector', from: a.position, to: b.position, color: 'a' },
        { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      ],
    });
    const heightFoot = { ...d.position, z: a.position.z };
    steps.push({
      id: 'volume',
      title: tr('Высота и объём тетраэдра'),
      lines: [
        `h=\\left|${z}_{${escapeName(d.name)}}-${z}_{${escapeName(a.name)}}\\right|=\\left|${radToTex(d.position.z)}-${valueInContextTex(a.position.z, 'subtrahend')}\\right|=${radToTex(height)}`,
        `V=\\dfrac{${baseArea}\\cdot h}{3}=\\dfrac{${valueInContextTex(area, 'factor')}\\cdot ${factorTex(height)}}{3}=${volume.tex}`,
      ],
      note: tr(
        'Расстояние до горизонтального основания равно модулю разности высотных координат. Умножаем площадь основания на эту высоту и делим на три.',
      ),
      cues: [faces[0], { kind: 'segment', from: d.position, to: heightFoot, label: 'h', color: 'b', dashed: true }],
    });
  } else {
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
  }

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
