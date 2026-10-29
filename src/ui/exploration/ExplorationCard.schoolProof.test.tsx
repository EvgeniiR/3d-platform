// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { v3int } from '../../math/vec3';
import { idleExploration, type ExplorationSnapshot } from '../../app/explorationService';
import { areaGoal, handle, heronAction, schoolChoice, schoolView, type SchoolView } from '../../app/explorationSchoolProof.testSupport';
import type { SchoolProofExplorationLanguage } from '../../solve/exploration/schoolProofLanguage';
import type { Pt } from '../../solve/types';
import { ExplorationCard } from './ExplorationCard';
import { explorationCues, explorationPresentationReady, explorationStepCues } from './presentation';

type Snapshot = ExplorationSnapshot<SchoolProofExplorationLanguage>;
let container: HTMLDivElement;
let root: Root;
const onStopSearch = vi.fn();
const onResumeSearch = vi.fn();
const onChoose = vi.fn();
const onForced = vi.fn();
const onStepBack = vi.fn();
const onPreview = vi.fn();
const onPresent = vi.fn();
const onBacktrack = vi.fn();

function snapshot(view: SchoolView, patch: Partial<Snapshot> = {}): Snapshot {
  return { ...idleExploration<SchoolProofExplorationLanguage>(), key: 'source', status: 'supported', view, ...patch };
}
async function render(value: Snapshot): Promise<void> {
  await act(async () =>
    root.render(
      <ExplorationCard<SchoolProofExplorationLanguage>
        snapshot={value}
        onCollapse={vi.fn()}
        onClose={vi.fn()}
        onFocus={vi.fn()}
        onChoose={onChoose}
        onForced={onForced}
        onStepBack={onStepBack}
        onPreview={onPreview}
        onBacktrack={onBacktrack}
        onComplete={vi.fn()}
        onStopSearch={onStopSearch}
        onResumeSearch={onResumeSearch}
        onCancel={vi.fn()}
        onRetry={vi.fn()}
        onPresent={onPresent}
        onResume={vi.fn()}
      />,
    ),
  );
}
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === label);

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  setAppLocale('en');
  onStopSearch.mockClear();
  onResumeSearch.mockClear();
  for (const mock of [onChoose, onForced, onStepBack, onPreview, onPresent, onBacktrack]) mock.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  setAppLocale('ru');
});

const performed = (id: string, target = areaGoal) => ({
  state: handle('state', id),
  kind: 'perform' as const,
  target,
  action: heronAction,
  automatic: false,
  presentation: { title: 'Heron formula for triangle ABC', operation: 'calculate' as const },
  targetPresentation: { title: 'Length of AB' },
  explanation: { note: 'Heron', premises: [], lines: ['x=1'] },
});

it('renders goals, ways and requirements from the issued presentation and shows no value', async () => {
  const view = schoolView();
  expect(explorationPresentationReady(view)).toBe(true);
  await render(snapshot(view));
  const text = container.textContent ?? '';
  expect(text).toContain('Prove');
  expect(text).toContain('Area of triangle ABC');
  expect(text).toContain('Heron formula for triangle ABC');
  expect(text).toContain('Length of AB');
  expect(text).not.toContain('Could not continue exploring');
  expect(text).not.toContain('school-step');
  expect(text).not.toContain('area.heron');
  expect(text).not.toContain('triangle-area-sq');
  // No computed quantity appears for an open goal or an unperformed choice.
  expect(text).not.toMatch(/=|\\sqrt|\d{2,}/);
});

it('blocks a generic view whose goals or choices carry no readable title', async () => {
  const view = schoolView();
  const untitled: SchoolView = { ...view, openGoals: [{ ...view.openGoals[0], presentation: undefined }] };
  expect(explorationPresentationReady(untitled)).toBe(false);
  await render(snapshot(untitled));
  expect(container.textContent).toContain('Could not continue exploring');
  expect(container.textContent).not.toContain('Extended research');
});

