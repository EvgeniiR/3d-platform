/** Signed determinant witnesses for the eight triangular facets of a six-point hull. */
import { tr } from '../i18n/messages';
import { radToTex } from '../math/format';
import { radNeg, radSign } from '../math/rad';
import { vSub, vTriple, type V3 } from '../math/vec3';
import { abbreviatedLabel, abbreviatedName, approximateWidth, type PolygonLabel } from './helpers';
import type { Cue, SolutionStep } from './types';

export function octahedronFacetStep(
  vertices: readonly V3[],
  faces: readonly number[][],
  labels: readonly PolygonLabel[],
  coordinates: readonly V3[],
): SolutionStep | undefined {
  if (vertices.length !== 6 || coordinates.length !== 6 || faces.length !== 8 || faces.some((face) => face.length !== 3)) return;
  const keys = new Set(faces.map((face) => [...face].sort().join(',')));
  if (keys.size !== 8 || new Set(faces.flat()).size !== 6) return;

  const rows = faces.map(([a, b, c]) => {
    const nonmembers = coordinates.map((_, index) => index).filter((index) => index !== a && index !== b && index !== c);
    const u = vSub(coordinates[b], coordinates[a]);
    const v = vSub(coordinates[c], coordinates[a]);
    const values = nonmembers.map((index) => vTriple(u, v, vSub(coordinates[index], coordinates[a])));
    const sign = radSign(values[0]);
    if (sign === 0 || !values.every((value) => radSign(value) === sign)) return;
    // Orient the triple so that points outside the plane have negative determinant.
    const corners = sign < 0 ? [a, b, c] : [a, c, b];
    return { corners, nonmembers, values: sign < 0 ? values : values.map(radNeg) };
  });
  if (!rows.every((row) => row !== undefined)) return;

  const faceTex = (face: readonly number[]) => abbreviatedName(face.map((index) => labels[index].tex));
  const exactCells = rows.map(({ values }) => values.map((value) => radToTex(value).replace('\\dfrac', '\\tfrac')));
  const showValues = exactCells.every((cells) => cells.every((cell) => approximateWidth(cell.replace('\\tfrac', '\\dfrac')) <= 6));
  const table = rows.map(({ corners, nonmembers }, index) => {
    const cells = showValues ? exactCells[index] : ['-', '-', '-'];
    const points = nonmembers.map((point) => labels[point].tex).join(',\\ ');
    return `${faceTex(corners)} & ${points} & ${cells.join(',\\ ')} `;
  });
  return {
    id: 'hull-faces',
    title: tr('Восемь опорных треугольников'),
    lines: [
      '\\Delta(p,q,r;x)=\\det(q-p,r-p,x-p)',
      String.raw`\begin{array}{c|c|c}p,q,r & x & ${showValues ? '\\Delta(p,q,r;x)' : '\\operatorname{sgn}\\Delta(p,q,r;x)'} \\ ${table.join('\\\\')}\end{array}`,
      'V-E+F=2,\\quad 3F\\le 2E',
      'F\\le 2V-4\\le 8',
    ],
    note: tr(
      'Ненулевые определители показывают, что первая тройка каждой строки задаёт треугольник. Одинаковые знаки помещают остальные точки по одну сторону его плоскости. Поэтому все восемь треугольников — грани. У грани хотя бы три ребра, у ребра две грани. По формуле Эйлера шесть точек дают не больше восьми граней.',
    ),
    cues: [
      ...vertices.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'aux' })),
      ...rows.map(({ corners }, index): Cue => ({
        kind: 'polygon',
        points: corners.map((corner) => vertices[corner]),
        label: abbreviatedLabel(corners.map((corner) => labels[corner].display)),
        color: index === 0 ? 'a' : 'aux',
      })),
    ],
  };
}
