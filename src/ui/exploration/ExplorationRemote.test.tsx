import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { schoolView } from '../../app/explorationSchoolProof.testSupport';
import { ExplorationRemote } from './ExplorationRemote';
import { explorationNowText } from './presentation';

afterEach(() => setAppLocale('ru'));

function remote(view: ReturnType<typeof schoolView> | null): string {
  return renderToStaticMarkup(<ExplorationRemote view={view} onExpand={vi.fn()} onClose={vi.fn()} expandRef={{ current: null }} />);
}

it('says what the class is doing now beside the way back to the exploration', () => {
  setAppLocale('en');
  const view = schoolView();
  expect(explorationNowText(view)).toBe('Prove Area of triangle ABC');
  expect(remote(view)).toContain('Now: Prove Area of triangle ABC');
  expect(remote(view)).toContain('Expand exploration');
  const calculating = {
    ...view,
    openGoals: [{ ...view.openGoals[0], presentation: { title: 'Area of triangle ABC', operation: 'calculate' as const } }],
  };
  expect(remote(calculating)).toContain('Now: Find Area of triangle ABC');
  const done = { ...view, status: 'complete' as const, openGoals: [], activeGoal: undefined };
  expect(remote(done)).toContain('Now: Solution found');
  expect(remote(null)).not.toContain('Now:');
});

it('names the verb in Russian', () => {
  setAppLocale('ru');
  expect(remote(schoolView())).toContain('Сейчас: Доказать');
});
