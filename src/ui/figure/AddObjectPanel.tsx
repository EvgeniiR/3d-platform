import { tr } from '../../i18n/messages';
/** Choose the mathematical result, then give only the operands it needs. */
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../atoms';
import type { Action } from '../../app/store';
import { CreatedObjectNotice } from './CreatedObjectNotice';
import type { FigurePanelProps } from './types';
import { SegmentForm } from './SegmentForm';
import { CircleForm } from './CircleForm';
import { SectionForm } from './SectionForm';
import { BodyForm } from './BodyForm';
import { DerivedPointForm } from './DerivedPointForm';
import { LengthConstructionForm } from './LengthConstructionForm';
import { PolygonForm } from './PolygonForm';
import { MarkForm } from './MarkForm';
import { SurfaceRouteForm } from './SurfaceRouteForm';
import '../authoring.css';

type ConstructionKind =
  | 'point'
  | 'segment'
  | 'circle'
  | 'section'
  | 'plane'
  | 'body'
  | 'mark'
  | 'length-on-ray'
  | 'triangle-by-lengths'
  | 'surface-route'
  | 'polygon';

/**
 * The results the panel offers. Where there is neither a polyhedron nor a body there is nothing to cut,
 * and the one route builds a plane in space; beside a figure the section and the plane are two routes (D-103).
 */
function constructionKinds(planesOnly: boolean, hasFaces: boolean): { value: ConstructionKind; label: string; purpose: string }[] {
  return [
    { value: 'point', label: tr('Точка'), purpose: tr('Координаты, середина, отношение, центр или проекция') },
    { value: 'segment', label: tr('Отрезок'), purpose: tr('Соединить две точки на чертеже') },
    { value: 'polygon', label: tr('Многоугольник'), purpose: tr('Треугольник или выпуклый многоугольник на выбранных точках') },
    { value: 'length-on-ray', label: tr('Длина на луче'), purpose: tr('Отложить заданную длину от начала луча') },
    { value: 'triangle-by-lengths', label: tr('Треугольник по длинам'), purpose: tr('Найти третью вершину в выбранной плоскости') },
    { value: 'circle', label: tr('Окружность'), purpose: tr('На грани, через три точки или по центру и радиусу') },
    ...(planesOnly
      ? [{ value: 'section' as const, label: tr('Плоскость'), purpose: tr('Задать плоскость в пространстве') }]
      : [
          { value: 'section' as const, label: tr('Сечение'), purpose: tr('Задать секущую плоскость и тело') },
          { value: 'plane' as const, label: tr('Плоскость'), purpose: tr('Задать плоскость в пространстве, не разрезая тело') },
        ]),
    { value: 'body', label: tr('Тело'), purpose: tr('Круглое тело или многогранник на точках') },
    ...(hasFaces
      ? [
          {
            value: 'surface-route' as const,
            label: tr('Маршрут по поверхности'),
            purpose: tr('Соединить две точки через общее ребро прямоугольных граней'),
          },
        ]
      : []),
    { value: 'mark', label: tr('Отметка'), purpose: tr('Дуги угла, штрихи равных отрезков, стрелки параллельных прямых') },
  ];
}