it('shows one panel with the verb of the goal, its title and what it serves', async () => {
  await render(snapshot(schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] })));
  expect(container.querySelectorAll('.exploration__move')).toHaveLength(1);
  expect(container.querySelector('.exploration__eyebrow')?.textContent).toBe('Prove');
  expect(container.querySelector('.exploration__move h3')?.textContent).toBe('Area of triangle ABC');
  expect(container.textContent).toContain('How to prove it?');
  const calculating: SchoolView = {
    ...schoolView(),
    openGoals: [{ ...schoolView().openGoals[0], presentation: { title: 'Area of triangle ABC', operation: 'calculate' } }],
  };
  await render(snapshot(calculating));
  expect(container.querySelector('.exploration__eyebrow')?.textContent).toBe('Find');
});

it('lets a fork be previewed by a tap and commits only from the opened way', async () => {
  const view = schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] });
  await render(snapshot(view));
  // No primary button refers to a way that is not open.
  expect(container.querySelector('.exploration__move .btn--primary')).toBeNull();
  expect(container.querySelector('.exploration__footer .btn--primary')).toBeNull();
  const heads = [...container.querySelectorAll<HTMLButtonElement>('.exploration__way-head')];
  expect(heads).toHaveLength(2);
  await act(async () => heads[1].click());
  expect(onPreview).toHaveBeenLastCalledWith('way-b');
  expect(heads[1].getAttribute('aria-expanded')).toBe('true');
  expect(heads[0].getAttribute('aria-expanded')).toBe('false');
  expect(container.querySelectorAll('.exploration__move .btn--primary')).toHaveLength(1);
  await act(async () => button('Use this way')?.click());
  expect(onChoose).toHaveBeenCalledWith(view.choices[1].ref.id, undefined);
  await act(async () => heads[1].click());
  expect(onPreview).toHaveBeenLastCalledWith(null);
});

it('opens the only way at once and writes its step in the same press when everything it needs is known', async () => {
  const ready = {
    ...schoolChoice('a'),
    requiresKnown: [true],
    presentation: { title: 'Heron formula for triangle ABC', operation: 'calculate' as const },
  };
  const view = schoolView({ choices: [ready] });
  await render(snapshot(view));
  expect(container.querySelector('.exploration__way-head')?.getAttribute('aria-expanded')).toBe('true');
  await act(async () => button('Calculate it this way')?.click());
  expect(onChoose).toHaveBeenCalledWith(view.choices[0].ref.id, { through: 'perform' });
});

it('builds a construction with one press and no tile to choose from', async () => {
  const construct = {
    ...schoolChoice('a'),
    requires: [],
    requiresPresentation: [],
    requiresKnown: [],
    presentation: { title: 'Construct point O on AC', operation: 'construct' as const },
  };
  const view = schoolView({ choices: [construct] });
  const goal = { ...view.openGoals[0], presentation: { title: 'Construct point O on AC', operation: 'construct' as const } };
  await render(snapshot({ ...view, openGoals: [goal] }));
  expect(container.querySelector('.exploration__eyebrow')?.textContent).toBe('Construction');
  expect(container.querySelector('.exploration__way')).toBeNull();
  await act(async () => button('Construct')?.click());
  expect(onChoose).toHaveBeenCalledWith(view.choices[0].ref.id, { through: 'perform' });
});

it('offers a ready conclusion as one press that names what is known', async () => {
  const base = schoolView();
  const perform = {
    ...schoolChoice('p'),
    kind: 'perform' as const,
    requiresKnown: [true],
    presentation: { title: 'Heron formula for triangle ABC', operation: 'calculate' as const },
  };
  const goal = { ...base.openGoals[0], status: 'ready' as const, committed: heronAction, committedPresentation: { title: 'by Heron' } };
  await render(snapshot({ ...base, openGoals: [goal], choices: [perform] }));
  expect(container.querySelector('.exploration__eyebrow')?.textContent).toBe('Ready to calculate');
  expect(container.textContent).toContain('Known: Length of AB');
  expect(container.textContent).toContain('by Heron');
  await act(async () => button('Calculate')?.click());
  expect(onChoose).toHaveBeenCalledWith(perform.ref.id);
});

