import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The document's length unit as one row under the overview's cards. */

import type { ReactNode } from 'react';
import type { Action } from '../../app/store';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale, type MeasureScale } from '../../math/dimension';
import { LENGTH_UNITS, unitLabel, type LengthUnit } from '../../i18n/locale';
import { ExplainToggle, Explanation, Select, useExplanation } from '../atoms';

/**
 * The choice of a quantity as a single list. It used to be a switch “Unit of length a” (unit of
 * length a): it had exactly two states and left no room for “in centimetres” (in centimetres),
 * although that is how most statements are written.
 */
const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: 'plain', label: tr('без единицы') },
  { value: 'symbol', label: tr('масштаб a') },
  ...LENGTH_UNITS.map((unit) => ({ value: `unit:${unit}`, label: unitLabel(unit) })),
];

function scaleOptionValue(scale: MeasureScale): string {
  return scale.kind === 'unit' ? `unit:${scale.unit}` : scale.kind;
}

function scaleFromOption(value: string): MeasureScale {
  if (value === 'symbol') return SYMBOL_SCALE;
  if (value.startsWith('unit:')) return unitScale(value.slice(5) as LengthUnit);
  return PLAIN_SCALE;
}

export function scaleSummary(scale: MeasureScale): string {
  return scale.kind === 'plain' ? tr('без единицы') : scale.kind === 'symbol' ? tr('масштаб a') : unitLabel(scale.unit);
}

/**
 * The document's length unit, one row under the overview's cards.
 *
 * The unit belongs to the document rather than to the figure or to any object — sizes,
 * coordinates and the solution's answer are all written in it (D-081) — so it is neither in
 * the figure editor nor in the catalogue. It is set once per lesson, if at all, so it is a
 * single row under the cards rather than a card of its own.
 *
 * The row is deliberately not a named region: a region and the list inside it under one
 * name read to a screen reader as two elements called the same.
 */
export function LengthUnitRow({ scale, dispatch }: { scale: MeasureScale; dispatch: (action: Action) => void }): ReactNode {
  const explanation = useExplanation();
  // What the chosen unit means for the numbers is a description, read on request; the unit
  // itself (the select) is always on screen.
  const hint = scaleHint(scale);
  return (
    <div className="overview-unit">
      <div className="overview-unit__row">
        <label className="overview-unit__label overview-unit__select">
          <span>{tr('Единица длины')}</span>
          <Select
            value={scaleOptionValue(scale)}
            onChange={(value) => dispatch({ type: 'set-scale', scale: scaleFromOption(value) })}
            options={SCALE_OPTIONS}
            ariaLabel={tr('Единица длины')}
          />
        </label>
        {hint ? <ExplainToggle explanation={explanation} subject={tr('Единица длины')} /> : null}
      </div>
      {hint ? (
        <Explanation explanation={explanation}>
          <p className="hint hint--tight">{hint}</p>
        </Explanation>
      ) : null}
    </div>
  );
}

/**
 * What the chosen unit means for the numbers on the board. Without a unit there is nothing
 * to explain — Help («Размеры и единицы») says what each choice does.
 */
function scaleHint(scale: MeasureScale): ReactNode {
  if (scale.kind === 'symbol') {
    return tr('a > 0. Все числа в размерах и координатах — коэффициенты при a: например, координата 2 означает 2a.');
  }
  if (scale.kind === 'unit') {
    return (
      <>
        {trRich('Размеры и координаты заданы в {{0}}. Ответ получит {{1}}, площадь — {{2}}², объём — {{3}}', [
          unitLabel(scale.unit),
          unitLabel(scale.unit),
          unitLabel(scale.unit),
          unitLabel(scale.unit),
        ])}
        ³.
      </>
    );
  }
  return null;
}
