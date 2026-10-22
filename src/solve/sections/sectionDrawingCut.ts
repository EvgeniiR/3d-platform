/** Structural diagnostic only; an authenticated source/policy capability owns any use as a lower bound. */
import { additionalClaimDrawingLines } from '../claim/proofQuality';
import { factKey, immutable } from '../claim/identity';
import type { FiniteSupportArenaView } from '../claim/finiteSupportArena';
import type { Claim } from '../claim/types';

export const SECTION_DRAWING_CUT_LIMITS = Object.freeze({ work: 100_000, bytes: 1024 * 1024 });
export type SectionDrawingCutLimits = { readonly [K in keyof typeof SECTION_DRAWING_CUT_LIMITS]: number };
export interface SectionDrawingCutRow {
  readonly root: { readonly fact: number; readonly inference: number; readonly output: number };
  readonly boundary: { readonly fact: number; readonly inference: number; readonly output: number };
  readonly noncollinear: number;
  readonly additionalLines: number;
}
export type SectionDrawingCutResult =
  | {
      readonly status: 'inspected';
      readonly rows: readonly SectionDrawingCutRow[];
      readonly excludedRootProducers: number;
      readonly excludedBoundaryProducers: number;
      readonly stats: SectionDrawingCutLimits;
    }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string; readonly stats: SectionDrawingCutLimits };
