import { tr } from '../i18n/messages';
/**
 * «Варианты задачи»: the dialog that finds equally hard variants of the task on the board, lets the teacher
 * correct them, and prepares them for the printer.
 *
 * Two sources feed one list of variants:
 *  - No stored set (`stored === null`): the search, `generateClassVariants` (engine and criteria:
 *    `src/tasks/classVariants.ts`). It starts when the dialog opens and again, a moment after the teacher stops
 *    typing, when the number of variants changes; closing the dialog aborts it. «Stop and take what is found» aborts too, but
 *    keeps the variants accepted so far: the engine accepts in a fixed order, so they are a prefix of what the full
 *    search would give. Searching alone does not touch the document.
 *  - A stored set (`DocumentState.classVariants`): shown at once, with no search, once it is checked — its basis must
 *    be the task's own and every variant must still be solved. Otherwise the set is stale: the dialog says so, does
 *    not print it, and offers one action, to find the variants for the changed task. The number of variants then does
 *    not restart anything: raising it asks the engine for the next variants of the same sequence and appends them,
 *    lowering it takes the last ones out (one step, undoable).
 *
 * Every variant on the list is printed — there are no spare ones — and the number of variants follows the list
 * (`classVariantsSet.ts`: an own variant, a removed one, a lowered number). When fewer equally hard variants exist than
 * the number asked for, the teacher fills the gap their way: the found variants repeat in order on the free cards
 * (the card keeps its variant's number), or an own variant takes a place.
 *
 * An own variant is judged when it is added, and its warnings stay on its card while the dialog is open and are worked
 * out again when a stored set is opened (they are derived from the numbers, never stored).
 *
 * The set is written to the document by the first print or the first edit (replace, remove, add, fill up, search
 * again), together with the choices of the moment; from then on a change of the choices is stored too. Edits go
 * through `onStore`, i.e. they are ordinary document edits (undo, save, cloud). The dialog reads the stored set from
 * its props on every render, so an undo on the board while it is open shows at once. Its own «Undo the last change»
 * button steps back only what was done in this dialog, never the board's earlier work.
 *
 * What the dialog shows is one card for each distinct variant, with the controls to edit it (screen only; nothing of
 * that prints). What the printer gets is `ClassVariantSheets` in `.print-root`, a portal on `document.body` that is not
 * displayed on screen and is the only thing displayed when printing (`classVariants.css`). «Print» is
 * `window.print()`; the browser's own dialog offers «Save as PDF».
 *
 * This file only draws. The search, the stored-set check and the edits are in `classVariants/`
 * (`useClassVariantDialog.ts` is the model; the reducer that decides what a late answer is worth is `dialogState.ts`).
 */

