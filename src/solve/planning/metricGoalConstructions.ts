import { squareCentre } from '../rules/pilotSquarePyramid';
/** Finite proof-local worlds for unmet metric roles; no proof or scalar is chosen here. */
import { canonicalLine } from '../claim/identity';
import { planeAnchors } from '../claim/planes';
import { holds, resolvePoint } from '../claim/truth';
import type { ProofSnapshot } from '../claim/types';
import { admitConstructionWorld, constructionCandidates, type ConstructionRequest } from './constructionRequests';
import { inspectMetricGoalCapability, nativeMetricConstructionProfile } from './structure/metricGoalCapabilities';
import type { GenerationStage } from './generationAccounting';
import type { MeasureQuestion } from '../measures/types';

export const METRIC_CONSTRUCTION_LIMITS = Object.freeze({ work: 32, contexts: 8, auxiliaries: 1, depth: 1 });
let enabled = true;
/** Engineering scope for checking the fixed-domain producer independently. */
export function withMetricGoalConstructions<T>(value: boolean, run: () => T): T {
  const previous = enabled;
  enabled = value;
  try {
    return run();
  } finally {
    enabled = previous;
  }
}
export function metricGoalConstructionContexts(
  base: ProofSnapshot,
  question:
    | MeasureQuestion
    | { readonly kind: 'distance-point-plane'; readonly point: string; readonly plane: string }
    | { readonly kind: 'distance-point-line'; readonly point: string; readonly line: readonly [string, string] }
    | { readonly kind: 'distance-lines'; readonly first: readonly [string, string]; readonly second: readonly [string, string] },
  limits: {
    readonly work: number;
    readonly contexts: number;
    readonly auxiliaries: number;
    readonly depth: number;
  } = METRIC_CONSTRUCTION_LIMITS,
  unboundedWork = false,
) {
  for (const limit of Object.values(limits))
    if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid metric construction limit');
  const contexts: ProofSnapshot[] = [];
  let examined = 0,
    capHit = false,
    rejected = 0,
    domainLimited = 0;
  const domain = inspectMetricGoalCapability(base, undefined, unboundedWork);
  const capability = domain.capability;
  const propose = (request: ConstructionRequest) => {
    for (const { point: id, definition, preferredName } of constructionCandidates(base, request)) {
      if (!unboundedWork && (examined >= limits.work || contexts.length >= limits.contexts)) {
        capHit = true;
        return;
      }
      examined++;
      if (base.points[id] || contexts.some((context) => context.points[id])) continue;
      const auxiliaries = { [id]: { origin: 'auxiliary' as const, definition, preferredName } };
      const admitted = admitConstructionWorld(base, auxiliaries, {
        auxiliaries: limits.auxiliaries,
        depth: limits.depth,
        enumeration: unboundedWork ? limits.auxiliaries : limits.work - examined,
      });
      examined += admitted.examined;
      if (!admitted.ok) {
        rejected++;
        if (['auxiliaries', 'depth', 'enumeration'].includes(admitted.reason)) capHit = true;
        continue;
      }
      const snapshot = admitted.snapshot;
      const domain = inspectMetricGoalCapability(snapshot, undefined, unboundedWork);
      if (!resolvePoint(snapshot, id) || !domain.capability) {
        if (domain.generation.capHit) {
          capHit = true;
          domainLimited++;
        }
        rejected++;
        continue;
      }
      contexts.push(snapshot);
    }
  };
  if (enabled && capability && nativeMetricConstructionProfile(base)) {
    if (
      question.kind === 'distance-point-line' &&
      [question.point, ...question.line].every((point) => !!base.points[point]) &&
      !holds(base, { kind: 'on-line', point: question.point, line: question.line })
    )
      propose({ kind: 'foot-line', point: question.point, line: canonicalLine(question.line), preferredName: 'H' });
    if (question.kind === 'distance-point-plane')
      for (const other of Object.keys(base.points)) {
        if (!unboundedWork && examined >= limits.work) {
          capHit = true;
          break;
        }
        examined++;
        if (other === question.point || base.points[other].definition.kind !== 'fixed') continue;
        const line = canonicalLine([question.point, other]);
        // A geometric proposal supplies no theorem premise: the normal and the
        // projected point's incidence are independent obligations in this world.
        if (!holds(base, { kind: 'line-perp-plane', line, plane: question.plane })) continue;
        for (const point of planeAnchors(base, question.plane))
          if (!holds(base, { kind: 'on-line', point, line })) propose({ kind: 'foot-line', point, line, preferredName: 'H' });
      }
    if (question.kind === 'distance-lines')
      for (const [first, second] of [
        [question.first, question.second],
        [question.second, question.first],
      ] as const)
        for (const point of first)
          if ([point, ...second].every((parent) => !!base.points[parent]))
            propose({ kind: 'foot-line', point, line: canonicalLine(second), preferredName: 'H' });
    if (question.kind === 'tetrahedron-volume' && capability.pyramid && question.tetra.includes(capability.pyramid.apex)) {
      const square = capability.pyramid.base;
      const centreKnown = capability.divisions.some(
        (division) =>
          square.includes(division.a) &&
          square.includes(division.b) &&
          !!squareCentre.check(base, { kind: 'square.centre', square, centre: division.point }, [
            { kind: 'square', cycle: square },
            division,
          ]),
      );
      if (!centreKnown)
        for (const [a, b] of [
          [square[0], square[2]],
          [square[1], square[3]],
        ])
          propose({ kind: 'midpoint', a, b, preferredName: 'O' });
    }
    if (question.kind === 'triangle-area' && question.triangle.every((point) => base.points[point]?.definition.kind === 'fixed')) {
      const triangle = question.triangle;
      const right = triangle.some((at) => {
        const [a, b] = triangle.filter((point) => point !== at);
        return holds(base, { kind: 'orthogonal-directions', first: [at, a], second: [at, b] });
      });
      if (!right)
        for (const point of triangle) {
          const line = canonicalLine(triangle.filter((vertex) => vertex !== point) as [string, string]);
          propose({ kind: 'foot-line', point, line, preferredName: 'H' });
        }
    }
  }
  const generation: GenerationStage = {
    id: 'metric-construction-contexts',
    examined,
    generated: contexts.length,
    capHit,
    limits: unboundedWork ? { auxiliaries: limits.auxiliaries, depth: limits.depth } : { ...limits },
    reasons: { 'unsupported-proposals': rejected, 'definition-domain-limit': domainLimited },
  };
  return { contexts, generation, capability, definitionGeneration: domain.generation };
}
