import { rightTriangleSectionGroups } from './sectionRightTriangleReading';
/** A face trace is one drawing action together with the proof that its intersection hits the named edge or extension. */
import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAbs, radDiv, radEq, radFromRat, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { directedScaleValue } from '../rules/sectionRatios';
import { interiorCevians } from './interiorCevians';
import { menelausReading } from './menelausReading';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef, ReplayedProof } from './types';

const placementRules = new Set([
  'section.parallelogram-trace-division',
  'section.menelaus',
  'section.scale-as-division',
  'section.translated-chord-intercept',
]);

/** Complete each face cut before moving from the boundary to angle and projection work. */
function projectedMidpointTraceGroups(proof: ReplayedProof) {
  const view = presentationView(proof);
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [projection] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || projection?.binding.kind !== 'section.area-projection') return;
  const half = radFromRat(rat(1, 2));
  const cuts = view
    .parentsOf(boundary, 'division')
    .filter(
      (app) =>
        app.binding.kind === 'section.parallelogram-trace-division' &&
        app.outputs.some((claim) => claim.kind === 'division' && radEq(claim.t, half)),
    );
  if (cuts.length !== 2) return;
  const extensions = cuts.map((app) => view.parentsOf(app, 'division').find((parent) => parent.rule === 'regular.transversal-division'));
  if (!extensions[0] || !extensions[1] || extensions[0] === extensions[1]) return;
  const lead = view.parentsOf(boundary, 'in-plane').find((app) => app.binding.kind === 'section.parallel-membership');
  if (lead?.binding.kind !== 'section.parallel-membership') return;
  const edge = [lead.binding.through, lead.binding.point];
  const first = extensions.findIndex((app) => {
    const binding = app?.binding;
    return (
      binding?.kind === 'regular.transversal-division' &&
      [binding.first, binding.second].some((line) => edge.every((point) => line.includes(point)))
    );
  });
  if (first < 0) return;
  const [planes] = view.parentsOf(projection, 'angle');
  const [linear] = planes ? view.parentsOf(planes, 'angle') : [];
  const [angle] = linear ? view.parentsOf(linear, 'angle') : [];
  const [base] = view.parentsOf(projection, 'polygon-area-sq');
  if (linear?.binding.kind !== 'angle.linear-dihedral' || angle?.binding.kind !== 'angle.right-ratio' || !base) return;
  const geometry = view.parents(linear).filter((app) => app.id !== angle.id);
  const feet = view.parentsOf(projection, 'foot-plane');
  return view.stages(
    [lead, extensions[first]!],
    [cuts[first]],
    [extensions[1 - first]!],
    [cuts[1 - first]],
    [boundary],
    geometry,
    [angle],
    [base],
    feet,
    [view.root],
  );
}

export function traceConstructionGroups(proof: ReplayedProof, ancestry: ReadonlyMap<string, ReadonlySet<string>>) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.binding;
  const homothetic =
    root?.kind === 'section.kind-goal' &&
    root.value === 'isosceles-triangle' &&
    proof.applications.some((app) => app.rule === 'section.homothetic-lateral-edges');
  if (root?.kind === 'section.area-goal') return rightTriangleSectionGroups(proof) ?? projectedMidpointTraceGroups(proof);
  if (root?.kind !== 'section.boundary' && !homothetic) return;
  const constructions = proof.applications.filter((app) => app.introduces.length);
  if (!constructions.length) return;
  const assigned = new Set<string>();
  const groups: string[][] = [];
  // A trace on the first face is useful before its parallel on the opposite face, even when their
  // intersection points depend only on the same two earlier points.
  const pending = new Set(constructions.map((app) => app.id));
  while (pending.size) {
    const ready = constructions.filter(
      (app) => pending.has(app.id) && ![...(ancestry.get(app.id) ?? [])].some((parent) => pending.has(parent)),
    );
    const construction = ready.find((app) => app.rule === 'construction.line-intersection') ?? ready[0];
    if (!construction) return;
    pending.delete(construction.id);
    const b = construction.binding;
    if (b.kind !== 'construction.line-intersection' && b.kind !== 'construction.parallel-intersection') return;
    const placements = proof.applications.filter(
      (app) =>
        (homothetic ? app.rule === 'section.thales' : placementRules.has(app.rule)) &&
        app.outputs.some((claim) => claim.kind === 'division' && claim.point === b.point),
    );
    if (placements.length !== 1) return;
    const membership = proof.applications.filter((app) =>
      app.outputs.some((claim) => claim.kind === 'in-plane' && claim.point === b.point && claim.plane === root.plane),
    );
    const needed = new Set([construction, placements[0], ...membership].flatMap((app) => [app.id, ...(ancestry.get(app.id) ?? [])]));
    const stage = proof.applications.filter((app) => needed.has(app.id) && !assigned.has(app.id));
    if (stage.filter((app) => app.introduces.length).length !== 1) return;
    groups.push(stage.map((app) => app.id));
    for (const app of stage) assigned.add(app.id);
  }
  groups.push(proof.applications.filter((app) => !assigned.has(app.id)).map((app) => app.id));
  return groups;
}

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plainPlane(id: string): string;
};
type Division = Extract<Claim, { kind: 'division' }>;
function share(premises: readonly Claim[], point: string, a: string, b: string) {
  const division = premises.find(
    (claim): claim is Division =>
      claim.kind === 'division' && claim.point === point && [claim.a, claim.b].includes(a) && [claim.a, claim.b].includes(b),
  );
  return division && (division.a === a ? division.t : radSub(RAD_ONE, division.t));
}
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
function signedScale(inference: SemanticInference, first: LineRef, second: LineRef) {
  for (const { claim } of inference.premises) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    const value = directedScaleValue(claim, first, second);
    if (value) return value;
  }
}

