/** A compact Cartesian frame for six authored edge divisions of a regular tetrahedron. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { radEq, radMul, radMulRat, radSquare } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vAdd, vLenSq, vScale, vSub, type V3 } from '../math/vec3';
import { tetrahedronEdgeDivisionHull } from './midpointPolyhedron';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

export interface TetrahedronDivisionKindCoordinates {
  positions: V3[];
  steps: SolutionStep[];
}

export function tetrahedronDivisionKindCoordinates(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly V3[][],
): TetrahedronDivisionKindCoordinates | undefined {
  const hull = tetrahedronEdgeDivisionHull(input, points, faces);
  if (!hull?.edge) return;

  const { vertices, divisions, edge } = hull;
  const frame = [v3int(0, 0, 0), v3int(1, 1, 0), v3int(1, 0, 1), v3int(0, 1, 1)];
  const positions = divisions.map(({ ends: [a, b], share }) => {
    const from = frame[vertices.indexOf(a)];
    const to = frame[vertices.indexOf(b)];
    return vAdd(from, vScale(vSub(to, from), share));
  });
  const unitSq = radMulRat(radSquare(edge), rat(1n, 2n));
  // Verify the correspondence with the measured hull in the same point order.
  if (
    !points.every((a, i) =>
      points
        .slice(i + 1)
        .every((b, j) => radEq(vLenSq(vSub(b.position, a.position)), radMul(unitSq, vLenSq(vSub(positions[i + 1 + j], positions[i]))))),
    )
  )
    return;

  const name = (point: Pt) => escapeName(point.name);
  const cue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
  return {
    positions,
    steps: [
      {
        id: 'tetrahedron-division-frame',
        title: tr('Прямоугольные координаты тетраэдра'),
        lines: [
          ...vertices.map((point, index) => `${name(point)}=${vecToTex(frame[index])}`),
          `u^2=\\frac{${name(vertices[0])}${name(vertices[1])}^2}{2}=${radToTex(unitSq)}`,
        ],
        note: tr(
          'Любые две из этих вершин различаются на единицу по двум координатам. Получаем правильный тетраэдр с ребром √2 в координатных единицах. Возьмём единицу u так, чтобы ребро имело заданную длину.',
        ),
        cues: vertices.map(cue),
      },
      {
        id: 'tetrahedron-division-coordinates',
        title: tr('Координаты точек на рёбрах тетраэдра'),
        lines: divisions.map(
          ({ point, ends: [a, b], share }, index) =>
            `${name(point)}=${name(a)}+${radToTex(share)}(${name(b)}-${name(a)})=${vecToTex(positions[index])}`,
        ),
        note: tr(
          'К координатам начала каждого ребра прибавляем долю вектора ребра. При отношении m : n эта доля равна m/(m+n), а для середины она равна ½.',
        ),
        cues: points.map(cue),
      },
    ],
  };
}
