import { tr } from '../../i18n/messages';
/** The action buttons of an inspector: grouped by mathematical result, or a flat list, and the visible appearance controls. */

import { type ReactNode, isValidElement, useContext, useId, useState } from 'react';
import { Button, ExplainToggle, Explanation, useExplanation, type ExplanationState } from '../atoms';
import { cssColor, SEGMENT_COLORS, segmentColor, type SegmentColor } from '../../scene/palette';
import { actionGroup, type ObjectAction } from '../../app/objectActions';
import { InspectorMeasurementContext, MeasureReveal, PanelDisclosure } from './panelParts';

/** The words over the inspector's sections. The several-object heading is shared with the multi-object inspector. */
const ACTION_GROUP_HEADINGS = {
  construct: tr('Построить'),
  points: tr('Точки и проекции'),
  coordinates: tr('Система координат', [], undefined, 'lesson.frame'),
  lines: tr('Прямые и отрезки'),
  triangle: tr('Треугольник'),
  sections: tr('Сечения'),
  planes: tr('Плоскости'),
  marks: tr('Отметки на чертеже'),
  bodies: tr('Тела'),
  find: tr('Задать задачу'),
  view: tr('Показать', [], undefined, 'actions.view'),
};
export const ACTION_GROUP_ORDER = [
  'construct',
  'find',
  'points',
  'coordinates',
  'lines',
  'triangle',
  'sections',
  'planes',
  'marks',
  'bodies',
  'view',
] as const;
const FOLDED_ACTION_GROUPS = new Set(['points', 'coordinates', 'lines', 'triangle', 'sections', 'planes', 'marks', 'bodies']);

/** Folded groups that are not listed at all while none of their entries can run. */
const ONLY_WHERE_RUNNABLE: ReadonlySet<string> = new Set(['planes', 'marks']);

/** Presentation only: the catalogue still owns every command and its guards. */
export function inspectorActionGroup(action: ObjectAction): ActionGroupName {
  return action.id === 'section-points' ? 'construct' : actionGroup(action);
}

function foldedGroup(action: ObjectAction): ActionGroupName {
  const group = inspectorActionGroup(action);
  return group === 'triangle' ? 'points' : group;
}

