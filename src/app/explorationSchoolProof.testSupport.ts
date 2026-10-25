/** Shape-only fixtures of the generic school-proof language: handles here authorize no proof. */
import { templateScene } from '../test/scenes';
import type { ExplorationHandle, ExplorationNextChoice, ExplorationView } from '../solve/exploration/types';
import { EXPLORATION_LIMITS } from '../solve/exploration/types';
import type { SchoolProofAction, SchoolProofExplorationLanguage, SchoolProofGoal } from '../solve/exploration/schoolProofLanguage';
import type { StoredSchoolProofExplorationProgress } from './solutionProgressTypes';
import type { ExplorationClientRequest } from './explorationProtocol';

export type SchoolView = ExplorationView<SchoolProofExplorationLanguage>;
export const handle = <K extends ExplorationHandle<'state' | 'goal' | 'choice' | 'fact' | 'world'>['kind']>(kind: K, id: string) =>
  ({ kind, id }) as ExplorationHandle<K>;

/** Value-free: the squared length of AB is wanted, its number is not part of the goal. */
export const lengthGoal: SchoolProofGoal = { claim: { kind: 'length-sq', segment: ['A', 'B'] } as unknown as SchoolProofGoal['claim'] };
export const areaGoal: SchoolProofGoal = {
  claim: { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] } as unknown as SchoolProofGoal['claim'],
};
export const heronAction: SchoolProofAction = {
  kind: 'school-step',
  rule: 'area.heron',
  binding: { kind: 'area.heron', triangle: ['A', 'B', 'C'] } as SchoolProofAction['binding'],
  target: areaGoal,
};
export const lengthAction: SchoolProofAction = {
  kind: 'school-step',
  rule: 'metric.pythagoras',
  binding: { kind: 'metric.pythagoras', at: 'C', a: 'A', b: 'B' } as SchoolProofAction['binding'],
  target: lengthGoal,
};

export function schoolIntent(steps = 2): StoredSchoolProofExplorationProgress {
  const history = [
    { kind: 'choose-method' as const, target: areaGoal, action: heronAction, automatic: false },
    { kind: 'perform' as const, target: areaGoal, action: heronAction, automatic: false },
  ].slice(0, steps);
  return {
    version: 'guided-solution-exploration-v1',
    profile: 'checked-school-proof-v1',
    actions: 'school-proof-steps-v1',
    method: 'synthetic',
    history,
    activeGoal: areaGoal,
  };
}

export function schoolChoice(
  id: string,
  goal = 'goal',
  action: SchoolProofAction = heronAction,
): ExplorationNextChoice<SchoolProofExplorationLanguage> {
  return {
    ref: handle('choice', id),
    targetGoal: handle('goal', goal),
    kind: 'choose-method',
    action,
    presentation: { title: 'Heron formula for triangle ABC' },
    requires: [lengthGoal],
    requiresPresentation: [{ title: 'Length of AB' }],
    produces: [areaGoal],
    producesPresentation: [{ title: 'Area of triangle ABC' }],
    way: `way-${id}`,
    requiresKnown: [false],
  };
}

export function schoolView(
  options: {
    session?: string;
    state?: string;
    choices?: readonly ExplorationNextChoice<SchoolProofExplorationLanguage>[];
    status?: SchoolView['status'];
  } = {},
): SchoolView {
  const { session = 'generic', state = 'root', choices = [schoolChoice('choice')], status = 'ready' } = options;
  const goal = handle('goal', 'goal');
  return {
    binding: {
      version: 'guided-solution-exploration-v1',
      session,
      epoch: 1,
      locale: 'en',
      profile: 'checked-school-proof-v1',
      method: 'synthetic',
    },
    revision: 0,
    state: handle('state', state),
    status,
    capabilities: {
      coverage: 'retained-verified-continuations',
      optimality: 'not-claimed',
      actions: 'school-proof-steps-v1',
      supportedMethods: ['synthetic'],
      construction: 'unsupported',
      arbitraryTheorem: 'unsupported',
      generativeContinuation: 'unsupported',
      persistence: 'unsupported',
    },
    world: handle('world', 'world'),
    points: [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
      { id: 'C', name: 'C' },
    ],
    givens: [],
    proven: [],
    openGoals: [{ ref: goal, quantity: areaGoal, presentation: { title: 'Area of triangle ABC' }, status: 'choose-method' }],
    activeGoal: goal,
    history: [],
    choices: [...choices],
    continuation: { status: 'verified', witnesses: 1, stops: [] },
    accounting: { jobs: 1, states: 1, operations: 1, limits: EXPLORATION_LIMITS },
  };
}

export function schoolRequest(key = 'task', kind: ExplorationClientRequest['kind'] = 'triangle-area'): ExplorationClientRequest {
  return {
    key,
    kind,
    input: { scene: templateScene('tetrahedron', { a: '6' }), slots: {}, faces: [], method: 'synthetic' },
    constraints: { method: 'synthetic' },
    locale: 'en',
  };
}
