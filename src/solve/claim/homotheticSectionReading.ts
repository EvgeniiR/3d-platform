/** Face traces determine three points on rays from one centre. Their equal shares certify the image triangle. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radFromRat, radSign, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { readPlaneRef } from '../../model/planeRef';
import type { PresentationView } from '../planning/techniques/presentationView';
import { factKey } from './identity';
import type { GraphNamingContext } from './renderGraphTypes';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Cycle, EvidenceRef, RuleBinding } from './types';

type Names = {
  polygon(ids: readonly string[]): string;
  plain(ids: readonly string[]): string;
  plainPlane(id: string): string;
  sectionCycle?(ids: Cycle): Cycle;
};

const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const HALF = radFromRat(rat(1n, 2n));
type AreaHomothety = Extract<RuleBinding, { kind: 'section.area-homothety' | 'area.triangle-homothety' }>;
const sameLevel = (boundary: RuleBinding, transfer: RuleBinding) =>
  boundary.kind === 'section.boundary' &&
  transfer.kind === 'section.area-homothety' &&
  cycleKey(boundary.cycle) === cycleKey(transfer.first) &&
  boundary.faces.every((face) => face.includes(transfer.apex));

/** Reorder the image and reference by the same permutation of checked corresponding vertices. */
export function homotheticAreaCycles({ first, second }: AreaHomothety, order?: Cycle) {
  const target = order && cycleKey(order) === cycleKey(first) ? order : first;
  return { target, reference: target.map((point) => second[first.indexOf(point)]) };
}

/** Only the base area actually consumed by the level-cut homothety shares this display order. */
export function homotheticBaseAreaOrder(
  goal: SemanticInference | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
  order?: Cycle,
) {
  if (goal?.binding.kind !== 'section.area-goal' || !order) return;
  const boundaryRef = goal.premises.find(({ claim }) => claim.kind === 'section-boundary');
  const transferRef = goal.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
  const boundary = boundaryRef && inferences.get(boundaryRef.evidence.app)?.binding;
  const transfer = transferRef && inferences.get(transferRef.evidence.app);
  const map = transfer?.binding;
  if (!boundary || !transfer || map?.kind !== 'section.area-homothety' || !sameLevel(boundary, map)) return;
  const base = transfer.premises.find(({ claim }) => claim.kind === 'polygon-area-sq')?.claim;
  if (base?.kind !== 'polygon-area-sq' || cycleKey(base.cycle) !== cycleKey(map.second)) return;
  return { fact: factKey(base), cycle: homotheticAreaCycles(map, order).reference };
}

export function homotheticBaseGroups(view: PresentationView) {
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [transfer] = view.parentsOf(view.root, 'polygon-area-sq');
  if (!boundary || !transfer || !sameLevel(boundary.binding, transfer.binding)) return;
  const plane = view.root.binding.plane;
  const anchors = view
    .parentsOf(boundary, 'in-plane')
    .filter(({ binding }) => binding.kind === 'section.plane-definition' && binding.plane === plane);
  const level = view.bound('position.plane-directions').some(({ binding }) => binding.first === plane || binding.second === plane);
  const [area] = view.parentsOf(transfer, 'polygon-area-sq');
  if (anchors.length === 3 && level && area) return view.stages([boundary], [area], [view.root]);
}

