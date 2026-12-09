/** Optional synchronous execution observation; never part of inputs, memo entries or certificates. */
import type { CompetitionPool } from './claim/competition';
let rankedPoolObserver: ((pool: CompetitionPool) => void) | undefined;
/** Offline measurement sees the ordinary ranked pool without changing search limits or mathematical input. */
export function observeRankedPools<T>(observer: (pool: CompetitionPool) => void, run: () => T): T {
  const previous = rankedPoolObserver;
  rankedPoolObserver = observer;
  try {
    return run();
  } finally {
    rankedPoolObserver = previous;
  }
}
export const activeRankedPoolObserver = () => rankedPoolObserver;

const OBSERVED_PHASES = [
  'solve',
  'selected-method',
  'alternative-methods',
  'preparation',
  'construction-acquisition',
  'search',
  'agenda-scheduling',
  'inference-admission',
  // Iterator resumes only; remaining scheduler work stays in the enclosing search span.
  'theorem-proposal',
  'premise-combinations',
  'proof-extraction',
  'candidate-verification',
  // All independent replay calls; this does not identify the final accepted winner event.
  'independent-replay',
  // Checked render-plan construction only, excluding final language/template formatting.
  'presentation',
  // Adapter-owned actual localized templates and complete Solution validation.
  'final-formatting',
  'rule-check',
  'arithmetic-audit',
  'proof-quality',
  'candidate-store',
] as const;
export type ObservedPhase = (typeof OBSERVED_PHASES)[number];
interface PhaseMeasurement {
  calls: number;
  inclusiveMs: number;
  exclusiveMs: number;
}
type ProofEventScope = 'core' | 'selected-method' | 'alternative-methods';
type ProofEvents = Record<ProofEvent, { status: 'measured'; elapsedMs: number } | { status: 'unavailable'; reason: string }>;
export type ProofEvent = 'first-checked-goal' | 'first-finalized-proof' | 'final-selected-proof';
export interface SolveObservation {
  /** Relative to capture start; finalization is internal and never implies worker/UI delivery. */
  proofEvents: ProofEvents;
  proofEventsByScope: Record<ProofEventScope, ProofEvents>;
  phases: Record<ObservedPhase, { status: 'measured'; measurement: PhaseMeasurement } | { status: 'unavailable'; reason: string }>;
  proofLatency: { status: 'unavailable'; reason: string };
}
interface Session {
  clock: () => number;
  measurements: Partial<Record<ObservedPhase, PhaseMeasurement>>;
  stack: { children: number }[];
  start: number;
  scope: ProofEventScope;
  events: Partial<Record<ProofEventScope, Partial<Record<ProofEvent, number>>>>;
}
let active: Session | undefined;
export const observationEnabled = (): boolean => active !== undefined;
/** Events stay outside returned mathematical outcomes and all memo/certificate identities. */
export function observeProofEvent(event: ProofEvent): void {
  if (!active) return;
  const events = (active.events[active.scope] ??= {});
  if (event === 'final-selected-proof' || events[event] === undefined) events[event] = active.clock() - active.start;
}
/** A public solve owns primary milestones unless it already runs inside method discovery. */
export function observePrimarySolve<T>(run: () => T): T {
  return active?.scope === 'core' ? observePhase('selected-method', run) : run();
}
/** Inclusive spans nest; exclusive time subtracts observed child spans, not uninstrumented work. */
export function observePhase<T>(phase: ObservedPhase, run: () => T): T {
  const session = active;
  if (!session) return run();
  const priorScope = session.scope;
  if (phase === 'selected-method' || phase === 'alternative-methods') {
    session.scope = phase;
    session.events[phase] ??= {};
  }
  const frame = { children: 0 },
    start = session.clock();
  session.stack.push(frame);
  try {
    return run();
  } finally {
    const elapsed = session.clock() - start;
    session.stack.pop();
    session.scope = priorScope;
    const parent = session.stack.at(-1);
    if (parent) parent.children += elapsed;
    const value = (session.measurements[phase] ??= { calls: 0, inclusiveMs: 0, exclusiveMs: 0 });
    value.calls++;
    value.inclusiveMs += elapsed;
    value.exclusiveMs += elapsed - frame.children;
  }
}
/** Synchronous only; a nested capture is rejected before running its callback. */
export function observeSolve<T>(run: () => T, clock = () => performance.now()): { value: T; observation: SolveObservation } {
  if (active) throw Error('Nested solve observation');
  const session: Session = { clock, measurements: {}, stack: [], start: clock(), scope: 'core', events: { core: {} } };
  active = session;
  try {
    const value = observePhase('solve', run);
    const phases = Object.fromEntries(
      OBSERVED_PHASES.map((phase) => [
        phase,
        session.measurements[phase]
          ? { status: 'measured', measurement: session.measurements[phase] }
          : {
              status: 'unavailable',
              reason: 'No instrumented span executed; may be memoized, refused, or outside the instrumented engine.',
            },
      ]),
    ) as SolveObservation['phases'];
    const eventsFor = (scope: ProofEventScope): ProofEvents =>
      Object.fromEntries(
        (['first-checked-goal', 'first-finalized-proof', 'final-selected-proof'] as const).map((event) => [
          event,
          session.events[scope]?.[event] === undefined
            ? {
                status: 'unavailable',
                reason: 'No matching instrumented event executed in this scope; may be memoized, refused, or outside typed competition.',
              }
            : { status: 'measured', elapsedMs: session.events[scope]![event] },
        ]),
      ) as ProofEvents;
    return {
      value,
      observation: {
        phases,
        // Once a selected-method scope executes, even its refusal owns these milestones.
        proofEvents: eventsFor(session.events['selected-method'] ? 'selected-method' : 'core'),
        proofEventsByScope: {
          core: eventsFor('core'),
          'selected-method': eventsFor('selected-method'),
          'alternative-methods': eventsFor('alternative-methods'),
        },
        proofLatency: {
          status: 'unavailable',
          reason:
            'Worker/UI delivery is not instrumented; internal proofEvents distinguish checked goals, actual finalization and final selection.',
        },
      },
    };
  } finally {
    active = undefined;
  }
}
