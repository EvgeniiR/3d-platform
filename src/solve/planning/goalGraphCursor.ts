/** Explicit finite factory contracts; no inference, point construction or geometric checking lives here. */
import { drainInspectionCursor, type InspectionCursor } from '../claim/inspectionCursor';
import type { BackwardObligation, BackwardView, ClaimPattern, RuleId, RuleRegistry, RuleSpec } from '../claim/types';

export type FactoryStep =
  { readonly kind: 'inspected' } | { readonly kind: 'obligation'; readonly value: BackwardObligation } | { readonly kind: 'done' };
export interface GoalFactoryCursor {
  step(): FactoryStep;
}
export interface GoalFactory {
  readonly id: string;
  readonly version: string;
  readonly source:
    | { readonly kind: 'topology' }
    | { readonly kind: 'backward'; readonly rule: RuleId; readonly callback: NonNullable<RuleSpec['backward']> };
  /** Absent is a wildcard, exactly as for the original backwardKinds metadata. */
  readonly kinds?: readonly ClaimPattern['kind'][];
  /** Plain data captured by the session; open receives that owned copy, never a caller closure. */
  readonly configuration?: unknown;
  open(view: Omit<BackwardView, 'spend'>, configuration?: unknown): GoalFactoryCursor;
}

type BackwardCallback = NonNullable<RuleSpec['backward']>;
type BackwardCursor = (view: Omit<BackwardView, 'spend'>) => InspectionCursor<BackwardObligation>;
const backwardCursors = new WeakMap<BackwardCallback, { readonly version: string; readonly open: BackwardCursor }>();

/** Register only an explicit shared implementation; an arbitrary legacy iterator has no cursor fallback. */
export function registerBackwardGoalCursor(callback: BackwardCallback, open: BackwardCursor, version: string): BackwardCallback {
  if (!version || backwardCursors.has(callback)) throw Error('Duplicate or unversioned backward cursor registration');
  backwardCursors.set(callback, Object.freeze({ version, open }));
  return callback;
}
export function goalFactoryCursor(cursor: InspectionCursor<BackwardObligation>): GoalFactoryCursor {
  return {
    step() {
      const step = cursor.step();
      return step.kind === 'value' ? { kind: 'obligation', value: step.value } : step;
    },
  };
}

/** The caller supplies the enabled registry in its original compiler order. */
export function backwardGoalFactories(registry: RuleRegistry): readonly GoalFactory[] {
  return Object.freeze(
    registry.flatMap((rule): GoalFactory[] => {
      if (!rule.backward) return [];
      const registered = backwardCursors.get(rule.backward);
      if (!registered) throw Error(`No explicit goal cursor for backward callback: ${rule.id}`);
      return [
        Object.freeze({
          id: `backward:${rule.id}`,
          version: registered.version,
          source: Object.freeze({ kind: 'backward' as const, rule: rule.id, callback: rule.backward }),
          kinds: rule.backwardKinds && Object.freeze([...rule.backwardKinds]),
          open: (view: Omit<BackwardView, 'spend'>) => goalFactoryCursor(registered.open(view)),
        }),
      ];
    }),
  );
}

/** Drain one terminal cursor budget; legacy nested helper scopes are drained separately by their owner. */
export function* drainGoalFactory(cursor: GoalFactoryCursor, spend: () => boolean): Iterable<BackwardObligation> {
  yield* drainInspectionCursor(
    {
      step() {
        const step = cursor.step();
        return step.kind === 'obligation' ? { kind: 'value', value: step.value } : step;
      },
    },
    spend,
  );
}
