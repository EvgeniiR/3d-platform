// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { idleExploration, type ExplorationSnapshot } from '../../app/explorationService';
import { handle, schoolView, areaGoal, heronAction, type SchoolView } from '../../app/explorationSchoolProof.testSupport';
import type { SchoolProofExplorationLanguage } from '../../solve/exploration/schoolProofLanguage';
import type { ExplorationOutlineNode } from '../../solve/exploration/types';
import { outlinePath, outlineProgress, stepNumber } from './outline';
import { ExplorationCard } from './ExplorationCard';

type Snapshot = ExplorationSnapshot<SchoolProofExplorationLanguage>;
type Node = ExplorationOutlineNode<SchoolProofExplorationLanguage>;
let container: HTMLDivElement;
let root: Root;
const onFocus = vi.fn();
const onBacktrack = vi.fn();

const goal = (id: string) => handle('goal', id);
const node = (id: string, patch: Partial<Node>): Node => ({
  goal: goal(id),
  quantity: areaGoal,
  presentation: { title: `Goal ${id}` },
  status: 'choose-method',
  children: [],
  ...patch,
});
const step = (id: string) => ({
  state: handle('state', id),
  kind: 'perform' as const,
  target: areaGoal,
  action: heronAction,
  automatic: false,
  presentation: { title: `Method ${id}` },
  targetPresentation: { title: `Goal ${id}` },
  explanation: { note: 'note', premises: [], lines: ['x=1'] },
});
/** root waits on a (proved at the first step) and b (two ways); b needs a again and the given g. */
function treeView(): SchoolView {
  const nodes: Node[] = [
    node('root', {
      status: 'waiting-premises',
      method: { title: 'by the criterion' },
      children: [goal('a'), goal('b')],
      offered: 3,
      chosenFrom: handle('state', 'before-root'),
    }),
    node('a', {
      status: 'proved',
      method: { title: 'by the diagonals' },
      children: [goal('g')],
      step: 1,
      offered: 1,
      chosenFrom: handle('state', 'before-a'),
    }),
    node('g', { status: 'given' }),
    node('b', { status: 'choose-method', ways: 2, children: [] }),
  ];
  nodes[3] = { ...nodes[3], children: [goal('a')] };
  const view = schoolView();
  return { ...view, history: [step('s0'), step('a'), step('s2')], outline: { root: goal('root'), nodes } };
}
function snapshot(view: SchoolView): Snapshot {
  return { ...idleExploration<SchoolProofExplorationLanguage>(), key: 'source', status: 'supported', view, root: 'root' };
}
async function render(value: Snapshot): Promise<void> {
  await act(async () =>
    root.render(
      <ExplorationCard<SchoolProofExplorationLanguage>
        snapshot={value}
        onCollapse={vi.fn()}
        onClose={vi.fn()}
        onFocus={onFocus}
        onChoose={vi.fn()}
        onForced={vi.fn()}
        onStepBack={vi.fn()}
        onBacktrack={onBacktrack}
        onComplete={vi.fn()}
        onCancel={vi.fn()}
        onRetry={vi.fn()}
        onPresent={vi.fn()}
        onResume={vi.fn()}
      />,
    ),
  );
}
const button = (label: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === label);
const rows = () => [...container.querySelectorAll<HTMLElement>('.exploration__node-row')];
async function openMap(): Promise<void> {
  await act(async () => button('Map')?.click());
}

beforeEach(() => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  setAppLocale('en');
  onFocus.mockClear();
  onBacktrack.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  setAppLocale('ru');
});

it('reads the tree as paths, progress and step numbers', () => {
  const view = treeView();
  expect(outlinePath(view, goal('a')).map((entry) => entry.goal.id)).toEqual(['root', 'a']);
  expect(outlinePath(view, 'g').map((entry) => entry.goal.id)).toEqual(['root', 'a', 'g']);
  expect(outlineProgress(view)).toEqual({ proved: 1, total: 3, forks: 1 });
  expect(stepNumber(view, 1)).toBe(2);
  expect(outlinePath(schoolView(), 'x')).toEqual([]);
});

it('keeps the map closed when the view carries no outline, and opens it otherwise', async () => {
  await render(snapshot(schoolView()));
  expect(button('Map')?.disabled).toBe(true);
  await render(snapshot(treeView()));
  expect(button('Map')?.disabled).toBe(false);
  await openMap();
  expect(container.querySelector('.exploration__outline')).not.toBeNull();
  expect(container.querySelector('.exploration__steps')).toBeNull();
  await act(async () => button('Written solution')?.click());
  expect(container.querySelector('.exploration__outline')).toBeNull();
});

