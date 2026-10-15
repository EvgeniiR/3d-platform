/**
 * The controls over the top of the “Sketch” page: the selection and snapping switches of the
 * active tool, and the zoom buttons.
 */

import type { ReactNode } from 'react';
import { trRich } from '../trRich';
import type { Action, InteractionMode } from '../../app/store';
import { tr } from '../../i18n/messages';
import type { SketchLine } from '../../model/types';
import { Button, Segmented, Switch } from '../atoms';
import { gridStepLabel } from './sketchGrid';

export interface SketchToolbarProps {
  mode: InteractionMode;
  /** The tool resolves a spot through the snap (points, lines, labels). */
  placing: boolean;
  multiSelect: boolean;
  onMultiSelectChange: (value: boolean) => void;
  /** The first point of the polyline in progress. */
  lineStart: string | null;
  drawKind: NonNullable<SketchLine['kind']>;
  onDrawKindChange: (kind: NonNullable<SketchLine['kind']>) => void;
  anchorSnap: boolean;
  onAnchorSnapChange: (value: boolean) => void;
  gridSnap: boolean;
  onGridSnapChange: (value: boolean) => void;
  gridStep: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoom: (factor: number) => void;
  onFit: () => void;
  dispatch: (action: Action) => void;
}

export function SketchToolbar(props: SketchToolbarProps): ReactNode {
  const { mode, placing } = props;
  return (
    <div className="canvas-overlay canvas-overlay--top">
      <div className="overlay-group overlay-group--snap">
        {mode === 'select' ? (
          <Switch
            checked={props.multiSelect}
            onChange={props.onMultiSelectChange}
            label={tr('Несколько')}
            title={tr(
              'Добавляйте объекты тапами. В этом режиме рамку можно начать поверх объекта; мышью временно включить такую рамку можно с Shift.',
            )}
          />
        ) : null}
        {mode === 'draw' && props.lineStart ? (
          <Button size="sm" onClick={() => props.dispatch({ type: 'cancel-sketch-line' })}>
            {tr('Завершить ломаную')}
          </Button>
        ) : null}
        {mode === 'draw' ? (
          <Segmented
            value={props.drawKind}
            onChange={props.onDrawKindChange}
            ariaLabel={tr('Тип новой линии')}
            options={[
              { value: 'segment', label: tr('Отрезок') },
              { value: 'ray', label: tr('Луч') },
              { value: 'line', label: tr('Прямая') },
              { value: 'vector', label: tr('Вектор') },
            ]}
          />
        ) : null}
        {mode === 'points' || mode === 'draw' || mode === 'circle' ? (
          <Switch
            checked={props.anchorSnap}
            onChange={props.onAnchorSnapChange}
            label={tr('К опорным направлениям')}
            title={tr(
              'Рисуемая линия притягивается к чистому углу от начальной точки (по сторонам света и диагоналям), к направлению уже нарисованной линии — так линия выходит по-настоящему параллельной ей — или к её продолжению. Направляющая и захваченная точка видны, пока указатель ведёт линию, до самого тапа. Выключение возвращает линию на то место, куда указывает палец или курсор, без подсказки. Для окружности этот же переключатель выправляет почти круглый эллипс в ровную окружность.',
            )}
          />
        ) : null}
        {placing || mode === 'circle' ? (
          <>
            <Switch
              checked={props.gridSnap}
              onChange={props.onGridSnapChange}
              label={tr('Привязка к сетке')}
              title={tr(
                'Новая точка встаёт на линии сетки, которые видно под чертежом: свободная — ровно на их пересечение. Шаг сетки меняется с приближением — вдвое мельче или вдвое крупнее, — поэтому точка, поставленная на крупном шаге, лежит на сетке и после приближения. Вместе с «К опорным направлениям» обе привязки работают разом: направление или выравнивание решает, куда идёт линия, а сетка — насколько далеко, сдвигая точку вдоль пойманной прямой до ближайшей линии сетки. Действует и для надписи: у неё нет направления, но есть место.',
              )}
            />
            {props.gridSnap ? (
              <span className="overlay-note" data-testid="sketch-grid-step">
                {trRich('шаг {{0}}', [gridStepLabel(props.gridStep)])}
              </span>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="overlay-group">
        <Button
          size="sm"
          onClick={() => props.onZoom(1 / 1.25)}
          disabled={!props.canZoomIn}
          ariaLabel={tr('Приблизить набросок')}
          title={props.canZoomIn ? tr('Приблизить') : tr('Ближе некуда: на этом шаге сетка перестаёт дробиться вместе с чертежом')}
        >
          +
        </Button>
        <Button
          size="sm"
          onClick={() => props.onZoom(1.25)}
          disabled={!props.canZoomOut}
          ariaLabel={tr('Отдалить набросок')}
          title={
            props.canZoomOut
              ? tr('Отдалить')
              : tr('Дальше некуда: виден весь чертёж и запас вокруг него. Отдалять сверх этого нечего — точки и подписи станут неразличимы')
          }
        >
          −
        </Button>
        <Button size="sm" onClick={props.onFit} title={tr('Показать набросок целиком')}>
          {tr('вписать')}
        </Button>
      </div>
    </div>
  );
}
