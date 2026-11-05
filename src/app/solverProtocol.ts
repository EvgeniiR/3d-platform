import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import type { AppLocale } from '../i18n/locale';
import type { SolutionMethodOption } from '../solve/methods';
import type { SolveInput, SolveOutcome, TaskKind } from '../solve/types';

type SolverSelection = { kind: 'ordinary' } | { kind: 'argument'; argument: StoredArgumentIntent; check: 'restore' | 'recheck' };

/** A refusal retains the selection and cannot be interpreted as method unavailability. */
export type SolverArgumentResult =
  | { status: 'published'; selectionKey: string; intent: StoredArgumentIntent }
  | { status: 'stale' | 'unsupported' | 'invalid' | 'inconclusive' | 'capacity'; selectionKey: string; reason: string };

/** The key covers task content, selected method, route, scale and interface language. */
export interface SolverRequest {
  key: string;
  kind: TaskKind;
  input: SolveInput;
  locale: AppLocale;
  selection?: SolverSelection;
}

export interface SolverCommand {
  id: number;
  request: SolverRequest;
}

export type SolverResponse = { id: number; key: string } & (
  | { type: 'selected'; outcome: SolveOutcome; argument?: Extract<SolverArgumentResult, { status: 'published' }> }
  | { type: 'argument-refused'; argument: Exclude<SolverArgumentResult, { status: 'published' }> }
  /** `continuing`: the worker goes on, and another `methods` follows. */
  | { type: 'methods'; methods: SolutionMethodOption[]; outcome?: SolveOutcome; continuing?: boolean }
  | { type: 'continued'; outcome: SolveOutcome }
  | { type: 'error'; error: string }
);
