/** Face traces determine three points on rays from one centre. Their equal shares certify the image triangle. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radSign, radSub } from '../../math/rad';
import { readPlaneRef } from '../../model/planeRef';
import type { GraphNamingContext } from './renderGraphTypes';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { EvidenceRef } from './types';

type Names = {
  polygon(ids: readonly string[]): string;
  plain(ids: readonly string[]): string;
  plainPlane(id: string): string;
};

export function homotheticSectionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  { polygon, plain, plainPlane }: Names,
  naming: GraphNamingContext,
) {
  const goal = root && inferences.get(root.app)?.binding;
  if (goal?.kind !== 'section.kind-goal' || goal.value !== 'isosceles-triangle') return;
  const transfer = [...inferences.values()].find(
    ({ binding }) => binding.kind === 'section.homothetic-lateral-edges' && binding.image.every((p) => goal.cycle.includes(p)),
  );
  const h = transfer?.binding;
  if (!transfer || h?.kind !== 'section.homothetic-lateral-edges') return;
  const target = readPlaneRef(naming.planeRef(goal.plane));
  if (
    typeof target === 'string' ||
    target.form !== 'parallel-plane' ||
    target.plane.length !== 3 ||
    !h.reference.every((p) => target.plane.includes(p)) ||
    !h.image.includes(target.point)
  )
    return;
  const ratio = (a: string, p: string, b: string) => `\\dfrac{${polygon([a, p])}}{${polygon([a, b])}}`;
  if (node.introductions.length === 1) {
    const { owner, point } = node.introductions[0];
    const cut = inferences.get(owner)?.binding;
    if (cut?.kind !== 'construction.parallel-intersection' || !h.image.includes(point)) return;
    const thales = node.inferences.find(
      ({ binding }) =>
        binding.kind === 'section.thales' && binding.apex === h.centre && binding.second[0] === cut.through && binding.second[1] === point,
    );
    const triangle = thales?.binding;
    const source = thales?.premises.find(({ claim }) => claim.kind === 'division')?.claim;
    const interior = source?.kind === 'division' && radSign(source.t) > 0 && radSign(radSub(RAD_ONE, source.t)) > 0;
    if (triangle?.kind !== 'section.thales' || source?.kind !== 'division' || !interior) return;
    const member = node.inferences.some(
      ({ binding }) => binding.kind === 'section.parallel-membership' && binding.plane === goal.plane && binding.point === point,
    );
    if (!member) return;
    const [a, b] = triangle.first,
      [k, p] = triangle.second,
      c = triangle.apex;
    const factors = [ratio(c, p, b), ratio(c, k, a)];
    if (source.a !== c) factors.push(`1-${valueInContextTex(source.t, 'subtrahend')}`);
    factors.push(radToTex(source.a === c ? source.t : radSub(RAD_ONE, source.t)));
    return {
      title: tr('След сечения в грани {{0}}', [plainPlane(cut.plane)]),
      note: tr(
        'Секущая плоскость параллельна плоскости {{0}}, поэтому в грани {{1}} её след параллелен {{2}}. Через {{3}} проведём эту параллель до пересечения с ребром {{4}} в точке {{5}}. По подобию треугольников {{6}} и {{7}} получаем долю ребра.',
        [
          plain(target.plane),
          plainPlane(cut.plane),
          plain(cut.direction),
          plain([cut.through]),
          plain(cut.carrier),
          plain([point]),
          plain([c, k, p]),
          plain([c, a, b]),
        ],
      ),
      lines: [`${polygon([k, p])}\\parallel ${polygon([a, b])},\\quad ${polygon([p])}\\in ${polygon([c, b])}`, factors.join('=')],
    };
  }
  const cut = node.inferences.find(({ binding }) => binding.kind === 'section.boundary')?.binding;
  if (
    !root ||
    !node.owners.includes(root.app) ||
    !node.owners.includes(transfer.owner) ||
    cut?.kind !== 'section.boundary' ||
    cut.plane !== goal.plane ||
    cut.cycle.length !== 3 ||
    !cut.cycle.every((p) => h.image.includes(p))
  )
    return;
  const d = transfer.premises[0]?.claim;
  if (d?.kind !== 'division') return;
  const share = d.a === h.centre ? d.t : radSub(RAD_ONE, d.t);
  const [s, a, b] = h.reference,
    [k, p, q] = h.image;
  return {
    title: tr('Сечение {{0}} — равнобедренный треугольник', [plain(h.image)]),
    note: tr(
      'Соединив {{0}} в гранях, получаем треугольник сечения. Доли от вершины {{1}} одинаковы. Гомотетия с центром {{1}} и коэффициентом {{2}} переводит треугольник {{3}} в {{4}}. Боковые рёбра {{5}} и {{6}} правильной пирамиды равны, значит, равны и их образы.',
      [
        h.image.map((p) => plain([p])).join(', '),
        plain([h.centre]),
        radToPlain(share),
        plain(h.reference),
        plain(h.image),
        plain([s, a]),
        plain([s, b]),
      ],
    ),
    lines: [
      `\\triangle ${polygon(h.image)}\\sim\\triangle ${polygon(h.reference)}`,
      `${polygon([s, a])}=${polygon([s, b])}\\quad\\Longrightarrow\\quad ${polygon([k, p])}=${polygon([k, q])}`,
    ],
  };
}