class InvalidCut extends Error {}
class CutLimit extends Error {}
function requireCut(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidCut(message);
}
/** No callback, reachability, eligibility or opaque ownership is inferred by this inspection. */
export function inspectSectionDrawingCut(
  source: FiniteSupportArenaView,
  rootFacts: readonly number[],
  overrides: Partial<SectionDrawingCutLimits> = {},
): SectionDrawingCutResult {
  const stats = { work: 0, bytes: 0 };
  try {
    requireCut(overrides && typeof overrides === 'object' && !Object.getOwnPropertySymbols(overrides).length, 'Invalid drawing-cut limits');
    const limits = { ...SECTION_DRAWING_CUT_LIMITS };
    for (const key of Object.getOwnPropertyNames(overrides)) {
      const descriptor = Object.getOwnPropertyDescriptor(overrides, key);
      requireCut(Object.hasOwn(limits, key) && descriptor && 'value' in descriptor, 'Invalid drawing-cut limit field');
      limits[key as keyof SectionDrawingCutLimits] = descriptor.value;
    }
    for (const key of Object.keys(limits) as (keyof SectionDrawingCutLimits)[])
      requireCut(
        Object.hasOwn(SECTION_DRAWING_CUT_LIMITS, key) &&
          Number.isSafeInteger(limits[key]) &&
          limits[key] >= 0 &&
          limits[key] <= SECTION_DRAWING_CUT_LIMITS[key],
        'Invalid drawing-cut limit',
      );
    const take = (kind: keyof SectionDrawingCutLimits, amount = 1) => {
      if (amount > limits[kind] - stats[kind]) throw new CutLimit(kind);
      stats[kind] += amount;
    };
    requireCut(
      source.facts.length <= 512 &&
        source.sourceEdges.length <= 2048 &&
        rootFacts.length <= 512 &&
        source.roots.length <= 512 &&
        source.demands.length <= 512,
      'Drawing-cut domain cap',
    );
    take('work', source.facts.length + rootFacts.length + source.roots.length);
    take('bytes', 32 * source.facts.length + 8 * rootFacts.length + 8 * source.roots.length);
    const keys = new Map(source.facts.map((claim, fact) => [factKey(claim), fact]));
    requireCut(keys.size === source.facts.length, 'Duplicate semantic facts');
    const producers: { inference: number; output: number }[][] = Array.from({ length: source.facts.length }, () => []);
    const roots = new Set(rootFacts);
    requireCut(roots.size > 0 && roots.size === rootFacts.length, 'Empty or duplicate root set');
    const familyRoots = source.roots.map((id) => source.families[id]?.fact);
    requireCut(
      familyRoots.length === roots.size && familyRoots.every((fact) => fact !== undefined && roots.has(fact)),
      'Incomplete root set',
    );
    for (const root of roots) requireCut(source.facts[root]?.kind === 'section-area-sq', 'Unsupported root kind');
    for (let inference = 0; inference < source.sourceEdges.length; inference++) {
      const edge = source.sourceEdges[inference];
      take('work', 1 + edge.outputs.length + edge.premises.length);
      requireCut(edge.id === inference && edge.outputs.length === edge.conclusions.length, 'Inconsistent raw inference');
      for (const fact of edge.premises) requireCut(source.facts[fact], 'Unknown premise fact');
      for (let output = 0; output < edge.outputs.length; output++) {
        const fact = edge.outputs[output];
        requireCut(source.facts[fact] && factKey(edge.conclusions[output]) === factKey(source.facts[fact]), 'Raw output/fact mismatch');
        take('bytes', 16);
        producers[fact].push({ inference, output });
      }
    }
    take('bytes', 16 * source.demands.length);
    const demandedFacts = new Set<number>();
    for (const demand of source.demands) {
      demandedFacts.add(demand.fact);
      take('work', 1 + demand.producers.length);
      const full = producers[demand.fact];
      requireCut(
        full &&
          full.length === demand.producers.length &&
          full.every((p, i) => p.inference === demand.producers[i].inference && p.output === demand.producers[i].output),
        'Incomplete demanded producer list',
      );
    }
    const rows: SectionDrawingCutRow[] = [];
    let excludedRootProducers = 0,
      excludedBoundaryProducers = 0;
    for (const fact of roots) {
      requireCut(demandedFacts.has(fact), 'Missing root producer coverage');
      for (const rootProducer of producers[fact]) {
        take('work');
        const rootEdge = source.sourceEdges[rootProducer.inference],
          root = rootEdge.conclusions[rootProducer.output];
        requireCut(root.kind === 'section-area-sq', 'Unknown raw root alias');
        // The authentic section goal policy excludes every other root producer.
        if (rootEdge.rule !== 'section.area-goal') {
          excludedRootProducers++;
          continue;
        }
        requireCut(
          rootEdge.binding.kind === 'section.area-goal' &&
            rootEdge.binding.plane === root.plane &&
            factKey({ kind: 'section-boundary', plane: root.plane, cycle: rootEdge.binding.cycle }) ===
              factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }),
          'Unknown area-goal contract',
        );
        const boundaryFact = keys.get(factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }));
        requireCut(boundaryFact !== undefined && rootEdge.premises.includes(boundaryFact), 'Missing direct root boundary');
        requireCut(demandedFacts.has(boundaryFact), 'Missing boundary producer coverage');
        let audited = 0;
        for (const boundaryProducer of producers[boundaryFact]) {
          take('work');
          const edge = source.sourceEdges[boundaryProducer.inference],
            raw = edge.conclusions[boundaryProducer.output];
          // The authentic section goal policy also requires this exact boundary producer rule.
          if (edge.rule !== 'section.boundary') {
            excludedBoundaryProducers++;
            continue;
          }
          requireCut(
            edge.binding.kind === 'section.boundary' &&
              raw.kind === 'section-boundary' &&
              edge.binding.plane === root.plane &&
              raw.plane === root.plane &&
              factKey(raw) === factKey({ kind: 'section-boundary', plane: root.plane, cycle: edge.binding.cycle }) &&
              edge.binding.cycle.length >= 3,
            'Unknown boundary contract',
          );
          const triangle = edge.binding.cycle.slice(0, 3) as [string, string, string];
          const nc = keys.get(factKey({ kind: 'noncollinear', triangle }));
          requireCut(nc !== undefined && edge.premises.includes(nc), 'Missing consumed noncollinear obligation');
          const claim: Claim = source.facts[nc];
          requireCut(claim.kind === 'noncollinear', 'Unknown noncollinear alias');
          take('work', 1 + root.cycle.length + triangle.length);
          const additionalLines = additionalClaimDrawingLines(source.snapshot, root, claim);
          requireCut(additionalLines >= 1, 'Mandatory triangle has no additional drawing line');
          take('bytes', 96);
          rows.push({
            root: { fact, ...rootProducer },
            boundary: { fact: boundaryFact, ...boundaryProducer },
            noncollinear: nc,
            additionalLines,
          });
          audited++;
        }
        requireCut(audited > 0, 'No auditable policy boundary producer');
      }
    }
    requireCut(rows.length > 0, 'No auditable policy root/boundary cut');
    return {
      status: 'inspected',
      rows: immutable(rows),
      excludedRootProducers,
      excludedBoundaryProducers,
      stats: Object.freeze({ ...stats }),
    };
  } catch (error) {
    return {
      status: error instanceof CutLimit ? 'inconclusive' : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      stats,
    };
  }
}
