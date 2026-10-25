/** Shared drivers for the generic school-proof exploration tests: library requests and walks through a session. */
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { adoptSchoolProofs, createSolutionExploration, schoolProofSearchJob } from './index';
import { searchStateOf, searchWave } from './schoolProofSearch';
import type { SchoolProofExplorationLanguage } from './schoolProofLanguage';
import type { ExplorationRequest, ExplorationResult, ExplorationView, SolutionExploration } from './types';

export type SchoolView = ExplorationView<SchoolProofExplorationLanguage>;
export type SchoolSession = SolutionExploration<SchoolProofExplorationLanguage>;

export function libraryRequest(taskId: string): ExplorationRequest {
  const task = LIBRARY.find((entry) => entry.id === taskId);
  if (!task) throw Error(`Unknown library task ${taskId}`);
  return { kind: task.kind, input: { ...libraryInput(task).input, method: 'synthetic' }, constraints: { method: 'synthetic' } };
}
export function expectOk<T>(result: ExplorationResult<T>): T {
  if (!result.ok) throw Error(`Exploration command refused: ${result.reason}`);
  return result.value;
}
/** A ready session whose acquisition has finished. */
export function openSession(request: ExplorationRequest): { readonly session: SchoolSession; readonly view: SchoolView } {
  const admitted = createSolutionExploration(request);
  if (admitted.status !== 'ready') throw Error(`Not admitted: ${admitted.reason}`);
  let view = expectOk(admitted.session.view());
  for (let i = 0; i < 8 && view.status === 'pending'; i++) view = expectOk(admitted.session.advance(1));
  return { session: admitted.session, view };
}
/** A ready session after one search wave from the root, whose found proofs were transferred as plain data and adopted. */
export function openSearchedSession(request: ExplorationRequest): { readonly session: SchoolSession; readonly view: SchoolView } {
  const { session, view } = openSession(request);
  const job = expectOk(schoolProofSearchJob(session, view.state));
  const wave = searchWave(request, job, searchStateOf(job), 1);
  expectOk(adoptSchoolProofs(session, view.state, structuredClone([...wave.found])));
  return { session, view: expectOk(session.view()) };
}
/** Follows the first offered choice until the root is proven; every intermediate view is reported. */
export function walkToCompletion(
  session: SchoolSession,
  view: SchoolView,
  pick: (view: SchoolView) => number = () => 0,
  seen: (view: SchoolView) => void = () => undefined,
): SchoolView {
  let current = view;
  for (let steps = 0; current.status !== 'complete' && steps < 120; steps++) {
    seen(current);
    const choice = current.choices[pick(current)] ?? current.choices[0];
    if (!choice) throw Error(`Stuck: ${current.status}, ${current.openGoals.map((goal) => goal.status).join()}`);
    current = expectOk(session.choose(current.state, choice.ref));
  }
  seen(current);
  return current;
}