function scale(inference: SemanticInference, first: LineRef, second: LineRef) {
  const value = signedScale(inference, first, second);
  return value && radAbs(value);
}

export function traceConstructionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
) {
  const boundary = root && inferences.get(root.app);
  if (boundary?.binding.kind !== 'section.boundary') return;
  const { plain, polygon } = names;
  const frac = (up: string, down: string) => `\\dfrac{${up}}{${down}}`;
  const ratio = (first: LineRef, second: LineRef) => frac(polygon(first), polygon(second));
  if (
    node.introductions.length !== 1 ||
    node.owners.includes(boundary.owner) ||
    node.inferences.filter((i) => placementRules.has(i.rule)).length !== 1
  )
    return;
  const { point, owner } = node.introductions[0];
  const construct = inferences.get(owner)?.binding;
  const result = node.assertions.find(
    ({ evidence, claim }) => claim.kind === 'division' && claim.point === point && placementRules.has(inferences.get(evidence.app)!.rule),
  );
  const argument = result && inferences.get(result.evidence.app);
  if (!argument || result?.claim.kind !== 'division') return;
  const d = result.claim,
    b = argument.binding;
  const premises = argument.premises.map(({ claim }) => claim);
  const consumers = [...inferences.values()].filter((i) =>
    i.premises.some(({ evidence }) => evidence.app === argument.owner && evidence.output === result.evidence.output),
  );
  if (construct?.kind === 'construction.line-intersection') {
    const meet = `${polygon([point])}=${polygon(construct.first)}\\cap ${polygon(construct.second)}`;
    if (b.kind === 'section.parallelogram-trace-division' && b.mode === 'adjacent') {
      const [a, c, z, e] = b.cycle;
      const p = share(premises, b.first, a, c),
        q = share(premises, b.second, a, e);
      if (d.a !== c || d.b !== z || !p || !q || !interior(p) || !interior(q) || radSign(d.t) >= 0) return;
      const leg = radDiv(radSub(RAD_ONE, p), p);
      if (!leg || !radEq(radMul(leg, q), radAbs(d.t))) return;
      return {
        title: tr('Вспомогательная точка за ребром {{0}}', [plain([z, c])]),
        note: tr(
          'Продлим {{0}} за {{1}} и ребро {{2}} за {{3}} до пересечения в {{4}}. Противоположные стороны параллелограмма {{5}} параллельны и равны, поэтому подобие треугольников даёт отношение {{3}}{{4}} к длине ребра {{2}}.',
          [plain([b.second, b.first]), plain([b.first]), plain([z, c]), plain([c]), plain([point]), plain(b.cycle)],
        ),
        lines: [
          `${meet},\\quad ${polygon([c])}\\in [${polygon([z, point])}]`,
          `\\triangle ${polygon([c, b.first, point])}\\sim\\triangle ${polygon([a, b.first, b.second])}`,
          `${ratio([c, point], [c, z])}=${ratio([c, b.first], [b.first, a])}\\cdot${ratio([a, b.second], [a, e])}=${valueInContextTex(leg, 'factor')}\\cdot${valueInContextTex(q, 'factor')}=${radToTex(radAbs(d.t))}`,
        ],
      };
    }
    if (b.kind === 'section.parallelogram-trace-division' && b.mode === 'opposite' && interior(d.t)) {
      const [a, c, z, e] = b.cycle;
      const p = share(premises, b.first, a, c),
        q = share(premises, b.second, e, z);
      if (!p || !q || radSign(p) * radSign(q) !== -1) return;
      const [external, near, internal, far, outer, inner, edgeShare] =
        radSign(p) < 0
          ? ([b.first, a, b.second, e, radAbs(p), q, d.t] as const)
          : ([b.second, e, b.first, a, radAbs(q), p, radSub(RAD_ONE, d.t)] as const);
      const relative = radDiv(outer, inner);
      if (!relative) return;
      return {
        title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
        note: tr(
          'Проведём след {{0}}. Точки {{1}} и {{2}} лежат по разные стороны от {{3}}. Параллельные {{4}} и {{5}} дают подобие треугольников {{6}} и {{7}}. Положительные части ребра складываются в {{3}}.',
          [
            plain(construct.first),
            plain([external]),
            plain([internal]),
            plain([near, far]),
            plain([external, near]),
            plain([internal, far]),
            plain([external, near, point]),
            plain([internal, far, point]),
          ],
        ),
        lines: [
          `${meet},\\quad ${polygon([point])}\\in [${polygon([near, far])}]`,
          `\\triangle ${polygon([external, near, point])}\\sim\\triangle ${polygon([internal, far, point])}`,
          `${ratio([near, point], [far, point])}=${ratio([near, external], [far, internal])}=${frac(radToTex(outer), radToTex(inner))}=${radToTex(relative)}`,
          `\\dfrac{\\overline{${polygon([near, point])}}}{\\overline{${polygon([near, far])}}}=${frac(radToTex(relative), radToTex(relative) + '+1')}=${radToTex(edgeShare)}`,
        ],
      };
    }
    if (b.kind === 'section.menelaus') {
      const crossing = interiorCevians(
        b,
        premises,
        d,
        consumers.map((i) => i.rule),
      );
      if (crossing) {
        const { end, vertex, middle, inner, outer, target } = crossing;
        return {
          title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
          note: tr(
            'Проведём {{0}}. В треугольнике {{1}} отрезки {{0}} и {{2}} соединяют две вершины с внутренними точками противоположных сторон, поэтому пересекаются внутри треугольника. Их пересечение {{3}} лежит на ребре {{2}}.',
            [plain([outer, inner]), plain([end, vertex, outer]), plain([end, middle]), plain([target])],
          ),
          lines: [
            `${polygon([inner])}\\in [${polygon([end, vertex])}],\\quad ${polygon([middle])}\\in [${polygon([vertex, outer])}]`,
            `${meet},\\quad ${polygon([target])}\\in [${polygon([end, middle])}]`,
          ],
        };
      }
      const reading = menelausReading(b, premises, d, names);
      if (!reading || !interior(d.t)) return;
      return {
        title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
        note: tr(
          'Проведём {{0}} через две точки секущей плоскости и отметим пересечение {{1}} с ребром {{2}}. По теореме Менелая в треугольнике {{3}} найдём отношение частей ребра.',
          [plain(construct.first), plain([point]), plain(construct.second), plain(b.triangle)],
        ),
        lines: [meet, ...reading.rows],
      };
    }
  }
  if (construct?.kind !== 'construction.parallel-intersection' || b.kind !== 'section.scale-as-division' || !interior(d.t)) return;
  const composition = inferences.get(argument.premises[0].evidence.app);
  if (composition?.binding.kind !== 'section.scale-compose') return;
  const triangle = composition.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((i) => i?.binding.kind === 'section.triangle-scale');
  const similarity = triangle?.binding;
  if (!triangle || similarity?.kind !== 'section.triangle-scale') return;
  const { first, second, via } = composition.binding;
  const sideRatio = scale(composition, first, via),
    edgeRatio = scale(composition, via, second);
  const known = triangle.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((i) => i?.binding.kind === 'section.scale-compose');
  if (!sideRatio || !edgeRatio || !radEq(radMul(sideRatio, edgeRatio), d.t) || known?.binding.kind !== 'section.scale-compose') return;
  const reference = known.binding.via;
  const upper = scale(known, similarity.knownFirst, reference),
    lower = scale(known, similarity.knownSecond, reference);
  if (!upper || !lower || !radEq(upper, radMul(lower, sideRatio))) return;
  const transfer = inferences.get(
    inferences.get(owner)!.premises.find(({ claim }) => claim.kind === 'direction-in-plane')?.evidence.app ?? '',
  )?.binding;
  if (transfer?.kind !== 'section.plane-direction-transfer' || transfer.second !== construct.plane) return;
  // The theorem transports a direction even between coincident planes. Distinct disjoint native faces justify strict parallelism.
  const nativeFace = (plane: string) =>
    [...inferences.values()].map((i) => i.binding).find((b) => b.kind === 'section.native-face' && b.plane === plane);
  const sourceFace = nativeFace(transfer.first),
    targetFace = nativeFace(transfer.second);
  if (
    sourceFace?.kind !== 'section.native-face' ||
    targetFace?.kind !== 'section.native-face' ||
    sourceFace.cycle.some((id) => targetFace.cycle.includes(id))
  )
    return;
  const title = tr('Параллельный след в плоскости ({{0}})', [names.plainPlane(construct.plane)]);
  const trace = `${polygon([construct.through, point])}\\parallel ${polygon(construct.direction)},\\quad ${polygon([point])}\\in ${polygon(construct.carrier)}`;
  const similar = `\\triangle ${polygon(similarity.first)}\\sim\\triangle ${polygon(similarity.second)}`;
  const knownSides = `${ratio(similarity.knownFirst, reference)}=${radToTex(upper)},\\quad ${ratio(similarity.knownSecond, reference)}=${radToTex(lower)}`;
  const forward = signedScale(composition, first, via),
    along = signedScale(composition, via, second);
  if (
    consumers.length === 1 &&
    consumers[0].owner === boundary.owner &&
    forward &&
    along &&
    interior(forward) &&
    interior(along) &&
    first[0] === d.a &&
    first[1] === point &&
    second[0] === d.a &&
    second[1] === d.b
  ) {
    return {
      title,
      note: tr(
        'Параллельные плоскости ({{0}}) и ({{1}}) дают параллельные следы. Через {{2}} проведём параллель к {{3}} до пересечения с {{4}} в точке {{5}}. Соответственные стороны треугольников сонаправлены, поэтому {{5}} лежит на луче {{4}}. По подобию отрезок от начала луча до {{5}} короче ребра.',
        [
          names.plainPlane(transfer.first),
          names.plainPlane(construct.plane),
          plain([construct.through]),
          plain(construct.direction),
          plain(second),
          plain([point]),
        ],
      ),
      lines: [
        trace,
        similar,
        knownSides,
        `${ratio(first, via)}=${ratio(similarity.knownFirst, similarity.knownSecond)}=${radToTex(sideRatio)}`,
        `${polygon(first)}<${polygon(via)}=${valueInContextTex(edgeRatio, 'factor')}\\cdot ${polygon(second)},\\quad ${polygon([point])}\\in [${polygon(second)}]`,
      ],
    };
  }
  return {
    title,
    note: tr(
      'Плоскости ({{0}}) и ({{1}}) параллельны, поэтому параллельны и их следы. Через {{2}} проведём прямую, параллельную {{3}}, до пересечения с {{4}} в {{5}}. Соответственные стороны двух треугольников параллельны. Подобие даёт долю ребра, меньшую единицы.',
      [
        names.plainPlane(transfer.first),
        names.plainPlane(construct.plane),
        plain([construct.through]),
        plain(construct.direction),
        plain(construct.carrier),
        plain([point]),
      ],
    ),
    lines: [
      trace,
      similar,
      knownSides,
      `${ratio(first, via)}=${ratio(similarity.knownFirst, similarity.knownSecond)}=${frac(radToTex(upper), radToTex(lower))}=${radToTex(sideRatio)}`,
      `${ratio(first, second)}=${ratio(first, via)}\\cdot${ratio(via, second)}=${valueInContextTex(sideRatio, 'factor')}\\cdot${valueInContextTex(edgeRatio, 'factor')}=${radToTex(d.t)}`,
    ],
  };
}
