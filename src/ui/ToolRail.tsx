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

const TOOLS: { value: InteractionMode; label: string; ariaLabel: string; title: string }[] = [
  { value: 'select', label: 'Выбрать', ariaLabel: 'Выбор объектов', title: 'Щелчок по вершине, ребру или грани заполняет условие задачи' },
  { value: 'points', label: 'Поставить точку', ariaLabel: 'Ставить точки', title: 'Щелчок по грани ставит на ней точку' },
  { value: 'draw', label: 'Построить отрезок', ariaLabel: 'Строить отрезки', title: 'Щелчок по двум точкам проводит между ними отрезок' },
  { value: 'move', label: 'Перенести точку', ariaLabel: 'Двигать точки', title: 'Перетаскивайте точки мышью или пальцем' },
];

export function ToolRail({
  mode,
  onModeChange,
  folded,
  onToggleFold,
  foldAvailable,
  moveDisabled,
}: {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  /** Фигура сейчас разложена — тогда та же кнопка складывает её обратно. */
  folded: boolean;
  onToggleFold: () => void;
  /** У фигуры нет граней — раскладывать нечего. */
  foldAvailable: boolean;
  /** Плоский чертёж без фигуры рядом не умеет перетаскивать точки — инструмент недоступен. */
  moveDisabled?: boolean;
}): ReactNode {
  return (
    <nav className="toolrail" aria-label="Инструменты">
      {TOOLS.map((tool) => (
        <ToolButton
          key={tool.value}
          icon={ICONS[tool.value]}
          label={tool.label}
          ariaLabel={tool.ariaLabel}
          title={
            tool.value === 'move' && moveDisabled
              ? 'Недоступно без объёмной фигуры рядом: включите «фигура рядом» или переключитесь на «Фигура»'
              : tool.title
          }
          active={mode === tool.value}
          disabled={tool.value === 'move' && moveDisabled}
          onClick={() => onModeChange(tool.value)}
        />
      ))}

      {foldAvailable ? (
        <>
          <span className="toolrail__split" aria-hidden="true" />
          <ToolButton
            icon={ICONS.fold}
            label={folded ? 'Сложить' : 'Разложить'}
            title="Разложить фигуру на плоскость и собрать обратно"
            active={folded}
            onClick={onToggleFold}
          />
        </>
      ) : null}
    </nav>
  );
}
