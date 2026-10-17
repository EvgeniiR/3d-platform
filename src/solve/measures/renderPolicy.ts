/** Physical row envelopes and actual argument stages drive both ranking and rendering. */
import { factKey, stableKey } from '../claim/identity';
import { RAD_ONE, radSub } from '../../math/rad';
import type { Application, RenderPolicy, ReplayedProof } from '../claim/types';
import { equalPythagoreanCalculations } from '../angles/renderPolicy';
import { consumedSlots } from '../templates/math';
import { sectionRatiosProfile } from '../templates/sectionRatios';
import { sectionIncidenceProfile } from '../templates/sectionIncidence';
import { distanceFormulaProfile } from '../templates/distanceMath';
import { measureReadingProfile } from '../templates/measureReadings';
import { faceCentresProfile } from '../templates/faceCentres';
import { incidenceSeparationProfile } from '../templates/incidenceSeparation';
import { positionProfile } from '../templates/positions';
import { equalHexagonAltitudes } from './renderFolds';
import { equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import { compactMeasureRows, compactMeasureStage, measureArgumentStages } from './qualityAssemblies';

/** The same checked calculations can share substitution text, while every application remains visible in diagnostics. */
export function measureBlockRows(applications: readonly Application[], proof: ReplayedProof): number {
  const consumed = consumedSlots(proof),
    compact = compactMeasureStage(applications, proof),
    folds = equalPythagoreanCalculations(applications, proof),
    hexagons = equalHexagonAltitudes(applications, proof),
    isosceles = equalIsoscelesCalculations(applications, proof).filter((group) => (equalIsoscelesProfile(group, proof) ?? 10) <= 9),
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
      (measureReadingProfile(app, consumed) ??
        faceCentresProfile(app, consumed) ??
        incidenceSeparationProfile(app, consumed) ??
        positionProfile(app, consumed) ??
        sectionRatiosProfile(app, consumed) ??
        sectionIncidenceProfile(app, consumed) ??
        distanceFormulaProfile(app, consumed)) +
      (app.rule === 'perpendicular.plane-direction' ? 1 : 0)
    );
  }, 0);
}

export const MEASURE_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'native-measure-school-v1',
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
    for (const app of block.applications) {
      const next = app.rule.startsWith('volume.') ? 2 : app.rule.startsWith('area.') ? 1 : stage < 0 ? 0 : stage;
      const count = measureBlockRows([app], proof);
      if (!Number.isSafeInteger(count) || count < 0 || count > 9) throw Error(`Invalid measure row profile: ${app.rule}`);
      const constructionBoundary =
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