it('marks a way the search added as new and announces it politely', async () => {
  const view = schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] });
  await render(snapshot(view, { search: 'running', searchFound: 1, searchNew: ['way-b'] }));
  expect(container.querySelectorAll('.exploration__new')).toHaveLength(1);
  expect(container.querySelector('.exploration__new')?.textContent).toBe('new');
  const live = container.querySelector('[role="status"].sr-only');
  expect(live?.getAttribute('aria-live')).toBe('polite');
  expect(live?.textContent).toBe('Another way found: Heron formula for triangle ABC');
  await render(snapshot(view, { search: 'running' }));
  expect(container.querySelector('.exploration__new')).toBeNull();
});

it('warns at the root that the search may still add ways while only one is known', async () => {
  await render(snapshot(schoolView(), { search: 'running' }));
  expect(container.textContent).toContain('The search is still running — other ways may appear');
  await render(snapshot(schoolView(), { search: 'exhausted' }));
  expect(container.textContent).not.toContain('The search is still running');
});

it('shows no search status and no search buttons for a path that needs no search', async () => {
  await render(snapshot(schoolView()));
  expect(container.querySelector('.exploration__search')).toBeNull();
  expect(container.textContent).not.toContain('Search further');
});

it('shows the count and a stop button while the search runs, beside the ways already found', async () => {
  await render(snapshot(schoolView(), { search: 'running', searchFound: 2 }));
  const line = container.querySelector('.exploration__search');
  expect(line?.textContent).toContain('Extended research… found 2');
  expect(container.textContent).toContain('Heron formula for triangle ABC');
  const stop = button('Stop');
  expect(stop?.disabled).toBe(false);
  await act(async () => stop?.click());
  expect(onStopSearch).toHaveBeenCalledOnce();
});

it('draws the search controls as outlined secondary buttons, not as plain text', async () => {
  await render(snapshot(schoolView(), { search: 'running' }));
  expect(button('Stop')?.classList.contains('btn--ghost')).toBe(false);
  await render(snapshot(schoolView(), { search: 'stopped' }));
  expect(button('Search further')?.classList.contains('btn--ghost')).toBe(false);
  await render(snapshot(schoolView({ choices: [] }), { restoring: true, search: 'running' }));
  expect(button('Stop checking')?.classList.contains('btn--ghost')).toBe(false);
});

it('offers to go on with a stopped search without hiding the shown ways', async () => {
  await render(snapshot(schoolView(), { search: 'stopped' }));
  expect(container.querySelector('.exploration__search')?.textContent).toContain('Search stopped');
  expect(container.textContent).toContain('Heron formula for triangle ABC');
  await act(async () => button('Search further')?.click());
  expect(onResumeSearch).toHaveBeenCalledOnce();
  expect(button('Stop')).toBeUndefined();
});

it('distinguishes resumable research from terminal resource and enumeration stops', async () => {
  await render(snapshot(schoolView(), { search: 'stopped', searchStop: 'not-started' }));
  expect(container.textContent).toContain('“Search further” starts extended research. You can stop and resume it.');
  expect(button('Search further')).toBeDefined();
  for (const stop of ['ceiling', 'generator-limit', 'error'] as const) {
    await render(snapshot(schoolView(), { search: 'stopped', searchStop: stop }));
    expect(container.textContent).not.toContain('Search finished');
    expect(button('Search further')).toBeUndefined();
    if (stop !== 'error') expect(container.textContent).toContain('This search cannot resume');
    expect(container.textContent).toContain('Heron formula for triangle ABC');
  }
});

it('says what the search showed when it ends, and never that a way is impossible', async () => {
  await render(snapshot(schoolView(), { search: 'exhausted' }));
  let text = container.textContent ?? '';
  expect(text).toContain('Search finished: no new ways. This does not mean there are none.');
  expect(text).not.toMatch(/impossible|no solution/i);
  expect(button('Stop')).toBeUndefined();
  expect(button('Search further')).toBeUndefined();
  await render(snapshot(schoolView(), { search: 'exhausted', searchFound: 1, searchOutcome: 'found' }));
  expect(container.textContent).toContain('Search finished: 1 more way found');
  await render(snapshot(schoolView(), { search: 'exhausted', searchFound: 3, searchOutcome: 'found' }));
  text = container.textContent ?? '';
  expect(text).toContain('Search finished: 3 more ways found');
  expect(text).not.toContain('no new ways');
});

