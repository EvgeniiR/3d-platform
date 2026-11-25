import { memo, useEffect, useId, useRef, useState, type MouseEvent, type Ref } from 'react';
import { appLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import type { NextPress, ShellView } from '../engine/player';
import type { Tier } from '../engine/tier';
import type { PresentationText, Table, TableRow, Theme, Topic } from '../engine/topic';
import { typeset } from './typeset';

/** A sentence as the class reads it: translated, then set. */
const shown = (message: PresentationText) =>
  typeset(typeof message === 'string' ? tr(message) : tr(message.source, message.values), appLocale());

function Parts({
  parts,
  entries,
  view,
  onPart,
}: {
  parts: readonly string[];
  entries: readonly (number | undefined)[];
  view: ShellView;
  onPart(part: number): void;
}) {
  const list = (
    <ol className="present__parts">
      {parts.map((part, index) => {
        const clickable = entries[index] !== undefined;
        const current = index === view.part ? 'step' : undefined;
        const status = current ? ' present__part--now' : view.progress[index] === 1 ? ' present__part--done' : '';
        return (
          <li key={part} className={`present__part${status}`} aria-current={clickable ? undefined : current}>
            {clickable ? (
              <button
                type="button"
                className="present__part-button"
                disabled={!view.canGoToPart}
                aria-current={current}
                onClick={() => onPart(index)}
              >
                {tr(part)}
              </button>
            ) : (
              tr(part)
            )}
            <i aria-hidden="true" className="present__part-bar" style={{ width: `${view.progress[index] * 100}%` }} />
          </li>
        );
      })}
    </ol>
  );
  if (!entries.some((index) => index !== undefined)) return list;
  return (
    <nav className="present__part-navigation" aria-label={tr('Части презентации')}>
      {list}
    </nav>
  );
}

function Title({ view }: { view: ShellView }) {
  const answer = view.answer === null ? '' : shown(view.answer);
  return (
    <>
      <h1 className="present__question" style={{ opacity: view.questionOpacity }}>
        {view.question === null ? '' : shown(view.question)}
      </h1>
      {view.waiting === null ? (
        <p className="present__answer" style={{ opacity: view.answerOpacity }}>
          {answer}
        </p>
      ) : (
        <p className="present__answer present__answer--waiting" style={{ opacity: view.waitingOpacity }}>
          {shown(view.waiting)}
        </p>
      )}
    </>
  );
}

/** Before and after, in the row's own colour. They fade in with the name of the row. */
const DRAWINGS: Readonly<Record<NonNullable<TableRow['drawing']>, readonly string[]>> = {
  shape: ['M4 7H26V29H4Z', 'M66 18L74 4H90L98 18L90 32H74Z'],
  crossing: ['M4 5L28 31M28 5L4 31', 'M66 4L84 32M80 4L98 32'],
};

function Drawing({ kind }: { kind: NonNullable<TableRow['drawing']> }) {
  return (
    <svg className="present__drawing" viewBox="0 0 102 36" aria-hidden="true">
      {DRAWINGS[kind].map((d) => (
        <path key={d} d={d} />
      ))}
      <path className="present__drawing-arrow" d="M38 18H54M49 13L54 18L49 23" />
    </svg>
  );
}

function Row({ row }: { row: TableRow }) {
  const className = `present__row${row.marked ? ' present__row--marked' : ''}${row.ratio ? ' present__row--ratio' : ''}`;
  return (
    <>
      <div className={className} data-row={row.id}>
        <div className="present__row-name">
          {shown(row.name)}
          {row.drawing && <Drawing kind={row.drawing} />}
        </div>
        {row.marked && (
          <div className="present__row-values">
            <svg className="present__slot" />
            <b className="present__value" />
            <i className="present__arrow">→</i>
            <svg className="present__slot present__slot--second" />
            <b className="present__value present__value--second" />
          </div>
        )}
      </div>
      {row.note && <p className="present__note">{shown(row.note)}</p>}
    </>
  );
}

/**
 * The table stands in its place from the first frame, with its rows empty. It renders once: from
 * then on the stage writes into its rows, and React has nothing to say about their contents.
 */
const Rail = memo(function Rail({ table, rail }: { table: Table; rail: Ref<HTMLElement> }) {
  return (
    <aside ref={rail} className="present__rail">
      <p className="present__condition">{tr(table.condition)}</p>
      {table.columns.map((column) => (
        <section key={column.id} className={`present__column present__column--${column.id}`}>
          <h2 className="present__column-title">{tr(column.title)}</h2>
          {column.rows.map((row) => (
            <Row key={row.id} row={row} />
          ))}
        </section>
      ))}
    </aside>
  );
});

/** Next says what a press on it does: a hold and a playing step are not the step after. */
const NEXT_WORDS: Readonly<Record<NextPress, string>> = { next: 'Дальше', skip: 'Пропустить', check: 'Проверить', forward: 'Вперёд' };

interface Actions {
  onBack(): void;
  onNext(): void;
  onReturn(): void;
  onBranch(id: string): void;
  onPart(part: number): void;
  onTheme(): void;
  onTier(): void;
}

function LeaveShow() {
  useEffect(() => {
    const address = new URL(location.href);
    address.hash = '';
    const visit = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    // Only a fresh navigation from this application's library opens a separate show tab.
    // The entry keeps its origin across reloads without giving the tab access to its opener.
    if (visit?.type === 'navigate' && document.referrer === address.href && history.state?.libraryShow !== location.hash) {
      history.replaceState({ ...history.state, libraryShow: location.hash }, '');
    }
  }, []);

  const leave = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (history.state?.libraryShow === location.hash) window.close();
    // The link also works in a direct visit or when the browser keeps this tab open.
  };
  return (
    <a className="present__button present__leave" href="#" onClick={leave}>
      {tr('Выйти из показа')}
    </a>
  );
}

