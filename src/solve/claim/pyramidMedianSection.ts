import { RAD_ONE, radAdd, radEq, radFromRat, radMulRat, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import type { Application, Claim, LineRef, ReplayedProof, RuleBinding } from './types';

/** The two medians locate the normal. The same axial section supplies its length. */
export function pyramidMedianSection(proof: ReplayedProof) {
  const view = presentationView(proof);
  const goal = view.root.binding;
  const distance = view.root.outputs[proof.root.output];
  if (goal.kind !== 'distance.perpendicular' || distance?.kind !== 'distance-sq') return;
  const parent = <K extends RuleBinding['kind']>(app: Application, kind: K, output?: Claim['kind']) => {
    const candidates = output ? view.parentsOf(app, output) : view.parents(app);
    const application = candidates.find(({ binding }) => binding.kind === kind);
    return application && { app: application, binding: application.binding as Extract<RuleBinding, { kind: K }> };
  };
  const perpendicular = parent(view.root, 'perpendicular.plane-section', 'line-perp-plane');
  const measured = parent(view.root, 'metric.right-triangle-offset-altitude', 'length-sq');
  if (!perpendicular || !measured || measured.binding.carrier || measured.binding.legCarrier) return;
  const { point, foot, plane } = goal;
  const { a: midpoint, b: apex, right: centre } = measured.binding;
  const edge: LineRef = [apex, midpoint];
  if (
    measured.binding.point !== point ||
    measured.binding.foot !== foot ||
    perpendicular.binding.second !== plane ||
    !sameLine(perpendicular.binding.edge, edge)
  )
    return;
  const planePair = parent(perpendicular.app, 'perpendicular.planes', 'planes-perpendicular');
  const criterion = planePair && parent(planePair.app, 'perpendicular.two-directions', 'line-perp-plane');
  if (!planePair || !criterion) return;
  const isosceles = parent(criterion.app, 'metric.isosceles-altitude', 'orthogonal-directions');
  const equilateral = parent(criterion.app, 'regular.side-altitude', 'orthogonal-directions');
  const median = isosceles
    ? {
        app: isosceles.app,
        vertex: isosceles.binding.vertex,
        foot: isosceles.binding.midpoint,
        side: [isosceles.binding.a, isosceles.binding.b] as LineRef,
      }
    : equilateral && equilateral.binding.cycle.length === 3
      ? { app: equilateral.app, vertex: equilateral.binding.vertex, foot: equilateral.binding.foot, side: equilateral.binding.side }
      : undefined;
  const apothem = parent(criterion.app, 'pyramid.face-apothem', 'orthogonal-directions');
  if (
    median?.vertex !== point ||
    median.foot !== midpoint ||
    apothem?.binding.apex !== apex ||
    apothem.binding.midpoint !== midpoint ||
    !sameLine(apothem.binding.side, median.side)
  )
    return;
  const side = apothem.binding.side;
  const regular = parent(apothem.app, 'definition.regular-base', 'regular-polygon');
  const midpointRule = parent(apothem.app, 'construction.midpoint', 'division');
  const footRule = parent(perpendicular.app, 'construction.foot-line', 'orthogonal-directions');
  if (!regular || regular.binding.cycle.length !== 3 || !regular.binding.cycle.includes(point) || !midpointRule || !footRule) return;
  const height = parent(measured.app, 'pyramid.stated-height', 'length-sq');
  const altitudeDirection = parent(measured.app, 'perpendicular.plane-direction', 'orthogonal-directions');
  const centreRule = height && parent(height.app, 'regular.centre', 'polygon-centre');
  const centreDivision = centreRule && parent(centreRule.app, 'construction.division', 'division');
  const share = centreDivision?.binding;
  if (
    height?.binding.apex !== apex ||
    height.binding.centre !== centre ||
    !altitudeDirection ||
    !sameLine(altitudeDirection.binding.normal, [apex, centre]) ||
    !sameLine(altitudeDirection.binding.line, [centre, midpoint]) ||
    centreRule?.binding.centre !== centre ||
    !share ||
    share.point !== centre ||
    !sameLine([share.a, share.b], [point, midpoint]) ||
    !radEq(share.a === point ? share.t : radSub(RAD_ONE, share.t), radFromRat(rat(2, 3)))
  )
    return;
  const length = (app: Application, segment: LineRef) =>
    app.premises
      .map(({ app, output }) => view.archive.get(app)!.outputs[output])
      .find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && sameLine(claim.segment, segment));
  const sideLength = length(apothem.app, side);
  const medianLength = length(measured.app, [point, midpoint]);
  const slantLength = length(measured.app, edge);
  const heightLength = length(measured.app, [apex, centre]);
  if (!sideLength || !medianLength || !slantLength || !heightLength || !radEq(medianLength.value, radMulRat(sideLength.value, rat(3, 4))))
    return;
  const radiusSquared = radMulRat(medianLength.value, rat(1, 9));
  if (!radEq(slantLength.value, radAdd(heightLength.value, radiusSquared))) return;
  const stages = view.stages([planePair.app], [perpendicular.app], [height.app, altitudeDirection.app], [view.root]);
  if (stages.length !== 4) return;
  const allowed = new Set([
    'source.admit',
    'section.division-solve',
    regular.app.rule,
    midpointRule.app.rule,
    footRule.app.rule,
    median.app.rule,
    apothem.app.rule,
    criterion.app.rule,
    planePair.app.rule,
    perpendicular.app.rule,
    centreRule.app.rule,
    'construction.division',
    'pyramid.height-direction',
    altitudeDirection.app.rule,
    height.app.rule,
    measured.app.rule,
    view.root.rule,
  ]);
  if (proof.applications.some(({ rule }) => !rule.startsWith('incidence.') && !allowed.has(rule))) return;
  return {
    stages,
    point,
    midpoint,
    apex,
    centre,
    foot,
    side,
    sideSquared: sideLength.value,
    medianSquared: medianLength.value,
    radiusSquared,
    slantSquared: slantLength.value,
    heightSquared: heightLength.value,
    distanceSquared: distance.value,
  };
}

