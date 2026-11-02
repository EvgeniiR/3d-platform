import type { ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import { hasRoom } from '../../tasks/classVariantsSet';
import { Button, Callout } from '../atoms';
import type { ClassVariantDialog } from './useClassVariantDialog';

/** The buttons over the cards: repeat the found variants, add an own one, search again, undo the last edit. */
export function EditToolbar({ dialog }: { dialog: ClassVariantDialog }): ReactNode {
  const { entries, stale, gap, found, busy, again, adding, viewSet, lengths, settings, canUndo } = dialog;
  if (!entries && !stale) return null;
  // One primary in the dialog at a time: the form's own submit while it is open, then the
  // search for a changed task while the stored set is stale, and otherwise the print.
  const searchIsMain = !adding;
  return (
    <div className="class-variants__toolbar">
      {entries && gap > 0 && found > 0 ? (
        <Button
          active={settings.repeat}
          disabled={found === 0 || busy !== null}
          onClick={() => dialog.applySettings({ repeat: !settings.repeat })}
        >
          {tr('Повторить найденные (ещё {{0}})', [gap])}
        </Button>
      ) : null}
      {entries ? (
        <Button
          disabled={!viewSet || !hasRoom(viewSet) || busy !== null || lengths.length === 0}
          onClick={() => dialog.setAdding(!adding)}
          ariaExpanded={adding}
        >
          {tr('Добавить свой вариант')}
        </Button>
      ) : null}
      {entries && !stale && (viewSet?.preservation || found === 0) ? (
        <Button disabled={busy !== null || again !== null} onClick={dialog.searchAgain}>
          {tr('Повторить поиск')}
        </Button>
      ) : null}
      {viewSet && !viewSet.preservation && !stale && found > 0 ? (
        <Button disabled={busy !== null || again !== null} onClick={dialog.searchAgain}>
          {tr('Подобрать заново с выбранным ходом')}
        </Button>
      ) : null}
      {stale ? (
        <Button variant={searchIsMain ? 'primary' : 'default'} disabled={busy !== null || again !== null} onClick={dialog.searchAgain}>
          {tr('Подобрать варианты для изменённой задачи')}
        </Button>
      ) : null}
      {canUndo ? (
        <Button variant="ghost" onClick={dialog.undoLast}>
          {tr('Отменить последнее изменение набора')}
        </Button>
      ) : null}
      {busy ? (
        <span className="class-variants__busy" aria-live="polite">
          {tr('Подбираем…')}
        </span>
      ) : null}
    </div>
  );
}

/** What the last edit did, or why it did nothing; its first line goes to the card it is about when there is one. */
export function NoticeCallout({ dialog, goTo }: { dialog: ClassVariantDialog; goTo: (key: string) => void }): ReactNode {
  const { notice } = dialog;
  if (!notice) return null;
  return (
    <div className="class-variants__status">
      <Callout kind={notice.tone === 'warning' ? 'warning' : 'info'} live="polite">
        {notice.lines.map((line, index) =>
          index === 0 && notice.jump !== undefined ? (
            <p key={index}>
              <Button size="sm" onClick={() => goTo(notice.jump!)}>
                {line}
              </Button>
            </p>
          ) : (
            <p key={index}>{line}</p>
          ),
        )}
      </Callout>
    </div>
  );
}
