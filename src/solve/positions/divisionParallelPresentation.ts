/** Two school stages for the retained Thales, square-direction and strict-exclusion chain. */
import type { Application, ReplayedProof } from '../claim/types';

export function divisionParallelProof(proof: ReplayedProof): boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app);
  if (root?.rule !== 'position.parallel-lines') return false;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const parents = (app: Application) => app.premises.map((ref) => archive.get(ref.app)!);
  const direction = parents(root).find((app) => app.rule === 'parallel.transitive'),
    exclusion = parents(root).find((app) => app.rule === 'position.division-outside');
  if (!direction || !exclusion) return false;
  const chords = parents(direction).find((app) => app.rule === 'regular.parallel-chords');
  return (
    chords?.binding.kind === 'regular.parallel-chords' &&
    chords.binding.cycle.length === 4 &&
    parents(direction).some((app) => app.rule === 'section.thales-converse') &&
    parents(exclusion).some((app) => app.rule === 'position.native-outside')
  );
}
