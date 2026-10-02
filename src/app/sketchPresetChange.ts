import { tr } from '../i18n/messages';
import { isSketchEmpty } from '../model/sketch';
import type { Sketch } from '../model/types';

/** The confirmation shown before a destructive action would discard the sketch a teacher already drew. */
export interface SketchReplacementConfirmation {
  title: string;
  consequence: string;
  confirmLabel: string;
}

/**
 * Shared guard behind both confirmations below: nothing needs confirming while the
 * sketch is still empty, because there is nothing to lose yet.
 */
function confirmUnlessEmpty(
  sketch: Sketch,
  confirmation: SketchReplacementConfirmation,
): SketchReplacementConfirmation | null {
  return isSketchEmpty(sketch) ? null : confirmation;
}

/**
 * Same shape as `taskReplacementConfirmation` in `taskChange.ts`, applied to the sketch
 * instead of the task: inserting a preset replaces the whole sketch (it is a fixed
 * illustration, not a merge target — see `model/sketchPresets.ts`), and silently discarding
 * a teacher's own drawing is exactly the destructive-action problem AGENTS.md forbids. No
 * confirmation is needed while the sketch is still empty: there is nothing to lose yet.
 */
export function sketchPresetReplacementConfirmation(
  sketch: Sketch,
  presetTitle: string,
): SketchReplacementConfirmation | null {
  return confirmUnlessEmpty(sketch, {
    title: tr("Заменить набросок?"),
    consequence: tr("Текущий набросок будет заменён готовой схемой «{{0}}».", [presetTitle]),
    confirmLabel: tr("Вставить схему"),
  });
}

/**
 * Same empty-sketch guard as `sketchPresetReplacementConfirmation`, worded for “Clear the sketch” — the plain "wipe everything" action — instead of a replacement. Kept beside
 * it rather than as a second, independently invented confirmation flow: both ask the same
 * question ("is there a drawing worth protecting right now"), so they share the one guard
 * and only their wording differs.
 */
export function sketchClearConfirmation(sketch: Sketch): SketchReplacementConfirmation | null {
  return confirmUnlessEmpty(sketch, {
    title: tr("Очистить набросок?"),
    consequence: tr("Все точки, линии, облака и надписи текущего наброска будут удалены."),
    // Deliberately not the same wording as the trigger button (“Clear the sketch”): a
    // teacher scanning the confirm dialog for the button to press should not have to
    // tell it apart from the one that opened the dialog by anything but reading closely
    // — the same reason `taskReplacementConfirmation`'s dialog answers a question
    // (“Change problem type?”) with a distinct action label, not a repeat of it.
    confirmLabel: tr("Да, очистить набросок"),
  });
}
