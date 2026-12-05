import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, radCmp, radEq, radFromRat, radMul, radSign, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vCentroid, vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { authoredDivision, checkedFigureSource, selectedDefinitionClosure } from './rules/figureSources';
import { freshPointName } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const HALF = radFromRat(rat(1n, 2n));

interface EdgeDivision {
  point: Pt;
  ends: readonly [Pt, Pt];
  share: Rad;
}

/** Six interior divisions on the six distinct edges of a named tetrahedron. */
export function tetrahedronEdgeDivisionHull(input: SolveInput, points: readonly Pt[], faces: readonly (readonly Pt['position'][])[]) {
  const { scene } = input;
  if (!scene || points.length !== 6 || faces.length !== 8) return;
  const source = checkedFigureSource(scene);
  const ids =
    source?.kind === 'regular-tetrahedron' || source?.kind === 'six-edge-tetrahedron'
      ? source.vertices
      : source?.kind === 'general-pyramid' && source.base.kind === 'triangle'
        ? [...source.base.cycle, source.apex]
        : null;
  const closure = selectedDefinitionClosure(
    scene,
    points.map(({ id }) => id),
  );
  if (!ids || !closure) return;
  const resolved = resolveScene(scene);
  const vertices = ids.map((id) => input.allPoints?.find((point) => point.id === id));
  if (
    !vertices.every((point): point is Pt => {
      const position = point && resolved.byId.get(point.id)?.position;
      return !!point && !!position && vEq(point.position, position);
    })
  )
    return;

  const divisions = points.flatMap((point): EdgeDivision[] => {
    const division = authoredDivision(scene, closure, point.id);
    const position = resolved.byId.get(point.id)?.position;
    if (!division || radSign(division.t) <= 0 || radCmp(division.t, RAD_ONE) >= 0 || !position || !vEq(position, point.position)) return [];
    const a = vertices.find(({ id }) => id === division.a);
    const b = vertices.find(({ id }) => id === division.b);
    return a && b && a !== b && vEq(point.position, vAdd(a.position, vScale(vSub(b.position, a.position), division.t)))
      ? [{ point, ends: [a, b], share: division.t }]
      : [];
  });
  if (divisions.length !== 6 || new Set(divisions.map(({ ends }) => JSON.stringify(ends.map(({ id }) => id).sort()))).size !== 6) return;

  const groups = vertices.map((vertex) => ({
    opposite: divisions.filter(({ ends }) => !ends.includes(vertex)).map(({ point }) => point),
    cut: divisions.filter(({ ends }) => ends.includes(vertex)),
  }));
  const opposite = groups.map((group) => group.opposite);
  const cuts = groups.map((group) => group.cut.map(({ point }) => point));
  const all = [...opposite, ...cuts];
  if (
    !all.every(
      (triangle) =>
        triangle.length === 3 &&
        faces.filter((face) => face.length === 3 && triangle.every(({ position }) => face.some((corner) => vEq(corner, position))))
          .length === 1,
    )
  )
    return;

  return { vertices, divisions, groups, opposite, cuts, all, edge: source?.kind === 'regular-tetrahedron' ? source.edge : null };
}

