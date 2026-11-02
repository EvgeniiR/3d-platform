/** Authenticated source and question contracts for the common angle runtime. */
import type { AngleTarget, ProofContext, ProofSnapshot } from '../claim/types';

/**
 * A line is the same line whichever endpoint is written first, so its target keeps the endpoints in one order and the
 * order the teacher wrote is kept here, keyed by the slot, for the statement to print.
 */
export type WrittenLines = Readonly<Partial<Record<'l1' | 'l2' | 'line', readonly [string, string]>>>;
export type AngleQuestion =
  | { readonly kind: 'angle-lines'; readonly target: Extract<AngleTarget, { kind: 'lines' }>; readonly written?: WrittenLines }
  | { readonly kind: 'angle-line-plane'; readonly target: Extract<AngleTarget, { kind: 'line-plane' }>; readonly written?: WrittenLines }
  | { readonly kind: 'angle-planes'; readonly target: Extract<AngleTarget, { kind: 'planes' }> }
  | { readonly kind: 'dihedral-edge'; readonly target: Extract<AngleTarget, { kind: 'dihedral' }> };
export type AngleKind = AngleQuestion['kind'];

export interface PreparedAngleTask {
  readonly status: 'ready';
  readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
  readonly question: AngleQuestion;
  readonly context: ProofContext;
  /** An original source and value-free goal; constructions are acquired by suspended theorem obligations. */
  readonly incremental?: { readonly source: ProofSnapshot };
}
export type AnglePreparation =
  | PreparedAngleTask
  | {
      readonly status: 'outside-framework';
      readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[];
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'generation-budget' | 'plane-form';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };
