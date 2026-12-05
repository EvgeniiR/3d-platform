/** Read a retained exterior intercept from the two labelled shares of equal parallel edges. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radDiv, radEq, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { colonDivisorTex } from '../helpers';
import { renderTriangleTraceExit } from '../templates/traceRelations';
import { directedScaleValue } from '../rules/sectionRatios';
import { fitNote } from '../types';
import { menelausReading } from './menelausReading';
import { crossedFaceRatios } from './crossedFaceRatios';
import { traceBoxRatioReading } from './traceBoxRatioReading';
import {
  thalesLengthReading,
  traceMeasureResultReading,
  trapezoidConstructionReading,
  trapezoidDiagonalReading,
} from './traceLengthReading';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plainPlane(id: string): string;
  planeTriple(id: string): readonly string[] | undefined;
  parallelLine(id: string): LineRef | undefined;
  plane(id: string, withBrackets?: boolean): string;
};
type Division = Extract<Claim, { kind: 'division' }>;
const sameEnds = (line: LineRef, a: string, b: string) => line.includes(a) && line.includes(b);
const interior = (share: Rad) => radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0;

function divisionShare(premises: SemanticInference['premises'], point: string, from: string, to: string) {
  const division = premises.find(
    ({ claim }) => claim.kind === 'division' && claim.point === point && sameEnds([claim.a, claim.b], from, to),
  )?.claim;
  return division?.kind === 'division' ? (division.a === from ? division.t : radSub(RAD_ONE, division.t)) : undefined;
}

/** Read the division directly in the triangle whose two sides carry the intersections. */
function directParallelRatio(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Names,
) {
  const target = goal.binding;
  if (target.kind !== 'measure.trace-meeting' || target.measure !== 'ratio' || !node.owners.includes(goal.owner)) return;
  const drawing = node.introductions.length === 1 && inferences.get(node.introductions[0].owner)?.binding;
  if (!drawing || drawing.kind !== 'construction.parallel-intersection' || drawing.point !== target.point) return;
  const shareRef = goal.premises.find(({ claim }) => claim.kind === 'division' && claim.point === target.point);
  const theorem = shareRef && inferences.get(shareRef.evidence.app);
  if (theorem?.binding.kind !== 'section.thales' || !node.owners.includes(theorem.owner)) return;
  const {
    apex,
    first: [a, b],
    second: [p, q],
  } = theorem.binding;
  const [outer, endpoint] =
    drawing.through === p && drawing.point === q ? [a, b] : drawing.through === q && drawing.point === p ? [b, a] : [];
  if (!outer || !endpoint || !sameEnds(drawing.direction, outer, endpoint) || !sameEnds(drawing.carrier, apex, endpoint)) return;
  if (!sameEnds([target.a, target.b], apex, endpoint)) return;
  const membership = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      binding.plane === target.plane &&
      binding.point === target.point &&
      binding.through === drawing.through &&
      sameEnds(binding.direction, outer, endpoint),
  );
  if (!membership) return;
  const t = divisionShare(goal.premises, target.point, apex, endpoint);
  const given = divisionShare(theorem.premises, drawing.through, apex, outer);
  if (!t || !given || !interior(t) || !radEq(t, given)) return;
  const { plain, polygon } = names;
  const parallelLine = names.parallelLine(target.plane);
  const strict = parallelLine && sameEnds(parallelLine, outer, endpoint);
  const absRatio = (seg: LineRef, whole: LineRef) => `\\dfrac{${polygon(seg)}}{${polygon(whole)}}`;
  const [first, second] = target.a === apex ? [t, radSub(RAD_ONE, t)] : [radSub(RAD_ONE, t), t];
  const numerator: LineRef = [target.a, target.point];
  const denominator: LineRef = [target.point, target.b];
  return {
    title: tr('Отношение частей отрезка {{0}}', [plain(drawing.carrier)]),
    note: strict
      ? tr(
          'Пусть α — секущая плоскость. В треугольнике {{0}} параллель к {{1}} через {{2}} даёт {{3}} и лежит в α. Вершина {{4}} лежит на {{1}}, которая параллельна α, поэтому {{3}} — единственное пересечение {{5}} с α. Доли равны по подобию.',
          [
            plain([apex, outer, endpoint]),
            plain(drawing.direction),
            plain([drawing.through]),
            plain([drawing.point]),
            plain([endpoint]),
            plain(drawing.carrier),
          ],
        )
      : tr(
          'В треугольнике {{0}} проводим через {{1}} параллель к {{2}} до стороны {{3}}. Эта прямая лежит и в секущей плоскости, поэтому её пересечение {{4}} со стороной — искомая точка. По подобию находим долю отрезка.',
          [
            plain([apex, outer, endpoint]),
            plain([drawing.through]),
            plain(drawing.direction),
            plain(drawing.carrier),
            plain([drawing.point]),
          ],
        ),
    lines: [
      `${polygon([drawing.through, drawing.point])}\\parallel ${polygon(drawing.direction)},\\quad ${polygon([drawing.point])}\\in ${strict ? '\\alpha' : names.plane(target.plane, true)}`,
      `${absRatio([apex, drawing.point], [apex, endpoint])}=${absRatio([apex, drawing.through], [apex, outer])}=${radToTex(t)}`,
      `${absRatio(numerator, denominator)}=${radToTex(first)}:${colonDivisorTex(radToTex(second))}=${radToTex(radDiv(first, second)!)}`,
    ],
  };
}

