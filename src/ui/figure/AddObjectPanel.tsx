import { tr } from '../../i18n/messages';
/** The add route: a choice of the kind of object and the form of that kind. */

import { type ReactNode, useState } from 'react';
import { Button, Segmented } from '../atoms';
import type { FigurePanelProps } from './types';
import { AddSubmitTarget, AddSubmit } from './addSubmit';
import { CircleForm } from './CircleForm';
import { SectionForm } from './SectionForm';
import { BodyForm } from './BodyForm';
import { DerivedPointForm } from './DerivedPointForm';

export function AddObjectPanel(props: FigurePanelProps): ReactNode {
  const [kind, setKind] = useState<'point' | 'segment' | 'circle' | 'section' | 'body'>('point');
  const [submitTarget, setSubmitTarget] = useState<HTMLDivElement | null>(null);
  const startTool = (mode: 'points' | 'draw') => {
    props.dispatch({ type: 'set-mode', mode });
    props.onRoute('overview');
  };
  return (
    <AddSubmitTarget.Provider value={submitTarget}>
      <div className="add-object-panel">
        <Segmented
          value={kind}
          onChange={setKind}
          ariaLabel={tr('Тип нового объекта')}
          options={[
            { value: 'point', label: tr('Точка') },
            { value: 'segment', label: tr('Отрезок') },
            { value: 'circle', label: tr('Окружность') },
            { value: 'section', label: tr('Сечение') },
            { value: 'body', label: tr('Тело') },
          ]}
        />
        {kind === 'point' ? (
          <>
            <Button variant="ghost" className="btn--row" onClick={() => startTool('points')}>
              {tr('Поставить точку на поверхности')}
            </Button>
            <DerivedPointForm
              scene={props.state.scene}
              resolved={props.resolved}
              faces={props.faces}
              scale={props.state.scale}
              dispatch={props.dispatch}
            />
          </>
        ) : kind === 'segment' ? (
          <>
            <p className="hint">{tr('Укажите два конца отрезка на чертеже: существующие точки или места на поверхности фигуры.')}</p>
            <AddSubmit>
              <Button variant="primary" onClick={() => startTool('draw')}>
                {tr('Выбрать концы на чертеже')}
              </Button>
            </AddSubmit>
          </>
        ) : kind === 'circle' ? (
          <CircleForm scene={props.state.scene} faces={props.faces} dispatch={props.dispatch} />
        ) : kind === 'section' ? (
          <SectionForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} dispatch={props.dispatch} />
        ) : (
          <BodyForm scene={props.state.scene} resolved={props.resolved} faces={props.faces} dispatch={props.dispatch} />
        )}
        <div className="context-panel__footer add-object-panel__footer">
          <div className="add-object-panel__submit" ref={setSubmitTarget} />
        </div>
      </div>
    </AddSubmitTarget.Provider>
  );
}
