import { parseArgumentIntent, argumentSelectionKey } from '../solve/argumentSelection/codec';
import { createArgumentOperation, reconstructArgument, recheckArgument } from '../solve/argumentSelection';
import { observePhase } from '../solve/observation';
import { getMethodOptions } from '../solve/methods';
import { solve, solveAmong } from '../solve/solvers';
import { stableKey } from '../solve/claim/identity';
import { wallClockAllowance, withSearchAllowance } from '../solve/claim/searchAllowance';
import type { SolveInput } from '../solve/types';
import type { SolverCommand, SolverResponse } from './solverProtocol';

/**
 * postMessage clones every request, so the core's object-keyed memo cannot recognize
 * a task seen in an earlier message. Retain a small worker-local input inventory;
 * method, route and scale still key the core memo independently. Full data keys
 * avoid hash collisions and include newly added input fields automatically.
 */
export function createSolverExecutor() {
  const inputs = new Map<string, SolveInput>();
  const maxTasks = 4,
    maxKeyCharacters = 1_000_000;
  let characters = 0;
  return (command: SolverCommand, publish: (response: SolverResponse) => void): void => {
    const { method, route, scale, ...source } = command.request.input;
    const key = stableKey([command.request.locale, command.request.kind, source]);
    let retained = inputs.get(key);
    if (retained) inputs.delete(key);
    else if (key.length <= maxKeyCharacters) {
      // Own the records, including in direct callers that reuse or mutate their input.
      retained = structuredClone(source);
      characters += key.length;
    }
    if (retained) {
      inputs.set(key, retained);
      while (inputs.size > maxTasks || characters > maxKeyCharacters) {
        const oldest = inputs.keys().next().value!;
        characters -= oldest.length;
        inputs.delete(oldest);
      }
    }
    executeSolverCommand(
      { ...command, request: { ...command.request, input: { ...(retained ?? source), method, route, scale } } },
      publish,
    );
  };
}

/** The first proof of an interactive solve gets this much wall clock; "Search further" continues the retained frontier. */
export const FIRST_PROOF_MILLISECONDS = 2500;
const interactive = <T>(run: () => T): T => withSearchAllowance(wallClockAllowance(FIRST_PROOF_MILLISECONDS), run);

/** One immutable input shares the core's memo between the explanation and availability. */
export function executeSolverCommand(command: SolverCommand, publish: (response: SolverResponse) => void): void {
  const {
    id,
    request: { key, kind, input },
  } = command;
  const selection = command.request.selection;
  if (selection && selection.kind !== 'argument' && selection.kind !== 'ordinary') {
    publish({ id, key, type: 'error', error: 'Unknown solution selection' });
    return;
  }
  if (selection?.kind === 'argument') {
    if (selection.check !== 'restore' && selection.check !== 'recheck') {
      publish({ id, key, type: 'argument-refused', argument: { status: 'invalid', selectionKey: '', reason: 'check' } });
      return;
    }
    const operation = createArgumentOperation();
    const decoded = parseArgumentIntent(selection.argument);
    if (decoded.status !== 'ready') {
      publish({ id, key, type: 'argument-refused', argument: { status: decoded.status, selectionKey: '', reason: 'intent' } });
      return;
    }
    operation.charge('selectorBytes', decoded.bytes);
    const selectionKey = argumentSelectionKey(decoded.intent);
    if (
      kind !== decoded.intent.kind ||
      input.method !== decoded.intent.context.method ||
      stableKey(input.route ?? null) !== stableKey(decoded.intent.route)
    ) {
      publish({ id, key, type: 'argument-refused', argument: { status: 'stale', selectionKey, reason: 'request-binding' } });
      return;
    }
    const restored = observePhase('selected-method', () =>
      (selection.check === 'recheck' ? recheckArgument : reconstructArgument)(kind, input, decoded.intent, operation),
    );
    if (restored.status !== 'published') {
      publish({ id, key, type: 'argument-refused', argument: { status: restored.status, reason: restored.reason, selectionKey } });
      return;
    }
    const outcome = { ok: true as const, solution: restored.solution, diagnostics: restored.diagnostics };
    publish({ id, key, type: 'selected', outcome, argument: { status: 'published', selectionKey, intent: restored.intent } });
    // The checked selected witness supplies primary availability, never an optimizer cache.
    const methods = observePhase('alternative-methods', () =>
      getMethodOptions(kind, { ...input, route: undefined }, { method: decoded.intent.context.method, outcome }),
    );
    publish({ id, key, type: 'methods', methods });
    return;
  }
  const outcome = observePhase('selected-method', () => interactive(() => solve(kind, input)));
  publish({ id, key, type: 'selected', outcome });
  // Switching method clears the saved route, so discovery asks about each default
  // argument. Keep the selected route only in its own explanation and refusal.
  const methods = observePhase('alternative-methods', () => interactive(() => getMethodOptions(kind, { ...input, route: undefined })));
  publish({
    id,
    key,
    type: 'methods',
    methods,
    ...(!outcome.ok
      ? {
          outcome: interactive(() =>
            solveAmong(
              kind,
              input,
              methods.filter((method) => method.available).map((method) => method.method),
            ),
          ),
        }
      : {}),
  });
}
