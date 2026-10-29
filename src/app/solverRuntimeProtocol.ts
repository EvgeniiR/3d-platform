import type { AppLocale } from '../i18n/locale';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import type {
  ExplorationSessionCommand,
  ExplorationResponse,
  ExplorationSearchCommand,
  ExplorationSearchControlCommand,
  ExplorationSearchResponse,
} from './explorationProtocol';

/** Transport routing only. The receiving mathematical owner still admits the full original request. */
export type SolverRuntimeChannel = 'solver' | 'exploration' | 'search';
export interface SolverRuntimeCommands {
  readonly solver: SolverCommand;
  readonly exploration: ExplorationSessionCommand;
  readonly search: ExplorationSearchCommand | ExplorationSearchControlCommand;
}
export interface SolverRuntimeResponses {
  readonly solver: SolverResponse;
  readonly exploration: ExplorationResponse;
  readonly search: ExplorationSearchResponse;
}
export type SolverRuntimeCommand =
  | { readonly type: 'release'; readonly port: number }
  | {
      [K in SolverRuntimeChannel]: {
        readonly type: 'command';
        readonly port: number;
        readonly channel: K;
        readonly locale: AppLocale;
        readonly command: SolverRuntimeCommands[K];
      };
    }[SolverRuntimeChannel];
export type SolverRuntimeResponse = {
  [K in SolverRuntimeChannel]: {
    readonly port: number;
    readonly channel: K;
    readonly response: SolverRuntimeResponses[K];
  };
}[SolverRuntimeChannel];
