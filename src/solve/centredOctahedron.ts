/** Coordinate witnesses for the convex hull of three noncoplanar opposite pairs. */
import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex, type CoordinateSymbols } from '../math/format';
import { radAbs, radEq, radIsOne, radIsZero, radMulRat, radSquare, RAD_ZERO, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { v3, vCentroid, vEq, vLenSq, vMid, vNeg, vSub, vTriple, type V3 } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import type { PolygonLabel } from './helpers';
import { authoredFaceCentre, checkedFigureSource, selectedDefinitionClosure } from './rules/figureSources';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

type Axis = {
  readonly ends: readonly [number, number];
  readonly vector: V3;
};

export interface CentredOctahedron {
  readonly centre: V3;
  readonly axes: readonly Axis[];
  readonly determinant: Rad;
}

interface BoxFaceCentreFrame {
  readonly step: SolutionStep;
  readonly halfLengths: readonly Rad[];
  readonly pairs: readonly (readonly [number, number])[];
  readonly symbols: CoordinateSymbols;
}

export function centredOctahedron(vertices: readonly V3[], faces: readonly number[][]): CentredOctahedron | null {
  if (vertices.length !== 6 || faces.length !== 8) return null;
  const centre = vCentroid(vertices);
  const unpaired = vertices.map((_, index) => index);
  const axes: Axis[] = [];
  while (unpaired.length) {
    const first = unpaired.shift()!;
    const other = unpaired.findIndex((index) => vEq(vMid(vertices[first], vertices[index]), centre));
    if (other === -1) return null;
    const [second] = unpaired.splice(other, 1);
    axes.push({ ends: [first, second], vector: vSub(vertices[second], centre) });
  }
  const determinant = vTriple(axes[0].vector, axes[1].vector, axes[2].vector);
  if (
    radIsZero(determinant) ||
    faces.some((face) => face.length !== 3 || axes.some(({ ends }) => face.filter((vertex) => ends.includes(vertex)).length !== 1)) ||
    new Set(faces.map((face) => [...face].sort().join(','))).size !== 8
  )
    return null;
  return { centre, axes, determinant };
}

function namedPoint(at: V3, label: string): Cue {
  return { kind: 'point', at, label, color: 'aux' };
}

export function centredOctahedronFaces(
  frame: CentredOctahedron,
  centreName: string,
  vertices: readonly V3[],
  labels: readonly PolygonLabel[],
  box?: BoxFaceCentreFrame,
): SolutionStep {
  const origin = escapeName(centreName);
  const midpointNames = frame.axes.map(({ ends: [a, b] }) => `\\frac{${labels[a].tex}+${labels[b].tex}}2`);
  const ordered = (box?.pairs ?? frame.axes.map(({ ends }) => ends)).map(([, positive]) => positive);
  const positive = ordered.map((i) => vertices[i]);
  const triangle = ordered.map((i) => labels[i].display).join('');
  const coordinateAxes = ordered.map((i) => `\\overrightarrow{${origin}${labels[i].tex}}`);
  const signedPlane = box?.halfLengths
    .map((length, index) => {
      const variable = box.symbols[index];
      return radIsOne(length) ? variable : `\\frac{${variable}}{${radToTex(length)}}`;
    })
    .join('\\pm');
  return {
    id: 'hull-faces',
    title: tr('Опорные треугольники из противоположных пар'),
    lines: signedPlane
      ? [`\\pm${signedPlane}=1`]
      : [
          `${origin}=${midpointNames.join('=')}`,
          `\\left|\\det(${coordinateAxes.join(',\\;')})\\right|=${radToTex(radAbs(frame.determinant))}>0`,
          `\\vec r=\\xi${coordinateAxes[0]}+\\eta${coordinateAxes[1]}+\\zeta${coordinateAxes[2]}`,
          '\\pm\\xi\\pm\\eta\\pm\\zeta=1',
        ],
    note: tr(
      'При каждом выборе знаков три вершины дают 1, остальные дают −1. Плоскость через целую пару проходит через общую середину, а независимость направлений помещает концы другой пары по разные стороны. У каждой грани хотя бы три вершины, значит, она берёт по одной из каждой пары. Таких треугольников 2³ = 8.',
    ),
    defines: box ? undefined : centreName,
    cues: [
      ...vertices.map((position, i) => namedPoint(position, labels[i].display)),
      namedPoint(frame.centre, displayName(centreName)),
      ...frame.axes.map(({ ends: [a, b] }): Cue => ({
        kind: 'segment',
        from: vertices[a],
        to: vertices[b],
        color: 'aux',
        label: labels[a].display + labels[b].display,
      })),
      { kind: 'polygon', points: positive, label: triangle, color: 'a', filled: true },
    ],
  };
}

/** In a native rectangular box the authored face centres can be read directly in the centred frame. */
export function boxFaceCentreCoordinates(
  input: SolveInput,
  points: readonly Pt[],
  frame: CentredOctahedron,
  centreName: string,
): BoxFaceCentreFrame | undefined {
  const scene = input.scene;
  if (!scene || (scene.template?.id !== 'box' && scene.template?.id !== 'cube')) return undefined;
  const figure = checkedFigureSource(scene);
  if (figure?.kind !== 'box' || figure.mode !== 'edges') return undefined;
  const selected = selectedDefinitionClosure(
    scene,
    points.map(({ id }) => id),
  );
  if (!selected) return undefined;
  const byId = new Map(input.allPoints?.map((point) => [point.id, point]));
  const nativeFaces = new Set<string>();
  for (const point of points) {
    const fact = authoredFaceCentre(scene, selected, figure, point.id)?.claim;
    if (fact?.kind !== 'parallelogram-centre') return undefined;
    const [a, , c] = fact.cycle.map((id) => byId.get(id));
    if (!a || !c || !vEq(vMid(a.position, c.position), point.position)) return undefined;
    nativeFaces.add([...fact.cycle].sort().join(','));
  }
  if (nativeFaces.size !== 6) return undefined;
  const a = byId.get(figure.bottom[0]);
  const across = byId.get(figure.top[2]);
  const targets = [figure.bottom[1], figure.bottom[3], figure.top[0]].map((id) => byId.get(id));
  if (!a || !across || !vEq(vMid(a.position, across.position), frame.centre) || !targets.every((p): p is Pt => !!p)) return undefined;

  const pairs: [number, number][] = [];
  for (const [index, target] of targets.entries()) {
    const edge = vSub(target.position, a.position);
    if (!radEq(vLenSq(edge), radSquare(figure.edges[index]))) return undefined;
    const axis = frame.axes.find(({ ends: [p, q] }) => {
      const pair = vSub(points[q].position, points[p].position);
      return vEq(pair, edge) || vEq(pair, vNeg(edge));
    });
    if (!axis) return undefined;
    const [p, q] = axis.ends;
    pairs.push(vEq(vSub(points[q].position, points[p].position), edge) ? [p, q] : [q, p]);
  }

  const halfLengths = figure.edges.map((length) => radMulRat(length, rat(1n, 2n)));
  const lines = pairs.map(([negative, positive], index) => {
    const coords = [RAD_ZERO, RAD_ZERO, RAD_ZERO];
    coords[index] = halfLengths[index];
    const value = v3(coords[0], coords[1], coords[2]);
    return `${escapeName(points[positive].name)}${vecToTex(value)},\\quad ${escapeName(points[negative].name)}${vecToTex(vNeg(value))}`;
  });
  const directions = targets.map((target) => escapeName(a.name) + escapeName(target.name));
  const axisLabels = targets.map((target) => displayName(a.name) + displayName(target.name));
  const symbols = coordinateSymbols(input.scale);
  const origin = escapeName(centreName);
  const step: SolutionStep = {
    id: 'face-centre-coordinates',
    title: tr('Координаты центров противоположных граней'),
    lines: [
      `${origin}=\\frac{${escapeName(a.name)}+${escapeName(across.name)}}2`,
      symbols.map((symbol, index) => `${origin}${symbol}\\uparrow\\uparrow ${directions[index]}`).join(',\\quad '),
      ...lines,
    ],
    note: tr(
      'Начало {{0}} — середина диагонали {{1}}. Оси направим вдоль перпендикулярных рёбер {{2}}, {{3}}, {{4}}. Симметрия относительно {{0}} меняет местами центры противоположных граней. Вектор между этими центрами равен вектору ребра, поэтому они отстоят от {{0}} на половину его длины.',
      [displayName(centreName), displayName(a.name) + displayName(across.name), ...axisLabels],
    ),
    defines: centreName,
    cues: [
      ...[a, across, ...targets, ...points].map(({ position, name }) => namedPoint(position, displayName(name))),
      namedPoint(frame.centre, displayName(centreName)),
      { kind: 'segment', from: a.position, to: across.position, label: displayName(a.name) + displayName(across.name), color: 'aux' },
      ...pairs.map(([p, q], index): Cue => ({
        kind: 'segment',
        from: points[p].position,
        to: points[q].position,
        label: displayName(points[p].name) + displayName(points[q].name),
        color: index === 0 ? 'a' : index === 1 ? 'b' : 'result',
      })),
    ],
  };
  return { step, halfLengths, pairs, symbols };
}
