import { sectionMetricDirectionProfile } from '../templates/sectionMetricDirections';
import { congruentTriangleStages } from './congruentTriangleTeaching';
import { techniquePartition } from '../planning/techniques/presentation';
import { affineVolumeStages, affineVolumeComparisonStage } from './affineVolumeTeaching';
import { intersectionRatioAssembly, intersectionRatioRows } from './intersectionRatioPresentation';
import { parallelProjectionProfile } from '../templates/parallelProjection';
import { residualMeasureAssembly, residualMeasureRows } from './residualPresentation';
import { centroidStages, centroidRows } from './centroidPresentation';
import { generalDefinitionsProfile } from '../templates/generalDefinitions';
/** Physical row envelopes and actual argument stages drive both ranking and rendering. */
import { factKey, stableKey } from '../claim/identity';
import { RAD_ONE, radSub } from '../../math/rad';
import type { Application, ProofSnapshot, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { composedMeasurePolicy } from './stageComposition';
import { equalPythagoreanCalculations } from '../angles/renderPolicy';
import { consumedSlots } from '../templates/math';
import { compactInscribedPythagoras } from '../templates/givenLengths';
import { sectionRatiosProfile } from '../templates/sectionRatios';
import { nativeSolidPropertiesProfile } from '../templates/nativeSolidProperties';
import { sectionIncidenceProfile } from '../templates/sectionIncidence';
import { distanceFormulaProfile } from '../templates/distanceMath';
import { regularDiameterProfile } from '../templates/regularDiameter';
import { measureReadingProfile } from '../templates/measureReadings';
import { faceCentresProfile } from '../templates/faceCentres';
import { incidenceSeparationProfile } from '../templates/incidenceSeparation';
import { positionProfile } from '../templates/positions';
import { equalHexagonAltitudes } from './renderFolds';
import { equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import { compactMeasureRows, compactMeasureStage, measureArgumentStages } from './qualityAssemblies';

/** The same checked calculations can share substitution text, while every application remains visible in diagnostics. */
export function measureBlockRows(applications: readonly Application[], proof: ReplayedProof): number {
  const comparisons = affineVolumeComparisonStage(applications, proof);
  if (comparisons) return 3 * comparisons.length;
  const projectionRows = intersectionRatioRows(applications, proof);
  if (projectionRows !== null) return projectionRows;
  const consumed = consumedSlots(proof),
    compact = compactMeasureStage(applications, proof),
    folds = equalPythagoreanCalculations(applications, proof),
    hexagons = equalHexagonAltitudes(applications, proof),
    isosceles =
      residualMeasureAssembly(proof)?.kind === 'tetrahedron-medians'
        ? []
        : equalIsoscelesCalculations(applications, proof).filter((group) => (equalIsoscelesProfile(group, proof) ?? 10) <= 9),
    midpointFacts = new Set(
      isosceles.flatMap((group) =>
        group.flatMap((app) =>
          app.premises
            .map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output])
            .filter((claim) => claim.kind === 'division')
            .map(factKey),
        ),
      ),
    ),
    givens = new Set<string>();
  return applications.reduce((rows, app) => {
    if (app.rule === 'source.admit')
      return (
        rows +
        app.outputs.filter((c) => c.kind === 'on-line' || c.kind === 'parallel-directions' || c.kind === 'in-plane').length +
        app.outputs.filter((claim, at) => {
          if (claim.kind !== 'length-sq' || !consumed.get(app.id)?.has(at)) return false;
          const key = stableKey(claim.value);
          if (givens.has(key)) return false;
          givens.add(key);
          return true;
        }).length
      );
    const fold = folds.find((group) => group.includes(app));
    if (fold) return rows + (fold[0] === app ? 3 : 0);
    const hexagon = hexagons.find((group) => group.includes(app));
    if (hexagon) return rows + (hexagon[0] === app ? hexagon.length + 2 : 0);
    const equal = isosceles.find((group) => group.includes(app));
    if (equal) return rows + (equal[0] === app ? equalIsoscelesProfile(equal, proof)! : 0);
    if (app.binding.kind === 'construction.midpoint' && app.outputs.some((claim) => midpointFacts.has(factKey(claim)))) return rows;
    if (compactInscribedPythagoras(app, applications)) return rows + 2;
    const residual = residualMeasureRows(app, proof);
    if (residual !== null) return rows + residual;
    const centroid = centroidRows(app, proof);
    if (centroid !== null) return rows + centroid;
    const compactRows = compactMeasureRows(app, compact, proof);
    if (compactRows !== null) return rows + compactRows;
    // The shared Thales fragment has two share rows and two conclusions when no scalar expansion is needed.
    if (app.binding.kind === 'section.thales-converse') {
      const apex = app.binding.apex,
        inputs = app.premises.map((ref) => proof.applications.find((parent) => parent.id === ref.app)!.outputs[ref.output]),
        divisions = inputs.filter((claim) => claim.kind === 'division'),
        scale = app.outputs.find((claim) => claim.kind === 'directed-scale');
      if (
        divisions.length === 2 &&
        divisions.every((claim) => (claim.a === apex ? claim.t : radSub(RAD_ONE, claim.t)).terms.length <= 1) &&
        scale &&
        scale.scale.terms.length <= 1
      )
        return rows + 4;
    }
    return (
      rows +
      ((app.binding.kind === 'perpendicular.parallel-normal' ? sectionMetricDirectionProfile(app) : null) ??
        parallelProjectionProfile(app) ??
        generalDefinitionsProfile(app, consumed) ??
        (app.binding.kind === 'length.cosine' ? 6 : null) ??
        measureReadingProfile(app, consumed) ??
        faceCentresProfile(app, consumed) ??
        incidenceSeparationProfile(app, consumed) ??
        positionProfile(app, consumed) ??
        sectionRatiosProfile(app, consumed) ??
        sectionIncidenceProfile(app, consumed) ??
        nativeSolidPropertiesProfile(app, consumed) ??
        regularDiameterProfile(app) ??
        distanceFormulaProfile(app, consumed))
    );
  }, 0);
}

