import { tr } from '../i18n/messages';
/**
 * The parts of a coordinate solution that several solvers write the same way: the step that
 * lists coordinates, a vector written out, and the plane step — a normal from two directions
 * of the plane and its equation, for every form a plane field can hold (D-097).
 */

import { planeEquationTex, toSmallestIntegers, simplifyDirection, valueInContextTex, vecToTex, displayName } from '../math/format';
import { radDiv, radIsZero, radNeg } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { type V3, vCross, vDot, vIsZero, vSub } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import { coordsTex, crossDeterminantTex, vectorTex } from './helpers';
import type { Cue, GivenPlane, Pt, SolutionStep } from './types';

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
export function normalOfPlane(p: Pt, q: Pt, r: Pt, name: 'n' | 'n_1' | 'n_2'): { normal: V3; lines: string[]; note: string } | null {
  return normalOfVectors(vSub(q.position, p.position), vSub(r.position, p.position), vectorTex(p, q), vectorTex(p, r), name);
}

/** The normal as the cross product of two plane directions, written under their own names. */
function normalOfVectors(
  u: V3,
  v: V3,
  uTex: string,
  vTex: string,
  name: 'n' | 'n_1' | 'n_2',
): { normal: V3; lines: string[]; note: string } | null {
  const raw = vCross(u, v);
  if (vIsZero(raw)) return null;
  const { vector, changed } = simplifyDirection(raw);
  const nameTex = `\\vec{${name}}`;
  const productName = changed ? name.replace('n', 'w') : name;
  const productTex = `\\vec{${productName}}`;
  const lines = [
    `${productTex} = ${uTex} \\times ${vTex}`,
    `${productTex} = ${crossDeterminantTex(u, v)}`,
    `${productTex} = ${vecToTex(raw)}`,
  ];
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
  const why =
    tr('Два непараллельных вектора из одной точки задают плоскость. Векторное произведение ') +
    tr('перпендикулярно обоим, а всякий вектор плоскости раскладывается по ним — значит, ') +
    tr('оно перпендикулярно и всей плоскости.');
  if (changed) {
    const axis = (['x', 'y', 'z'] as const).find((axis) => !radIsZero(raw[axis]))!;
    // A changed simplifyDirection result has rational components; the chosen divisor is nonzero.
    const factor = radDiv(vector[axis], raw[axis])!;
    // A product along one axis with a root, `(0; 0; 18√3)`, is the axis direction itself: no factor to print.
    const rational = factor.terms.every((term) => term.r === 1n);
    lines.push(
      ...(rational ? [`${nameTex} = ${valueInContextTex(factor, 'factor')}\\cdot ${productTex}`] : []),
      `${nameTex} = ${vecToTex(vector)}`,
    );
    return {
      normal: vector,
      lines,
      // Why the reduction is allowed at all is the only part of it the lines do not show.
      note: tr('{{0}} Пропорциональный вектор перпендикулярен той же плоскости, поэтому нормаль сокращаем.', [why]),
    };
  }
  return { normal: vector, lines, note: why };
}

/**
 * The cutting plane of a section task, from the plane field as the teacher gave it.
 *
 * Three points: the normal is the cross product of two vectors of the plane, exactly as every
 * other plane of the coordinate method. Every other form has no three points to read — the
 * plane is fixed by a point and two directions, or by a point and a parallel plane — so the
 * normal is the cross product of the two directions the field names, or the parallel plane's
 * own normal, and the plane is then drawn through the field's first point. `outline` is the
 * polygon the plane cuts out of the figure, when there is one: a plane given by parallelism
 * has no three corners to draw a sheet through.
 */
export function cuttingPlaneStep(
  given: GivenPlane,
  scale: MeasureScale | null | undefined,
  outline?: V3[],
  /** How the step is named and, for three points, what its note says; the section's by default. */
  options: { id: string; title: string; pointsNote: string; normal?: 'n' | 'n_1' | 'n_2' } = {
    id: 'cutting-plane',
    title: tr('Секущая плоскость'),
    pointsNote: tr('Плоскость сечения задаём уравнением — по нему проверяем, с какой стороны лежит каждая вершина.'),
  },
): { points: Pt[]; normal: V3; step: SolutionStep; steps: SolutionStep[] } | null {
  const [p, q, r] = given.through;
  const name = (point: Pt) => displayName(point.name);
  const pair = ([a, b]: [Pt, Pt]) => `${name(a)}${name(b)}`;
  let derived: ReturnType<typeof normalOfVectors>;
  let points: Pt[];
  let note: string;
  switch (given.form) {
    case 'points':
      derived = normalOfPlane(p, q, r, options.normal ?? 'n');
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
      );
      points = [p, q, line[0], line[1]];
      note =
        tr('Плоскость проходит через {{0}} и {{1}} параллельно {{2}}: ', [name(p), name(q), pair(line)]) +
        tr('векторы {{0}}{{1}} и {{2}} ей параллельны, их векторное произведение — нормаль.', [name(p), name(q), pair(line)]);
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
      );
      points = [p, first[0], first[1], second[0], second[1]];
      note =
        tr('Плоскость проходит через {{0}} параллельно прямым {{1}} и {{2}}: ', [name(p), pair(first), pair(second)]) +
        tr('векторы этих прямых ей параллельны, их векторное произведение — нормаль.');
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
  const dValue = radNeg(vDot(derived.normal, p.position));
  const integers = toSmallestIntegers([derived.normal.x, derived.normal.y, derived.normal.z, dValue]);
  const cueOutline = given.form === 'points' ? planeOutline(p, q, r) : outline;
  return {
    points,
    normal: derived.normal,
    steps: [
      {
        id: `${options.id}-normal`,
        title: tr('Нормаль плоскости'),
        lines: derived.lines,
        note: derived.note,
        cues: [{ kind: 'plane', plane: given.plane, ...(cueOutline ? { outline: cueOutline } : {}), color: 'a' }],
      },
      {
        id: options.id,
        title: options.title,
        lines: [
          `\\vec{${options.normal ?? 'n'}}\\cdot((${coordinateSymbols(scale).join(';')})-${vecToTex(p.position)})=0`,
          ...(integers ? [planeEquationTex(integers[0], integers[1], integers[2], integers[3], coordinateSymbols(scale))] : []),
        ],
        note,
        cues: [{ kind: 'plane', plane: given.plane, ...(cueOutline ? { outline: cueOutline } : {}), color: 'a' }],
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
      ],
      note,
      cues: [{ kind: 'plane', plane: given.plane, ...(cueOutline ? { outline: cueOutline } : {}), color: 'a' }],
    },
  };
}

export function planeOutline(p: Pt, q: Pt, r: Pt): V3[] {
  return [p.position, q.position, r.position];
}
