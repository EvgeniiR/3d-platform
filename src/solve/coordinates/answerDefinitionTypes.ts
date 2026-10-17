/** Coordinate provenance for the numeric definition closure attached to an answer. */
import type { CoordinateFragmentProfile, CoordinateScalarSlot } from './presentationTypes';
import type { CoordinateRef } from './types';

export interface CoordinateAnswerDefinitionRowEvidence {
  readonly rowId: string;
  readonly symbol: string;
  readonly uses: readonly string[];
  readonly node: string;
  readonly slot: CoordinateScalarSlot;
  readonly slotKey: string;
  readonly valueKey: string;
  readonly profile: CoordinateFragmentProfile;
}

/** Display evidence only: these rows never become mathematical applications or premises. */
export interface CoordinateAnswerDefinitionEvidence {
  readonly root: CoordinateRef<'area'>;
  readonly rootCompletion: string;
  readonly symbolUses: readonly string[];
  readonly rows: readonly CoordinateAnswerDefinitionRowEvidence[];
  readonly unscaledAnswerTex: string;
  readonly definitionsKey: string;
}
