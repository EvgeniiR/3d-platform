/**
 * The coordinate argument of a section: the plane, the signs of the vertices, the crossings of the
 * edges (the coordinate method), and the shorter transition the trace method makes after its own
 * construction (`traceCoordinateSteps`).
 */
import { tr } from '../i18n/messages';
import { polygonAreaVector, type Plane } from '../geometry/section';
import { displayName, escapeName, radToTex, vecToTex, valueInContextTex, simplifyDirection } from '../math/format';
import {
  RAD_ONE,
  RAD_ZERO,
  radAbs,
  radAdd,
  radCmp,
  radDiv,
  radEq,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSqrt,
  radSub,
  type Rad,
} from '../math/rad';
import { rat } from '../math/rational';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import { planeOfSlot } from './givenPlane';
import { cuttingPlaneStep } from './planeSteps';
import { coordinateSteps, divisionParameterReading } from './constructedPoints';
import {
  approximateWidth,
  areaFromVectorLines,
  structuralPolygonAreaVectorLines,
  CHAIN_GLYPHS,
  polygonAreaLines,
  polygonAreaVectorLines,
  sectionAreaNote,
  sectionLabels,
  quotientSubstitutionTex,
  vectorTex,
  type PolygonLabel,
} from './helpers';

import { NOTE_BUDGET, type Cue, type GivenPlane, type Pt, type SolutionStep, type SolveInput } from './types';
import type { V3 } from '../math/vec3';
import { STEP_ROW_LIMIT, physicalRows } from './claim/stepRows';

/**
 * The plane function `f(X)=n\cdot(X-P)`, with the dot product hung under the normal when
 * both do not fit on one row of the explanation column.
 */
function planeFunctionTex(name: string, normal: string, product: string): string {
  if (approximateWidth(`${name}=${normal}${product}`) <= CHAIN_GLYPHS) return `${name}=${normal}${product}`;
  return `\\begin{aligned}${name}&=${normal}\\\\&{}${product}\\end{aligned}`;
}

export function sectionCoordinatePoints(input: SolveInput): Pt[] {
  const vertices = (input.faces ?? []).flat().filter((point, index, all) => all.findIndex((other) => vEq(point, other)) === index);
  const labels = sectionLabels(vertices, input.allPoints);
  return vertices.map(
    (position, index) =>
      input.allPoints?.find((point) => vEq(point.position, position)) ?? {
        id: `section-vertex-${index}`,
        name: labels[index].display,
        position,
      },
  );
}