export function AddObjectPanel(props: FigurePanelProps): ReactNode {
  const [attempt, setAttempt] = useState(0);
  const formDispatch = (action: Action) => {
    setAttempt((current) => current + 1);
    props.dispatch(
      action.type === 'add-derived-point' ||
        action.type === 'add-face-circle' ||
        action.type === 'add-auxiliary-circle' ||
        action.type === 'add-body' ||
        action.type === 'add-segment'
        ? { ...action, reveal: true }
        : action,
    );
  };
  const [kind, setKind] = useState<ConstructionKind | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastKind = useRef<ConstructionKind>('point');
  const focusChange = useRef(false);
  const chooseKind = (next: ConstructionKind | null) => {
    props.onCancelFormOperand?.();
    focusChange.current = true;
    if (next) lastKind.current = next;
    setKind(next);
  };
  useLayoutEffect(() => {
    if (!focusChange.current) return;
    focusChange.current = false;
    const target = kind ? heading.current : panel.current?.querySelector<HTMLButtonElement>(`[data-add-choice="${lastKind.current}"]`);
    const scroll = panel.current?.closest<HTMLElement>('.column__scroll');
    if (scroll && kind) scroll.scrollTop = 0;
    else if (scroll && target) {
      const box = target.getBoundingClientRect();
      const view = scroll.getBoundingClientRect();
      if (box.top < view.top) scroll.scrollTop -= view.top - box.top;
      if (box.bottom > view.bottom) scroll.scrollTop += box.bottom - view.bottom;
    }
    target?.focus({ preventScroll: true });
  }, [kind]);
  const startTool = (mode: 'points' | 'draw') => {
    props.dispatch({ type: 'set-mode', mode });
    props.onRoute('overview');
  };
  const planesOnly = props.faces.length === 0 && props.state.scene.bodies.length === 0;
  const kinds = constructionKinds(planesOnly, props.faces.length > 0);
  const chosen = kinds.find((option) => option.value === kind);
  return (
    <div className="add-object-panel" ref={panel}>
      {!chosen ? (
        <div className="construction-chooser" aria-label={tr('Тип нового объекта')}>
          <p className="hint hint--tight">{tr('Что нужно построить?')}</p>
          {kinds.map((option) => (
            <button
              key={option.value}
              type="button"
              className="construction-choice"
              data-add-choice={option.value}
              onClick={() => {
                props.dispatch({ type: 'set-mode', mode: 'select' });
                chooseKind(option.value);
              }}
            >
              <span>
                <strong>{option.label}</strong>
                <small>{option.purpose}</small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="construction-form__head">
            <h3 ref={heading} tabIndex={-1}>
              {chosen.label}
            </h3>
            <Button size="sm" variant="ghost" onClick={() => chooseKind(null)}>
              {tr('Другое построение')}
            </Button>
          </div>
        </>
      )}
      <CreatedObjectNotice state={props.state} faces={props.faces} attempt={attempt} onInspect={props.onSelect} focusFallback={heading} />
      {/* Keep each form mounted while changing result, so an inspector or a second
              visit does not erase a partly authored exact definition. */}
      <div hidden={kind !== 'point'} inert={kind !== 'point'}>
        <Button variant="ghost" className="btn--row" onClick={() => startTool('points')}>
          {tr('Поставить точку на поверхности')}
        </Button>
        <DerivedPointForm
          scene={props.state.scene}
          resolved={props.resolved}
          faces={props.faces}
          scale={props.state.scale}
          dispatch={formDispatch}
        />
      </div>
      <div hidden={kind !== 'segment'} inert={kind !== 'segment'}>
        <SegmentForm {...props} dispatch={formDispatch} />
        <p className="hint">{tr('Укажите два конца отрезка на чертеже: существующие точки или места на поверхности фигуры.')}</p>
        <Button onClick={() => startTool('draw')}>{tr('Выбрать концы на чертеже')}</Button>
      </div>
      <div hidden={kind !== 'length-on-ray'} inert={kind !== 'length-on-ray'}>
        <LengthConstructionForm
          {...props}
          kind="ray-length-form"
          active={kind === 'length-on-ray' && props.selections.length === 0}
          dispatch={formDispatch}
        />
      </div>
      <div hidden={kind !== 'triangle-by-lengths'} inert={kind !== 'triangle-by-lengths'}>
        <LengthConstructionForm
          {...props}
          kind="triangle-lengths-form"
          active={kind === 'triangle-by-lengths' && props.selections.length === 0}
          dispatch={formDispatch}
        />
      </div>
      <div hidden={kind !== 'circle'} inert={kind !== 'circle'}>
        <CircleForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} dispatch={formDispatch} />
      </div>
      <div hidden={kind !== 'polygon'} inert={kind !== 'polygon'}>
        <PolygonForm scene={props.state.scene} resolved={props.resolved} dispatch={formDispatch} />
      </div>
      <div hidden={kind !== 'section'} inert={kind !== 'section'}>
        <SectionForm
          scene={props.state.scene}
          resolved={props.resolved}
          faces={props.faces}
          dispatch={formDispatch}
          scale={props.state.scale}
        />
      </div>
      {planesOnly ? null : (
        <div hidden={kind !== 'plane'} inert={kind !== 'plane'}>
          <SectionForm
            scene={props.state.scene}
            resolved={props.resolved}
            faces={props.faces}
            dispatch={formDispatch}
            scale={props.state.scale}
            plane
          />
        </div>
      )}
      <div hidden={kind !== 'body'} inert={kind !== 'body'}>
        <BodyForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} dispatch={formDispatch} />
      </div>
      {kinds.some((option) => option.value === 'surface-route') ? (
        <div hidden={kind !== 'surface-route'} inert={kind !== 'surface-route'}>
          <SurfaceRouteForm {...props} dispatch={formDispatch} />
        </div>
      ) : null}
      <div hidden={kind !== 'mark'} inert={kind !== 'mark'}>
        <MarkForm scene={props.state.scene} resolved={props.resolved} edges={props.edges} dispatch={formDispatch} />
      </div>
    </div>
  );
}
