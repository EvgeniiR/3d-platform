import { tr } from '../i18n/messages';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import {
  PANEL_STEP,
  PANEL_STEP_BIG,
  clampPanelWidth,
  effectivePanelWidth,
  panelLimits,
  readStoredPanelWidths,
  storePanelWidth,
  type PanelMode,
  type StoredPanelWidths,
} from '../app/panelWidth';

/**
 * The width of the “Problem and solution” panel as the workspace needs it: the width to draw in
 * this window and mode, its limits, and how the handle changes it. The remembered choice is
 * kept per mode (`app/panelWidth.ts`), and the limits are applied where it is read, so a
 * window that shrinks and grows back returns the panel to the width the teacher chose.
 */
export function usePanelWidth(mode: PanelMode) {
  const [stored, setStored] = useState<StoredPanelWidths>(readStoredPanelWidths);
  const viewportWidth = () => document.documentElement.clientWidth || window.innerWidth;
  const [profile, setProfile] = useState(() => ({ width: viewportWidth(), coarse: window.matchMedia('(pointer: coarse)').matches }));
  const windowWidth = profile.width;
  useEffect(() => {
    const pointer = window.matchMedia('(pointer: coarse)');
    const onResize = () => setProfile({ width: viewportWidth(), coarse: pointer.matches });
    window.addEventListener('resize', onResize);
    pointer.addEventListener('change', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      pointer.removeEventListener('change', onResize);
    };
  }, []);
  const { min, max } = panelLimits(mode, windowWidth);
  const width = effectivePanelWidth(stored[mode], mode, windowWidth, profile.coarse);
  const commit = useCallback(
    (next: number | null) => {
      const value = next === null ? null : clampPanelWidth(next, mode, viewportWidth());
      storePanelWidth(mode, value);
      setStored((was) => ({ ...was, [mode]: value }));
    },
    [mode],
  );
  // Rendering, separator values and the drag origin share this number in every panel body.
  const style = { '--task-width': `${width}px` } as CSSProperties;
  return { width, min, max, defaultWidth: effectivePanelWidth(null, mode, windowWidth, profile.coarse), commit, style };
}

/** A second tap this soon and this near the first one is a double tap. */
const DOUBLE_TAP_MS = 450;
const DOUBLE_TAP_PX = 24;

interface Props {
  width: number;
  min: number;
  max: number;
  /** `null` is the reset to the default width. */
  onCommit: (width: number | null) => void;
  side?: 'left' | 'right';
}

/**
 * The strip on the panel's left edge that changes its width (a window splitter: ARIA
 * `separator` that takes focus).
 *
 * Pointer events with capture serve the mouse, the pen and a finger alike, and the strip
 * stops the browser's own touch gestures. During the drag only the CSS variable of the
 * workspace moves, so the panel follows the hand without rendering the application on each
 * move; the width is committed — remembered, and the camera refitted if it is still the
 * automatic framing — once the hand lets go. Double-click and double-tap are one rule
 * written on pointer events: a browser's `dblclick` is not reliably sent for a touch.
 */
export function PanelResizeHandle({ width, min, max, onCommit, side = 'right' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; from: number; live: number } | null>(null);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const finish = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const current = drag.current;
      if (!current || current.id !== event.pointerId) return;
      drag.current = null;
      setDragging(false);
      if (ref.current?.hasPointerCapture(event.pointerId)) ref.current.releasePointerCapture(event.pointerId);
      if (current.live !== current.from) {
        lastTap.current = null;
        onCommit(current.live);
        return;
      }
      // Pressed and released without moving: a tap, and two of them reset the width.
      const now = event.timeStamp;
      const previous = lastTap.current;
      if (
        previous &&
        now - previous.time <= DOUBLE_TAP_MS &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= DOUBLE_TAP_PX
      ) {
        lastTap.current = null;
        onCommit(null);
      } else {
        lastTap.current = { time: now, x: event.clientX, y: event.clientY };
      }
    },
    [onCommit],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? PANEL_STEP_BIG : PANEL_STEP;
    // The panel is anchored to the right edge: moving the handle left widens it.
    if (event.key === (side === 'left' ? 'ArrowRight' : 'ArrowLeft') || event.key === 'ArrowUp') onCommit(Math.min(max, width + step));
    else if (event.key === (side === 'left' ? 'ArrowLeft' : 'ArrowRight') || event.key === 'ArrowDown')
      onCommit(Math.max(min, width - step));
    else if (event.key === 'Home') onCommit(min);
    else if (event.key === 'End') onCommit(max);
    else if (event.key === 'Enter') onCommit(null);
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={ref}
      className={`panel-resize panel-resize--${side}${dragging ? ' panel-resize--dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? tr('Ширина рабочей панели') : tr('Ширина панели «Задача»')}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} px`}
      tabIndex={0}
      data-testid="panel-resize"
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, from: width, live: width };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || current.id !== event.pointerId) return;
        const next = Math.min(
          max,
          Math.max(min, Math.round(current.from + (side === 'left' ? event.clientX - current.x : current.x - event.clientX))),
        );
        if (next === current.live) return;
        current.live = next;
        ref.current?.closest<HTMLElement>('.workspace')?.style.setProperty('--task-width', `${next}px`);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onKeyDown={onKeyDown}
    >
      <span className="panel-resize__grip" aria-hidden="true" />
    </div>
  );
}
