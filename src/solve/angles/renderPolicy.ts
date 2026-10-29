import { teachingGroups } from '../claim/teachingGroups';
import { parallelProjectionProfile } from '../templates/parallelProjection';
import { structuralDiagonalGroups } from './structuralDiagonalTeaching';
import { techniquePartition } from '../planning/techniques/presentation';
import { pyramidLineGroups } from './footPerpendicularTeaching';
import { parallelPropertiesProfile } from '../templates/parallelProperties';
/** Semantic presentation partition shared by angle search ranking and final rendering. */
import { equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import { conciseCosineProfile, cosineLineReading } from '../templates/cosineCalculation';
import { checkedEqualSideCosine } from '../templates/equalSideCosine';
import { RAD_ONE, radDiv, radEq, radFromInt, radIsZero, radSign, radSub } from '../../math/rad';
import { rootValue } from '../../math/format';
import { equalityChainTex, ratioSubstitutionTex, conversionLines } from '../helpers';
import type { Application, Claim, RenderBlock, RenderPolicy, ReplayedProof } from '../claim/types';
import { NOTE_BUDGET } from '../types';
import { consumedSlots, formulaProfile } from '../templates/math';
import { compactCalculations } from '../templates/givenLengths';
import { foldCongruenceGroups, foldGuardGroups } from '../templates/premiseFolds';
import { sharedRowSavings } from '../templates/sectionCongruence';
import { elementaryMetricFormulaProfile } from '../templates/elementaryMetric';
import { regularExtensionProfile } from '../templates/regularExtension';
import { linearAngleProfile } from '../templates/linearAngle';
import { angleMetricProfile } from '../templates/angleMetric';
import { areaProjectionArgument, areaProjectionGroups } from './areaProjectionPresentation';
import { parallelHeightsProfile } from '../templates/parallelHeights';
import { areaProjectionAngleProfile } from '../templates/areaProjectionAngle';
import { angleProjectionProfile } from '../templates/angleProjection';
import { boxCornersVolumeFormulaProfile } from '../templates/boxCornersVolume';
import { distanceReadingsFormulaProfile } from '../templates/distanceReadings';
import { divisionPairFormulaProfile } from '../templates/divisionPair';
import { regularDiameterProfile } from '../templates/regularDiameter';
import { dihedralRealizationProfile } from '../templates/dihedralRealization';
import { sectionIncidenceProfile } from '../templates/sectionIncidence';
import { sectionRatiosProfile } from '../templates/sectionRatios';
import { sectionShapesProfile } from '../templates/sectionShapes';
import { nativeSolidPropertiesProfile } from '../templates/nativeSolidProperties';
import { incidenceSeparationProfile } from '../templates/incidenceSeparation';
import { positionProfile } from '../templates/positions';
import { sectionMetricDirectionProfile } from '../templates/sectionMetricDirections';

const SHARED = new Set([
  'inverse.box-edge',
  'source.admit',
  'definition.box',
  'definition.prism',
  'definition.regular-base',
  'recognition.regular-tetrahedron',
  'construction.division',
  'construction.midpoint',
  'regular.centre',
  'regular.radius',
  'regular.side-altitude',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'pyramid.stated-apothem',
  'square.centre',
  'square.diagonal-directions',
  'square.diagonals',
  'square.midpoint-radius',
  'parallel.midpoint-transfer',
  'parallel.perpendicular-transfer',
  'metric.equal-segment',
  'distance.parallel-line',
  'distance.equal-transfer',
  'projection.foot-plane',
  'distance.from-foot',
  'area.right-triangle',
  'area.base-altitude',
  'area.equilateral',
  'area.heron',
  'area.edge-scale',
  'volume.base-height',
  'volume.trirectangular',
  'volume.affine-scale',
  'distance.from-volume',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'perpendicular.plane-direction',
  'perpendicular.two-directions',
  'construction.foot-line',
  'construction.foot-plane',
  'metric.pythagoras-leg',
  'metric.pythagoras',
  'metric.right-triangle-altitude',
  'distance.perpendicular',
  'distance.affine-scale',
  'distance.share-scale',
  'distance.zero',
]);
/** The intersection is established before any angle is read from its transverse triangle. */
export function nativeBoxIntersectionArgument(proof: ReplayedProof): boolean {
  return (
    proof.applications.some((app) => app.rule === 'definition.box') &&
    proof.applications.some((app) => app.rule === 'section.parallel-membership') &&
    proof.applications.find((app) => app.id === proof.root.app)?.rule === 'angle.planes'
  );
}
function rows(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>, proof: ReplayedProof): number {
  if (diameterCalculation(app, proof)) return app.binding.kind === 'regular.central-angle' ? 1 : 2;
  if (nativeBoxIntersectionArgument(proof)) {
    if (app.binding.kind === 'section.parallel-membership') return 4;
    if (app.binding.kind === 'section.direction-contained') return 1;
    if (app.binding.kind === 'perpendicular.plane-direction') return 5;
  }
  if (app.binding.kind === 'metric.isosceles-altitude' && orthogonalMedianReuse(proof)) return 2;
  // Match the fixed-symbol substitution and optional tangent branch of the
  // final projection fragment after an affine volume change.
  if (
    app.binding.kind === 'angle.line-plane-distance' &&
    proof.applications.some((member) => member.binding.kind === 'volume.affine-scale')
  ) {
    const inputs = premises(app, proof),
      height = inputs.at(-2),
      metric = inputs.at(-1),
      angle = app.outputs.find((claim) => claim.kind === 'angle');
    if (height?.kind !== 'distance-sq' || metric?.kind !== 'length-sq' || !angle) throw new Error('Missing checked volume-angle reading');
    if (radEq(height.value, metric.value) || radEq(angle.value.cosSquared, RAD_ONE)) return 3 + Number(distanceAngleTransfer(app, proof));
    const value = rootValue(radSub(RAD_ONE, angle.value.cosSquared));
    const substitution = equalityChainTex([
      '\\sin\\varphi',
      ratioSubstitutionTex([rootValue(height.value)], rootValue(metric.value)),
      value.tex,
    ]);
    return (
      3 +
      substitution.split('\\\\').length +
      conversionLines('arcsin', value).length +
      Number(distanceAngleTransfer(app, proof)) +
      Number(!!app.binding.foot)
    );
  }
  const owned =
    parallelPropertiesProfile(app, consumed) ??
    dihedralRealizationProfile(app, consumed) ??
    parallelProjectionProfile(app) ??
    sectionIncidenceProfile(app, consumed) ??
    sectionRatiosProfile(app, consumed) ??
    regularDiameterProfile(app) ??
    sectionShapesProfile(app, consumed) ??
    nativeSolidPropertiesProfile(app, consumed) ??
    incidenceSeparationProfile(app, consumed) ??
    positionProfile(app, consumed) ??
    regularExtensionProfile(app, consumed) ??
    elementaryMetricFormulaProfile(app, consumed) ??
    angleMetricProfile(app, consumed) ??
    linearAngleProfile(app, consumed) ??
    angleProjectionProfile(app, consumed) ??
    (app.binding.kind === 'perpendicular.parallel-normal' ? sectionMetricDirectionProfile(app) : null) ??
    areaProjectionAngleProfile(app, consumed) ??
    parallelHeightsProfile(app, consumed) ??
    boxCornersVolumeFormulaProfile(app, consumed) ??
    distanceReadingsFormulaProfile(app, consumed) ??
    divisionPairFormulaProfile(app, consumed);
  if (owned !== null) return owned + Number(distanceAngleTransfer(app, proof));
  if (!SHARED.has(app.rule)) throw new Error(`No angle presentation profile for ${app.rule}`);
  if (app.rule === 'source.admit')
    return app.outputs.filter((claim, index) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(index)).length;
  if (app.rule === 'regular.centre') return 1;
  if (app.rule === 'square.midpoint-radius') return 3;
  return formulaProfile(app, consumed);
}
function stage(app: Application): number {
  if (app.rule === 'inverse.box-edge') return 1;
  if (app.rule.startsWith('angle.')) return 6;
  if (app.rule.startsWith('distance.') || app.rule === 'projection.foot-plane') return 5;
  if (app.rule.startsWith('volume.')) return 4;
  if (app.rule.startsWith('area.')) return 3;
  if (['metric.affine-length', 'metric.translation-length', 'metric.foot-line-lengths'].includes(app.rule)) return 2;
  if (
    app.rule.startsWith('metric.') ||
    ['regular.radius', 'regular.chord', 'regular.side-altitude', 'square.midpoint-radius'].includes(app.rule)
  )
    return 1;
  return 0;
}

/** A stated perpendicular's distance is read by the angle at the root alone, so the root step proves and uses it. */
function foldedDistance(app: Application, proof: ReplayedProof): boolean {
  const root = proof.applications.find((member) => member.id === proof.root.app);
  return (
    app.binding.kind === 'distance.perpendicular' &&
    root?.binding.kind === 'angle.line-plane-distance' &&
    !rightAreaVolumeArgument(proof) &&
    proof.applications.every((member) => member.id === root.id || member.premises.every((ref) => ref.app !== app.id))
  );
}

/** Presentation recognizes checked argument structure, never task IDs or coordinates. */
export function nativeAngleSchema(proof: ReplayedProof): 'face' | 'diameter' | 'perpendicular' | 'diagonals' | null {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'angle' || root.target.kind !== 'lines') return null;
  const rules = proof.applications.map((app) => app.rule);
  // Diagonals of a parallelogram meet at their common midpoint, and the angle is read in the triangle at that point.
  if (
    (rules.includes('section.parallelogram') || rules.includes('definition.native-rectangle')) &&
    rules.includes('section.diagonal-midpoints')
  )
    return 'diagonals';
  if (
    rules.includes('section.parallelogram') &&
    rules.filter((rule) => rule === 'metric.pythagoras').length === 3 &&
    rules.includes('angle.cosine')
  )
    return 'face';
  if (rules.includes('regular.diameter-incidence') && rules.includes('regular.central-angle')) return 'diameter';
  if (
    rules.filter((rule) => rule === 'metric.isosceles-altitude').length === 2 &&
    rules.includes('perpendicular.two-directions') &&
    rules.includes('angle.lines-directions')
  )
    return 'perpendicular';
  return null;
}
function premises(app: Application, proof: ReplayedProof): readonly Claim[] {
  const byId = new Map(proof.applications.map((member) => [member.id, member]));
  return app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]);
}
export function diameterCalculation(app: Application, proof: ReplayedProof): boolean {
  const angle =
    app.binding.kind === 'regular.central-angle'
      ? app.outputs.find((claim) => claim.kind === 'angle')
      : app.binding.kind === 'regular.chord'
        ? premises(app, proof).find((claim) => claim.kind === 'angle')
        : undefined;
  return !!angle && angle.value.cosSign === -1 && radEq(angle.value.cosSquared, RAD_ONE);
}
/** Repeated radii share a calculation only with the same proved polygon, centre and side value. */
export function equalRadiusCalculations(applications: readonly Application[], proof: ReplayedProof): readonly (readonly Application[])[] {
  const used = consumedSlots(proof),
    groups: Application[][] = [];
  for (const app of applications) {
    const b = app.binding;
    if (b.kind !== 'regular.radius' || ![3, 4].includes(b.cycle.length)) continue;
    const outputs = app.outputs.filter((_, index) => used.get(app.id)?.has(index));
    if (!outputs.length || outputs.some((claim) => claim.kind !== 'length-sq' || !claim.segment.includes(b.vertex))) continue;
    const side = premises(app, proof).find((claim) => claim.kind === 'length-sq');
    if (!side || radSign(side.value) <= 0) continue;
    const group = groups.find(([first]) => {
      const other = first.binding;
      const known = premises(first, proof).find((claim) => claim.kind === 'length-sq');
      return (
        other.kind === 'regular.radius' &&
        other.centre === b.centre &&
        JSON.stringify([...other.cycle].sort()) === JSON.stringify([...b.cycle].sort()) &&
        known?.kind === 'length-sq' &&
        radEq(known.value, side.value) &&
        radEq(first.outputs.find((claim) => claim.kind === 'length-sq')!.value, (outputs[0] as Extract<Claim, { kind: 'length-sq' }>).value)
      );
    });
    if (group) group.push(app);
    else groups.push([app]);
  }
  return groups.filter((group) => group.length > 1);
}
export function pairedLinearAngle(app: Application, applications: readonly Application[]): boolean {
  if (
    app.binding.kind !== 'angle.linear-dihedral' ||
    app.binding.firstFoot !== app.binding.secondFoot ||
    app.binding.translated !== app.binding.second
  )
    return false;
  return app.premises.some((ref) =>
    applications.some(
      (member) =>
        member.id === ref.app &&
        ['angle.cosine', 'angle.right-ratio', 'angle.right-tangent'].includes(member.rule) &&
        member.outputs[ref.output]?.kind === 'angle',
    ),
  );
}
export function compactMedian(app: Application, applications: readonly Application[]): boolean {
  if (app.binding.kind !== 'metric.isosceles-altitude') return false;
  return (
    app.premises.filter((ref) => applications.some((member) => member.id === ref.app && member.binding.kind === 'metric.pythagoras'))
      .length === 2
  );
}
export function regularPyramidAngleArgument(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  return (
    root?.kind === 'angle' &&
    ['lines', 'dihedral'].includes(root.target.kind) &&
    proof.applications.some((app) => app.binding.kind === 'pyramid.height-direction') &&
    proof.applications.some((app) => app.binding.kind === 'regular.centre' && [3, 4].includes(app.binding.cycle.length)) &&
    proof.applications.some((app) => app.binding.kind === 'angle.cosine') &&
    proof.applications.every((app) => !app.rule.startsWith('volume.') && !app.rule.startsWith('area.'))
  );
}
/** Shared median geometry is displayed without unused metric outputs. */
export function orthogonalMedianReuse(proof: ReplayedProof): boolean {
  if (nativeAngleSchema(proof) !== 'perpendicular' || proof.applications.flatMap((app) => app.introduces).length > 1) return false;
  if (proof.applications.some((app) => app.rule.startsWith('metric.') && app.binding.kind !== 'metric.isosceles-altitude')) return false;
  const medians = proof.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude');
  const first = medians[0].binding;
  if (first.kind !== 'metric.isosceles-altitude') return false;
  const needed = consumedSlots(proof),
    key = (ends: readonly string[]) => JSON.stringify([...ends].sort());
  return medians.every(
    (app) =>
      app.binding.kind === 'metric.isosceles-altitude' &&
      app.binding.midpoint === first.midpoint &&
      key([app.binding.a, app.binding.b]) === key([first.a, first.b]) &&
      !app.outputs.some((claim, index) => claim.kind === 'length-sq' && needed.get(app.id)?.has(index)),
  );
}
export function equalIsoscelesArgument(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (
    root?.kind !== 'angle' ||
    (root.target.kind !== 'dihedral' && root.target.kind !== 'planes') ||
    proof.applications.flatMap((app) => app.introduces).length > 1
  )
    return false;
  const medians = proof.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude');
  const others = proof.applications.filter((app) => app.rule.startsWith('metric.') && app.binding.kind !== 'metric.isosceles-altitude');
  return (
    medians.length === 2 &&
    equalIsoscelesProfile(medians, proof) !== null &&
    others.length <= 1 &&
    others.every((app) => app.binding.kind === 'metric.pythagoras')
  );
}
/** A displayed carrier transfer must be an actual consumed relation. */
export function distanceAngleTransfer(app: Application, proof: ReplayedProof): boolean {
  const b = app.binding;
  if (b.kind !== 'angle.line-plane-distance') return false;
  const key = (line: readonly string[]) => JSON.stringify([...line].sort());
  const target = key(b.line),
    representative = key([b.at, b.far]);
  if (target === representative) return false;
  return premises(app, proof).some((claim) => {
    const lines = claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments' ? [claim.first, claim.second] : [];
    return lines.some((line) => key(line) === target) && lines.some((line) => key(line) === representative);
  });
}
/** Only the same checked positive input pair and checked output permit shared calculation text. */
export function equalPythagoreanCalculations(
  applications: readonly Application[],
  proof: ReplayedProof,
): readonly (readonly Application[])[] {
  const groups: Application[][] = [];
  for (const app of applications) {
    if (app.rule !== 'metric.pythagoras') continue;
    const inputs = premises(app, proof).filter((claim) => claim.kind === 'length-sq');
    const output = app.outputs.find((claim) => claim.kind === 'length-sq');
    if (inputs.length !== 2 || !output) continue;
    const group = groups.find(([first]) => {
      const known = premises(first, proof).filter((claim) => claim.kind === 'length-sq');
      const result = first.outputs.find((claim) => claim.kind === 'length-sq')!;
      return (
        radEq(result.value, output.value) &&
        ((radEq(known[0].value, inputs[0].value) && radEq(known[1].value, inputs[1].value)) ||
          (radEq(known[0].value, inputs[1].value) && radEq(known[1].value, inputs[0].value)))
      );
    });
    if (group) group.push(app);
    else groups.push([app]);
  }
  return groups.filter((group) => group.length > 1);
}
export function equalSideCosine(app: Application, proof: ReplayedProof): boolean {
  return nativeAngleSchema(proof) === 'face' && checkedEqualSideCosine(app, proof);
}
/** Pack full Pythagorean substitutions and their roots into the existing nine-row envelope. */
export function compactAngleCalculations(applications: readonly Application[], proof: ReplayedProof): boolean {
  const connectedTriangle =
    applications.some((app) => app.binding.kind === 'perpendicular.two-directions') &&
    applications.some(
      (app) =>
        app.binding.kind === 'metric.pythagoras' &&
        applications.some(
          (consumer) =>
            (consumer.binding.kind === 'angle.right-ratio' || consumer.binding.kind === 'angle.right-tangent') &&
            consumer.premises.some((ref) => ref.app === app.id && app.outputs[ref.output].kind === 'length-sq'),
        ),
    );
  // The normal criterion and its angle use this same complete right-triangle
  // calculation. Keep the substituted square and evaluated root on one row.
  if (connectedTriangle) return true;
  if (
    !applications.every((app) => app.rule === 'source.admit' || app.rule === 'metric.pythagoras') ||
    equalPythagoreanCalculations(applications, proof).length
  )
    return false;
  const consumed = consumedSlots(proof);
  return compactCalculations(
    applications,
    applications.reduce((sum, app) => sum + rows(app, consumed, proof), 0),
    consumed,
  );
}
function blockRows(applications: readonly Application[], proof: ReplayedProof): number {
  return cosineLineReading(proof, applications)?.rows ?? unsharedRows(applications, proof) - sharedRowSavings(applications);
}
function unsharedRows(applications: readonly Application[], proof: ReplayedProof): number {
  if (compactAngleCalculations(applications, proof)) {
    const consumed = consumedSlots(proof);
    return applications.reduce((sum, app) => sum + rows(app, consumed, proof) - Number(app.rule === 'metric.pythagoras'), 0);
  }
  const consumed = consumedSlots(proof);
  const pythagoras = equalPythagoreanCalculations(applications, proof),
    radii = equalRadiusCalculations(applications, proof);
  const adjusted = (app: Application) => {
    const folded = pythagoras.find((group) => group.includes(app)) ?? radii.find((group) => group.includes(app));
    if (folded) return folded[0] === app ? 3 : 0;
    if (compactMedian(app, applications)) return 4;
    const cosine = conciseCosineProfile(app, proof);
    if (cosine !== null) return cosine;
    if (pairedLinearAngle(app, applications)) return 0;
    return rows(app, consumed, proof);
  };
  if (
    nativeAngleSchema(proof) !== 'face' &&
    !orthogonalMedianReuse(proof) &&
    !equalIsoscelesArgument(proof) &&
    !medianAngleArgument(proof) &&
    !rightAreaVolumeArgument(proof) &&
    !separateAltitudesArgument(proof) &&
    !triangularHeightArgument(proof)
  )
    return applications.reduce((sum, app) => {
      const root = app.id === proof.root.app ? app.outputs[proof.root.output] : null;
      return sum + adjusted(app) + Number(root?.kind === 'angle' && (root.target.kind === 'dihedral' || root.target.kind === 'planes'));
    }, 0);
  const givens = applications
    .filter((app) => app.rule === 'source.admit')
    .flatMap((app) =>
      app.outputs.filter(
        (claim, index): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq' && !!consumed.get(app.id)?.has(index),
      ),
    );
  const values = givens.filter((claim, at) => !givens.slice(0, at).some((earlier) => radEq(earlier.value, claim.value)));
  const altitudeFolds = equalIsoscelesArgument(proof) ? equalIsoscelesCalculations(applications, proof) : [];
  const folds = nativeAngleSchema(proof) === 'face' ? equalPythagoreanCalculations(applications, proof) : [];
  return (
    values.length +
    applications.reduce((sum, app) => {
      if (app.rule === 'source.admit') return sum;
      const altitudeFold = altitudeFolds.find((group) => group.includes(app));
      if (altitudeFold) return sum + (altitudeFold[0] === app ? equalIsoscelesProfile(altitudeFold, proof)! : 0);
      const fold = folds.find((group) => group.includes(app));
      if (fold) return sum + (fold[0] === app ? 3 : 0);
      if (equalSideCosine(app, proof)) return sum + 3;
      const root = app.outputs.find((claim) => claim.kind === 'angle');
      if (app.rule === 'angle.lines' && root?.value.cosSign === 1 && radEq(root.value.cosSquared, radDiv(RAD_ONE, radFromInt(4))!))
        return sum + 2;
      return (
        sum +
        adjusted(app) +
        Number(
          app.id === proof.root.app &&
            app.outputs[proof.root.output]?.kind === 'angle' &&
            ['dihedral', 'planes'].includes((app.outputs[proof.root.output] as Extract<Claim, { kind: 'angle' }>).target.kind),
        )
      );
    }, 0)
  );
}

