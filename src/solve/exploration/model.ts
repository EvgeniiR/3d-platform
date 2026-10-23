/** Private admitted-provider boundary. Serialized descriptions never issue proof or prefix authority. */
import type { AppLocale } from '../../i18n/locale';
import type { Claim, EvidenceRef } from '../claim/types';
import type { Solution, SolveInput, SolveProofDiagnostics } from '../types';
import type {
  ApqExplorationLanguage,
  ExplorationLanguage,
  ExplorationLimits,
  ExplorationPresentation,
  ExplorationStepExplanation,
} from './types';

export interface ExplorationPort {
  readonly ref: EvidenceRef;
  readonly claim: Claim;
}
export interface ExplorationMacro<L extends ExplorationLanguage = ApqExplorationLanguage> {
  /** Private checked identity, not a display label or serialized action handle. */
  readonly semanticKey: string;
  readonly target: string;
  readonly action: L['action'];
  /** Original ordered boundary roles, including repetition; an audited macro may cover several applications. */
  readonly requires: readonly ExplorationPort[];
  /** Authenticated source side conditions are not manufactured proof applications. */
  readonly sourceRequires?: readonly { readonly source: string; readonly claim: Claim }[];
  /** Explicit active conclusions only; other raw cooutputs never become Known implicitly. */
  readonly produces: readonly ExplorationPort[];
  readonly applications: readonly string[];
  readonly selectedOutput: EvidenceRef;
}
export interface ExplorationProjection<L extends ExplorationLanguage = ApqExplorationLanguage> {
  readonly status: 'projected';
  readonly profile: L['actions'];
  readonly world: string;
  readonly rootGoal: string;
  readonly rootOutput: EvidenceRef;
  readonly valuefreegoals: Readonly<Record<string, L['goal']>>;
  readonly givens: readonly Claim[];
  readonly macros: readonly ExplorationMacro<L>[];
}
export interface ExplorationWitness<L extends ExplorationLanguage = ApqExplorationLanguage> {
  readonly id: string;
  readonly projection: ExplorationProjection<L>;
  /** Presentation consumes this witness's checked action; it does not authorize the action. */
  explain(macro: ExplorationMacro<L>, known: ReadonlySet<string>): ExplorationStepExplanation;
  /** Fresh original replay and publication with the caller's exact compatible macro commitments. */
  publish(requirements: ReadonlyMap<string, string>): {
    readonly solution: Solution;
    readonly evidence: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>;
  };
}
/** The provider owns and authenticates these opaque persistent tokens in its own private registry. */
export type ExplorationPrefix = object;
interface ExplorationPrefixAuthority<L extends ExplorationLanguage = ApqExplorationLanguage> {
  readonly initial: ExplorationPrefix;
  /** Pure: facts already displayed as Known must have their actual required original witnesses. */
  compatible(prefix: ExplorationPrefix, witness: ExplorationWitness<L>): boolean;
  /** Pure: every ordered boundary input must be available; fact equality alone is insufficient. */
  ready(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>): boolean;
  /** Returns a new persistent prefix or refuses; never mutates the old prefix or public session. */
  extend(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>): ExplorationPrefix | undefined;
}
export interface ExplorationProvider<L extends ExplorationLanguage = ApqExplorationLanguage> {
  readonly language: Pick<L, 'profile' | 'actions'>;
  /** Native asynchronous jobs install their checked results through the private continuation control. */
  readonly acquisition: 'root-only' | 'prefix-compatible';
  readonly prefix: ExplorationPrefixAuthority<L>;
  readonly input: SolveInput;
  readonly locale: AppLocale;
  readonly limits: Readonly<ExplorationLimits>;
  readonly status: 'pending' | 'ready' | 'inconclusive';
  readonly jobs: number;
  readonly stops: readonly string[];
  readonly givens: readonly Claim[];
  readonly witnesses: readonly ExplorationWitness<L>[];
  /** Pure family semantics and presentation. Unknown claims never become implicit open obligations. */
  goalOf(claim: Claim): L['goal'] | undefined;
  goalKey(goal: L['goal']): string;
  /** Certified backward-choice equivalence; exact performed identity stays in the prefix authority. */
  choiceKey(macro: ExplorationMacro<L>): string;
  factText(claim: Claim): string;
  goalPresentation?(goal: L['goal']): ExplorationPresentation;
  actionPresentation?(action: L['action']): ExplorationPresentation;
  /** One bounded synchronous acquisition step; asynchronous jobs are not hidden in this method. */
  advance(): void;
  assertCurrent(): void;
}
