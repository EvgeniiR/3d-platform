/** Section roots use the common source agenda, checked theorem graph and publisher. */
import type { Rad } from '../../math/rad';
import type { CompetitionCertificate, CompetitionResult } from '../claim/competition';
import type { PresentationRecord } from '../claim/presentationFinalize';
import type { TeachingWeights } from '../claim/teachingQuality';
import type { RenderedProof, RuleRegistry, SearchLimits, SectionKindValue } from '../claim/types';
import type { Solution, SolveInput } from '../types';
import type { PreparedSectionTask, SectionPreparation } from './prepare';
import type { SectionBoundaryProposal } from './types';
import { prepareOrdinarySection, solveOrdinarySection } from './ordinary';
export { sectionAreaValue, sectionKindValue } from './goalValue';

export interface SectionSolveOptions {
  /** Complete-candidate objective of the competition; absent means the production teaching weights, null the base control objective. */
  readonly teachingWeights?: TeachingWeights | null;
  readonly rules?: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
export type SectionInputOptions = SectionSolveOptions;
type SectionFailure = Exclude<SectionPreparation, PreparedSectionTask> | Exclude<CompetitionResult<never>, { readonly status: 'proved' }>;
type PresentedCertificate<V> = CompetitionCertificate<V> &
  (
    | {
        readonly status: 'proved';
        readonly finish: 'semantic-proof';
        readonly rendered: RenderedProof;
        readonly solution: Solution;
        /** Whether the corners carry the task-order names of the coordinate method; the one finalization decides. */
        readonly presentation: 'task-order' | 'plain';
        readonly derivation: PresentationRecord;
        readonly proofBlocks: number;
        readonly visibleSteps: number;
      }
    | { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string }
  );
export type SectionAreaOutcome =
  | SectionFailure
  | (PresentedCertificate<Rad> & {
      readonly kind: 'section';
      readonly squaredArea: Rad;
    });
export type SectionKindOutcome =
  | SectionFailure
  | (PresentedCertificate<SectionKindValue> & {
      readonly kind: 'section-kind';
      readonly sectionKind: SectionKindValue;
    });
export type SectionOutcome = SectionAreaOutcome | SectionKindOutcome;

export function solvePreparedSection(task: PreparedSectionTask, options: SectionSolveOptions = {}): SectionOutcome {
  return solveOrdinarySection(task, options) as SectionOutcome;
}
export function solveSection(input: SolveInput, kind: 'section', options?: SectionInputOptions): SectionAreaOutcome;
export function solveSection(input: SolveInput, kind: 'section-kind', options?: SectionInputOptions): SectionKindOutcome;
export function solveSection(
  input: SolveInput,
  kind: SectionBoundaryProposal['question']['kind'],
  options?: SectionInputOptions,
): SectionOutcome;
export function solveSection(
  input: SolveInput,
  kind: SectionBoundaryProposal['question']['kind'],
  options: SectionInputOptions = {},
): SectionOutcome {
  const task = prepareOrdinarySection(input, kind);
  return task.status === 'ready' ? solvePreparedSection(task, options) : task;
}
