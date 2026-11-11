import type { ReactNode } from 'react';
import { tr } from '../../../i18n/messages';
import { MIN_CIRCLE_RADIUS } from '../../../model/sketch';
import type { SketchCircle } from '../../../model/types';
import { Button, Segmented } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { GeometryNumber } from './GeometryNumber';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';

const isRound = (circle: SketchCircle): boolean => Math.abs(circle.rx - circle.ry) < 1e-9;

export const circleTitle = (circle: SketchCircle): string => (isRound(circle) ? tr('Окружность') : tr('Эллипс'));

export function CircleInspector({ circle, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { circle: SketchCircle }): ReactNode {
  const round = isRound(circle);
  return (
    <>
      <p className="hint">
        {round
          ? tr('Ровная окружность — например, вписанная или описанная в планиметрической задаче.')
          : tr('Сплюснутая окружность — так в учебнике рисуют основание конуса или цилиндра, видимое под углом.')}
      </p>
      <div className="sketch-geometry-fields" role="group" aria-label={tr('Размер и поворот окружности')}>
        <GeometryNumber
          label={tr('Ширина')}
          value={circle.rx * 2}
          min={MIN_CIRCLE_RADIUS * 2}
          onChange={(width, session) =>
            dispatch({
              type: 'set-sketch-circle-geometry',
              id: circle.id,
              geometry: { ...circle, rx: width / 2 },
              editKey: `width:${session}`,
            })
          }
        />
        <GeometryNumber
          label={tr('Высота')}
          value={circle.ry * 2}
          min={MIN_CIRCLE_RADIUS * 2}
          onChange={(height, session) =>
            dispatch({
              type: 'set-sketch-circle-geometry',
              id: circle.id,
              geometry: { ...circle, ry: height / 2 },
              editKey: `height:${session}`,
            })
          }
        />
        <GeometryNumber
          label={tr('Поворот, °')}
          value={circle.rotation ?? 0}
          onChange={(rotation, session) =>
            dispatch({
              type: 'set-sketch-circle-geometry',
              id: circle.id,
              geometry: { ...circle, rotation },
              editKey: `rotation:${session}`,
            })
          }
        />
      </div>
      <div className="field">
        <span className="field__label">{tr('Видимость контура')}</span>
        <Segmented
          value={circle.style}
          onChange={(style) => dispatch({ type: 'set-sketch-circle-style', id: circle.id, style })}
          ariaLabel={tr('Видимость контура окружности')}
          options={[
            { value: 'solid', label: tr('Сплошной'), icon: '○' },
            { value: 'dashed', label: tr('Скрытый'), icon: '◌' },
            { value: 'far-dashed', label: tr('Дальняя половина'), icon: '◒' },
          ]}
        />
      </div>
      <p className="hint">
        {tr('«Дальняя половина» — для основания тела, стоящего на плоскости: ближняя половина видна, дальняя проходит за телом.')}
      </p>
      <AccentToggle kind="circle" id={circle.id} accent={circle.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-circle', id: circle.id });
          onSelect(null);
        }}
      >
        {tr('Удалить окружность')}
      </Button>
    </>
  );
}
