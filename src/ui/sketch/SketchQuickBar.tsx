/**
 * The strip of quick actions under the drawing for the selected objects: the style of the one
 * selected line, circle, angle mark or area, then duplicate and delete for any selection.
 */

import type { ReactNode } from 'react';
import type { Action } from '../../app/store';
import type { SketchSelection } from '../../app/sketchSelection';
import { tr } from '../../i18n/messages';
import { duplicateSketchObjects, reverseSketchLineIssue, setSketchLineKindIssue } from '../../model/sketch';
import type { Sketch } from '../../model/types';
import { Button, Select } from '../atoms';

export interface SketchQuickBarProps {
  sketch: Sketch;
  selections: readonly SketchSelection[];
  dispatch: (action: Action) => void;
  onSelect: (selection: SketchSelection | null) => void;
  onSelectionsChange?: (selections: SketchSelection[]) => void;
}

/** The object of `kind` when it is the whole selection. */
function soleSelected<T extends { id: string }>(
  selections: readonly SketchSelection[],
  kind: SketchSelection['kind'],
  objects: readonly T[],
): T | undefined {
  return selections.length === 1 && selections[0].kind === kind ? objects.find((object) => object.id === selections[0].id) : undefined;
}

export function SketchQuickBar({ sketch, selections, dispatch, onSelect, onSelectionsChange }: SketchQuickBarProps): ReactNode {
  const line = soleSelected(selections, 'line', sketch.lines);
  const circle = soleSelected(selections, 'circle', sketch.circles);
  const angle = soleSelected(selections, 'angle', sketch.angles);
  const area = soleSelected(selections, 'area', sketch.areas);
  const duplicate = (): void => {
    const prediction = duplicateSketchObjects(sketch, selections);
    dispatch({ type: 'duplicate-sketch-objects', refs: selections });
    onSelectionsChange?.(prediction.refs);
  };
  return (
    <div className="canvas-overlay canvas-overlay--bottom sketch-quickbar" data-testid="sketch-quickbar">
      <div className="overlay-group overlay-group--wrap">
        {line ? (
          <>
            <Select
              value={line.kind ?? 'segment'}
              onChange={(kind) => dispatch({ type: 'set-sketch-line-kind', id: line.id, kind })}
              ariaLabel={tr('Тип выбранной линии')}
              options={(
                [
                  ['segment', tr('Отрезок')],
                  ['ray', tr('Луч')],
                  ['line', tr('Прямая')],
                  ['vector', tr('Вектор')],
                ] as const
              ).map(([value, label]) => {
                const taken = setSketchLineKindIssue(sketch, line.id, value) === 'duplicate';
                return { value, label: taken ? tr('{{0}} — уже есть', [label]) : label, disabled: taken };
              })}
            />
            <Button
              size="sm"
              active={!line.dashed}
              onClick={() => dispatch({ type: 'set-sketch-line-dashed', id: line.id, value: false })}
              ariaLabel={tr('Сплошная линия')}
            >
              ━
            </Button>
            <Button
              size="sm"
              active={line.dashed}
              onClick={() => dispatch({ type: 'set-sketch-line-dashed', id: line.id, value: true })}
              ariaLabel={tr('Вся линия скрытая')}
            >
              ┄
            </Button>
            {line.kind === 'ray' || line.kind === 'vector' ? (
              <Button
                size="sm"
                disabled={reverseSketchLineIssue(sketch, line.id) === 'duplicate'}
                title={
                  reverseSketchLineIssue(sketch, line.id) === 'duplicate'
                    ? tr('Обратное направление уже занято другой линией того же типа.')
                    : tr('Поменять начало и конец направленной линии местами.')
                }
                onClick={() => dispatch({ type: 'reverse-sketch-line', id: line.id })}
              >
                {tr('Развернуть направление')}
              </Button>
            ) : null}
          </>
        ) : null}
        {circle ? (
          <>
            <span className="overlay-note">{tr('Контур')}</span>
            {(
              [
                ['solid', '○', tr('Сплошной контур')],
                ['dashed', '◌', tr('Скрытый контур')],
                ['far-dashed', '◒', tr('Дальняя половина скрыта')],
              ] as const
            ).map(([style, icon, label]) => (
              <Button
                key={style}
                size="sm"
                active={circle.style === style}
                onClick={() => dispatch({ type: 'set-sketch-circle-style', id: circle.id, style })}
                ariaLabel={label}
              >
                {icon}
              </Button>
            ))}
          </>
        ) : null}
        {angle ? (
          <>
            <Button
              size="sm"
              active={!angle.square}
              onClick={() => dispatch({ type: 'set-sketch-angle-square', id: angle.id, value: false })}
            >
              {tr('Дуга')}
            </Button>
            <Button
              size="sm"
              active={angle.square}
              onClick={() => dispatch({ type: 'set-sketch-angle-square', id: angle.id, value: true })}
            >
              {tr('∟ Прямой')}
            </Button>
            {!angle.square
              ? ([1, 2, 3] as const).map((value) => (
                  <Button
                    key={value}
                    size="sm"
                    active={angle.arcs === value}
                    onClick={() => dispatch({ type: 'set-sketch-angle-arcs', id: angle.id, value })}
                    ariaLabel={tr('Дуг угла: {{0}}', [value])}
                  >
                    {value}
                  </Button>
                ))
              : null}
          </>
        ) : null}
        {area ? (
          <>
            <Button
              size="sm"
              active={area.style === 'fill'}
              onClick={() => dispatch({ type: 'set-sketch-area-style', id: area.id, style: 'fill' })}
            >
              {tr('Заливка')}
            </Button>
            <Button
              size="sm"
              active={area.style === 'hatch'}
              onClick={() => dispatch({ type: 'set-sketch-area-style', id: area.id, style: 'hatch' })}
            >
              {tr('Штриховка')}
            </Button>
          </>
        ) : null}
        <Button size="sm" onClick={duplicate}>
          {tr('Дублировать')}
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => {
            dispatch({ type: 'remove-sketch-objects', refs: selections });
            onSelect(null);
          }}
        >
          {tr('Удалить')}
        </Button>
      </div>
    </div>
  );
}
