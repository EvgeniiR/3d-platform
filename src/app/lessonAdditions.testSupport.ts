import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { segmentId } from '../model/sceneObjects';
import { slotIds, type SolveInput } from '../solve/types';

import { LIBRARY, type LibraryTask } from '../tasks/library';
import { supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { DEEP } from '../test/deep.testSupport';
import { statementReferences } from '../tasks/statement';

import { buildSolveInput } from './solveInput';

import { type Action, type AppState } from './store';
import { METHODS } from './walkthrough.testSupport';

/**
 * The tasks the default tier sweeps: the first task of every figure family and of every kind of
 * question (about twenty-five of the book); `DEEP=1` sweeps the whole book.
 */
function representative(): LibraryTask[] {
  const templates = new Set<string>();
  const kinds = new Set<string>();
  return LIBRARY.filter((task) => {
    const fresh = !templates.has(task.template.id) || !kinds.has(task.kind);
    templates.add(task.template.id);
    kinds.add(task.kind);
    return fresh;
  });
}
export const BOOK: readonly LibraryTask[] = DEEP ? LIBRARY : representative();

/** A coverage floor stated for the whole book, scaled to the tasks swept. */
export const floorFor = (wholeBook: number): number => (DEEP ? wholeBook : Math.floor((wholeBook * BOOK.length * 0.8) / LIBRARY.length));

/** The default tier solves every method for these tasks only and the first method for the rest; `DEEP=1` every method for every task. */
export const tasksFor = (method: string): readonly LibraryTask[] =>
  DEEP || method === METHODS[0] ? BOOK : BOOK.filter((task) => (supportedLibraryMethods(task) as string[]).includes(method)).slice(0, 4);

interface Addition {
  label: string;
  action: Action;
}

/** What a teacher can draw for the class on this task's figure, through the ordinary actions. */
export function additions(state: AppState): Addition[] {
  const scene = state.scene;
  const geometry = computeFigure(scene, resolveScene(scene));
  const vertices = scene.points.filter((point) => point.role === 'vertex');
  const named = new Set(
    statementReferences(state.statement).flatMap((reference) => (reference.kind === 'line' ? [segmentId(reference.a, reference.b)] : [])),
  );
  const list: Addition[] = [
    { label: 'a free point', action: { type: 'add-derived-point', def: { kind: 'coords', x: '1/7', y: '2/7', z: '3/7' } } },
  ];
  const face = geometry.faces.find((candidate) => candidate.ids.length >= 3);
  if (face) {
    list.push({
      label: 'a point on a face',
      action: { type: 'add-derived-point', def: { kind: 'on-face', refs: face.ids, u: '1/3', v: '1/5' } },
    });
    list.push({ label: 'a face circle', action: { type: 'add-face-circle', kind: 'face-circumcircle', refs: face.ids } });
  }
  for (const a of vertices) {
    for (const b of vertices) {
      if (a.id >= b.id) continue;
      list.push({ label: 'a midpoint', action: { type: 'add-derived-point', def: { kind: 'midpoint', a: a.id, b: b.id } } });
      if (!named.has(segmentId(a.id, b.id))) list.push({ label: 'a drawn segment', action: { type: 'add-segment', a: a.id, b: b.id } });
    }
  }
  // One of each kind is enough per task; the pairs only exist to find one the task does not name.
  const seen = new Set<string>();
  return list.filter((item) => {
    if (item.action.type === 'add-derived-point' && item.action.def.kind === 'midpoint' && seen.has('midpoint')) return false;
    if (item.label === 'a drawn segment' && seen.has('segment')) return false;
    if (item.label === 'a midpoint') seen.add('midpoint');
    if (item.label === 'a drawn segment') seen.add('segment');
    return true;
  });
}

export function revealOf(state: AppState) {
  return {
    solved: state.solved,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
  };
}

export function explanationInput(state: AppState): SolveInput {
  return { ...buildSolveInput(state), method: state.solutionMethod, route: state.solutionRoute, scale: state.scale };
}

/** The first point of the task's own data, by id. */
export function taskPoint(state: AppState): string | undefined {
  return Object.values(state.slots).flatMap((value) => slotIds(value))[0];
}

/** The tasks that must answer for a method before its sweep counts as covering anything: five of the book, none of the four wide-method tasks. */
export const coverageFloor = (method: string): number => (tasksFor(method).length > 5 ? 5 : 0);
