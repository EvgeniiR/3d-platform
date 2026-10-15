/**
 * The transient picker over the drawing that names the plane clouds a line is hidden behind,
 * or is perpendicular to. The clouds can also be picked on the drawing itself.
 */

import { type ReactNode, useEffect, useRef } from 'react';
import { tr } from '../../i18n/messages';
import type { SketchRelationPick } from '../../app/sketchSelection';
import type { Sketch } from '../../model/types';
import { Button } from '../atoms';
import { ordinalAccessibleNames } from './inspector/SketchObjectPicker';

export interface SketchRelationPickerProps {
  sketch: Sketch;
  relationPick: SketchRelationPick;
  onBlobPick?: (blobId: string) => void;
  onFinish?: () => void;
  onCancel?: () => void;
}

export function SketchRelationPicker({ sketch, relationPick, onBlobPick, onFinish, onCancel }: SketchRelationPickerProps): ReactNode {
  const firstChoiceRef = useRef<HTMLInputElement>(null);
  const blobSignature = sketch.blobs.map((blob) => blob.id).join('\u0000');

  // The picker appears over the drawing, so keyboard work begins on its first real choice
  // immediately. Selection changes do not steal focus back from Done/Cancel; when Undo/delete
  // unmounts the focused choice, focus goes to the first surviving plane.
  useEffect(() => {
    const picker = firstChoiceRef.current?.closest('[data-testid="sketch-relation-picker"]');
    if (picker?.contains(document.activeElement)) return;
    firstChoiceRef.current?.focus();
  }, [relationPick.kind, relationPick.lineId, blobSignature]);

  const occlusion = relationPick.kind === 'occlusion';
  const selectedCount = occlusion ? relationPick.blobIds.length : relationPick.blobId ? 1 : 0;
  const labels = sketch.blobs.map((blob, index) => tr('Плоскость {{0}}', [blob.label.trim() || tr('без подписи {{0}}', [index + 1])]));
  const names = ordinalAccessibleNames(labels);
  return (
    <div className="canvas-overlay canvas-overlay--bottom sketch-relation-picker">
      <div
        className="overlay-group overlay-group--wrap sketch-relation-picker__panel"
        role="group"
        aria-label={occlusion ? tr('Плоскости, за которыми проходит линия') : tr('Плоскость, которой перпендикулярна линия')}
        data-testid="sketch-relation-picker"
      >
        <fieldset className="sketch-relation-picker__choices">
          <legend>{occlusion ? tr('Выберите одну или несколько плоскостей') : tr('Выберите одну плоскость')}</legend>
          <div className="sketch-relation-picker__list">
            {sketch.blobs.map((blob, index) => {
              const checked = occlusion ? relationPick.blobIds.includes(blob.id) : relationPick.blobId === blob.id;
              return (
                <label key={blob.id} className="sketch-relation-picker__choice">
                  <input
                    ref={index === 0 ? firstChoiceRef : undefined}
                    type={occlusion ? 'checkbox' : 'radio'}
                    name={relationPick.kind === 'perpendicular' ? `sketch-plane-${relationPick.lineId}` : undefined}
                    checked={checked}
                    aria-label={names[index]}
                    onChange={() => onBlobPick?.(blob.id)}
                  />
                  <span>{names[index]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <span className="overlay-note" role="status" aria-live="polite" aria-atomic="true">
          {occlusion ? tr('Выбрано: {{0}}', [selectedCount]) : selectedCount > 0 ? tr('Плоскость выбрана') : tr('Плоскость не выбрана')}
        </span>
        <span className="sr-only">{tr('Плоскости можно также выбирать прямо на чертеже. Escape отменяет выбор.')}</span>
        <Button size="sm" variant="primary" disabled={relationPick.kind === 'perpendicular' && !relationPick.blobId} onClick={onFinish}>
          {tr('Готово')}
        </Button>
        <Button size="sm" onClick={onCancel}>
          {tr('Отмена')}
        </Button>
      </div>
    </div>
  );
}
