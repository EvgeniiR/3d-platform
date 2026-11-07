/** The union of every action the store accepts. */
import type { FigureAction } from './figure';
import type { ObjectAction } from './objects';
import type { ToolAction } from './tools';
import type { SectionAction } from './sections';
import type { MarkAction } from './marks';
import type { TeacherSolutionAction } from './teacherSolution';
import type { SketchAction } from './sketch';
import type { TaskAction } from './task';
import type { WalkthroughAction } from './walkthrough';
import type { PresentationAction } from './presentation';
import type { DocumentAction } from './document';
import type { HistoryAction } from './undo';
import type { ProgressAction } from './progress';

/** Every action the application dispatches: the union of what each module of the store owns. */
export type Action =
  | FigureAction
  | ObjectAction
  | ToolAction
  | SectionAction
  | MarkAction
  | TeacherSolutionAction
  | SketchAction
  | TaskAction
  | WalkthroughAction
  | PresentationAction
  | DocumentAction
  | ProgressAction
  | HistoryAction;

/** The actions the base reducer handles: everything except the history commands, which the transaction layer owns. */
export type BaseAction = Exclude<Action, HistoryAction>;