/** The angle is read from a right triangle by its cosine or, where the answer is written with arctg, by its tangent. */
const readsRightTriangle = (app: Application): boolean => app.rule === 'angle.right-ratio' || app.rule === 'angle.right-tangent';
export function medianAngleArgument(proof: ReplayedProof): boolean {
  return (
    proof.applications.every((app) => !app.introduces.length) &&
    proof.applications.filter((app) => app.rule.startsWith('metric.')).length === 1 &&
    proof.applications.some((app) => app.binding.kind === 'metric.isosceles-altitude') &&
    proof.applications.some(readsRightTriangle) &&
    proof.applications.some((app) => app.binding.kind === 'angle.lines') &&
    proof.applications.some((app) => app.binding.kind === 'parallel.perpendicular-transfer')
  );
}
/** Two proved right-triangle areas support an independent volume and a new-base height. */
export function rightAreaVolumeArgument(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.binding;
  const areas = proof.applications.filter((app) => app.rule.startsWith('area.'));
  return (
    root?.kind === 'angle.line-plane-distance' &&
    proof.applications.every((app) => !app.introduces.length) &&
    areas.length === 2 &&
    areas.every((app) => app.binding.kind === 'area.right-triangle') &&
    proof.applications.filter((app) => app.rule.startsWith('volume.')).length === 1 &&
    proof.applications.some((app) => app.binding.kind === 'distance.from-volume')
  );
}
export function separateAltitudesArgument(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const metric = proof.applications.filter((app) => app.rule.startsWith('metric.'));
  return (
    root?.kind === 'angle' &&
    (root.target.kind === 'planes' || root.target.kind === 'dihedral') &&
    proof.applications.flatMap((app) => app.introduces).length <= 1 &&
    metric.length === 5 &&
    metric.filter((app) => app.binding.kind === 'metric.pythagoras').length === 3 &&
    metric.filter((app) => app.binding.kind === 'metric.isosceles-altitude').length === 2 &&
    proof.applications.some(readsRightTriangle)
  );
}
/** The centre and height are supported by their actual median and normal-direction applications. */
export function centroidHeightBlock(apps: readonly Application[]) {
  const construction = apps.find((app) => app.binding.kind === 'construction.division')?.binding;
  const centre = apps.find((app) => app.binding.kind === 'regular.centre')?.binding;
  const height = apps.find((app) => app.binding.kind === 'pyramid.height-direction')?.binding;
  const stated = apps.find((app) => app.binding.kind === 'pyramid.stated-height')?.binding;
  const transfer = apps.find((app) => app.binding.kind === 'parallel.perpendicular-transfer')?.binding;
  const directions = apps.flatMap((app) => (app.binding.kind === 'perpendicular.plane-direction' ? [app.binding] : []));
  const allowed = new Set([
    'construction.division',
    'regular.centre',
    'pyramid.height-direction',
    'pyramid.stated-height',
    'parallel.on-line',
    'parallel.perpendicular-transfer',
    'perpendicular.plane-direction',
    'definition.regular-base',
    'incidence.definition',
    'incidence.affine',
    'incidence.line-in-plane',
    'regular.radius',
  ]);
  const key = (line: readonly string[]) => JSON.stringify([...line].sort());
  if (
    construction?.kind !== 'construction.division' ||
    centre?.kind !== 'regular.centre' ||
    centre.cycle.length !== 3 ||
    centre.centre !== construction.point ||
    centre.medianMidpoint !== construction.b ||
    !centre.cycle.includes(construction.a) ||
    !radEq(construction.t, radDiv(radFromInt(2), radFromInt(3))!) ||
    height?.kind !== 'pyramid.height-direction' ||
    height.centre !== construction.point ||
    stated?.kind !== 'pyramid.stated-height' ||
    stated.apex !== height.apex ||
    stated.centre !== height.centre ||
    stated.base !== height.base ||
    transfer?.kind !== 'parallel.perpendicular-transfer' ||
    key(transfer.normal) !== key([height.apex, height.centre]) ||
    key(transfer.first) !== key([construction.a, construction.b]) ||
    key(transfer.second) !== key([construction.a, construction.point]) ||
    apps.some(
      (app) =>
        app.binding.kind === 'parallel.on-line' &&
        key([key(app.binding.first), key(app.binding.second)]) !== key([key(transfer.first), key(transfer.second)]),
    ) ||
    !directions.length ||
    !directions.some((b) => key(b.line) === key(transfer.first)) ||
    directions.some((b) => b.plane !== height.base || key(b.normal) !== key(transfer.normal)) ||
    !apps.every((app) => allowed.has(app.rule))
  )
    return null;
  return { construction, centre, height, transfer, directions };
}
export function triangularHeightArgument(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  return (
    root?.kind === 'angle' &&
    root.target.kind === 'dihedral' &&
    proof.applications.filter((app) => app.binding.kind === 'metric.isosceles-altitude').length === 2 &&
    proof.applications.filter((app) => app.binding.kind === 'metric.pythagoras').length === 3 &&
    proof.applications.some((app) => app.binding.kind === 'pyramid.height-direction')
  );
}
function lateralAltitudeCalculation(apps: readonly Application[]): boolean {
  return (
    apps.every((app) => !app.introduces.length) &&
    apps.some((app) => app.binding.kind === 'angle.cosine') &&
    apps.filter((app) => app.binding.kind === 'metric.isosceles-altitude').length === 1 &&
    apps.filter((app) => app.binding.kind === 'metric.pythagoras').length === 3
  );
}
function schoolGroups(blocks: readonly RenderBlock[], proof: ReplayedProof): readonly (readonly string[])[] {
  let groups = blocks.map((block) => block.applications.map((app) => app.id));
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const join = (ids: readonly string[]) => {
    const selected = groups.filter((group) => ids.some((id) => group.includes(id)));
    if (selected.length < 2) return;
    const merged = selected.flat(),
      members = merged.map((id) => archive.get(id)!);
    if (members.flatMap((app) => app.introduces).length > 1) return;
    const proposed = groups.filter((group) => !selected.includes(group));
    proposed.push(merged);
    const owners = new Map(proposed.flatMap((group, index) => group.map((id) => [id, index] as const))),
      active = new Set<number>(),
      done = new Set<number>();
    const visit = (index: number): boolean => {
      if (done.has(index)) return true;
      if (active.has(index)) return false;
      active.add(index);
      for (const id of proposed[index])
        for (const ref of archive.get(id)!.premises) {
          const owner = owners.get(ref.app)!;
          if (owner !== index && !visit(owner)) return false;
        }
      active.delete(index);
      done.add(index);
      return true;
    };
    if (proposed.every((_, index) => visit(index))) groups = proposed;
  };
  const root = archive.get(proof.root.app)!;
  if (root.binding.kind === 'angle.lines' || root.binding.kind === 'angle.planes' || root.binding.kind === 'angle.linear-dihedral') {
    const angle = root.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'angle');
    if (angle) join([angle.app, root.id]);
  }
  if (root.binding.kind === 'angle.line-plane-projection') {
    const foot = root.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'foot-plane'),
      angle = root.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'angle');
    if (foot && angle && !groups.find((group) => group.includes(foot.app))!.includes(root.id)) join([foot.app, angle.app]);
  }
  if (triangularHeightArgument(proof)) {
    const middle = proof.applications.find((app) => app.binding.kind === 'construction.midpoint');
    const baseAltitude = proof.applications.find(
      (app) =>
        app.binding.kind === 'metric.isosceles-altitude' &&
        app.premises.some((ref) => ref.app === middle?.id) &&
        app.premises.some((ref) => archive.get(ref.app)!.binding.kind === 'source.admit'),
    );
    if (middle && baseAltitude) join([middle.id, baseAltitude.id]);
    const cosine = proof.applications.find((app) => app.binding.kind === 'angle.cosine');
    if (cosine) join([cosine.id, ...proof.applications.filter((app) => app.binding.kind === 'metric.pythagoras').map((app) => app.id)]);
  }
  if (root.binding.kind === 'angle.line-plane-distance') {
    const key = (line: readonly string[]) => JSON.stringify([...line].sort());
    if (key(root.binding.line) === key([root.binding.at, root.binding.far]) && !rightAreaVolumeArgument(proof)) {
      const distance = root.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'distance-sq');
      if (distance) join([distance.app, root.id]);
    }
  }
  for (const app of proof.applications) {
    if (app.binding.kind === 'volume.affine-scale') {
      const volume = app.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output].kind === 'tetra-volume-sq');
      if (volume) join([volume.app, app.id]);
    }
    if (app.binding.kind === 'metric.right-triangle-altitude') {
      const { at, foot } = app.binding,
        key = (line: readonly string[]) => JSON.stringify([...line].sort());
      const criterion = proof.applications.find(
        (member) => member.binding.kind === 'perpendicular.two-directions' && key(member.binding.line) === key([at, foot]),
      );
      if (criterion) join([criterion.id, app.id]);
    }
  }
  return foldCongruenceGroups(groups, proof, (apps) => blockRows(apps, proof) <= 9);
}
/** The angle read from a distance that equals the whole segment or vanishes: 90° or 0°, with a note of its own. */
function degenerateDistanceAngle(app: Application): boolean {
  return (
    app.binding.kind === 'angle.line-plane-distance' &&
    app.outputs.some((claim) => claim.kind === 'angle' && (radIsZero(claim.value.cosSquared) || radEq(claim.value.cosSquared, RAD_ONE)))
  );
}
function mergePresentationParts(groups: string[][], proof: ReplayedProof): string[][] {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const result: string[][] = [];
  for (const group of groups) {
    const previous = result.at(-1),
      before = previous?.map((id) => archive.get(id)!) ?? [],
      after = group.map((id) => archive.get(id)!);
    const has = (apps: readonly Application[], kind: string) => apps.some((app) => app.binding.kind === kind);
    const producers = new Set(before.map((app) => app.id));
    const direct = (app: Application) => app.premises.some((ref) => producers.has(ref.app));
    const root = archive.get(proof.root.app)!;
    const footAndAngle =
      has(before, 'projection.foot-plane') &&
      after.some(
        (app) =>
          (app.binding.kind === 'angle.line-plane-projection' && direct(app)) ||
          (app.binding.kind === 'angle.right-ratio' &&
            root.binding.kind === 'angle.line-plane-projection' &&
            root.premises.some((ref) => ref.app === app.id) &&
            root.premises.some((ref) => producers.has(ref.app) && archive.get(ref.app)!.outputs[ref.output].kind === 'foot-plane')),
      );
    const related =
      (has(before, 'metric.pythagoras') &&
        after.some((app) => (app.binding.kind === 'area.equilateral' || app.binding.kind === 'area.base-altitude') && direct(app))) ||
      (triangularHeightArgument(proof) &&
        has(before, 'construction.midpoint') &&
        after.some((app) => app.binding.kind === 'metric.isosceles-altitude' && direct(app))) ||
      // A zero or right angle carries its own justification of the degenerate case: it is read in a step of its own.
      (has(before, 'distance.from-volume') &&
        after.some((app) => app.binding.kind === 'angle.line-plane-distance' && direct(app) && !degenerateDistanceAngle(app))) ||
      footAndAngle;
    if (previous && related && blockRows([...before, ...after], proof) <= 9) {
      previous.push(...group);
    } else result.push([...group]);
  }
  return result;
}

