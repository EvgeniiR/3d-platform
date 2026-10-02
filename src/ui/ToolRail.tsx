import { tr } from '../i18n/messages';
/**
 * The vertical tool rail to the left of the drawing.
 *
 * The former mode strip lay as a horizontal band above the scene and needed 1307 px on one
 * line — the central column gets that much on no screen, so it always wrapped onto two or
 * three lines and took height away from the drawing. In the rail the same choice takes next
 * to no vertical room: the column is short of height but has width to spare.
 */

import type { ReactNode } from 'react';
import type { CenterView } from '../app/document';
import type { InteractionMode } from '../app/store';
import { ToolButton } from './atoms';

/** Tool icons: a thin line in currentColor, so that they also work in the active state. */
const ICONS: Record<InteractionMode | 'fold', ReactNode> = {
  pan: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {/* A hand — the same icon every map viewer uses for its own hand tool. */}
      <path d="M9 11V5.6a1.6 1.6 0 013.2 0V11" />
      <path d="M12.2 11V4.6a1.6 1.6 0 013.2 0V11" />
      <path d="M15.4 11.4V6.9a1.6 1.6 0 013.2 0V14a7 7 0 01-7 7h-.6a5 5 0 01-3.9-1.9l-3.3-4.2a1.6 1.6 0 012.4-2.1L9 15V8.6a1.6 1.6 0 00-1.6-1.6" />
    </svg>
  ),
  select: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M5 3l14 8.5-6.2 1.4L9.6 19 5 3z" />
    </svg>
  ),
  points: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <path d="M12 3v5M12 16v5M3 12h5M16 12h5" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
    </svg>
  ),
  draw: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <path d="M7.8 16.2L16.2 7.8" />
      <circle cx="5.5" cy="18.5" r="2.5" />
      <circle cx="18.5" cy="5.5" r="2.5" />
    </svg>
  ),
  move: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v18M3 12h18" />
      <path d="M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5" />
    </svg>
  ),
  fold: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M4 8.5l7-4 7 4v7l-7 4-7-4z" />
      <path d="M11 4.5v11l7 4" />
    </svg>
  ),
  blob: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      {/* An uneven «cloud»: the same one the sketch draws a schematic plane with — not an ellipse. */}
      <path d="M6 15c-2.4-.4-3-3.4-.9-4.6-.7-2.6 2-4.7 4.3-3.4 1.6-2.3 5.2-1.7 5.9.9 2.7-.1 4.1 3 2.3 4.9 1.4 2-.4 4.7-2.8 4.3-1 2-3.9 2.3-5.3.5-2.2 1-4.7-.6-4.6-2.6z" />
    </svg>
  ),
  label: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6h16M8 6v13M6 19h4" />
    </svg>
  ),
  pencil: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {/* A pencil with a faceted tip — and a wavy trail under it. */}
      <path d="M16.5 3.7l3.8 3.8-9.6 9.6-4.8 1 1-4.8z" />
      <path d="M14.4 5.8l3.8 3.8" />
      <path d="M3 21c1.6-1.6 3.2-1.6 4.8 0s3.2 1.6 4.8 0" />
    </svg>
  ),
  circle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      {/* A circle and the ellipse of the base inscribed in it — the same tool draws both. */}
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="8.5" ry="3.4" />
    </svg>
  ),
  angle: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16M4 19L17 6" />
      <path d="M12.5 19a8.5 8.5 0 00-2.5-6" />
    </svg>
  ),
};

/**
 * One tool has one name. `ariaLabel` therefore always *starts with* `label` and only then
 * explains — a rail button whose accessible name did not contain its printed caption
 * cannot be reached by voice control (WCAG 2.5.3 «Label in Name»), is announced to a
 * screen reader under a name nobody else in the room can see, and lets prose elsewhere
 * teach a third spelling. `ToolRail.test.tsx` holds that shape over every tool of every
 * view and every rail state, rather than over the one example that happened to break.
 */
interface ToolSpec {
  value: InteractionMode;
  label: string;
  ariaLabel: string;
  title: string;
}

/**
 * The tools in the order they stand in the rail. That order is also the order of keys
 * 1–4 (1–9 on the sketch page): there is one list per view, so rearranging the buttons
 * rearranges the keys and the two have nowhere to diverge.
 */
const STANDARD_TOOLS: ToolSpec[] = [
  { value: 'select', label: tr("Выбрать"), ariaLabel: tr("Выбрать — выбор объектов"), title: tr("Щелчок по объекту открывает его свойства") },
  { value: 'points', label: tr("Поставить точку"), ariaLabel: tr("Поставить точку"), title: tr("Щелчок по грани ставит на ней точку") },
  { value: 'draw', label: tr("Построить отрезок"), ariaLabel: tr("Построить отрезок — строить отрезки"), title: tr("Щелчок по двум точкам проводит между ними отрезок") },
  { value: 'move', label: tr("Перенести точку"), ariaLabel: tr("Перенести точку — двигать точки"), title: tr("Перетаскивайте точки мышью или пальцем") },
];

