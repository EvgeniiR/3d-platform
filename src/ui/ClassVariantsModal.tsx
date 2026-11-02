import { tr } from '../i18n/messages';
/** Collection and print preparation share one command model and one checked variant set. */

import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type ClassVariantsSet, type DocumentState } from '../app/document';
import type { ClassVariantsTask } from '../tasks/classVariants';
import { paramsKey, storedVariantKey } from '../tasks/classVariantsSet';
import { Button } from './atoms';
import { ClassVariantAddForm } from './ClassVariantAddForm';
import { ClassVariantSheets, type SheetEntry } from './ClassVariantSheets';
import { EditToolbar, NoticeCallout } from './classVariants/EditToolbar';
import { PrintPreview } from './classVariants/PrintPreview';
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
  const [view, setView] = useState({
    task: liveTask,
    stage: 'collection' as 'collection' | 'printing',
    expanded: new Set<string>(),
    answers: new Set<string>(),
  });
  if (view.task !== liveTask) setView({ task: liveTask, stage: 'collection', expanded: new Set(), answers: new Set() });
  const currentView =
    view.task === liveTask ? view : { ...view, stage: 'collection' as const, expanded: new Set<string>(), answers: new Set<string>() };
  const stage = currentView.stage;
  const toggle = (field: 'expanded' | 'answers', key: string) =>
    setView((previous) => {
      const values = new Set(previous[field]);
      if (values.has(key)) values.delete(key);
      else values.add(key);
      return { ...previous, [field]: values };
    });
  const countErrorId = useId();
  const countPrintReasonId = useId();

  const sheetEntries = useMemo<SheetEntry[]>(
    () => (entries ?? []).map(({ variant }) => ({ variant, ...resolveVariant(variant) })),
    [entries],
  );

  // Goes to the card an own variant was added as, and leaves the focus on it.
  const cardRefs = useRef(new Map<string, HTMLTableRowElement>());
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
      <p className="class-variants__stage" aria-live="polite">
        {stage === 'collection' ? tr('1. Подберите и проверьте варианты') : tr('2. Настройте печать')}
      </p>
      <OptionsBar dialog={dialog} countErrorId={countErrorId} printReasonId={countPrintReasonId} stage={stage} />
      {stage === 'collection' ? (
        <>
          <StatusBlocks dialog={dialog} stored={stored !== null} />
          <EditToolbar dialog={dialog} />

          {adding && entries ? (
            <ClassVariantAddForm lengths={lengths} unit={unit} submit={dialog.addOwn} onCancel={() => dialog.setAdding(false)} />
          ) : null}

          <NoticeCallout dialog={dialog} goTo={goTo} />

          {entries && found > 0 ? (
            <div className="class-variants__preview" role="region" aria-label={tr('Предварительный просмотр карточек')}>
              <table className="class-variants__comparison">
                <thead>
                  <tr>
                    <th scope="col">{tr('Вариант')}</th>
                    {sheetEntries[0].givens.map((given, index) => (
                      <th scope="col" key={index}>
                        {given.label}
                      </th>
                    ))}
                    <th scope="col">{tr('Действия')}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => {
                    const key = paramsKey(entry.variant.params);
                    const displayKey = storedVariantKey(entry.variant);
                    return (
                      <VariantCard
                        key={`${entry.variant.number}-${displayKey}`}
                        entry={entry}
                        sheet={sheetEntries[index]}
                        cautions={dialog.warningsByCard.get(key) ?? []}
                        busy={busy !== null}
                        withFigure={true}
                        nameLine={false}
                        expanded={currentView.expanded.has(displayKey)}
                        answerVisible={currentView.answers.has(displayKey)}
                        onExpand={() => toggle('expanded', displayKey)}
                        onReveal={() => toggle('answers', displayKey)}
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
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      ) : printable ? (
        <PrintPreview>
          <ClassVariantSheets
            entries={sheetEntries}
            plan={plan}
            perPage={settings.perPage}
            withFigure={settings.drawing}
            nameLine={settings.nameLine}
            title={title}
            print={settings.print}
            decimals={settings.decimals}
          />
        </PrintPreview>
      ) : (
        <StatusBlocks dialog={dialog} stored={stored !== null} />
      )}

      <div className="modal__footer class-variants__footer">
        {countPrintReason ? (
          <p id={countPrintReasonId} role="status" className="class-variants__sum">
            {countPrintReason}
          </p>
        ) : null}
        {stage === 'printing' && printable && settings.print !== 'answers' ? (
          <p className="class-variants__sum">{tr('На печать: карточек — {{0}}, листов A4 с карточками — {{1}}.', [plan.length, pages])}</p>
        ) : null}
        {stage === 'collection' ? (
          <Button
            variant={printIsMain ? 'primary' : 'default'}
            disabled={!printable || adding}
            onClick={() => setView((previous) => ({ ...previous, stage: 'printing' }))}
          >
            {tr('Настроить печать')}
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setView((previous) => ({ ...previous, stage: 'collection' }))}>
              {tr('Назад к вариантам')}
            </Button>
            <Button variant="primary" disabled={!printable} onClick={dialog.printNow}>
              {tr('Печать')}
            </Button>
          </>
        )}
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
                decimals={settings.decimals}
              />
            </div>,
            document.body,
          )
        : null}
    </Modal>
  );
}
