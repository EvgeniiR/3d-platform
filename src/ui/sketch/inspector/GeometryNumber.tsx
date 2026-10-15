import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { decimalLabel } from '../../../i18n/numbers';
import { tr } from '../../../i18n/messages';
import { normalizeSketchGeometryValue } from '../../../model/sketch';
import { Field } from '../../atoms';

// A component-local counter restarts when the inspector returns to overview and remounts.
// History survives that route change, so focus visits need a module-lifetime identity.
let geometryEditVisit = 0;
export function nextSketchGeometryEditVisit(): string {
  geometryEditVisit += 1;
  return String(geometryEditVisit);
}

export function GeometryNumber({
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
    const issue =
      draft.trim() === '' || !Number.isFinite(next)
        ? tr('Введите число. Оставлено прежнее значение.')
        : min !== undefined && next < min
          ? tr('Минимальное значение — {{0}}. Оставлено прежнее значение.', [decimalLabel(String(min))])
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
