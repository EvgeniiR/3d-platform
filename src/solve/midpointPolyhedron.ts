import { planeFromPoints } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex } from '../math/format';
import { RAD_ONE, radCmp, radEq, radFromRat, radMul, radSign, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vEq, vScale, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { authoredDivision, checkedFigureSource, selectedDefinitionClosure } from './rules/figureSources';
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

  let edge: Rad | null = null;
  if (source?.kind === 'regular-tetrahedron') edge = source.edge;
  else if (source?.kind === 'six-edge-tetrahedron' && source.edges.every((edge) => radEq(edge, source.edges[0]))) edge = source.edges[0];
  return { vertices, divisions, groups, opposite, cuts, all, edge };
}

export function midpointOctahedronProof(
  input: SolveInput,
  points: readonly Pt[],
  faces: readonly (readonly Pt['position'][])[],
): { steps: SolutionStep[]; side: Rad; face: readonly Pt[] } | undefined {
  const hull = tetrahedronEdgeDivisionHull(input, points, faces);
  if (!hull || !hull.edge || !hull.divisions.every(({ share }) => radEq(share, HALF))) return;
  const { vertices, divisions: midpoints, groups, opposite, cuts, edge } = hull;
  const [a, b, c, d] = vertices;
  const commonMidpoint = midpoints.find(({ ends }) => ends.includes(a) && ends.includes(b))?.point;
  if (!commonMidpoint) return;
  const medianPlane = planeFromPoints(commonMidpoint.position, c.position, d.position);
  if (!medianPlane) return;

  const workedCut = cuts[0];
  const oppositeFace = groups[0].cut.map(({ ends }) => (ends[0] === a ? ends[1] : ends[0]));
  const [first, second] = workedCut;
  const [firstEnd, secondEnd] = oppositeFace;
  const originalTriangle = [a, firstEnd, secondEnd];
  const names = (points: readonly Pt[]) => points.map(({ name }) => escapeName(name)).join('');
  const labels = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
  const half = radMul(edge, HALF);
  const drawings = (triangles: readonly (readonly Pt[])[], color: 'aux' | 'result'): Cue[] =>
    triangles.map((triangle) => ({
      kind: 'polygon',
      points: triangle.map(({ position }) => position),
      label: labels(triangle),
      color,
    }));
  const medianOutline = [commonMidpoint, c, d];
  const medianLabel = `(${labels(medianOutline)})`;
  const faceList = (triangles: readonly (readonly Pt[])[]) => triangles.map((triangle) => `\\triangle ${names(triangle)}`).join(',\\; ');
  const midline = [first, second];
  const originalSide = [firstEnd, secondEnd];
  const steps: SolutionStep[] = [
    {
      id: 'midpoint-cuts',
      title: tr('Отсекаем четыре угловых тетраэдра'),
      lines: [`(${names(workedCut)})\\parallel (${names(oppositeFace)})`],
      note: tr(
        'Плоскость через середины трёх рёбер из {{0}} отсекает угловой тетраэдр. Треугольник {{1}} получается из противоположной грани {{2}} гомотетией с центром {{0}} и коэффициентом ½. Повторяем отсечение у остальных трёх вершин.',
        [displayName(a.name), labels(workedCut), labels(oppositeFace)],
      ),
      cues: [...drawings([oppositeFace], 'aux'), ...drawings(cuts, 'result')],
    },
    {
      id: 'hull-faces',
      title: tr('Восемь треугольных граней'),
      lines: [faceList(opposite), faceList(cuts)],
      note: tr(
        'Плоскость {{0}} разделяет {{1}} и {{2}}. Середины рёбер от них к концам {{3}} лежат на стороне соответствующей вершины. Поэтому любые два угловых тетраэдра встречаются лишь в середине общего ребра. В ограничивающих плоскостях остаются четыре срединных треугольника и четыре целых среза. Их вершины — отмеченные середины.',
        [medianLabel, displayName(a.name), displayName(b.name), labels([c, d])],
      ),
      cues: [
        ...drawings(opposite, 'aux'),
        ...drawings(cuts, 'result'),
        {
          kind: 'plane',
          plane: medianPlane,
          outline: medianOutline.map(({ position }) => position),
          label: medianLabel,
          color: 'aux',
        },
      ],
    },
    {
      id: 'kind-facts',
      title: tr('Равные рёбра октаэдра'),
      lines: [
        `${names(midline)}\\parallel ${names(originalSide)}`,
        `${names(midline)}=\\tfrac12 ${names(originalSide)}=\\tfrac12\\cdot ${radToTex(edge)}=${radToTex(half)}`,
      ],
      note: tr(
        'Отрезок {{0}} — средняя линия треугольника {{1}}. Так каждое ребро нового тела равно половине ребра тетраэдра. В каждой вершине сходятся четыре равносторонние грани, две срединные и два среза. Значит, это правильный октаэдр.',
        [labels(midline), labels(originalTriangle)],
      ),
      cues: [
        ...drawings([originalTriangle], 'aux'),
        { kind: 'segment', from: firstEnd.position, to: secondEnd.position, label: labels(originalSide), color: 'aux' },
        {
          kind: 'segment',
          from: first.position,
          to: second.position,
          label: labels(midline),
          color: 'result',
        },
      ],
    },
  ];
  return { steps, side: half, face: workedCut };
}
