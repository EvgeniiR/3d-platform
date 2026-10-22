/** Test-only finite draining and pinned pre-cursor grammar comparison. */
import { stableKey } from '../claim/identity';
import type { FiniteGoalGraph } from './goalGraph';
import type { GoalGraphSession, GoalGroundingEvent } from './goalGraphSession';

export function drainGoalGraphSession(session: GoalGraphSession, maximumTurns = 100000) {
  const events: GoalGroundingEvent[] = [];
  for (let turn = 0; turn < maximumTurns; turn++) {
    const next = session.advance();
    if (next.kind !== 'advanced') return { compiled: session.freeze('grounding-terminal'), events, diagnostics: session.diagnostics() };
    if (next.event) events.push(next.event);
  }
  throw Error('Test grounding turn guard exceeded');
}

/** Same explicit normalization as the independent 01b0e0ee capture, not a new semantic quotient. */
export function normalizedGoalGraph(graph: FiniteGoalGraph) {
  return {
    normalization: 's2-l1-complete-goal-graph-v1',
    manifest: graph.manifest,
    namespace: graph.namespace,
    snapshot: graph.snapshot,
    context: graph.context,
    publisher: graph.publisher,
    constructors: graph.constructors,
    domain: graph.domain,
    roots: graph.roots,
    seeds: graph.seeds,
    nodes: [...graph.nodes]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((node) => ({
        id: node.id,
        goal: node.goal,
        depth: node.depth,
        alternatives: [...node.alternatives].sort(),
      })),
    alternatives: [...graph.alternatives].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    enumeration: graph.enumeration,
    caps: [...graph.caps].sort(),
    unresolved: [...graph.unresolved].sort(),
    depthBoundary: [...graph.depthBoundary].sort(),
  };
}
export const normalizedGoalGraphKey = (graph: FiniteGoalGraph) => stableKey(normalizedGoalGraph(graph));

/** Captured before factory extraction, using the original compiler and source-admitted public inputs. */
export const PRE_CURSOR_GRAMMAR_GOLDENS = {
  revision: '01b0e0eee81462cef48f0ca2caabb27661da532a',
  diagnostic: { work: 10000, goals: 512, alternatives: 1024 },
  // Prospective test-only ceiling authorized before measuring the new accounting.
  structuralOracle: { work: 100000, goals: 512, alternatives: 1024 },
  diagonal: { radius: 5, nodes: 492, alternatives: 853, sha256: 'd6d154184fab0484f2c79a61c7bf84d57d4a108c65d4a8599467155e4fa1f932' },
  triangle: { radius: 4, nodes: 83, alternatives: 86, sha256: '2d0d4f5b193013d9c8fad2e11609d27e0cd5ae6c9233bb57aec666f72fe9aca6' },
} as const;
