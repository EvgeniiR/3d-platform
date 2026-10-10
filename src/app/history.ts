import type { MeasureScale } from '../math/dimension';
import type { Scene } from '../model/types';
import type { SlotValue, TaskKind } from '../solve/types';
import type { ClassVariantsSet, StatementState, StoredStatementState } from './document';

/** One undoable mathematical state. Presentation-only state never enters undo. */
export interface DraftSnapshot {
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, SlotValue>;
  statement: StatementState;
  scale: MeasureScale;
  figureEdited: boolean;
  /**
   * The stored set of problem variants as it stood (`null`: none). Absent in a history record written before the
   * field existed, which undo reads as «leave the set as it is».
   */
  classVariants?: ClassVariantsSet | null;
}

export interface DraftHistory {
  past: DraftSnapshot[];
  future: DraftSnapshot[];
}

/** Local-only companion to the current draft; it is never embedded in a document. */
export interface DraftHistoryRecord {
  version: 1;
  documentId: string;
  revision: number;
  history: {
    past: (Omit<DraftSnapshot, 'statement'> & { statement: StoredStatementState })[];
    future: (Omit<DraftSnapshot, 'statement'> & { statement: StoredStatementState })[];
  };
  /**
   * Only presentation had changed since the document was created, as of `revision`
   * (`AppState.pristineRevision`). Absent in records written before it existed, which is
   * read as «unknown» and so as work.
   */
  pristine?: boolean;
}

export const DRAFT_HISTORY_LIMIT = 30;
