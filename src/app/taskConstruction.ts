import { tr } from '../i18n/messages';
/**
 * What the press of a construction task puts on the drawing (D-072).
 *
 * The task answers with the construction itself, and building it on the drawing is the
 * explicit authoring press “Construct … in the drawing” in “Problem data”: the panel asks this
 * module whether the press is available and what to write under it, and the reducer asks the
 * very same function what to build, so the two cannot disagree. Nothing is built by revealing
 * the answer. The section tasks keep `planSectionFromTask`; every other construction task is
 * planned here, by the planner behind its own drawing action.
 */

import type { FigureFace } from '../model/figure';
import { describeSection } from '../model/sceneWording';
import type { ResolvedScene, Scene } from '../model/types';
import { readPlaneRef } from '../model/planeRef';
import { slotIds, slotPlaneRef, type SlotValue, type TaskKind } from '../solve/types';
import { planParallelLine, planProjection, type ConstructionPlan } from './parallelConstructions';
import { planParallelSectionPair, type ParallelSectionPairPlan } from './sectionConstructions';

export interface TaskConstruction {
  /** The button's own words. */
  label: string;
  plan: ConstructionPlan | ParallelSectionPairPlan;
}

/**
 * The construction the task's filled fields ask for; `null` when the task has no such press
 * (another kind, or a field the teacher has not finished).
 */
export function planTaskConstruction(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  kind: TaskKind,
  slots: Readonly<Record<string, SlotValue>>,
): TaskConstruction | null {
  if (kind === 'construct-parallel-sections') {
    const first = slotIds(slots.l1);
    const second = slotIds(slots.l2);
    if (first.length !== 2 || second.length !== 2) return null;
    return {
      label: tr('Построить сечения на чертеже'),
      plan: planParallelSectionPair(scene, resolved, faces, [
        [first[0], first[1]],
        [second[0], second[1]],
      ]),
    };
  }
  if (kind === 'construct-parallel-line') {
    const [point] = slotIds(slots.point);
    const line = slotIds(slots.line);
    if (point === undefined || line.length !== 2) return null;
    return {
      label: tr('Построить прямую на чертеже'),
      plan: planParallelLine(scene, resolved, faces, point, [line[0], line[1]]),
    };
  }
  if (kind === 'construct-projection') {
    const [point] = slotIds(slots.point);
    const direction = slotIds(slots.direction);
    const plane = slotPlaneRef(slots.plane);
    if (
      point === undefined ||
      direction.length !== 2 ||
      !plane ||
      typeof readPlaneRef(plane, { exactlyThree: plane.form === undefined }) === 'string'
    )
      return null;
    return {
      label: tr('Построить проекцию на чертеже'),
      plan: planProjection(scene, resolved, faces, { kind: 'point', id: point }, [direction[0], direction[1]], {
        kind: 'plane',
        refs: plane.refs,
        form: plane.form,
      }),
    };
  }
  return null;
}

/**
 * The sentence under a press that is not available: the planner's reason, or where the answer
 * already stands. `null` while the press can still build something.
 */
export function taskConstructionHint(scene: Scene, built: TaskConstruction): string | null {
  const { plan } = built;
  if (!plan.ok) return plan.reason;
  if (!plan.done) return null;
  if ('sections' in plan) {
    const names = plan.sections.map((section) => describeSection(scene, { plane: [...section.ref.refs], form: section.ref.form }));
    return tr('Уже на чертеже: {{0}} и {{1}}', [names[0], names[1]]);
  }
  return tr('Уже на чертеже: {{0}}', [plan.message]);
}
