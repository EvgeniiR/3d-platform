/** Rebuilding the figure from its template, and the plan that both applies it and tells beforehand what it would take. */
import { tr } from '../../i18n/messages';
import { describeRemovalOf, dropMissingFromSlots, lostFieldObjects, removalCount, type Removal } from '../removal';

import { rebuildFromTemplate, type Rebuilt } from '../../model/sceneTemplate';
import { activeParams, getTemplate } from '../../model/templates';
import type { Scene } from '../../model/types';
import type { SlotValue } from '../../solve/types';
import { createSceneStatement, statementReferencesFigure } from '../../tasks/statement';
import { statementTextNode } from '../document';
import { undoableAs } from './messages';
import { emptySlots, withOnlyBody } from './slots';
import type { AppState } from './types';

/**
 * What rebuilding the figure from the current template does — decided once, read by two
 * callers: `rebuild` applies it, `rebuildLoss` asks what it would take before the press. A
 * dialog that computed the loss by a rule of its own is how «Будет удалено: 1 точка» came to be
 * shown over a rebuild that also took an axial section and emptied the task's fields.
 */
type RebuildPlan =
  | { ok: false; error: string }
  | {
      ok: true;
      rebuilt: Rebuilt;
      /** Whether the work over the figure — task fields, the statement — stays with it. */
      keepWork: boolean;
      /** The task fields as they will stand, before a sole body is put back into an emptied one. */
      slots: Record<string, SlotValue>;
      removal: Removal;
    };

function planRebuild(state: AppState, options: { keepWork: boolean }): RebuildPlan {
  const built = rebuildFromTemplate(state.scene, state.templateId, state.templateParams, options);
  if (!built.ok) return built;
  const { rebuilt } = built;
  // Work over the figure is kept only if the figure stayed the same. Another template or
  // another number of base sides is already another figure, and a statement assembled about
  // the former vertices does not apply to it, however the letters happen to coincide.
  const keepWork = options.keepWork && rebuilt.keptIdentity;

  // The figure disappearing outright (no vertices, no round body left at all — the target
  // `set-template('empty')` reaches through «Пустая сцена» in the template picker) breaks
  // any reference the statement makes to the figure itself: its label (`{kind: 'figure'}`)
  // or one of its own size parameters
  // (`{kind: 'parameter'}`) can only ever resolve to “figure is undefined”/«параметр
  // недоступен» from here on. Take those references out in this same step, the way
  // `objectActions.ts` removes a dependent alongside the object it depends on, instead of
  // leaving the statement to contradict the very state this action produced.
  // `options.keepWork` (not the identity-gated `keepWork` above) is the right gate: an
  // explicit reset (“New problem”) still wants the ordinary fresh default statement.
  //
  // Gated on `state.statement.edited` too: an untouched default statement (`edited:
  // false`) is regenerated wholesale by `rebuild` regardless of this flag — the same move
  // `createSceneStatement` already makes for any other different template — so nothing is
  // actually lost for it. Without this gate, every fresh document's own default statement
  // (which always opens with “For the figure {kind: 'figure'}” or names a body parameter)
  // read as a "loss" here, and the confirm dialog this flag drives fired on the very first
  // click a teacher who has touched nothing at all makes — exactly the noise AGENTS.md's
  // "silence when there is nothing to lose" rule exists to prevent.
  const figureless = !rebuilt.scene.points.some((point) => point.role === 'vertex') && rebuilt.scene.bodies.length === 0;
  const losesFigureReference = options.keepWork && figureless && state.statement.edited && statementReferencesFigure(state.statement);

  // The task statement rests on the same points: the surviving ones stay in place; another
  // figure starts from empty fields, even where a letter happens to coincide.
  const slots = keepWork ? dropMissingFromSlots(state, rebuilt.scene) : emptySlots(state.taskKind);
  const removal: Removal = {
    before: state.scene,
    scene: rebuilt.removed,
    taskFields: lostFieldObjects(state.slots, slots),
    figureReference: losesFigureReference,
    ...(!keepWork && options.keepWork && state.statement.mode === 'scene' && state.statement.edited
      ? {
          statementReferences: state.statement.nodes.filter(
            (node) =>
              node.kind === 'reference' &&
              !(losesFigureReference && (node.reference.kind === 'figure' || node.reference.kind === 'parameter')),
          ).length,
        }
      : {}),
  };
  return { ok: true, rebuilt, keepWork, slots, removal };
}

