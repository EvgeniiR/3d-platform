import { tr } from '../../i18n/messages';
/** Parts shared by the routes and the inspectors of the construction column: its header with the Back button, a disclosure, the measurements. */

import { createContext, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Measurement } from '../../model/measures';
import { Button, ExplainToggle, type ExplanationState } from '../atoms';

/** Measurements travel through the shared shell, remaining closed beside appearance. */
export const InspectorMeasurementContext = createContext<{ measurements: readonly Measurement[]; reserveWhenEmpty: boolean }>({
  measurements: [],
  reserveWhenEmpty: false,
});

export function ContextPanelHeader({
  title,
  backLabel,
  onBack,
  focusTitle = false,
  help,
  subtitle,
  extra,
  navigation,
}: {
  title: string;
  backLabel: string;
  onBack: () => void;
  /** The inspector took the whole place of the list — the focus has to move with it. */
  focusTitle?: boolean;
  /** The "?" of the panel: what it says about the object, read on request. Absent when nothing is explained. */
  help?: ExplanationState;
  /** What kind of thing the object is, one line under its name. */
  subtitle?: string | null;
  /** Under the name: «Показать размеры» of the object. It scrolls with the panel, the bar above stays. */
  extra?: ReactNode;
  navigation?: ReactNode;
}): ReactNode {
  const heading = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!focusTitle || !heading.current || heading.current.closest('[hidden], [inert]')) return;
    // A new inspector replaces the catalog in the same scroll container. Its sticky title
    // can already be visible while the first controls remain above the reading position.
    const scroll = heading.current.closest<HTMLElement>('.column__scroll');
    if (scroll) scroll.scrollTop = 0;
    heading.current.focus({ preventScroll: true });
  }, [focusTitle]);
  return (
    <>
      <header className="context-panel__head">
        <Button className="context-panel__back" onClick={onBack}>
          <span className="context-panel__back-icon" aria-hidden="true">
            ‹
          </span>
          <span>{backLabel}</span>
        </Button>
        <strong ref={heading} tabIndex={focusTitle ? -1 : undefined}>
          {title}
        </strong>
        {navigation}
        {help ? <ExplainToggle explanation={help} subject={title} /> : null}
      </header>
      {subtitle || extra ? (
        <div className="context-panel__intro">
          {subtitle ? <p className="context-panel__kind">{subtitle}</p> : null}
          {extra}
        </div>
      ) : null}
    </>
  );
}

/** Local reading state, reset when another object takes this panel's place. */
export function PanelDisclosure({ title, children, reveal = false }: { title: string; children: ReactNode; reveal?: boolean }): ReactNode {
  const [open, setOpen] = useState(reveal);
  const regionId = useId();
  useEffect(() => {
    if (reveal) setOpen(true);
  }, [reveal]);
  return (
    <div className="panel-disclosure">
      <Button variant="ghost" className="btn--row" ariaExpanded={open} ariaControls={regionId} onClick={() => setOpen(!open)}>
        {title}
      </Button>
      <div id={regionId} hidden={!open}>
        {children}
      </div>
    </div>
  );
}

/**
 * The exact dimensions of the selected object.
 *
 * The list itself hides nothing: it is for numbers that are not the answer — the coordinates of
 * a point, which also stand in the fields of its editor right there. Everything measured goes
 * through `MeasureReveal`.
 */
export function MeasurementList({ measurements }: { measurements: readonly Measurement[] }): ReactNode {
  if (measurements.length === 0) return null;
  return (
    <dl className="measure-list" data-testid="measure-list">
      {measurements.map((measurement) => (
        <div className="measure-list__row" key={measurement.label} data-testid="measure-row">
          <dt>{measurement.label}</dt>
          <dd>{measurement.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Dimensions closed until asked for.
 *
 * The area of a face, the radius and the volume of a body are, as a rule, the answer to the
 * problem, and the figure is clicked in front of the whole class. So the inspector first names
 * the object and its actions, and gives the numbers only on an explicit press: showing the
 * answer must be the teacher's decision, not a consequence of an accidental pointer hit.
 *
 * The reveal does not survive a change of object: `ObjectInspector` is mounted anew on every
 * selection (`key={selectionKey(selection)}`), and the next click again finds the dimensions
 * closed. It does not reach the document either — it is not preparation of the lesson, but
 * one question asked.
 */
export function MeasureReveal({
  measurements,
  reserveWhenEmpty = false,
  showLabel = tr('Показать размеры'),
  hideLabel = tr('Скрыть размеры'),
}: {
  measurements: readonly Measurement[];
  reserveWhenEmpty?: boolean;
  /** What the button says: a pair of objects also opens how they stand to each other, which is no size. */
  showLabel?: string;
  hideLabel?: string;
}): ReactNode {
  const [shown, setShown] = useState(false);
  const [reservedHeight, setReservedHeight] = useState<number | null>(null);
  const slot = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const available = useRef(measurements.length > 0);
  available.current = measurements.length > 0;
  useLayoutEffect(() => {
    // Only a press opens this disclosure. Edits while it is open keep the reading position.
    if (!shown || !trigger.current || trigger.current.closest('[hidden], [inert]')) return;
    const scroll = trigger.current.closest<HTMLElement>('.column__scroll');
    const row = slot.current?.querySelector('.measure-list__row');
    if (!scroll || !row || scroll.offsetHeight === 0) return;

    const bounds = scroll.getBoundingClientRect();
    const scale = bounds.height / scroll.offsetHeight;
    const bottom = bounds.top + (scroll.clientTop + scroll.clientHeight) * scale;
    const overflow = row.getBoundingClientRect().bottom - bottom;
    if (overflow <= 0 || scale === 0) return;

    const header = trigger.current.closest('.context-panel')?.querySelector(':scope > .context-panel__head');
    const top = Math.max(bounds.top + scroll.clientTop * scale, header?.getBoundingClientRect().bottom ?? bounds.top);
    const room = Math.max(0, trigger.current.getBoundingClientRect().top - top);
    // Clear the scroll fade where there is room to keep the toggle below the sticky header.
    scroll.scrollTop += Math.min(overflow + 28 * scale, room) / scale;
  }, [shown]);
  useLayoutEffect(() => {
    if (!reserveWhenEmpty || !slot.current) return;
    const element = slot.current;
    const remember = () => {
      if (!available.current) return;
      const height = element.getBoundingClientRect().height;
      if (height > 0) setReservedHeight((previous) => (previous === height ? previous : height));
    };
    remember();
    const observer = new ResizeObserver(remember);
    observer.observe(element);
    return () => observer.disconnect();
  }, [reserveWhenEmpty, shown, measurements.length > 0]);
  // A contact has no current measurement. Reserve the preceding reveal's actual height,
  // including an opened list, without displaying its old values or moving the slider.
  if (measurements.length === 0)
    return reserveWhenEmpty ? (
      <div ref={slot} className="measure-reveal" aria-hidden="true" style={{ height: reservedHeight ?? 'var(--target)' }} />
    ) : null;
  return (
    <div ref={slot} className="measure-reveal" data-testid="measure-reveal">
      <button ref={trigger} type="button" className="measure-reveal__toggle" aria-expanded={shown} onClick={() => setShown(!shown)}>
        <span className={`chevron${shown ? ' chevron--open' : ''}`} aria-hidden="true" />
        {shown ? hideLabel : showLabel}
      </button>
      {shown ? <MeasurementList measurements={measurements} /> : null}
    </div>
  );
}