it('states that a goal without a way is still being searched, was stopped, or was not found', async () => {
  const empty = schoolView({ choices: [] });
  await render(snapshot(empty, { search: 'running' }));
  expect(container.textContent).toContain('This goal has no ready way yet. The search is still going.');
  await render(snapshot(empty, { search: 'stopped' }));
  expect(container.textContent).toContain('No way has been found for this goal yet. The search is stopped.');
  await render(snapshot(empty, { search: 'exhausted' }));
  const text = container.textContent ?? '';
  expect(text).toContain('The search found no way for this goal. This does not mean there is none.');
  expect(text).not.toMatch(/impossible/i);
});

it('does not show the search for goals that wait on premises, other languages, or a view still being prepared', async () => {
  const view = schoolView();
  const waiting: SchoolView = { ...view, openGoals: [{ ...view.openGoals[0], status: 'waiting-premises' }], choices: [] };
  await render(snapshot(waiting, { search: 'running' }));
  expect(container.textContent).not.toContain('This goal has no ready way yet');
  await render(snapshot({ ...view, status: 'pending' }, { search: 'running' }));
  expect(container.querySelector('.exploration__search')).toBeNull();
  const foreign = { ...view, binding: { ...view.binding, profile: 'native-section-area-exploration-v1' } } as unknown as SchoolView;
  await render(snapshot(foreign, { search: 'running' }));
  expect(container.querySelector('.exploration__search')).toBeNull();
});

it('says what is being prepared, with a way to stop, and while a saved path is restored', async () => {
  await render(snapshot(schoolView({ choices: [] }), { status: 'checking', busy: true, view: null }));
  expect(container.textContent).toContain('Preparing ways to solve… Hard problems take up to 15 seconds');
  expect(button('Stop checking')).toBeDefined();
  await render(snapshot(schoolView({ choices: [] }), { restoring: true, search: 'running' }));
  expect(container.textContent).toContain('Checking the saved path…');
  expect(button('Stop checking')).toBeDefined();
});

it('steps back, moves on and finishes from the footer, each only when it can act', async () => {
  const fork = schoolView({ choices: [schoolChoice('a'), schoolChoice('b')] });
  await render(snapshot(fork));
  expect(button('‹ Step back')).toBeUndefined();
  expect(button('On to the next choice')?.disabled).toBe(true);
  expect(button('Finish the solution')).toBeUndefined();
  const single = { ...schoolView(), history: [performed('s1')] };
  await render(snapshot(single));
  expect(button('On to the next choice')?.disabled).toBe(false);
  await act(async () => button('On to the next choice')?.click());
  expect(onForced).toHaveBeenCalledOnce();
  await act(async () => button('‹ Step back')?.click());
  expect(onStepBack).toHaveBeenCalledOnce();
  expect(button('Finish the solution')).toBeDefined();
  await render(snapshot(single, { busy: true }));
  expect(button('‹ Step back')?.disabled).toBe(true);
  expect(button('On to the next choice')?.disabled).toBe(true);
});

it('writes the performed steps down in order, the newest open and the earlier ones folded', async () => {
  const view = { ...schoolView(), history: [performed('s1'), performed('s2')] };
  await render(snapshot(view));
  const steps = [...container.querySelectorAll<HTMLElement>('.exploration__steps > li')];
  expect(steps.map((step) => step.dataset.step)).toEqual(['1', '2']);
  expect(steps.map((step) => step.querySelector('details')?.open)).toEqual([false, true]);
});

it('localizes the search labels in Russian', async () => {
  setAppLocale('ru');
  await render(snapshot(schoolView(), { search: 'running', searchFound: 1 }));
  expect(container.textContent).toContain('Длительный поиск способов… найдено 1');
  expect(button('Остановить')).toBeDefined();
  await render(snapshot(schoolView(), { search: 'stopped' }));
  expect(container.textContent).toContain('Поиск остановлен');
  expect(button('Искать дальше')).toBeDefined();
  await render(snapshot(schoolView(), { search: 'exhausted', searchFound: 2, searchOutcome: 'found' }));
  expect(container.textContent).toContain('Поиск закончен: найдено ещё 2 способа');
  await render(snapshot(schoolView(), { search: 'exhausted', searchFound: 5, searchOutcome: 'found' }));
  expect(container.textContent).toContain('найдено ещё 5 способов');
  await render(snapshot(schoolView(), { search: 'exhausted', searchFound: 1, searchOutcome: 'found' }));
  expect(container.textContent).toContain('найден ещё 1 способ');
});