/**
 * The sketch page's own tool set. Selection already supports direct manipulation, so a
 * second “Move” mode would make the same gesture depend on two tools. `select`/`points`/`draw` keep the wording of the
 * exact model wherever the act is the same one — a teacher does not learn a second
 * vocabulary — but their titles name the sketch's own objects, and two tools are added for
 * the schematic's own primitives that have no counterpart on the figure: freehand pencil,
 * a circle, an angle mark, the cloud "plane" and free text. The three shared tools keep
 * their places at the head of the rail — so the two pages agree on the tools they do share;
 * the schematic's own follow in the order a drawing is usually built up.
 *
 * “Pan” stands above all of them, and only here. It is a hand tool: a drag moves the
 * page and builds nothing. It exists because this page — unlike “Projection” and “Net”,
 * where any left-drag already pans — hands the whole left-drag to whichever construction
 * tool is active, so there was nothing left to pan with. That used to be a held Space bar,
 * an invisible gesture with no button anywhere, which nobody could discover and which asked
 * a teacher to hold a key with one hand while drawing with the other. A tool in the rail
 * says the same thing out loud, and works with a finger as well as with a mouse. The
 * figure page has no need of it (a drag there turns the camera, which is its own
 * navigation), so it is not in `STANDARD_TOOLS`.
 */
const SKETCH_TOOLS: ToolSpec[] = [
  { value: 'pan', label: tr("Обзор"), ariaLabel: tr("Обзор — двигать лист"), title: tr("Перетаскивайте лист мышью или пальцем; чертёж при этом не меняется") },
  { value: 'select', label: tr("Выбрать"), ariaLabel: tr("Выбрать — выбор объектов наброска"), title: tr("Щёлкните объект или протяните рамку; выбранное можно двигать прямо на холсте") },
  { value: 'points', label: tr("Поставить точку"), ariaLabel: tr("Поставить точку наброска"), title: tr("Щелчок по холсту ставит точку наброска") },
  { value: 'draw', label: tr("Линия / ломаная"), ariaLabel: tr("Линия / ломаная — последовательно соединять точки наброска"), title: tr("Щёлкните начальную точку и продолжайте следующими; завершите видимой кнопкой или Escape") },
  { value: 'pencil', label: tr("Карандаш"), ariaLabel: tr("Карандаш — рисовать от руки"), title: tr("Ведите мышью или пальцем — штрих останется таким, как нарисован") },
  { value: 'circle', label: tr("Окружность"), ariaLabel: tr("Окружность — нарисовать окружность или эллипс"), title: tr("Протяните от центра: получится эллипс, а вблизи круга — ровная окружность") },
  { value: 'angle', label: tr("Пометка угла"), ariaLabel: tr("Пометка угла — отметить угол дугой"), title: tr("Щёлкните вершину, затем точку на каждой стороне угла") },
  { value: 'blob', label: tr("Облако плоскости"), ariaLabel: tr("Облако плоскости — нарисовать условную плоскость"), title: tr("Протяните от одного угла до другого — облако впишется в это направление") },
  { value: 'label', label: tr("Надпись"), ariaLabel: tr("Надпись — поставить произвольный текст"), title: tr("Щелчок по холсту ставит надпись") },
];

/** The tools that create nothing and therefore survive presentation. */
const VIEWING_TOOLS: readonly InteractionMode[] = ['pan', 'select'];

/**
 * Whether a presentation keeps this tool — on the rail and on its key alike.
 *
 * The tools that create nothing always stay. “Move point” joins them while the teacher
 * follows the answer (D-024): moving a point is what that exploration is for, a drag never
 * changes what a point is attached to, and the answer on the board follows it. Without the
 * exploration a drag in front of the class would silently take the prepared answer away.
 */
export function presentationKeeps(mode: InteractionMode, exploring: boolean): boolean {
  return VIEWING_TOOLS.includes(mode) || (exploring && mode === 'move');
}

function toolsFor(view: CenterView): readonly ToolSpec[] {
  return view === 'sketch' ? SKETCH_TOOLS : STANDARD_TOOLS;
}

/** Key order 1..N for the tool set of this view — see `toolsFor`. */
export function toolOrderFor(view: CenterView): readonly InteractionMode[] {
  return toolsFor(view).map((tool) => tool.value);
}

