import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { v3int } from '../../math/vec3';
import { idleExploration, type ExplorationSnapshot } from '../../app/explorationService';
import {
  EXPLORATION_LIMITS,
  type ExplorationHandle,
  type ExplorationHistoryEvent,
  type ExplorationLanguage,
  type ExplorationView,
} from '../../solve/exploration/types';
import type { Pt } from '../../solve/types';
import { ExplorationCard } from './ExplorationCard';
import { explorationCues, explorationPresentationReady, explorationRequirements, explorationRequirementLine } from './presentation';

// This closed fixture tests presentation only. It is neither a native provider nor checked evidence.
interface PresentedLanguage extends ExplorationLanguage {
  readonly profile: 'renderer-fixture-v1';
  readonly actions: 'renderer-fixture-actions-v1';
  readonly goal: { readonly kind: 'renderer-goal'; readonly object: 'polygon' | 'incidence' };
  readonly action: { readonly kind: 'renderer-action' };
}
function handle<K extends ExplorationHandle<'state' | 'goal' | 'choice' | 'world'>['kind']>(kind: K, id: string): ExplorationHandle<K> {
  return { kind, id } as ExplorationHandle<K>;
}
function presentedView(): ExplorationView<PresentedLanguage> {
  const goal = handle('goal', 'private-goal');
  return {
    binding: {
      version: 'guided-solution-exploration-v1',
      session: 'private-session',
      epoch: 1,
      profile: 'renderer-fixture-v1',
      method: 'synthetic',
      locale: 'en',
    },
    revision: 1,
    state: handle('state', 'private-state'),
    status: 'ready',
    capabilities: {
      coverage: 'retained-verified-continuations',
      optimality: 'not-claimed',
      actions: 'renderer-fixture-actions-v1',
      supportedMethods: ['synthetic'],
      construction: 'unsupported',
      arbitraryTheorem: 'unsupported',
      generativeContinuation: 'unsupported',
      persistence: 'unsupported',
    },
    world: handle('world', 'private-world'),
    points: [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
      { id: 'C', name: 'C' },
      { id: 'D', name: 'D' },
    ],
    givens: [],
    proven: [],
    openGoals: [
      {
        ref: goal,
        quantity: { kind: 'renderer-goal', object: 'polygon' },
        presentation: { title: 'Area of polygon ABCD' },
        status: 'choose-method',
      },
    ],
    activeGoal: goal,
    history: [],
    choices: [
      {
        ref: handle('choice', 'private-choice'),
        targetGoal: goal,
        kind: 'choose-method',
        action: { kind: 'renderer-action' },
        presentation: { title: 'Divide the polygon into triangles' },
        requires: [{ kind: 'renderer-goal', object: 'incidence' }],
        requiresPresentation: [{ title: 'The side lies in the section plane' }],
        produces: [{ kind: 'renderer-goal', object: 'polygon' }],
        producesPresentation: [{ title: 'Area of polygon ABCD' }],
        way: 'divide-way',
        requiresKnown: [false],
      },
    ],
    continuation: { status: 'verified', witnesses: 1, stops: [] },
    accounting: { jobs: 1, states: 1, operations: 1, limits: EXPLORATION_LIMITS },
  };
}
function render(view: ExplorationView<PresentedLanguage>): string {
  const snapshot: ExplorationSnapshot<PresentedLanguage> = {
    ...idleExploration(),
    key: 'source',
    status: 'supported',
    view,
    completion: null,
  };
  return renderToStaticMarkup(
    <ExplorationCard<PresentedLanguage>
      snapshot={snapshot}
      onCollapse={vi.fn()}
      onClose={vi.fn()}
      onFocus={vi.fn()}
      onChoose={vi.fn()}
      onForced={vi.fn()}
      onStepBack={vi.fn()}
      onBacktrack={vi.fn()}
      onComplete={vi.fn()}
      onCancel={vi.fn()}
      onRetry={vi.fn()}
      onPresent={vi.fn()}
      onResume={vi.fn()}
    />,
  );
}
afterEach(() => setAppLocale('ru'));

it('uses issued goal, strategy and requirement titles without interpreting a provider language', () => {
  setAppLocale('en');
  const view = presentedView();
  expect(explorationPresentationReady(view)).toBe(true);
  const markup = render(view);
  expect(markup).toContain('Area of polygon ABCD');
  expect(markup).toContain('Divide the polygon into triangles');
  expect(markup).toContain('The side lies in the section plane');
  expect(markup).not.toContain('renderer-action');
  expect(markup).not.toContain('private-choice');
});

it('keeps checked actions available while explaining partial coverage in both languages', () => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const message =
      locale === 'ru'
        ? 'Доступны проверенные способы. Проверка других способов пока не завершена.'
        : 'Checked ways are available. Other ways have not been fully checked.';
    for (const status of ['ready', 'complete'] as const) {
      const original = presentedView();
      const view: ExplorationView<PresentedLanguage> =
        status === 'ready' ? original : { ...original, status, openGoals: [], choices: [], activeGoal: undefined };
      expect(render(view)).not.toContain(message);
      const markup = render({ ...view, continuation: { ...view.continuation, stops: ['closure:bytes'] } });
      expect(markup).toContain(message);
      expect(markup).not.toContain('closure:bytes');
      // A proved root waits for its argument, so only the open path has every control ready.
      if (status === 'ready') expect(markup.replace(/<div class="segmented".*?<\/div>/s, '')).not.toContain('disabled=""');
      if (status === 'ready') expect(markup).toContain('Divide the polygon into triangles');
    }
  }
});