import { type ReactNode, useEffect, useId, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { type ClassVariantsSet, type DocumentState } from '../app/document';
import type { ClassVariantsTask } from '../tasks/classVariants';
import { paramsKey } from '../tasks/classVariantsSet';
import { Button } from './atoms';
import { ClassVariantAddForm } from './ClassVariantAddForm';
import { ClassVariantSheets, type SheetEntry } from './ClassVariantSheets';
import { EditToolbar, NoticeCallout } from './classVariants/EditToolbar';
import { OptionsBar } from './classVariants/OptionsBar';
import { resolveVariant } from './classVariants/resolveVariant';
import { StatusBlocks } from './classVariants/StatusBlocks';
import { useClassVariantDialog } from './classVariants/useClassVariantDialog';
import { VariantCard } from './classVariants/VariantCard';
import { Modal } from './Modals';
import './classVariants.css';

export function ClassVariantsModal({
  task: liveTask,
  title,
  stored,
  onStore,
  onClose,
  onOpenDocument,
}: {
  /** The task on the board now. The dialog follows it: when it stops being the task a set was made for, the set is stale. */
  task: ClassVariantsTask;
  /** The document's display title, printed over the answer key. */
  title: string;
  /** The set the document holds, read on every render: an undo on the board changes it while the dialog is open. */
  stored: ClassVariantsSet | null;
  /** Writes the set to the document (`null` forgets it). `settings` marks a change of the print choices alone. */
  onStore: (set: ClassVariantsSet | null, options?: { settings?: true }) => void | { payloadBytes: number; cloudFits: boolean };
  onClose: () => void;
  onOpenDocument?: (document: DocumentState) => void;
}): ReactNode {
  const dialog = useClassVariantDialog(liveTask, stored, onStore, onOpenDocument);
  const { settings, entries, found, plan, pages, stale, adding, busy, printable, countPrintReason, focusKey, lengths, unit } = dialog;
  const countErrorId = useId();
  const countPrintReasonId = useId();

  const sheetEntries = useMemo<SheetEntry[]>(
    () => (entries ?? []).map(({ variant }) => ({ variant, ...resolveVariant(variant) })),
    [entries],
  );

  // Goes to the card an own variant was added as, and leaves the focus on it.
  const cardRefs = useRef(new Map<string, HTMLLIElement>());
  const goTo = (key: string) => {
    const card = cardRefs.current.get(key);
    card?.scrollIntoView?.({ block: 'center' });
    card?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (focusKey === null || !entries) return;
    if (!cardRefs.current.has(focusKey)) return;
    goTo(focusKey);
    dialog.clearFocus();
  }, [focusKey, entries]);

  // One primary in the dialog at a time: the form's own submit while it is open, then the
  // search for a changed task while the stored set is stale, and otherwise the print.
  const printIsMain = !stale && !adding;

  return (
    <Modal title={tr('Варианты задачи')} onClose={onClose} wide className="class-variants">
      <OptionsBar dialog={dialog} countErrorId={countErrorId} printReasonId={countPrintReasonId} />
      <StatusBlocks dialog={dialog} stored={stored !== null} />
      <EditToolbar dialog={dialog} />

      {adding && entries ? (
        <ClassVariantAddForm lengths={lengths} unit={unit} submit={dialog.addOwn} onCancel={() => dialog.setAdding(false)} />
      ) : null}

      <NoticeCallout dialog={dialog} goTo={goTo} />

      {entries && found > 0 ? (
        <div className="class-variants__preview" role="region" aria-label={tr('Предварительный просмотр карточек')}>
          <ol className="class-variants__list">
            {entries.map((entry, index) => {
              const key = paramsKey(entry.variant.params);
              return (
                <VariantCard
                  key={`${entry.variant.number}-${key}`}
                  entry={entry}
                  sheet={sheetEntries[index]}
                  cautions={dialog.warningsByCard.get(key) ?? []}
                  busy={busy !== null}
                  withFigure={settings.drawing}
                  nameLine={settings.nameLine}
                  onOpen={dialog.canOpen ? () => dialog.openVariant(index) : undefined}
                  onReplace={() => dialog.replaceVariant(index)}
                  onRemove={() => dialog.removeVariant(index)}
                  register={(element) => {
                    if (element) cardRefs.current.set(key, element);
                    else cardRefs.current.delete(key);
                  }}
                />
              );
            })}
          </ol>
        </div>
      ) : null}

      <div className="modal__footer class-variants__footer">
        {countPrintReason ? (
          <p id={countPrintReasonId} role="status" className="class-variants__sum">
            {countPrintReason}
          </p>
        ) : null}
        {printable && settings.print !== 'answers' ? (
          <p className="class-variants__sum">{tr('На печать: карточек — {{0}}, листов A4 — {{1}}.', [plan.length, pages])}</p>
        ) : null}
        <Button variant={printIsMain ? 'primary' : 'default'} disabled={!printable} onClick={dialog.printNow}>
          {tr('Печать')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {tr('Закрыть')}
        </Button>
      </div>

      {printable
        ? createPortal(
            <div className="print-root">
              <ClassVariantSheets
                entries={sheetEntries}
                plan={plan}
                perPage={settings.perPage}
                withFigure={settings.drawing}
                nameLine={settings.nameLine}
                title={title}
                print={settings.print}
              />
            </div>,
            document.body,
          )
        : null}
    </Modal>
  );
}
