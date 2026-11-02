/** Bounded semantic variant choices, never saved mathematical evidence. */
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';

export interface ClassVariantsPreservation {
  readonly profile: 'selected-argument-series-v1';
  readonly original: StoredArgumentIntent;
}

/** Where a variant of a stored set came from: the generator's search or numbers the teacher typed. */
export type ClassVariantSource = 'generated' | 'teacher';
/** What «Print» puts on paper: the cards and the answer key, the cards alone, or the key alone. */
export type ClassVariantsPrint = 'both' | 'cards' | 'answers';

/**
 * Numeric givens and, for a preserved series, the source binding of the row's chosen argument; current statements
 * and mathematical evidence are rebuilt. Every row of a series chooses the set's original argument (the one thing
 * that differs is the binding to the row's numbers), so the argument is stored once, in `preservation`.
 */
export interface StoredClassVariant {
  params: Record<string, string>;
  source: ClassVariantSource;
  /** `sourceFingerprint` of the row's freshly bound argument; required by the preserved-series policy. */
  sourceFingerprint?: string;
}

/** A row as the worker checks and opens it: the complete argument it chooses, bound to the row's numbers. */
export interface PinnedClassVariant {
  params: Record<string, string>;
  source: ClassVariantSource;
  argument?: StoredArgumentIntent;
}

/**
 * The set of problem variants a teacher printed or edited (see `src/tasks/classVariants.ts`), kept with the task so
 * that the answer key can be printed again later.
 *
 * Numbers and semantic choices contain no answer or proof: current arguments are checked again, and words follow the interface
 * language, and `basis` is the engine's language-free fingerprint of the question the set was made for — a set
 * whose basis differs from the task's own is stale and is not printed.
 */
export interface ClassVariantsSet {
  basis: string;
  /** Omission identifies a legacy automatic-solution set. */
  preservation?: ClassVariantsPreservation;
  /**
   * How many cards the set is for. The variants are never more than that (the dialog raises the count with an own
   * variant and parses a set that has more by raising it); they are fewer when equally hard ones ran out.
   */
  count: number;
  perPage: 2 | 4;
  /** Whether the figure stands in each statement. */
  drawing: boolean;
  /** Whether each card header carries the «Surname, first name» line; a set stored without the field has it. */
  nameLine: boolean;
  /** Whether the cards the variants do not fill are the variants again, in order (1, 2 … K, 1, 2 …). */
  repeat: boolean;
  print: ClassVariantsPrint;
  /** Include the checked solver’s marked approximation beside its exact answer. */
  decimals?: boolean;
  variants: StoredClassVariant[];
  /** The numbers of variants the teacher replaced or removed: a search never offers them again. */
  excluded: Record<string, string>[];
}
