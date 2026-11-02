import { tr } from '../i18n/messages';
/**
 * The printed sheets of the problem variants: cards, four or two to an A4 page, and the teacher's answer key.
 *
 * What goes on paper is the teacher's choice (`print`): the cards and the answer key, the cards alone, or the key
 * alone. The cards are one for each variant in the order of the set, then the variants again when the teacher
 * repeats them to fill the count (`cardPlan`); a card always carries its variant's own number, so the answer key
 * (one row for each variant) matches it. More copies are the browser print dialog's «Copies». The sheets exist in `.print-root` (a portal on `document.body`, see `ClassVariantsModal`), laid out
 * by `classVariants.css` into complete A4 pages shared with the dialog's print preview.
 *
 * The statement is the resolved parts of the variant's own document, so point names with indices, units and
 * the scale `a` are the board's. The figure is the taskbook's orthographic drawing at a fixed size, in the
 * printer's ink: no numbers on it, hidden edges dashed.
 */

import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ClassVariantsPrint } from '../app/document';
import type { Projection } from '../geometry/project';
import type { StatementPart } from '../tasks/statement';
import type { ClassVariant } from '../tasks/classVariants';
import { AnswerDefinitions } from './AnswerDefinitions';
import { Formula } from './atoms';
import { exactVariantAnswer } from './classVariants/exactAnswer';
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
interface AnswerFragment extends SheetEntry {
  continued?: boolean;
}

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
export function AnswerCell({
  answer,
  print = false,
  decimals = false,
}: {
  answer: SheetEntry['answer'];
  print?: boolean;
  decimals?: boolean;
}): ReactNode {
  if (!answer) return '—';
  return (
    <>
      {/* Text-size fractions: a display fraction doubles the height of the row. */}
      {answer.answerText !== undefined ? <span>{answer.answerText} </span> : null}
      <Formula tex={(decimals ? answer.answerTex : exactVariantAnswer(answer.answerTex)).replace(/\\dfrac/g, '\\tfrac')} />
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
  decimals = false,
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
  decimals?: boolean;
}): ReactNode {
  const cards = print === 'answers' ? [] : plan.map((index) => entries[index]);
  const pages: SheetEntry[][] = [];
  for (let start = 0; start < cards.length; start += perPage) pages.push(cards.slice(start, start + perPage));
  const sheetRef = useRef<HTMLDivElement>(null);
  const [pagination, setPagination] = useState({ entries, title, decimals, pages: [entries] as readonly (readonly AnswerFragment[])[] });
  const answerPages =
    pagination.entries === entries && pagination.title === title && pagination.decimals === decimals ? pagination.pages : [entries];
  const fullSource = useRef<{ entries: readonly SheetEntry[]; title: string; decimals: boolean; node: HTMLElement } | null>(null);
  // The full source is captured before pagination. Font completion remeasures that same
  // source at the print area's physical width, outside the hidden print portal.
  useLayoutEffect(() => {
    if (print === 'cards' || !sheetRef.current) return;
    if (fullSource.current?.entries !== entries || fullSource.current.title !== title || fullSource.current.decimals !== decimals) {
      const node = sheetRef.current.querySelector<HTMLElement>('.class-answers')?.cloneNode(true) as HTMLElement | undefined;
      if (!node) return;
      fullSource.current = { entries, title, decimals, node };
    }
    const source = fullSource.current.node;
    let active = true;
    const paginate = () => {
      if (!active) return;
      const copy = source.cloneNode(true) as HTMLElement;
      copy.classList.add('class-sheets', 'class-variant-measure');
      copy.setAttribute('aria-hidden', 'true');
      Object.assign(copy.style, {
        position: 'fixed',
        left: '-10000px',
        top: '0',
        width: '190mm',
        padding: '0',
        border: '0',
        visibility: 'hidden',
        display: 'block',
      });
      const ruler = document.createElement('div');
      ruler.style.height = '275mm';
      copy.append(ruler);
      document.body.append(copy);
      const budget = ruler.getBoundingClientRect().height;
      const body = copy.querySelector('tbody')!;
      const rows = [...body.children] as HTMLTableRowElement[];
      const header = rows.length ? rows[0].getBoundingClientRect().top - copy.getBoundingClientRect().top : 0;
      const bottomBorder = Number.parseFloat(getComputedStyle(copy.querySelector('table')!).borderBottomWidth) || 0;
      const available = budget - header - bottomBorder;
      const pages: AnswerFragment[][] = [];
      let page: AnswerFragment[] = [],
        used = 0;
      const append = (entry: AnswerFragment, height: number) => {
        if (page.length && budget > 0 && used + height > available) {
          pages.push(page);
          page = [];
          used = 0;
        }
        page.push(entry);
        used += height;
      };
      for (const [index, entry] of entries.entries()) {
        const row = rows[index];
        if (!row) continue;
        body.replaceChildren(row);
        const height = row.getBoundingClientRect().height;
        const definitions = entry.answer?.answerDefinitions;
        if (budget <= 0 || height <= available || !definitions) {
          append(entry, height);
          continue;
        }
        // A long exact notation closure continues on another page without dropping any
        // row or splitting its formula. Only the presentation grouping is partitioned.
        const atoms = [...row.querySelectorAll('.answer-definitions__row')];
        if (atoms.length === 0) {
          append(entry, height);
          continue;
        }
        const measure = (start: number, end: number) => {
          const fragment = row.cloneNode(true) as HTMLElement;
          if (start > 0) {
            const continued = document.createElement('span');
            continued.className = 'class-answers__continued';
            continued.textContent = tr('продолжение');
            fragment.querySelector('th')?.append(continued);
          }
          [...fragment.querySelectorAll('.answer-definitions__row')].forEach((node, at) => {
            if (at < start || at >= end) node.remove();
          });
          fragment.querySelectorAll('.answer-definitions__block').forEach((block) => {
            if (!block.children.length) block.remove();
          });
          body.replaceChildren(fragment);
          return fragment.getBoundingClientRect().height;
        };
        let start = 0;
        while (start < atoms.length) {
          let end = start + 1,
            fragmentHeight = measure(start, end);
          while (end < atoms.length) {
            const nextHeight = measure(start, end + 1);
            if (nextHeight > available) break;
            end++;
            fragmentHeight = nextHeight;
          }
          let at = 0;
          const blocks = definitions.blocks.flatMap((block) => {
            const rows = block.rows.filter(() => {
              const keep = at >= start && at < end;
              at++;
              return keep;
            });
            return rows.length ? [{ ...block, rows }] : [];
          });
          append(
            { ...entry, continued: start > 0, answer: { ...entry.answer!, answerDefinitions: { ...definitions, blocks } } },
            fragmentHeight,
          );
          start = end;
        }
      }
      if (page.length) pages.push(page);
      copy.remove();
      setPagination({ entries, title, decimals, pages });
    };
    paginate();
    void document.fonts?.ready.then(paginate);
    document.fonts?.addEventListener('loadingdone', paginate);
    return () => {
      active = false;
      document.fonts?.removeEventListener('loadingdone', paginate);
    };
  }, [entries, title, decimals, print]);
  const answers = (page: readonly AnswerFragment[]): ReactNode => (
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
          {page.map((entry, index) => (
            <tr key={`${entry.variant.number}-${index}`}>
              <th scope="row">
                {entry.variant.number}
                {entry.continued ? <span className="class-answers__continued">{tr('продолжение')}</span> : null}
              </th>
              <td>{entry.givens.map((given) => `${given.label} = ${given.text}`).join('; ')}</td>
              <td>
                <AnswerCell answer={entry.answer} print decimals={decimals} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
  return (
    <div className="class-sheets" ref={sheetRef}>
      {pages.map((page, index) => (
        <section key={index} className={`class-sheet class-sheet--${perPage}`}>
          {page.map((entry, at) => (
            <ClassCard key={at} entry={entry} withFigure={withFigure} nameLine={nameLine} />
          ))}
        </section>
      ))}
      {print === 'cards' ? null : answerPages.map((page, index) => <Fragment key={index}>{answers(page)}</Fragment>)}
    </div>
  );
}
