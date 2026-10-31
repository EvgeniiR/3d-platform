/**
 * Textbook routes of the task book as reference data for the optimality gate (`optimality.ts`): per entry the ideas, the tool
 * names and the number of board steps of each standard solution. They were drafted by an agent from the task statements,
 * blind to solver output, and no teacher has reviewed them (the provenance of `TEACHER_REFERENCES`). The tool names are the
 * routes' vocabulary; `claim/toolClasses.ts` maps the solver's general-purpose rules onto it.
 */
import routesJson from './textbook-routes.json';

export interface TextbookRoute {
  readonly idea: string;
  readonly tools: readonly string[];
  readonly boardSteps: number;
}
export interface TextbookEntry {
  readonly task: string;
  /** False for round bodies and constructions that the geometric method refuses by design. */
  readonly inScope: boolean;
  readonly answer: string;
  readonly routes: readonly TextbookRoute[];
}
export const TEXTBOOK_PROVENANCE = routesJson.provenance as {
  readonly status: 'agent-drafted/unreviewed';
  readonly basis: 'task-definitions';
  readonly date: string;
};
export const TEXTBOOK_ROUTES: readonly TextbookEntry[] = routesJson.entries;
const byTask = new Map(TEXTBOOK_ROUTES.map((entry) => [entry.task, entry]));
export const textbookEntry = (task: string): TextbookEntry | undefined => byTask.get(task);