const CROSSING_RULES: ReadonlySet<string> = new Set(['section.diagonal-midpoints', 'centre.medians-cross']);

/**
 * The theorem that places an authored crossing is a paragraph of its own: what it rests on comes first, the metric reading
 * after it. No application moves before a premise, since the first stage is closed under premises.
 */
function crossingStageOf(proof: ReplayedProof): ((app: Application) => number) | null {
  const crossings = proof.applications.filter((app) => CROSSING_RULES.has(app.rule));
  if (!crossings.length) return null;
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    rests = new Set<string>();
  const visit = (id: string) => {
    if (rests.has(id)) return;
    rests.add(id);
    archive.get(id)?.premises.forEach((ref) => visit(ref.app));
  };
  crossings.forEach((app) => app.premises.forEach((ref) => visit(ref.app)));
  return (app) => (CROSSING_RULES.has(app.rule) ? 1 : rests.has(app.id) ? 0 : 2);
}

export const MEASURE_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'native-measure-school-v1',
  partition(proof) {
    const technique = techniquePartition(proof, { rows: (apps) => measureBlockRows(apps, proof) });
    if (technique) return technique;
    const congruent = congruentTriangleStages(proof);
    if (congruent) return congruent.map((stage) => stage.map((app) => app.id));
    const affine = affineVolumeStages(proof);
    if (affine && affine.every((stage) => measureBlockRows(stage, proof) <= 9)) return affine.map((stage) => stage.map((app) => app.id));
    const projection = intersectionRatioAssembly(proof);
    if (projection) return projection.stages.map((stage) => stage.map((app) => app.id));
    return (residualMeasureAssembly(proof)?.stages ?? centroidStages(proof))?.map((group) => group.map((app) => app.id)) ?? null;
  },
  group(blocks) {
    const groups: string[][] = [];
    let current: string[] = [],
      introduced = 0;
    for (const block of blocks) {
      const count = block.applications.reduce((sum, app) => sum + app.introduces.length, 0);
      if (current.length && introduced + count > 1) {
        groups.push(current);
        current = [];
        introduced = 0;
      }
      current.push(...block.applications.map((app) => app.id));
      introduced += count;
    }
    if (current.length) groups.push(current);
    return groups;
  },
  split(block, proof) {
    const affine = affineVolumeStages(proof);
    if (
      (affine?.every((stage) => measureBlockRows(stage, proof) <= 9) &&
        affine.some((stage) => stage.length === block.applications.length && stage.every((app) => block.applications.includes(app)))) ||
      congruentTriangleStages(proof) ||
      intersectionRatioAssembly(proof) ||
      centroidStages(proof) ||
      residualMeasureAssembly(proof)
    )
      return [block.applications.map((app) => app.id)];
    const ratio = ratioLengthStages(block.applications, proof);
    if (ratio) return ratio;
    const stages = measureArgumentStages(block.applications, proof);
    if (stages && stages.every((group) => group.length && measureBlockRows(group, proof) <= 9))
      return stages.map((group) => group.map((app) => app.id));
    const octahedron = octahedronStages(block.applications, proof);
    if (octahedron) return octahedron;
    const groups: string[][] = [];
    let current: Application[] = [],
      stage = -1;
    const crossing = crossingStageOf(proof);
    const ordered = crossing ? block.applications.slice().sort((a, b) => crossing(a) - crossing(b)) : block.applications;
    for (const app of ordered) {
      const next = app.rule.startsWith('volume.') ? 2 : app.rule.startsWith('area.') ? 1 : stage < 0 ? 0 : stage;
      const count = measureBlockRows([app], proof);
      if (!Number.isSafeInteger(count) || count < 0 || count > 9) throw Error(`Invalid measure row profile: ${app.rule}`);
      const constructionBoundary =
        (app.rule === 'metric.congruent-right-triangles' && current.some((member) => member.rule.startsWith('metric.'))) ||
        (app.rule === 'metric.pythagoras' && current.some((member) => member.rule === 'metric.congruent-right-triangles')) ||
        (app.rule === 'area.edge-scale' &&
          current.some((member) => member.rule.startsWith('area.') && member.rule !== 'area.edge-scale')) ||
        (crossing && current.length > 0 && crossing(app) !== crossing(current[current.length - 1])) ||
        app.rule === 'parallel.midpoint-transfer' ||
        app.rule === 'parallel.perpendicular-transfer' ||
        (app.rule === 'definition.box' && current.some((member) => member.rule === 'metric.division-pair')) ||
        (app.rule === 'regular.radius' &&
          proof.applications.flatMap((member) => member.introduces).length > 1 &&
          current.some((member) => member.rule === 'regular.centre')) ||
        (app.rule === 'pyramid.height-direction' && current.some((member) => member.rule === 'regular.radius')) ||
        (app.rule === 'regular.radius' && current.some((member) => member.rule === 'pyramid.height-direction')) ||
        (app.rule === 'pyramid.height-direction' && current.some((member) => member.rule === 'metric.pythagoras')) ||
        (app.binding.kind === 'regular.radius' &&
          app.binding.cycle.length === 6 &&
          current.some((member) => member.rule === 'regular.centre'));
      if (
        current.length &&
        (measureBlockRows([...current, app], proof) > 9 || next > stage || app.rule === 'regular.central-angle' || constructionBoundary)
      ) {
        groups.push(current.map((app) => app.id));
        current = [];
      }
      current.push(app);
      stage = next;
    }
    if (current.length) groups.push(current.map((app) => app.id));
    return groups;
  },
});

