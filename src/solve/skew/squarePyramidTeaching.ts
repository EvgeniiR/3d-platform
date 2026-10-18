/** The plane-distance ancestor keeps its existing school paragraphs inside the skew proof. */
import type { ReplayedProof } from '../claim/types';
import { teachingGroups } from './teachingGroups';

export function squarePyramidTeaching(proof: ReplayedProof) {
  const { archive, closure, stage, remaining } = teachingGroups(proof);
  const root = archive.get(proof.root.app),
    binding = root?.binding;
  if (binding?.kind !== 'distance.lines-plane') return null;
  const distanceRef = root!.premises.find((ref) => {
    const claim = archive.get(ref.app)?.outputs[ref.output];
    return claim?.kind === 'distance-sq' && claim.point === binding.point && claim.plane === binding.plane;
  });
  if (!distanceRef) return null;
  const pointPlaneIds = closure(distanceRef);
  const pointPlane = proof.applications.filter((app) => pointPlaneIds.has(app.id));
  const radius = pointPlane.find(
    (app) => app.binding.kind === 'regular.radius' && app.binding.cycle.length === 4 && app.binding.sideMidpoint,
  );
  if (radius?.binding.kind !== 'regular.radius') return null;
  const centre = radius.binding.centre,
    midpoint = radius.binding.sideMidpoint!;
  const altitude = pointPlane.find((app) => app.binding.kind === 'metric.right-triangle-altitude' && app.binding.at === centre);
  const height = pointPlane.find((app) => app.binding.kind === 'pyramid.stated-height');
  if (altitude?.binding.kind !== 'metric.right-triangle-altitude' || !height) return null;
  const foot = altitude.binding.foot;
  const axial = pointPlane.find((app) => app.binding.kind === 'perpendicular.two-directions' && app.binding.intersection === centre);
  const normal = pointPlane.find(
    (app) => app.binding.kind === 'perpendicular.two-directions' && app.binding.line.includes(centre) && app.binding.line.includes(foot),
  );
  const distance = pointPlane.find((app) => app.binding.kind === 'distance.perpendicular' && app.binding.point === centre);
  const angleRef = root!.premises.find((ref) =>
    ['angle', 'not-parallel-directions'].includes(archive.get(ref.app)?.outputs[ref.output]?.kind ?? ''),
  );
  const parallelRef = root!.premises.find((ref) => archive.get(ref.app)?.outputs[ref.output]?.kind === 'parallel-directions');
  if (!axial || !normal || !distance || !angleRef || !pointPlane.some((app) => app.introduces.includes(midpoint))) return null;
  const groups = [
    stage([axial, height]),
    stage([normal]),
    stage([distance]),
    stage([archive.get(distanceRef.app)!]),
    stage([archive.get(angleRef.app)!]),
  ];
  if (parallelRef) groups.push(stage([archive.get(parallelRef.app)!]));
  groups.push(remaining());
  return {
    pointPlaneIds,
    pointPlaneProof: { ...proof, root: distanceRef, applications: pointPlane },
    goal: { target: binding.point, targetPlane: binding.plane },
    groups: groups.filter((group) => group.length),
  };
}