function altitudeStartsParagraph(app: Application, prior: readonly Application[]): boolean {
  return app.rule === 'metric.isosceles-altitude' && prior.some((member) => member.rule === 'metric.pythagoras');
}

/** The authored carrier, transverse geometry and metric triangle teach distinct ideas. */
function authoredPlaneCarrierGroups(proof: ReplayedProof): string[][] | null {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const conclusion = archive.get(proof.root.app)!;
  const root = conclusion.outputs[proof.root.output];
  if (conclusion.binding.kind !== 'angle.line-plane-section' || root.kind !== 'angle' || root.target.kind !== 'line-plane') return null;
  const plane = root.target.plane;
  const transfers = new Set(
    proof.applications
      .filter((app) => {
        const b = app.binding;
        return (
          b.kind === 'incidence.replace-carrier' &&
          app.premises.filter((ref) => {
            const claim = archive.get(ref.app)!.outputs[ref.output];
            return claim.kind === 'on-line' && b.line.includes(claim.point);
          }).length === 2
        );
      })
      .map((app) => app.id),
  );
  const members = proof.applications.filter(
    (app) =>
      app.outputs.some((claim) => claim.kind === 'in-plane' && claim.plane === plane) && app.premises.some((ref) => transfers.has(ref.app)),
  );
  if (!members.length) return null;
  const groups = teachingGroups(proof);
  const phases = [
    members,
    proof.applications.filter((app) => app.rule === 'section.diagonal-midpoints'),
    proof.applications.filter((app) => app.rule === 'perpendicular.planes'),
    proof.applications.filter((app) => app.rule.startsWith('metric.')),
    proof.applications.filter((app) => app.rule === 'angle.right-ratio' || app.rule === 'angle.right-tangent'),
  ]
    .map((apps) => groups.stage(apps))
    .filter((ids) => ids.length);
  const rest = groups.remaining();
  if (rest.length) phases.push(rest);
  return phases.flatMap((ids) => {
    const parts: Application[][] = [];
    for (const id of ids) {
      const app = archive.get(id)!;
      let last = parts.at(-1);
      if (!last || blockRows([...last, app], proof) > 9) {
        last = [];
        parts.push(last);
      }
      last.push(app);
    }
    return parts.map((apps) => apps.map((app) => app.id));
  });
}