it('draws only the latest performed step from its presentation ids and never an unperformed choice', () => {
  const view = schoolView();
  const points: Pt[] = [
    { id: 'A', name: 'A', position: v3int(0, 0, 0) },
    { id: 'B', name: 'B', position: v3int(1, 0, 0) },
    { id: 'C', name: 'C', position: v3int(0, 1, 0) },
  ];
  const performed = {
    state: handle('state', 'performed'),
    kind: 'perform' as const,
    target: areaGoal,
    action: heronAction,
    automatic: false,
    presentation: {
      title: 'Heron formula for triangle ABC',
      operation: 'calculate' as const,
      points: ['A'],
      segments: [['A', 'B']] as const,
      planes: [['A', 'B', 'C']] as const,
      polygons: [{ cycle: ['A', 'B', 'C'], role: 'result' as const }],
    },
    targetPresentation: { title: 'Area of triangle ABC' },
    explanation: { note: 'Heron', premises: [], lines: [] },
  };
  expect(explorationCues({ ...view, choices: [schoolChoice('c')] }, points)).toEqual([]);
  expect(explorationCues({ ...view, history: [{ ...performed, kind: 'choose-method' }] }, points)).toEqual([]);
  const cues = explorationCues({ ...view, history: [performed] }, points);
  expect(cues.map((cue) => cue.kind).sort()).toEqual(['plane', 'point', 'polygon', 'segment']);
  expect(cues.find((cue) => cue.kind === 'polygon')).toMatchObject({ color: 'result', filled: true });
  expect(cues.find((cue) => cue.kind === 'plane')).toMatchObject({ color: 'aux' });
});

const completionOf = (view: SchoolView) =>
  ({ binding: view.binding, solution: { answerTex: '\\frac{\\sqrt3}{2}' }, automatic: [] }) as never;

it('shows the answer at the end, with the choice to present it and the note that the walkthrough hides it', async () => {
  const done: SchoolView = {
    ...schoolView({ choices: [], status: 'complete' }),
    openGoals: [],
    activeGoal: undefined,
    history: [performed('s1')],
  };
  await render(snapshot(done));
  expect(container.querySelector('.exploration__eyebrow')?.textContent).toBe('Solution found');
  expect(container.textContent).toContain('Writing down the answer…');
  expect(button("Use as the lesson's solution")?.disabled).toBe(true);
  await render(snapshot(done, { completion: completionOf(done) }));
  const end = container.querySelector('.exploration__end');
  expect(end?.querySelector('h3')?.textContent).toBe('Answer');
  expect(end?.querySelector('annotation')?.textContent).toContain('sqrt3');
  expect(end?.textContent).toContain('the steps and the answer stay hidden until shown');
  expect(container.querySelector('.exploration__way')).toBeNull();
  expect(button('On to the next choice')).toBeUndefined();
  expect(button('Finish the solution')).toBeUndefined();
  await act(async () => button("Use as the lesson's solution")?.click());
  expect(onPresent).toHaveBeenCalledOnce();
});

it('asks before starting over and goes back to the root only when confirmed', async () => {
  const done: SchoolView = {
    ...schoolView({ choices: [], status: 'complete' }),
    openGoals: [],
    activeGoal: undefined,
    history: [performed('s1')],
  };
  await render(snapshot(done, { completion: completionOf(done), root: 'root' }));
  await act(async () => button('Start over')?.click());
  expect(container.textContent).toContain('The written steps will be lost.');
  expect(onBacktrack).not.toHaveBeenCalled();
  await act(async () => button('Keep as it is')?.click());
  expect(onBacktrack).not.toHaveBeenCalled();
  await act(async () => button('Start over')?.click());
  const confirm = [...document.querySelectorAll('button')].filter((candidate) => candidate.textContent === 'Start over').at(-1);
  await act(async () => confirm?.click());
  expect(onBacktrack).toHaveBeenCalledWith('root');
});

