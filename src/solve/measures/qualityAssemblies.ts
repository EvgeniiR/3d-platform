/** Bounded, ancestor-closed presentation of retained measure arguments. */
import { RAD_ONE, radAbs, radDiv, radEq, radFromInt, radMul, radSign, radSquare } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import { directedScaleValue } from '../rules/sectionRatios';

type Length = Extract<Claim, { kind: 'length-sq' }>;
export type MeasureAssembly = 'similar-volume' | 'midline-area' | 'box-projection';
export function measureAssembly(proof: ReplayedProof): MeasureAssembly | null {
  const apps = proof.applications,
    root = apps.find((app) => app.id === proof.root.app),
    count = (kind: string) => apps.filter((app) => app.rule === kind).length;
  if (
    root?.rule === 'volume.affine-scale' &&
    count('volume.affine-scale') === 3 &&
    count('volume.base-height') === 1 &&
    count('regular.centre') === 1 &&
    count('regular.radius') === 1 &&
    apps.some((app) => app.binding.kind === 'regular.radius' && app.binding.cycle.length === 3) &&
    apps.flatMap((app) => app.introduces).length === 1
  )
    return 'similar-volume';
  if (
    root?.rule === 'area.equilateral' &&
    count('section.thales-converse') === 3 &&
    count('section.scale-length') === 3 &&
    equalMidlineInputs(proof)
  )
    return 'midline-area';
  if (
    root?.rule === 'metric.pythagoras' &&
    count('metric.pythagoras') === 2 &&
    count('parallel.midpoint-transfer') === 1 &&
    count('metric.equal-segment') === 1 &&
    count('parallel.perpendicular-transfer') === 2 &&
    count('metric.division-pair') === 1 &&
    apps.flatMap((app) => app.introduces).length === 1
  )
    return 'box-projection';
  return null;
}
function equalMidlineInputs(proof: ReplayedProof): boolean {
  const archive = new Map(proof.applications.map((app) => [app.id, app])),
    half = radDiv(RAD_ONE, radFromInt(2))!;
  let first: Length | undefined;
  for (const app of proof.applications.filter((app) => app.rule === 'section.scale-length')) {
    const b = app.binding;
    if (b.kind !== 'section.scale-length') return false;
    const parents = app.premises.map((ref) => ({ app: archive.get(ref.app)!, claim: archive.get(ref.app)!.outputs[ref.output] }));
    const scale = parents.find(({ claim }) => claim.kind === 'directed-scale');
    const side = parents.map(({ claim }) => claim).find((claim): claim is Length => claim.kind === 'length-sq');
    const output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq');
    const coefficient = scale?.claim.kind === 'directed-scale' ? directedScaleValue(scale.claim, b.first, b.second) : null;
    if (
      !scale ||
      scale.app.rule !== 'section.thales-converse' ||
      scale.claim.kind !== 'directed-scale' ||
      !coefficient ||
      !radEq(radAbs(coefficient), half) ||
      !side ||
      radSign(side.value) <= 0 ||
      (first && !radEq(first.value, side.value)) ||
      !output ||
      !radEq(output.value, radMul(radSquare(coefficient), side.value))
    )
      return false;
    if (stableKey(canonicalLine(side.segment)) !== stableKey(canonicalLine(b.second))) return false;
    first = side;
  }
  return !!first;
}
export type CompactMeasureStage = 'centre-height' | 'three-midlines' | 'right-projection';
export function compactMeasureStage(apps: readonly Application[], proof: ReplayedProof): CompactMeasureStage | null {
  const kind = measureAssembly(proof),
    count = (rule: string) => apps.filter((app) => app.rule === rule).length;
  if (kind === 'similar-volume' && count('regular.centre') === 1 && count('regular.radius') === 1 && count('metric.pythagoras-leg') === 1)
    return 'centre-height';
  if (kind === 'midline-area' && count('section.thales-converse') === 3 && count('section.scale-length') === 3) return 'three-midlines';
  if (
    kind === 'box-projection' &&
    count('parallel.midpoint-transfer') === 1 &&
    count('parallel.perpendicular-transfer') === 2 &&
    count('metric.pythagoras') === 2
  )
    return 'right-projection';
  return null;
}
export function compactMeasureRows(app: Application, stage: CompactMeasureStage | null, proof: ReplayedProof): number | null {
  if (stage === 'centre-height') {
    if (app.rule === 'regular.centre') return 0;
    if (app.rule === 'regular.radius') return 2;
  }
  if (stage === 'three-midlines') {
    if (app.rule === 'section.thales-converse') return 1;
    if (app.rule === 'section.scale-length') return proof.applications.find((a) => a.rule === 'section.scale-length') === app ? 3 : 1;
  }
  if (stage === 'right-projection') {
    if (app.rule === 'parallel.midpoint-transfer' || app.rule === 'parallel.perpendicular-transfer' || app.rule === 'metric.equal-segment')
      return 1;
    if (app.rule === 'metric.pythagoras') return app.id === proof.root.app ? 2 : 1;
  }
  return null;
}
export function measureArgumentStages(apps: readonly Application[], proof: ReplayedProof): readonly (readonly Application[])[] | null {
  if (apps.length !== proof.applications.length) return null;
  const kind = measureAssembly(proof);
  if (!kind) return null;
  const archive = new Map(apps.map((app) => [app.id, app])),
    owners = new Map<string, number>();
  const visit = (id: string, stage: number) => {
    if (owners.has(id)) return;
    const app = archive.get(id)!;
    owners.set(id, stage);
    app.premises.forEach((ref) => visit(ref.app, stage));
  };
  for (const app of apps.filter((app) => app.rule === 'source.admit')) visit(app.id, 0);
  if (kind === 'similar-volume') {
    apps.filter((app) => app.rule.startsWith('area.')).forEach((app) => visit(app.id, 0));
    apps.filter((app) => app.rule === 'metric.pythagoras-leg').forEach((app) => visit(app.id, 1));
    apps.filter((app) => app.rule === 'volume.base-height').forEach((app) => visit(app.id, 2));
    visit(proof.root.app, 3);
  } else if (kind === 'midline-area') {
    apps.filter((app) => app.rule === 'section.noncollinear').forEach((app) => visit(app.id, 0));
    apps.filter((app) => app.rule === 'section.scale-length').forEach((app) => visit(app.id, 1));
    visit(proof.root.app, 2);
  } else {
    apps.filter((app) => app.rule === 'metric.division-pair').forEach((app) => visit(app.id, 0));
    visit(proof.root.app, 1);
  }
  if (owners.size !== apps.length) return null;
  const count = kind === 'similar-volume' ? 4 : kind === 'midline-area' ? 3 : 2;
  return Array.from({ length: count }, (_, stage) => apps.filter((app) => owners.get(app.id) === stage));
}