/**
 * Typical printed length of the sentence a theorem application adds to its block's note. A block repeats a sentence only once,
 * so the estimate counts each theorem once; only the long criteria of the perpendicularity chain are listed.
 */
const NOTE_LENGTH: Readonly<Record<string, number>> = {
  'metric.pythagoras-converse': 175,
  'definition.prism': 85,
  'metric.foot-line-lengths': 115,
  'parallel.perpendicular-transfer': 65,
  'perpendicular.two-directions': 115,
  'perpendicular.planes': 105,
  'perpendicular.plane-section': 150,
  'perpendicular.plane-direction': 80,
  'incidence.noncollinear-plane': 140,
  'section.nonparallel': 80,
  'section.native-face': 85,
  'section.parallelogram-bimedian': 210,
  'section.diagonal-midpoints': 145,
  'section.parallelogram': 165,
  'construction.midpoint': 35,
  'section.noncollinear': 80,
  'section.plane-definition': 70,
  'section.direction-transfer': 75,
  'section.direction-contained': 60,
  'position.native-outside': 105,
  'incidence.translation-direction': 110,
  'projection.common-foot': 140,
  'position.division-outside': 105,
};
export const noteLength = (applications: readonly Application[]): number =>
  [...new Set(applications.map((app) => app.rule))].reduce((total, rule) => total + (NOTE_LENGTH[rule] ?? 0), 0);