export function midpointOctahedronProof(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly (readonly Pt['position'][])[],
): { steps: SolutionStep[]; side: Rad; face: readonly Pt[] } | undefined {
  const hull = tetrahedronEdgeDivisionHull(input, points, faces);
  if (!hull || !hull.edge || !hull.divisions.every(({ share }) => radEq(share, HALF))) return;
  const { vertices, divisions: midpoints, groups, opposite, cuts, all, edge } = hull;

  // The triangle through midpoints incident to the first tetrahedron vertex supplies one worked edge.
  const [vertex] = vertices;
  const [firstMidpoint, secondMidpoint] = groups[0].cut;
  const { point: first, ends: firstEnds } = firstMidpoint;
  const { point: second, ends: secondEnds } = secondMidpoint;
  const a = firstEnds[0] === vertex ? firstEnds[1] : firstEnds[0];
  const b = secondEnds[0] === vertex ? secondEnds[1] : secondEnds[0];
  const name = (point: Pt) => escapeName(point.name);
  const half = radMul(edge, HALF);
  const drawings = (triangles: readonly (readonly Pt[])[], color: 'aux' | 'result'): Cue[] =>
    triangles.map((triangle) => ({
      kind: 'polygon',
      points: triangle.map(({ position }) => position),
      label: triangle.map(({ name }) => displayName(name)).join(''),
      color,
    }));
  const oppositePairs = midpoints.flatMap(({ point, ends }, at) =>
    midpoints
      .slice(at + 1)
      .filter((other) => other.ends.every((end) => !ends.includes(end)))
      .map((other) => [point, other.point]),
  );
  const centre = vCentroid(vertices.map(({ position }) => position));
  const existingCentre = (input.allPoints ?? points).find(({ position }) => vEq(position, centre));
  const centreName = existingCentre?.name ?? freshPointName(input.allPoints ?? points, ['O', 'T']);
  const pairCenters = oppositePairs.map(([a, b]) => `\\frac{${name(a)}+${name(b)}}2`);
  const triangleName = (triangle: readonly Pt[]) => triangle.map(name).join('');
  const cutDisplay = cuts[0].map(({ name }) => displayName(name)).join('');
  const outsideCut = displayName(opposite[0][0].name);
  const pointCues = points.map(({ position, name }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'aux' }));
  const vector = (p: Pt, q: Pt) => `\\overrightarrow{${name(p)}${name(q)}}`;
  const steps: SolutionStep[] = [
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
        'При каждой вершине V коэффициент λᵥ равен 0 у трёх середин и ½ у остальных. Эти два значения задают параллельные плоскости. Каждая тройка — образ невырожденной грани тетраэдра при гомотетии с коэффициентом ±½. Остальные точки лежат строго с одной стороны, поэтому все восемь треугольников — грани.',
      ),
      cues: [...drawings(opposite, 'aux'), ...drawings(cuts, 'result')],
    },
    {
      id: 'midpoint-opposite-pairs',
      title: tr('Почему других граней нет'),
      lines: [pairCenters.join('='), `${pairCenters[0]}=\\frac{${vertices.map(name).join('+')}}4`],
      note: tr(
        'Плоскость через оба конца пары содержит общую середину. Если она опорная, то содержит обе точки каждой другой пары, иначе они по разные стороны. Но плоскость через {{0}} не содержит {{1}}. Грань берёт не более одной точки из пары, а нужны хотя бы три вершины. Значит, по одной из каждой пары, всего 2³ = 8 граней.',
        [cutDisplay, outsideCut],
      ),
      ...(!existingCentre ? { defines: centreName } : {}),
      cues: [
        ...oppositePairs.map(([p, q]): Cue => ({
          kind: 'segment',
          from: p.position,
          to: q.position,
          label: displayName(p.name) + displayName(q.name),
          color: 'aux',
        })),
        { kind: 'point', at: centre, label: displayName(centreName), color: 'result' },
      ],
    },
    {
      id: 'kind-facts',
      title: tr('Равные рёбра октаэдра'),
      lines: [
        `${vector(first, second)}=\\tfrac12(${vector(vertex, b)}-${vector(vertex, a)})=\\tfrac12${vector(a, b)}`,
        `${name(first)}${name(second)}=\\tfrac12\\cdot ${radToTex(edge)}=${radToTex(half)}`,
      ],
      note: tr(
        'У каждой вершины четыре соседа из двух других пар. У любого ребра многогранника концы — середины рёбер тетраэдра с общей вершиной, как в вычислении выше. Все рёбра равны половине ребра тетраэдра, поэтому восемь граней равносторонние и октаэдр правильный.',
      ),
      cues: [
        ...drawings(all, 'result'),
        { kind: 'vector', from: a.position, to: b.position, label: displayName(a.name) + displayName(b.name), color: 'aux' },
        {
          kind: 'vector',
          from: first.position,
          to: second.position,
          label: displayName(first.name) + displayName(second.name),
          color: 'result',
        },
      ],
    },
  ];
  return { steps, side: half, face: cuts[0] };
}
