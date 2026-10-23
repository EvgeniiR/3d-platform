/** Shared finite-source indexing; this plain scan issues no source, arena or publication authority. */
import { factKey, isImmutableData } from './identity';
import type { InferenceTemplate } from './inferenceWorkspace';
import type { Claim } from './types';

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

export interface FiniteSupportSourceStats {
  sourceSlots: number;
  roots: number;
  activeTemplates: number;
  activeOutputs: number;
  activePremises: number;
}
export class FiniteSupportSourceInvalid {
  constructor(readonly reason: string) {}
}
export function* captureFiniteSupportSource(
  facts: readonly Claim[],
  edges: readonly InferenceTemplate[],
  goal: (claim: Claim) => boolean,
  take: (kind: 'work' | 'bytes', amount?: number) => void,
  stats: FiniteSupportSourceStats,
) {
  take('bytes', 96 + 24 * facts.length + 16 * edges.length);
  const producers: { inference: number; output: number }[][] = Array.from({ length: facts.length }, () => []);
  const rootFacts: number[] = [],
    pending: number[] = [],
    demanded = new Set<number>(),
    active = new Set<number>();
  take('bytes', 32);
  const semanticFacts = new Set<string>();
  for (let fact = 0; fact < facts.length; fact++) {
    take('work');
    yield;
    if (!isImmutableData(facts[fact])) throw new FiniteSupportSourceInvalid('Unowned captured fact');
    const semanticKey = factKey(facts[fact]);
    if (semanticFacts.has(semanticKey)) throw new FiniteSupportSourceInvalid('Duplicate semantic fact identity');
    take('bytes', 24 + 2 * semanticKey.length);
    semanticFacts.add(semanticKey);
    if (goal(facts[fact])) {
      take('bytes', 16);
      rootFacts.push(fact);
      pending.push(fact);
      stats.roots++;
    }
  }
  for (let id = 0; id < edges.length; id++) {
    take('work');
    yield;
    const edge = edges[id];
    if (
      !isImmutableData(edge) ||
      edge.id !== id ||
      !edge.outputs.length ||
      edge.outputs.length > 512 ||
      edge.premises.length > 512 ||
      edge.conclusions.length !== edge.outputs.length
    )
      throw new FiniteSupportSourceInvalid('Invalid captured template/bundle');
    const slots = edge.outputs.length + edge.premises.length;
    if (slots > 65_536 - stats.sourceSlots) throw new FiniteSupportSourceInvalid('Source slot envelope');
    stats.sourceSlots += slots;
    take('bytes', 32 + 16 * edge.outputs.length);
    const distinct = new Set<number>();
    for (let output = 0; output < edge.outputs.length; output++) {
      take('work');
      yield;
      const fact = edge.outputs[output];
      if (!natural(fact) || fact >= facts.length || distinct.has(fact) || factKey(edge.conclusions[output]) !== factKey(facts[fact]))
        throw new FiniteSupportSourceInvalid('Invalid full output fact/slot');
      distinct.add(fact);
      take('bytes', 32);
      producers[fact].push({ inference: id, output });
    }
    for (const fact of edge.premises) {
      take('work');
      yield;
      if (!natural(fact) || fact >= facts.length) throw new FiniteSupportSourceInvalid('Invalid premise fact');
    }
  }
  while (pending.length) {
    take('work');
    yield;
    const fact = pending.pop()!;
    if (demanded.has(fact)) continue;
    take('bytes', 24);
    demanded.add(fact);
    for (const ref of producers[fact]) {
      take('work');
      yield;
      if (active.has(ref.inference)) continue;
      const edge = edges[ref.inference];
      if (active.size >= 256 || stats.activeOutputs + edge.outputs.length > 16_384 || stats.activePremises + edge.premises.length > 8192)
        throw new FiniteSupportSourceInvalid('Active slice envelope');
      take('bytes', 24 + 8 * edge.premises.length);
      active.add(ref.inference);
      stats.activeTemplates++;
      stats.activeOutputs += edge.outputs.length;
      stats.activePremises += edge.premises.length;
      pending.push(...edge.premises);
    }
  }
  return { producers, rootFacts, demanded, active };
}
