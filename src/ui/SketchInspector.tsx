import { decimalLabel } from '../i18n/numbers';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Left column (“Construction”) for the “Sketch” page.
 *
 * Mirrors the shape of `FigurePanel`'s overview + object inspector — the same place the
 * platform already puts per-object properties and actions — but is its own component
 * rather than a branch inside `FigurePanel`. `FigurePanel` and its
 * `SceneObjectSelection`/`objectActions.ts` machinery belong to the exact model: task
 * slots, `StatementReference`, and every solver read through that one selection type. A
 * sketch object must never reach any of those (see `model/sketch.ts`'s doc comment), so
 * giving it a parallel, independent inspector keeps that boundary a structural fact
 * instead of a promise kept by convention inside one large switch.
 */

import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Action } from '../app/store';
import { selectSketchObject, sameSketchSelection, type SketchRelationPick, type SketchSelection } from '../app/sketchSelection';
import { sketchClearConfirmation, sketchPresetReplacementConfirmation } from '../app/sketchPresetChange';
import {
  addSketchArea,
  duplicateSketchObjects,
  isSketchEmpty,
  MIN_CIRCLE_RADIUS,
  normalizeSketchGeometryValue as normalizeSketchGeometryModelValue,
  reverseSketchLineIssue,
  setSketchLineKindIssue,
  sketchBlobFrame,
  sketchLineMidpoint,
  sketchPointAt,
  type SketchAnchoredLabelKind,
  type SketchObjectKind,
} from '../model/sketch';
import { SKETCH_PRESETS, type SketchPresetDef } from '../model/sketchPresets';
import type { Sketch, SketchLabelPlacement } from '../model/types';
import { Button, Field, Segmented, Switch, TextInput } from './atoms';
import { ConfirmModal } from './Modals';
import { SketchArtwork } from './SketchArtwork';
import { sketchDisplayBounds } from './sketchGeometry';

export interface SketchInspectorProps {
  sketch: Sketch;
  selection: SketchSelection | null;
  onSelect: (selection: SketchSelection | null) => void;
  selections?: readonly SketchSelection[];
  onSelectionsChange?: (selections: SketchSelection[]) => void;
  brand: ReactNode;
  /** Presentation keeps the drawing visible but removes every editing surface. */
  authoringDisabled?: boolean;
  onStartRelationPick?: (pick: SketchRelationPick) => void;
  /** Closing the all-objects keyboard route hands navigation back to the drawing. */
  onObjectPickerDone?: () => void;
  dispatch: (action: Action) => void;
}

function ContextHead({
  title,
  onBack,
  focusOnMount = true,
}: {
  title: string;
  onBack: () => void;
  /**
   * The label route passes `false`: it puts the caret straight into the text field
   * instead (see `SketchInspector`'s own `labelTextInput` effect), and this heading's
   * mount-time focus would otherwise compete with it for the caret.
   */
  focusOnMount?: boolean;
}): ReactNode {
  const heading = useRef<HTMLElement>(null);
  useEffect(() => {
    if (focusOnMount) heading.current?.focus();
  }, [focusOnMount]);
  return (
    <header className="context-panel__head">
      <Button size="sm" variant="ghost" onClick={onBack}>
        <span className="context-panel__back-icon" aria-hidden="true">←</span>
        <span>{tr("К обзору")}</span>
      </Button>
      <strong ref={heading} tabIndex={-1}>{title}</strong>
    </header>
  );
}

/**
 * “Highlight with color” — the one control every object route ends with, before its own delete.
 * One flag, not a palette: see `SketchAccent` in `model/types.ts` for why, and
 * `setSketchAccent` in `model/sketch.ts` for what it does to the document.
 */
function AccentToggle({
  kind,
  id,
  accent,
  dispatch,
}: {
  kind: SketchObjectKind;
  id: string;
  accent: boolean | undefined;
  dispatch: (action: Action) => void;
}): ReactNode {
  return (
    <Button
      active={!!accent}
      onClick={() => dispatch({ type: 'set-sketch-accent', kind, id, value: !accent })}
      title={tr("Красным выделяют то, о чём идёт речь: доказываемый отрезок, секущую плоскость. Цвет один — чертёж в пяти цветах перестаёт что-либо подчёркивать.")}
    >
      {accent ? tr("Выделено цветом") : tr("Выделить цветом")}
    </Button>
  );
}

/** Russian declension after a number — the same algorithm as in `app/store.ts`. */
function plural(count: number, one: string, few: string, many: string): string {
  if (appLocale() === 'en') return count === 1 ? one : many;
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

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
  const pointName = (id: string): string => (
    sketch.points.find((point) => point.id === id)?.name.trim().replace(/\s+/gu, ' ') || '?'
  );
  const labelledObjects: { ref: SketchSelection; label: string }[] = [
    ...sketch.points.map((point) => ({ ref: { kind: 'point', id: point.id } as const, label: tr("Точка {{0}}", [point.name]) })),
    ...sketch.lines.map((line) => ({
      ref: { kind: 'line', id: line.id } as const,
      label: `${line.kind === 'vector' ? tr("Вектор") : line.kind === 'ray' ? tr("Луч") : line.kind === 'line' ? tr("Прямая") : tr("Отрезок")} ${pointName(line.a)}${pointName(line.b)}`,
    })),
    ...sketch.circles.map((circle, index) => ({
      ref: { kind: 'circle', id: circle.id } as const,
      label: `${Math.abs(circle.rx - circle.ry) < 1e-9 ? tr("Окружность") : tr("Эллипс")} ${index + 1}`,
    })),
    ...sketch.blobs.map((blob) => ({
      ref: { kind: 'blob', id: blob.id } as const,
      label: blob.label.trim() ? tr("Плоскость {{0}}", [blob.label.trim()]) : tr("Плоскость без подписи"),
    })),
    ...sketch.angles.map((angle) => ({
      ref: { kind: 'angle', id: angle.id } as const,
      label: tr("Угол {{0}}{{1}}{{2}}", [pointName(angle.a), pointName(angle.vertex), pointName(angle.b)]),
    })),
    ...sketch.areas.map((area, index) => ({ ref: { kind: 'area', id: area.id } as const, label: tr("Область {{0}}", [index + 1]) })),
    ...sketch.strokes.map((stroke, index) => ({
      ref: { kind: 'stroke', id: stroke.id } as const,
      label: stroke.arrow ? tr("Выноска {{0}}", [index + 1]) : tr("Карандашный штрих {{0}}", [index + 1]),
    })),
    ...sketch.labels.map((label, index) => ({
      ref: { kind: 'label', id: label.id } as const,
      label: tr("Надпись {{0}}", [label.text.trim() || index + 1]),
    })),
  ];
  const visibleLabels = ordinalAccessibleNames(labelledObjects.map((object) => object.label));
  return labelledObjects.map((object, index) => ({
    ...object,
    label: visibleLabels[index],
    accessibleLabel: visibleLabels[index],
  }));
}

