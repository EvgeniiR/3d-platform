import { type ReactNode, useEffect, useRef } from 'react';
import { trRich } from '../../trRich';
import { sameSketchSelection, selectSketchObject, type SketchSelection } from '../../../app/sketchSelection';
import { tr } from '../../../i18n/messages';
import type { Sketch } from '../../../model/types';
import { Button } from '../../atoms';
import { displayName } from '../../../math/format';

/** Repeated visible labels stay terse while their accessible names remain unambiguous. */
export function ordinalAccessibleNames(labels: readonly string[]): string[] {
  const canonical = labels.map((label) => label.trim().replace(/\s+/gu, ' '));
  const totals = new Map<string, number>();
  for (const label of canonical) totals.set(label, (totals.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return canonical.map((label) => {
    const ordinal = (seen.get(label) ?? 0) + 1;
    seen.set(label, ordinal);
    const total = totals.get(label) ?? 1;
    return total > 1 ? `${label} · ${ordinal}/${total}` : label;
  });
}

export function sketchObjectPickerItems(sketch: Sketch): {
  ref: SketchSelection;
  label: string;
  accessibleLabel: string;
}[] {
  const pointName = (id: string): string =>
    displayName(
      sketch.points
        .find((point) => point.id === id)
        ?.name.trim()
        .replace(/\s+/gu, ' ') || '?',
    );
  const labelledObjects: { ref: SketchSelection; label: string }[] = [
    ...sketch.points.map((point) => ({
      ref: { kind: 'point', id: point.id } as const,
      label: tr('Точка {{0}}', [displayName(point.name)]),
    })),
    ...sketch.lines.map((line) => ({
      ref: { kind: 'line', id: line.id } as const,
      label: `${line.kind === 'vector' ? tr('Вектор') : line.kind === 'ray' ? tr('Луч') : line.kind === 'line' ? tr('Прямая') : tr('Отрезок')} ${pointName(line.a)}${pointName(line.b)}`,
    })),
    ...sketch.circles.map((circle, index) => ({
      ref: { kind: 'circle', id: circle.id } as const,
      label: `${Math.abs(circle.rx - circle.ry) < 1e-9 ? tr('Окружность') : tr('Эллипс')} ${index + 1}`,
    })),
    ...sketch.blobs.map((blob) => ({
      ref: { kind: 'blob', id: blob.id } as const,
      label: blob.label.trim() ? tr('Плоскость {{0}}', [blob.label.trim()]) : tr('Плоскость без подписи'),
    })),
    ...sketch.angles.map((angle) => ({
      ref: { kind: 'angle', id: angle.id } as const,
      label: tr('Угол {{0}}{{1}}{{2}}', [pointName(angle.a), pointName(angle.vertex), pointName(angle.b)]),
    })),
    ...sketch.areas.map((area, index) => ({ ref: { kind: 'area', id: area.id } as const, label: tr('Область {{0}}', [index + 1]) })),
    ...sketch.strokes.map((stroke, index) => ({
      ref: { kind: 'stroke', id: stroke.id } as const,
      label: stroke.arrow ? tr('Выноска {{0}}', [index + 1]) : tr('Карандашный штрих {{0}}', [index + 1]),
    })),
    ...sketch.labels.map((label, index) => ({
      ref: { kind: 'label', id: label.id } as const,
      label: tr('Надпись {{0}}', [label.text.trim() || index + 1]),
    })),
  ];
  const visibleLabels = ordinalAccessibleNames(labelledObjects.map((object) => object.label));
  return labelledObjects.map((object, index) => ({
    ...object,
    label: visibleLabels[index],
    accessibleLabel: visibleLabels[index],
  }));
}

export function SketchObjectPicker({
  sketch,
  selections,
  onSelectionsChange,
  onClose,
}: {
  sketch: Sketch;
  selections: readonly SketchSelection[];
  onSelectionsChange: (selections: SketchSelection[]) => void;
  onClose: () => void;
}): ReactNode {
  const headingRef = useRef<HTMLElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // A teacher may intentionally repeat any visible name, not only a plane letter or free
  // label. Disambiguate the complete rendered list after every object type is assembled.
  const objects = sketchObjectPickerItems(sketch);

  return (
    <div className="context-panel sketch-object-picker" data-sketch-route="objects">
      <header className="context-panel__head">
        <Button size="sm" variant="ghost" onClick={onClose}>
          <span className="context-panel__back-icon" aria-hidden="true">
            ←
          </span>
          <span>{tr('Готово')}</span>
        </Button>
        <strong ref={headingRef} tabIndex={-1}>
          {tr('Объекты наброска')}
        </strong>
      </header>
      <div className="object-inspector__body">
        <p className="hint">
          {tr(
            'Выберите один объект для свойств или несколько для общего перемещения, дублирования и удаления. Список полностью доступен с клавиатуры.',
          )}
        </p>
        <p className="hint" aria-live="polite">
          {trRich('Выбрано: {{0}}', [selections.length])}
        </p>
        <div className="overview-actions">
          <Button size="sm" disabled={selections.length === 0} onClick={() => onSelectionsChange([])}>
            {tr('Снять выделение')}
          </Button>
        </div>
        <ul className="sketch-object-list" aria-label={tr('Все объекты наброска')}>
          {objects.map(({ ref, label, accessibleLabel }) => {
            const selected = selections.some((item) => sameSketchSelection(item, ref));
            return (
              <li key={`${ref.kind}:${ref.id}`}>
                <Button
                  active={selected}
                  ariaLabel={accessibleLabel}
                  onClick={() => onSelectionsChange(selectSketchObject(selections, ref, true))}
                >
                  {label}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
