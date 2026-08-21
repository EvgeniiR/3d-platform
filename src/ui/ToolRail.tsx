/**
 * Вертикальный рельс инструментов слева от чертежа.
 *
 * Прежняя лента режимов лежала горизонтальной полосой над сценой и в одну строку
 * требовала 1307 px — столько центральной колонке не достаётся ни на одном экране,
 * поэтому она всегда переносилась на две-три строки и отбирала у чертежа высоту.
 * В рельсе тот же выбор стоит нисколько по вертикали: у колонки высоты мало,
 * а ширины хватает.
 */

import type { ReactNode } from 'react';
import type { InteractionMode } from '../app/store';
import { ToolButton } from './atoms';

/** Значки инструментов: тонкая линия по currentColor, чтобы жить и в активном состоянии. */
const ICONS: Record<InteractionMode | 'fold', ReactNode> = {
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
};

/**
 * The tools in the order they stand in the rail. That order is also the order of keys
 * 1–4: there is one list, so rearranging the buttons rearranges the keys and the two
 * have nowhere to diverge.
 */
const TOOLS: { value: InteractionMode; label: string; ariaLabel: string; title: string }[] = [
  { value: 'select', label: 'Выбрать', ariaLabel: 'Выбрать — выбор объектов', title: 'Щелчок по объекту открывает его свойства' },
  { value: 'points', label: 'Поставить точку', ariaLabel: 'Поставить точку', title: 'Щелчок по грани ставит на ней точку' },
  { value: 'draw', label: 'Построить отрезок', ariaLabel: 'Построить отрезок — строить отрезки', title: 'Щелчок по двум точкам проводит между ними отрезок' },
  { value: 'move', label: 'Перенести точку', ariaLabel: 'Перенести точку — двигать точки', title: 'Перетаскивайте точки мышью или пальцем' },
];

export const TOOL_ORDER: readonly InteractionMode[] = TOOLS.map((tool) => tool.value);

export function ToolRail({
  mode,
  onModeChange,
  folded,
  onToggleFold,
  foldAvailable,
  moveDisabled,
  authoringDisabled,
}: {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  /** The figure is unfolded right now, so the same button folds it back. */
  folded: boolean;
  onToggleFold: () => void;
  /** A figure without faces has nothing to unfold. */
  foldAvailable: boolean;
  /** Плоский чертёж без фигуры рядом не умеет перетаскивать точки — инструмент недоступен. */
  moveDisabled?: boolean;
  /** Presentation is view-only, so the rail drops every tool that would build something. */
  authoringDisabled?: boolean;
}): ReactNode {
  /*
   * Presentation shows no tool it cannot honour. Construction is forbidden there, which
   * left three dead buttons and «Выбрать» as the only remaining mode — and a choice of
   * one is not a choice: the teacher was shown four controls in front of a class, all of
   * which did nothing. So the tools simply are not there while the presentation lasts.
   *
   * The rail itself stays: its width is part of the layout (`--rail`, and the view tabs
   * are aligned to it), so removing the element would shift the drawing sideways on
   * entering and leaving the presentation. An empty rail keeps the drawing where the
   * teacher aimed. Entering presentation switches the mode to «Выбрать» anyway, so the
   * removed buttons take no reachable state with them, and keys 1–4 are already inert
   * there for exactly the same reason.
   */
  const visibleTools = authoringDisabled ? [] : TOOLS;
  /* A figure with no faces has nothing to unfold either, so during a presentation the rail
     can hold nothing at all. Then it is a strip of layout and not a landmark: a navigation
     region named «Инструменты» that leads nowhere is worse than no region. */
  const empty = visibleTools.length === 0 && !foldAvailable;

  return (
    <nav className="toolrail" aria-label="Инструменты" aria-hidden={empty || undefined}>
      {visibleTools.map((tool, at) => (
        <ToolButton
          key={tool.value}
          icon={ICONS[tool.value]}
          label={tool.label}
          ariaLabel={tool.ariaLabel}
          /* The tooltip names the tool's key, so it is learnt in passing rather than out
             of the help. An unavailable button gets no key: it would not help there. */
          title={
            tool.value === 'move' && moveDisabled
              ? 'Недоступно без объёмной фигуры рядом: включите «фигура рядом» или переключитесь на «Фигура»'
              : `${tool.title} · клавиша ${at + 1}`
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
            label={folded ? 'Сложить' : 'Разложить'}
            ariaLabel={folded ? 'Сложить фигуру обратно' : 'Разложить фигуру на плоскость'}
            title="Разложить фигуру на плоскость и собрать обратно"
            active={folded}
            onClick={onToggleFold}
          />
        </>
      ) : null}
    </nav>
  );
}