/** Kept exported here for focused component tests; the policy itself belongs to the model. */
export const normalizeSketchGeometryValue = normalizeSketchGeometryModelValue;

// A component-local counter restarts when the inspector returns to overview and remounts.
// History survives that route change, so focus visits need a module-lifetime identity.
let geometryEditVisit = 0;
export function nextSketchGeometryEditVisit(): string {
  geometryEditVisit += 1;
  return String(geometryEditVisit);
}

function GeometryNumber({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  /** The focus session keeps undo coalescing inside one field visit, never across visits. */
  onChange: (value: number, editSession: string) => void;
}): ReactNode {
  const displayValue = String(normalizeSketchGeometryValue(value));
  const [draft, setDraft] = useState(displayValue);
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);
  const dirty = useRef(false);
  const editSession = useRef('0');
  const skipBlurCommit = useRef(false);
  const errorId = useId();

  useEffect(() => {
    if (!focused.current) setDraft(displayValue);
  }, [displayValue]);

  const commit = (): void => {
    // Display precision is intentionally lower than the precision of some imported or
    // intrinsically derived geometry. Merely visiting the field must not rewrite that
    // untouched value to the formatted draft and create a phantom Undo step.
    if (!dirty.current) {
      setDraft(displayValue);
      return;
    }
    dirty.current = false;
    const next = Number(draft);
    const issue = draft.trim() === '' || !Number.isFinite(next)
      ? tr("Введите число. Оставлено прежнее значение.")
      : min !== undefined && next < min
        ? tr("Минимальное значение — {{0}}. Оставлено прежнее значение.", [decimalLabel(String(min))])
        : null;
    if (issue) {
      setDraft(displayValue);
      setError(issue);
      return;
    }
    const normalized = normalizeSketchGeometryValue(next);
    setError(null);
    setDraft(String(normalized));
    if (Math.abs(normalized - normalizeSketchGeometryValue(value)) > 1e-9) {
      onChange(normalized, editSession.current);
    }
  };

  return (
    <Field label={label} error={error} errorId={errorId}>
      <input
        className={`text-input text-input--geometry${error ? ' is-invalid' : ''}`}
        type="number"
        inputMode="decimal"
        step="0.001"
        min={min}
        value={draft}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        onFocus={() => {
          focused.current = true;
          dirty.current = false;
          editSession.current = nextSketchGeometryEditVisit();
          setError(null);
        }}
        onChange={(event) => {
          dirty.current = true;
          setDraft(event.currentTarget.value);
          if (error) setError(null);
        }}
        onBlur={() => {
          focused.current = false;
          if (skipBlurCommit.current) {
            skipBlurCommit.current = false;
            return;
          }
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            skipBlurCommit.current = true;
            dirty.current = false;
            setDraft(displayValue);
            setError(null);
            event.currentTarget.blur();
          }
        }}
      />
    </Field>
  );
}

/** Shared controls for the four labels whose automatic anchor belongs to an object. */
function LabelPlacementControls({
  kind,
  id,
  placement,
  dispatch,
}: {
  kind: SketchAnchoredLabelKind;
  id: string;
  placement: SketchLabelPlacement | undefined;
  dispatch: (action: Action) => void;
}): ReactNode {
  const [x, y] = placement?.offset ?? [0, 0];
  return (
    <div className="field sketch-label-placement">
      <span className="field__label">{tr("Размещение подписи")}</span>
      <Switch
        checked={!placement?.hidden}
        onChange={(visible) => dispatch({ type: 'set-sketch-label-hidden', kind, id, value: !visible })}
        label={tr("Показывать подпись")}
      />
      <div className="sketch-geometry-fields" role="group" aria-label={tr("Смещение подписи")}>
        <GeometryNumber
          label={tr("Смещение X")}
          value={x}
          onChange={(value, session) => dispatch({
            type: 'set-sketch-label-offset', kind, id, offset: [value, y], axis: 'x', editKey: session,
          })}
        />
        <GeometryNumber
          label={tr("Смещение Y")}
          value={y}
          onChange={(value, session) => dispatch({
            type: 'set-sketch-label-offset', kind, id, offset: [x, value], axis: 'y', editKey: session,
          })}
        />
      </div>
      <Button
        size="sm"
        variant="ghost"
        disabled={x === 0 && y === 0}
        onClick={() => dispatch({ type: 'set-sketch-label-offset', kind, id, offset: [0, 0], axis: 'both' })}
      >{tr("Сбросить положение")}</Button>
    </div>
  );
}

