/** Teaching events for a checked square-base midpoint section and its signed dihedral. */
import { teachingGroups } from '../claim/teachingGroups';
import type { ReplayedProof } from '../claim/types';

export function pyramidDihedralGroups(proof: ReplayedProof): readonly (readonly string[])[] | null {
  const { archive, stage, remaining } = teachingGroups(proof);
  const root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'angle.dihedral-realization') return null;
  const originalSides = [root.binding.first, root.binding.second];
  const centre = proof.applications.find((app) => app.binding.kind === 'square.centre');
  const radius = proof.applications.find((app) => app.binding.kind === 'square.midpoint-radius');
  const midline = proof.applications.find((app) => app.binding.kind === 'section.thales-converse');
  const height = proof.applications.find((app) => app.binding.kind === 'perpendicular.plane-direction');
  const lateral = proof.applications.find((app) => app.binding.kind === 'perpendicular.three');
  if (!centre || !radius || !midline || !height || !lateral) return null;
  const nativeFeet = proof.applications.filter(
    (app) =>
      app.binding.kind === 'projection.foot-line' &&
      originalSides.includes(app.binding.point) &&
      app.binding.point !== (lateral.binding.kind === 'perpendicular.three' ? lateral.binding.point : null),
  );
  const projectedFoot = proof.applications.filter(
    (app) =>
      app.binding.kind === 'projection.foot-line' &&
      !nativeFeet.includes(app) &&
      app.binding.point !== (lateral.binding.kind === 'perpendicular.three' ? lateral.binding.point : null),
  );
  return [
    stage([centre]),
    stage([radius, ...nativeFeet]),
    stage([midline]),
    stage([height, ...projectedFoot]),
    stage([lateral]),
    remaining(),
  ].filter((group) => group.length);
}
