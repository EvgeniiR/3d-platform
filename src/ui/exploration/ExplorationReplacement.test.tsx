// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { idleExploration, type ExplorationSnapshot } from '../../app/explorationService';
import {
  areaGoal,
  handle,
  heronAction,
  lengthAction,
  lengthGoal,
  schoolChoice,
  schoolView,
  type SchoolView,
} from '../../app/explorationSchoolProof.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { v3int } from '../../math/vec3';
import type { ExplorationHistoryEvent } from '../../solve/exploration/types';
import type { SchoolProofExplorationLanguage } from '../../solve/exploration/schoolProofLanguage';
import { ExplorationCard } from './ExplorationCard';
import { explorationCues, explorationNotebookSteps, explorationPresentationReady, explorationStepNumber } from './presentation';

let container: HTMLDivElement, root: Root;
const onResumeSearch = vi.fn();
const onFocus = vi.fn(),
  onChoose = vi.fn(),
  onBacktrack = vi.fn();
const goal = handle('goal', 'height');

function replacementView(): SchoolView {
  const choice = {
    ...schoolChoice('replacement', 'height', lengthAction),
    kind: 'replace-method' as const,
    presentation: { title: 'Height from the three perpendiculars theorem', operation: 'calculate' as const },
    requiresKnown: [true],
  };
  return {
    ...schoolView({ status: 'complete', choices: [choice] }),
    activeGoal: goal,
    openGoals: [],
    outline: {
      root: goal,
      nodes: [
        { goal, quantity: lengthGoal, presentation: { title: 'Height CH' }, status: 'proved', children: [], replaceable: true, step: 0 },
      ],
    },
  };
}

function event(id: string, title: string): Extract<ExplorationHistoryEvent<SchoolProofExplorationLanguage>, { kind: 'perform' }> {
  return {
    state: handle('state', id),
    kind: 'perform',
    target: lengthGoal,
    action: lengthAction,
    automatic: false,
    presentation: { title },
    targetPresentation: { title: 'Height CH' },
    explanation: { note: `${title} note`, premises: ['AB=2'], lines: ['CH=2'] },
  };
}

async function render(view: SchoolView, busy = false, search: ExplorationSnapshot['search'] = 'idle') {
  await act(async () =>
    root.render(
      <ExplorationCard
        snapshot={{ ...idleExploration(), status: 'supported', key: 'fixture', view, busy, search }}
        onCollapse={vi.fn()}
        onClose={vi.fn()}
        onFocus={onFocus}
        onChoose={onChoose}
        onForced={vi.fn()}
        onStepBack={vi.fn()}
        onBacktrack={onBacktrack}
        onComplete={vi.fn()}
        onCancel={vi.fn()}
        onRetry={vi.fn()}
        onPresent={vi.fn()}
        onResume={vi.fn()}
        onResumeSearch={onResumeSearch}
      />,
    ),
  );
}
const button = (label: string) => [...container.querySelectorAll('button')].find((button) => button.textContent === label);
beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  setAppLocale('en');
  onFocus.mockClear();
  onChoose.mockClear();
  onBacktrack.mockClear();
  onResumeSearch.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  setAppLocale('ru');
});

it('offers atomic replacement of a completed proof and cancels through the existing focus command', async () => {
  await render(replacementView());
  expect(container.querySelector('.exploration__end')).toBeNull();
  expect(container.textContent).toContain('Completed later steps will be checked again');
  const replace = container.querySelector<HTMLButtonElement>('.exploration__way-body .btn--primary');
  expect(replace?.textContent).toBe('Replace this proof');
  await act(async () => replace?.click());
  expect(onChoose).toHaveBeenCalledWith('replacement', undefined);
  await act(async () => button('Keep the current proof')?.click());
  expect(onFocus).toHaveBeenCalledWith('');
  expect(onBacktrack).not.toHaveBeenCalled();
  await render(replacementView(), true);
  expect(container.querySelector<HTMLButtonElement>('.exploration__way-body .btn--primary')?.disabled).toBe(true);
});

it.each(['ru', 'en'] as const)('exposes the proved-node replacement without expanding a row in %s', async (locale) => {
  setAppLocale(locale);
  const view = replacementView();
  await render({ ...view, choices: [], activeGoal: undefined });
  await act(async () => button(locale === 'ru' ? 'Схема' : 'Map')?.click());
  const replace = button(locale === 'ru' ? 'Заменить доказательство' : 'Replace this proof');
  expect(replace).toBeDefined();
  await act(async () => replace?.click());
  expect(onFocus).toHaveBeenCalledWith('height');
  expect(onBacktrack).not.toHaveBeenCalled();
});

