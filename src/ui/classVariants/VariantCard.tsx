import type { ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import { looseAnswerText, teacherVariantWarningParts, type TeacherVariantWarning, type WarningPart } from '../../tasks/classVariants';
import type { SetEntry } from '../../tasks/classVariantsSet';
import { Button, Callout, Formula } from '../atoms';
import { AnswerDefinitions } from '../AnswerDefinitions';
import { AnswerCell, ClassCard, type SheetEntry } from '../ClassVariantSheets';

/** A warning of an own variant: the words, and the answers and values of its steps set as formulas. */
function WarningLine({ parts }: { parts: readonly WarningPart[] }): ReactNode {
  return (
    <p>
      {parts.map((part, index) =>
        typeof part === 'string' ? (
          <span key={index}>{part}</span>
        ) : (
          <span key={index}>
            {part.text !== undefined ? `${part.text} ` : ''}
            <Formula tex={part.tex} />
            <AnswerDefinitions definitions={part.definitions} />
          </span>
        ),
      )}
    </p>
  );
}

/** One variant on the screen, with the controls to edit it (none of which prints). */
export function VariantCard({
  entry,
  sheet,
  cautions,
  busy,
  withFigure,
  nameLine,
  onReplace,
  onOpen,
  onRemove,
  register,
}: {
  entry: SetEntry;
  sheet: SheetEntry;
  cautions: readonly TeacherVariantWarning[];
  busy: boolean;
  withFigure: boolean;
  nameLine: boolean;
  onReplace: () => void;
  onOpen?: () => void;
  onRemove: () => void;
  /** Hands the card's element to whoever scrolls to it. */
  register: (element: HTMLLIElement | null) => void;
}): ReactNode {
  const number = entry.variant.number;
  const loose = entry.variant.balance === 'loose';
  return (
    <li className="class-variant" tabIndex={-1} aria-label={tr('Вариант {{0}}', [number])} ref={register}>
      <div className="class-variant__bar">
        <span className="class-variant__tags">
          {entry.source === 'teacher' ? <span className="class-variant__chip">{tr('свой')}</span> : null}
          {loose ? <span className="class-variant__chip class-variant__chip--loose">{looseAnswerText(entry.variant)}</span> : null}
        </span>
        <span className="class-variant__actions">
          <Button variant="ghost" disabled={busy || !onOpen} ariaLabel={tr('Открыть вариант {{0}}', [number])} onClick={onOpen}>
            {tr('Открыть вариант')}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} ariaLabel={tr('Заменить вариант {{0}}', [number])} onClick={onReplace}>
            {tr('Заменить')}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} ariaLabel={tr('Убрать вариант {{0}}', [number])} onClick={onRemove}>
            {tr('Убрать')}
          </Button>
        </span>
      </div>
      <div className="class-sheets class-variant__paper">
        <ClassCard entry={sheet} withFigure={withFigure} nameLine={nameLine} />
      </div>
      <p className="class-variant__answer">
        <span className="class-variant__answer-label">{tr('Ответ')}: </span>
        <AnswerCell answer={sheet.answer} />
      </p>
      {cautions.length > 0 ? (
        <div className="class-variant__cautions">
          <Callout kind="warning">
            <p>
              <strong>{tr('Замечания к варианту {{0}}', [number])}</strong>
            </p>
            {cautions.map((caution, at) => (
              <WarningLine key={at} parts={teacherVariantWarningParts(caution)} />
            ))}
          </Callout>
        </div>
      ) : null}
    </li>
  );
}
