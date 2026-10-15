import type { ReactNode } from 'react';
import type { Action } from '../../../app/store';
import { tr } from '../../../i18n/messages';
import type { SketchObjectKind } from '../../../model/sketch';
import { Button } from '../../atoms';

/**
 * “Highlight with color” — the one control every object route ends with, before its own delete.
 * One flag, not a palette: see `SketchAccent` in `model/types.ts` for why, and
 * `setSketchAccent` in `model/sketch.ts` for what it does to the document.
 */
export function AccentToggle({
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
      title={tr(
        'Красным выделяют то, о чём идёт речь: доказываемый отрезок, секущую плоскость. Цвет один — чертёж в пяти цветах перестаёт что-либо подчёркивать.',
      )}
    >
      {accent ? tr('Выделено цветом') : tr('Выделить цветом')}
    </Button>
  );
}
