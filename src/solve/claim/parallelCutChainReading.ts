/** Each proved Thales placement of a serial face walk belongs with its own drawing. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radFromRat, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView, type PresentationView } from '../planning/techniques/presentationView';
import { isoscelesTrapezoidRoles } from '../rules/isoscelesTrapezoidAltitude';
import { sameLine } from '../rules/pilotIncidence';
import { directedScaleValue } from '../rules/sectionRatios';
import { namedIsoscelesHeight } from './prismTrapezoidReading';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, ReplayedProof, RuleBinding, Triple } from './types';

type Division = Extract<Claim, { kind: 'division' }>;
type Length = Extract<Claim, { kind: 'length-sq' }>;
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
const from = (d: Division, apex: string) => (d.a === apex ? d.t : radSub(RAD_ONE, d.t));

function nativeParallelCuts<T extends { readonly binding: RuleBinding }>(steps: readonly T[], plane: string, endpoint?: string) {
  const cuts = steps.flatMap((draw) => {
    const { binding } = draw;
    if (binding.kind !== 'construction.parallel-intersection') return [];
    const { point, through, direction, carrier } = binding;
    const theorem = steps.find(
      ({ binding }) =>
        binding.kind === 'section.thales' &&
        binding.second[0] === through &&
        binding.second[1] === point &&
        sameLine(binding.first, direction) &&
        sameLine([binding.apex, binding.first[1]], carrier),
    );
    const membership = steps.find(
      ({ binding }) =>
        binding.kind === 'section.parallel-membership' &&
        binding.plane === plane &&
        binding.point === point &&
        binding.through === through &&
        sameLine(binding.direction, direction),
    );
    return theorem && membership ? [{ draw, theorem, membership, binding }] : [];
  });
  if (cuts.length !== 3) return;
  const start = cuts.find(({ binding }) => !cuts.some((other) => other.binding.point === binding.through));
  const middle = start && cuts.find(({ binding }) => binding.through === start.binding.point);
  const end = middle && cuts.find(({ binding }) => binding.through === middle.binding.point);
  if (
    !start ||
    !middle ||
    !end ||
    end === start ||
    !sameLine(start.binding.direction, end.binding.direction) ||
    sameLine(start.binding.direction, middle.binding.direction) ||
    (endpoint !== undefined && end.binding.point !== endpoint)
  )
    return;
  return [start, middle, end] as const;
}

export function parallelCutRatioGroups(view: PresentationView) {
  const root = view.root.binding;
  if (root.kind !== 'measure.trace-meeting' || root.measure !== 'ratio') return;
  const cuts = nativeParallelCuts(view.proof.applications, root.plane, root.point);
  if (!cuts) return;
  const groups = view.stages(...cuts.map(({ draw, theorem, membership }) => [draw, theorem, membership]), [view.root]);
  if (groups.length === 4 && groups.slice(0, 3).every((stage) => view.introductions(stage) === 1)) return groups;
}

/** The corner names in a ratio proof belong to the lesson order, independent of a whole contour's cyclic order. */
export function parallelCutRatioNames(proof: ReplayedProof, names: Readonly<Record<string, string>>) {
  const view = presentationView(proof);
  const root = view.root.binding;
  if (root.kind !== 'measure.trace-meeting' || root.measure !== 'ratio') return names;
  const cuts = nativeParallelCuts(proof.applications, root.plane, root.point);
  if (!cuts) return names;
  const [first, second] = cuts.map(({ binding }) => binding.point);
  const indexed = [names[first], names[second]].map((name) => /^P(\d+)$/.exec(name ?? '')?.[1]);
  return indexed.every((index) => index !== undefined) && Number(indexed[0]) > Number(indexed[1])
    ? { ...names, [first]: names[second], [second]: names[first] }
    : names;
}

