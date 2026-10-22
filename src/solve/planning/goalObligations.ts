/** Bounded object-specific AND/OR planning. Its nodes are requests, never proof facts. */
import { factShape } from '../claim/factShape';
import { compare, immutable, isImmutableData, stableKey } from '../claim/identity';
import type { BackwardObligation, ClaimPattern, ProofSnapshot, RuleRegistry } from '../claim/types';
import type { RuleDemand } from './demandTypes';
const sourceShapes = new WeakMap<ProofSnapshot, ReadonlySet<string>>();
function admittedShapes(snapshot: ProofSnapshot): ReadonlySet<string> {
  const reusable = isImmutableData(snapshot),
    cached = reusable && sourceShapes.get(snapshot);
  if (cached) return cached;
  const shapes = new Set(Object.values(snapshot.sources).map((source) => factShape(source.claim)));
  if (reusable) sourceShapes.set(snapshot, shapes);
  return shapes;
}
export interface GoalDecomposition {
  readonly demands: readonly RuleDemand[];
  readonly obligations: readonly { readonly goal: ClaimPattern; readonly alternatives: readonly BackwardObligation[] }[];
  /** An unresolved request is not a claim that geometry is impossible. */
  readonly unresolved: readonly ClaimPattern[];
  readonly examined: number;
  readonly scopeExamined: number;
  readonly capHit: boolean;
  readonly limits: { readonly work: number; readonly goals: number; readonly depth: number; readonly scope: number };
}
export function decomposeGoals(
  snapshot: ProofSnapshot,
  goals: readonly ClaimPattern[],
  registry: RuleRegistry,
  options: Partial<GoalDecomposition['limits']> = {},
): GoalDecomposition {
  const limits = { work: 256, goals: 64, depth: 2, scope: 8192, ...options };
  for (const value of Object.values(limits)) if (!Number.isInteger(value) || value < 0) throw Error('Invalid backward planning limit');
  if (!goals.length)
    return immutable({ demands: [], obligations: [], unresolved: [], examined: 0, scopeExamined: 0, capHit: false, limits });
  let scopeExamined = 0,
    scopeStopped = false;
  const scopeSpend = () => (scopeExamined < limits.scope ? (++scopeExamined, true) : ((scopeStopped = true), false));
  const known = admittedShapes(snapshot);
  const openGoals = goals.filter((goal) => !known.has(factShape(goal)));
  if (!openGoals.length)
    return immutable({ demands: [], obligations: [], unresolved: [], examined: 0, scopeExamined: 0, capHit: false, limits });
  // Explicit goal objects and their definition ancestry form the domain. Unrelated figure vertices do not enter it.
  const domain = new Set<string>();
  function collect(value: unknown): void {
    if (!scopeSpend()) return;
    if (typeof value === 'string' && snapshot.points[value]) domain.add(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value)) if (!['value', 'kind', 't'].includes(key)) collect(item);
  }
  openGoals.forEach(collect);
  for (let before = -1; before !== domain.size;) {
    if (scopeStopped) break;
    before = domain.size;
    for (const p of domain) collect(snapshot.points[p].definition);
    for (const [point, record] of Object.entries(snapshot.points)) {
      if (!scopeSpend()) break;
      const definition = record.definition;
      if (definition.kind === 'foot-line' && [definition.point, ...definition.line].every((p) => domain.has(p))) domain.add(point);
    }
    for (const { claim } of Object.values(snapshot.sources)) {
      if (!scopeSpend()) break;
      if (claim.kind === 'length-sq' && claim.segment.some((p) => domain.has(p))) collect(claim);
    }
  }
  const points = Object.freeze([...domain].sort(compare));
  const pending: { goal: ClaimPattern; depth: number }[] = [];
  const seen = new Set<string>();
  let examined = 0,
    capHit = scopeStopped;
  function add(goal: ClaimPattern, depth: number): void {
    const key = factShape(goal);
    if (seen.has(key) || known.has(key)) return;
    if (seen.size >= limits.goals || depth > limits.depth) {
      capHit = true;
      return;
    }
    seen.add(key);
    pending.push({ goal, depth });
  }
  openGoals.forEach((goal) => add(goal, 0));
  const demands = new Map<string, RuleDemand>();
  const obligations: { goal: ClaimPattern; alternatives: BackwardObligation[] }[] = [];
  const unresolved: ClaimPattern[] = [];
  const spend = () => (examined < limits.work ? (++examined, true) : ((capHit = true), false));
  for (let at = 0; at < pending.length; at++) {
    const { goal, depth } = pending[at],
      alternatives: BackwardObligation[] = [];
    for (const rule of registry) {
      if (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.kind))) continue;
      for (const obligation of rule.backward({ snapshot, goal, points, spend })) {
        if (obligation.binding.kind !== rule.id) throw Error('Backward metadata changes theorem identity');
        const key = stableKey([obligation.binding, obligation.premises, obligation.conditions]);
        if (demands.has(key)) continue;
        demands.set(key, { binding: obligation.binding, facts: obligation.premises });
        alternatives.push(obligation);
        obligation.premises.forEach((premise) => add(premise, depth + 1));
      }
    }
    obligations.push({ goal, alternatives });
    if (!alternatives.length) unresolved.push(goal);
  }
  return immutable({ demands: [...demands.values()], obligations, unresolved, examined, scopeExamined, capHit, limits });
}
