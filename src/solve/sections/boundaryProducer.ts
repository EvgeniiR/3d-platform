/** Exact face walks propose construction roles and theorem obligations in the common source agenda. */
import { canonicalLine, stableKey } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import type { OrdinaryDiscoveryProducer } from '../claim/ordinaryFamilyTypes';
import type { ProofSnapshot } from '../claim/types';
import type { RouteCode } from '../routes';
import type { IncrementalSourceCursor } from '../rules/incrementalGeometry';
import type { PreparedSectionSource } from './prepare';
import { allowsClippedHexagonProjection } from './sectionLimits';
import { sourceTraceSectionBoundaryCursor } from './sourceTraceSectionStrategies';
import type { SectionBoundaryProposal } from './types';

type Progress = { state: 'running' | 'closed' | 'resource'; caps: string[] };
const progressBySource = new WeakMap<ProofSnapshot, Progress>();
type BoundaryGoal = 'boundary' | 'area' | 'construction';
function* acquireBoundaries(
  view: Parameters<OrdinaryDiscoveryProducer['acquire']>[0],
  source: PreparedSectionSource,
  goal: BoundaryGoal,
  route?: RouteCode,
): IncrementalSourceCursor {
  const progress: Progress = { state: 'running', caps: [] };
  progressBySource.set(view.source, progress);
  if (!view.context || !view.source.section) {
    progress.state = 'closed';
    return;
  }
  const supports = (proposal: SectionBoundaryProposal) =>
    proposal.demands.every(({ binding }) => {
      const rule = view.rules?.find(({ id }) => id === binding.kind);
      return rule && ruleAllowed(rule, view.context!);
    });
  const reflection = view.rules?.find(({ id }) => id === 'section.pyramid-reflected-cut');
  const traceAreaRule =
    goal === 'area' && view.context.method === 'traces'
      ? (id: string) => view.rules?.some((rule) => rule.id === id && ruleAllowed(rule, view.context!)) === true
      : undefined;
  const cursor = sourceTraceSectionBoundaryCursor(
    { base: view.source, context: view.context, question: view.source.section },
    {
      spend: view.spend,
      homotheticBase: goal === 'area' ? supports : undefined,
      homotheticReference: goal === 'area' && view.context.method === 'traces' ? supports : undefined,
      traceAreaRule,
      clippedHexagonProjection:
        allowsClippedHexagonProjection(source) &&
        traceAreaRule !== undefined &&
        ['section.area-projection', 'section.area-corner-cuts', 'section.area-rectangle'].every(traceAreaRule),
      hexagonalPrismMidlevel:
        goal === 'area' && view.context.method === 'traces' && view.rules?.some(({ id }) => id === 'section.hexagonal-prism-midlevel')
          ? supports
          : undefined,
      interiorMidpointTrace:
        (goal === 'boundary' && view.source.section.kind === 'section-kind') || (goal === 'area' && view.context.method === 'traces')
          ? supports
          : undefined,
      parallelCuts: goal === 'area' && view.rules?.some((rule) => rule.id === 'section.parallel-edge-cuts'),
      centralDiagonal: goal === 'area' ? supports : undefined,
      rightTriangle: goal === 'area' && view.context.method === 'traces',
      cornerCutAltitude:
        goal === 'area' &&
        view.context.method === 'traces' &&
        ['perpendicular.three', 'metric.right-triangle-altitude', 'area.base-altitude'].every((id) =>
          view.rules?.some((rule) => rule.id === id && ruleAllowed(rule, view.context!)),
        ),
      baseMidlineProjection:
        goal === 'area' &&
        view.context.method === 'traces' &&
        [
          'construction.midpoint',
          'projection.foot-plane',
          'similarity.parallel-division',
          'perpendicular.parallel-normal',
          'section.area-projection',
        ].every((id) => view.rules?.some((rule) => rule.id === id && ruleAllowed(rule, view.context!))),
      axisSectionAltitude:
        goal === 'area' &&
        ['projection.division', 'perpendicular.three', 'section.area-parallel-bases'].every((id) =>
          view.rules?.some((rule) => rule.id === id),
        ),
      parallelBaseAltitude:
        goal === 'area' &&
        (view.context.method === 'traces' || view.source.figure?.kind === 'box') &&
        [
          'section.area-parallel-bases',
          'perpendicular.three',
          'metric.right-triangle-offset-altitude',
          'position.parallel-plane-traces',
        ].every((id) => view.rules?.some((rule) => rule.id === id && ruleAllowed(rule, view.context!))),
      rightPrismTrapezoid:
        goal === 'area' &&
        ['section.area-parallel-bases', 'perpendicular.two-directions', 'metric.pythagoras-converse', 'length.cosine'].every((id) =>
          view.rules?.some((rule) => rule.id === id && ruleAllowed(rule, view.context!)),
        ),
      nativeRightAngle: goal === 'area' && view.rules?.some((rule) => rule.id === 'perpendicular.plane-direction'),
      prismLateralLengths:
        goal === 'area' &&
        ['parallel.midpoint-transfer', 'section.parallel-division-transfer', 'metric.equal-segment'].every((id) =>
          view.rules?.some((rule) => rule.id === id),
        ),
      translatedChords:
        goal === 'construction' &&
        ['section.translated-chord-direction', 'construction.parallel-intersection', 'section.translated-chord-intercept'].every((id) =>
          view.rules?.some((rule) => rule.id === id),
        ),
      reflectedCuts:
        goal === 'construction' && reflection && ruleAllowed(reflection, view.context)
          ? (carrier) =>
              !route ||
              (route.kind === 'traces' &&
                route.sections.some((section) => section.length === 3 && carrier.every((id) => section.includes(id))))
          : undefined,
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

export function sectionBoundaryProducer(
  source: PreparedSectionSource,
  goal: BoundaryGoal = 'boundary',
  route?: RouteCode,
): OrdinaryDiscoveryProducer {
  return {
    id: goal === 'area' ? 'source.section.area-boundaries-v1' : 'source.section.exact-face-walk-v2',
    acquire: (view) => acquireBoundaries(view, source, goal, route),
    progress: () => progressBySource.get(source.base) ?? { state: 'running', caps: [] },
  };
}
