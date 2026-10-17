import { tr } from '../i18n/messages';
/**
 * “Shape of the section”: the kind of a section polygon, argued from the exact coordinates of its
 * corners.
 *
 * The polygon is the one the section task builds — by the coordinate method or by the trace
 * construction — and the argument is the same for both: the side vectors and their squared
 * lengths, then the facts that decide the name (a proportion of two side vectors, a zero scalar
 * product, two equal squares). The name itself comes from the exact classifier
 * (`classifyPolygon`); this module writes out the facts that classifier used. It imports
 * nothing from the solvers, so both of them can call it.
 */

import { classifyPolygon, polygonKindLabel, polygonName, type PolygonKind } from '../geometry/polygonKind';
import { radToTex, valueInContextTex, vecToTex } from '../math/format';
import { RAD_ONE, RAD_ZERO, radDiv, radNeg, radEq, radAdd, type Rad } from '../math/rad';
import { type V3, vCross, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { abbreviatedLabel, abbreviatedName, dotSubstitutionLines, relationChain, sectionLabels, type PolygonLabel } from './helpers';
import type { SectionResult } from '../geometry/section';
import type { Cue, Pt, SolutionStep } from './types';

export interface SectionKindSolution {
  /** Side comparisons followed by the classification argument. */
  steps: SolutionStep[];
  /** “Section KLMN is an isosceles trapezoid”. */
  answerText: string;
  /** The facts that decide the name; the name itself when nothing but the name is true. */
  answerTex: string;
  cues: Cue[];
}

/** The proportion of two parallel side vectors: `\overrightarrow{MN}=-\tfrac12\,\overrightarrow{KL}`. */
function proportionTex(target: string, source: string, ratio: Rad): string {
  const factor = radEq(ratio, RAD_ONE) ? '' : radEq(ratio, radNeg(RAD_ONE)) ? '-' : `${radToTex(ratio)}\\,`;
  return `\\overrightarrow{${target}}=${factor}\\overrightarrow{${source}}`;
}

export function sectionKindSteps(polygon: readonly V3[], labels: readonly PolygonLabel[]): SectionKindSolution {
  const n = polygon.length;
  const kind: PolygonKind = classifyPolygon(polygon);
  const prev = (c: number): number => (c - 1 + n) % n;
  const corner = (i: number): string => labels[((i % n) + n) % n].tex;
  const sideName = (i: number): string => `${corner(i)}${corner(i + 1)}`;
  const side = (i: number): V3 => vSub(polygon[(((i + 1) % n) + n) % n], polygon[((i % n) + n) % n]);
  const square = (i: number): Rad => vLenSq(side(i));
  const angleName = (c: number): string => `\\angle ${corner(c - 1)}${corner(c)}${corner(c + 1)}`;
  const polygonCue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const corners: Cue[] = polygon.map((at, index) => ({ kind: 'point', at, label: labels[index].display, color: 'result' }));
  const cues = [polygonCue, ...corners];
  const region = abbreviatedLabel(labels.map((label) => label.display));
  const regionTex = abbreviatedName(labels.map((label) => label.tex));

  // A triangle is one comparison. Larger polygons are read by opposing pairs;
  // without opposite sides, compare equal lengths and keep unmatched sides separate.
  const groups: number[][] = [];
  if (n === 3) groups.push([0, 1, 2]);
  else if (n % 2 === 0) {
    for (let i = 0; i < n / 2; i++) groups.push([i, i + n / 2]);
  } else {
    const pending = new Set(polygon.map((_, i) => i));
    for (const i of pending) {
      pending.delete(i);
      const equal = [...pending].find((j) => radEq(square(i), square(j)));
      groups.push(equal === undefined ? [i] : [i, equal]);
      if (equal !== undefined) pending.delete(equal);
    }
  }
  const sideDisplay = (i: number) => `${labels[i].display}${labels[(i + 1) % n].display}`;
  const sides: SolutionStep[] = groups.map((indices, index) => ({
    id: index === 0 ? 'section-sides' : `section-sides-${index + 1}`,
    title:
      n === 3
        ? tr('Стороны сечения')
        : indices.length === 1
          ? tr('Сторона {{0}}', [sideDisplay(indices[0])])
          : tr('Стороны {{0}} и {{1}}', indices.map(sideDisplay)),
    lines: indices.flatMap((i) => [`\\overrightarrow{${sideName(i)}}=${vecToTex(side(i))}`, `${sideName(i)}^2=${radToTex(square(i))}`]),
    note:
      n === 3
        ? tr(
            'Найдём векторы сторон сечения {{0}} и квадраты их длин: по ним проверяются параллельность, равенство и перпендикулярность сторон.',
            [region],
          )
        : tr('Вектор стороны — разность координат её концов; квадрат длины — сумма квадратов компонент. {{0}}', [
            indices.length === 1
              ? tr('Равной ей стороны среди остальных нет.')
              : n % 2 === 0
                ? tr('Сравниваем стороны, расположенные напротив друг друга при обходе сечения.')
                : tr('Полученные квадраты длин равны, значит, равны и стороны.'),
          ]),
    cues:
      n === 3
        ? cues
        : [
            { ...polygonCue, color: 'aux', filled: false },
            ...indices.flatMap((i, pairIndex): Cue[] => [
              { kind: 'segment', from: polygon[i], to: polygon[(i + 1) % n], color: pairIndex === 0 ? 'a' : 'b', label: sideDisplay(i) },
              ...[i, (i + 1) % n].map((vertex) => ({
                kind: 'point' as const,
                at: polygon[vertex],
                label: labels[vertex].display,
                color: 'result' as const,
              })),
            ]),
          ],
  }));

  /** The proportion of the second parallel side to the first: the sides are parallel exactly when it exists. */
  const parallelLine = ([i, j]: [number, number]): string =>
    proportionTex(sideName(j), sideName(i), radDiv(vDot(side(j), side(i)), square(i)) ?? RAD_ONE);
  const perpendicular = (c: number): string[] =>
    dotSubstitutionLines(
      `\\overrightarrow{${sideName(c - 1)}}\\cdot\\overrightarrow{${sideName(c)}}`,
      side(c - 1),
      side(c),
      vDot(side(c - 1), side(c)),
    );
  /** The scalar product of two side vectors by components: `1\\cdot 2+0\\cdot 3+…`. */
  const dotTerms = (u: V3, v: V3): string =>
    [
      [u.x, v.x],
      [u.y, v.y],
      [u.z, v.z],
    ]
      .map(([a, b]) => `${valueInContextTex(a, 'factor')}\\cdot ${valueInContextTex(b, 'factor')}`)
      .join('+');
  const dotName = (c: number): string => `\\overrightarrow{${sideName(c - 1)}}\\cdot\\overrightarrow{${sideName(c)}}`;
  /** The scalar product of the two sides at a corner is not zero: the angle is not right. */
  const notPerpendicular = (c: number): string[] => [...perpendicular(c), `${dotName(c)}\\ne 0`];
  const unequal = (i: number, j: number): string => `${sideName(i)}^2=${radToTex(square(i))}\\ne ${radToTex(square(j))}=${sideName(j)}^2`;
  const equalSquares = (indices: readonly number[]): string =>
    `${indices.map((i) => `${sideName(i)}^2`).join('=')}=${radToTex(square(indices[0]))}`;
  // The product and the verdict are two statements: on one line they overflow a phone column.
  const notParallel = (i: number, j: number): string[] => {
    const product = `\\overrightarrow{${sideName(i)}}\\times\\overrightarrow{${sideName(j)}}`;
    return [`${product}=${vecToTex(vCross(side(i), side(j)))}`, `${product}\\ne\\vec{0}`];
  };
  const parallelText = ([i, j]: [number, number]): string => `${sideName(i)}\\parallel ${sideName(j)}`;

  const lines: string[] = [];
  let answerTex = '';
  let note = '';
  const pair = (indices: readonly number[]): [number, number] => [indices[0], indices[1]];
  const apexOf = ([i, j]: [number, number]): number => (j === i + 1 ? j : 0);

  switch (kind.code) {
    case 'equilateral-triangle':
      lines.push(equalSquares([0, 1, 2]));
      answerTex = `${sideName(0)}=${sideName(1)}=${sideName(2)}`;
      note = tr('Все три стороны равны, значит, треугольник равносторонний.');
      break;
    case 'isosceles-right-triangle': {
      const c = kind.rightAngles[0];
      lines.push(equalSquares([prev(c), c]), ...perpendicular(c));
      answerTex = `${sideName(prev(c))}=${sideName(c)},\\ ${angleName(c)}=90^\\circ`;
      note = tr('Две стороны равны, а угол между ними прямой: треугольник равнобедренный и прямоугольный.');
      break;
    }
    case 'isosceles-triangle': {
      const [i, j] = pair(kind.equalSides[0]);
      const third = [0, 1, 2].find((k) => k !== i && k !== j)!;
      lines.push(equalSquares([i, j]), unequal(i, third));
      answerTex = `${sideName(i)}=${sideName(j)}`;
      note = tr('Две стороны равны, а третья от них отличается: треугольник равнобедренный, {{0}} — его вершина.', [
        corner(apexOf([i, j])),
      ]);
      break;
    }
    case 'right-triangle': {
      const c = kind.rightAngles[0];
      const a = prev(c);
      const hypotenuse = (c + 1) % n;
      lines.push(
        ...perpendicular(c),
        `${sideName(a)}^2+${sideName(c)}^2=${radToTex(square(a))}+${radToTex(square(c))}=${radToTex(radAdd(square(a), square(c)))}=${sideName(hypotenuse)}^2`,
      );
      answerTex = `${angleName(c)}=90^\\circ`;
      note = tr(
        'Скалярное произведение сторон при одной вершине равно нулю, сумма их квадратов равна квадрату третьей стороны: треугольник прямоугольный.',
      );
      break;
    }
    case 'scalene-triangle':
      lines.push(
        `${sideName(0)}^2\\ne ${sideName(1)}^2,\\ ${sideName(1)}^2\\ne ${sideName(2)}^2,\\ ${sideName(0)}^2\\ne ${sideName(2)}^2`,
        ...[0, 1, 2].map((c) => `${dotName(c)}=${radToTex(vDot(side(prev(c)), side(c)))}\\ne 0`),
      );
      answerTex = regionTex;
      note = tr('Никакие две стороны не равны и ни один угол не прямой: треугольник разносторонний.');
      break;
    case 'square':
    case 'rectangle':
    case 'rhombus':
    case 'parallelogram': {
      const first: [number, number] = [0, 2];
      const second: [number, number] = [1, 3];
      lines.push(parallelLine(first), parallelLine(second));
      answerTex = `${parallelText(first)},\\ ${parallelText(second)}`;
      if (kind.code === 'square' || kind.code === 'rhombus') {
        lines.push(equalSquares([0, 1]));
        answerTex += `,\\ ${sideName(0)}=${sideName(1)}`;
      }
      if (kind.code === 'square' || kind.code === 'rectangle') {
        lines.push(...perpendicular(kind.rightAngles[0]));
        answerTex += `,\\ ${angleName(kind.rightAngles[0])}=90^\\circ`;
      }
      // A parallelogram that is none of the rest: its neighbouring sides differ and its angle is not right.
      if (kind.code === 'parallelogram') lines.push(unequal(0, 1), ...notPerpendicular(1));
      note = {
        square: tr('Противоположные стороны параллельны, смежные равны и перпендикулярны: это квадрат.'),
        rectangle: tr('Противоположные стороны параллельны, и один угол прямой: это прямоугольник.'),
        rhombus: tr('Противоположные стороны параллельны, две смежные равны: это ромб.'),
        parallelogram: tr(
          'Обе пары противоположных сторон параллельны, а равенства смежных сторон и прямого угла нет: это параллелограмм.',
        ),
      }[kind.code];
      break;
    }
    case 'isosceles-trapezoid':
    case 'right-trapezoid':
    case 'trapezoid': {
      const bases = kind.parallelSides[0];
      const legs: [number, number] = bases[0] === 0 ? [1, 3] : [0, 2];
      lines.push(parallelLine(bases));
      answerTex = parallelText(bases);
      if (kind.code === 'isosceles-trapezoid') {
        lines.push(equalSquares(legs), ...notParallel(legs[0], legs[1]));
        answerTex += `,\\ ${sideName(legs[0])}=${sideName(legs[1])}`;
        note = tr('Одна пара сторон параллельна (основания), боковые стороны не параллельны и равны: трапеция равнобедренная.');
      } else if (kind.code === 'right-trapezoid') {
        // Consecutive sides of a trapezoid are always one base and one leg.
        const c = kind.rightAngles[0];
        lines.push(...notParallel(legs[0], legs[1]), ...perpendicular(c));
        answerTex += `,\\ ${angleName(c)}=90^\\circ`;
        note = tr('Одна пара сторон параллельна (основания), а боковая сторона перпендикулярна основанию: трапеция прямоугольная.');
      } else {
        // Each leg meets a base at a corner of its own: the angle there is not right for either leg.
        lines.push(
          ...notParallel(legs[0], legs[1]),
          unequal(legs[0], legs[1]),
          ...notPerpendicular(bases[0]),
          ...notPerpendicular(bases[0] + 1),
        );
        answerTex += `,\\ ${sideName(legs[0])}\\nparallel ${sideName(legs[1])}`;
        note = tr('Ровно одна пара сторон параллельна, боковые стороны не равны и не перпендикулярны основанию: это трапеция.');
      }
      break;
    }
    case 'quadrilateral':
      lines.push(...notParallel(0, 2), ...notParallel(1, 3));
      answerTex = regionTex;
      note = tr('Ни одна пара противоположных сторон не параллельна: это произвольный выпуклый четырёхугольник.');
      break;
    case 'regular-polygon': {
      lines.push(
        `${relationChain(
          polygon.map((_, i) => `${sideName(i)}^2`),
          '=',
        )}=${radToTex(square(0))}`,
      );
      answerTex = `${relationChain(
        polygon.map((_, i) => sideName(i)),
        '=',
      )},\\ ${relationChain(
        polygon.map((_, i) => angleName(i)),
        '=',
      )}${((n - 2) * 180) % n === 0 ? `=${((n - 2) * 180) / n}^\\circ` : ''}`;
      note = tr('Все стороны равны и все углы равны: многоугольник правильный.');
      break;
    }
    case 'polygon':
      answerTex = regionTex;
      // Unequal sides if there are any; otherwise the diagonals that a regular polygon would have equal.
      {
        const other = polygon.findIndex((_, i) => !radEq(square(i), square(0)));
        if (other >= 0) lines.push(`${sideName(0)}^2=${radToTex(square(0))}\\ne ${radToTex(square(other))}=${sideName(other)}^2`);
        else {
          const long = (i: number): Rad => vLenSq(vSub(polygon[(i + 2) % n], polygon[i]));
          const differing = polygon.findIndex((_, i) => !radEq(long(i), long(0)));
          lines.push(
            `${relationChain(
              polygon.map((_, i) => `${sideName(i)}^2`),
              '=',
            )}=${radToTex(square(0))}`,
            `${corner(0)}${corner(2)}^2=${radToTex(long(0))}\\ne ${radToTex(long(differing))}=${corner(differing)}${corner(differing + 2)}^2`,
          );
        }
      }
      note = tr('Правильным многоугольником сечение не является (стороны или диагонали через одну не равны): это {{0}}.', [polygonName(n)]);
      {
        // Parallel sides are what the section of a box or a prism inherits from its parallel faces; naming them says more than the list of corners.
        const parallels: [number, number][] = [];
        for (let i = 0; i < n; i++)
          for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            const cross = vCross(side(i), side(j));
            if (radEq(cross.x, RAD_ZERO) && radEq(cross.y, RAD_ZERO) && radEq(cross.z, RAD_ZERO)) parallels.push([i, j]);
          }
        if (parallels.length > 0) {
          lines.push(...parallels.map(parallelLine));
          answerTex = parallels.map(parallelText).join(',\\ ');
          note +=
            ' ' + tr('Параллельны пары сторон: {{0}}.', [parallels.map(([i, j]) => `${sideDisplay(i)} ∥ ${sideDisplay(j)}`).join(', ')]);
        }
      }
      break;
  }

  // Equal sides and equal scalar products of neighbouring side vectors: equal cosines, so equal angles.
  const angles: SolutionStep[] =
    kind.code === 'regular-polygon'
      ? [
          {
            id: 'section-angles',
            title: tr('Углы многоугольника'),
            lines: polygon.map((_, c) => `${dotName(c)}=${dotTerms(side(c - 1), side(c))}=${radToTex(vDot(side(c - 1), side(c)))}`),
            note: tr(
              'Скалярные произведения векторов соседних сторон равны, и длины сторон равны. Значит, равны косинусы углов между соседними сторонами и сами углы.',
            ),
            cues,
          },
        ]
      : [];
  const label = polygonKindLabel(kind);
  const decided: SolutionStep = {
    id: 'section-kind',
    title: tr('Вид сечения'),
    lines,
    note: tr('{{0}} Сечение {{1}} — {{2}}.', [note, region, label]),
    cues,
  };
  return { steps: [...sides, ...angles, decided], answerText: tr('Сечение {{0}} — {{1}}', [region, label]), answerTex, cues };
}