export function parallelCutTrapezoidGroups(view: PresentationView) {
  const root = view.root.binding;
  if (root.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const area = view.parentsOf(view.root, 'polygon-area-sq').find(({ binding }) => binding.kind === 'section.area-parallel-bases');
  if (boundary?.binding.kind !== 'section.boundary' || boundary.binding.cycle.length !== 4 || !area) return;
  const cuts = nativeParallelCuts(view.proof.applications, root.plane);
  if (!cuts || ![cuts[0].binding.through, ...cuts.map(({ binding }) => binding.point)].every((p) => root.cycle.includes(p))) return;
  const altitude = view.parentsOf(area, 'length-sq').find(({ binding }) => binding.kind === 'metric.isosceles-trapezoid-altitude');
  if (altitude?.binding.kind !== 'metric.isosceles-trapezoid-altitude') return;
  const roles = isoscelesTrapezoidRoles(altitude.binding);
  if (!roles) return;
  const legs = [
    ...new Set(
      altitude.premises.flatMap(({ app, output }) => {
        const producer = view.archive.get(app)!;
        const claim = producer.outputs[output];
        return claim.kind === 'length-sq' && roles.legs.some((edge) => sameLine(edge, claim.segment)) ? [producer] : [];
      }),
    ),
  ];
  if (!legs.length) return;
  const groups = view.stages(
    ...cuts.map(({ draw, theorem, membership }) => [draw, theorem, membership]),
    [boundary],
    legs,
    [altitude],
    [view.root],
  );
  if (groups.slice(0, 3).every((stage) => view.introductions(stage) === 1)) return groups;
}

type Names = {
  plain(ids: readonly string[]): string;
  polygon(ids: readonly string[]): string;
  plainPlane(id: string): string;
};

function originalDivisions(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  const facts: Division[] = [];
  const seen = new Set<string>();
  const visit = (current: SemanticInference) => {
    if (seen.has(current.owner)) return;
    seen.add(current.owner);
    for (const { claim, evidence } of current.premises) {
      if (claim.kind === 'division') facts.push(claim);
      const parent = inferences.get(evidence.app);
      if (parent) visit(parent);
    }
  };
  visit(inference);
  return facts;
}

/** State corresponding side lengths once when exact SAS already carries one cosine result to both legs. */
function equalLegsReading(node: SemanticExplanationNode, inferences: ReadonlyMap<string, SemanticInference>, names: Names) {
  if (node.introductions.length || node.inferences.some(({ binding }) => binding.kind === 'metric.isosceles-trapezoid-altitude')) return;
  const rule = node.inferences.find(({ binding }) => binding.kind === 'metric.congruent-corner-cuts');
  if (rule?.binding.kind !== 'metric.congruent-corner-cuts') return;
  const height = [...inferences.values()].find(
    ({ binding, premises }) =>
      binding.kind === 'metric.isosceles-trapezoid-altitude' && premises.some(({ evidence }) => evidence.app === rule.owner),
  );
  if (!height) return;
  const { carriers, chords } = rule.binding;
  const facts = rule.premises.map(({ claim }) => claim);
  const sides = carriers.map(([apex, ...ends], i) =>
    ends.map((end, j) => {
      const point = chords[i][j];
      const d = facts.find(
        (claim): claim is Division => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], [apex, end]),
      );
      const native = facts.find((claim): claim is Length => claim.kind === 'length-sq' && sameLine(claim.segment, [apex, end]));
      return d && native && radMul(radSquare(from(d, apex)), native.value);
    }),
  );
  const [first, second] = sides[0];
  if (!first || !second || !sides[1][0] || !sides[1][1] || !radEq(first, sides[1][0]) || !radEq(second, sides[1][1])) return;
  const lengths = node.assertions.flatMap(({ evidence, claim }) =>
    evidence.app === rule.owner && claim.kind === 'length-sq' ? [claim] : [],
  );
  if (lengths.length !== 2 || !radEq(lengths[0].value, lengths[1].value)) return;
  const { polygon, plain } = names;
  const triangles = carriers.map(([apex], i): Triple => [chords[i][0], apex, chords[i][1]]);
  const edge = (i: number, j: number) => polygon([carriers[i][0], chords[i][j]]);
  const [leg, other] = chords.map(polygon);
  const [a, b] = [rootValue(first), rootValue(second)];
  return {
    title: tr('Боковые стороны трапеции'),
    note: tr(
      'Грани {{0}} и {{1}} равносторонние. По найденным долям соответствующие стороны вырезанных треугольников равны. Углы между ними равны 60°, поэтому треугольники {{2}} и {{3}} равны. Находим боковую сторону по теореме косинусов.',
      [...carriers.map(plain), ...triangles.map(plain)],
    ),
    lines: [
      `${edge(0, 0)}=${edge(1, 0)}=${a.tex},\\quad ${edge(0, 1)}=${edge(1, 1)}=${b.tex}`,
      `${triangles.map((triangle) => `\\angle ${polygon(triangle)}`).join('=')}=60^\\circ`,
      `${leg}^2=${edge(0, 0)}^2+${edge(0, 1)}^2-2\\cdot ${edge(0, 0)}\\cdot ${edge(0, 1)}\\cos 60^\\circ`,
      `${leg}^2=${valueInContextTex(a, 'power-base')}^2+${valueInContextTex(b, 'power-base')}^2-${valueInContextTex(a, 'factor')}\\cdot ${valueInContextTex(b, 'factor')}=${radToTex(lengths[0].value)}`,
      `${leg}=${other}=${rootValue(lengths[0].value).tex}`,
    ],
    triangles,
  };
}

