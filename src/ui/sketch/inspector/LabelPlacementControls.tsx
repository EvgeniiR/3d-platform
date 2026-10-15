import type { ReactNode } from 'react';
import type { Action } from '../../../app/store';
import { tr } from '../../../i18n/messages';
import type { SketchAnchoredLabelKind } from '../../../model/sketch';
import type { SketchLabelPlacement } from '../../../model/types';
import { Button, Switch } from '../../atoms';
import { GeometryNumber } from './GeometryNumber';

/** Shared controls for the four labels whose automatic anchor belongs to an object. */
export function LabelPlacementControls({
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
      <span className="field__label">{tr('Размещение подписи')}</span>
      <Switch
        checked={!placement?.hidden}
        onChange={(visible) => dispatch({ type: 'set-sketch-label-hidden', kind, id, value: !visible })}
        label={tr('Показывать подпись')}
      />
      <div className="sketch-geometry-fields" role="group" aria-label={tr('Смещение подписи')}>
        <GeometryNumber
          label={tr('Смещение X')}
          value={x}
          onChange={(value, session) =>
            dispatch({
              type: 'set-sketch-label-offset',
              kind,
              id,
              offset: [value, y],
              axis: 'x',
              editKey: session,
            })
          }
        />
        <GeometryNumber
          label={tr('Смещение Y')}
          value={y}
          onChange={(value, session) =>
            dispatch({
              type: 'set-sketch-label-offset',
              kind,
              id,
              offset: [x, value],
              axis: 'y',
              editKey: session,
            })
          }
        />
      </div>
      <Button
        size="sm"
        variant="ghost"
        disabled={x === 0 && y === 0}
        onClick={() => dispatch({ type: 'set-sketch-label-offset', kind, id, offset: [0, 0], axis: 'both' })}
      >
        {tr('Сбросить положение')}
      </Button>
    </div>
  );
}