it.each(['ru', 'en'] as const)('keeps downstream order and distinguishes unused work from previous proofs in %s', async (locale) => {
  setAppLocale(locale);
  const old = {
    ...event('old', 'Earlier height proof'),
    explanation: { ...event('old', '').explanation, drawing: { points: [{ id: 'Old', name: 'Old', position: v3int(0, 0, 0) }] } },
  };
  const other = event('other', 'An independent calculation');
  const area = {
    ...event('area', 'Area from the checked height'),
    target: areaGoal,
    action: heronAction,
    targetPresentation: { title: 'Area ABC' },
  };
  const replacement = {
    ...event('new', 'New height proof'),
    kind: 'replace' as const,
    replaces: 0,
    retained: [2],
    worksheet: [1],
    explanation: { ...event('new', '').explanation, drawing: { points: [{ id: 'H', name: 'H', position: v3int(1, 0, 0) }] } },
  };
  const view = {
    ...replacementView(),
    choices: [],
    activeGoal: undefined,
    history: [old, other, area, replacement],
    worksheet: [1],
    superseded: [0],
    proofOrder: [3, 2],
  };
  expect(explorationNotebookSteps(view).proof.map(({ index }) => index)).toEqual([3, 2]);
  expect(explorationStepNumber(view, 3)).toBe(1);
  expect(explorationStepNumber(view, 2)).toBe(2);
  expect(explorationStepNumber(view, 0)).toBeUndefined();
  expect(explorationStepNumber(view, 1)).toBeUndefined();
  await render(view);
  expect(
    [...container.querySelectorAll('.exploration__notebook > .exploration__steps > li')].map((step) => step.getAttribute('data-history')),
  ).toEqual(['3', '2']);
  expect(container.querySelector('[data-worksheet="true"]')?.textContent).toContain('An independent calculation');
  expect(container.querySelector('[data-superseded="true"]')?.textContent).toContain('Earlier height proof');
  expect(container.textContent).toContain(locale === 'ru' ? 'Другие проверенные шаги' : 'Other checked steps');
  expect(container.textContent).toContain(locale === 'ru' ? 'Предыдущие доказательства' : 'Previous proofs');
  const cues = explorationCues(view, []);
  expect(cues.some((cue) => cue.kind === 'point' && cue.label === 'H')).toBe(true);
  expect(cues.some((cue) => cue.kind === 'point' && cue.label === 'Old')).toBe(false);
});

it('uses checked proof order when the replacement requires a construction performed later than the old proof', async () => {
  const old = event('old-height', 'Earlier height proof');
  const constructed = {
    ...event('later-construction', 'Construct H'),
    explanation: {
      note: 'Construct the required foot.',
      premises: [],
      lines: ['H=AB\\cap CD'],
      drawing: { points: [{ id: 'H', name: 'H', position: v3int(1, 0, 0) }] },
    },
  };
  const area = { ...event('later-area', 'Area using CH'), target: areaGoal, action: heronAction };
  const replacement = {
    ...event('new-height', 'Height using constructed H'),
    kind: 'replace' as const,
    replaces: 0,
    retained: [1, 2],
    worksheet: [],
    explanation: { note: 'Use the constructed foot H.', premises: ['H\\in AB'], lines: ['CH=2'] },
  };
  const view = {
    ...replacementView(),
    choices: [],
    activeGoal: undefined,
    history: [old, constructed, area, replacement],
    superseded: [0],
    worksheet: [],
    proofOrder: [1, 3, 2],
  };
  expect(explorationPresentationReady({ ...view, proofOrder: undefined })).toBe(false);
  expect(explorationPresentationReady({ ...view, proofOrder: [3, 2] })).toBe(false);
  await render(view);
  const current = [...container.querySelectorAll('.exploration__notebook > .exploration__steps > li')];
  expect(current.map((step) => step.getAttribute('data-history'))).toEqual(['1', '3', '2']);
  expect(current[0].textContent).toContain('Construct H');
  expect(current[1].textContent).toContain('Height using constructed H');
  expect(explorationStepNumber(view, 1)).toBe(1);
  expect(explorationStepNumber(view, 3)).toBe(2);
});

it('keeps an empty replacement search visible through preparing, running, stopped and exhausted states', async () => {
  const view = { ...replacementView(), choices: [] };
  for (const search of ['idle', 'running', 'stopped', 'exhausted'] as const) {
    await render(view, false, search);
    expect(container.querySelector('.exploration__end')).toBeNull();
    expect(button('Keep the current proof')?.disabled).toBe(false);
    expect(container.querySelector('.exploration__move h3')?.textContent).toBe('Height CH');
    if (search === 'idle') expect(container.textContent).toContain('Preparing ways');
    if (search === 'running') expect(container.textContent).toContain('Extended research');
    if (search === 'stopped') {
      await act(async () => button('Search further')?.click());
      expect(onResumeSearch).toHaveBeenCalledOnce();
    }
    if (search === 'exhausted') expect(container.textContent).toContain('No alternative proof has been found yet.');
  }
});
