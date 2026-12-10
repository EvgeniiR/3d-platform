import type { CoordinateCrossResult, CoordinateOperations } from './coordinateOperations';
import { tr } from '../i18n/messages';
/**
 * The parts of a coordinate solution that several solvers write the same way: the step that
 * lists coordinates, a vector written out, and the plane step — a normal from two directions
 * of the plane and its equation, for every form a plane field can hold (D-097).
 */

import {
  planeEquationTex,
  linearFormTex,
  type CoordinateSymbols,
  radToTex,
  toSmallestIntegers,
  simplifyDirection,
  valueInContextTex,
  vecToTex,
  displayName,
  escapeName,
} from '../math/format';
import { RAD_ONE, RAD_ZERO, radDiv, radEq, radIsZero, radNeg, radSign } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import { polygonAreaVector } from '../geometry/section';
import { normalPlaneCues } from './coordinateCueGeometry';
import { coordinateCrossLines, coordsTex, crossDeterminantTex, vectorTex } from './helpers';
import type { Cue, GivenPlane, Pt, SolutionStep } from './types';

/** A face equation with all other hull vertices strictly on its inner side. */
export function supportingPlaneInequality(face: readonly V3[], vertices: readonly V3[], variables: CoordinateSymbols): string | null {
  const anchor = face[0];
  const normal = polygonAreaVector(face);
  const { x, y, z } = normal;
  const values = vertices.map((point) => radSign(vDot(normal, vSub(point, anchor))));
  const sign = values.find((value) => value !== 0);
  if (
    sign === undefined ||
    values.some((value, index) => (face.some((corner) => vEq(corner, vertices[index])) ? value !== 0 : value !== sign))
  )
    return null;
  const coefficients = toSmallestIntegers([x, y, z, radNeg(vDot(normal, anchor))]);
  const firstNonzero = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(normal[axis]))!;
  const normalized = coefficients && sign * radSign(normal[firstNonzero]);
  const variable = `\\left(${variables.join(';\\ ')}\\right)`;
  const expr = coefficients
    ? linearFormTex(coefficients[0], coefficients[1], coefficients[2], coefficients[3], variables)
    : `${vecToTex(normal)}\\cdot\\left(${variable}-${vecToTex(anchor)}\\right)`;
  const inequality = (normalized ?? sign) < 0 ? '\\leq' : '\\geq';
  return `${expr}${inequality}0`;
}

