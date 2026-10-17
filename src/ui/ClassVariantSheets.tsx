import { tr } from '../i18n/messages';
/**
 * The printed sheets of the problem variants: cards, four or two to an A4 page, and the teacher's answer key.
 *
 * What goes on paper is the teacher's choice (`print`): the cards and the answer key, the cards alone, or the key
 * alone. The cards are one for each variant in the order of the set, then the variants again when the teacher
 * repeats them to fill the count (`cardPlan`); a card always carries its variant's own number, so the answer key
 * (one row for each variant) matches it. More copies are the browser print dialog's «Copies». The sheets exist in `.print-root` (a portal on `document.body`, see `ClassVariantsModal`), laid out
 * by `classVariants.css` into pages. The dialog's own preview is not these sheets but the distinct variants, each
 * drawn by the same `ClassCard` with the controls that edit it, so a card looks on the screen as it does on paper.
 *
 * The statement is the resolved parts of the variant's own document, so point names with indices, units and
 * the scale `a` are the board's. The figure is the taskbook's orthographic drawing at a fixed size, in the
 * printer's ink: no numbers on it, hidden edges dashed.
 */

import { Fragment, type ReactNode } from 'react';
import type { ClassVariantsPrint } from '../app/document';
import type { Projection } from '../geometry/project';
import type { StatementPart } from '../tasks/statement';
import type { ClassVariant } from '../tasks/classVariants';
import { AnswerDefinitions } from './AnswerDefinitions';
import { Formula } from './atoms';
import { FigureDrawing } from './TaskFigurePreview';

/** A variant with everything a card and the answer key show, resolved once for both the preview and the print. */
export interface SheetEntry {
  variant: ClassVariant;
  parts: StatementPart[];
  /** `null` when the figure has nothing to draw. */
  drawing: Projection | null;
  givens: { label: string; text: string }[];
  answer: Pick<ClassVariant, 'answerTex' | 'answerText' | 'answerDefinitions'> | null;
}

export type CardsPerPage = 2 | 4;

/** The figure's box on a card, in CSS pixels at 96 dpi: 70 × 55 mm. The stylesheet sizes the SVG to the same millimetres. */
const FIGURE_BOX = { width: 265, height: 208 };

/** One card: the number, a line for the name, the statement and, when asked, the figure. */
export function ClassCard({
  entry,
  withFigure,
  nameLine = true,
}: {
  entry: SheetEntry;
  withFigure: boolean;
  nameLine?: boolean;
}): ReactNode {
  const figure = withFigure ? entry.drawing : null;
  return (
    <article className="class-card" data-variant={entry.variant.number}>
      <header className="class-card__head">
        <h3 className="class-card__number">{tr('Вариант {{0}}', [entry.variant.number])}</h3>
        {nameLine ? (
          <p className="class-card__name">
            {tr('Фамилия, имя')}
            <span className="class-card__rule" />
          </p>
        ) : null}
      </header>
      <div className="class-card__body">
        <p className="class-card__statement">
          {entry.parts.map((part) => (
            <Fragment key={part.id}>{part.text}</Fragment>
          ))}
        </p>
        {figure ? (
          <FigureDrawing
            drawing={figure}
            width={FIGURE_BOX.width}
            height={FIGURE_BOX.height}
            label={tr('Чертёж к варианту {{0}}', [entry.variant.number])}
            className="class-card__figure"
          />
        ) : null}
      </div>
    </article>
  );
}

/** The answer of a variant: the words of an answer in words, then the formula. */
export function AnswerCell({ answer, print = false }: { answer: SheetEntry['answer']; print?: boolean }): ReactNode {
  if (!answer) return '—';
  return (
    <>
      {/* Text-size fractions: a display fraction doubles the height of the row. */}
      {answer.answerText !== undefined ? <span>{answer.answerText} </span> : null}
      <Formula tex={answer.answerTex.replace(/\\dfrac/g, '\\tfrac')} />
      <AnswerDefinitions definitions={answer.answerDefinitions} print={print} />
    </>
  );
}

export function ClassVariantSheets({
  entries,
  plan,
  perPage,
  withFigure,
  nameLine,
  title,
  print,
}: {
  entries: readonly SheetEntry[];
  /** The variant on each card (`cardPlan`): indexes into `entries`. */
  plan: readonly number[];
  perPage: CardsPerPage;
  withFigure: boolean;
  nameLine: boolean;
  /** The task's own title, over the answer key. */
  title: string;
  print: ClassVariantsPrint;
}): ReactNode {
  const cards = print === 'answers' ? [] : plan.map((index) => entries[index]);
  const pages: SheetEntry[][] = [];
  for (let start = 0; start < cards.length; start += perPage) pages.push(cards.slice(start, start + perPage));
  return (
    <div className="class-sheets">
      {pages.map((page, index) => (
        <section key={index} className={`class-sheet class-sheet--${perPage}`}>
          {page.map((entry, at) => (
            <ClassCard key={at} entry={entry} withFigure={withFigure} nameLine={nameLine} />
          ))}
        </section>
      ))}
      {print === 'cards' ? null : (
        <section className="class-answers">
          <h2 className="class-answers__heading">{tr('Ответы для учителя')}</h2>
          {title ? <p className="class-answers__task">{title}</p> : null}
          <table className="class-answers__table">
            <thead>
              <tr>
                <th scope="col">{tr('Вариант')}</th>
                <th scope="col">{tr('Данные')}</th>
                <th scope="col">{tr('Ответ')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.variant.number}>
                  <th scope="row">{entry.variant.number}</th>
                  <td>{entry.givens.map((given) => `${given.label} = ${given.text}`).join('; ')}</td>
                  <td>
                    <AnswerCell answer={entry.answer} print />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