export function traceSimilarityReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
) {
  const goal = root && inferences.get(root.app);
  if (goal?.binding.kind !== 'measure.trace-meeting') return;
  const target = goal.binding;
  const lengths =
    directParallelRatio(node, inferences, goal, names) ??
    traceBoxRatioReading(node, inferences, goal, names) ??
    crossedFaceRatios(node, inferences, goal, names) ??
    trapezoidConstructionReading(node, inferences, target, names) ??
    (target.measure === 'length' ? trapezoidDiagonalReading(node, inferences, names) : undefined) ??
    thalesLengthReading(node, target, names) ??
    (node.owners.includes(goal.owner) ? traceMeasureResultReading(node, goal, names) : undefined);
  if (lengths) return lengths;
  const drawing = node.introductions.length === 1 && inferences.get(node.introductions[0].owner)?.binding;
  const incidenceOnly =
    drawing &&
    node.inferences.every(
      ({ rule, source }) =>
        source ||
        rule.startsWith('incidence.') ||
        [
          'section.nonparallel',
          'section.thales-nonparallel',
          'section.plane-definition',
          'section.native-face',
          'section.direction-contained',
          'section.parallel-membership',
          'construction.parallel-intersection',
          'construction.line-intersection',
        ].includes(rule),
    );
  if (drawing && incidenceOnly) {
    if (drawing.kind === 'construction.parallel-intersection') {
      const shared = drawing.carrier.find((id) => drawing.direction.includes(id));
      if (
        shared &&
        node.inferences.some(
          ({ binding }) =>
            binding.kind === 'section.nonparallel' &&
            sameEnds(binding.first, ...drawing.carrier) &&
            sameEnds(binding.second, ...drawing.direction),
        )
      ) {
        const [a, b] = drawing.carrier;
        const share = [...inferences.values()]
          .flatMap((step) => step.premises)
          .find(
            ({ claim }) => claim.kind === 'division' && claim.point === drawing.point && sameEnds(drawing.carrier, claim.a, claim.b),
          )?.claim;
        const t = share?.kind === 'division' && (share.a === a ? share.t : radSub(RAD_ONE, share.t));
        const beyond = t && (radSign(t) < 0 ? a : radSign(radSub(t, RAD_ONE)) > 0 ? b : undefined);
        const point = names.polygon([drawing.point]);
        const plane = names.plainPlane(drawing.plane),
          through = names.plain([drawing.through]),
          direction = names.plain(drawing.direction);
        const member = [...inferences.values()].some(
          ({ binding }) =>
            binding.kind === 'section.parallel-membership' &&
            binding.plane === target.plane &&
            binding.point === drawing.point &&
            binding.through === drawing.through &&
            sameEnds(binding.direction, ...drawing.direction),
        );
        const opposite = beyond === b ? a : b;
        const incidence = beyond
          ? `${names.polygon([beyond])}\\in [${names.polygon([opposite, drawing.point])}]`
          : t
            ? `${point}\\in [${names.polygon(drawing.carrier)}]`
            : `${point}\\in \\overleftrightarrow{${names.polygon(drawing.carrier)}}`;
        let exteriorReason = '';
        if (beyond) {
          const source = drawing.direction.find((id) => id !== shared)!;
          const premises = [...inferences.values()].flatMap(({ premises }) => premises);
          const interiorBeforeDilation = shared === beyond && divisionShare(premises, source, opposite, drawing.through);
          if (interiorBeforeDilation && interior(interiorBeforeDilation)) {
            exteriorReason = tr(
              'Гомотетия с центром {{0}} переводит {{1}} в {{2}} с коэффициентом больше 1, поэтому образ {{3}} лежит за {{3}}.',
              [names.plain([opposite]), names.plain([source]), through, names.plain([shared])],
            );
          } else if (shared === beyond) {
            const before: LineRef = [opposite, source],
              after: LineRef = [shared, drawing.through];
            const scale = [...inferences.values()]
              .filter(({ binding }) => binding.kind === 'section.triangle-scale' && binding.first.includes(drawing.point))
              .flatMap(({ premises }) => premises)
              .map(({ claim }) =>
                claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments'
                  ? directedScaleValue(claim, after, before)
                  : undefined,
              )
              .find((value) => value && radSign(value) > 0);
            if (scale)
              exteriorReason = tr(
                'Переносим {{0}} в {{1}} и применяем гомотетию с центром {{1}} и коэффициентом {{2}}. Перенесённая точка {{3}} переходит в {{4}}, а перенесённая точка {{1}} — в {{5}} за {{1}}.',
                [
                  names.plain([opposite]),
                  names.plain([shared]),
                  radToPlain(scale),
                  names.plain([source]),
                  through,
                  names.plain([drawing.point]),
                ],
              );
          }
        }
        const extension =
          beyond &&
          tr(
            'Продлим {{0}} за {{1}}. В плоскости {{2}} проведём через {{3}} прямую, параллельную {{4}}, и обозначим её пересечение с продолжением через {{5}}.',
            [names.plain([opposite, beyond]), names.plain([beyond]), plane, through, direction, names.plain([drawing.point])],
          );
        return {
          title: tr('Построим прямую через {{0}}', [through]),
          note:
            member && !beyond
              ? tr(
                  'Через {{0}} проводим в плоскости ({{1}}) прямую, параллельную {{2}}, до пересечения с {{3}} в {{4}}. Эта прямая лежит в секущей плоскости, поскольку {{0}} принадлежит ей и она параллельна направлению {{2}}.',
                  [through, plane, direction, names.plain(drawing.carrier), names.plain([drawing.point])],
                )
              : extension
                ? fitNote(exteriorReason ? `${extension} ${exteriorReason}` : extension, extension)
                : tr(
                    'В плоскости {{0}} проведём через {{1}} прямую, параллельную {{2}}. Она пересечёт прямую {{3}}, так как сама {{2}} пересекает {{3}} в точке {{4}}. Обозначим точку пересечения через {{5}}.',
                    [plane, through, direction, names.plain(drawing.carrier), names.plain([shared]), names.plain([drawing.point])],
                  ),
          lines: [
            `${names.polygon([drawing.through, drawing.point])}\\parallel ${names.polygon(drawing.direction)},\\qquad ${incidence}`,
            ...(member && !beyond ? [`${names.polygon([drawing.through, drawing.point])}\\subset${names.plane(target.plane, true)}`] : []),
          ],
        };
      }
    }
    if (drawing.kind === 'construction.line-intersection' && drawing.point === target.point) {
      const member = node.inferences.find(
        ({ binding }) => binding.kind === 'section.parallel-membership' && binding.plane === target.plane,
      )?.binding;
      const line = node.inferences.find(
        ({ binding }) =>
          binding.kind === 'incidence.point-on-contained-line' && binding.plane === target.plane && binding.point === target.point,
      )?.binding;
      if (
        member?.kind === 'section.parallel-membership' &&
        line?.kind === 'incidence.point-on-contained-line' &&
        line.line.includes(member.point) &&
        [drawing.first, drawing.second].some((side) => sameEnds(side, ...line.line)) &&
        [drawing.first, drawing.second].some((side) => sameEnds(side, target.a, target.b))
      ) {
        const other = line.line.find((p) => p !== member.point)!;
        const label = (ids: readonly string[]) => ({ tex: names.polygon(ids), display: names.plain(ids) });
        const exit = label([target.a, target.b]);
        const point = label([target.point]);
        let landing: string | undefined;
        for (const { binding, premises } of inferences.values()) {
          if (binding.kind !== 'section.menelaus' || binding.target !== target.point || !sameEnds(line.line, binding.first, binding.second))
            continue;
          const [a, b, c] = binding.triangle;
          if (!sameEnds([a, c], target.a, target.b)) continue;
          const left = divisionShare(premises, binding.first, b, a);
          const right = divisionShare(premises, binding.second, b, c);
          if (!left || !right || interior(left) === interior(right)) continue;
          const [inside, outside, placement, entry, exterior] = interior(left)
            ? [binding.first, binding.second, right, a, c]
            : [binding.second, binding.first, left, c, a];
          const beforeShared = radSign(placement) < 0;
          if (!beforeShared && radSign(radSub(placement, RAD_ONE)) <= 0) continue;
          landing =
            tr('Точки {{0}} и {{1}} лежат в секущей плоскости.', [names.plain([outside]), names.plain([inside])]) +
            ' ' +
            renderTriangleTraceExit({
              outside: label([outside]),
              inside: label([inside]),
              entrySide: label([b, entry]),
              exteriorSide: label([b, exterior]),
              exitSide: exit,
              point,
              entersFromOutside: beforeShared,
            });
          break;
        }
        return {
          title: tr('Построим след секущей плоскости'),
          note:
            landing ??
            tr(
              'Секущая плоскость проходит через {{0}} параллельно {{1}}, поэтому содержит прямую {{2}} и точку {{3}}. Точка {{4}} также лежит в этой плоскости. Проведём прямую {{5}} в плоскости {{6}}. Она пересекает прямую {{7}} в искомой точке {{8}}.',
              [
                names.plain([member.through]),
                names.plain(member.direction),
                names.plain([member.through, member.point]),
                names.plain([member.point]),
                names.plain([other]),
                names.plain(line.line),
                names.plainPlane(drawing.plane),
                names.plain([target.a, target.b]),
                names.plain([target.point]),
              ],
            ),
          lines: [
            `${point.tex}=\\overleftrightarrow{${names.polygon(line.line)}}\\cap\\overleftrightarrow{${exit.tex}}`,
            ...(landing ? [`${point.tex}\\in[${exit.tex}]`] : []),
          ],
        };
      }
    }
  }
  // When the question itself asks for the Menelaus ratio, its ordinary-length row completes the proof.
  if (target.measure === 'ratio' && node.owners.includes(goal.owner) && !node.introductions.length) {
    const share = goal.premises.find(({ claim }) => claim.kind === 'division' && claim.point === target.point);
    const theorem = share && inferences.get(share.evidence.app);
    const answer = node.assertions.find(({ evidence }) => evidence.app === goal.owner)?.claim;
    if (
      share?.claim.kind !== 'division' ||
      theorem?.binding.kind !== 'section.menelaus' ||
      !node.owners.includes(theorem.owner) ||
      node.inferences.some(({ owner, source }) => owner !== goal.owner && owner !== theorem.owner && !source) ||
      !sameEnds([share.claim.a, share.claim.b], target.a, target.b) ||
      answer?.kind !== 'length-ratio-sq'
    )
      return;
    const d = share.claim;
    const reading = menelausReading(
      theorem.binding,
      theorem.premises.map(({ claim }) => claim),
      { ...d, a: target.a, b: target.b, t: target.a === d.a ? d.t : radSub(RAD_ONE, d.t) },
      names,
    );
    if (reading && radEq(radMul(reading.ratio, reading.ratio), answer.value))
      return {
        title: tr('Вычислим отношение по теореме Менелая'),
        note: reading.note,
        lines: reading.ratioRows,
      };
  }
  const scale = node.inferences.find(({ binding }) => binding.kind === 'section.triangle-scale');
  if (scale?.binding.kind !== 'section.triangle-scale' || node.introductions.length) return;
  const triangle = scale.binding;
  const [b, k, x] = triangle.first,
    [a, m, shared] = triangle.second;
  if (b !== shared || !sameEnds(triangle.knownFirst, b, k) || !sameEnds(triangle.knownSecond, a, m)) return;
  const placement = node.assertions.find(
    ({ claim }) => claim.kind === 'division' && claim.point === x && claim.a === b && claim.b === a,
  )?.claim;
  if (placement?.kind !== 'division' || radSign(placement.t) >= 0) return;
  const shares = node.inferences
    .filter(({ binding }) => binding.kind === 'section.division-scale')
    .flatMap(({ premises }) => premises.map(({ claim }) => claim))
    .filter((claim): claim is Division => claim.kind === 'division');
  const portion = (start: string, point: string) => {
    const d = shares.find((claim) => claim.point === point && [claim.a, claim.b].includes(start));
    if (!d) return;
    const whole: LineRef = [start, d.a === start ? d.b : d.a];
    const t = d.a === start ? d.t : radSub(RAD_ONE, d.t);
    return radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 ? { whole, t } : undefined;
  };
  const small = portion(b, k),
    large = portion(a, m);
  if (!small || !large) return;
  const equalEdges = node.inferences.some(({ premises }) =>
    premises.some(({ claim }) => {
      const scale = claim.kind === 'equal-directed-segments' && directedScaleValue(claim, small.whole, large.whole);
      return scale && radEq(scale, RAD_ONE);
    }),
  );
  const ratio = radDiv(small.t, large.t);
  if (!equalEdges || !ratio || !radEq(ratio, radAbs(placement.t))) return;
  if (
    !node.inferences.every(({ rule }) =>
      [
        'section.division-scale',
        'definition.prism',
        'definition.box',
        'section.scale-compose',
        'incidence.definition',
        'parallel.on-line',
        'section.triangle-scale',
        'section.scale-as-division',
        'source.admit',
      ].includes(rule),
    )
  )
    return;
  const frac = (p: LineRef, q: LineRef) => `\\dfrac{${names.polygon(p)}}{${names.polygon(q)}}`;
  return {
    title: tr('Найдём положение {{0}} из подобия', [names.plain([x])]),
    note: tr(
      'Рёбра {{0}} и {{1}} равны и параллельны. По построению {{2}} ∥ {{3}}, поэтому треугольники {{4}} и {{5}} подобны по двум углам. Лучи {{6}} и {{7}} сонаправлены, поэтому и соответствующие лучи {{8}} и {{9}} сонаправлены. Значит, {{10}} лежит за {{11}}.',
      [
        names.plain(small.whole),
        names.plain(large.whole),
        names.plain([k, x]),
        names.plain([m, b]),
        names.plain(triangle.first),
        names.plain(triangle.second),
        names.plain([b, k]),
        names.plain([a, m]),
        names.plain([b, x]),
        names.plain([a, b]),
        names.plain([x]),
        names.plain([b]),
      ],
    ),
    lines: [
      `${frac([b, k], small.whole)}=${radToTex(small.t)},\\quad ${frac([a, m], large.whole)}=${radToTex(large.t)}`,
      `\\triangle ${names.polygon(triangle.first)}\\sim\\triangle ${names.polygon(triangle.second)}`,
      `${frac([b, x], [a, b])}=${frac([b, k], [a, m])}=${valueInContextTex(small.t, 'factor')}:${colonDivisorTex(radToTex(large.t))}=${radToTex(ratio)}`,
      `${names.polygon([a, x])}=${names.polygon([a, b])}+${names.polygon([b, x])}`,
    ],
  };
}