export type PyramidMedianSection = NonNullable<ReturnType<typeof pyramidMedianSection>>;

/** Project the centre through the same axial section, then scale the distance along the base median. */
export function pyramidCentreSection(proof: ReplayedProof) {
  const view = presentationView(proof);
  const { root } = view;
  if (root.binding.kind !== 'distance.affine-scale' || !root.binding.inverse) return;
  const { point, a: midpoint, b: vertex, plane } = root.binding;
  const source = view.parentsOf(root, 'distance-sq').find(({ binding }) => binding.kind === 'distance.perpendicular');
  if (source?.binding.kind !== 'distance.perpendicular' || source.binding.point !== point || source.binding.plane !== plane) return;
  const parent = <K extends RuleBinding['kind']>(app: Application, kind: K, output: Claim['kind']) => {
    const owner = view.parentsOf(app, output).find(({ binding }) => binding.kind === kind);
    return owner && { app: owner, binding: owner.binding as Extract<RuleBinding, { kind: K }> };
  };
  const normal = parent(source, 'perpendicular.plane-section', 'line-perp-plane');
  const measure = parent(source, 'metric.right-triangle-altitude', 'length-sq');
  if (!normal || !measure || measure.binding.at !== point || ![measure.binding.a, measure.binding.b].includes(midpoint)) return;
  const apex = [measure.binding.a, measure.binding.b].find((vertex) => vertex !== midpoint);
  if (!apex || !sameLine(normal.binding.edge, [apex, midpoint])) return;
  const planePair = parent(normal.app, 'perpendicular.planes', 'planes-perpendicular');
  const criterion = planePair && parent(planePair.app, 'perpendicular.two-directions', 'line-perp-plane');
  const side = criterion?.binding.line;
  if (!criterion || !side) return;
  const radius = parent(criterion.app, 'regular.radius', 'orthogonal-directions');
  if (
    radius?.binding.cycle.length !== 3 ||
    radius.binding.centre !== point ||
    radius.binding.sideMidpoint !== midpoint ||
    !radius.binding.cycle.includes(vertex)
  )
    return;
  const centre = parent(radius.app, 'regular.centre', 'polygon-centre');
  if (!centre || centre.binding.medianMidpoint !== midpoint) return;
  const across = parent(criterion.app, 'perpendicular.plane-direction', 'orthogonal-directions');
  const corner = parent(measure.app, 'perpendicular.plane-direction', 'orthogonal-directions');
  const height = across && parent(across.app, 'pyramid.height-direction', 'line-perp-plane');
  const stated = parent(measure.app, 'pyramid.stated-height', 'length-sq');
  if (!across || !corner || !height || !stated || !sameLine(across.binding.line, side) || !sameLine(corner.binding.line, [point, midpoint]))
    return;
  if (height.binding.apex !== apex || height.binding.centre !== point || stated.binding.apex !== apex || stated.binding.centre !== point)
    return;
  const stages = view.stages([centre.app, height.app, stated.app, radius.app], [across.app, corner.app], [normal.app], [root]);
  if (stages.length !== 4) return;
  return {
    stages,
    cycle: radius.binding.cycle,
    centre: point,
    apex,
    midpoint,
    side,
    plane,
    section: criterion.binding.plane,
    foot: source.binding.foot,
  };
}

export type PyramidCentreSection = NonNullable<ReturnType<typeof pyramidCentreSection>>;
