import { parseArgumentIntent, argumentSelectionKey } from '../solve/argumentSelection/codec';
import { createArgumentOperation, reconstructArgument, recheckArgument } from '../solve/argumentSelection';
import { observePhase } from '../solve/observation';
import { getMethodOptions, type SolutionMethodOption } from '../solve/methods';
import { solve, solveAmong } from '../solve/solvers';
import { stableKey } from '../solve/claim/identity';
import { SearchSuspended, wallClockAllowance, withSearchAllowance } from '../solve/claim/searchAllowance';
import { tr } from '../i18n/messages';
import type { SolveInput, SolveOutcome } from '../solve/types';
import type { SolverCommand, SolverResponse } from './solverProtocol';

export interface SolverExecutionOptions {
  /** Finish what an earlier command's clock handed back: the selected solve, availability or both. */
  readonly resume?: boolean;
}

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
  return (command: SolverCommand, publish: (response: SolverResponse) => void, options: SolverExecutionOptions = {}): void => {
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
    const input = { ...(retained ?? source), method, route, scale };
    executeSolverCommand({ ...command, request: { ...command.request, input } }, publish, options);
  };
}

/** How long a command runs before the page hears of it. */
const COMMAND_MILLISECONDS = 2500;

/**
 * One immutable input shares the core's memo between the explanation and availability. The clock only decides when the page
 * first hears: what it stops, a selected solve or a method of the list, is finished by one resume with no clock, so neither
 * the proof nor the list of methods depends on time.
 */
export function executeSolverCommand(
  command: SolverCommand,
  publish: (response: SolverResponse) => void,
  { resume = false }: SolverExecutionOptions = {},
): void {
  if (resume) executeUnderAllowance(command, publish);
  else withSearchAllowance(wallClockAllowance(COMMAND_MILLISECONDS), () => executeUnderAllowance(command, publish));
}

/** Selected proof, availability and refusal advice consume the same command clock. */
function executeUnderAllowance(command: SolverCommand, publish: (response: SolverResponse) => void): void {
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
    publish({ id, key, type: 'methods', methods, ...undecided(methods) });
    return;
  }
  let outcome: SolveOutcome;
  try {
    outcome = observePhase('selected-method', () => solve(kind, input));
  } catch (error) {
    if (!(error instanceof SearchSuspended)) throw error;
    // The page stays pending on this outcome and may meanwhile offer the methods that have answered.
    publish({ id, key, type: 'selected', outcome: { ok: false, error: tr('Подготавливаем решение…') } });
    const methods = observePhase('alternative-methods', () => getMethodOptions(kind, { ...input, route: undefined }));
    publish({ id, key, type: 'methods', methods, continuing: true });
    return;
  }
  publish({ id, key, type: 'selected', outcome });
  publishAvailability(command, outcome, publish);
}

const undecided = (methods: readonly SolutionMethodOption[]) => (methods.some((method) => method.undecided) ? { continuing: true } : {});

function publishAvailability(command: SolverCommand, outcome: SolveOutcome, publish: (response: SolverResponse) => void): void {
  const {
    id,
    request: { key, kind, input },
  } = command;
  // Switching method clears the saved route, so discovery asks about each default
  // argument. Keep the selected route only in its own explanation and refusal.
  const methods = observePhase('alternative-methods', () =>
    getMethodOptions(kind, { ...input, route: undefined }, outcome.ok && input.method ? { method: input.method, outcome } : undefined),
  );
  publish({
    id,
    key,
    type: 'methods',
    methods,
    ...undecided(methods),
    ...(!outcome.ok
      ? {
          outcome: solveAmong(
            kind,
            input,
            methods.filter((method) => method.available).map((method) => method.method),
          ),
        }
      : {}),
  });
}
