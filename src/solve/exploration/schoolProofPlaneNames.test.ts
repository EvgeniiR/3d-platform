import { describe, expect, it } from 'vitest';
import { libraryRequest, openSearchedSession, walkToCompletion, type SchoolView } from './schoolProofExploration.testSupport';

/** Tasks that give the cutting plane by parallelism: its record in a proof has a definition, not a triple of points. */
const PARALLEL_PLANE_TASKS = [
  'supplement1-cube-plane-c1m-bd1',
  'supplement1-box-plane-cm-b1d',
  'supplement1-prism-plane-bm-parallel-nk',
  'supplement1-pyramid-parallel-ak-bk',
] as const;

const PLANELESS = /данной плоскост|данных плоскост|двух плоскост|двумя плоскост/;

/** Every title a view shows: open goals, committed goals and the offered choices. */
function titlesOf(view: SchoolView): string[] {
  const titles: string[] = [];
  for (const goal of view.openGoals) {
    titles.push(goal.presentation?.title ?? '');
    if (goal.committedPresentation) titles.push(goal.committedPresentation.title);
  }
  for (const choice of view.choices) titles.push(choice.presentation?.title ?? '');
  return titles.filter(Boolean);
}

describe('planes given by parallelism in generic titles', () => {
  it.each(PARALLEL_PLANE_TASKS)('%s names the plane wherever a title is about it', (id) => {
    const planeless: string[] = [];
    // The first and the last choice of every view reach different goals of the proof.
    for (const pick of [() => 0, (seen: SchoolView) => seen.choices.length - 1]) {
      const { session, view } = openSearchedSession(libraryRequest(id), 16);
      walkToCompletion(session, view, pick, (seen) => {
        for (const title of titlesOf(seen)) {
          if (PLANELESS.test(title)) planeless.push(title);
        }
      });
    }
    expect(planeless).toEqual([]);
  });
});
