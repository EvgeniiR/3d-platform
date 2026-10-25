/** Real generic sessions through the worker's synchronous executor: the card's presentation contract holds on every view. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { rootValue } from '../math/format';
import type { Rad } from '../math/rad';
import type { Claim } from '../solve/claim/types';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from '../solve/solvers';
import { answerKey } from '../solve/types';
import { libraryRequest } from '../solve/exploration/schoolProofExploration.testSupport';
import type { ExplorationRequest } from '../solve/exploration/types';
import {
  explorationPresentationReady,
  explorationRequirementLine,
  explorationRequirements,
  explorationTitle,
} from '../ui/exploration/presentation';
import { createExplorationExecutor } from './explorationExecution';
import type { ExplorationClientRequest, SchoolProofExplorationView } from './explorationProtocol';
import { progressTask } from './solutionProgress.testSupport';

const client = (request: ExplorationRequest): ExplorationClientRequest => ({ ...request, key: 'task', locale: 'en' });

/** Every text the card prints for an open goal or an unperformed choice. */
function shownTexts(view: SchoolProofExplorationView): string[] {
  return [
    ...view.openGoals.flatMap((goal) => [
      explorationTitle(goal.presentation),
      ...(goal.committed ? [explorationTitle(goal.committedPresentation)] : []),
    ]),
    ...view.choices.flatMap((choice) => [
      explorationTitle(choice.presentation),
      explorationRequirementLine(explorationRequirements(choice)),
      ...(choice.requiresPresentation ?? []).map(explorationTitle),
      ...(choice.producesPresentation ?? []).map(explorationTitle),
    ]),
  ];
}

/** Opens the task, follows the first offered choice to the end and returns what each view showed. */
function walk(request: ExplorationRequest) {
  const execute = createExplorationExecutor();
  const envelope = { key: 'task', epoch: 1 };
  let sequence = 1;
  let response = execute({ ...envelope, sequence, type: 'create', request: client(request) });
  const views: SchoolProofExplorationView[] = [];
  const next = () => {
    if (response.type !== 'view') throw Error(`Unexpected response ${response.type}`);
    views.push(response.view);
    return response.view;
  };
  let view = next();
  for (let guard = 0; view.status !== 'complete' && guard < 150; guard++) {
    const offered = view.choices[0];
    if (view.status !== 'pending' && !offered) throw Error(`Stuck in ${view.status}`);
    const command =
      view.status === 'pending'
        ? ({ type: 'advance' } as const)
        : ({ type: 'choose', state: view.state.id, choice: offered.ref.id } as const);
    response = execute({ ...envelope, sequence: ++sequence, session: view.binding.session, ...command } as never);
    view = next();
  }
  response = execute({ ...envelope, sequence: ++sequence, type: 'complete', session: view.binding.session, state: view.state.id });
  if (response.type !== 'completed') throw Error(`Not completed: ${response.type}`);
  return { views, completion: response.completion };
}

const hiddenValues = (claims: readonly Claim[]): string[] => [
  ...new Set(
    claims.flatMap((claim) => {
      const value = 'value' in claim ? (claim.value as Partial<Rad> | string) : undefined;
      return typeof value === 'object' && value.terms ? [rootValue(value as Rad).plain] : [];
    }),
  ),
];

const OPENED = [
  ['a distance', 'cube-distance-point-plane'],
  ['an angle', 'cube-line-plane'],
  ['a volume', 'cube-tetra-volume'],
] as const;

describe('generic school-proof exploration through the app executor', () => {
  afterEach(() => setAppLocale('ru'));
  it.each(OPENED.flatMap((task) => [['ru', ...task] as const, ['en', ...task] as const]))(
    'in %s, %s: every view is presentable and no open text names the answer (%s)',
    (locale, _, taskId) => {
      setAppLocale(locale);
      const request = libraryRequest(taskId);
      const ordinary = solve(request.kind, request.input);
      if (!ordinary.ok) throw Error(`${taskId} is not solved`);
      const { views, completion } = walk(request);
      for (const view of views) {
        expect(explorationPresentationReady(view), `${taskId} ${view.state.id}`).toBe(true);
        for (const choice of view.choices) {
          expect(
            choice.kind === 'perform' ? ['calculate', 'establish', 'construct'] : [undefined, 'calculate', 'establish', 'construct'],
          ).toContain(choice.presentation?.operation);
        }
      }
      expect(views.some((view) => view.choices.some((choice) => choice.kind === 'perform'))).toBe(true);
      const shown = views.flatMap(shownTexts);
      const hidden = [
        ordinary.solution.answerTex,
        ...hiddenValues(completion.evidence.proof.applications.flatMap((app) => [...app.outputs])).filter((text) => /[√/]/.test(text)),
      ];
      for (const value of hidden) for (const text of shown) expect(text, `value ${value}`).not.toContain(value);
      expect(answerKey(completion.solution)).toBe(answerKey(ordinary.solution));
    },
    120_000,
  );

  it('opens the regular-tetrahedron triangle-area problem, once a dedicated provider, through the generic one', () => {
    const state = progressTask();
    const request: ExplorationRequest = {
      kind: state.taskKind,
      input: { ...assembleSolveInput(state), method: 'synthetic', scale: state.scale },
      constraints: { method: 'synthetic' },
    };
    const ordinary = solve(request.kind, request.input);
    if (!ordinary.ok) throw Error('The triangle-area problem is not solved');
    const { views, completion } = walk(request);
    expect(views[0].binding.profile).toBe('checked-school-proof-v1');
    for (const view of views) expect(explorationPresentationReady(view)).toBe(true);
    expect(answerKey(completion.solution)).toBe(answerKey(ordinary.solution));
  }, 120_000);
});