function Controls({
  topic,
  theme,
  wanted,
  view,
  actions,
}: {
  topic: Topic;
  theme: Theme;
  wanted: Tier;
  view: ShellView;
  actions: Actions;
}) {
  const workspace = !view.canGoNext && view.atRest && !view.inBranch ? topic.workspace : undefined;
  return (
    <nav className="present__nav">
      <LeaveShow />
      <button type="button" className="present__button" hidden={!view.canGoBack} onClick={actions.onBack}>
        {tr('Назад')}
      </button>
      <div className="present__branches">
        {view.inBranch && (
          <button type="button" className="present__button" onClick={actions.onReturn}>
            {tr('Вернуться')}
          </button>
        )}
        {view.branches.map((id) => (
          <button key={id} type="button" className="present__button" onClick={() => actions.onBranch(id)}>
            {tr(topic.branches[id].label)}
          </button>
        ))}
      </div>
      <button type="button" className="present__button present__button--quiet" onClick={actions.onTier}>
        {tr(wanted === 'low' ? 'Полная графика' : 'Простая графика')}
      </button>
      <button type="button" className="present__button present__button--quiet" onClick={actions.onTheme}>
        {tr(theme === 'dark' ? 'Светлый класс' : 'Тёмный класс')}
      </button>
      {workspace ? (
        // Leaving the route reloads the page (`src/main.tsx`), and the workspace takes it from there.
        <a className="present__button present__button--next present__exit" href={workspace}>
          {tr('Открыть пример в рабочей области')}
        </a>
      ) : (
        <button
          type="button"
          className={`present__button present__button--next${view.played === null ? '' : ' present__button--playing'}`}
          hidden={!view.canGoNext}
          aria-disabled={view.nextHeld}
          onClick={actions.onNext}
        >
          {/*
            One element under every word: the focus, the keyboard and a finger stay on it. The fill is drawn on the frames the show draws
            anyway, so nothing moves at a rest or a hold. It is hidden from assistive technology: the children of a button are not read as
            roles of their own, and the word already says that the step is still playing.
          */}
          <i className="present__next-fill" aria-hidden="true" style={{ transform: `scaleX(${view.played ?? 0})` }} />
          <span className="present__next-word">{tr(NEXT_WORDS[view.nextPress])}</span>
        </button>
      )}
    </nav>
  );
}

interface ShellProps {
  topic: Topic;
  partEntries: readonly (number | undefined)[];
  theme: Theme;
  view: ShellView;
  tier: Tier;
  wanted: Tier;
  actions: Actions;
  rail: Ref<HTMLElement>;
}

export function Shell({ topic, partEntries, theme, view, tier, wanted, actions, rail }: ShellProps) {
  const [guideOpen, setGuideOpen] = useState(false);
  const guideId = useId();
  const guideButton = useRef<HTMLButtonElement>(null);
  const hasNavigation = partEntries.some((index) => index !== undefined);
  useEffect(() => {
    if (!guideOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setGuideOpen(false);
      guideButton.current?.focus();
    };
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.present__guide-toggle, .present__guide')) return;
      setGuideOpen(false);
    };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', dismissOutside);
    window.addEventListener('focusin', dismissOutside);
    return () => {
      window.removeEventListener('keydown', close);
      window.removeEventListener('pointerdown', dismissOutside);
      window.removeEventListener('focusin', dismissOutside);
    };
  }, [guideOpen]);

  return (
    <>
      <header
        className={`present__title${hasNavigation || topic.guide ? ' present__title--navigable' : ''}`}
        data-step={view.stepId}
        data-entry={view.entering}
        data-rest={view.atRest}
        data-holding={view.holding}
        data-tier={tier}
      >
        <div className="present__heading">
          <Parts
            parts={topic.parts}
            entries={partEntries}
            view={view}
            onPart={(part) => {
              setGuideOpen(false);
              actions.onPart(part);
            }}
          />
          {topic.guide && (
            <button
              ref={guideButton}
              type="button"
              className="present__guide-toggle"
              aria-expanded={guideOpen}
              aria-controls={guideId}
              onClick={() => setGuideOpen((open) => !open)}
            >
              {tr('О занятии')}
            </button>
          )}
        </div>
        <Title view={view} />
      </header>
      {topic.guide && (
        <section className="present__guide" id={guideId} aria-label={tr('О занятии')} hidden={!guideOpen}>
          <dl>
            <dt>{tr('Что нужно знать')}</dt>
            <dd>{shown(topic.guide.prerequisites)}</dd>
            <dt>{tr('Чему научимся')}</dt>
            <dd>{shown(topic.guide.outcomes)}</dd>
          </dl>
        </section>
      )}
      <Rail rail={rail} table={topic.table} />
      <Controls topic={topic} theme={theme} wanted={wanted} view={view} actions={actions} />
    </>
  );
}