/** Source-aware admission retains ordinary paragraphs whenever a connected consumer stage does not fit. */
export function createMeasureRenderPolicy(
  snapshot: ProofSnapshot,
  rules: RuleRegistry,
  fixedNames: Readonly<Record<string, string>> = {},
): RenderPolicy {
  return composedMeasurePolicy(snapshot, rules, MEASURE_RENDER_POLICY, fixedNames);
}

/** Face metrics precede the body diagonal and the dimensionless reading; no mathematical fragment is discarded. */
function ratioLengthStages(applications: readonly Application[], proof: ReplayedProof): readonly (readonly string[])[] | null {
  const root = applications.find((app) => app.id === proof.root.app),
    archive = new Map(applications.map((app) => [app.id, app])),
    pythagoras = applications.filter((app) => app.rule === 'metric.pythagoras');
  if (root?.binding.kind !== 'measure.ratio-lengths' || pythagoras.length !== 3 || applications.some((app) => app.introduces.length))
    return null;
  const allowed = new Set([
    'source.admit',
    'definition.box',
    'metric.pythagoras',
    'incidence.definition',
    'incidence.line-in-plane',
    'perpendicular.plane-direction',
    'measure.ratio-lengths',
  ]);
  if (applications.some((app) => !allowed.has(app.rule))) return null;
  const body = pythagoras.filter((app) => app.premises.some((ref) => archive.get(ref.app)?.rule === 'metric.pythagoras'));
  if (body.length !== 1 || !root.premises.some((ref) => ref.app === body[0].id)) return null;
  const owners = new Map<string, number>();
  const visit = (id: string, stage: number) => {
    if (owners.has(id)) return;
    const app = archive.get(id);
    if (!app) return;
    owners.set(id, stage);
    app.premises.forEach((ref) => visit(ref.app, stage));
  };
  pythagoras.filter((app) => app !== body[0]).forEach((app) => visit(app.id, 0));
  visit(body[0].id, 1);
  visit(root.id, 2);
  if (owners.size !== applications.length) return null;
  const groups = [0, 1, 2].map((stage) => applications.filter((app) => owners.get(app.id) === stage));
  if (groups.some((group) => !group.length || measureBlockRows(group, proof) > 9)) return null;
  return groups.map((group) => group.map((app) => app.id));
}