export function SketchInspector(props: SketchInspectorProps): ReactNode {
  const { sketch, selection, onSelect, dispatch } = props;
  const activeSelections = props.selections ?? (selection ? [selection] : []);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [objectsOpen, setObjectsOpen] = useState(false);

  // Picking an object on the canvas (still reachable while the picker is open) should
  // land on that object's own route next time the sidebar has a chance to render it, not
  // reopen a stale picker the moment the selection is cleared again.
  useEffect(() => {
    if (activeSelections.length > 0) setPresetsOpen(false);
  }, [activeSelections.length]);

  // A label is only its text, so landing on its route must land the caret in the text
  // field, not just open the panel (see `SketchPanel.handleTap`'s doc comment for why a
  // freshly placed label selects itself). A plain `autoFocus` on the field would only
  // fire the first time — placing a second label in the same session reuses the same DOM
  // node (same route, same shape of the tree) rather than remounting it, so a second
  // `autoFocus` would never fire. Keying this effect on the label's own id instead
  // re-focuses on every distinct label the teacher lands on, created or merely
  // reselected. The label route also passes `focusOnMount={false}` to `ContextHead` so
  // its own heading-focus effect does not fight this one for the caret.
  const labelTextInput = useRef<HTMLInputElement>(null);
  const focusedLabelId = selection?.kind === 'label' ? selection.id : null;
  useEffect(() => {
    if (focusedLabelId) labelTextInput.current?.focus();
  }, [focusedLabelId]);
  const blobLabelInput = useRef<HTMLInputElement>(null);
  const focusedBlobId = selection?.kind === 'blob' ? selection.id : null;
  useEffect(() => {
    if (focusedBlobId) blobLabelInput.current?.focus();
  }, [focusedBlobId]);

  const overview = (
    <SketchOverview
      {...props}
      onOpenPresets={() => setPresetsOpen(true)}
      onOpenObjects={() => {
        dispatch({ type: 'set-mode', mode: 'select' });
        setObjectsOpen(true);
      }}
    />
  );

  if (!props.authoringDisabled && objectsOpen) {
    return (
      <SketchObjectPicker
        sketch={sketch}
        selections={activeSelections}
        onSelectionsChange={(next) => {
          if (props.onSelectionsChange) props.onSelectionsChange(next);
          else onSelect(next[0] ?? null);
        }}
        onClose={() => {
          const single = activeSelections.length === 1 ? activeSelections[0] : null;
          setObjectsOpen(false);
          if (!single) {
            props.onObjectPickerDone?.();
            return;
          }
          requestAnimationFrame(() => {
            const route = document.querySelector<HTMLElement>(`[data-sketch-route="${single.kind}"]`);
            if (!route) return;
            const preferred: Partial<Record<SketchSelection['kind'], string>> = {
              point: `[aria-label="${tr('Имя точки наброска')}"]`,
              line: `[aria-label="${tr('Подпись у линии наброска')}"]`,
              blob: `[aria-label="${tr('Подпись условной плоскости')}"]`,
              circle: `[aria-label="${tr('Ширина')}"]`,
              angle: `[aria-label="${tr('Подпись пометки угла')}"]`,
              label: `[aria-label="${tr('Текст надписи наброска')}"]`,
            };
            const target = (preferred[single.kind]
              ? route.querySelector<HTMLElement>(preferred[single.kind]!)
              : null)
              ?? route.querySelector<HTMLElement>('.object-inspector__body input, .object-inspector__body select, .object-inspector__body button');
            target?.focus();
          });
        }}
      />
    );
  }

  if (props.authoringDisabled || !selection) {
    if (presetsOpen) {
      return <SketchPresetPicker sketch={sketch} dispatch={dispatch} onClose={() => setPresetsOpen(false)} />;
    }
    return overview;
  }

  const selectCopies = (refs: readonly SketchSelection[]): void => {
    const prediction = duplicateSketchObjects(sketch, refs);
    dispatch({ type: 'duplicate-sketch-objects', refs });
    if (props.onSelectionsChange) props.onSelectionsChange(prediction.refs);
    else onSelect(prediction.refs[0] ?? null);
  };

  if (activeSelections.length > 1) {
    const selectedPointIds = activeSelections
      .filter((item): item is SketchSelection & { kind: 'point' } => item.kind === 'point')
      .map((item) => item.id);
    return (
      <div className="context-panel object-inspector" data-sketch-route="group">
        <ContextHead title={tr("Выбрано: {{0}}", [activeSelections.length])} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">{tr("Перетащите любой выбранный объект — вся группа сдвинется вместе. Общие точки линий и углов сохраняют соединения.")}</p>
          {selectedPointIds.length >= 3 ? (
            <Button onClick={() => {
              const prediction = addSketchArea(sketch, selectedPointIds);
              dispatch({ type: 'add-sketch-area', pointIds: selectedPointIds });
              if (prediction) props.onSelectionsChange?.([{ kind: 'area', id: prediction.id }]);
            }}>{tr("Создать область по выбранным точкам")}</Button>
          ) : null}
          <Button onClick={() => selectCopies(activeSelections)}>{tr("Дублировать группу")}</Button>
          <Button
            variant="danger"
            onClick={() => {
              dispatch({ type: 'remove-sketch-objects', refs: activeSelections });
              onSelect(null);
            }}
          >{tr("Удалить выбранное")}</Button>
        </div>
      </div>
    );
  }

  const duplicateButton = (
    <Button onClick={() => selectCopies([selection])}>{tr("Дублировать")}</Button>
  );

  if (selection.kind === 'point') {
    const point = sketch.points.find((p) => p.id === selection.id);
    if (!point) return overview;
    const dependentLines = sketch.lines.filter((line) => line.a === point.id || line.b === point.id).length;
    const dependentAngles = sketch.angles.filter(
      (angle) => angle.vertex === point.id || angle.a === point.id || angle.b === point.id,
    ).length;
    return (
      <div className="context-panel object-inspector" data-sketch-route="point">
        <ContextHead title={tr("Точка {{0}}", [point.name])} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <Field label={tr("Имя точки")}>
            <TextInput
              value={point.name}
              onChange={(name) => dispatch({ type: 'rename-sketch-point', id: point.id, name })}
              ariaLabel={tr("Имя точки наброска")}
            />
          </Field>
          {point.name.trim() ? (
            <LabelPlacementControls
              kind="point"
              id={point.id}
              placement={point.labelPlacement}
              dispatch={dispatch}
            />
          ) : null}
          <p className="hint">{tr("Точка — часть схемы, не точная координата: её можно свободно перетащить инструментом «Выбрать».")}</p>
          {dependentLines > 0 ? (
            <p className="hint">{tr("Вместе с точкой пропадёт ")}{dependentLines} {plural(dependentLines, tr("линия"), tr("линии"), tr("линий"))}{tr(" наброска.")}</p>
          ) : null}
          {dependentAngles > 0 ? (
            <p className="hint">{tr("И ")}{dependentAngles} {plural(dependentAngles, tr("пометка угла"), tr("пометки угла"), tr("пометок угла"))}{tr(": без своих трёх точек угол нечем нарисовать.")}</p>
          ) : null}
          <AccentToggle kind="point" id={point.id} accent={point.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-point', id: point.id }); onSelect(null); }}
          >{tr("Удалить точку")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'line') {
    const line = sketch.lines.find((l) => l.id === selection.id);
    if (!line) return overview;
    const a = sketch.points.find((p) => p.id === line.a);
    const b = sketch.points.find((p) => p.id === line.b);
    const title = a && b ? tr("Линия {{0}}{{1}}", [a.name, b.name]) : tr("Линия");
    // «Добавить середину» is greyed out when a point already stands there: an action that can
    // only refuse must not look available — the same device as the like-named action of the
    // exact scene (`midpointActions` in `app/objectActions.ts`).
    const middle = sketchLineMidpoint(sketch, line.id);
    const atMiddle = middle ? sketchPointAt(sketch, middle[0], middle[1]) : undefined;
    const lineKinds = [
      { value: 'segment' as const, label: tr("Отрезок") },
      { value: 'ray' as const, label: tr("Луч") },
      { value: 'line' as const, label: tr("Прямая") },
      { value: 'vector' as const, label: tr("Вектор") },
    ].map((option) => {
      const duplicate = setSketchLineKindIssue(sketch, line.id, option.value) === 'duplicate';
      return {
        ...option,
        disabled: duplicate,
        title: duplicate ? tr("Такая линия с теми же концами, типом и направлением уже есть.") : undefined,
      };
    });
    const hasKindCollision = lineKinds.some((option) => option.disabled);
    const reverseCollision = reverseSketchLineIssue(sketch, line.id) === 'duplicate';
    return (
      <div className="context-panel object-inspector" data-sketch-route="line">
        <ContextHead title={title} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">{tr("Для частично скрытой линии укажите плоскость ниже: внутри её контура линия станет штриховой, снаружи останется сплошной. Простое пересечение ничего не меняет — линия может лежать в самой плоскости.")}</p>
          <div className="field">
            <span className="field__label">{tr("Тип")}</span>
            <Segmented
              value={line.kind ?? 'segment'}
              onChange={(kind) => dispatch({ type: 'set-sketch-line-kind', id: line.id, kind })}
              ariaLabel={tr("Тип линии наброска")}
              options={lineKinds}
            />
            {hasKindCollision ? (
              <p className="hint">{tr("Недоступный тип уже существует между этими точками; второй одинаковый объект не создаётся.")}</p>
            ) : null}
          </div>
          <div className="field">
            <span className="field__label">{tr("Видимость всей линии")}</span>
            <Segmented
              value={line.dashed ? 'dashed' : 'solid'}
              onChange={(value) => dispatch({ type: 'set-sketch-line-dashed', id: line.id, value: value === 'dashed' })}
              ariaLabel={tr("Видимость всей линии")}
              options={[
                { value: 'solid', label: tr("Сплошная"), icon: '━' },
                { value: 'dashed', label: tr("Скрытая"), icon: '┄' },
              ]}
            />
          </div>
          {(line.kind ?? 'segment') === 'segment' || line.kind === 'vector' ? (
            <div className="field">
              <span className="field__label">{tr("Засечки равенства")}</span>
              <Segmented
                value={String(line.equalMarks)}
                onChange={(value) => dispatch({ type: 'set-sketch-line-equal-marks', id: line.id, value: Number(value) as 0 | 1 | 2 | 3 })}
                ariaLabel={tr("Количество засечек равенства")}
                options={[
                  { value: '0', label: tr("Нет"), icon: '—' },
                  { value: '1', label: '1', icon: '/' },
                  { value: '2', label: '2', icon: '//' },
                  { value: '3', label: '3', icon: '///' },
                ]}
              />
            </div>
          ) : null}
          <div className="field">
            <span className="field__label">{tr("Параллельность")}</span>
            <Segmented
              value={String(line.parallelMarks)}
              onChange={(value) => dispatch({ type: 'set-sketch-line-parallel-marks', id: line.id, value: Number(value) as 0 | 1 | 2 })}
              ariaLabel={tr("Количество стрелок параллельности")}
              options={[
                { value: '0', label: tr("Нет"), icon: '—' },
                { value: '1', label: '1', icon: '›' },
                { value: '2', label: '2', icon: '≫' },
              ]}
            />
          </div>
          {sketch.blobs.length > 0 ? (
            <div className="field">
              <span className="field__label">{tr("Проходит за плоскостью")}</span>
              {line.dashed ? (
                <p className="hint">{tr("Вся линия уже скрытая. Сделайте её сплошной, чтобы указать только части за плоскостью.")}</p>
              ) : (
                <>
                  <p className="hint">{tr("Выбрано: ")}{(line.occludedBy ?? []).length}{tr(". Плоскости подсвечиваются на холсте — список не разрастается с чертежом.")}</p>
                  <Button onClick={() => props.onStartRelationPick?.({
                    kind: 'occlusion',
                    lineId: line.id,
                    blobIds: [...(line.occludedBy ?? [])],
                  })}>{tr("Выбрать плоскости на чертеже")}</Button>
                </>
              )}
            </div>
          ) : null}
          {line.kind === 'ray' || line.kind === 'vector' ? (
            <Button
              disabled={reverseCollision}
              title={reverseCollision
                ? tr("Обратное направление уже занято другой линией того же типа.")
                : tr("Поменять начало и конец направленной линии местами.")}
              onClick={() => dispatch({ type: 'reverse-sketch-line', id: line.id })}
            >{tr("Развернуть направление")}</Button>
          ) : null}
          {reverseCollision ? (
            <p className="hint">{tr("Развернуть нельзя: линия того же типа в обратном направлении уже есть.")}</p>
          ) : null}
          {sketch.blobs.length > 0 ? (
            <div className="field">
              <span className="field__label">{tr("Перпендикуляр к плоскости")}</span>
              <p className="hint">
                {line.perpendicularTo
                  ? tr("Выбрана плоскость {{0}}.", [sketch.blobs.find((blob) => blob.id === line.perpendicularTo?.blobId)?.label || tr("без подписи")])
                  : tr("Плоскость не выбрана.")}
              </p>
              <Button onClick={() => props.onStartRelationPick?.({
                kind: 'perpendicular',
                lineId: line.id,
                blobId: line.perpendicularTo?.blobId ?? null,
                at: line.perpendicularTo?.at ?? 'a',
              })}>{tr("Выбрать плоскость на чертеже")}</Button>
              {line.perpendicularTo ? (
                <Button onClick={() => dispatch({ type: 'set-sketch-line-perpendicular-to', id: line.id, value: undefined })}>{tr("Убрать отметку")}</Button>
              ) : null}
              {line.perpendicularTo ? (
                <Segmented
                  value={line.perpendicularTo.at}
                  onChange={(at) => dispatch({
                    type: 'set-sketch-line-perpendicular-to',
                    id: line.id,
                    value: { blobId: line.perpendicularTo!.blobId, at },
                  })}
                  ariaLabel={tr("Конец линии со знаком перпендикулярности")}
                  options={[
                    { value: 'a', label: a?.name ?? 'A' },
                    { value: 'b', label: b?.name ?? 'B' },
                  ]}
                />
              ) : null}
            </div>
          ) : null}
          <Button
            disabled={Boolean(atMiddle)}
            onClick={() => dispatch({ type: 'add-sketch-midpoint', id: line.id })}
            title={atMiddle
              ? tr("Здесь уже стоит точка {{0}}.", [atMiddle.name])
              : tr("Ставит обычную точку наброска ровно посередине линии. Она останется там, где поставлена: у наброска нет связей, и за концами линии она не поедет.")}
          >{tr("Добавить середину")}</Button>
          <Field label={tr("Подпись у линии")}>
            <TextInput
              value={line.caption ?? ''}
              onChange={(caption) => {
                if (caption !== (line.caption ?? '')) {
                  dispatch({ type: 'caption-sketch-line', id: line.id, caption });
                }
              }}
              placeholder={tr("a, 5 см, h")}
              ariaLabel={tr("Подпись у линии наброска")}
              width="8em"
            />
          </Field>
          <p className="hint">{tr("Подпись держится середины линии и едет вместе с её концами — в отличие от «Надписи», которая стоит там, где её поставили.")}</p>
          {line.caption?.trim() ? (
            <LabelPlacementControls
              kind="line"
              id={line.id}
              placement={line.labelPlacement}
              dispatch={dispatch}
            />
          ) : null}
          <AccentToggle kind="line" id={line.id} accent={line.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-line', id: line.id }); onSelect(null); }}
          >{tr("Удалить линию")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'blob') {
    const blob = sketch.blobs.find((b) => b.id === selection.id);
    if (!blob) return overview;
    const blobFrame = sketchBlobFrame(blob);
    const blobGeometry = blobFrame ? {
      width: blobFrame.width,
      height: blobFrame.height,
      rotation: blobFrame.rotation,
    } : null;
    return (
      <div className="context-panel object-inspector" data-sketch-route="blob">
        <ContextHead
          title={blob.label ? tr("Плоскость {{0}}", [blob.label]) : tr("Плоскость-облако")}
          onBack={() => onSelect(null)}
          focusOnMount={false}
        />
        <div className="object-inspector__body">
          <Field label={tr("Буква плоскости")}>
            <TextInput
              value={blob.label}
              onChange={(label) => dispatch({ type: 'relabel-sketch-blob', id: blob.id, label })}
              placeholder="α"
              ariaLabel={tr("Подпись условной плоскости")}
              inputRef={blobLabelInput}
              width="6em"
            />
          </Field>
          {blob.label.trim() ? (
            <LabelPlacementControls
              kind="blob"
              id={blob.id}
              placement={blob.labelPlacement}
              dispatch={dispatch}
            />
          ) : null}
          <p className="hint">{tr("Облако — метка, а не грань: оно двигается и удаляется целиком, без вершин.")}</p>
          {blobGeometry ? (
            <div className="sketch-geometry-fields" role="group" aria-label={tr("Размер и поворот плоскости")}>
              <GeometryNumber
                label={tr("Ширина")}
                value={blobGeometry.width}
                min={0.1}
                onChange={(width, session) => dispatch({
                  type: 'set-sketch-blob-geometry',
                  id: blob.id,
                  geometry: { ...blobGeometry, width },
                  editKey: `width:${session}`,
                })}
              />
              <GeometryNumber
                label={tr("Высота")}
                value={blobGeometry.height}
                min={0.1}
                onChange={(height, session) => dispatch({
                  type: 'set-sketch-blob-geometry',
                  id: blob.id,
                  geometry: { ...blobGeometry, height },
                  editKey: `height:${session}`,
                })}
              />
              <GeometryNumber
                label={tr("Поворот, °")}
                value={blobGeometry.rotation}
                onChange={(rotation, session) => dispatch({
                  type: 'set-sketch-blob-geometry',
                  id: blob.id,
                  geometry: { ...blobGeometry, rotation },
                  editKey: `rotation:${session}`,
                })}
              />
            </div>
          ) : null}
          {sketch.lines.length > 0 ? (
            <div className="field">
              <span className="field__label">{tr("Линии за этой плоскостью")}</span>
              <p className="hint">{tr("За плоскостью проходят линий: ")}{sketch.lines.filter((line) => (line.occludedBy ?? []).includes(blob.id)).length}{tr(". Выберите нужную линию на холсте и нажмите «Выбрать плоскости на чертеже» — так даже большой чертёж не превращается в длинный неоднозначный список.")}</p>
            </div>
          ) : null}
          <AccentToggle kind="blob" id={blob.id} accent={blob.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-blob', id: blob.id }); onSelect(null); }}
          >{tr("Удалить плоскость")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'stroke') {
    const stroke = sketch.strokes.find((s) => s.id === selection.id);
    if (!stroke) return overview;
    return (
      <div className="context-panel object-inspector" data-sketch-route="stroke">
        <ContextHead title={tr("Карандашный штрих")} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">{tr("Штрих остаётся таким, как нарисован: у него нет концов-точек и он никуда не привязан. Двигается и удаляется целиком в режиме «Выбрать».")}</p>
          <Segmented
            value={stroke.dashed ? 'dashed' : 'solid'}
            onChange={(value) => dispatch({ type: 'set-sketch-stroke-dashed', id: stroke.id, value: value === 'dashed' })}
            ariaLabel={tr("Стиль карандашного штриха")}
            options={[
              { value: 'solid', label: tr("Сплошной"), icon: '━' },
              { value: 'dashed', label: tr("Штриховой"), icon: '┄' },
            ]}
          />
          <Switch
            checked={Boolean(stroke.arrow)}
            onChange={(value) => dispatch({ type: 'set-sketch-stroke-arrow', id: stroke.id, value })}
            label={tr("Стрелка на конце")}
            title={tr("Превращает карандашный штрих в кривую выноску или соединитель.")}
          />
          <AccentToggle kind="stroke" id={stroke.id} accent={stroke.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-stroke', id: stroke.id }); onSelect(null); }}
          >{tr("Удалить штрих")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'circle') {
    const circle = sketch.circles.find((c) => c.id === selection.id);
    if (!circle) return overview;
    const round = Math.abs(circle.rx - circle.ry) < 1e-9;
    return (
      <div className="context-panel object-inspector" data-sketch-route="circle">
        <ContextHead title={round ? tr("Окружность") : tr("Эллипс")} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">
            {round
              ? tr("Ровная окружность — например, вписанная или описанная в планиметрической задаче.")
              : tr("Сплюснутая окружность — так в учебнике рисуют основание конуса или цилиндра, видимое под углом.")}
          </p>
          <div className="sketch-geometry-fields" role="group" aria-label={tr("Размер и поворот окружности")}>
            <GeometryNumber
              label={tr("Ширина")}
              value={circle.rx * 2}
              min={MIN_CIRCLE_RADIUS * 2}
              onChange={(width, session) => dispatch({
                type: 'set-sketch-circle-geometry',
                id: circle.id,
                geometry: { ...circle, rx: width / 2 },
                editKey: `width:${session}`,
              })}
            />
            <GeometryNumber
              label={tr("Высота")}
              value={circle.ry * 2}
              min={MIN_CIRCLE_RADIUS * 2}
              onChange={(height, session) => dispatch({
                type: 'set-sketch-circle-geometry',
                id: circle.id,
                geometry: { ...circle, ry: height / 2 },
                editKey: `height:${session}`,
              })}
            />
            <GeometryNumber
              label={tr("Поворот, °")}
              value={circle.rotation ?? 0}
              onChange={(rotation, session) => dispatch({
                type: 'set-sketch-circle-geometry',
                id: circle.id,
                geometry: { ...circle, rotation },
                editKey: `rotation:${session}`,
              })}
            />
          </div>
          <div className="field">
            <span className="field__label">{tr("Видимость контура")}</span>
            <Segmented
              value={circle.style}
              onChange={(style) => dispatch({ type: 'set-sketch-circle-style', id: circle.id, style })}
              ariaLabel={tr("Видимость контура окружности")}
              options={[
                { value: 'solid', label: tr("Сплошной"), icon: '○' },
                { value: 'dashed', label: tr("Скрытый"), icon: '◌' },
                { value: 'far-dashed', label: tr("Дальняя часть"), icon: '◒' },
              ]}
            />
          </div>
          <p className="hint">{tr("«Дальняя половина штрихом» — для основания тела, стоящего на плоскости: ближняя половина видна, дальняя проходит за телом.")}</p>
          <AccentToggle kind="circle" id={circle.id} accent={circle.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-circle', id: circle.id }); onSelect(null); }}
          >{tr("Удалить окружность")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'angle') {
    const angle = sketch.angles.find((a) => a.id === selection.id);
    if (!angle) return overview;
    const vertex = sketch.points.find((p) => p.id === angle.vertex);
    const sideA = sketch.points.find((p) => p.id === angle.a);
    const sideB = sketch.points.find((p) => p.id === angle.b);
    const title = vertex && sideA && sideB ? tr("Угол {{0}}{{1}}{{2}}", [sideA.name, vertex.name, sideB.name]) : tr("Пометка угла");
    return (
      <div className="context-panel object-inspector" data-sketch-route="angle">
        <ContextHead title={title} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">{tr("Пометка — условная, как засечки равенства: «прямой угол» здесь означает «считаем его прямым», а не измеренный на чертеже. Она держится своих трёх точек и едет вместе с ними.")}</p>
          <Field label={tr("Подпись угла")}>
            <TextInput
              value={angle.label}
              onChange={(text) => {
                if (text !== angle.label) dispatch({ type: 'relabel-sketch-angle', id: angle.id, label: text });
              }}
              placeholder="α, 30°"
              ariaLabel={tr("Подпись пометки угла")}
              width="7em"
            />
          </Field>
          {angle.label.trim() ? (
            <LabelPlacementControls
              kind="angle"
              id={angle.id}
              placement={angle.labelPlacement}
              dispatch={dispatch}
            />
          ) : null}
          <Segmented
            value={angle.square ? 'square' : 'arc'}
            onChange={(value) => dispatch({ type: 'set-sketch-angle-square', id: angle.id, value: value === 'square' })}
            ariaLabel={tr("Форма пометки угла")}
            options={[
              { value: 'arc', label: tr("Дуга"), icon: '⌒' },
              { value: 'square', label: tr("Прямой"), icon: '∟' },
            ]}
          />
          {angle.square ? null : (
            <div className="field">
              <span className="field__label">{tr("Дуги равенства")}</span>
              <Segmented
                value={String(angle.arcs)}
                onChange={(value) => dispatch({ type: 'set-sketch-angle-arcs', id: angle.id, value: Number(value) as 1 | 2 | 3 })}
                ariaLabel={tr("Количество дуг угла")}
                options={[
                  { value: '1', label: '1', icon: '⌒' },
                  { value: '2', label: '2', icon: '≋' },
                  { value: '3', label: '3', icon: '≋' },
                ]}
              />
            </div>
          )}
          <AccentToggle kind="angle" id={angle.id} accent={angle.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-angle', id: angle.id }); onSelect(null); }}
          >{tr("Удалить пометку")}</Button>
        </div>
      </div>
    );
  }

  if (selection.kind === 'area') {
    const area = sketch.areas.find((candidate) => candidate.id === selection.id);
    if (!area) return overview;
    return (
      <div className="context-panel object-inspector" data-sketch-route="area">
        <ContextHead title={tr("Замкнутая область")} onBack={() => onSelect(null)} />
        <div className="object-inspector__body">
          <p className="hint">{tr("Лёгкая заливка или штриховка отмечает сечение и грань, не превращая набросок в точную геометрию.")}</p>
          <Segmented
            value={area.style}
            onChange={(style) => dispatch({ type: 'set-sketch-area-style', id: area.id, style })}
            ariaLabel={tr("Оформление замкнутой области")}
            options={[
              { value: 'fill', label: tr("Заливка") },
              { value: 'hatch', label: tr("Штриховка") },
            ]}
          />
          <AccentToggle kind="area" id={area.id} accent={area.accent} dispatch={dispatch} />
          {duplicateButton}
          <Button
            variant="danger"
            onClick={() => { dispatch({ type: 'remove-sketch-area', id: area.id }); onSelect(null); }}
          >{tr("Удалить область")}</Button>
        </div>
      </div>
    );
  }

  const label = sketch.labels.find((l) => l.id === selection.id);
  if (!label) return overview;
  return (
    <div className="context-panel object-inspector" data-sketch-route="label">
      <ContextHead title={tr("Надпись")} onBack={() => onSelect(null)} focusOnMount={false} />
      <div className="object-inspector__body">
        <Field label={tr("Текст")}>
          <TextInput
            value={label.text}
            onChange={(text) => dispatch({ type: 'edit-sketch-label', id: label.id, text })}
            placeholder={tr("Произвольная надпись")}
            ariaLabel={tr("Текст надписи наброска")}
            inputRef={labelTextInput}
          />
        </Field>
        <AccentToggle kind="label" id={label.id} accent={label.accent} dispatch={dispatch} />
        {duplicateButton}
        <Button
          variant="danger"
          onClick={() => { dispatch({ type: 'remove-sketch-label', id: label.id }); onSelect(null); }}
        >{tr("Удалить надпись")}</Button>
      </div>
    </div>
  );
}

/**
 * The whole-sketch actions, and the door into one object's properties.
 *
 * The column owns what applies to the drawing as a whole; the rail beside it owns the
 * tools. It used to own both: two paragraphs (632 of the overview's 755 characters on an
 * empty document, against two buttons) spelled out the tool list a teacher could read off
 * the rail one hand's width to the right — and spelled some of it under names the buttons
 * do not carry, so the prose taught a vocabulary the interface then failed to answer to.
 * The pointer at the rail is not lost with them: `App.tsx`'s status line under the canvas
 * already says «Выберите инструмент в рельсе слева от чертежа» for exactly the state in
 * which nothing is chosen, and it says so where the teacher's eyes already are.
 *
 * What could not be cut is the one sentence separating a sketch from an exact drawing.
 * Mistaking a schematic for computed geometry is this product's central confusion, and
 * the overview of the page that invites it is where that has to be said.
 *
 * «Готовые схемы» inserts; «Очистить набросок» discards a drawing, so it stands alone
 * after a separator, the same idiom the context menu uses for its own destructive entries
 * (`docs/architecture.md`, UI section: «Destructive actions sit last, behind a
 * separator»).
 *
 * «Очистить набросок» (`clear-sketch` in `app/store.ts`) only appears once there is
 * something to clear (`isSketchEmpty`) — an action that could only ever do nothing must
 * not sit there looking available — and asks first through `sketchClearConfirmation`
 * exactly when that would discard a drawing, the same empty-sketch guard
 * `sketchPresetReplacementConfirmation` already uses for inserting a preset over one.
 *
 * There is deliberately no figure-removal action here. A document without a figure is
 * reached only through «Изменить → Заготовка фигуры → Пустая сцена» in the template
 * list — that remains the right door for its own, different scenario (building an
 * arbitrary convex polyhedron vertex by vertex, per the in-app help), and is not this
 * page's concern: the sketch works independently of the figure, never reads its points,
 * and has nothing of its own to say about starting a document without one.
 */
function SketchOverview(props: SketchInspectorProps & { onOpenPresets: () => void; onOpenObjects: () => void }): ReactNode {
  const { sketch, dispatch } = props;
  const empty = isSketchEmpty(sketch);
  const [confirmClear, setConfirmClear] = useState(false);
  const clearConfirmation = sketchClearConfirmation(sketch);

  const clearSketch = (): void => dispatch({ type: 'clear-sketch' });
  const handleClearSketch = (): void => {
    if (!clearConfirmation) clearSketch();
    else setConfirmClear(true);
  };

  return (
    <div className="panel figure-overview" data-sketch-route="overview">
      {confirmClear && clearConfirmation ? (
        <ConfirmModal
          title={clearConfirmation.title}
          consequence={clearConfirmation.consequence}
          confirmLabel={clearConfirmation.confirmLabel}
          onConfirm={clearSketch}
          onClose={() => setConfirmClear(false)}
        />
      ) : null}
      {props.brand}
      <section className="overview-card" aria-labelledby="sketch-overview-heading">
        <div className="overview-card__head">
          <div>
            <span className="overview-card__eyebrow">{tr("Условный чертёж")}</span>
            <h3 id="sketch-overview-heading">{tr("Набросок")}</h3>
          </div>
        </div>
        {/* The line that must survive every cut: a sketch looks like geometry and is not. */}
        <p className="overview-card__summary">{tr("По образцу учебника: иллюстрация к условию, а не точная геометрия — набросок не участвует ни в решателях, ни в «Выбрать на чертеже».")}</p>
        {props.authoringDisabled ? (
          <p className="overview-card__summary">{tr("Свойства объектов наброска скрыты в режиме показа.")}</p>
        ) : empty ? null : (
          <div className="object-counts">
            <span>{tr("точки: ")}{sketch.points.length}</span>
            <span>{tr("линии: ")}{sketch.lines.length}</span>
            {sketch.circles.length > 0 ? <span>{tr("окружности: ")}{sketch.circles.length}</span> : null}
            {sketch.angles.length > 0 ? <span>{tr("углы: ")}{sketch.angles.length}</span> : null}
            {sketch.strokes.length > 0 ? <span>{tr("штрихи: ")}{sketch.strokes.length}</span> : null}
            {sketch.areas.length > 0 ? <span>{tr("области: ")}{sketch.areas.length}</span> : null}
            <span>{tr("плоскости: ")}{sketch.blobs.length}</span>
            <span>{tr("надписи: ")}{sketch.labels.length}</span>
          </div>
        )}
        {props.authoringDisabled ? null : (
          <>
            {/*
              One line, and it says what this column does — not what the rail does. On an
              empty sketch that is the offer below it; once something is drawn it is the
              route into properties, which is the only place a teacher would not guess.
            */}
            <p className="hint">
              {empty
                ? tr("Начните с готовой схемы — или рисуйте сами инструментами в рельсе слева.")
                : tr("Щелчок по объекту в режиме «Выбрать» открывает его свойства здесь.")}
            </p>
            <div className="overview-actions">
              {/* On an empty page this is the one move the column offers, so it looks like one. */}
              <Button variant={empty ? 'primary' : 'default'} onClick={props.onOpenPresets}>{tr("Готовые схемы")}</Button>
              {!empty ? <Button onClick={props.onOpenObjects}>{tr("Объекты наброска")}</Button> : null}
            </div>
          </>
        )}
        {!props.authoringDisabled && !empty ? (
          <div className="overview-actions overview-actions--destructive">
            <Button variant="danger" onClick={handleClearSketch}>{tr("Очистить набросок")}</Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function SketchObjectPicker({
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
          <span className="context-panel__back-icon" aria-hidden="true">←</span>
          <span>{tr("Готово")}</span>
        </Button>
        <strong ref={headingRef} tabIndex={-1}>{tr("Объекты наброска")}</strong>
      </header>
      <div className="object-inspector__body">
        <p className="hint">{tr("Выберите один объект для свойств или несколько для общего перемещения, дублирования и удаления. Список полностью доступен с клавиатуры.")}</p>
        <p className="hint" aria-live="polite">{tr("Выбрано: ")}{selections.length}</p>
        <div className="overview-actions">
          <Button size="sm" disabled={selections.length === 0} onClick={() => onSelectionsChange([])}>{tr("Снять выделение")}</Button>
        </div>
        <ul className="sketch-object-list" aria-label={tr("Все объекты наброска")}>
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

/**
 * The library of ready-made configurations (`model/sketchPresets.ts`), each shown with a
 * small non-interactive preview drawn by the very same `SketchArtwork` the live canvas
 * uses — a name alone would not tell «две скрещивающиеся прямые» from «три параллельные»
 * apart, and a picture is the honest way to show what a preset actually is before a
 * teacher commits to it.
 *
 * Inserting a preset replaces the whole sketch (`insert-sketch-preset` in `app/store.ts`
 * is one dispatch, one undo step). When there is already something to lose,
 * `sketchPresetReplacementConfirmation` gates it behind the same confirm/cancel modal
 * `taskReplacementConfirmation` uses for replacing a task — the precedent this follows
 * for "meaningful work would be silently discarded" (AGENTS.md, destructive actions).
 */
function SketchPresetPicker({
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

  const previews = useMemo(
    () => SKETCH_PRESETS.map((preset) => ({ preset, built: preset.build() })),
    [],
  );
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
          <span className="context-panel__back-icon" aria-hidden="true">←</span>
          <span>{tr("К обзору")}</span>
        </Button>
        <strong ref={heading} tabIndex={-1}>{tr("Готовые схемы")}</strong>
      </header>
      <div className="object-inspector__body">
        <p className="hint">{tr("Вставка заменяет весь набросок целиком — одним нажатием «Отменить» под чертежом можно вернуть прежний рисунок.")}</p>
        <ul className="sketch-preset-list">
          {previews.map(({ preset, built }) => (
            <li key={preset.id}>
              <button
                type="button"
                className="sketch-preset-item hit-target"
                onClick={() => choose(preset)}
              >
                <svg
                  className="sketch-preset-item__preview"
                  viewBox={previewViewBox(built)}
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label={tr("Схема: {{0}}", [preset.note])}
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
