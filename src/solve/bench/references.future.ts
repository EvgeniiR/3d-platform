/** Bench-only contracts: these discriminants do not extend the public task registry. */
import type { Rad } from '../../math/rad';
import type { ProofContext, Chapter } from '../claim/types';
import type { TeacherReference } from './references';
import type { MetricReferenceExpected } from './references.expected';

export type ReferenceLine = readonly [string, string];
export type ReferencePlane = readonly [string, string, string];
export type PerpendicularReferenceQuestion =
  | { readonly kind: 'prove-lines-perpendicular'; readonly first: ReferenceLine; readonly second: ReferenceLine }
  | { readonly kind: 'prove-line-plane-perpendicular'; readonly line: ReferenceLine; readonly plane: ReferencePlane }
  | { readonly kind: 'prove-planes-perpendicular'; readonly first: ReferencePlane; readonly second: ReferencePlane };
export type PartReferenceQuestion =
  | { readonly kind: 'solid-volume'; readonly body: string }
  | { readonly kind: 'solid-volume-ratio'; readonly numerator: string; readonly denominator: string };
export type FutureReferenceQuestion = PerpendicularReferenceQuestion | PartReferenceQuestion;

export interface ReferenceProducer {
  /** Application identity, not just a rule id: shared producers are charged once. */
  readonly id: string;
  readonly rule: string;
  readonly chapter: Chapter;
  readonly cost: number;
  readonly introducedPoints: readonly string[];
}
export interface FutureCostManifest {
  readonly policy: 'unique-producers + 2/new-point + 1/later-chapter-application';
  readonly basis: 'independent-school-skeleton';
  readonly producers: readonly ReferenceProducer[];
  readonly contexts: readonly { readonly context: ProofContext; readonly ceiling: number }[];
  /** Frozen teacher paragraphs, not a claim about current engine blocks. */
  readonly teacherParagraphs: number;
  readonly visibleBlockEnvelope: number;
}
interface FutureReferenceBase extends Omit<TeacherReference, 'expected' | 'evidence'> {
  readonly integration: 'pending-product-integration';
  readonly fixture: string;
  readonly method: 'synthetic';
  readonly cost: FutureCostManifest;
}
export interface PerpendicularReference extends FutureReferenceBase {
  readonly question: PerpendicularReferenceQuestion;
  readonly expected: {
    readonly quantity: 'verdict';
    readonly predicate: PerpendicularReferenceQuestion['kind'];
    readonly holds: boolean;
    readonly tex: string;
  };
  readonly witnesses: readonly (
    | { readonly kind: 'orthogonal' | 'parallel' | 'skew'; readonly first: ReferenceLine; readonly second: ReferenceLine }
    | { readonly kind: 'normal' | 'contained'; readonly line: ReferenceLine; readonly plane: ReferencePlane }
  )[];
}
export interface PartReference extends FutureReferenceBase {
  readonly question: PartReferenceQuestion;
  readonly expected: MetricReferenceExpected & { readonly quantity: 'volume' | 'ratio' };
  readonly scalePower: 0 | 3;
  readonly partition: {
    readonly tetra: readonly [string, string, string, string];
    readonly cut: ReferencePlane;
    readonly shares: readonly [Rad, Rad, Rad];
    readonly whole: string;
    readonly small: string;
    readonly remainder: string;
    readonly wholeSquared: Rad;
    readonly smallWholeRatio: Rad;
  };
}

export const FUTURE_REFERENCE_METADATA = {
  method: 'synthetic',
  integration: 'pending-product-integration',
  validation: {
    truth: 'exact-independent-checks',
    scope: 'answer-and-selected-intermediates',
    proofReplay: 'not-implemented',
    pedagogy: 'unreviewed',
  },
  provenance: {
    status: 'agent-drafted/unreviewed',
    source: 'src/solve/bench/references.phase4-fixtures.ts',
    basis: 'task-definitions',
    date: '2026-10-16',
  },
} as const;

/** Costs are declared before production rules; all proposed volume-part rules belong to volumes. */
export function futureCost(
  producers: readonly ReferenceProducer[],
  ceiling: number,
  paragraphs: number,
  publicCeiling?: number,
): FutureCostManifest {
  return {
    policy: 'unique-producers + 2/new-point + 1/later-chapter-application',
    basis: 'independent-school-skeleton',
    producers,
    contexts:
      publicCeiling === undefined
        ? [{ context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false }, ceiling }]
        : [
            { context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false }, ceiling },
            { context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false }, ceiling: publicCeiling },
          ],
    teacherParagraphs: paragraphs,
    visibleBlockEnvelope: Math.max(paragraphs + 1, 1.25 * paragraphs),
  };
}