function trapezoidHeightReading(node: SemanticExplanationNode, inferences: ReadonlyMap<string, SemanticInference>, names: Names) {
  if (node.introductions.length !== 1) return;
  const foot = inferences.get(node.introductions[0].owner)?.binding;
  const theorem = node.inferences.find(({ binding }) => binding.kind === 'metric.isosceles-trapezoid-altitude');
  if (foot?.kind !== 'construction.foot-line' || theorem?.binding.kind !== 'metric.isosceles-trapezoid-altitude') return;
  const { vertex, bases } = theorem.binding;
  if (vertex !== foot.point || theorem.binding.foot !== foot.foot || !sameLine(foot.line, bases[0])) return;
  const length = node.assertions
    .map(({ claim }) => claim)
    .find((claim): claim is Length => claim.kind === 'length-sq' && sameLine(claim.segment, [vertex, foot.foot]));
  if (!length) return;
  const height = namedIsoscelesHeight(theorem, length, names.polygon);
  if (!height) return;
  const amounts = bases.map((base) => {
    const source = theorem.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, base));
    const measure = source && inferences.get(source.evidence.app);
    if (measure?.binding.kind !== 'section.scale-length' || source?.claim.kind !== 'length-sq' || !node.owners.includes(measure.owner))
      return;
    const { first, second } = measure.binding;
    const factor = measure.premises
      .flatMap(({ claim }) =>
        claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments' ? [directedScaleValue(claim, first, second)] : [],
      )
      .find((value) => value && radSign(value) > 0);
    if (!factor) return;
    return `${names.polygon(base)}=${radToTex(factor)}\\cdot ${names.polygon(second)}=${rootValue(source.claim.value).tex}`;
  });
  if (!amounts[0] || !amounts[1]) return;
  return {
    title: tr('Высота трапеции'),
    note: tr(
      'Параллельные стороны имеют разные длины, а боковые стороны равны. В этой равнобедренной трапеции опустим из {{0}} перпендикуляр на основание {{1}}. Обозначим его основание {{2}}. Отступ на большем основании равен полуразности оснований.',
      [names.plain([vertex]), names.plain(bases[0]), names.plain([foot.foot])],
    ),
    lines: [
      `${names.polygon([vertex, foot.foot])}\\perp ${names.polygon(bases[0])},\\quad ${names.polygon([foot.foot])}\\in ${names.polygon(bases[0])}`,
      amounts[0],
      amounts[1],
      ...height,
    ],
  };
}