/** The answer of a constructed section, the same for every method: «Сечение ABKL — четырёхугольник». */
export function constructedSection(polygon: readonly V3[], labels: readonly PolygonLabel[]): { answerText: string; answerTex: string } {
  return {
    answerText: tr('Сечение {{0}} — {{1}}', [abbreviatedLabel(labels.map((label) => label.display)), polygonName(polygon.length)]),
    answerTex: abbreviatedName(labels.map((label) => label.tex)),
  };
}

/** «в вершине B» or «по ребру AB»: where a plane that only touches the polyhedron touches it. */
export function contactPlace(
  input: { faces?: readonly (readonly V3[])[]; allPoints?: readonly Pt[] },
  section: Exclude<SectionResult, { kind: 'polygon' }>,
): string {
  const contact = section.kind === 'point' ? [section.point] : section.endpoints;
  const vertices = (input.faces ?? []).flat().filter((point, index, all) => all.findIndex((other) => vEq(point, other)) === index);
  const vertexLabels = sectionLabels(vertices, input.allPoints);
  const names = contact.map((point) => vertexLabels[vertices.findIndex((vertex) => vEq(vertex, point))].display).join('');
  return section.kind === 'point' ? tr('в вершине {{0}}', [names]) : tr('по ребру {{0}}', [names]);
}