it('labels qualitative forward work as establishing a step and displays the exact committed title', () => {
  setAppLocale('en');
  const view = presentedView();
  const forward: ExplorationView<PresentedLanguage> = {
    ...view,
    openGoals: [
      {
        ...view.openGoals[0],
        status: 'ready',
        committed: { kind: 'renderer-action' },
        committedPresentation: { title: 'Use the two defining points' },
      },
    ],
    choices: [
      { ...view.choices[0], kind: 'perform', presentation: { title: 'The side lies in the section plane', operation: 'establish' } },
    ],
  };
  const markup = render(forward);
  expect(markup).toContain('Use the two defining points');
  expect(markup).toContain('Write the conclusion');
  expect(markup).toContain('Known: The side lies in the section plane');
  expect(markup).not.toContain('Calculate</button>');
  setAppLocale('ru');
  expect(render(forward)).toContain('Записать вывод');
});

it('blocks mathematical actions when a provider omits a readable description', () => {
  setAppLocale('en');
  const view = presentedView();
  const broken = { ...view, choices: [{ ...view.choices[0], requiresPresentation: undefined }] };
  expect(explorationPresentationReady(broken)).toBe(false);
  const markup = render(broken);
  expect(markup).toContain('Could not continue exploring');
  expect(markup).toMatch(/class="exploration__way-head"[^>]*disabled/);
  expect(markup).toMatch(/class="btn[^\"]*btn--primary[^\"]*"[^>]*disabled/);
});

it('requires an explicit operation for forward actions and preserves actual calculations', () => {
  setAppLocale('en');
  const view = presentedView();
  const forward: ExplorationView<PresentedLanguage> = {
    ...view,
    choices: [{ ...view.choices[0], kind: 'perform' }],
  };
  expect(explorationPresentationReady(forward)).toBe(false);
  const refused = render(forward);
  expect(refused).toContain('Could not continue exploring');
  expect(refused).not.toContain('Calculate</button>');
  const calculated: ExplorationView<PresentedLanguage> = {
    ...forward,
    choices: [{ ...forward.choices[0], presentation: { title: 'Compute the polygon area', operation: 'calculate' } }],
  };
  expect(explorationPresentationReady(calculated)).toBe(true);
  const markup = render(calculated);
  expect(markup).toContain('Calculate</button>');
  expect(markup).not.toContain('Could not continue exploring');
});

it('does not call an empty pending or inconclusive view an established result', () => {
  setAppLocale('en');
  for (const status of ['pending', 'inconclusive'] as const) {
    const markup = render({ ...presentedView(), status, openGoals: [], activeGoal: undefined, choices: [] });
    expect(markup).not.toContain('The requested quantity is established');
    expect(markup).toContain(status === 'pending' ? 'Preparing ways to solve' : 'Checking has not yet established an available path');
  }
});

it('draws only performed typed geometry, retaining the entire ordered polygon and its roles', () => {
  const view = presentedView();
  const event: ExplorationHistoryEvent<PresentedLanguage> = {
    state: handle('state', 'performed-state'),
    kind: 'perform',
    target: view.openGoals[0].quantity,
    action: { kind: 'renderer-action' },
    automatic: false,
    presentation: { title: 'Checked polygon', polygons: [{ cycle: ['A', 'B', 'C', 'D'], role: 'result' }], planes: [['A', 'B', 'C']] },
    targetPresentation: { title: 'Area of polygon ABCD' },
    explanation: { note: 'Renderer fixture', premises: [], lines: [] },
  };
  const points: Pt[] = [
    { id: 'A', name: 'A', position: v3int(0, 0, 0) },
    { id: 'B', name: 'B', position: v3int(1, 0, 0) },
    { id: 'C', name: 'C', position: v3int(1, 1, 0) },
    { id: 'D', name: 'D', position: v3int(0, 1, 0) },
  ];
  const cues = explorationCues({ ...view, history: [event] }, points);
  expect(cues.find((cue) => cue.kind === 'polygon')).toEqual({
    kind: 'polygon',
    points: points.map((point) => point.position),
    color: 'result',
    filled: true,
  });
  expect(cues.find((cue) => cue.kind === 'plane')?.color).toBe('aux');
  const proposal: ExplorationHistoryEvent<PresentedLanguage> = { ...event, kind: 'choose-method' };
  expect(explorationCues({ ...view, history: [proposal] }, points)).toEqual([]);
  expect(
    explorationCues(
      {
        ...view,
        history: [{ ...event, presentation: { title: 'Missing point', polygons: [{ cycle: ['A', 'missing', 'C'], role: 'result' }] } }],
      },
      points,
    ),
  ).toEqual([]);
});

it('does not add an operation to a provider supplied complete construction action', () => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const title = locale === 'ru' ? 'Построить точку H — середину отрезка BD' : 'Construct the midpoint H of BD';
    const view = presentedView();
    const choice = { ...view.choices[0], requiresPresentation: [{ title, titleForm: 'action' as const, operation: 'construct' as const }] };
    expect(explorationRequirementLine(explorationRequirements(choice))).toBe(title);
    expect(render({ ...view, choices: [choice] })).not.toContain(locale === 'ru' ? 'построить Построить' : 'construct Construct');
    expect(explorationRequirementLine(explorationRequirements({ ...choice, requiresKnown: [true] }))).toBe(`✓ ${title}`);
  }
});