export function coordsStep(points: Pt[]): SolutionStep {
  const unique: Pt[] = [];
  for (const p of points) if (!unique.some((q) => q.id === p.id)) unique.push(p);
  return {
    id: 'coords',
    title: tr('Координаты точек'),
    lines: unique.map(coordsTex),
    note: tr('Выписываем координаты всех точек, которые участвуют в решении.'),
    cues: unique.map((p) => ({ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' }) as Cue),
  };
}

export function vectorLine(from: Pt, to: Pt, value: V3): string {
  return `${vectorTex(from, to)} = ${vecToTex(value)}`;
}

/** Keep the computed cross product distinct from the chosen proportional normal. */
export function normalOfPlane(
  p: Pt,
  q: Pt,
  r: Pt,
  name: 'n' | 'n_1' | 'n_2',
  operations?: CoordinateOperations,
  step = 'plane-normal',
): { normal: V3; lines: string[]; note: string; coordinatePlane?: true } | null {
  // Three noncollinear points with one zero coordinate certify a coordinate plane.
  // Its axis normal is already justified by the chosen frame.
  const axis = (['x', 'y', 'z'] as const).find((axis) => [p, q, r].every((point) => radIsZero(point.position[axis])));
  if (axis !== undefined && !operations) {
    if (vIsZero(vCross(vSub(q.position, p.position), vSub(r.position, p.position)))) return null;
    const normal = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ZERO, [axis]: RAD_ONE };
    const coordinatePlane = { x: 'Oyz', y: 'Ozx', z: 'Oxy' }[axis];
    return {
      normal,
      coordinatePlane: true,
      lines: [`(${escapeName(p.name)}${escapeName(q.name)}${escapeName(r.name)})=${coordinatePlane}`, `\\vec{${name}}=${vecToTex(normal)}`],
      note: tr(
        'Три неколлинеарные точки имеют нулевую координату {{0}}, поэтому задают координатную плоскость {{1}}. Единичный вектор оси {{0}} — её нормаль.',
        [axis, coordinatePlane],
      ),
    };
  }
  return normalOfVectors(
    vSub(q.position, p.position),
    vSub(r.position, p.position),
    vectorTex(p, q),
    vectorTex(p, r),
    name,
    operations?.cross([p, q], [p, r], step),
  );
}

/** The normal as the cross product of two plane directions, written under their own names. */
function normalOfVectors(
  u: V3,
  v: V3,
  uTex: string,
  vTex: string,
  name: 'n' | 'n_1' | 'n_2',
  shared?: CoordinateCrossResult,
): { normal: V3; lines: string[]; note: string } | null {
  const raw = shared?.raw ?? vCross(u, v);
  if (vIsZero(raw)) return null;
  const { vector, changed } = simplifyDirection(raw);
  shared?.normal(vector);
  const nameTex = `\\vec{${name}}`;
  const productName = changed ? name.replace('n', 'w') : name;
  const productTex = `\\vec{${productName}}`;
  const lines = shared
    ? coordinateCrossLines(shared, productTex)
    : [`${productTex} = ${uTex} \\times ${vTex}`, `${productTex} = ${crossDeterminantTex(u, v)}`, `${productTex} = ${vecToTex(raw)}`];
  /*
   * The one substantive moment of the coordinate method, and it must be said whether or
   * not the cross product happened to need reducing. Saying only «векторное
   * произведение обозначено w» explains the bookkeeping and leaves the geometry — why that
   * vector is perpendicular to the whole plane — unstated.
   *
   * What it must not do is say the lines over again. «Считаем его определителем третьего
   * порядка» stands directly above the determinant; «обозначено w, выбираем n, умножив на
   * коэффициент» stands above `w⃗ = …` and `n⃗ = ¼·w⃗`. Five sentences of that fill the
   * 309 px explanation column with a screen of prose over one formula, and the geometry
   * — the part the class cannot read off the lines — is the first two sentences.
   */
  const why = tr(
    'Отложим два непараллельных вектора от одной точки плоскости. Любой вектор плоскости раскладывается по ним. Их векторное произведение перпендикулярно обоим, значит, и всей плоскости.',
  );
  if (changed) {
    const axis = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(raw[axis]))!;
    // A changed simplifyDirection result has rational components; the chosen divisor is nonzero.
    const factor = radDiv(vector[axis], raw[axis])!;
    const rational = factor.terms.every((term) => term.r === 1n);
    lines.push(
      ...(shared || rational ? [`${nameTex} = ${valueInContextTex(factor, 'factor')}\\cdot ${productTex}`] : []),
      `${nameTex} = ${vecToTex(vector)}`,
    );
    return {
      normal: vector,
      lines,
      // Why the reduction is allowed at all is the only part of it the lines do not show.
      note: radEq(factor, radNeg(RAD_ONE))
        ? tr('{{0}} Выбираем противоположную нормаль, чтобы её первая ненулевая координата была положительной.', [why])
        : tr(
            '{{0}} Умножаем нормаль на ненулевой множитель, чтобы получить удобные координаты. Вектор остаётся перпендикулярным плоскости.',
            [why],
          ),
    };
  }
  return { normal: vector, lines, note: why };
}

/**
 * The cutting plane of a section task, from the plane field as the teacher gave it.
 *
 * Three points: the normal is the cross product of two vectors of the plane, exactly as every
 * other plane of the coordinate method. Every other form has no three points to read — the
 * plane's normal is computed from the directions, read from the parallel plane, or taken
 * from the given perpendicular line. The plane passes through the field's first point. `outline` is the
 * polygon the plane cuts out of the figure, when there is one: a plane given by parallelism
 * has no three corners to draw a sheet through.
 */
export function cuttingPlaneStep(
  given: GivenPlane,
  scale: MeasureScale | null | undefined,
  outline?: V3[],
  /** How the step is named and, for three points, what its note says; the section's by default. */
  options: { id: string; title: string; pointsNote: string; normal?: 'n' | 'n_1' | 'n_2'; crossStep?: string } = {
    id: 'cutting-plane',
    title: tr('Секущая плоскость'),
    pointsNote: tr('Плоскость сечения задаём уравнением — по нему проверяем, с какой стороны лежит каждая вершина.'),
  },
  operations?: CoordinateOperations,
): { points: Pt[]; normal: V3; step: SolutionStep; steps: SolutionStep[] } | null {
  const [p, q, r] = given.through;
  // The step that prints the cross product: a pair's second plane has no separate normal step.
  const crossStep = options.crossStep ?? `${options.id}-normal`;
  const normalName = options.normal ?? 'n';
  const name = (point: Pt) => displayName(point.name);
  const pair = ([a, b]: [Pt, Pt]) => `${name(a)}${name(b)}`;
  let derived: ReturnType<typeof normalOfVectors>;
  let points: Pt[];
  let note: string;
  switch (given.form) {
    case 'points':
      derived = normalOfPlane(p, q, r, options.normal ?? 'n', operations, crossStep);
      points = [p, q, r];
      note = options.pointsNote;
      break;
    case 'parallel-line': {
      const [line] = given.lines;
      derived = normalOfVectors(
        vSub(q.position, p.position),
        vSub(line[1].position, line[0].position),
        vectorTex(p, q),
        vectorTex(line[0], line[1]),
        options.normal ?? 'n',
        operations?.cross([p, q], line, crossStep),
      );
      points = [p, q, line[0], line[1]];
      note = tr(
        'Плоскость проходит через {{0}} и {{1}}. Направление прямой {{2}} перпендикулярно нормали. Точка {{3}} не удовлетворяет уравнению плоскости, поэтому прямая {{2}} параллельна плоскости.',
        [name(p), name(q), pair(line), name(line[0])],
      );
      break;
    }
    case 'parallel-lines': {
      const [first, second] = given.lines;
      derived = normalOfVectors(
        vSub(first[1].position, first[0].position),
        vSub(second[1].position, second[0].position),
        vectorTex(first[0], first[1]),
        vectorTex(second[0], second[1]),
        options.normal ?? 'n',
        operations?.cross(first, second, crossStep),
      );
      points = [p, first[0], first[1], second[0], second[1]];
      note = tr(
        'Плоскость проходит через {{0}}. Направления прямых {{1}} и {{2}} перпендикулярны нормали. Точки {{3}} и {{4}} не удовлетворяют уравнению, поэтому обе прямые параллельны плоскости.',
        [name(p), pair(first), pair(second), name(first[0]), name(second[0])],
      );
      break;
    }
    case 'perpendicular-line': {
      const [a, b] = given.perpendicularTo;
      const direction = vSub(b.position, a.position);
      if (vIsZero(direction)) return null;
      derived = {
        normal: direction,
        lines: [`\\vec{${normalName}}=${vectorLine(a, b, direction)}`],
        note: tr('Плоскость перпендикулярна прямой {{0}}, поэтому её нормаль — направляющий вектор этой прямой.', [pair([a, b])]),
      };
      points = [p, a, b];
      note = tr('В уравнении плоскости используем её нормаль и координаты точки {{0}}, через которую она проходит.', [name(p)]);
      break;
    }
    case 'parallel-plane': {
      const [a, b, c] = given.parallelTo!;
      derived = normalOfVectors(
        vSub(b.position, a.position),
        vSub(c.position, a.position),
        vectorTex(a, b),
        vectorTex(a, c),
        options.normal ?? 'n',
        operations?.cross([a, b], [a, c], crossStep),
      );
      points = [p, ...given.parallelTo!];
      note = tr('Параллельные плоскости имеют общую нормаль: берём нормаль плоскости {{0}} и проводим плоскость через {{1}}.', [
        given.parallelTo!.map(name).join(''),
        name(p),
      ]);
      break;
    }
  }
  if (!derived) return null;
  const normal = `\\vec{${options.normal ?? 'n'}}`;
  const referenceStarts = given.form === 'parallel-line' || given.form === 'parallel-lines' ? given.lines.map(([start]) => start) : [];
  // A direction perpendicular to the normal could also lie in the plane. Test one point of each reference line.
  const offsets = referenceStarts.map((start) => vDot(derived.normal, vSub(start.position, p.position)));
  if (offsets.some(radIsZero)) return null;
  const parallelWitnesses = referenceStarts.map(
    (start, index) => `${normal}\\cdot${vectorTex(p, start)}=${radToTex(offsets[index])}\\ne 0`,
  );
  const dValue = radNeg(vDot(derived.normal, p.position));
  const integers = toSmallestIntegers([derived.normal.x, derived.normal.y, derived.normal.z, dValue]);
  const cueOutline = given.form === 'points' ? planeOutline(p, q, r) : outline;
  const normalLabel = normalName.replace('_1', '₁').replace('_2', '₂');
  let planeCue: Cue;
  let normalCue: Cue;
  let directionCues: Cue[] = [];
  if (given.form === 'perpendicular-line') {
    const [a, b] = given.perpendicularTo;
    planeCue = { kind: 'plane', plane: given.plane, color: 'aux', ...(cueOutline ? { outline: cueOutline } : {}) };
    normalCue = { kind: 'vector', from: a.position, to: b.position, color: 'result', label: normalLabel };
  } else {
    const directions: [[Pt, Pt], [Pt, Pt]] =
      given.form === 'points'
        ? [
            [p, q],
            [p, r],
          ]
        : given.form === 'parallel-line'
          ? [[p, q], given.lines[0]]
          : given.form === 'parallel-lines'
            ? [given.lines[0], given.lines[1]]
            : [
                [given.parallelTo![0], given.parallelTo![1]],
                [given.parallelTo![0], given.parallelTo![2]],
              ];
    const [first, second] = directions;
    [planeCue, normalCue] = normalPlaneCues(
      p.position,
      [
        [first[0].position, first[1].position],
        [second[0].position, second[1].position],
      ],
      normalLabel,
      cueOutline,
      false,
      derived.normal,
    );
    directionCues = directions.map(([from, to], index): Cue => ({
      kind: 'vector',
      from: from.position,
      to: to.position,
      color: index === 0 ? 'a' : 'b',
      label: pair([from, to]),
    }));
  }
  const cues = [planeCue, ...directionCues, normalCue];
  const reference = given.form === 'parallel-plane' ? given.parallelTo : undefined;
  const referenceAnchor = reference?.[0].position;
  const normalCues: Cue[] =
    reference && referenceAnchor && planeCue.kind === 'plane' && normalCue.kind === 'vector'
      ? [
          {
            ...planeCue,
            plane: { ...planeCue.plane, point: referenceAnchor },
            outline: reference.map(({ position }) => position),
            label: reference.map(name).join(''),
          },
          ...directionCues,
          { ...normalCue, from: referenceAnchor, to: vAdd(referenceAnchor, vSub(normalCue.to, normalCue.from)) },
        ]
      : cues;
  const equationCues = [
    ...cues,
    ...referenceStarts.map((point): Cue => ({ kind: 'point', at: point.position, color: 'b', label: name(point) })),
  ];
  return {
    points,
    normal: derived.normal,
    steps: [
      {
        id: `${options.id}-normal`,
        title: tr('Нормаль плоскости'),
        lines: derived.lines,
        note: derived.note,
        cues: normalCues,
      },
      {
        id: options.id,
        title: options.title,
        lines: [
          `${options.normal === undefined ? '\\alpha:\\quad ' : ''}\\vec{${options.normal ?? 'n'}}\\cdot((${coordinateSymbols(scale).join(';')})-${vecToTex(p.position)})=0`,
          ...(integers ? [planeEquationTex(integers[0], integers[1], integers[2], integers[3], coordinateSymbols(scale))] : []),
          ...parallelWitnesses,
        ],
        note,
        cues: equationCues,
      },
    ],
    step: {
      id: options.id,
      title: options.title,
      lines: [
        ...derived.lines,
        // The equation in integers when there are some; otherwise the vector form, which is still the equation the note speaks of.
        integers
          ? planeEquationTex(integers[0], integers[1], integers[2], integers[3], coordinateSymbols(scale))
          : `\\vec{${options.normal ?? 'n'}}\\cdot((${coordinateSymbols(scale).join(';')})-${vecToTex(p.position)})=0`,
        ...parallelWitnesses,
      ],
      note,
      cues: equationCues,
    },
  };
}

export function planeOutline(p: Pt, q: Pt, r: Pt): V3[] {
  return [p.position, q.position, r.position];
}
