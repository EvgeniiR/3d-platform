/** A projection-area comparison needs the two proved finite outlines, not infinite plane patches. */
import type { Application, Cycle, ReplayedProof } from '../claim/types';

export function sectionProjectionDiagram(
  applications: readonly Application[],
  proof: ReplayedProof,
): { readonly source: Cycle; readonly projected: Cycle } | null {
  if (
    !applications.every(
      (app) => app.rule === 'section.area-projection' || app.rule === 'section.area-goal' || app.rule.startsWith('incidence.'),
    )
  )
    return null;
  const direct = applications.find((app) => app.binding.kind === 'section.area-projection');
  const goal = applications.find((app) => app.binding.kind === 'section.area-goal');
  const producer =
    direct ??
    goal?.premises
      .map((ref) => proof.applications.find((app) => app.id === ref.app))
      .find((app) => app?.binding.kind === 'section.area-projection');
  if (producer?.binding.kind !== 'section.area-projection') return null;
  return { source: producer.binding.cycle, projected: producer.binding.projected };
}
