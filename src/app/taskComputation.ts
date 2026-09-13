import type { SolutionMethodOption } from '../solve/methods';
import type { SolveOutcome } from '../solve/types';

/** Only the current exact task and selected explanation are retained, never whole lessons. */
export function createTaskComputationCache() {
  let methods: { key: string; value: SolutionMethodOption[] } | null = null;
  let explanation: { key: string; value: SolveOutcome } | null = null;
  return {
    methods(key: string, compute: () => SolutionMethodOption[], dragging: boolean): SolutionMethodOption[] {
      // Geometry changes on every pointer frame. Only the completed gesture has a new
      // explanation; retain capability labels until that transaction commits or cancels.
      if (methods && (dragging || methods.key === key)) return methods.value;
      methods = { key, value: compute() };
      return methods.value;
    },
    explanation(key: string, compute: () => SolveOutcome, requested: boolean, dragging: boolean): SolveOutcome | null {
      // A proof and its cues must never describe intermediate dragged geometry.
      if (!requested || dragging) return null;
      if (!explanation || explanation.key !== key) explanation = { key, value: compute() };
      return explanation.value;
    },
  };
}
