import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Action } from '../../../app/store';
import { sketchPresetReplacementConfirmation } from '../../../app/sketchPresetChange';
import { tr } from '../../../i18n/messages';
import { SKETCH_PRESETS, type SketchPresetDef } from '../../../model/sketchPresets';
import type { Sketch } from '../../../model/types';
import { Button } from '../../atoms';
import { ConfirmModal } from '../../Modals';
import { SketchArtwork } from '../SketchArtwork';
import { sketchDisplayBounds } from '../sketchGeometry';

/**
 * The library of ready-made configurations (`model/sketchPresets.ts`), each shown with a
 * small non-interactive preview drawn by the very same `SketchArtwork` the live canvas
 * uses — a name alone would not tell «две скрещивающиеся прямые» from «три параллельные»
 * apart, and a picture is the honest way to show what a preset actually is before a
 * teacher commits to it.
 *
 * Inserting a preset replaces the whole sketch (`insert-sketch-preset` in `app/store/sketch.ts`
 * is one dispatch, one undo step). When there is already something to lose,
 * `sketchPresetReplacementConfirmation` gates it behind the same confirm/cancel modal
 * `taskReplacementConfirmation` uses for replacing a task — the precedent this follows
 * for "meaningful work would be silently discarded" (AGENTS.md, destructive actions).
 */
export function SketchPresetPicker({
  sketch,
  dispatch,
  onClose,
}: {
  sketch: Sketch;
  dispatch: (action: Action) => void;
  onClose: () => void;
}): ReactNode {
  const heading = useRef<HTMLElement>(null);
  useEffect(() => heading.current?.focus(), []);

  const previews = useMemo(() => SKETCH_PRESETS.map((preset) => ({ preset, built: preset.build() })), []);
  const [pending, setPending] = useState<SketchPresetDef | null>(null);
  const confirmation = pending ? sketchPresetReplacementConfirmation(sketch, pending.title) : null;

  const insert = (preset: SketchPresetDef): void => {
    dispatch({ type: 'insert-sketch-preset', id: preset.id });
    onClose();
  };

  const choose = (preset: SketchPresetDef): void => {
    if (sketchPresetReplacementConfirmation(sketch, preset.title)) setPending(preset);
    else insert(preset);
  };

  return (
    <div className="context-panel sketch-preset-picker" data-sketch-route="presets">
      {pending && confirmation ? (
        <ConfirmModal
          title={confirmation.title}
          consequence={confirmation.consequence}
          confirmLabel={confirmation.confirmLabel}
          onConfirm={() => insert(pending)}
          onClose={() => setPending(null)}
        />
      ) : null}
      <header className="context-panel__head">
        <Button size="sm" variant="ghost" onClick={onClose}>
          <span className="context-panel__back-icon" aria-hidden="true">
            ←
          </span>
          <span>{tr('К обзору')}</span>
        </Button>
        <strong ref={heading} tabIndex={-1}>
          {tr('Готовые схемы')}
        </strong>
      </header>
      <div className="object-inspector__body">
        <p className="hint">
          {tr('Вставка заменяет весь набросок целиком — одним нажатием «Отменить» под чертежом можно вернуть прежний рисунок.')}
        </p>
        <ul className="sketch-preset-list">
          {previews.map(({ preset, built }) => (
            <li key={preset.id}>
              <button type="button" className="sketch-preset-item hit-target" onClick={() => choose(preset)}>
                <svg
                  className="sketch-preset-item__preview"
                  viewBox={previewViewBox(built)}
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label={tr('Схема: {{0}}', [preset.note])}
                >
                  <SketchArtwork sketch={built} />
                </svg>
                <span className="sketch-preset-item__title">{preset.title}</span>
                <span className="sketch-preset-item__note">{preset.note}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The preview's own small frame around a preset's content — same margin rule as `SketchPanel`'s «вписать» (`fitToSketch`), sized for a card rather than the full canvas. */
function previewViewBox(sketch: Sketch): string {
  const bounds = sketchDisplayBounds(sketch);
  if (!bounds) return '-5 -5 10 10';
  const { minX, minY, maxX, maxY } = bounds;
  const w = Math.max(maxX - minX, 2);
  const h = Math.max(maxY - minY, 2);
  const pad = Math.max(w, h) * 0.18 + 1;
  const x0 = (minX + maxX) / 2 - w / 2 - pad;
  const y0 = -(minY + maxY) / 2 - h / 2 - pad;
  return `${x0} ${y0} ${w + pad * 2} ${h + pad * 2}`;
}
