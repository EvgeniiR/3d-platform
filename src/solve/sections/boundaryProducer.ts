/** Exact face walks propose construction roles and theorem obligations in the common source agenda. */
import { canonicalLine, stableKey } from '../claim/identity';
import type { OrdinaryDiscoveryProducer } from '../claim/ordinaryFamilyTypes';
import type { ProofSnapshot } from '../claim/types';
import type { IncrementalSourceCursor } from '../rules/incrementalGeometry';
import type { PreparedSectionSource } from './prepare';
import { sourceTraceSectionBoundaryCursor } from './sourceTraceSectionStrategies';

type Progress = { state: 'running' | 'closed' | 'resource'; caps: string[] };
const progressBySource = new WeakMap<ProofSnapshot, Progress>();
type BoundaryGoal = 'boundary' | 'area' | 'construction';
function* acquireBoundaries(view: Parameters<OrdinaryDiscoveryProducer['acquire']>[0], goal: BoundaryGoal): IncrementalSourceCursor {
  const progress: Progress = { state: 'running', caps: [] };
  progressBySource.set(view.source, progress);
  if (!view.context || !view.source.section) {
    progress.state = 'closed';
    return;
  }
  const cursor = sourceTraceSectionBoundaryCursor(
    { base: view.source, context: view.context, question: view.source.section },
    {
      spend: view.spend,
      parallelCuts: goal === 'area' && view.rules?.some((rule) => rule.id === 'section.parallel-edge-cuts'),
      rightTriangle: goal === 'area' && view.context.method === 'traces',
      translatedChords:
        goal === 'construction' &&
        ['section.translated-chord-direction', 'construction.parallel-intersection', 'section.translated-chord-intercept'].every((id) =>
          view.rules?.some((rule) => rule.id === id),
        ),
    },
  );
  const seen = new Set<string>();
  let next = cursor.next();
  for (; !next.done; next = cursor.next(false)) {
    if (next.value.kind === 'checkpoint') {
      yield { kind: 'checkpoint' };
      continue;
    }
    const proposal = next.value.proposal;
    while (!view.spend()) yield { kind: 'checkpoint' };
    const key = stableKey([proposal.cycle, proposal.auxiliaries, proposal.planes, proposal.goalCorners, proposal.demands]);
    if (seen.has(key)) continue;
    seen.add(key);
    // A second definition of the same edge corner is a rival construction, not append-only domain growth.
    const roles = new Map(view.snapshot().section!.goalCorners.map((role) => [role.point, role]));
    let compatible = true;
    for (const role of proposal.goalCorners) {
      const retained = roles.get(role.point);
      if (retained && stableKey(canonicalLine(retained.edge)) !== stableKey(canonicalLine(role.edge))) compatible = false;
      roles.set(role.point, role);
    }
    if (!compatible || new Set([...roles.values()].map((role) => stableKey(canonicalLine(role.edge)))).size !== roles.size) continue;
    const admitted = yield {
      kind: 'acquire',
      request: { kind: 'definition-context', points: proposal.auxiliaries, planes: proposal.planes, goalCorners: proposal.goalCorners },
    };
    if (!admitted) continue;
    for (const demand of proposal.demands) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      yield { kind: 'binding', binding: demand.binding, prerequisites: demand.facts };
    }
  }
  progress.state = next.value.stats.capHit ? 'resource' : 'closed';
  if (next.value.stats.capHit) progress.caps.push(`face-walk-${next.value.stats.reason ?? 'domain'}`);
}

export function sectionBoundaryProducer(source: PreparedSectionSource, goal: BoundaryGoal = 'boundary'): OrdinaryDiscoveryProducer {
  return {
    id: goal === 'area' ? 'source.section.area-boundaries-v1' : 'source.section.exact-face-walk-v2',
    acquire: (view) => acquireBoundaries(view, goal),
    progress: () => progressBySource.get(source.base) ?? { state: 'running', caps: [] },
  };
}
