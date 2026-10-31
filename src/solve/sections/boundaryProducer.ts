/** Exact face-walk algorithms issue boundary certificates; they never choose an area theorem or authorize a source. */
import { canonicalLine, planeId, stableKey } from '../claim/identity';
import { definitionParents } from '../claim/truth';
import type { ProofSnapshot, RuleRegistry, Triple } from '../claim/types';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { OrdinaryCertificateProducer } from '../claim/ordinaryFamilyTypes';
import type { PreparedSectionSource } from './prepare';
import type { SectionPlanRecipe, SectionPlanner } from './types';
import { authenticateSectionArgumentSnapshot } from './argumentSource';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { nativeSectionCorners } from './nativeSectionStrategies';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import { midpointSectionCorners } from './midpointSectionStrategies';
import { homotheticSectionCorners } from './homotheticSectionStrategies';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { tetrahedronMidpointSectionCorners } from './tetrahedronMidpointSectionStrategies';
import { hexagonalPrismSectionCorners } from './hexagonalPrismSectionStrategies';
import { sectionMeasureFragments } from './measureProducer';
import { Derivation } from './derivation';

/** These are finite construction algorithms only; metric continuations and the old area/kind planners are absent. */
const boundaryAlgorithms: readonly SectionPlanner[] = [
  nativeSectionCorners,
  retainedTraceSectionCorners,
  midpointSectionCorners,
  tetrahedronMidpointSectionCorners,
  hexagonalPrismSectionCorners,
  homotheticSectionCorners,
  parallelFaceSectionCorners,
  cubeParallelReferenceCorners,
  pyramidMidpointDiagonalCorners,
];

export function deriveRecipe(
  source: PreparedSectionSource,
  proposed: SectionPlanRecipe,
  current: ProofSnapshot,
  registry: RuleRegistry,
  spend: () => boolean,
): Derivation | null {
  const auxiliaries = {
    ...proposed.auxiliaries,
    ...Object.fromEntries(Object.entries(current.points).filter(([, point]) => point.origin === 'auxiliary')),
  };
  const roles = new Map(current.section!.goalCorners.map((role) => [role.point, role]));
  for (const role of proposed.goalCorners) {
    const retained = roles.get(role.point);
    if (retained && stableKey(retained) !== stableKey(role)) return null;
    roles.set(role.point, role);
  }
  // The session's snapshot carries one corner per edge: a proposal that puts another point on an edge the session has already
  // given a corner to is an alternative to the construction the session adopted, not an extension of it.
  const edgeKey = (edge: readonly [string, string]) => stableKey(canonicalLine(edge));
  if (new Set([...roles.values()].map((role) => edgeKey(role.edge))).size !== roles.size) return null;
  const freshSource = current.admission
    ? { ...source, base: current, scene: current.admission.scene, selected: [...current.admission.selected] }
    : source;
  const nativePlanes = current.figure
    ? Object.fromEntries(
        sectionNativeFaces(current.figure).map((face) => {
          const triple = face.slice(0, 3) as unknown as Triple;
          return [planeId(triple), { triple }];
        }),
      )
    : {};
  const snapshot = authenticateSectionArgumentSnapshot(freshSource, {
    auxiliaries,
    planes: { ...nativePlanes, ...proposed.planes, ...current.planes },
    goalCorners: [...roles.values()],
    sourcePoints: current.admission?.selected,
  });
  if (!snapshot) return null;
  const derivation = new Derivation(snapshot, registry, spend);
  for (const demand of proposed.demands) {
    if (!spend() || !derivation.demand(demand)) return null;
  }
  return derivation;
}

export function sectionBoundaryProducer(
  source: PreparedSectionSource,
  registry: RuleRegistry,
  route?: import('../routes').RouteCode,
): OrdinaryCertificateProducer {
  const progress = { state: 'running' as 'running' | 'closed' | 'resource', caps: [] as string[] };
  return {
    id: 'source.section.exact-face-walk-v1',
    progress: () => ({ state: progress.state, caps: [...progress.caps] }),
    *acquire(view) {
      const request = { base: source.base, context: source.context, question: source.question, route };
      const seen = new Set<string>();
      const offer = function* (proposals: readonly SectionPlanRecipe[]) {
        for (const proposed of proposals) {
          if (!view.spend()) {
            progress.state = 'resource';
            progress.caps.push('source-work');
            return;
          }
          const key = stableKey({
            cycle: proposed.cycle,
            definitions: proposed.auxiliaries,
            planes: proposed.planes,
            goalCorners: proposed.goalCorners,
            demands: proposed.demands,
          });
          if (seen.has(key)) continue;
          seen.add(key);
          const derived = deriveRecipe(source, proposed, view.snapshot(), registry, view.spend);
          const boundary = derived?.fact({ kind: 'section-boundary', plane: source.question.plane, cycle: proposed.cycle });
          if (!derived || !boundary || boundary.claim.kind !== 'section-boundary') {
            yield undefined;
            continue;
          }
          yield derived.fragment(source.context, boundary.ref);
          // The session resumes this producer only after it has admitted the boundary, so the measure certificates rest on a held boundary.
          yield* sectionMeasureFragments(source, proposed, derived);
        }
      };
      const general = sourceTraceSectionBoundaries(request, { spend: view.spend });
      const proposals: SectionPlanRecipe[] = [...general.plans];
      for (const algorithm of boundaryAlgorithms) {
        if (!view.spend()) {
          progress.state = 'resource';
          progress.caps.push('source-work');
          return;
        }
        proposals.push(...algorithm(request));
      }
      // A short exact construction is an optional source-certificate priority, independent of the requested metric method.
      const operands = (proposal: SectionPlanRecipe) =>
        Object.values(proposal.auxiliaries).reduce((sum, record) => sum + definitionParents(record.definition).length, 0);
      proposals.sort(
        (first, second) =>
          Object.keys(first.auxiliaries).length - Object.keys(second.auxiliaries).length ||
          operands(first) - operands(second) ||
          first.demands.length - second.demands.length,
      );
      yield* offer(proposals);
      if (general.stats.capHit) {
        progress.state = 'resource';
        progress.caps.push(`face-walk-${general.stats.reason ?? 'domain'}`);
      } else progress.state = 'closed';
    },
  };
}
