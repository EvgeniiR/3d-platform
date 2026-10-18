import type { AppLocale } from '../i18n/locale';
import type { SolutionMethodOption } from '../solve/methods';
import type { SolveInput, SolveOutcome, TaskKind } from '../solve/types';

/** The key covers task content, selected method, route, scale and interface language. */
export interface SolverRequest {
  key: string;
  kind: TaskKind;
  input: SolveInput;
  locale: AppLocale;
}

export interface SolverCommand {
  id: number;
  request: SolverRequest;
}

export type SolverResponse = { id: number; key: string } & (
  | { type: 'selected'; outcome: SolveOutcome }
  | { type: 'methods'; methods: SolutionMethodOption[]; outcome?: SolveOutcome }
  | { type: 'error'; error: string }
);
