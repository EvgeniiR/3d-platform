import type { MeasureScale } from '../math/dimension';
import type { Scene } from '../model/types';
import type { TaskKind } from '../solve/types';
import type { StatementState } from './document';

/** One undoable mathematical state. Presentation-only state never enters undo. */
export interface DraftSnapshot {
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  statement: StatementState;
  scale: MeasureScale;
  figureEdited: boolean;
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
  history: DraftHistory;
}

export const DRAFT_HISTORY_LIMIT = 30;