/** Ancestor-closed stages of the one-midpoint, two-isosceles height argument. */
function octahedronStages(applications: readonly Application[], proof: ReplayedProof): readonly (readonly string[])[] | null {
  const root = applications.find((app) => app.id === proof.root.app),
    equal = equalIsoscelesCalculations(applications, proof).find((group) => group.length === 2),
    normal = applications.find((app) => app.rule === 'perpendicular.two-directions'),
    converse = applications.find((app) => app.rule === 'metric.pythagoras-converse'),
    area = applications.find((app) => app.rule === 'area.right-triangle');
  if (
    root?.binding.kind !== 'volume.base-height' ||
    !equal ||
    !normal ||
    !converse ||
    !area ||
    applications.flatMap((app) => app.introduces).length !== 1
  )
    return null;
  const foot = root.binding.foot;
  if (!equal.every((app) => app.binding.kind === 'metric.isosceles-altitude' && app.binding.midpoint === foot)) return null;
  const archive = new Map(applications.map((app) => [app.id, app])),
    owners = new Map<string, number>();
  const visit = (id: string, stage: number) => {
    if (owners.has(id)) return;
    const app = archive.get(id);
    if (!app) return;
    owners.set(id, stage);
    app.premises.forEach((ref) => visit(ref.app, stage));
  };
  for (const app of applications.filter((app) => app.rule === 'source.admit')) visit(app.id, 0);
  visit(area.id, 0);
  for (const app of applications.filter((app) => app.rule === 'metric.pythagoras')) visit(app.id, 0);
  equal.forEach((app) => visit(app.id, 1));
  visit(normal.id, 2);
  visit(root.id, 3);
  if (owners.size !== applications.length) return null;
  const groups = [0, 1, 2, 3].map((stage) => applications.filter((app) => owners.get(app.id) === stage));
  if (groups.some((group) => !group.length || measureBlockRows(group, proof) > 9)) return null;
  return groups.map((group) => group.map((app) => app.id));
}