export function sectionCoordinateSteps(
  input: SolveInput,
  plane: Plane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  options: { idPrefix?: string; planeSymbol?: string; faceSection?: boolean; given?: GivenPlane | string } = {},
): SolutionStep[] {
  const vertices = sectionCoordinatePoints(input);
  const at = (position: V3) => vertices.find((point) => vEq(point.position, position))!;
  const prefix = options.idPrefix ?? '';
  const planeSymbol = options.planeSymbol ?? '\\alpha';
  const scalar = planeSymbol === '\\alpha' ? 'f' : 'g';
  const normal = simplifyDirection(plane.normal).vector;
  const signs = new Map(vertices.map((point) => [point.id, vDot(normal, vSub(point.position, plane.point))]));
  const sign = (point: Pt) => signs.get(point.id)!;
  const pointCues: Cue[] = vertices.map((point) => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
  const given = options.given ?? planeOfSlot(input, 'plane');
  const steps: SolutionStep[] = [];
  const symbols = coordinateSymbols(input.scale);
  const scalarGroups: { value: ReturnType<typeof sign>; points: Pt[] }[] = [];
  for (const point of vertices) {
    const value = sign(point);
    const group = scalarGroups.find((group) => radEq(group.value, value));
    if (group) group.points.push(point);
    else scalarGroups.push({ value, points: [point] });
  }
  const signRows: string[] = [];
  for (const group of scalarGroups)
    for (let index = 0; index < group.points.length; index += 3) {
      signRows.push(
        `${group.points
          .slice(index, index + 3)
          .map((point) => `${scalar}(${escapeName(point.name)})`)
          .join('=')}=${radToTex(group.value)}`,
      );
    }
  steps.push({
    id: `${prefix}section-signs`,
    title: tr('Положение вершин относительно плоскости'),
    lines: [
      planeFunctionTex(`${scalar}(${symbols.join(';')})`, vecToTex(normal), `\\cdot((${symbols.join(';')})-${vecToTex(plane.point)})`),
      ...signRows,
    ],
    note: tr(
      'Подставляем координаты вершин в уравнение плоскости. Нулевое значение означает принадлежность плоскости; ребро с разными знаками на концах пересекает её внутри отрезка. При двух нулях всё ребро лежит в плоскости.',
    ),
    cues: pointCues,
  });
  const edges: [Pt, Pt][] = [];
  for (const face of input.faces ?? [])
    for (let index = 0; index < face.length; index += 1) {
      const a = at(face[index]),
        b = at(face[(index + 1) % face.length]);
      if (!edges.some(([c, d]) => (c.id === a.id && d.id === b.id) || (c.id === b.id && d.id === a.id))) edges.push([a, b]);
    }
  const onPlane = vertices.filter((point) => radIsZero(sign(point)));
  // A section that is a face needs no list of what lies in the plane: the zeros above are its corners, and the next step names the face.
  if (onPlane.length && !options.faceSection) {
    const contained = edges.filter(([a, b]) => radIsZero(sign(a)) && radIsZero(sign(b)));
    steps.push({
      id: `${prefix}section-on-plane`,
      title: tr('Вершины и рёбра в плоскости'),
      lines: [
        ...Array.from(
          { length: Math.ceil(onPlane.length / 3) },
          (_, index) =>
            `${onPlane
              .slice(index * 3, index * 3 + 3)
              .map((point) => escapeName(point.name))
              .join(',\\;')}\\in${planeSymbol}`,
        ),
        ...Array.from(
          { length: Math.ceil(contained.length / 3) },
          (_, index) =>
            `${contained
              .slice(index * 3, index * 3 + 3)
              .map(([a, b]) => `${escapeName(a.name)}${escapeName(b.name)}`)
              .join(',\\;')}\\subset${planeSymbol}`,
        ),
      ],
      note: tr(
        'Вершины, при подстановке которых получается нуль, уже принадлежат сечению. Если оба конца ребра лежат в плоскости, всё ребро входит в пересечение; его концы учитываем по одному разу.',
      ),
      cues: [
        ...onPlane.map((point) => ({
          kind: 'point' as const,
          at: point.position,
          label: displayName(point.name),
          color: 'result' as const,
        })),
        ...contained.map(([a, b]) => ({ kind: 'segment' as const, from: a.position, to: b.position, color: 'result' as const })),
      ],
    });
  }
  if (edges.some(([a, b]) => radSign(sign(a)) * radSign(sign(b)) < 0))
    steps.push({
      id: `${prefix}section-intersection-rule`,
      title: tr('Пересечение ребра с плоскостью'),
      lines: [
        '\\vec r(t)=\\vec a+t(\\vec b-\\vec a),\\qquad 0\\le t\\le1',
        `${scalar}(\\vec r(t))=${scalar}(\\vec a)+t(${scalar}(\\vec b)-${scalar}(\\vec a))=0`,
      ],
      note: tr(
        'Параметр t задаёт точку ребра между его концами. Подстановка в уравнение плоскости даёт линейное уравнение для t. Постоянные координаты сохраняются, а меняющиеся вычисляем по найденному параметру.',
      ),
      cues: pointCues,
    });
  const settled = [...onPlane.map((point) => point.position)];
  const provided: { index: number; edge: [Pt, Pt] }[] = [];
  const edgeParameters: { first: Rad; second: Rad; value: Rad }[] = [];
  // The corners are found in the order of the polygon, so that P₁ is met before P₂ whatever the order of the edges.
  const meetings: { index: number; a: Pt; b: Pt; sa: Rad; sb: Rad; t: Rad; step: SolutionStep }[] = [];
  for (const [a, b] of edges) {
    const sa = sign(a),
      sb = sign(b);
    if (radSign(sa) * radSign(sb) >= 0) continue;
    const known = edgeParameters.find(
      (entry) => (radEq(entry.first, sa) && radEq(entry.second, sb)) || (radEq(entry.first, sb) && radEq(entry.second, sa)),
    );
    const t = known ? (radEq(known.first, sa) ? known.value : radSub(RAD_ONE, known.value)) : radDiv(radNeg(sa), radSub(sb, sa));
    if (!t || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) continue;
    if (!known) edgeParameters.push({ first: sa, second: sb, value: t });
    const meeting = { t, point: vAdd(a.position, vScale(vSub(b.position, a.position), t)) };
    if (settled.some((point) => vEq(point, meeting.point))) continue;
    const index = polygon.findIndex((point) => vEq(point, meeting.point));
    if (index < 0) continue;
    settled.push(meeting.point);
    const name = labels[index];
    if (
      typeof given !== 'string' &&
      given.through.some((point) => vEq(point.position, meeting.point) && displayName(point.name) === name.display)
    ) {
      provided.push({ index, edge: [a, b] });
      continue;
    }
    const pair = `${escapeName(a.name)}${escapeName(b.name)}`;
    const slope = radSub(sb, sa);
    const ids = [a.id, b.id].sort().join('-');
    meetings.push({
      index,
      a,
      b,
      sa,
      sb,
      t: meeting.t,
      step: {
        id: `${prefix}section-edge-${ids}`,
        title: tr('Пересечение с ребром {{0}}', [`${displayName(a.name)}${displayName(b.name)}`]),
        lines: [
          `${name.tex}=${escapeName(a.name)}+t\\,\\overrightarrow{${pair}}`,
          `${radToTex(sa)}+t\\cdot${valueInContextTex(slope, 'factor')}=0`,
          `t=${quotientSubstitutionTex([{ tex: radToTex(radNeg(sa)) }], [radToTex(slope)])}=${radToTex(meeting.t)}`,
          '0<t<1',
          ...(['x', 'y', 'z'] as const).flatMap((axis, index) =>
            radEq(a.position[axis], b.position[axis])
              ? []
              : [
                  `${symbols[index]}_{${name.tex}}=${radToTex(a.position[axis])}+${valueInContextTex(meeting.t, 'factor')}\\cdot${valueInContextTex(vSub(b.position, a.position)[axis], 'factor')}=${radToTex(meeting.point[axis])}`,
                ],
          ),
          `${name.tex}=${vecToTex(meeting.point)}`,
        ],
        note: tr(
          'Подстановка даёт параметр между 0 и 1: точка лежит на самом ребре. Вычисляем меняющиеся координаты; остальные совпадают с координатами обоих концов.',
        ),
        cues: [
          { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
          { kind: 'point', at: meeting.point, label: name.display, color: 'result' },
        ],
      },
    });
  }
  const parameters: typeof meetings = [];
  steps.push(
    ...meetings
      .sort((x, y) => x.index - y.index)
      .map((meeting) => {
        const previous = parameters.find(
          (p) => (radEq(p.sa, meeting.sa) && radEq(p.sb, meeting.sb)) || (radEq(p.sa, meeting.sb) && radEq(p.sb, meeting.sa)),
        );
        const parameter = (p: typeof meeting) => `t_{${escapeName(p.a.name)}${escapeName(p.b.name)}}`;
        const ownParameter = parameter(meeting);
        const placement = `${labels[meeting.index].tex}=${escapeName(meeting.a.name)}+${ownParameter}\\,\\overrightarrow{${escapeName(meeting.a.name)}${escapeName(meeting.b.name)}}`;
        if (!previous) {
          parameters.push(meeting);
          const slope = radSub(meeting.sb, meeting.sa);
          return {
            ...meeting.step,
            lines: [
              placement,
              `${radToTex(meeting.sa)}+${ownParameter}\\cdot${valueInContextTex(slope, 'factor')}=0`,
              `${ownParameter}=${quotientSubstitutionTex([{ tex: radToTex(radNeg(meeting.sa)) }], [radToTex(slope)])}=${radToTex(meeting.t)}`,
              `0<${ownParameter}<1`,
              ...meeting.step.lines.slice(4),
            ],
          };
        }
        const same = radEq(previous.sa, meeting.sa) && radEq(previous.sb, meeting.sb);
        return {
          ...meeting.step,
          lines: [
            placement,
            `${scalar}(${escapeName(meeting.a.name)})=${scalar}(${escapeName((same ? previous.a : previous.b).name)}),\\quad ${scalar}(${escapeName(meeting.b.name)})=${scalar}(${escapeName((same ? previous.b : previous.a).name)})`,
            `${ownParameter}=${same ? '' : '1-'}${parameter(previous)}=${radToTex(meeting.t)}`,
            ...meeting.step.lines.slice(4),
          ],
          note: tr(
            'Значения линейной функции на концах совпадают с уже рассмотренной парой, поэтому повторять решение уравнения не нужно. При обратном порядке концов параметр заменяем на 1 − t. Подставляем параметр в координаты нового ребра.',
          ),
        };
      }),
  );
  if (provided.length)
    steps.push({
      id: `${prefix}section-given-corners`,
      title: tr('Заданные вершины сечения'),
      lines: provided.map(
        ({ index, edge: [a, b] }) =>
          `${labels[index].tex}\\in ${escapeName(a.name)}${escapeName(b.name)},\\qquad ${labels[index].tex}\\in${planeSymbol}`,
      ),
      note: tr(
        'Координаты этих точек уже получены из их определений, а секущая плоскость проходит через них по условию. На каждом указанном ребре это единственная точка пересечения.',
      ),
      cues: provided.flatMap(({ index, edge: [a, b] }): Cue[] => [
        { kind: 'point', at: polygon[index], label: labels[index].display, color: 'result' },
        { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
      ]),
    });
  return steps;
}

/** Where on the boundary of the figure a corner of the section stands: a point already named, or inside an edge. */
interface Corner {
  known: Pt | undefined;
  edge?: [Pt, Pt];
}

/** The point of the scene or the figure at a position, for the coordinates a step writes. */
function pointAtPosition(input: SolveInput): (position: V3) => Pt | undefined {
  const vertices = sectionCoordinatePoints(input);
  return (position) =>
    (input.allPoints ?? []).find((point) => vEq(point.position, position)) ?? vertices.find((point) => vEq(point.position, position));
}

/** The corners of the polygon as the figure and the scene know them; null when a corner lies on no edge (never for a true section). */
function cornersOf(input: SolveInput, polygon: readonly V3[]): Corner[] | null {
  const pointAt = pointAtPosition(input);
  const edges = (input.faces ?? []).flatMap((face) => face.map((from, index) => ({ from, to: face[(index + 1) % face.length] })));
  const corners: Corner[] = [];
  for (const position of polygon) {
    const known = pointAt(position);
    if (known) {
      corners.push({ known });
      continue;
    }
    const edge = edges.find(
      ({ from, to }) =>
        !vEq(from, to) &&
        vIsZero(vCross(vSub(position, from), vSub(to, from))) &&
        radSign(vDot(vSub(position, from), vSub(to, from))) > 0 &&
        radSign(vDot(vSub(position, to), vSub(from, to))) > 0,
    );
    const ends = edge && [pointAt(edge.from), pointAt(edge.to)];
    if (!ends || !ends[0] || !ends[1]) return null;
    corners.push({ known: undefined, edge: [ends[0], ends[1]] });
  }
  return corners;
}

/** A corner the construction placed on its edge by similarity: its index in the polygon, the edge's ends and the share `edge[0]corner / edge[0]edge[1]`. */
export interface DerivedCorner {
  index: number;
  edge: [Pt, Pt];
  t: Rad;
}

/**
 * Adjacent coordinate steps and the area of the section are one step as far as they fit the nine rows and the note of a
 * step: the trace method spends its steps on the metric part only, like the coordinate argument. A step keeps the id of
 * the area it ends with, else the id of its first part.
 */
export function foldMetricSteps(steps: readonly SolutionStep[]): SolutionStep[] {
  const foldable = (step: SolutionStep) => /(^|-)coordinate-[a-z-]+$|^section-area(-vector)?$/.test(step.id);
  const rowsOf = (group: readonly SolutionStep[]) => physicalRows(group.flatMap((step) => step.lines));
  const noteOf = (group: readonly SolutionStep[]) =>
    group
      .map((step) => step.note)
      .filter(Boolean)
      .join(' ');
  const named = (cue: Cue) => (cue.kind === 'point' ? (cue.label ?? '') : null);
  const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
  const merged = (group: readonly SolutionStep[]): SolutionStep => {
    if (group.length === 1) return group[0];
    const first = group[0];
    const last = group[group.length - 1];
    const cues = group
      .flatMap((step) => step.cues)
      .filter((cue, at, all) => named(cue) === null || all.findIndex((other) => named(other) === named(cue)) === at);
    return {
      ...first,
      id: last.id.startsWith('section-area') ? last.id : first.id,
      title: tr('{{0}} и {{1}}', [first.title, lowerFirst(last.title)]),
      lines: group.flatMap((step) => step.lines),
      note: noteOf(group),
      cues,
    };
  };
  const out: SolutionStep[] = [];
  let group: SolutionStep[] = [];
  const flush = () => {
    if (group.length > 0) out.push(merged(group));
    group = [];
  };
  for (const step of steps) {
    const joined = [...group, step];
    if (group.length > 0 && foldable(step) && rowsOf(joined) <= STEP_ROW_LIMIT && noteOf(joined).length <= NOTE_BUDGET) group = joined;
    else {
      flush();
      group = [step];
    }
    if (!foldable(step)) flush();
  }
  flush();
  return out;
}

/**
 * The coordinates a trace construction needs once it has found the section, and no more.
 *
 * The construction has already said which corners are given points or vertices of the figure
 * and which lie inside an edge, and its similarity has said where on its edge each of those lies
 * (`derived`). The metric part (an area, the sides of a kind) needs their coordinates and nothing
 * else of the coordinate argument: the frame and the points the polygon is built from, then one
 * step that writes each derived corner as `X = U + t·UV` from its share. The signs of the other
 * vertices, the edges lying in the plane and the crossings that miss the polygon are not repeated:
 * the traces have settled which points are corners, and presenting that arithmetic again would be
 * a second construction under the first one's name (D-091).
 *
 * The cutting plane is written, and a corner read off it, only for a corner inside an edge that
 * no similarity reached (it is not in `derived`): that vertex alone is found by substituting the
 * edge into the plane equation (owner's decision, Oct 2026). A plane that is a face needs no plane
 * equation at all, since its corners are vertices.
 *
 * Null when a corner lies on no edge or its position on the edge is not what the construction
 * found: the caller refuses (D-069).
 */
export function traceCoordinateSteps(
  input: SolveInput,
  given: GivenPlane,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  options: { idPrefix?: string; derived?: readonly DerivedCorner[] } = {},
): SolutionStep[] | null {
  const prefix = options.idPrefix ?? 'traces-';
  const derived = options.derived ?? [];
  const corners = cornersOf(input, polygon);
  if (!corners) return null;
  const found = corners.flatMap((corner, index) =>
    corner.edge && !derived.some((entry) => entry.index === index) ? [{ index, edge: corner.edge }] : [],
  );
  const cutting =
    found.length > 0
      ? cuttingPlaneStep(given, input.scale, [...polygon], {
          id: 'cutting-plane',
          title: tr('Секущая плоскость'),
          pointsNote: tr('Плоскость сечения задаём уравнением — по нему находим вершины сечения на рёбрах.'),
        })
      : null;
  if (found.length > 0 && !cutting) return null;
  const needed: Pt[] = [];
  for (const point of [
    ...corners.flatMap((corner) => (corner.known ? [corner.known] : [])),
    ...derived.flatMap(({ edge }) => edge),
    ...found.flatMap(({ edge }) => edge),
    ...(cutting?.points ?? []),
  ]) {
    if (!needed.some((other) => other.id === point.id)) needed.push(point);
  }
  const givenCorners = !cutting ? traceGivenDivisionCoordinates(input, needed, corners, prefix) : null;
  const steps: SolutionStep[] = coordinateSteps(input, givenCorners?.needed ?? needed).map((step) => ({
    ...step,
    id: `${prefix}${step.id}`,
  }));
  if (givenCorners) steps.push(givenCorners.step);
  if (derived.length > 0) {
    const placed = ratioCornerStep(input, polygon, labels, derived, prefix);
    if (!placed) return null;
    steps.push(placed);
  }
  if (!cutting) return steps;
  steps.push(...cutting.steps.map((step) => ({ ...step, id: `${prefix}${step.id}` })));

  const normal = cutting.normal;
  const origin = given.plane.point;
  const f = (point: Pt) => vDot(normal, vSub(point.position, origin));
  const symbols = coordinateSymbols(input.scale);
  const lines = [planeFunctionTex(`f(${symbols.join(';')})`, vecToTex(normal), `\\cdot((${symbols.join(';')})-${vecToTex(origin)})`)];
  const cues: Cue[] = [];
  for (const {
    index,
    edge: [a, b],
  } of found) {
    const fa = f(a),
      fb = f(b);
    const slope = radSub(fb, fa);
    const t = radDiv(radNeg(fa), slope);
    if (t === null || radSign(t) <= 0 || radCmp(t, RAD_ONE) >= 0) return null;
    const at = vAdd(a.position, vScale(vSub(b.position, a.position), t));
    if (!vEq(at, polygon[index])) return null;
    const pair = `${escapeName(a.name)}${escapeName(b.name)}`;
    lines.push(
      `${labels[index].tex}=${escapeName(a.name)}+t\\,\\overrightarrow{${pair}}`,
      `f(${escapeName(a.name)})=${radToTex(fa)},\\quad f(${escapeName(b.name)})=${radToTex(fb)}`,
      `${radToTex(fa)}+t\\cdot${valueInContextTex(slope, 'factor')}=0`,
      `t=${quotientSubstitutionTex([{ tex: radToTex(radNeg(fa)) }], [radToTex(slope)])}=${radToTex(t)},\\quad 0<t<1`,
      `${labels[index].tex}=${vecToTex(at)}`,
    );
    cues.push(
      { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
      { kind: 'point', at, label: labels[index].display, color: 'result' },
    );
  }
  const edgeNames = found.map(({ edge: [a, b] }) => `${displayName(a.name)}${displayName(b.name)}`);
  steps.push({
    id: `${prefix}section-corners`,
    title: found.length === 1 ? tr('Пересечение с ребром {{0}}', [edgeNames[0]]) : tr('Вершины сечения на рёбрах'),
    lines,
    note:
      found.length === 1
        ? tr(
            'Найденная вершина лежит на ребре и в плоскости α. Подставляем {{0}} = {{1}} + t·({{2}} − {{1}}) в f({{0}}) = 0 и получаем линейное уравнение для t; значение 0 < t < 1 подтверждает, что точка лежит на самом ребре, а по t находим её координаты.',
            [labels[found[0].index].display, displayName(found[0].edge[0].name), displayName(found[0].edge[1].name)],
          )
        : tr(
            'Каждая найденная вершина лежит на ребре и в плоскости α. Подставляем, например, {{0}} = {{1}} + t·({{2}} − {{1}}) в f({{0}}) = 0 и получаем линейное уравнение для t; значение 0 < t < 1 подтверждает, что точка лежит на самом ребре, а по t находим её координаты. Остальные вершины находим так же.',
            [labels[found[0].index].display, displayName(found[0].edge[0].name), displayName(found[0].edge[1].name)],
          ),
    cues,
  });
  return steps;
}

/** Read independent authored edge divisions together, reusing the frame coordinates of their endpoints. */
function traceGivenDivisionCoordinates(input: SolveInput, needed: readonly Pt[], corners: readonly Corner[], prefix: string) {
  const native = new Map(sectionCoordinatePoints(input).map((point) => [point.id, point]));
  const definitions = new Map(input.scene?.points.map((point) => [point.id, point.def]));
  const selected = new Set<string>();
  const parents = new Map<string, Pt>();
  const lines: string[] = [];
  for (const { known: point } of corners) {
    if (!point || native.has(point.id)) continue;
    const def = definitions.get(point.id);
    if (def?.kind !== 'ratio' && def?.kind !== 'midpoint') continue;
    const a = native.get(def.a),
      b = native.get(def.b);
    const division = divisionParameterReading(def);
    if (!a || !b || !division || !vEq(vAdd(a.position, vScale(vSub(b.position, a.position), division.t)), point.position)) continue;
    selected.add(point.id);
    parents.set(a.id, a).set(b.id, b);
    const name = escapeName(point.name);
    if (def.kind === 'ratio') lines.push(division.row.replace(/^t=/, `t_{${name}}=`));
    lines.push(`${name}=${escapeName(a.name)}+${radToTex(division.t)}\\,${vectorTex(a, b)}=${vecToTex(point.position)}`);
  }
  if (selected.size < 2 || needed.some(({ id }) => !native.has(id) && !selected.has(id)) || physicalRows(lines) > STEP_ROW_LIMIT)
    return null;
  return {
    needed: [...new Map([...needed.filter(({ id }) => !selected.has(id)).map((point) => [point.id, point] as const), ...parents]).values()],
    step: {
      id: `${prefix}given-divisions`,
      title: tr('Координаты заданных точек сечения'),
      lines,
      note: tr('Доля t отсчитывается от первого конца ребра. Для середины t = 1/2, а для деления в отношении m : n берём t = m/(m+n).'),
      cues: corners.flatMap(({ known }): Cue[] =>
        known && selected.has(known.id) ? [{ kind: 'point', at: known.position, label: displayName(known.name), color: 'result' }] : [],
      ),
    } satisfies SolutionStep,
  };
}

/**
 * The vertices of the section that the construction placed on edges by similarity, written as
 * points of the edge: `P = B + t·BB₁` with the share the ratio steps found. Null when a point so
 * written is not the corner the construction drew (D-069).
 */
function ratioCornerStep(
  input: SolveInput,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
  derived: readonly DerivedCorner[],
  prefix: string,
): SolutionStep | null {
  const pointAt = pointAtPosition(input);
  const lines: string[] = [];
  const cues: Cue[] = [];
  for (const {
    index,
    edge: [a, b],
    t,
  } of derived) {
    const from = pointAt(a.position) ?? a,
      to = pointAt(b.position) ?? b;
    const at = vAdd(from.position, vScale(vSub(to.position, from.position), t));
    if (!vEq(at, polygon[index])) return null;
    lines.push(
      `${labels[index].tex}=${escapeName(from.name)}+${valueInContextTex(t, 'factor')}\\,\\overrightarrow{${escapeName(from.name)}${escapeName(to.name)}}=${vecToTex(at)}`,
    );
    cues.push(
      { kind: 'segment', from: from.position, to: to.position, color: 'aux' },
      { kind: 'point', at, label: labels[index].display, color: 'result' },
    );
  }
  const single = derived.length === 1;
  return {
    id: `${prefix}ratio-corners`,
    title: single ? tr('Вершина сечения из построения') : tr('Вершины сечения из построения'),
    lines,
    note: single
      ? tr('Вершину сечения на ребре берём из построения: отношение, в котором она делит ребро, найдено выше.')
      : tr('Вершины сечения на рёбрах берём из построения: отношения, в которых они делят рёбра, найдены выше.'),
    cues,
  };
}

/**
 * The area of a section polygon from the coordinates the steps before it printed, in the fewest
 * steps that keep each mathematical action apart: the vector whose length is twice the area,
 * and its length. A triangle is one step, since its vector is a single cross product; so is a
 * quadrilateral, whose two cross products fit on a line each.
 */
function quadrilateralAreaLines(names: readonly string[], polygon: readonly V3[]): string[] {
  const side = (corner: number) => vSub(polygon[corner], polygon[0]);
  const arrow = (corner: number) => `\\overrightarrow{${names[0]}${names[corner]}}`;
  const crosses = [1, 2].map((corner) => ({
    piece: `\\vec{u_{${corner}}}`,
    tex: `\\vec{u_{${corner}}}=${arrow(corner)}\\times ${arrow(corner + 1)}=${vecToTex(vCross(side(corner), side(corner + 1)))}`,
  }));
  const sum = polygonAreaVector(polygon);
  return [
    ...crosses.map(({ tex }) => tex),
    `\\vec{u}=${crosses.map(({ piece }) => piece).join('+')}=${vecToTex(sum)}`,
    ...areaFromVectorLines('u', 'S', sum).lines.slice(1),
  ];
}

export const TRACE_PROJECTED_AREA_STEP = 'traces-section-projected-area';

/** The coordinate-plane projection measures the contour with scalar determinants and one area scale factor. */
function projectedAreaSteps(labels: readonly PolygonLabel[], polygon: readonly V3[], anchors: readonly Pt[]): SolutionStep[] | null {
  const [a, b, c] = anchors;
  const cross = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
  const { vector: n } = simplifyDirection(cross);
  if (radIsZero(n.z) || polygon.some((point) => !radIsZero(vDot(n, vSub(point, a.position))))) return null;
  const weight = radAbs(n.z);
  const terms = polygon.slice(1, -1).map((point, index) => {
    const u = vSub(point, polygon[0]);
    const v = vSub(polygon[index + 2], polygon[0]);
    const name = `d_{${index + 1}}`;
    const value = radSub(radMul(u.x, v.y), radMul(u.y, v.x));
    const line = `${name}=\\begin{vmatrix}${radToTex(u.x)}&${radToTex(u.y)}\\\\${radToTex(v.x)}&${radToTex(v.y)}\\end{vmatrix}=${radToTex(value)}`;
    return { name, value, line };
  });
  const area = radMulRat(radAbs(terms.reduce((sum, { value }) => radAdd(sum, value), RAD_ZERO)), rat(1n, 2n));
  const outline: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const norm = radSqrt(vLenSq(n));
  if (!norm) return null;
  const recovered = radDiv(radMul(area, norm), weight);
  if (!recovered || radIsZero(area)) return null;
  const areaTex = radToTex(area);
  const result = radToTex(recovered);
  const diagonalCues: Cue[] = polygon.slice(2, -1).map((to) => ({ kind: 'segment', from: polygon[0], to, color: 'aux' }));
  return [
    {
      id: TRACE_PROJECTED_AREA_STEP,
      title: tr('Площадь проекции сечения'),
      lines: [...terms.map(({ line }) => line), `S_{xy}=\\frac12\\left|${terms.map(({ name }) => name).join('+')}\\right|=${areaTex}`],
      note: tr(
        'Разбиваем сечение на треугольники из вершины {{0}}, сохраняя порядок {{1}}. Для каждого треугольника берём определитель координат x и y двух выходящих из {{0}} сторон. Половина модуля суммы определителей — площадь проекции.',
        [labels[0].display, labels.map(({ display }) => display).join('–')],
      ),
      cues: [outline, ...diagonalCues],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: [
        `${vectorTex(a, b)}\\times${vectorTex(a, c)}=${vecToTex(cross)}`,
        `\\vec n=${vecToTex(n)}`,
        `\\cos\\varphi=\\frac{|n_z|}{|\\vec n|}=\\frac{${radToTex(weight)}}{${radToTex(norm)}}`,
        `S=\\frac{S_{xy}}{\\cos\\varphi}=${areaTex}\\cdot\\frac{${radToTex(norm)}}{${radToTex(weight)}}=${result}`,
      ],
      note: tr(
        'Вектор n коллинеарен векторному произведению, поэтому он перпендикулярен сечению. Угол φ между секущей плоскостью и Oxy — меньший угол между прямой нормали n и осью Oz. При ортогональном проектировании площадь умножается на cos φ.',
      ),
      cues: [
        outline,
        { kind: 'segment', from: a.position, to: b.position, color: 'aux' },
        { kind: 'segment', from: a.position, to: c.position, color: 'aux' },
      ],
    },
  ];
}

export function sectionAreaSteps(labels: readonly PolygonLabel[], polygon: readonly V3[], anchors?: readonly Pt[]): SolutionStep[] {
  const cue: Cue = { kind: 'polygon', points: [...polygon], color: 'result', filled: true };
  const names = labels.map((label) => label.tex);
  const structural = structuralPolygonAreaVectorLines(labels, polygon, '\\vec{u}');
  if (structural)
    return [
      {
        id: 'section-area-vector',
        title: tr('Векторная площадь многоугольника'),
        lines: structural.lines,
        note: structural.note,
        ...(structural.defines ? { defines: structural.defines } : {}),
        cues: [cue, ...structural.cues],
      },
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: areaFromVectorLines('u', 'S', structural.sum).lines,
        note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
        cues: [cue],
      },
    ];
  if (anchors?.length === 3 && polygon.length >= 4 && polygon.length <= 6) {
    const projection = projectedAreaSteps(labels, polygon, anchors);
    if (projection) return projection;
  }
  if (polygon.length === 3) {
    return [
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: polygonAreaLines(names, polygon).lines,
        note: sectionAreaNote(labels[0].display, 3),
        cues: [cue],
      },
    ];
  }
  if (polygon.length === 4)
    return [
      {
        id: 'section-area',
        title: tr('Площадь сечения'),
        lines: quadrilateralAreaLines(names, polygon),
        note: sectionAreaNote(labels[0].display, 4),
        cues: [cue],
      },
    ];
  const vector = polygonAreaVectorLines(names, polygon);
  return [
    {
      id: 'section-area-vector',
      title: tr('Векторное произведение для сечения'),
      lines: vector.lines,
      note: tr(
        'Сечение разбиваем на треугольники с общей вершиной {{0}}. Векторное произведение сторон одного треугольника по длине равно удвоенной его площади и перпендикулярно плоскости сечения, поэтому все слагаемые направлены одинаково: длина их суммы — удвоенная площадь многоугольника.',
        [labels[0].display],
      ),
      cues: [cue],
    },
    {
      id: 'section-area',
      title: tr('Площадь сечения'),
      lines: areaFromVectorLines('u', 'S', vector.sum).lines,
      note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
      cues: [cue],
    },
  ];
}
