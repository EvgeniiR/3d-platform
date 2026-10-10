import { tr } from '../i18n/messages';
/**
 * The printed sheets of the class variants: cards, four or two to an A4 page, and the teacher's answer key.
 *
 * One component serves both places it appears. In the dialog it is the preview inside a scrolling box; in
 * `.print-root` (a portal on `document.body`, see `ClassVariantsModal`) the same markup is laid out by
 * `classVariants.css` into pages. What the teacher sees in the preview is therefore what comes out of the
 * printer, not a second drawing of it.
 *
 * The statement is the resolved parts of the variant's own document, so point names with indices, units and
 * the scale `a` are the board's. The figure is the taskbook's orthographic drawing at a fixed size, in the
 * printer's ink: no numbers on it, hidden edges dashed.
 */

import { Fragment, type ReactNode } from 'react';
import type { Projection } from '../geometry/project';
import type { StatementPart } from '../tasks/statement';
import type { ClassVariant } from '../tasks/classVariants';
import { Formula } from './atoms';
import { FigureDrawing } from './TaskFigurePreview';

/** A variant with everything a card and the answer key show, resolved once for both the preview and the print. */
export interface SheetEntry {
  variant: ClassVariant;
  parts: StatementPart[];
  /** `null` when the figure has nothing to draw. */
  drawing: Projection | null;
  givens: { label: string; text: string }[];
  answer: { answerTex: string; answerText?: string } | null;
}

export type CardsPerPage = 2 | 4;

/** The figure's box on a card, in CSS pixels at 96 dpi: 70 × 55 mm. The stylesheet sizes the SVG to the same millimetres. */
const FIGURE_BOX = { width: 265, height: 208 };

/**
 * Who gets which variant. Seat `i` (0-based) takes variant `i mod k`, so every variant is dealt out evenly
 * and neighbours (seat `i`, `i + 1`) never share one while there are at least two.
 */
export function variantOfSeat(seat: number, found: number): number {
  return seat % found;
}

function Card({ entry, withFigure }: { entry: SheetEntry; withFigure: boolean }): ReactNode {
  const figure = withFigure ? entry.drawing : null;
  return (
    <article className="class-card" data-variant={entry.variant.number}>
      <header className="class-card__head">
        <h3 className="class-card__number">{tr("Вариант {{0}}", [entry.variant.number])}</h3>
        <p className="class-card__name">{tr("Фамилия, имя")}<span className="class-card__rule" /></p>
      </header>
      <div className="class-card__body">
        <p className="class-card__statement">
          {entry.parts.map((part) => <Fragment key={part.id}>{part.text}</Fragment>)}
        </p>
        {figure ? (
          <FigureDrawing
            drawing={figure}
            width={FIGURE_BOX.width}
            height={FIGURE_BOX.height}
            label={tr("Чертёж к варианту {{0}}", [entry.variant.number])}
            className="class-card__figure"
          />
        ) : null}
      </div>
    </article>
  );
}

export function ClassVariantSheets({ entries, count, perPage, withFigure, title }: {
  entries: readonly SheetEntry[];
  /** The size of the class: how many cards. */
  count: number;
  perPage: CardsPerPage;
  withFigure: boolean;
  /** The task's own title, over the answer key. */
  title: string;
}): ReactNode {
  const seats = Array.from({ length: count }, (_, seat) => entries[variantOfSeat(seat, entries.length)]);
  const pages: SheetEntry[][] = [];
  for (let start = 0; start < seats.length; start += perPage) pages.push(seats.slice(start, start + perPage));
  return (
    <div className="class-sheets">
      {pages.map((page, index) => (
        <section key={index} className={`class-sheet class-sheet--${perPage}`}>
          {page.map((entry, seat) => <Card key={seat} entry={entry} withFigure={withFigure} />)}
        </section>
      ))}
      <section className="class-answers">
        <h2 className="class-answers__heading">{tr("Ответы для учителя")}</h2>
        {title ? <p className="class-answers__task">{title}</p> : null}
        <table className="class-answers__table">
          <thead>
            <tr>
              <th scope="col">{tr("Вариант")}</th>
              <th scope="col">{tr("Данные")}</th>
              <th scope="col">{tr("Ответ")}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.variant.number}>
                <th scope="row">{entry.variant.number}</th>
                <td>{entry.givens.map((given) => `${given.label} = ${given.text}`).join('; ')}</td>
                <td>
                  {entry.answer ? <>
                    {/* Text-size fractions: a display fraction doubles the height of the row. */}
                    {entry.answer.answerText !== undefined ? <span>{entry.answer.answerText} </span> : null}
                    <Formula tex={entry.answer.answerTex.replace(/\\dfrac/g, '\\tfrac')} />
                  </> : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