export function ToolRail({
  view,
  mode,
  onModeChange,
  folded,
  onToggleFold,
  foldAvailable,
  moveDisabled,
  authoringDisabled,
  exploring = false,
  notesToolbar,
}: {
  /** Which tool set to show — see `toolsFor`. */
  view: CenterView;
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  /** The figure is unfolded right now, so the same button folds it back. */
  folded: boolean;
  onToggleFold: () => void;
  /** A figure without faces has nothing to unfold. */
  foldAvailable: boolean;
  /** A flat drawing without a figure cannot drag points beside it — the tool is unavailable. */
  moveDisabled?: boolean;
  /** Presentation is view-only, so the rail drops every tool that would build something. */
  authoringDisabled?: boolean;
  /** “Update answer as you edit” is on: a presentation keeps the tool that moves points. */
  exploring?: boolean;
  /** Live scene notes temporarily occupy the existing rail slot. */
  notesToolbar?: ReactNode;
}): ReactNode {
  /*
   * Presentation shows no tool it cannot honour. Construction is forbidden there, so on the
   * figure page it left three dead buttons and “Select” as the only remaining mode — and a
   * choice of one is not a choice: the teacher was shown four controls in front of a class,
   * all of which did nothing. There the tools simply are not there while the presentation
   * lasts. The sketch page keeps two, “Pan” and “Select”, because both are real choices
   * that create nothing — and because “Pan” is the only way to move the page at all now
   * that the held Space bar is gone: a lesson shown on a projector that cannot be scrolled
   * is worse than a rail with two buttons in it.
   *
   * The rail itself stays even when empty: its width is part of the layout (`--rail`, and
   * the view tabs are aligned to it), so removing the element would shift the drawing
   * sideways on entering and leaving the presentation. An empty rail keeps the drawing where
   * the teacher aimed. Entering presentation switches the mode to “Select” anyway, so the
   * removed buttons take no reachable state with them, and their keys are inert there for
   * exactly the same reason.
   */
  const tools = toolsFor(view);
  const shown = authoringDisabled ? tools.filter((tool) => presentationKeeps(tool.value, exploring)) : tools;
  // A choice of one is not a choice: where presentation left a single tool, the rail is empty.
  const visibleTools = authoringDisabled && shown.length < 2 ? [] : shown;
  /* A figure with no faces has nothing to unfold either, so during a presentation the rail
     can hold nothing at all. Then it is a strip of layout and not a landmark: a navigation
     region named “Tools” that leads nowhere is worse than no region. */
  const empty = visibleTools.length === 0 && !foldAvailable;

  if (notesToolbar) {
    return <nav className="toolrail toolrail--notes" aria-label={tr("Инструменты пометок")}>{notesToolbar}</nav>;
  }

  return (
    // `key={view}` remounts the rail on every view switch. Without it, a tool that exists in
    // both tool sets — “Select” — keeps its DOM node across the switch, so leaving it loses
    // `.is-active` and plays its 0.12s fade-out while the freshly mounted new active tool
    // (“Pan” entering the sketch) is already lit: for that overlap both read as selected,
    // which looks like the old tool flashing before the real one takes over.
    <nav key={view} className="toolrail" aria-label={tr("Инструменты")} aria-hidden={empty || undefined}>
      {visibleTools.map((tool) => (
        <ToolButton
          key={tool.value}
          icon={ICONS[tool.value]}
          label={tool.label}
          ariaLabel={tool.ariaLabel}
          /* The tooltip names the tool's key, so it is learnt in passing rather than out
             of the help. An unavailable button gets no key: it would not help there. */
          title={
            tool.value === 'move' && moveDisabled
              ? tr("Недоступно без объёмной фигуры рядом: включите «фигура рядом» или переключитесь на «Фигура»")
              : tr("{{0}} · клавиша {{1}}", [tool.title, tools.indexOf(tool) + 1])
          }
          active={mode === tool.value}
          disabled={tool.value === 'move' && moveDisabled}
          onClick={() => onModeChange(tool.value)}
        />
      ))}

      {/*
        Unfolding belongs here rather than next to the camera views: none of the four
        views touches the figure, while this one lays it out flat and makes it stop
        accepting clicks for as long as it stays open. Among the viewpoints it would
        read as a fifth viewpoint. It sits behind a divider because it changes the
        figure, not the selected tool — the divider goes away with the tools it
        divided from — and it stays enabled during a presentation: showing the net
        alters nothing in the lesson, so in presentation it is the whole rail.
      */}
      {foldAvailable ? (
        <>
          {visibleTools.length > 0 ? <span className="toolrail__split" aria-hidden="true" /> : null}
          <ToolButton
            icon={ICONS.fold}
            label={folded ? tr("Сложить") : tr("Разложить")}
            ariaLabel={folded ? tr("Сложить фигуру обратно") : tr("Разложить фигуру на плоскость")}
            title={tr("Разложить фигуру на плоскость и собрать обратно")}
            active={folded}
            onClick={onToggleFold}
          />
        </>
      ) : null}
    </nav>
  );
}
