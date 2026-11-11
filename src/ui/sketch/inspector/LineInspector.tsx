import type { ReactNode } from 'react';
import { trRich } from '../../trRich';
import type { SketchRelationPick } from '../../../app/sketchSelection';
import { tr } from '../../../i18n/messages';
import { reverseSketchLineIssue, setSketchLineKindIssue, sketchLineMidpoint, sketchPointAt } from '../../../model/sketch';
import type { Sketch, SketchLine } from '../../../model/types';
import { Button, Field, Segmented, TextInput } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { LabelPlacementControls } from './LabelPlacementControls';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';
import { displayName } from '../../../math/format';

export function lineTitle(sketch: Sketch, line: SketchLine): string {
  const a = sketch.points.find((p) => p.id === line.a);
  const b = sketch.points.find((p) => p.id === line.b);
  return a && b ? tr('Линия {{0}}{{1}}', [displayName(a.name), displayName(b.name)]) : tr('Линия');
}

export function LineInspector({
  sketch,
  line,
  dispatch,
  onSelect,
  onDuplicate,
  onStartRelationPick,
}: ObjectRouteProps & {
  line: SketchLine;
  onStartRelationPick?: (pick: SketchRelationPick) => void;
}): ReactNode {
  const a = sketch.points.find((p) => p.id === line.a);
  const b = sketch.points.find((p) => p.id === line.b);
  // «Добавить середину» is greyed out when a point already stands there: an action that can
  // only refuse must not look available — the same device as the like-named action of the
  // exact scene (`midpointActions` in `app/objectActions.ts`).
  const middle = sketchLineMidpoint(sketch, line.id);
  const atMiddle = middle ? sketchPointAt(sketch, middle[0], middle[1]) : undefined;
  const lineKinds = [
    { value: 'segment' as const, label: tr('Отрезок') },
    { value: 'ray' as const, label: tr('Луч') },
    { value: 'line' as const, label: tr('Прямая') },
    { value: 'vector' as const, label: tr('Вектор') },
  ].map((option) => {
    const duplicate = setSketchLineKindIssue(sketch, line.id, option.value) === 'duplicate';
    return {
      ...option,
      disabled: duplicate,
      title: duplicate ? tr('Такая линия с теми же концами, типом и направлением уже есть.') : undefined,
    };
  });
  const hasKindCollision = lineKinds.some((option) => option.disabled);
  const reverseCollision = reverseSketchLineIssue(sketch, line.id) === 'duplicate';
  return (
    <>
      <p className="hint">
        {tr(
          'Для частично скрытой линии укажите плоскость ниже: внутри её контура линия станет штриховой, снаружи останется сплошной. Простое пересечение ничего не меняет — линия может лежать в самой плоскости.',
        )}
      </p>
      <div className="field">
        <span className="field__label">{tr('Тип')}</span>
        <Segmented
          value={line.kind ?? 'segment'}
          onChange={(kind) => dispatch({ type: 'set-sketch-line-kind', id: line.id, kind })}
          ariaLabel={tr('Тип линии наброска')}
          options={lineKinds}
        />
        {hasKindCollision ? (
          <p className="hint">
            {tr('Линия этого типа между этими точками уже есть, поэтому он недоступен: вторую такую же линию создать нельзя.')}
          </p>
        ) : null}
      </div>
      <div className="field">
        <span className="field__label">{tr('Видимость всей линии')}</span>
        <Segmented
          value={line.dashed ? 'dashed' : 'solid'}
          onChange={(value) => dispatch({ type: 'set-sketch-line-dashed', id: line.id, value: value === 'dashed' })}
          ariaLabel={tr('Видимость всей линии')}
          options={[
            { value: 'solid', label: tr('Сплошная'), icon: '━' },
            { value: 'dashed', label: tr('Скрытая'), icon: '┄' },
          ]}
        />
      </div>
      {(line.kind ?? 'segment') === 'segment' || line.kind === 'vector' ? (
        <div className="field">
          <span className="field__label">{tr('Засечки равенства')}</span>
          <Segmented
            value={String(line.equalMarks)}
            onChange={(value) => dispatch({ type: 'set-sketch-line-equal-marks', id: line.id, value: Number(value) as 0 | 1 | 2 | 3 })}
            ariaLabel={tr('Количество засечек равенства')}
            options={[
              { value: '0', label: tr('Нет'), icon: '—' },
              { value: '1', label: '1', icon: '/' },
              { value: '2', label: '2', icon: '//' },
              { value: '3', label: '3', icon: '///' },
            ]}
          />
        </div>
      ) : null}
      <div className="field">
        <span className="field__label">{tr('Параллельность')}</span>
        <Segmented
          value={String(line.parallelMarks)}
          onChange={(value) => dispatch({ type: 'set-sketch-line-parallel-marks', id: line.id, value: Number(value) as 0 | 1 | 2 })}
          ariaLabel={tr('Количество стрелок параллельности')}
          options={[
            { value: '0', label: tr('Нет'), icon: '—' },
            { value: '1', label: '1', icon: '›' },
            { value: '2', label: '2', icon: '≫' },
          ]}
        />
      </div>
      {sketch.blobs.length > 0 ? (
        <div className="field">
          <span className="field__label">{tr('Проходит за плоскостью')}</span>
          {line.dashed ? (
            <p className="hint">{tr('Вся линия уже скрытая. Сделайте её сплошной, чтобы указать только части за плоскостью.')}</p>
          ) : (
            <>
              <p className="hint">
                {trRich('Выбрано: {{0}}. Плоскости подсвечиваются на холсте — список не разрастается с чертежом.', [
                  (line.occludedBy ?? []).length,
                ])}
              </p>
              <Button
                onClick={() =>
                  onStartRelationPick?.({
                    kind: 'occlusion',
                    lineId: line.id,
                    blobIds: [...(line.occludedBy ?? [])],
                  })
                }
              >
                {tr('Выбрать плоскости на чертеже')}
              </Button>
            </>
          )}
        </div>
      ) : null}
      {line.kind === 'ray' || line.kind === 'vector' ? (
        <Button
          disabled={reverseCollision}
          title={
            reverseCollision
              ? tr('Обратное направление уже занято другой линией того же типа.')
              : tr('Поменять начало и конец направленной линии местами.')
          }
          onClick={() => dispatch({ type: 'reverse-sketch-line', id: line.id })}
        >
          {tr('Развернуть направление')}
        </Button>
      ) : null}
      {reverseCollision ? <p className="hint">{tr('Развернуть нельзя: линия того же типа в обратном направлении уже есть.')}</p> : null}
      {sketch.blobs.length > 0 ? (
        <div className="field">
          <span className="field__label">{tr('Перпендикуляр к плоскости')}</span>
          <p className="hint">
            {line.perpendicularTo
              ? tr('Выбрана плоскость {{0}}.', [
                  sketch.blobs.find((blob) => blob.id === line.perpendicularTo?.blobId)?.label || tr('без подписи'),
                ])
              : tr('Плоскость не выбрана.')}
          </p>
          <Button
            onClick={() =>
              onStartRelationPick?.({
                kind: 'perpendicular',
                lineId: line.id,
                blobId: line.perpendicularTo?.blobId ?? null,
                at: line.perpendicularTo?.at ?? 'a',
              })
            }
          >
            {tr('Выбрать плоскость на чертеже')}
          </Button>
          {line.perpendicularTo ? (
            <Button onClick={() => dispatch({ type: 'set-sketch-line-perpendicular-to', id: line.id, value: undefined })}>
              {tr('Убрать отметку')}
            </Button>
          ) : null}
          {line.perpendicularTo ? (
            <Segmented
              value={line.perpendicularTo.at}
              onChange={(at) =>
                dispatch({
                  type: 'set-sketch-line-perpendicular-to',
                  id: line.id,
                  value: { blobId: line.perpendicularTo!.blobId, at },
                })
              }
              ariaLabel={tr('Конец линии со знаком перпендикулярности')}
              options={[
                { value: 'a', label: a ? displayName(a.name) : 'A' },
                { value: 'b', label: b ? displayName(b.name) : 'B' },
              ]}
            />
          ) : null}
        </div>
      ) : null}
      <Button
        disabled={Boolean(atMiddle)}
        onClick={() => dispatch({ type: 'add-sketch-midpoint', id: line.id })}
        title={
          atMiddle
            ? tr('Здесь уже стоит точка {{0}}.', [displayName(atMiddle.name)])
            : tr(
                'Ставит обычную точку наброска ровно посередине линии. Она останется там, где поставлена: у наброска нет связей, и за концами линии она не последует.',
              )
        }
      >
        {tr('Добавить середину')}
      </Button>
      <Field label={tr('Подпись у линии')}>
        <TextInput
          value={line.caption ?? ''}
          onChange={(caption) => {
            if (caption !== (line.caption ?? '')) {
              dispatch({ type: 'caption-sketch-line', id: line.id, caption });
            }
          }}
          placeholder={tr('a, 5 см, h')}
          ariaLabel={tr('Подпись у линии наброска')}
          width="8em"
        />
      </Field>
      <p className="hint">
        {tr(
          'Подпись привязана к середине линии и перемещается вместе с её концами — в отличие от «Надписи», которая остаётся там, где её поставили.',
        )}
      </p>
      {line.caption?.trim() ? (
        <LabelPlacementControls kind="line" id={line.id} placement={line.labelPlacement} dispatch={dispatch} />
      ) : null}
      <AccentToggle kind="line" id={line.id} accent={line.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-line', id: line.id });
          onSelect(null);
        }}
      >
        {tr('Удалить линию')}
      </Button>
    </>
  );
}