export const ANGLE_RENDER_POLICY: RenderPolicy = {
  id: 'angle-school-blocks-v2',
  partition(proof) {
    const technique = techniquePartition(proof, { rows: (apps) => blockRows(apps, proof) });
    if (technique) return foldGuardGroups(technique, proof, (apps) => blockRows(apps, proof) <= 9 && noteLength(apps) <= NOTE_BUDGET);
    const carriers = authoredPlaneCarrierGroups(proof);
    if (carriers) return carriers;
    const structural = structuralDiagonalGroups(proof);
    if (structural) return structural;
    const pyramidLines = pyramidLineGroups(proof, (apps) => blockRows(apps, proof));
    if (pyramidLines) return pyramidLines;
    if (areaProjectionArgument(proof)) return areaProjectionGroups(proof.applications, (apps) => blockRows(apps, proof));
    if (!regularPyramidAngleArgument(proof)) return null;
    const levels = new Map<string, number>(),
      stages = new Map<number, Application[]>();
    const triangle = proof.applications.some((app) => app.binding.kind === 'regular.centre' && app.binding.cycle.length === 3);
    for (const app of proof.applications) {
      const baseMedian =
        app.binding.kind === 'metric.isosceles-altitude' &&
        app.premises.filter((ref) => proof.applications.find((member) => member.id === ref.app)?.binding.kind === 'source.admit').length >=
          2;
      const own = !triangle
        ? app.rule.startsWith('angle.')
          ? 3
          : app.rule.startsWith('metric.')
            ? 2
            : app.rule.startsWith('parallel.') ||
                app.rule.startsWith('perpendicular.') ||
                ['regular.central-angle', 'regular.chord'].includes(app.rule)
              ? 1
              : 0
        : app.rule.startsWith('angle.')
          ? 3
          : app.rule.startsWith('metric.') && !baseMedian
            ? 2
            : app.rule === 'source.admit' ||
                app.rule.startsWith('incidence.') ||
                baseMedian ||
                (triangle && app.rule === 'construction.midpoint')
              ? 0
              : 1;
      const level = Math.max(own, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
      levels.set(app.id, level);
      stages.set(level, [...(stages.get(level) ?? []), app]);
    }
    const groups: Application[][] = [];
    for (const [, apps] of [...stages].sort(([a], [b]) => a - b)) {
      let current: Application[] = [];
      for (const app of apps) {
        if (current.length && (altitudeStartsParagraph(app, current) || blockRows([...current, app], proof) > 9)) {
          groups.push(current);
          current = [];
        }
        current.push(app);
      }
      if (current.length) groups.push(current);
    }
    return groups.map((group) => group.map((app) => app.id));
  },
  group(blocks, proof) {
    const schema = nativeAngleSchema(proof);
    return nativeBoxIntersectionArgument(proof) ||
      schema === 'face' ||
      schema === 'diagonals' ||
      schema === 'diameter' ||
      orthogonalMedianReuse(proof) ||
      equalIsoscelesArgument(proof) ||
      medianAngleArgument(proof) ||
      rightAreaVolumeArgument(proof) ||
      separateAltitudesArgument(proof)
      ? [blocks.flatMap((block) => block.applications.map((app) => app.id))]
      : schoolGroups(blocks, proof);
  },
  split(block, proof) {
    const terminal = cosineLineReading(proof, block.applications);
    if (terminal && terminal.rows <= 9) return [block.applications.map((app) => app.id)];
    if (areaProjectionArgument(proof)) return areaProjectionGroups(block.applications, (apps) => blockRows(apps, proof));
    if (nativeBoxIntersectionArgument(proof)) {
      const levels = new Map<string, number>(),
        stages = new Map<number, Application[]>();
      for (const app of block.applications) {
        const own =
          app.rule === 'angle.planes'
            ? 3
            : app.rule === 'angle.linear-dihedral' || app.rule === 'perpendicular.plane-direction'
              ? 2
              : app.rule.startsWith('angle.')
                ? 1
                : 0;
        const level = Math.max(own, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
        levels.set(app.id, level);
        stages.set(level, [...(stages.get(level) ?? []), app]);
      }
      const groups: Application[][] = [];
      for (const [, apps] of [...stages].sort(([a], [b]) => a - b)) {
        let current: Application[] = [];
        for (const app of apps) {
          if (current.length && blockRows([...current, app], proof) > 9) {
            groups.push(current);
            current = [];
          }
          current.push(app);
        }
        if (current.length) groups.push(current);
      }
      return groups.map((group) => group.map((app) => app.id));
    }
    const height = centroidHeightBlock(block.applications);
    if (height) {
      const radii = block.applications.filter((app) => app.binding.kind === 'regular.radius');
      return [
        block.applications.filter((app) => app.binding.kind !== 'regular.radius').map((app) => app.id),
        ...(radii.length ? [radii.map((app) => app.id)] : []),
      ];
    }
    const rightAreaVolume = rightAreaVolumeArgument(proof);
    const separateAltitudes = separateAltitudesArgument(proof);
    const lateralAltitude = lateralAltitudeCalculation(block.applications);
    if (medianAngleArgument(proof) || rightAreaVolume || separateAltitudes || lateralAltitude) {
      const categories = new Map<number, Application[]>(),
        levels = new Map<string, number>();
      for (const app of block.applications) {
        const own =
          separateAltitudes || lateralAltitude
            ? app.binding.kind === 'metric.isosceles-altitude'
              ? 2
              : app.binding.kind === 'metric.pythagoras'
                ? 1
                : app.rule.startsWith('angle.')
                  ? 3
                  : 0
            : rightAreaVolume
              ? app.rule.startsWith('angle.') || app.rule.startsWith('distance.')
                ? 2
                : app.rule.startsWith('metric.') || app.rule.startsWith('volume.')
                  ? 1
                  : 0
              : app.rule.startsWith('angle.')
                ? 1
                : 0;
        const category = Math.max(own, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
        levels.set(app.id, category);
        categories.set(category, [...(categories.get(category) ?? []), app]);
      }
      return [...categories]
        .sort(([a], [b]) => a - b)
        .flatMap(([, apps]) => {
          const parts: Application[][] = [];
          for (const app of apps) {
            let last = parts.at(-1);
            if (!last || blockRows([...last, app], proof) > 9 || (rightAreaVolume && degenerateDistanceAngle(app))) {
              last = [];
              parts.push(last);
            }
            last.push(app);
          }
          return parts.map((group) => group.map((app) => app.id));
        });
    }
    const schema = nativeAngleSchema(proof);
    const medianReuse = orthogonalMedianReuse(proof);
    const equalAltitudes = equalIsoscelesArgument(proof);
    if ((block.grouped && schema === 'face') || schema === 'diagonals' || schema === 'diameter' || medianReuse || equalAltitudes) {
      const categories = new Map<number, Application[]>(),
        levels = new Map<string, number>();
      for (const app of block.applications) {
        // The diagonals: [midpoint, parallelogram and its diagonals] / lengths / half-diagonals / the angle, each not before its premises.
        const own =
          app.rule === 'source.admit' ||
          app.rule.startsWith('perpendicular.') ||
          app.rule === 'incidence.line-in-plane' ||
          (app.rule.startsWith('metric.') && app.rule !== 'metric.division-length')
            ? 1
            : app.rule === 'metric.division-length'
              ? 2
              : app.rule.startsWith('angle.')
                ? 3
                : 0;
        const category =
          schema === 'diagonals'
            ? Math.max(own, ...app.premises.map((ref) => levels.get(ref.app) ?? 0))
            : equalAltitudes
              ? app.binding.kind === 'metric.isosceles-altitude'
                ? 1
                : app.rule.startsWith('metric.') || app.rule === 'definition.octahedron'
                  ? 2
                  : app.binding.kind === 'angle.cosine'
                    ? 3
                    : app.rule.startsWith('angle.')
                      ? 3
                      : 0
              : medianReuse
                ? app.rule.startsWith('angle.')
                  ? 2
                  : app.rule.startsWith('perpendicular.')
                    ? 1
                    : 0
                : schema === 'face'
                  ? app.rule.startsWith('angle.')
                    ? 2
                    : ['definition.box', 'section.parallelogram'].includes(app.rule)
                      ? 0
                      : 1
                  : app.rule === 'regular.central-angle'
                    ? 1
                    : app.rule === 'regular.diameter-incidence' || app.rule.startsWith('angle.')
                      ? 2
                      : 0;
        levels.set(app.id, category);
        categories.set(category, [...(categories.get(category) ?? []), app]);
      }
      const partition: string[][] = [];
      for (const [, applications] of [...categories].sort(([a], [b]) => a - b)) {
        let current: Application[] = [];
        for (const app of applications) {
          if (current.length && blockRows([...current, app], proof) > 9) {
            partition.push(current.map((member) => member.id));
            current = [];
          }
          current.push(app);
        }
        if (current.length) partition.push(current.map((member) => member.id));
      }
      return partition;
    }
    const consumed = consumedSlots(proof),
      levels = new Map<string, number>(),
      stages = new Map<number, Application[]>();
    // Keep a centre construction separate from a height-direction chain that also
    // transfers a collinear direction or computes a central angle.
    const heightChain =
      block.applications.some((app) => app.rule === 'pyramid.height-direction') &&
      block.applications.some((app) => app.rule === 'parallel.perpendicular-transfer' || app.rule === 'regular.central-angle');
    for (const app of block.applications) {
      const geometryStage =
        (schema !== 'perpendicular' && app.rule === 'perpendicular.two-directions') ||
        (heightChain && ['pyramid.height-direction', 'pyramid.stated-height'].includes(app.rule))
          ? 1
          : schema === 'perpendicular' && app.rule === 'perpendicular.two-directions'
            ? 2
            : foldedDistance(app, proof)
              ? stage(proof.applications.find((member) => member.id === proof.root.app)!)
              : stage(app);
      const level = Math.max(geometryStage, ...app.premises.map((ref) => levels.get(ref.app) ?? 0));
      levels.set(app.id, level);
      stages.set(level, [...(stages.get(level) ?? []), app]);
    }
    const first = stages.get(0);
    const ratioDirections =
      stages.has(6) &&
      first?.some((app) => app.rule === 'definition.prism') &&
      first.some((app) => app.rule === 'parallel.perpendicular-transfer');
    if (
      first &&
      stages.size > 1 &&
      !ratioDirections &&
      !(
        proof.applications.every((app) => !app.introduces.length) &&
        block.applications.some(
          (app) =>
            app.binding.kind === 'angle.dihedral-realization' &&
            app.binding.firstFoot !== app.binding.secondFoot &&
            premises(app, proof).some((claim) => claim.kind === 'equal-directed-segments'),
        ) &&
        block.applications.some((app) => app.binding.kind === 'projection.foot-line')
      ) &&
      !(schema === 'perpendicular' && first.some((app) => app.outputs.some((claim) => claim.kind === 'division'))) &&
      !first.some((app) => app.introduces.length)
    ) {
      const next = Math.min(...[...stages.keys()].filter((level) => level > 0));
      stages.set(next, [...first, ...stages.get(next)!]);
      stages.delete(0);
    }
    const groups: string[][] = [];
    for (const [, applications] of [...stages].sort(([a], [b]) => a - b)) {
      let current: string[] = [];
      for (const app of applications) {
        const root = app.id === proof.root.app ? app.outputs[proof.root.output] : null;
        const conclusion = root?.kind === 'angle' && (root.target.kind === 'planes' || root.target.kind === 'dihedral') ? 1 : 0;
        const size = rows(app, consumed, proof) + conclusion;
        if (!Number.isSafeInteger(size) || size < 0 || size > 9) throw new Error(`Invalid angle row profile for ${app.rule}`);
        const prior = current.map((id) => proof.applications.find((member) => member.id === id)!);
        const altitudeBoundary = altitudeStartsParagraph(app, prior);
        if (current.length && (altitudeBoundary || blockRows([...prior, app], proof) > 9 || noteLength([...prior, app]) > NOTE_BUDGET)) {
          groups.push(current);
          current = [];
        }
        current.push(app.id);
        // The carrier transfer closes its own argument: the native parallelogram,
        // original plane direction and anchor establish the new contained line.
        // A following normal criterion needs a separate explanatory paragraph.
        if (app.binding.kind === 'section.parallel-membership') {
          groups.push(current);
          current = [];
        }
      }
      if (current.length) groups.push(current);
    }
    return foldGuardGroups(
      mergePresentationParts(groups, proof),
      proof,
      (apps) => blockRows(apps, proof) <= 9 && noteLength(apps) <= NOTE_BUDGET,
    );
  },
};
