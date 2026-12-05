import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, valueInContextTex, vecToTex } from '../math/format';
import { RAD_ONE, radEq, radFromRat, radMul, radMulRat, radSqrtRat, radSquare, radAdd, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vLenSq, vMid, vSub } from '../math/vec3';
import type { PolyhedronMeasures } from '../model/polyhedronMeasures';
import { affinePointCoordinateRow, coordinateSteps } from './constructedPoints';
import { sumOfPieces, vectorTex } from './helpers';
import { tetrahedronEdgeDivisionHull } from './midpointPolyhedron';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const HALF = radFromRat(rat(1n, 2n));
const name = (p: Pt) => escapeName(p.name);
const label = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const tex = (points: readonly Pt[]) => points.map(name).join('');
const fill = (points: readonly Pt[], color: 'a' | 'b' | 'aux'): Cue => ({
  kind: 'polygon',
  points: points.map(({ position }) => position),
  label: label(points),
  color,
});
const arrow = (p: Pt, q: Pt): Cue => ({
  kind: 'vector',
  from: p.position,
  to: q.position,
  color: 'aux',
  label: label([p, q]),
});
const areaName = (points: readonly Pt[]) => `S_{${tex(points)}}`;
const triangleAreaSq = ([a, b, c]: readonly Pt[]) =>
  radMulRat(vLenSq(vCross(vSub(b.position, a.position), vSub(c.position, a.position))), rat(1n, 4n));

type Hull = NonNullable<ReturnType<typeof tetrahedronEdgeDivisionHull>>;

/** One changed middle point of a regular tetrahedron changes only two of the eight face areas. */
function singleChangedMidpoint(hull: Hull): SolutionStep[] | null {
  const { edge, divisions, all, vertices } = hull;
  const differences = divisions.filter(({ share }) => !radEq(share, HALF));
  if (!edge || differences.length !== 1) return null;
  const [
    {
      point: k,
      ends: [a, b],
      share,
    },
  ] = differences;
  const [c, d] = vertices.filter((p) => p !== a && p !== b);
  const midpoint = (a: Pt, b: Pt) => divisions.find(({ ends }) => ends.includes(a) && ends.includes(b))!.point;
  const ac = midpoint(a, c);
  const ad = midpoint(a, d);
  const bc = midpoint(b, c);
  const bd = midpoint(b, d);
  const near = [k, ac, ad];
  const far = [k, bc, bd];
  const other = all.filter((face) => !(face.every((p) => near.includes(p)) || face.every((p) => far.includes(p))));
  const equalArea = radMulRat(radMul(radSquare(edge), radSqrtRat(rat(3n))), rat(1n, 16n));
  if (!other.every((face) => radEq(triangleAreaSq(face), radSquare(equalArea)))) return null;
  const width = radMul(edge, HALF);
  const altitudeSq = (distance: typeof share) => {
    const fromQuarter = radSub(distance, radFromRat(rat(1n, 4n)));
    return radMul(radSquare(edge), radAdd(radSquare(fromQuarter), radFromRat(rat(1n, 8n))));
  };
  const nearHeightSq = altitudeSq(share);
  const farHeightSq = altitudeSq(radSub(RAD_ONE, share));
  const nearArea = rootValue(radMulRat(radMul(radSquare(width), nearHeightSq), rat(1n, 4n)));
  const farArea = rootValue(radMulRat(radMul(radSquare(width), farHeightSq), rat(1n, 4n)));
  if (!radEq(nearArea.underRoot, triangleAreaSq(near)) || !radEq(farArea.underRoot, triangleAreaSq(far))) return null;
  return [
    {
      id: 'polyhedron-division-equal-faces',
      title: tr('Шесть граней равной площади'),
      lines: [
        `${tex([ac, bc])}\\parallel ${tex([ad, bd])}\\parallel ${tex([a, b])}`,
        `S_0=\\frac{\\sqrt3}{4}\\left(\\frac{${radToTex(edge)}}2\\right)^2=${radToTex(equalArea)}`,
      ],
      note: tr(
        'Четыре грани состоят из середин рёбер и имеют сторону, равную половине ребра тетраэдра. Две другие имеют основания, параллельные {{0}}. Их высоты не меняются при движении {{1}} вдоль {{0}}, поэтому площади остаются такими же, как при положении в середине.',
        [label([a, b]), displayName(k.name)],
      ),
      cues: [...other.map((face) => fill(face, 'a')), arrow(a, b), arrow(ac, bc), arrow(ad, bd)],
    },
    {
      id: 'polyhedron-division-face-heights',
      title: tr('Высоты двух оставшихся граней'),
      lines: [
        `t=\\frac{${tex([a, k])}}{${tex([a, b])}}=${radToTex(share)},\\quad e=${tex([a, b])}=${radToTex(edge)}`,
        `\\vec h_1=\\tfrac14\\bigl(${vectorTex(a, c)}+${vectorTex(a, d)}\\bigr)-t${vectorTex(a, b)}`,
        `${vectorTex(a, b)}\\cdot${vectorTex(c, d)}=0,\\quad(${vectorTex(a, c)}+${vectorTex(a, d)})\\cdot${vectorTex(c, d)}=0`,
        `\\left|\\vec h_1\\right|^2=e^2\\bigl(\\tfrac{3}{16}-\\tfrac t2+t^2\\bigr)=e^2\\bigl((t-\\tfrac14)^2+\\tfrac18\\bigr)`,
        `h_1^2=${radToTex(nearHeightSq)},\\qquad h_2^2=${radToTex(farHeightSq)}`,
      ],
      note: tr(
        'Основание параллельно {{0}}. Скалярное произведение вектора к его середине с направлением {{0}} равно нулю. Для вычислений используем равные рёбра e и углы 60° между рёбрами из одной вершины. Для второй высоты меняем концы {{1}} местами и заменяем t на 1 − t.',
        [label([c, d]), label([a, b])],
      ),
      cues: [
        fill(near, 'a'),
        fill(far, 'b'),
        arrow(a, c),
        arrow(a, d),
        arrow(a, b),
        { kind: 'segment', from: k.position, to: vMid(ac.position, ad.position), color: 'a', label: 'h₁' },
        { kind: 'segment', from: k.position, to: vMid(bc.position, bd.position), color: 'b', label: 'h₂' },
      ],
    },
    {
      id: 'polyhedron-division-face-areas',
      title: tr('Площади двух оставшихся граней'),
      lines: [
        `${areaName(near)}=\\frac12\\cdot${valueInContextTex(width, 'factor')}\\cdot\\sqrt{${radToTex(nearHeightSq)}}=${nearArea.tex}`,
        `${areaName(far)}=\\frac12\\cdot${valueInContextTex(width, 'factor')}\\cdot\\sqrt{${radToTex(farHeightSq)}}=${farArea.tex}`,
      ],
      note: tr(
        'В обеих гранях основание соединяет середины рёбер исходного тетраэдра, поэтому равно половине его ребра. Умножаем основание на свою высоту и делим на два.',
      ),
      cues: [fill(near, 'a'), fill(far, 'b'), arrow(ac, ad), arrow(bc, bd)],
    },
  ];
}

