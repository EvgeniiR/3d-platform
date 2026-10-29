/** Semantic enrollment for the bounded orthogonal-projection angle language. */
import { canonicalLine } from '../claim/identity';
import type { ProofSnapshot } from '../claim/types';
import { structuralIndex } from '../planning/structure';
import { activeCompetitionScope } from '../claim/competitionScope';
import type { AngleQuestion } from './types';

/** Retained export name for callers; the identity belongs to semantic evidence, independently of discovery. */
export const INCREMENTAL_ANGLE_PLAN = 'ordinary.angle.acyclic-v1';
let enabled = true;

/** Engineering-only controlled comparison; the saved question never selects an implementation. */
export function withIncrementalAngles<T>(value: boolean, run: () => T): T {
  const previous = enabled;
  enabled = value;
  try {
    return run();
  } finally {
    enabled = previous;
  }
}

/** Coordinates screen discoverable roles; no definition, theorem or proof is admitted here. */
export function incrementalAngleCapability(snapshot: ProofSnapshot, question: AngleQuestion): boolean {
  if (!enabled || activeCompetitionScope()?.proofLanguage === 'full-cooutput-ancestor-v1' || question.kind !== 'angle-planes') return false;
  const target = question.target,
    index = structuralIndex(snapshot);
  const second = new Set(index.pointsIn(target.second));
  const common = index.pointsIn(target.first).filter((point) => snapshot.points[point] && second.has(point));
  if (common.length < 2) return false;
  const edge = new Set(index.onLine(canonicalLine([common[0], common[1]])));
  for (const [slanted, ground] of [
    [target.first, target.second],
    [target.second, target.first],
  ] as const)
    for (const point of index.pointsIn(slanted)) {
      if (!snapshot.points[point] || edge.has(point)) continue;
      const foot = index.foot(point, ground);
      if (!foot || foot === point || edge.has(foot) || snapshot.points[foot]) continue;
      const definition = index.virtual.get(foot);
      if (definition?.kind === 'midpoint' && snapshot.points[definition.a] && snapshot.points[definition.b]) return true;
    }
  return false;
}
