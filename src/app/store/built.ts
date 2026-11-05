/** The announcement of a finished construction: the status line with its take-back, and the object handed to the workspace. */
import { tr } from '../../i18n/messages';

import { capitalize } from '../../math/format';
import { sectionId, withSection } from '../../model/sceneObjects';
import { describeSection } from '../../model/sceneWording';
import { SPACE_TARGET, type Scene } from '../../model/types';
import type { SceneObjectSelection } from '../selection';
import type { AxialSectionPlan, ParallelSectionPairPlan } from '../sectionConstructions';
import type { ConstructionPlan } from '../parallelConstructions';
import { note, undoableAs } from './messages';
import type { AppState } from './types';

/**
 * A finished construction, announced and handed over.
 *
 * Every construction that puts a new object on the drawing ends here: the status line says
 * what was built and offers to undo it, and `created` names the object so that the
 * workspace can select it (see `AppState.created`). Without the second half a teacher who
 * built a section went on looking at the three vertices they had named, and the finished
 * press answered them “This section has already been constructed” — a refusal at the moment of success.
 */
export function builtObject(state: AppState, scene: Scene, selection: SceneObjectSelection, sentence: string): AppState {
  return {
    ...state,
    scene,
    message: undoableAs(tr('Построено'), sentence),
    created: selection,
  };
}

/**
 * The result of a construction plan that is possible: nothing to build says so and hands over
 * what already stands there; otherwise one history step holds the whole new scene.
 */
export function builtConstruction(state: AppState, plan: Extract<ConstructionPlan, { ok: true }>): AppState {
  if (plan.done) return { ...state, message: note(plan.message), created: plan.select };
  return plan.select
    ? builtObject(state, plan.scene, plan.select, plan.message)
    : { ...state, scene: plan.scene, message: undoableAs(tr('Построено'), plan.message) };
}

/**
 * The two parallel sections of a possible plan, in one history step. What is already an object
 * of the scene is left alone; the new section standing first is handed over.
 */
export function builtSectionPair(state: AppState, plan: Extract<ParallelSectionPairPlan, { ok: true }>): AppState {
  if (plan.done) return { ...state, message: note(tr('Оба сечения уже построены')) };
  const fresh = plan.sections.filter((section) => !section.plan.existing);
  let scene = state.scene;
  for (const section of fresh) scene = withSection(scene, section.ref);
  const built = fresh.map((section) => describeSection(scene, { plane: [...section.ref.refs], form: section.ref.form }));
  const sentence =
    fresh.length === 2 ? tr('{{0}} и {{1}} построены', [capitalize(built[0]), built[1]]) : tr('{{0}} построено', [capitalize(built[0])]);
  return builtObject(state, scene, { kind: 'section', id: sectionId(fresh[0].ref) }, sentence);
}

/** The same, for the object a plane section is. */
export function builtSection(state: AppState, scene: Scene, id: string): AppState {
  const section = scene.sections.find((candidate) => candidate.id === id);
  const name = section ? describeSection(scene, section) : tr('сечение');
  const sentence = section?.target === SPACE_TARGET ? tr('{{0}} построена', [capitalize(name)]) : tr('{{0}} построено', [capitalize(name)]);
  return builtObject(state, scene, { kind: 'section', id }, sentence);
}

/**
 * The axial or the transverse cut of a round solid, built from the body's own list.
 *
 * Handed over like every other section, although the press is a toggle on the body: unlike
 * the centre of a face (`reveal`), a section has a column of its own — “Translation”, its letters, its task — and the body's “Remove” is one selection away.
 */
export function builtRoundSection(state: AppState, plan: Extract<AxialSectionPlan, { ok: true }>): AppState {
  const scene = withSection(plan.scene, plan.plane, plan.target);
  return builtObject(state, scene, { kind: 'section', id: sectionId(plan.plane, plan.target) }, plan.message);
}