function ActionEntry({
  action,
  armedActionId,
  showHint,
  onRun,
}: {
  action: ObjectAction;
  armedActionId?: string | null;
  /** The hint stands under the button: the reason it is unavailable, or a state, or the open "?". */
  showHint: boolean;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  return (
    <span className="object-action-entry">
      <Button
        variant={action.danger ? 'danger' : action.primary ? 'primary' : 'ghost'}
        active={action.active || action.id === armedActionId}
        disabled={action.disabled}
        /* The fixed introduction lights the construction it is teaching, and it names it
           by the action's own id rather than by a selector that would have to be kept in
           step with this markup. */
        practiceTarget={action.id}
        onClick={() => onRun(action)}
      >
        {action.label}
      </Button>
      {action.hint && showHint ? <p className="hint hint--tight">{action.hint}</p> : null}
    </span>
  );
}

/**
 * One section of the inspector's action list: a heading, its buttons, and one "?" for what the
 * buttons do. The explanation lists «<label> — <what it does>» for every button that has a
 * description; a hint that is a status (why a button is unavailable, a state of the
 * construction) stays under its own button.
 */
function ActionGroupSection({
  group,
  heading,
  items,
  armedActionId,
  onRun,
}: {
  group: ActionGroupName;
  /** Omitted where the controls or the enclosing disclosure already name the group. */
  heading: string | null;
  items: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  const explanation = useExplanation();
  const described = items.filter((action) => action.hint && !isActionNote(action));
  return (
    <section className="action-group" data-action-group={group}>
      {heading !== null || described.length > 0 ? (
        <div className="action-group__head">
          {heading !== null ? <h4 className="action-group__title">{heading}</h4> : null}
          {described.length > 0 ? (
            <ExplainToggle
              explanation={explanation}
              subject={
                heading ?? (group === 'appearance' || group === 'remove' ? tr('Оформление и видимость') : ACTION_GROUP_HEADINGS[group])
              }
            />
          ) : null}
        </div>
      ) : null}
      <Explanation explanation={explanation}>
        <ul className="action-group__explanation hint hint--tight">
          {described.map((action) => (
            <li key={action.id}>
              <strong>{action.label}</strong> — {action.hint}
            </li>
          ))}
        </ul>
      </Explanation>
      {items
        .filter((action) => !action.compact)
        .map((action) => (
          <ActionEntry key={action.id} action={action} armedActionId={armedActionId} showHint={isActionNote(action)} onRun={onRun} />
        ))}
      {(['plane', 'axis', 'parallel'] as const).map((row) => (
        <CompactRow
          key={row}
          row={row}
          items={items.filter((action) => action.compact?.row === row)}
          armedActionId={armedActionId}
          onRun={onRun}
        />
      ))}
    </section>
  );
}

/** What a row of compact buttons is called: the words before the buttons and the name of the group for a screen reader. */
const COMPACT_ROW_LABELS = {
  plane: tr('Проекция на плоскость'),
  axis: tr('Проекция на ось'),
  parallel: tr('Плоскость через точку параллельно'),
};

/**
 * Sibling actions that differ in one letter (a projection onto Oxy, Oyz, Ozx; onto Ox, Oy, Oz),
 * drawn as one labelled row of short buttons. Each keeps the full phrase as its accessible name.
 * The reason a button is unavailable stands under the row, short and without hover, beside the
 * button's own short name.
 */
function CompactRow({
  row,
  items,
  armedActionId,
  onRun,
}: {
  row: 'plane' | 'axis' | 'parallel';
  items: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  if (items.length === 0) return null;
  const reasons = items.filter((action) => action.disabled && action.hint);
  return (
    <div className="action-row" role="group" aria-label={COMPACT_ROW_LABELS[row]}>
      <span className="action-row__label">{COMPACT_ROW_LABELS[row]}:</span>
      <div className="action-row__buttons">
        {items.map((action) => (
          <span key={action.id} className="object-action-entry">
            <Button
              variant="ghost"
              active={action.active || action.id === armedActionId}
              disabled={action.disabled}
              practiceTarget={action.id}
              ariaLabel={action.label}
              title={action.label}
              onClick={() => onRun(action)}
            >
              {action.compact?.short}
            </Button>
          </span>
        ))}
      </div>
      {reasons.length > 0 ? (
        <ul className="action-row__reasons hint hint--tight">
          {reasons.map((action) => (
            <li key={action.id}>
              <strong>{action.compact?.short}</strong> — {action.hint}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type ActionGroupName = ReturnType<typeof actionGroup>;

/**
 * The object's action buttons. The inspector does not compose the list: `objectActions`
 * computes it from the scene, and the context menu reads the very same list; here it is only
 * drawn — grouped by what the actions are about (`actionGroup`), or flat.
 *
 * Immediate constructions stay open; further constructions are disclosed by mathematical
 * result. Questions and view commands have their own headings. An active guided action opens
 * its group. A selected set lists what can run now under headings and folds the refusals, each with its reason.
 */
export function ObjectActionButtons({
  actions,
  armedActionId,
  grouped = false,
  headed = false,
  extras,
  taughtAction,
  openGroups,
  help,
  onRun,
}: {
  actions: readonly ObjectAction[];
  /** The flat list's "?": an action's hint says either why it is unavailable (always on screen) or what it does (only while this is open). */
  help?: ExplanationState;
  /** The action whose request is running: its button stays lit while it waits. */
  armedActionId?: string | null;
  grouped?: boolean;
  /**
   * A chosen set of objects: the entries that can run stand open under their headings and the
   * unavailable ones, each with its reason, are folded into one disclosure at the end.
   */
  headed?: boolean;
  /** A control of the object itself that stands inside a group, after its buttons (the direction of a vector, in the lines). */
  extras?: ReadonlyMap<string, ReactNode>;
  taughtAction?: string | null;
  /** Folded groups that stand open when the list appears (presentation only; the group is listed either way). */
  openGroups?: ReadonlySet<string>;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  if (headed) return <HeadedActionList actions={actions} armedActionId={armedActionId} onRun={onRun} />;
  if (!grouped) {
    return (
      <div className="action-list">
        {actions.map((action) => (
          <ActionEntry
            key={action.id}
            action={action}
            armedActionId={armedActionId}
            showHint={isActionNote(action) || Boolean(help?.open)}
            onRun={onRun}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="action-list">
      {ACTION_GROUP_ORDER.map((group) => {
        // The centres of a triangle are constructions on points: beside one object they stand with the points.
        const items = actions.filter((action) => foldedGroup(action) === group);
        // The planes and the marks of a drawing are offered only where one can be made now.
        const extra = extras?.get(group);
        if ((items.length === 0 && !extra) || (ONLY_WHERE_RUNNABLE.has(group) && items.every((action) => action.disabled))) return null;
        const folded = FOLDED_ACTION_GROUPS.has(group);
        const title = ACTION_GROUP_HEADINGS[group];
        const section = (
          <ActionGroupSection
            group={group}
            heading={folded || group === 'construct' ? null : title}
            items={items}
            armedActionId={armedActionId}
            onRun={onRun}
          />
        );
        const content = extra ? (
          <>
            {section}
            {extra}
          </>
        ) : (
          section
        );
        return folded ? (
          <PanelDisclosure
            key={group}
            title={title}
            reveal={openGroups?.has(group) === true || items.some((action) => action.id === armedActionId || action.id === taughtAction)}
          >
            {content}
          </PanelDisclosure>
        ) : (
          <div key={group}>{content}</div>
        );
      })}
    </div>
  );
}

/**
 * The list for a chosen set: what can run now, by heading, and the refusals folded away. A set
 * of two skew lines has a dozen entries that can run and half as many that cannot; the refusals
 * keep their reasons, but they no longer stand between the teacher and the entries that work.
 */
function HeadedActionList({
  actions,
  armedActionId,
  onRun,
}: {
  actions: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  const available = actions.filter((action) => !action.disabled);
  const unavailable = actions.filter((action) => action.disabled);
  return (
    <div className="action-list">
      {ACTION_GROUP_ORDER.map((group) => {
        const items = available.filter((action) => inspectorActionGroup(action) === group);
        if (items.length === 0) return null;
        return (
          <ActionGroupSection
            key={group}
            group={group}
            heading={ACTION_GROUP_HEADINGS[group]}
            items={items}
            armedActionId={armedActionId}
            onRun={onRun}
          />
        );
      })}
      {unavailable.length > 0 ? (
        <PanelDisclosure
          title={tr('Недоступно для этих объектов ({{0}})', [unavailable.length])}
          reveal={unavailable.some((action) => action.id === armedActionId)}
        >
          <ActionGroupSection group="construct" heading={null} items={unavailable} armedActionId={armedActionId} onRun={onRun} />
        </PanelDisclosure>
      ) : null}
    </div>
  );
}

/** A current-style summary opens appearance commands after mathematical work. */
export function AppearanceBlock({
  actions,
  armedActionId,
  onRun,
  children,
  secondary,
  forcedVisible = false,
  lineStyle = null,
}: {
  forcedVisible?: boolean;
  /** How the line is drawn when that is not the default ("Пунктирная"): the folded summary says it. */
  lineStyle?: string | null;
  actions: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
  children?: ReactNode;
  secondary?: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const region = useId();
  const measurements = useContext(InspectorMeasurementContext);
  const palette = isValidElement<{ current?: SegmentColor; colorOf?: (color: SegmentColor) => number }>(children) ? children.props : null;
  const color = palette?.current;
  const colorName = SEGMENT_COLORS.find((option) => option.key === color)?.label;
  const shownState = actions.find((action) => action.id === 'hidden');
  const bold = actions.find((action) => action.id === 'bold');
  const summary = [
    colorName,
    bold ? (bold.active ? tr('Толстая линия') : tr('Обычная линия')) : null,
    lineStyle,
    shownState ? (shownState.active && !forcedVisible ? tr('Не на чертеже') : tr('На чертеже')) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  if (actions.length === 0 && !children && !secondary) return null;
  const ordered = [...actions].sort((a, b) => {
    const rank = (action: ObjectAction): number => (action.id === 'bold' ? 0 : action.id === 'hidden' ? 1 : 2);
    return rank(a) - rank(b);
  });
  const direct = ordered.filter((action) => action.id === 'bold' || action.id === 'hidden');
  const remaining = ordered.filter((action) => action.id !== 'bold' && action.id !== 'hidden');
  return (
    <>
      <MeasureReveal {...measurements} />
      <section className="object-appearance" aria-label={tr('Оформление и видимость')}>
        <Button
          variant="ghost"
          className="object-appearance__toggle"
          ariaExpanded={open}
          ariaControls={region}
          onClick={() => setOpen(!open)}
        >
          <span>{tr('Оформление')}</span>
          {color ? (
            <span
              className="object-appearance__swatch"
              style={{ background: cssColor((palette?.colorOf ?? ((chosen) => segmentColor('drawn', chosen)))(color)) }}
              aria-hidden="true"
            />
          ) : null}
          <span className="object-appearance__summary">{summary}</span>
          <span aria-hidden="true">{open ? '▴' : '▾'}</span>
        </Button>
        {forcedVisible && shownState?.hint ? <p className="hint hint--tight object-appearance__reason">{shownState.hint}</p> : null}
        <div id={region} className="object-appearance__body" hidden={!open}>
          {children}
          {direct.length > 0 ? (
            <ActionGroupSection group="appearance" heading={null} items={direct} armedActionId={armedActionId} onRun={onRun} />
          ) : null}
          {remaining.length > 0 ? (
            <ActionGroupSection group="appearance" heading={null} items={remaining} armedActionId={armedActionId} onRun={onRun} />
          ) : null}
          {secondary}
        </div>
      </section>
    </>
  );
}

/**
 * A hint that is a status and stays on screen: the reason an action is unavailable, or a
 * state of the construction the teacher has to see. Every other hint describes what the
 * action does and waits behind the inspector's "?".
 */
function isActionNote(action: ObjectAction): boolean {
  return Boolean(action.disabled || action.hintIsStatus);
}

/** Whether any action of the list has a description for the inspector's "?" to reveal. */
export function hasActionExplanation(actions: readonly ObjectAction[]): boolean {
  return actions.some((action) => action.hint && !isActionNote(action));
}
