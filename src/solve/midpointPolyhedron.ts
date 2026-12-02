import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex } from '../math/format';
import { radDiv, radFromInt } from '../math/rad';
import { vEq, vMid } from '../math/vec3';
import { checkedFigureSource } from './rules/figureSources';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

export function midpointOctahedronSteps(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly (readonly Pt['position'][])[],
): SolutionStep[] | undefined {
  if (!input.scene || points.length !== 6 || faces.length !== 8) return;
  const source = checkedFigureSource(input.scene);
  if (source?.kind !== 'regular-tetrahedron') return;
  const vertices = source.vertices.map((id) => input.allPoints?.find((point) => point.id === id));
  if (!vertices.every((point): point is Pt => !!point)) return;

  const midpoints = points.flatMap((point) => {
    const definition = input.scene?.points.find(({ id }) => id === point.id)?.def;
    if (definition?.kind !== 'midpoint') return [];
    const a = vertices.find(({ id }) => id === definition.a);
    const b = vertices.find(({ id }) => id === definition.b);
    return a && b && a !== b && vEq(point.position, vMid(a.position, b.position)) ? [{ point, ends: [a, b] as const }] : [];
  });
  if (midpoints.length !== 6) return;
  const groups = vertices.map((vertex) => {
    const cut = midpoints.filter(({ ends }) => ends.includes(vertex));
    return {
      opposite: midpoints.filter(({ ends }) => !ends.includes(vertex)).map(({ point }) => point),
      cut,
    };
  });
  const opposite = groups.map((group) => group.opposite);
  const cuts = groups.map((group) => group.cut.map(({ point }) => point));
  const matches = (triangle: readonly Pt[]) =>
    triangle.length === 3 &&
    faces.some((face) => face.length === 3 && triangle.every(({ position }) => face.some((corner) => vEq(corner, position))));
  if (![...opposite, ...cuts].every(matches)) return;

  // The triangle through midpoints incident to the first tetrahedron vertex supplies one worked edge.
  const [vertex] = vertices;
  const [firstMidpoint, secondMidpoint] = groups[0].cut;
  const { point: first, ends: firstEnds } = firstMidpoint;
  const { point: second, ends: secondEnds } = secondMidpoint;
  const a = firstEnds[0] === vertex ? firstEnds[1] : firstEnds[0];
  const b = secondEnds[0] === vertex ? secondEnds[1] : secondEnds[0];
  const name = (point: Pt) => escapeName(point.name);
  const half = radDiv(source.edge, radFromInt(2))!;
  const all = [...opposite, ...cuts];
  const drawings = (triangles: readonly (readonly Pt[])[], color: 'aux' | 'result'): Cue[] =>
    triangles.map((triangle) => ({ kind: 'polygon', points: triangle.map(({ position }) => position), color }));
  const oppositePairs = midpoints.flatMap(({ point, ends }, at) =>
    midpoints
      .slice(at + 1)
      .filter((other) => other.ends.every((end) => !ends.includes(end)))
      .map((other) => [point, other.point]),
  );
  const pairCenters = oppositePairs.map(([a, b]) => `\\frac{${name(a)}+${name(b)}}2`);
  const triangleName = (triangle: readonly Pt[]) => triangle.map(name).join('');
  const cutDisplay = cuts[0].map(({ name }) => displayName(name)).join('');
  const outsideCut = displayName(opposite[0][0].name);
  const pointCues = points.map(({ position, name }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'aux' }));
  const vector = (p: Pt, q: Pt) => `\\overrightarrow{${name(p)}${name(q)}}`;
  return [
    {
      id: 'midpoint-coordinates',
      title: tr('Координаты середин рёбер'),
      lines: [
        `\\sum_{V}\\lambda_V=1,\\quad V\\in\\{${vertices.map(name).join(',')}\\}`,
        `${name(first)}=\\tfrac12${name(vertex)}+\\tfrac12${name(a)}`,
      ],
      note: tr(
        'Запишем положение каждой точки как взвешенную сумму вершин тетраэдра с суммой коэффициентов 1. Эти коэффициенты однозначны, поскольку вершины не лежат в одной плоскости. У середины ребра коэффициенты при его концах равны ½, остальные равны 0.',
      ),
      cues: pointCues,
    },
    {
      id: 'hull-faces',
      title: tr('Опорные плоскости и грани'),
      lines: [
        `\\begin{array}{c|cc}
           V & \\lambda_V=0 & \\lambda_V=\\tfrac12 \\\\
           ${vertices.map((point, at) => `${name(point)} & ${triangleName(opposite[at])} & ${triangleName(cuts[at])}`).join(' \\\\ ')}
           \\end{array}`,
      ],
      note: tr(
        'При каждой вершине V коэффициент λᵥ равен 0 у трёх середин и ½ у остальных. Эти два значения задают параллельные плоскости. В каждой ровно три середины, а все остальные лежат с одной стороны. Поэтому все восемь треугольников в таблице — грани.',
      ),
      cues: [...drawings(opposite, 'aux'), ...drawings(cuts, 'result')],
    },
    {
      id: 'midpoint-opposite-pairs',
      title: tr('Почему других граней нет'),
      lines: [pairCenters.join('='), `${pairCenters[0]}=\\frac{${vertices.map(name).join('+')}}4`],
      note: tr(
        'Опорная плоскость через общий центр пар должна содержать обе точки каждой пары, иначе они окажутся по разные стороны. Но плоскость через {{0}} не содержит {{1}}, поэтому все шесть точек не лежат в одной плоскости. Грань берёт по точке из каждой пары, всего 2³ = 8 граней.',
        [cutDisplay, outsideCut],
      ),
      cues: oppositePairs.map(([p, q]): Cue => ({ kind: 'segment', from: p.position, to: q.position, color: 'aux' })),
    },
    {
      id: 'kind-facts',
      title: tr('Равные рёбра октаэдра'),
      lines: [
        `${vector(first, second)}=\\tfrac12(${vector(vertex, b)}-${vector(vertex, a)})=\\tfrac12${vector(a, b)}`,
        `${name(first)}${name(second)}=\\tfrac12\\cdot ${radToTex(source.edge)}=${radToTex(half)}`,
      ],
      note: tr(
        'У каждой вершины четыре соседа из двух других пар. У любого ребра многогранника концы — середины рёбер тетраэдра с общей вершиной, как в вычислении выше. Все рёбра равны половине ребра тетраэдра, поэтому восемь граней равносторонние и октаэдр правильный.',
      ),
      cues: [...drawings(all, 'result'), { kind: 'vector', from: a.position, to: b.position, color: 'aux' }],
    },
  ];
}