/** A retained face trace both locates the last midpoint and supplies the boundary direction. */
export function homotheticBaseMidpointReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference | undefined,
  { plain, polygon }: Pick<Names, 'plain' | 'polygon'>,
) {
  if (goal?.binding.kind !== 'section.area-goal' || node.introductions.length !== 1) return;
  const parents = goal.premises.map(({ evidence }) => inferences.get(evidence.app)?.binding);
  const boundary = parents.find((binding) => binding?.kind === 'section.boundary');
  const transfer = parents.find((binding) => binding?.kind === 'section.area-homothety');
  if (!boundary || !transfer || transfer.first.length !== 4 || !sameLevel(boundary, transfer)) return;
  const { owner, point } = node.introductions[0];
  const cut = inferences.get(owner)?.binding;
  if (cut?.kind !== 'construction.parallel-intersection') return;
  const thales = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.thales' &&
      binding.apex === transfer.apex &&
      binding.second[0] === cut.through &&
      binding.second[1] === point,
  );
  const converse = node.inferences.find(({ binding }) => binding.kind === 'section.thales-converse' && binding.apex === transfer.apex);
  const imageMatches = (binding: Extract<RuleBinding, { kind: 'section.thales' | 'section.thales-converse' }>) =>
    binding.second.every((p, index) => transfer.second[transfer.first.indexOf(p)] === binding.first[index]);
  const midpoint = (app: SemanticInference, id: string) =>
    app.premises.some(({ claim }) => claim.kind === 'division' && claim.point === id && radEq(claim.t, HALF));
  if (
    thales?.binding.kind !== 'section.thales' ||
    converse?.binding.kind !== 'section.thales-converse' ||
    !imageMatches(thales.binding) ||
    !imageMatches(converse.binding) ||
    !midpoint(thales, cut.through) ||
    !converse.binding.second.every((p) => midpoint(converse, p))
  )
    return;
  const { apex, first: side, second: trace } = thales.binding;
  const { first: otherSide, second: midline } = converse.binding;
  const edge = [apex, side[1]];
  return {
    title: tr('Середина ребра {{0}}', [plain(edge)]),
    note: tr(
      'В треугольнике {{0}} отрезок {{1}} — средняя линия, поэтому {{1}} ∥ {{2}}. В треугольнике {{3}} проведём через {{4}} прямую, параллельную {{5}}. Она делит {{6}} пополам в точке {{7}}, поскольку {{4}} — середина {{8}}.',
      [
        plain([apex, ...otherSide]),
        plain(midline),
        plain(otherSide),
        plain([apex, ...side]),
        plain([cut.through]),
        plain(side),
        plain(edge),
        plain([point]),
        plain([apex, side[0]]),
      ],
    ),
    lines: [
      `${polygon(midline)}\\parallel ${polygon(otherSide)},\\quad ${polygon(trace)}\\parallel ${polygon(side)}`,
      `${polygon([apex, point])}=${polygon([point, side[1]])}`,
    ],
  };
}

/** The shared edge ratios establish the image before its area is measured. */
export function homotheticBaseReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Pick<Names, 'plain' | 'polygon' | 'sectionCycle'> & { plane(id: string, withBrackets?: boolean): string },
) {
  if (goal.binding.kind !== 'section.area-goal') return;
  const plane = goal.binding.plane;
  const contour = node.inferences.find(({ binding }) => binding.kind === 'section.boundary' && binding.plane === plane);
  const boundary = contour?.binding;
  if (!contour || boundary?.kind !== 'section.boundary') return;
  const anchors = contour.premises.filter(({ claim, evidence }) => {
    const source = inferences.get(evidence.app)?.binding;
    return claim.kind === 'in-plane' && source?.kind === 'section.plane-definition' && source.plane === plane;
  });
  if (anchors.length !== 3) return;
  const level = node.inferences.some(
    ({ binding }) => binding.kind === 'position.plane-directions' && (binding.first === plane || binding.second === plane),
  );
  if (!level) return;
  const transfer = goal.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((app) => app?.binding.kind === 'section.area-homothety');
  const map = transfer?.binding;
  if (!transfer || map?.kind !== 'section.area-homothety' || !sameLevel(boundary, map)) return;
  const share = transfer.premises.find(({ claim }) => claim.kind === 'division' && claim.point === map.first[0])?.claim;
  if (share?.kind !== 'division') return;
  const t = share.a === map.apex ? share.t : radSub(RAD_ONE, share.t);
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return;
  if (node.introductions.some(({ point }) => !map.first.includes(point))) return;
  const { plain, polygon } = names;
  const { target, reference } = homotheticAreaCycles(map, names.sectionCycle?.(boundary.cycle));
  const placements = [...node.introductions]
    .sort((a, b) => target.indexOf(a.point) - target.indexOf(b.point))
    .map(({ point }) => {
      const edge = polygon([map.apex, reference[target.indexOf(point)]]);
      return `${polygon([point])}\\in [${edge}],\\quad ${polygon([map.apex, point])}=${radToTex(t)}\\cdot ${edge}`;
    });
  return {
    title: tr('Сечение как образ основания'),
    note: tr(
      'Гомотетия с центром {{0}} и коэффициентом {{1}} переводит {{2}} в {{3}}. Плоскость образа содержит три данные неколлинеарные точки и совпадает с секущей плоскостью. Стороны образа лежат в боковых гранях.',
      [plain([map.apex]), radToPlain(t), plain(reference), plain(target)],
    ),
    lines: [...placements, `\\text{${tr('многогранник')}}\\cap ${names.plane(plane, true)}=${polygon(target)}`],
  };
}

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
