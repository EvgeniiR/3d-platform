import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radEq, radMul, radSqrt, type Rad } from '../../math/rad';
import type { PresentationView } from '../planning/techniques/presentationView';
import { isoscelesTrapezoidRoles } from '../rules/isoscelesTrapezoidAltitude';
import { sameLine } from '../rules/pilotIncidence';
import type { SemanticInference } from './semanticExplanationTypes';
import type { Claim, LineRef, Triple } from './types';

export function prismTrapezoidReading(view: PresentationView) {
  if (view.root.binding.kind !== 'section.area-goal' || !view.apps('definition.prism', 'definition.general-extrusion').length) return;
  const boundary = view.parentsOf(view.root, 'section-boundary')[0];
  const area = view.parentsOf(view.root, 'polygon-area-sq').find(({ binding }) => binding.kind === 'section.area-parallel-bases');
  if (!boundary || !area || area.binding.kind !== 'section.area-parallel-bases') return;
  const { cycle, bases, foot, vertex } = area.binding;
  const lengths = view.parentsOf(area, 'length-sq');
  const altitude = lengths.find(({ binding }) => binding.kind === 'metric.isosceles-trapezoid-altitude');
  if (altitude?.binding.kind === 'metric.isosceles-trapezoid-altitude') {
    const roles = isoscelesTrapezoidRoles(altitude.binding);
    const legs = view
      .parentsOf(altitude, 'length-sq')
      .filter(({ binding }) => binding.kind === 'metric.pythagoras' && roles?.legs.some((leg) => sameLine(leg, [binding.a, binding.b])));
    if (legs.length === 2) return { boundary, legs, altitude };
  }
  if (!cycle.includes(foot) || !bases[0].includes(foot)) return;
  const leg = lengths.find(({ binding }) => binding.kind === 'metric.pythagoras' && sameLine([binding.a, binding.b], [vertex, foot]));
  const corner = view
    .apps('metric.pythagoras-converse')
    .find(
      ({ binding }) =>
        binding.kind === 'metric.pythagoras-converse' && leg?.binding.kind === 'metric.pythagoras' && binding.at === leg.binding.at,
    );
  if (!leg || !corner) return;
  const perpendicular = view.parentsOf(area, 'orthogonal-directions');
  return { boundary, legs: [leg], corner, perpendicular };
}

/** Draw the contour before comparing the lengths or measuring the perpendicular leg. */
export function prismTrapezoidStageOptions(
  view: PresentationView,
  reading: NonNullable<ReturnType<typeof prismTrapezoidReading>>,
): string[][][] {
  const { boundary, legs } = reading;
  const boundaryStage = view.stages([boundary])[0];
  const draws = view.apps('construction.parallel-intersection').filter(({ id }) => boundaryStage.includes(id));
  const starts = [[[boundary]], ...(draws.length === 1 ? [[draws, [boundary]]] : [])];
  return starts.flatMap((opening) =>
    reading.altitude
      ? [
          view.stages(...opening, legs, [reading.altitude], [view.root]),
          view.stages(...opening, [legs[0]], [legs[1]], [reading.altitude], [view.root]),
        ]
      : [
          view.stages(...opening, [reading.corner], [...reading.perpendicular, ...legs], [view.root]),
          view.stages(...opening, [reading.corner], reading.perpendicular, legs, [view.root]),
        ],
  );
}

/** In an isosceles trapezoid the hypotenuse and both bases already have their own names. */
export function namedIsoscelesHeight(
  inference: SemanticInference,
  result: Extract<Claim, { kind: 'length-sq' }>,
  line: (segment: LineRef) => string,
): readonly string[] | undefined {
  const binding = inference.binding;
  if (binding.kind !== 'metric.isosceles-trapezoid-altitude' || !sameLine(result.segment, [binding.vertex, binding.foot])) return;
  const roles = isoscelesTrapezoidRoles(binding);
  const label = roles && ([binding.vertex, roles.near] as const);
  if (!label) return;
  const measure = (segment: LineRef) =>
    inference.premises
      .map(({ claim }) => claim)
      .find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && sameLine(claim.segment, segment))
      ?.value;
  const [longer, shorter, leg] = [...binding.bases, label].map(measure);
  if (!longer || !shorter || !leg) return;
  const height = line([binding.vertex, binding.foot]);
  const offset = (a: string, b: string) => `\\left(\\dfrac{${a}-${b}}{2}\\right)^2`;
  const value = (square: Rad) => valueInContextTex(rootValue(square), 'factor');
  return [
    `${height}^2=${line(label)}^2-${offset(line(binding.bases[0]), line(binding.bases[1]))}`,
    `${height}^2=${radToTex(leg)}-${offset(value(longer), value(shorter))}=${radToTex(result.value)}`,
    `${height}=${rootValue(result.value).tex}`,
  ];
}

/** The cosine theorem makes the tested adjacent projection explicit before the converse of Pythagoras. */
export function adjacentCosineReading(
  inference: SemanticInference,
  provesCorner: SemanticInference,
  result: Extract<Claim, { kind: 'length-sq' }>,
  names: { line(segment: LineRef): string; polygon(points: Triple): string },
): readonly string[] | undefined {
  const binding = inference.binding;
  const right = provesCorner.binding;
  if (binding.kind !== 'length.cosine' || right.kind !== 'metric.pythagoras-converse' || !result.segment.includes(right.at)) return;
  const other = result.segment.find((point) => point !== right.at)!;
  const adjacent: LineRef = [binding.at, right.at];
  const hypotenuse: LineRef = [binding.at, other];
  const length = (line: LineRef) =>
    inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, line))?.claim;
  const first = length(adjacent);
  const second = length(hypotenuse);
  const angle = inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
  if (
    first?.kind !== 'length-sq' ||
    second?.kind !== 'length-sq' ||
    angle?.kind !== 'angle' ||
    angle.value.cosSign !== 1 ||
    !radEq(radMul(second.value, angle.value.cosSquared), first.value)
  )
    return;
  const cosine = radSqrt(angle.value.cosSquared);
  if (!cosine) return;
  const side = names.line(result.segment);
  const neighbour = names.line(adjacent);
  const span = names.line(hypotenuse);
  const angleCosine = `\\cos\\angle ${names.polygon([right.at, binding.at, other])}`;
  return [
    `${span}${angleCosine}=${valueInContextTex(rootValue(second.value), 'factor')}\\cdot ${radToTex(cosine)}=${rootValue(first.value).tex}=${neighbour}`,
    `${side}^2=${neighbour}^2+${span}^2-2\\cdot ${neighbour}\\cdot ${span}${angleCosine}`,
    `${side}^2=${span}^2-${neighbour}^2=${radToTex(second.value)}-${radToTex(first.value)}=${radToTex(result.value)}`,
    `${side}=${rootValue(result.value).tex}`,
  ];
}
