import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, valueInContextTex } from '../math/format';
import { RAD_ZERO, radAdd, radEq, radIsZero, radMul, radSub, type Rad } from '../math/rad';
import { v3, vEq } from '../math/vec3';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { templateNativeSlots } from '../model/templateNativeSlots';
import { getTemplate, statedParams, templateBuildContext } from '../model/templates';
import { divisionParameterReading } from './constructedPoints';
import { coordinateSymbols } from './dimensions';
import { equalityChainTex, factorTex } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

/** Project authored divisions onto the normal of a verified base of stated height. */
export function templateHeightCoordinates(
  input: SolveInput,
  point: Pt,
  base: readonly [Pt, Pt, Pt],
  plane: Extract<Cue, { kind: 'plane' }>,
): SolutionStep[] | null {
  const { scene, allPoints } = input;
  const state = scene?.template;
  const template = state && getTemplate(state.id);
  if (!scene || !state || !template || !allPoints) return null;
  // The active original field can be read as a height. A canonical height recovered from
  // an edge, an angle, or a volume needs its own derivation.
  if (!statedParams(template, state.params).some(({ key }) => key === 'h') || !figureFollowsTemplate(scene)) return null;
  const native = templateNativeSlots(template, scene);
  if (!native?.complete) return null;
  const height = templateBuildContext(template, state.params).value('h');
  const points = new Map(allPoints.map((item) => [item.id, item]));
  const definitions = new Map(scene.points.map((item) => [item.id, item.def]));
  const nativeLevels = new Map<string, Rad>();
  for (const [index, vertex] of native.points.entries()) {
    const actual = vertex && points.get(vertex.id);
    if (!vertex || vertex.role !== 'vertex' || !actual || !vEq(actual.position, native.built.points[index].position)) return null;
    if (radIsZero(actual.position.z)) nativeLevels.set(vertex.id, RAD_ZERO);
    else if (radEq(actual.position.z, height)) nativeLevels.set(vertex.id, height);
    else return null;
  }
  if (
    !base.every(
      (vertex) =>
        nativeLevels.has(vertex.id) && radIsZero(nativeLevels.get(vertex.id)!) && vEq(points.get(vertex.id)!.position, vertex.position),
    )
  )
    return null;
  const actual = points.get(point.id);
  if (!actual || !vEq(actual.position, point.position)) return null;

  const symbol = coordinateSymbols(input.scale)[2];
  const column = (item: Pt) => `${symbol}_{${escapeName(item.name)}}`;
  const pointCue = (item: Pt): Cue => ({ kind: 'point', at: item.position, label: displayName(item.name), color: 'aux' });
  const steps: SolutionStep[] = [];
  const known = new Map<string, Rad>();
  const visiting = new Set<string>();
  const usedVertices = new Map(base.map((vertex) => [vertex.id, vertex]));
  function visit(item: Pt): Rad | null {
    const nativeLevel = nativeLevels.get(item.id);
    if (nativeLevel) {
      usedVertices.set(item.id, item);
      return nativeLevel;
    }
    const previous = known.get(item.id);
    if (previous) return previous;
    const def = definitions.get(item.id);
    if (visiting.has(item.id) || (def?.kind !== 'midpoint' && def?.kind !== 'ratio')) return null;
    const first = points.get(def.a);
    const second = points.get(def.b);
    const division = divisionParameterReading(def);
    if (!first || !second || !division) return null;
    visiting.add(item.id);
    const a = visit(first);
    const b = visit(second);
    visiting.delete(item.id);
    if (!a || !b) return null;
    const { t } = division;
    const name = displayName(item.name);
    const level = radAdd(a, radMul(t, radSub(b, a)));
    if (!radEq(level, item.position.z)) return null;
    const average = def.kind === 'midpoint';
    const equation = equalityChainTex(
      average
        ? [
            column(item),
            `\\dfrac{${column(first)}+${column(second)}}{2}`,
            `\\dfrac{${radToTex(a)}+${valueInContextTex(b, 'factor')}}{2}`,
            radToTex(level),
          ]
        : [
            column(item),
            `${column(first)}+t\\left(${column(second)}-${column(first)}\\right)`,
            `${radToTex(a)}+${factorTex(t)}\\left(${radToTex(b)}-${valueInContextTex(a, 'subtrahend')}\\right)`,
            radToTex(level),
          ],
    );
    steps.push({
      id: `height-coordinate-${item.id}`,
      title: tr('Координата {{0}} точки {{1}}', [symbol, name]),
      lines: average ? [equation] : [division.row, equation],
      dependsOn: [
        ...new Set([first, second].map(({ id }) => (nativeLevels.has(id) ? 'coordinate-base-levels' : `height-coordinate-${id}`))),
      ],
      note: average
        ? tr('Координаты середины — полусуммы соответствующих координат концов отрезка.')
        : tr('Точка {{0}} делит отрезок {{1}}{{2}}. Отсчитываем долю t от {{1}} и переносим формулу деления на координату {{3}}.', [
            name,
            displayName(first.name),
            displayName(second.name),
            symbol,
          ]),
      cues: [plane, { kind: 'segment', from: first.position, to: second.position, color: 'a' }, ...[first, second, item].map(pointCue)],
    });
    known.set(item.id, level);
    return level;
  }

  if (!visit(actual)) return null;
  const vertices = [...usedVertices.values()];
  const lower = vertices.filter((vertex) => radIsZero(nativeLevels.get(vertex.id)!));
  const upper = vertices.filter((vertex) => !radIsZero(nativeLevels.get(vertex.id)!));
  const title = tr('Координаты по высоте');
  const notes = !upper.length
    ? tr('Выбираем плоскость основания за Oxy. У всех её точек координата {{0}} равна нулю.', [symbol])
    : state.id === 'prism'
      ? tr(
          'Выбираем плоскость основания за Oxy, а ось Oz направляем к верхнему основанию. Боковые рёбра правильной призмы перпендикулярны основанию, поэтому координата {{0}} верхних вершин равна длине бокового ребра h.',
          [symbol],
        )
      : tr(
          'Выбираем плоскость основания за Oxy, а положительное направление Oz — в сторону верхних вершин. Их координата {{0}} равна заданной высоте h.',
          [symbol],
        );
  const lines = [equalityChainTex([...lower.map(column), '0']), ...upper.map((vertex) => `${column(vertex)}=h=${radToTex(height)}`)];
  const apex = upper[0];
  const altitude: Cue[] = apex
    ? [
        {
          kind: 'segment',
          from: v3(apex.position.x, apex.position.y, RAD_ZERO),
          to: apex.position,
          label: 'h',
          dashed: true,
          color: 'b',
        },
      ]
    : [];
  return [{ id: 'coordinate-base-levels', title, lines, note: notes, cues: [plane, ...vertices.map(pointCue), ...altitude] }, ...steps];
}