/**
 * Rebuilding the figure from the current template — the common path for changing dimensions,
 * returning to the template and «Новой задачи». There is no need to parse the field values:
 * `rebuildFromTemplate` itself says what cannot be read.
 */
export function rebuild(state: AppState, options: { keepWork: boolean; refit?: boolean }): AppState {
  const plan = planRebuild(state, options);
  if (!plan.ok) return { ...state, templateError: plan.error };

  const { scene } = plan.rebuilt;
  const { keepWork, removal } = plan;
  const losses = describeRemovalOf(removal);

  // Replacing a template first removes targets that belonged to the old scene, then
  // applies the same sole-body rule as an explicit task-kind choice. This keeps the
  // rule single-sourced while still refusing to guess between a polyhedron and a body,
  // or between several bodies.
  const slots = withOnlyBody(plan.slots, state.taskKind, scene);
  const next: AppState = {
    ...state,
    scene,
    templateError: null,
    slots,
    // The figure was changed, not a statement assembled: there is nothing to give the drawing
    // an expectation of task data for. A slot is switched on by an explicit action — choosing a task type or clicking a slot.
    activeSlot: null,
    // The figure changed — the former solution was about another one.
    solved: false,
    revealed: 0,
    activeStepId: null,
    statement: state.statement,
    libraryTaskId: keepWork ? state.libraryTaskId : null,
    provenance: keepWork ? state.provenance : { source: 'new', templateId: state.templateId, libraryTaskId: null },
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    // The frame is refitted only for another figure: resizing must not take away the rotation
    // the teacher set. A noticeable growth or shrinkage the scene picks up on its own — by the
    // ratio of the radii in `setFigure`.
    refitToken: options.refit ? state.refitToken + 1 : state.refitToken,
    figureEdited: false,
    // The take-back stands under the drawing beside the loss, as for a deleted object: the
    // question before the press promised it, and a board has no Ctrl+Z.
    message: losses === null ? null : undoableAs(tr('Заменено'), tr('Фигура заменена. Удалено: {{0}}', [losses])),
  };
  if (keepWork) {
    // A changed set of givens needs new product wording. Authored prose remains
    // untouched, including references to a quantity that is no longer given.
    const activeKeys = (source: Scene): string => {
      const template = source.template ? getTemplate(source.template.id) : undefined;
      return template
        ? activeParams(template, source.template?.params)
            .map((param) => param.key)
            .join('|')
        : '';
    };
    const changedGivens = activeKeys(state.scene) !== activeKeys(scene);
    return changedGivens && state.statement.mode === 'scene' && state.statement.generator && !state.statement.edited
      ? { ...next, statement: createSceneStatement(next) }
      : next;
  }
  // Another template creates a fresh scene: even a reused letter has a new identity.
  // Preserve authored text, but remove its old-source references without freezing generated
  // localized labels into the document. The same removal plan warns before and offers Undo.
  if (options.keepWork && state.statement.edited) {
    if (state.statement.mode === 'plain') return next;
    const nodes = state.statement.nodes.filter((node) => node.kind === 'text');
    return { ...next, statement: { ...state.statement, nodes: nodes.length ? nodes : [statementTextNode('')] } };
  }
  return {
    ...next,
    statement: createSceneStatement(next, next.taskKind, { parts: null, commonGivens: options.keepWork ? undefined : null }),
  };
}

/**
 * What replacing the figure with these parameters takes. `null` — the values cannot be read,
 * and then there is nothing to ask about: the panel will show the error.
 *
 * The same plan `rebuild` runs, so the question before the press and the line after it are
 * one record.
 */
export function rebuildLoss(state: AppState, templateId: string, params: Record<string, string>): Removal | null {
  const plan = planRebuild({ ...state, templateId, templateParams: params }, { keepWork: true });
  return plan.ok ? plan.removal : null;
}

/** A rebuild with no losses passes silently; everything else is asked about first. */
export function isLossless(loss: Removal | null): boolean {
  return loss !== null && removalCount(loss) === 0;
}

/** What exactly will be lost — as a string for the confirmation dialog. */
export function describeLoss(loss: Removal): string {
  return describeRemovalOf(loss) ?? '';
}
