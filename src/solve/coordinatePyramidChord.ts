import { planeFromPoints, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { displayName, escapeName, planeEquationTex, simplifyDirection, toSmallestIntegers, vecToTex } from '../math/format';
import { radIsZero, radNeg, radSign } from '../math/rad';
import { beyondEdge, vCross, vDot, vEq, vSub, type V3 } from '../math/vec3';
import { coordinateSteps } from './constructedPoints';
import { coordinateSymbols } from './dimensions';
import type { PolygonLabel } from './helpers';
import { sectionCoordinatePoints } from './sectionCoordinates';
import type { Cue, GivenPlane, Pt, SolutionStep, SolveInput } from './types';

function planeValue(plane: Plane, point: V3) {
  return vDot(plane.normal, vSub(point, plane.point));
}

/** An edge through one endpoint, with the other endpoint strictly on its inner side. */
function chordEndEdge(base: readonly Pt[], normal: V3, end: V3, other: V3): [Pt, Pt] | null {
  for (const [i, a] of base.entries()) {
    const b = base[(i + 1) % base.length];
    const edge = { from: a.position, to: b.position };
    const wall = {
      point: edge.from,
      normal: vCross(normal, vSub(edge.to, edge.from)),
    };
    if (!radIsZero(planeValue(wall, end)) || beyondEdge(edge, end)) continue;
    const side = radSign(planeValue(wall, other));
    if (side && base.every(({ position }) => side * radSign(planeValue(wall, position)) >= 0)) return [a, b];
  }
  return null;
}

/** A plane through the apex and the endpoints of a full base chord cuts the pyramid in a triangle. */
export function coordinatePyramidChordSteps(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | null {
  if (
    given.form !== 'points' ||
    given.through.length !== 3 ||
    polygon.length !== 3 ||
    !given.through.every(({ name, position }) =>
      polygon.some((corner, i) => vEq(corner, position) && labels[i].display === displayName(name)),
    )
  )
    return null;
  const vertices = sectionCoordinatePoints(input);
  for (const face of input.faces ?? []) {
    if (face.length !== vertices.length - 1) continue;
    const base = face.map((corner) => vertices.find(({ position }) => vEq(corner, position))!);
    const basePlane = planeFromPoints(face[0], face[1], face[2]);
    if (!basePlane || face.some((corner) => !radIsZero(planeValue(basePlane, corner)))) continue;
    const offBase = vertices.filter(({ position }) => !radIsZero(planeValue(basePlane, position)));
    if (offBase.length !== 1) continue;
    const apex = given.through.find(({ position }) => vEq(position, offBase[0].position));
    if (!apex || given.through.some(({ position }) => !radIsZero(planeValue(given.plane, position)))) continue;
    const [m, n] = given.through.filter((point) => point !== apex);
    if (!radIsZero(planeValue(basePlane, m.position)) || !radIsZero(planeValue(basePlane, n.position))) continue;
    const firstEdge = chordEndEdge(base, basePlane.normal, m.position, n.position);
    const lastEdge = chordEndEdge(base, basePlane.normal, n.position, m.position);
    if (!firstEdge || !lastEdge) continue;

    const apexTex = escapeName(apex.name);
    const chord = escapeName(m.name) + escapeName(n.name);
    const normal = simplifyDirection(basePlane.normal).vector;
    const coefficients = toSmallestIntegers([normal.x, normal.y, normal.z, radNeg(vDot(normal, basePlane.point))]);
    const variables = coordinateSymbols(input.scale);
    const baseEquation = coefficients
      ? [`\\beta:\\quad ${planeEquationTex(coefficients[0], coefficients[1], coefficients[2], coefficients[3], variables)}`]
      : [`\\vec m=${vecToTex(normal)}`, `\\beta:\\quad \\vec m\\cdot\\overrightarrow{${escapeName(base[0].name)}X}=0`];
    const baseCue: Cue = {
      kind: 'polygon',
      points: [...face],
      filled: false,
      color: 'aux',
    };
    const pointCue = ({ name, position }: Pt): Cue => ({
      kind: 'point',
      at: position,
      label: displayName(name),
      color: 'result',
    });
    const edgeCue = ([a, b]: [Pt, Pt]): Cue => ({
      kind: 'segment',
      from: a.position,
      to: b.position,
      label: displayName(a.name) + displayName(b.name),
      color: 'a',
    });
    const edgeName = (edge: [Pt, Pt]) => edge.map(({ name }) => escapeName(name)).join('');
    const chordCue: Cue = {
      kind: 'segment',
      from: m.position,
      to: n.position,
      label: displayName(m.name) + displayName(n.name),
      color: 'result',
    };
    return [
      ...coordinateSteps(input, [...given.through, ...base]),
      {
        id: 'section-pyramid-base',
        title: tr('Основание и вершина пирамиды'),
        lines: [...baseEquation, `${apexTex}\\notin\\beta,\\quad \\mathcal B\\subset\\beta`],
        note: tr(
          'Все вершины, кроме {{0}}, удовлетворяют уравнению плоскости β. Их выпуклая оболочка ℬ — основание пирамиды, а {{0}} — её вершина.',
          [displayName(apex.name)],
        ),
        cues: [baseCue, { kind: 'coordinate-frame', color: 'a' }, pointCue(apex)],
      },
      {
        id: 'section-pyramid-base-chord',
        title: tr('Отрезок сечения в основании'),
        lines: [
          `\\alpha\\cap\\beta=${chord}`,
          `${escapeName(m.name)}\\in[${edgeName(firstEdge)}],\\quad ${escapeName(n.name)}\\in[${edgeName(lastEdge)}]`,
          `\\mathcal B\\cap ${chord}=[${chord}]`,
        ],
        note: tr(
          'Две заданные точки основания определяют общую прямую плоскостей. Прямая каждого указанного ребра ограничивает основание. Другой конец отрезка лежит строго с внутренней стороны этой прямой, поэтому продолжение за ребром выходит из основания.',
        ),
        cues: [baseCue, edgeCue(firstEdge), edgeCue(lastEdge), chordCue, pointCue(m), pointCue(n)],
      },
      {
        id: 'section-pyramid-triangle',
        title: tr('Сечение через вершину пирамиды'),
        lines: [`${apexTex}\\in\\alpha,\\qquad \\alpha\\cap\\mathcal P=\\triangle ${labels.map(({ tex }) => tex).join('')}`],
        note: tr(
          'Пирамида состоит из отрезков от {{0}} до точек основания. Такой отрезок целиком лежит в секущей плоскости, если его конец в основании принадлежит отрезку {{1}}. Остальные отрезки встречают плоскость только в {{0}}. Получается треугольник.',
          [displayName(apex.name), displayName(m.name) + displayName(n.name)],
        ),
        cues: [
          baseCue,
          {
            kind: 'polygon',
            points: [...polygon],
            filled: true,
            color: 'result',
          },
          ...given.through.map(pointCue),
        ],
      },
    ];
  }
  return null;
}
