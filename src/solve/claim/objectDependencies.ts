/** Typed mathematical dependencies; unknown package metadata requires conservative rescheduling. */
import { planeDependencies } from './planes';
import { claimPoints } from './truth';
import type { BackwardObligation, Claim, ClaimPattern, ObjectDependencies, ProofSnapshot, RuleBinding, RuleRegistry } from './types';

export interface DependencyFootprint extends ObjectDependencies {
  readonly complete: boolean;
}
export function claimDependencies(snapshot: ProofSnapshot, claim: Claim | ClaimPattern): DependencyFootprint {
  const planes = claimPlanes(claim);
  if (planes.some((plane) => !snapshot.planes[plane])) return { points: [], planes, complete: false };
  return { points: [...new Set(claimPoints(snapshot, claim))], planes, complete: true };
}
function claimPlanes(claim: Claim | ClaimPattern): readonly string[] {
  switch (claim.kind) {
    case 'angle': {
      const target = claim.target;
      return target.kind === 'planes' ? [target.first, target.second] : target.kind === 'line-plane' ? [target.plane] : [];
    }
    case 'parallel-plane-directions':
    case 'planes-parallel':
    case 'planes-perpendicular':
      return [claim.first, claim.second];
    case 'bipyramid-partition':
    case 'section-boundary':
    case 'section-area-sq':
    case 'section-kind':
    case 'foot-plane':
    case 'equal-plane-distances':
    case 'in-plane':
    case 'not-in-plane':
    case 'distance-sq':
    case 'direction-in-plane':
    case 'line-plane-parallel':
    case 'line-in-plane':
    case 'line-perp-plane':
      return [claim.plane];
    case 'regular-tetrahedron':
    case 'prism-body':
    case 'pyramid-body':
    case 'bipyramid-poles':
    case 'square-bipyramid-boundary':
    case 'polyhedron-kind':
    case 'segments-concurrent':
    case 'polyhedron-volume-sq':
    case 'volume-ratio':
    case 'pyramid-partition':
    case 'tetrahedron-partition':
    case 'line-position':
    case 'noncollinear':
    case 'not-parallel-directions':
    case 'directed-scale':
    case 'parallel-triangles':
    case 'length-less':
    case 'unequal-length':
    case 'not-orthogonal-directions':
    case 'equal-length':
    case 'convex-polygon':
    case 'polygon-partition':
    case 'shape':
    case 'polygon-area-sq':
    case 'distance-to-line-sq':
    case 'distance-between-lines-sq':
    case 'regular-polygon':
    case 'polygon-centre':
    case 'triangle-centroid':
    case 'parallelogram-centre':
    case 'parallel-directions':
    case 'equal-directed-segments':
    case 'triangle-area-sq':
    case 'tetra-volume-sq':
    case 'solid-volume-sq':
    case 'solid-surface-area':
    case 'square':
    case 'centre':
    case 'division':
    case 'on-line':
    case 'orthogonal-directions':
    case 'foot-line':
    case 'length-sq':
    case 'length-ratio-sq':
      return [];
    default:
      claim satisfies never;
      throw Error('Unknown mathematical claim dependency');
  }
}
export function bindingDependencies(snapshot: ProofSnapshot, binding: RuleBinding, registry: RuleRegistry): DependencyFootprint {
  const declared = registry.find((rule) => rule.id === binding.kind)?.theorem?.dependencies?.(binding);
  if (!declared) return { points: [], planes: [], complete: false };
  const knownPlanes = declared.planes.filter((plane) => !!snapshot.planes[plane]);
  return {
    points: [...new Set([...declared.points, ...knownPlanes.flatMap((plane) => planeDependencies(snapshot, plane))])],
    planes: [...new Set(declared.planes)],
    complete: knownPlanes.length === declared.planes.length,
  };
}
export function obligationDependencies(snapshot: ProofSnapshot, row: BackwardObligation, registry: RuleRegistry): DependencyFootprint {
  const binding = bindingDependencies(snapshot, row.binding, registry),
    premises = row.premises.map((claim) => claimDependencies(snapshot, claim));
  return {
    points: [...new Set([...binding.points, ...premises.flatMap((part) => part.points)])],
    planes: [...new Set([...binding.planes, ...premises.flatMap((part) => part.planes)])],
    complete: binding.complete && premises.every((part) => part.complete),
  };
}
