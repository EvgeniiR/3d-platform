/** Qualitative square-diagonal, plane-criterion and angle-reading events. */
import { teachingGroups } from '../claim/teachingGroups';
import type { ReplayedProof } from '../claim/types';

export function structuralDiagonalGroups(proof: ReplayedProof): readonly (readonly string[])[] | null {
  const { archive, stage, remaining } = teachingGroups(proof);
  if (archive.get(proof.root.app)?.binding.kind !== 'angle.lines-directions') return null;
  const square = proof.applications.find((app) => app.binding.kind === 'square.diagonal-directions');
  if (!square || proof.applications.some((app) => app.introduces.length || app.rule.startsWith('metric.'))) return null;
  const criterion = proof.applications.find((app) => app.binding.kind === 'perpendicular.two-directions');
  if (!criterion) return null;
  const nativeDirection = proof.applications.find(
    (app) =>
      app.binding.kind === 'perpendicular.plane-direction' &&
      app.premises.some((ref) => archive.get(ref.app)?.binding.kind === 'definition.box'),
  );
  return [stage([square, ...(nativeDirection ? [nativeDirection] : [])]), stage([criterion]), remaining()].filter((group) => group.length);
}
