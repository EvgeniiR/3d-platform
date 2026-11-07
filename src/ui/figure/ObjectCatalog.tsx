import { tr } from '../../i18n/messages';
/** The rows of the object list (the overview's Objects and Figure elements) with the visibility eye. */

import { type ReactNode, useId, useState } from 'react';
import type { Action, AppState } from '../../app/store';
import { Button } from '../atoms';
import { sameSelection, type SceneObjectSelections, type SceneObjectSelection } from '../../app/selection';
import { appearsAtStep, hideableRef, namedByStatement } from '../../app/visibility';
import { runObjectAction, visibilityAction } from '../../app/objectActions';
import type { CatalogGroup } from '../../app/catalogGroups';
import type { FigurePanelProps } from './types';

/**
 * The catalogue's eye. Open — the object is on the drawing, crossed out — it is taken off it;
 * the icon differs in shape, not only in colour, so that the difference reads at the board too.
 */
const SHOWN_EYE = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" />
  </svg>
);

const HIDDEN_EYE = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 5l16 14" />
    <path d="M9.5 6.1A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.7M6.2 8.1A17.4 17.4 0 0 0 2.5 12S6 18.5 12 18.5c1.2 0 2.3-.2 3.3-.6" />
  </svg>
);

/**
 * One group of the list: a caption and its rows. A built group is a plain caption that is always
 * open — the teacher's own objects are what the list is for; the figure's groups fold under a
 * toggle, collapsed by default.
 */
export function CatalogGroupView({
  group,
  state,
  open,
  onToggle,
  dispatch,
  onSelect,
  onHover,
  selected = [],
}: {
  group: CatalogGroup;
  selected?: SceneObjectSelections;
  state: AppState;
  /** Present for a foldable group; a group without it is always open. */
  open?: boolean;
  onToggle?: () => void;
  dispatch: (action: Action) => void;
  onSelect: (selection: SceneObjectSelection | null) => void;
  onHover: (selection: SceneObjectSelection | null) => void;
}): ReactNode {
  const shown = onToggle === undefined || open === true;
  return (
    <div className="catalog-group" data-catalog-group={group.id}>
      {onToggle ? (
        <button type="button" className="catalog-group__toggle" onClick={onToggle} aria-expanded={shown}>
          <span className={`chevron${shown ? ' chevron--open' : ''}`} aria-hidden="true" />
          <span>{group.title}</span>
          <span className="catalog-group__count">{group.rows.length}</span>
        </button>
      ) : (
        <div className="catalog-group__caption">
          <span>{group.title}</span>
          <span className="catalog-group__count">{group.rows.length}</span>
        </div>
      )}
      {shown ? (
        <div className="catalog-group__rows">
          {group.rows.map((row) => {
            /* The visibility switch takes its words and its prohibitions from the same
               action as the inspector and the context menu: «Скрыть точку» (Hide the
               point) here and there is one and the same action, not a similar button
               next to the list. */
            const visibility = visibilityAction(state, row.selection);
            const ref = hideableRef(state.scene, row.selection);
            const forced = Boolean(ref && ref.kind !== 'section' && namedByStatement(state, ref));
            const off = visibility?.active === true && !forced;
            // A construction the teacher's next step brings in is listed, but is not on the drawing yet.
            const later = ref ? appearsAtStep(state, ref) : null;
            return (
              <div className="object-row-line" key={row.key} data-hidden={off || later !== null ? 'true' : undefined}>
                <button
                  type="button"
                  className="object-row"
                  aria-pressed={selected.some((selection) => sameSelection(selection, row.selection))}
                  data-testid={row.testId}
                  onClick={() => onSelect(row.selection)}
                  // Hovering and focus show the object on the drawing: a list of two
                  // dozen names otherwise does not answer the question «which one is this».
                  onPointerEnter={() => onHover(row.selection)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(row.selection)}
                  onBlur={() => onHover(null)}
                >
                  <span
                    className={`object-row__icon object-row__icon--${group.kind}${row.variant ? ` object-row__icon--${row.variant}` : ''}`}
                    style={row.color ? { borderColor: row.color, color: row.color } : undefined}
                    aria-hidden="true"
                  />
                  <span className="object-row__copy">
                    <strong data-testid={row.titleTestId}>{row.title}</strong>
                    <small data-testid={row.detailTestId}>{row.detail}</small>
                    {/* A hidden object stays in the list and says so about itself: otherwise
                        there would be nothing to answer «where did point M go» with. */}
                    {off ? <small className="object-row__hidden">{tr('не на чертеже')}</small> : null}
                    {!off && later !== null ? <small className="object-row__hidden">{tr('появится на шаге {{0}}', [later])}</small> : null}
                    {forced && visibility?.active && visibility.hint ? (
                      <small className="object-row__visibility-reason">{visibility.hint}</small>
                    ) : null}
                    {row.error ? (
                      <small className={`object-row__error${row.warning ? ' object-row__error--warning' : ''}`}>
                        {row.warning ? '⚠ ' : ''}
                        {row.error}
                      </small>
                    ) : null}
                  </span>
                  <span aria-hidden="true">›</span>
                </button>
                {visibility ? (
                  <button
                    type="button"
                    className="object-row__eye hit-target"
                    data-testid="visibility-toggle"
                    // The state is carried by the caption itself — «Скрыть точку» or
                    // «Показать точку» (Hide / Show the point) — in the same words as in
                    // the inspector and the menu. `aria-pressed` next to a changing caption
                    // would be read aloud as «Показать точку, нажата» and only confuse.
                    aria-label={visibility.label}
                    title={visibility.hint ? `${visibility.label}. ${visibility.hint}` : visibility.label}
                    disabled={visibility.disabled}
                    onClick={() => runObjectAction(visibility.effect, dispatch)}
                  >
                    {off ? HIDDEN_EYE : SHOWN_EYE}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The figure's own vertices, edges and faces: a disclosure after the constructions, each group
 * folded until it is asked for. Local state on purpose — it is a reading aid, not preparation.
 */
export function FigureElements(
  props: Pick<FigurePanelProps, 'state' | 'dispatch' | 'onSelect' | 'onHover'> & { groups: CatalogGroup[]; searching?: boolean },
): ReactNode {
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState<Record<string, boolean>>({});
  const regionId = useId();
  const total = props.groups.reduce((sum, group) => sum + group.rows.length, 0);
  if (total === 0) return null;
  return (
    <div className="figure-elements">
      <Button
        variant="ghost"
        className="btn--row"
        ariaExpanded={open || props.searching}
        ariaControls={regionId}
        onClick={() => setOpen(!open)}
      >
        {tr('Элементы фигуры')}
      </Button>
      <div id={regionId} hidden={!open && !props.searching}>
        {open || props.searching
          ? props.groups.map((group) => (
              <CatalogGroupView
                key={group.id}
                group={group}
                state={props.state}
                open={props.searching || unfolded[group.id] === true}
                onToggle={() => setUnfolded((current) => ({ ...current, [group.id]: !(current[group.id] === true) }))}
                dispatch={props.dispatch}
                onSelect={props.onSelect}
                onHover={props.onHover}
              />
            ))
          : null}
      </div>
    </div>
  );
}