it('offers the written solution and the map as two views, the map still closed', async () => {
  await render(snapshot(schoolView()));
  const views = [...container.querySelectorAll<HTMLButtonElement>('.segmented__item')];
  expect(views.map((item) => item.textContent)).toEqual(['Written solution', 'Map']);
  expect(views.map((item) => item.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
});

describe('what the scene shows of the exploration', () => {
  const points: Pt[] = [
    { id: 'A', name: 'A', position: v3int(0, 0, 0) },
    { id: 'B', name: 'B', position: v3int(1, 0, 0) },
    { id: 'C', name: 'C', position: v3int(0, 1, 0) },
    { id: 'D', name: 'D', position: v3int(1, 1, 0) },
  ];
  const withGoal = (title: string, drawing: Record<string, unknown>) => {
    const view = schoolView();
    return { ...view, openGoals: [{ ...view.openGoals[0], presentation: { title, ...drawing } }] } as SchoolView;
  };

  it('highlights the objects of the current goal, polygons included, before any step is performed', () => {
    const view = withGoal('Area of ABCD', {
      points: ['A'],
      segments: [['A', 'B']],
      planes: [['A', 'B', 'C']],
      polygons: [{ cycle: ['A', 'B', 'D', 'C'], role: 'result' }],
    });
    const cues = explorationCues(view, points);
    expect(cues.map((cue) => cue.kind).sort()).toEqual(['plane', 'point', 'polygon', 'segment']);
    expect(cues.every((cue) => cue.color === 'focus')).toBe(true);
    expect(cues.find((cue) => cue.kind === 'polygon')).toMatchObject({
      filled: true,
      points: [points[0], points[1], points[3], points[2]].map((point) => point.position),
    });
    // A figure with a vertex the scene does not know is left out rather than guessed.
    expect(explorationCues(withGoal('Area', { polygons: [{ cycle: ['A', 'B', 'X'], role: 'result' }] }), points)).toEqual([]);
  });

  it('previews the requirements of the way that is open, in the premise colour, and nothing it would produce', () => {
    const view = schoolView({
      choices: [
        {
          ...schoolChoice('a'),
          requiresPresentation: [{ title: 'Length of AB', segments: [['A', 'B']] }],
          producesPresentation: [{ title: 'Area', points: ['C'] }],
        },
        { ...schoolChoice('b'), requiresPresentation: [{ title: 'Length of CD', segments: [['C', 'D']] }] },
      ],
    });
    expect(explorationCues(view, points)).toEqual([]);
    expect(explorationCues(view, points, 'way-gone')).toEqual([]);
    expect(explorationCues(view, points, 'way-a')).toEqual([
      { kind: 'segment', from: points[0].position, to: points[1].position, color: 'aux' },
    ]);
    expect(explorationCues(view, points, 'way-b')).toEqual([
      { kind: 'segment', from: points[2].position, to: points[3].position, color: 'aux' },
    ]);
  });

  it('draws the step just written above the goal and the preview, and keeps framing to that step alone', () => {
    const base = withGoal('Area', { points: ['D'] });
    const view: SchoolView = {
      ...base,
      choices: [{ ...schoolChoice('a'), requiresPresentation: [{ title: 'Length of AB', points: ['B'] }] }],
      history: [
        {
          state: handle('state', 'performed'),
          kind: 'perform',
          target: areaGoal,
          action: heronAction,
          automatic: false,
          presentation: { title: 'Heron', points: ['A'] },
          targetPresentation: { title: 'Area of triangle ABC' },
          explanation: { note: '', premises: [], lines: [] },
        },
      ],
    };
    expect(explorationCues(view, points, 'way-a').map((cue) => cue.color)).toEqual(['focus', 'aux', 'result']);
    expect(explorationStepCues(view, points).map((cue) => cue.color)).toEqual(['result']);
    expect(explorationStepCues({ ...view, history: [] }, points)).toEqual([]);
  });
});