/** Supporting faces from edge divisions, with one cross product per facet where necessary. */
export function coordinateTetrahedronDivisionSurface(
  input: SolveInput,
  points: readonly Pt[],
  measures: PolyhedronMeasures,
): SolutionStep[] | null {
  const hull = tetrahedronEdgeDivisionHull(
    input,
    points,
    measures.faces.map(({ polygon }) => polygon),
  );
  if (!hull || hull.divisions.every(({ share }) => radEq(share, HALF))) return null;
  const { vertices, divisions, opposite, cuts, all } = hull;
  const steps: SolutionStep[] = [
    {
      id: 'polyhedron-tetrahedron-division-faces',
      title: tr('Восемь граней многогранника'),
      lines: [
        `\\begin{array}{c|cc}V & \\lambda_V=0 & \\text{${tr('Срез у вершины')}}\\\\` +
          vertices.map((point, i) => `${name(point)}&${tex(opposite[i])}&${tex(cuts[i])}`).join('\\\\') +
          '\\end{array}',
        '3F\\leq 2E,\\qquad 6-E+F=2\\quad\\Longrightarrow\\quad F\\leq8',
      ],
      note: tr(
        'Коэффициент при вершине V равен нулю на противоположной грани. Три точки на рёбрах из V отсекают малый тетраэдр, а остальные лежат за срезом. Так получаем восемь треугольных граней. По формуле Эйлера других граней нет.',
      ),
      cues: [...opposite.map((face) => fill(face, 'a')), ...cuts.map((face) => fill(face, 'b'))],
    },
  ];
  const compact = singleChangedMidpoint(hull);
  if (compact) steps.push(...compact);
  else {
    steps.push(...coordinateSteps(input, vertices));
    for (let index = 0; index < divisions.length; index += 3) {
      const batch = divisions.slice(index, index + 3);
      steps.push({
        id: `polyhedron-tetrahedron-edge-divisions-${index / 3 + 1}`,
        title: tr('Координаты точек на рёбрах'),
        lines: batch.map(({ point, ends: [a, b], share }) => affinePointCoordinateRow(point, a, b, share)),
        note: tr('К координатам первого конца ребра прибавляем вектор вдоль ребра, умноженный на долю отрезка до выбранной точки.'),
        cues: batch.map(({ point }): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
      });
    }
    for (let index = 0; index < all.length; index += 3) {
      const batch = all.slice(index, index + 3);
      steps.push({
        id: `polyhedron-tetrahedron-division-areas-${index / 3 + 1}`,
        title: tr('Площади треугольных граней'),
        lines: batch.flatMap((face) => {
          const [a, b, c] = face;
          const vector = `\\vec n_{${tex(face)}}`;
          const cross = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
          const area = rootValue(triangleAreaSq(face));
          return [
            `${vector}=${vectorTex(a, b)}\\times${vectorTex(a, c)}=${vecToTex(cross)}`,
            `${areaName(face)}=\\frac12\\sqrt{${radToTex(vLenSq(cross))}}=${area.tex}`,
          ];
        }),
        note: tr('Площадь каждой треугольной грани равна половине длины векторного произведения двух её сторон.'),
        cues: batch.flatMap((face, i) => [fill(face, i % 2 === 0 ? 'a' : 'b'), arrow(face[0], face[1]), arrow(face[0], face[2])]),
      });
    }
  }
  steps.push({
    id: 'polyhedron-surface',
    title: tr('Площадь полной поверхности'),
    lines: sumOfPieces(
      'S',
      measures.faces.map(({ area }) => area),
      measures.surface.tex,
    ),
    note: tr('Площадь полной поверхности многогранника равна сумме площадей его граней. Приводим подобные слагаемые.'),
    cues: all.map((face) => fill(face, 'a')),
  });
  return steps;
}
