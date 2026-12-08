import type { PresentationView } from '../planning/techniques/presentationView';
import { tr } from '../../i18n/messages';
import { radEq, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, LineRef } from './types';

/** Follow a section's base–altitude proof through its checked planar projection and metric ports. */
export function cornerCutAltitudeReading(view: PresentationView) {
  const { root } = view;
  if (root.binding.kind !== 'section.area-goal' || root.binding.cycle.length !== 3) return;
  const boundary = view.parentsOf(root, 'section-boundary')[0];
  const polygonArea = view.parentsOf(root, 'polygon-area-sq').find(({ binding }) => binding.kind === 'area.triangle-polygon');
  const area = polygonArea && view.parentsOf(polygonArea, 'triangle-area-sq')[0];
  if (!boundary || area?.binding.kind !== 'area.base-altitude') return;
  const { vertex, foot } = area.binding;
  const three = view.parentsOf(area, 'orthogonal-directions')[0];
  if (three?.binding.kind !== 'perpendicular.three' || three.binding.point !== vertex || three.binding.foot !== foot) return;
  const { projection, line } = three.binding;
  const draw = view.parentsOf(three, 'foot-line').find(({ binding }) => binding.kind === 'construction.foot-line');
  const height = view
    .parentsOf(area, 'length-sq')
    .find(
      ({ binding }) =>
        binding.kind === 'metric.pythagoras' && binding.at === projection && sameLine([binding.a, binding.b], [vertex, foot]),
    );
  const planar =
    height &&
    view
      .parentsOf(height, 'length-sq')
      .find(
        ({ binding }) =>
          binding.kind === 'metric.right-triangle-altitude' &&
          binding.at === projection &&
          binding.foot === foot &&
          sameLine([binding.a, binding.b], line),
      );
  if (!draw || !height || !planar) return;
  const base = view
    .parentsOf(planar, 'length-sq')
    .find(({ binding }) => binding.kind === 'metric.pythagoras' && binding.at === projection && sameLine([binding.a, binding.b], line));
  return base && { boundary, three, draw, base, planar, height };
}

/** Complete the contour before introducing the projected altitude. */
export function cornerCutAltitudeStages(view: PresentationView, roles: NonNullable<ReturnType<typeof cornerCutAltitudeReading>>) {
  const { boundary, three, base, planar, height } = roles;
  const support = view.stages([boundary])[0];
  const constructions = view.apps('construction.parallel-intersection').filter(({ id }) => support.includes(id));
  const shares = view.apps('section.thales').filter(({ id }) => support.includes(id));
  const openings = [
    [[boundary]],
    ...(constructions.length === 1
      ? [
          [constructions, [boundary]],
          [[...constructions, ...shares], [boundary]],
          [constructions, shares, [boundary]],
        ]
      : []),
  ];
  return openings.flatMap((opening) => [
    view.stages(...opening, [three], [planar], [view.root]),
    view.stages(...opening, [three], [planar], [height], [view.root]),
    view.stages(...opening, [three], [base], [planar, height], [view.root]),
  ]);
}

/** Introduce the planar foot where the checked three-perpendiculars theorem identifies the spatial altitude. */
export function cornerCutAltitudeParagraph(
  node: SemanticExplanationNode,
  root: SemanticInference | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
  names: { line(segment: LineRef): string; plain(points: readonly string[]): string; plane(id: string, withBrackets?: boolean): string },
) {
  if (root?.binding.kind !== 'section.area-goal' || root.binding.cycle.length !== 3) return;
  const owner = (child: SemanticInference | undefined, port: Claim['kind']) =>
    inferences.get(child?.premises.find(({ claim }) => claim.kind === port)?.evidence.app ?? '');
  const area = owner(owner(root, 'polygon-area-sq'), 'triangle-area-sq');
  if (area?.binding.kind !== 'area.base-altitude') return;
  const theorem = owner(area, 'orthogonal-directions');
  const projection = owner(theorem, 'foot-plane');
  if (theorem?.binding.kind !== 'perpendicular.three' || projection?.binding.kind !== 'projection.foot-plane') return;
  const { point, projection: corner, foot, plane, line: base } = theorem.binding;
  if (
    !node.owners.includes(theorem.owner) ||
    !node.owners.includes(projection.owner) ||
    node.introductions.length !== 1 ||
    node.introductions[0].point !== foot ||
    node.assertions.some(
      ({ claim, evidence }) => claim.kind.endsWith('-sq') && inferences.get(evidence.app)?.binding.kind !== 'source.admit',
    ) ||
    node.inferences.some(({ binding }) => binding.kind === 'section.boundary')
  )
    return;
  const { line, plain } = names;
  return {
    title: tr('Высота треугольного сечения'),
    note: tr(
      'Прямая {{0}} перпендикулярна плоскости грани, поэтому {{1}} — проекция {{2}}. Из {{1}} опустим перпендикуляр на {{3}} и обозначим его основание через {{4}}. По теореме о трёх перпендикулярах {{5}} — высота сечения.',
      [plain([point, corner]), plain([corner]), plain([point]), plain(base), plain([foot]), plain([point, foot])],
    ),
    lines: [
      `${line([point, corner])}\\perp ${names.plane(plane, true)},\\quad ${line([corner, foot])}\\perp ${line(base)}`,
      `${line([point, foot])}\\perp ${line(base)}`,
    ],
  };
}

/** In the projected right isosceles triangle, the altitude to the hypotenuse is its half. */
export function equalProjectedAltitude(
  inference: SemanticInference,
  root: SemanticInference | undefined,
  inferences: Iterable<SemanticInference>,
) {
  if (root?.binding.kind !== 'section.area-goal' || root.binding.cycle.length !== 3) return;
  const { cycle } = root.binding;
  const binding = inference.binding;
  if (binding.kind !== 'metric.right-triangle-altitude') return;
  const { at, a, b, foot } = binding;
  const base: LineRef = [a, b];
  const read = (segment: LineRef) =>
    inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, segment))?.claim;
  const [first, second, hypotenuse] = ([[at, a], [at, b], base] as const).map(read);
  if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq' || hypotenuse?.kind !== 'length-sq' || !radEq(first.value, second.value))
    return;
  const spatial = [...inferences].some(
    ({ binding }) =>
      binding.kind === 'perpendicular.three' &&
      binding.projection === at &&
      binding.foot === foot &&
      sameLine(binding.line, base) &&
      [binding.point, a, b].every((point) => cycle.includes(point)),
  );
  if (!spatial) return;
  return {
    base,
    hypotenuse,
    derives: (claim: Claim) =>
      claim.kind === 'length-sq' && sameLine(claim.segment, [at, foot]) && radEq(claim.value, radMulRat(hypotenuse.value, rat(1, 4))),
  };
}