export function parallelCutChainReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SemanticInference | undefined,
  names: Names,
) {
  const goal = root?.binding;
  if (goal?.kind !== 'section.area-goal' && (goal?.kind !== 'measure.trace-meeting' || goal.measure !== 'ratio')) return;
  if (
    !node.inferences.some(
      ({ binding }) =>
        binding.kind === 'section.thales' ||
        binding.kind === 'metric.congruent-corner-cuts' ||
        binding.kind === 'metric.isosceles-trapezoid-altitude',
    )
  )
    return;
  const cuts = nativeParallelCuts([...inferences.values()], goal.plane, goal.kind === 'measure.trace-meeting' ? goal.point : undefined);
  if (!cuts) return;
  if (goal.kind === 'section.area-goal') {
    const metric = equalLegsReading(node, inferences, names) ?? trapezoidHeightReading(node, inferences, names);
    if (metric) return metric;
  }
  if (node.introductions.length !== 1) return;
  const cut = cuts.find(
    ({ draw, theorem, membership }) =>
      draw.owner === node.introductions[0].owner && node.owners.includes(theorem.owner) && node.owners.includes(membership.owner),
  );
  if (!cut || cut.theorem.binding.kind !== 'section.thales') return;
  const { point, through, direction, carrier, plane } = cut.binding;
  const {
    apex,
    first: [near, far],
  } = cut.theorem.binding;
  const premises = cut.theorem.premises.map(({ claim }) => claim);
  const before = premises.find(
    (claim): claim is Division => claim.kind === 'division' && claim.point === through && sameLine([claim.a, claim.b], [apex, near]),
  );
  const after = node.assertions.find(
    ({ evidence, claim }) =>
      evidence.app === cut.theorem.owner && claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], carrier),
  )?.claim;
  if (!before || after?.kind !== 'division') return;
  const t = from(before, apex);
  if (!interior(t) || !radEq(t, from(after, apex))) return;
  const facts = originalDivisions(cut.theorem, inferences);
  const reversed = facts.find((d) => d.point === through && d.a === near && d.b === apex && radEq(from(d, apex), t));
  const parentSide = facts.find((d) => d.point === through && [d.a, d.b].includes(apex) && !sameLine([d.a, d.b], [apex, near]));
  const old = parentSide && facts.find((d) => d.point === near && sameLine([d.a, d.b], [parentSide.a, parentSide.b]));
  const x = parentSide && from(parentSide, apex);
  const y = old && from(old, apex);
  const whole = parentSide && (parentSide.a === apex ? parentSide.b : parentSide.a);
  const quotient = x && y && interior(x) && interior(y) && radDiv(x, y);
  const { plain, polygon } = names;
  const ratio = (a: string, b: string, c: string) => `\\dfrac{${polygon([a, b])}}{${polygon([a, c])}}`;
  const value = (d: Division, measuredFrom: string) =>
    d.a === measuredFrom || radEq(d.t, from(d, measuredFrom)) ? radToTex(d.t) : `1-${radToTex(d.t)}=${radToTex(from(d, measuredFrom))}`;
  const triangles: readonly Triple[] = [
    [apex, through, point],
    [apex, near, far],
  ];
  const half = radEq(t, radFromRat(rat(1, 2)));
  const substitution =
    quotient && radEq(quotient, t) && whole && x && y && parentSide && old
      ? {
          facts: [`${ratio(apex, through, whole)}=${value(parentSide, apex)},\\quad ${ratio(apex, near, whole)}=${value(old, apex)}`],
          t: `${radToTex(x)}:${radToTex(y)}=${radToTex(t)}`,
        }
      : { facts: [], t: value(reversed ?? before, apex) };
  return {
    title: tr('След в плоскости ({{0}})', [names.plainPlane(plane)]),
    note: `${tr(
      'Через {{0}} проводим в плоскости ({{1}}) прямую, параллельную {{2}}, до пересечения с {{3}} в {{4}}. Эта прямая лежит в секущей плоскости, поскольку {{0}} принадлежит ей и она параллельна направлению {{2}}.',
      [plain([through]), names.plainPlane(plane), plain(direction), plain(carrier), plain([point])],
    )} ${
      half
        ? tr('В треугольнике {{0}} это средняя линия, поскольку {{1}} — середина стороны.', [plain(triangles[1]), plain([through])])
        : tr('Треугольники {{0}} и {{1}} подобны по двум углам.', triangles.map(plain))
    }`,
    lines: [
      `${polygon([through, point])}\\parallel ${polygon(direction)},\\quad ${polygon([point])}\\in[${polygon(carrier)}]`,
      ...substitution.facts,
      ...(half ? [] : [`\\triangle ${polygon(triangles[0])}\\sim\\triangle ${polygon(triangles[1])}`]),
      `${ratio(apex, point, far)}=${ratio(apex, through, near)}=${substitution.t}`,
    ],
    triangles,
  };
}
