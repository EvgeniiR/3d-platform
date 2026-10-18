/** School numeric display contracts; no new mathematical operations or proof premises. */
import type { EvidenceRef } from '../claim/types';

export interface SchoolScalarText {
  readonly tex: string;
  readonly symbolUses: readonly string[];
  /** Includes additive expressions nested inside roots and factors. */
  readonly maxSummands: number;
  readonly physicalRows: 1;
}
export interface SchoolNumericEquality {
  readonly id: string;
  readonly symbol: string;
  readonly uses: readonly string[];
  readonly tex: string;
  readonly profile: { readonly physicalRows: 1; readonly maxSummands: number };
}
export interface SchoolScalarAnswer {
  readonly root: EvidenceRef;
  readonly rootCompletion: string;
  readonly tex: string;
  readonly symbolUses: readonly string[];
}

/** School provenance for the existing shared numeric answer-definition DTO. */
export interface SchoolAnswerDefinitionEvidence {
  readonly root: EvidenceRef;
  readonly rootCompletion: string;
  readonly symbolUses: readonly string[];
  readonly rows: readonly {
    readonly rowId: string;
    readonly node: string;
    readonly owner: string;
    readonly symbol: string;
    readonly uses: readonly string[];
    readonly displayValueKey: string;
    readonly profile: { readonly physicalRows: 1; readonly maxSummands: number };
  }[];
  readonly unscaledAnswerTex: string;
  readonly definitionsKey: string;
}
