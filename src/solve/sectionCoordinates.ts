/** An explicit coordinate transition shared by coordinate and trace section proofs. */
import { tr } from '../i18n/messages';
import type { Plane } from '../geometry/section';
import { displayName, escapeName, radToTex, vecToTex, valueInContextTex, simplifyDirection } from '../math/format';
import { radEq, radIsZero, radSign, radSub, radNeg } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import { coordinateSymbols } from './dimensions';
import { planeOfSlot } from './givenPlane';
import { cuttingPlaneStep } from './planeSteps';
import { coordinateSteps } from './constructedPoints';
import { approximateWidth, CHAIN_GLYPHS, sectionLabels, quotientSubstitutionTex, type PolygonLabel } from './helpers';
import { segmentMeetsPlane } from './segmentPlane';
import type { SolveInput } from './solvers';
import type { Cue, Pt, SolutionStep } from './types';
import type { V3 } from '../math/vec3';


/**
 * The plane function `f(X)=n\cdot(X-P)`, with the dot product hung under the normal when
 * both do not fit on one row of the explanation column.
 */
function planeFunctionTex(name: string, normal: string, product: string): string {
  if (approximateWidth(`${name}=${normal}${product}`) <= CHAIN_GLYPHS) return `${name}=${normal}${product}`;
  return `\\begin{aligned}${name}&=${normal}\\\\&{}${product}\\end{aligned}`;
}

export function sectionCoordinatePoints(input: SolveInput): Pt[] {
  const vertices = (input.faces ?? []).flat().filter((point, index, all) => all.findIndex(other => vEq(point, other)) === index);
  const labels = sectionLabels(vertices, input.allPoints);
  return vertices.map((position, index) => input.allPoints?.find(point => vEq(point.position, position)) ?? { id: `section-vertex-${index}`, name: labels[index].display, position });
}

export function sectionCoordinateSteps(input: SolveInput, plane: Plane, polygon: readonly V3[], labels: readonly PolygonLabel[], options: { coordinates?: boolean; idPrefix?: string; planeSymbol?: string } = {}): SolutionStep[] {
  const vertices = sectionCoordinatePoints(input);
  const at = (position: V3) => vertices.find(point => vEq(point.position, position))!;
  const prefix = options.idPrefix ?? '';
  const planeSymbol = options.planeSymbol ?? '\\alpha';
  const scalar = planeSymbol === '\\alpha' ? 'f' : 'g';
  const normal = simplifyDirection(plane.normal).vector;
  const sign = (point: Pt) => vDot(normal, vSub(point.position, plane.point));
  const pointCues: Cue[] = vertices.map(point => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }));
  const given = planeOfSlot(input, 'plane');
  const cutting = options.coordinates && typeof given !== 'string' ? cuttingPlaneStep(given, input.scale, [...polygon]) : null;
  const steps: SolutionStep[] = options.coordinates ? coordinateSteps(input, [...vertices, ...(cutting?.points ?? [])]).map(step => ({ ...step, id: `${prefix}${step.id}` })) : [];
  if (cutting) steps.push(...cutting.steps.map(step => ({ ...step, id: `${prefix}${step.id}` })));
  const symbols = coordinateSymbols(input.scale);
  const scalarGroups: { value: ReturnType<typeof sign>; points: Pt[] }[] = [];
  for (const point of vertices) {
    const value = sign(point);
    const group = scalarGroups.find(group => radEq(group.value, value));
    if (group) group.points.push(point); else scalarGroups.push({ value, points: [point] });
  }
  const signRows: string[] = [];
  for (const group of scalarGroups) for (let index = 0; index < group.points.length; index += 3) {
    signRows.push(`${group.points.slice(index, index + 3).map(point => `${scalar}(${escapeName(point.name)})`).join('=')}=${radToTex(group.value)}`);
  }
  steps.push({
    id: `${prefix}section-signs`, title: tr('Положение вершин относительно плоскости'),
    lines: [planeFunctionTex(`${scalar}(${symbols.join(';')})`, vecToTex(normal), `\\cdot((${symbols.join(';')})-${vecToTex(plane.point)})`), ...signRows],
    note: tr('Подставляем вершины в уравнение плоскости. Нулевое значение означает принадлежность плоскости; ребро с разными знаками на концах пересекает её внутри отрезка. При двух нулях всё ребро лежит в плоскости.'), cues: pointCues,
  });
  const edges: [Pt, Pt][] = [];
  for (const face of input.faces ?? []) for (let index = 0; index < face.length; index += 1) {
    const a = at(face[index]), b = at(face[(index + 1) % face.length]);
    if (!edges.some(([c, d]) => c.id === a.id && d.id === b.id || c.id === b.id && d.id === a.id)) edges.push([a, b]);
  }
  const onPlane = vertices.filter(point => radIsZero(sign(point)));
  if (onPlane.length) {
    const contained = edges.filter(([a, b]) => radIsZero(sign(a)) && radIsZero(sign(b)));
    steps.push({ id: `${prefix}section-on-plane`, title: tr('Вершины и рёбра в плоскости'),
      lines: [...Array.from({ length: Math.ceil(onPlane.length / 3) }, (_, index) => `${onPlane.slice(index * 3, index * 3 + 3).map(point => escapeName(point.name)).join(',\\;')}\\in${planeSymbol}`), ...Array.from({ length: Math.ceil(contained.length / 3) }, (_, index) => `${contained.slice(index * 3, index * 3 + 3).map(([a, b]) => `${escapeName(a.name)}${escapeName(b.name)}`).join(',\\;')}\\subset${planeSymbol}`)],
      note: tr('Вершины с нулевой подстановкой уже принадлежат сечению. Если оба конца ребра лежат в плоскости, всё ребро входит в пересечение; его концы учитываем по одному разу.'),
      cues: [...onPlane.map(point => ({ kind: 'point' as const, at: point.position, label: displayName(point.name), color: 'result' as const })), ...contained.map(([a, b]) => ({ kind: 'segment' as const, from: a.position, to: b.position, color: 'result' as const }))],
    });
  }
  if (edges.some(([a, b]) => radSign(sign(a)) * radSign(sign(b)) < 0)) steps.push({
    id: `${prefix}section-intersection-rule`, title: tr('Пересечение ребра с плоскостью'),
    lines: ['\\vec r(t)=\\vec a+t(\\vec b-\\vec a),\\qquad 0\\le t\\le1',
      `${scalar}(\\vec r(t))=${scalar}(\\vec a)+t(${scalar}(\\vec b)-${scalar}(\\vec a))=0`],
    note: tr('Параметр t задаёт точку ребра между его концами. Подстановка в уравнение плоскости даёт линейное уравнение для t. Постоянные компоненты сохраняются, а меняющиеся вычисляем по найденному параметру.'),
    cues: pointCues,
  });
  const settled = [...onPlane.map(point => point.position)];
  const provided: { index: number; edge: [Pt, Pt] }[] = [];
  for (const [a, b] of edges) {
    const sa = sign(a), sb = sign(b);
    if (radSign(sa) * radSign(sb) >= 0) continue;
    const meeting = segmentMeetsPlane(a.position, b.position, plane);
    if (!meeting.ok || meeting.where !== 'inside' || settled.some(point => vEq(point, meeting.point))) continue;
    const index = polygon.findIndex(point => vEq(point, meeting.point));
    if (index < 0) continue;
    settled.push(meeting.point);
    const name = labels[index];
    if (typeof given !== 'string' && given.through.some(point => vEq(point.position, meeting.point) && displayName(point.name) === name.display)) { provided.push({ index, edge: [a, b] }); continue; }
    const pair = `${escapeName(a.name)}${escapeName(b.name)}`;
    const slope = radSub(sb, sa);
    const ids = [a.id, b.id].sort().join('-');
    steps.push({ id: `${prefix}section-edge-${ids}`, title: tr('Пересечение с ребром {{0}}', [`${displayName(a.name)}${displayName(b.name)}`]),
      lines: [`${name.tex}=${escapeName(a.name)}+t\\,\\overrightarrow{${pair}}`,
        `${radToTex(sa)}+t\\cdot${valueInContextTex(slope, 'factor')}=0`,
        `t=${quotientSubstitutionTex([{ tex: radToTex(radNeg(sa)) }], [radToTex(slope)])}=${radToTex(meeting.t)}`, '0<t<1',
        ...(['x', 'y', 'z'] as const).flatMap((axis, index) => radEq(a.position[axis], b.position[axis]) ? [] : [ `${symbols[index]}_{${name.tex}}=${radToTex(a.position[axis])}+${valueInContextTex(meeting.t, 'factor')}\\cdot${valueInContextTex(vSub(b.position, a.position)[axis], 'factor')}=${radToTex(meeting.point[axis])}`]),
        `${name.tex}=${vecToTex(meeting.point)}`],
      note: tr('Подстановка даёт параметр между 0 и 1: точка лежит на самом ребре. Вычисляем меняющиеся координаты; остальные совпадают с координатами обоих концов.'),
      cues: [{ kind: 'segment', from: a.position, to: b.position, color: 'aux' }, { kind: 'point', at: meeting.point, label: name.display, color: 'result' }],
    });
  }
  if (provided.length) steps.push({ id: `${prefix}section-given-corners`, title: tr('Заданные вершины сечения'),
    lines: provided.map(({ index, edge: [a, b] }) => `${labels[index].tex}\\in ${escapeName(a.name)}${escapeName(b.name)},\\qquad ${labels[index].tex}\\in${planeSymbol}`),
    note: tr('Координаты этих точек уже получены из их определений, а секущая плоскость проходит через них по условию. На каждом указанном ребре это единственная точка пересечения.'),
    cues: provided.flatMap(({ index, edge: [a, b] }): Cue[] => [{ kind: 'point', at: polygon[index], label: labels[index].display, color: 'result' }, { kind: 'segment', from: a.position, to: b.position, color: 'aux' }]),
  });
  return steps;
}
