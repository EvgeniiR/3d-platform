import { tr } from '../../i18n/messages';
import { radToTex } from '../../math/format';
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};

/** Read the actual reflected placement in a stage that introduces just its image. */
export function reflectedCutReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference | undefined,
  names: Names,
) {
  if (node.introductions.length !== 1 || goal?.binding.kind !== 'section.boundary' || node.owners.includes(goal.owner)) return;
  const { point, owner } = node.introductions[0];
  const draw = inferences.get(owner)?.binding;
  const theorem = node.inferences.find(({ binding }) => binding.kind === 'section.pyramid-reflected-cut' && binding.point === point);
  const binding = theorem?.binding;
  if (!theorem || draw?.kind !== 'construction.parallel-intersection' || binding?.kind !== 'section.pyramid-reflected-cut') return;
  const {
    mirror,
    plane,
    anchors: [fixed, first, second],
    pair: [near, far],
    original,
  } = binding;
  const [apex] = mirror;
  if (
    plane !== goal.binding.plane ||
    draw.through !== original ||
    !sameLine(draw.direction, [near, far]) ||
    !sameLine(draw.carrier, [apex, far])
  )
    return;
  const evidence = theorem.premises.map(({ claim }) => claim);
  const divisions = evidence.filter((claim): claim is Division => claim.kind === 'division');
  const firstShare = divisions.find((claim) => claim.point === first);
  const secondShare = divisions.find((claim) => claim.point === second);
  const old = divisions.find((claim) => claim.point === original && sameLine([claim.a, claim.b], [apex, near]));
  const division = node.assertions.find(
    ({ claim, evidence }) =>
      evidence.app === theorem.owner && claim.kind === 'division' && claim.point === point && claim.a === apex && claim.b === far,
  )?.claim;
  if (!firstShare || !secondShare || !old || division?.kind !== 'division') return;
  const t = radSub(RAD_ONE, division.t);
  if (!radEq(t, old.a === near ? old.t : radSub(RAD_ONE, old.t)) || radSign(t) <= 0 || radSign(division.t) <= 0) return;

  const { plain, polygon } = names;
  const name = (id: string) => plain([id]);
  const ratio = (a: string, p: string, b: string) => `\\dfrac{${polygon([a, p])}}{${polygon([a, b])}}`;
  const fixedShare = divisions.find((claim) => claim.point === fixed);
  const fixedReason = mirror.includes(fixed)
    ? tr('Точка {{0}} лежит в этой плоскости.', [name(fixed)])
    : fixedShare && [fixedShare.a, fixedShare.b].every((id) => mirror.includes(id))
      ? tr('Точка {{0}} лежит на её прямой {{1}}.', [name(fixed), plain([fixedShare.a, fixedShare.b])])
      : fixedShare && tr('Середина {{0}} зеркального отрезка {{1}} неподвижна.', [name(fixed), plain([fixedShare.a, fixedShare.b])]);
  if (!fixedReason) return;
  const matchingEndpoint = [firstShare.a, firstShare.b].find((id) => mirror.includes(id) && [secondShare.a, secondShare.b].includes(id));
  const fromShared = (share: Division) => (share.a === matchingEndpoint ? share.t : radSub(RAD_ONE, share.t));
  const corresponding =
    matchingEndpoint && radSign(fromShared(firstShare)) > 0 && radSign(radSub(RAD_ONE, fromShared(firstShare))) > 0
      ? [firstShare, secondShare]
          .map((share) => ratio(matchingEndpoint, share.point, share.a === matchingEndpoint ? share.b : share.a))
          .join('=')
      : undefined;
  return {
    title: tr('Построение точки {{0}} отражением', [name(point)]),
    note: [
      tr('Вершина и две противоположные вершины основания задают плоскость симметрии ({{0}}).', [plain(mirror)]),
      fixedReason,
      tr('Доли на зеркальных прямых равны, и {{0}} и {{1}} меняются местами. Секущая плоскость при отражении переходит в себя.', [
        name(first),
        name(second),
      ]),
      tr('Параллель к {{1}} через {{0}} перпендикулярна плоскости симметрии. На зеркальном ребре {{2}} она даёт образ {{3}}.', [
        name(original),
        plain([near, far]),
        plain([apex, far]),
        name(point),
      ]),
    ].join(' '),
    lines: [
      ...(corresponding ? [corresponding] : []),
      `${polygon([point])}\\in[${polygon([far, apex])}],\\qquad ${polygon([point])}\\in ${names.plane(plane, true)}`,
      `${ratio(far, point, apex)}=${ratio(near, original, apex)}=${radToTex(t)}`,
    ],
  };
}
