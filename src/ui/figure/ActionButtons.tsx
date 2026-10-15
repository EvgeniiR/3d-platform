import { tr } from '../../i18n/messages';
/** The action buttons of an inspector: grouped by mathematical result, or a flat list, and the appearance disclosure. */

import { type ReactNode, useId, useState } from 'react';
import { Button, ExplainToggle, Explanation, useExplanation, type ExplanationState } from '../atoms';
import { actionGroup, type ObjectAction } from '../../app/objectActions';
import { PanelDisclosure } from './panelParts';

/** The words over the inspector's sections. The several-object heading is shared with the multi-object inspector. */
const ACTION_GROUP_HEADINGS = {
  construct: tr('Построить'),
  points: tr('Точки и проекции'),
  lines: tr('Прямые и отрезки'),
  sections: tr('Сечения'),
  bodies: tr('Многогранники'),
  find: tr('Задать задачу'),
  view: tr('Показать', [], undefined, 'actions.view'),
};
export const ACTION_GROUP_ORDER = ['construct', 'points', 'lines', 'sections', 'bodies', 'find', 'view'] as const;
const FOLDED_ACTION_GROUPS = new Set(['points', 'lines', 'sections', 'bodies']);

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
  /** Absent for the appearance disclosure, whose button already names the section. */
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
      {items.map((action) => (
        <ActionEntry key={action.id} action={action} armedActionId={armedActionId} showHint={isActionNote(action)} onRun={onRun} />
      ))}
    </section>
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
 * its group. A selected set keeps a flat list because the teacher has already supplied operands.
 */
export function ObjectActionButtons({
  actions,
  armedActionId,
  grouped = false,
  taughtAction,
  help,
  onRun,
}: {
  actions: readonly ObjectAction[];
  /** The flat list's "?": an action's hint says either why it is unavailable (always on screen) or what it does (only while this is open). */
  help?: ExplanationState;
  /** The action whose request is running: its button stays lit while it waits. */
  armedActionId?: string | null;
  grouped?: boolean;
  taughtAction?: string | null;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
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
        const items = actions.filter((action) => actionGroup(action) === group);
        if (items.length === 0) return null;
        const folded = FOLDED_ACTION_GROUPS.has(group);
        const section = (
          <ActionGroupSection
            group={group}
            heading={folded ? null : ACTION_GROUP_HEADINGS[group]}
            items={items}
            armedActionId={armedActionId}
            onRun={onRun}
          />
        );
        return folded ? (
          <PanelDisclosure
            key={group}
            title={ACTION_GROUP_HEADINGS[group]}
            reveal={items.some((action) => action.id === armedActionId || action.id === taughtAction)}
          >
            {section}
          </PanelDisclosure>
        ) : (
          <div key={group}>{section}</div>
        );
      })}
    </div>
  );
}

/**
 * «Оформление и видимость»: what only changes how the object looks — hiding it, its thickness,
 * the continuation and the arrow of a line — and the palette. Folded: it is prepared once and is
 * not what the teacher comes to an object for.
 */
export function AppearanceDisclosure({
  actions,
  armedActionId,
  onRun,
  children,
}: {
  actions: readonly ObjectAction[];
  armedActionId?: string | null;
  onRun: (action: ObjectAction) => void;
  /** The palette and whatever else is chosen rather than pressed. */
  children?: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  if (actions.length === 0 && !children) return null;
  return (
    <div className="appearance-disclosure">
      <Button variant="ghost" className="btn--row" ariaExpanded={open} ariaControls={regionId} onClick={() => setOpen(!open)}>
        {tr('Оформление и видимость')}
      </Button>
      <div id={regionId} hidden={!open}>
        {open ? (
          <>
            {actions.length > 0 ? (
              <ActionGroupSection group="appearance" heading={null} items={actions} armedActionId={armedActionId} onRun={onRun} />
            ) : null}
            {children}
          </>
        ) : null}
      </div>
    </div>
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
