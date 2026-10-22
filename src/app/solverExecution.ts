import { observePhase } from '../solve/observation';
import { getMethodOptions } from '../solve/methods';
import { solve, solveAmong } from '../solve/solvers';
import { stableKey } from '../solve/claim/identity';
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

/** One immutable input shares the core's memo between the explanation and availability. */
export function executeSolverCommand(command: SolverCommand, publish: (response: SolverResponse) => void): void {
  const {
    id,
    request: { key, kind, input },
  } = command;
  const outcome = observePhase('selected-method', () => solve(kind, input));
  publish({ id, key, type: 'selected', outcome });
  // Switching method clears the saved route, so discovery asks about each default
  // argument. Keep the selected route only in its own explanation and refusal.
  const methods = observePhase('alternative-methods', () => getMethodOptions(kind, { ...input, route: undefined }));
  publish({
    id,
    key,
    type: 'methods',
    methods,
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