it('says in words where each goal stands, how it was reached and how many ways it has', async () => {
  await render(snapshot(treeView()));
  await openMap();
  expect(container.querySelector('.exploration__progress')?.textContent).toBe('Proved 1 of 3 · choices ahead: 1');
  const text = rows().map((row) => row.textContent);
  expect(text[0]).toContain('waits for 1');
  expect(text[0]).toContain('Goal root');
  expect(text[0]).toContain('by the criterion');
  expect(text[0]).toContain('another way (2)');
  expect(text[1]).toContain('step 2');
  expect(text[1]).not.toContain('another way');
  expect(text.some((entry) => entry?.includes('needs a way') && entry.includes('ways: 2'))).toBe(true);
  // A goal that serves two others stands once and is cited afterwards; given leaves are folded.
  expect(text.filter((entry) => entry?.includes('Goal a'))).toHaveLength(2);
  expect(text.some((entry) => entry?.includes('see above'))).toBe(true);
  expect(container.querySelector('details')?.textContent).toContain('given · 1');
});

it('focuses an open goal at once and offers another way at a committed one', async () => {
  await render(snapshot(treeView()));
  await openMap();
  const open = rows().find((row) => row.textContent?.includes('ways: 2'));
  await act(async () => open?.click());
  expect(onFocus).toHaveBeenCalledWith('b');
  await openMap();
  const committed = rows().find((row) => row.textContent?.includes('Goal root'));
  expect(button('Another way here')).toBeUndefined();
  await act(async () => committed?.click());
  expect(button('To this goal')).toBeDefined();
  await act(async () => button('Another way here')?.click());
  expect(onBacktrack).toHaveBeenCalledWith('before-root');
});

it('takes a proved goal to its place in the written solution', async () => {
  await render(snapshot(treeView()));
  await openMap();
  const proved = rows().find((row) => row.textContent?.includes('step 2'));
  await act(async () => proved?.click());
  expect(button('To this goal')).toBeUndefined();
  await act(async () => button('To the written solution')?.click());
  expect(container.querySelector('.exploration__outline')).toBeNull();
  const written = container.querySelector<HTMLElement>('[data-step="2"]');
  expect(written?.querySelector('details')?.open).toBe(true);
});

it('states the map in Russian', async () => {
  setAppLocale('ru');
  await render(snapshot(treeView()));
  await act(async () => button('Схема')?.click());
  expect(container.querySelector('.exploration__progress')?.textContent).toBe('Доказано 1 из 3 · развилок впереди: 1');
  expect(rows()[0].textContent).toContain('ждёт 1');
  expect(rows()[0].textContent).toContain('другой способ (2)');
});

it('names what the current goal serves and opens the map on any goal of the path to it', async () => {
  const view = treeView();
  const nodes = view.outline!.nodes.map((entry) => (entry.goal.id === 'b' ? { ...entry, children: [goal('c')] } : entry));
  const deep: SchoolView = {
    ...view,
    outline: { root: goal('root'), nodes: [...nodes, node('c', { status: 'choose-method', ways: 1 })] },
    openGoals: [{ ...view.openGoals[0], ref: goal('c'), presentation: { title: 'Goal c' } }],
    activeGoal: goal('c'),
  };
  await render(snapshot(deep));
  expect(container.textContent).toContain('Needed for: Goal b');
  const crumbs = [...container.querySelectorAll<HTMLButtonElement>('.exploration__crumbs button')];
  expect(crumbs.map((crumb) => crumb.textContent)).toEqual(['Goal root', 'Goal b']);
  await act(async () => crumbs[1].click());
  expect(container.querySelector('.exploration__outline')).not.toBeNull();
  expect(container.querySelector('.exploration__node.is-target .exploration__node-title')?.textContent).toBe('Goal b');
});

it('leads from the end to the choices that offered other ways', async () => {
  const proved = treeView().outline!.nodes.map((entry) =>
    entry.status === 'waiting-premises' ? { ...entry, status: 'proved' as const, step: 2 } : entry,
  );
  const done: SchoolView = {
    ...treeView(),
    status: 'complete',
    openGoals: [],
    activeGoal: undefined,
    choices: [],
    outline: { root: goal('root'), nodes: proved },
  };
  await render({ ...snapshot(done), completion: { binding: done.binding, solution: { answerTex: '1' }, automatic: [] } as never });
  expect(container.textContent).toContain('Choices passed: 1');
  await act(async () => button('Another way at a choice…')?.click());
  const marked = [...container.querySelectorAll('.exploration__node.is-fork > .exploration__node-row .exploration__node-title')].map(
    (title) => title.textContent,
  );
  expect(marked).toEqual(['Goal root']);
});
