/** Левая колонка: шаблон многогранника, таблица координат, дополнительные точки, отрезки. */

import { type ReactNode, useMemo, useState } from 'react';
import { tryParseExact } from '../math/parse';
import { describeDefinition } from '../model/scene';
import { TEMPLATES, getTemplate } from '../model/templates';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import type { Action, AppState } from '../app/store';
import { cssColor, PALETTE } from '../scene/palette';
import { Button, Callout, Field, IconButton, Section, Select, TextInput } from './atoms';

type DerivedKind = 'midpoint' | 'ratio' | 'centroid';

export interface FigurePanelProps {
  state: AppState;
  resolved: ResolvedScene;
  facesNote: string | null;
  dispatch: (action: Action) => void;
}

export function FigurePanel({ state, resolved, facesNote, dispatch }: FigurePanelProps): ReactNode {
  const { scene } = state;
  const template = getTemplate(state.templateId);

  const vertices = scene.points.filter((p) => p.def.kind === 'coords');
  const derived = scene.points.filter((p) => p.def.kind !== 'coords');

  return (
    <div className="panel">
      <Section
        title="Многогранник"
        actions={
          <Button size="sm" variant="primary" onClick={() => dispatch({ type: 'apply-template' })}>
            Построить
          </Button>
        }
        hint="Выберите заготовку и задайте размеры. Значения можно писать выражениями: 2, 5/2, √3, 2√3, 4cos(30)."
      >
        <Field label="Заготовка">
          <Select
            value={state.templateId}
            onChange={(id) => dispatch({ type: 'set-template', id })}
            options={TEMPLATES.map((t) => ({ value: t.id, label: t.title }))}
            ariaLabel="Шаблон многогранника"
          />
        </Field>
        {template ? <p className="hint hint--tight">{template.note}</p> : null}

        {template && template.params.length > 0 ? (
          <div className="params">
            {template.params.map((param) =>
              param.kind === 'choice' ? (
                <Field key={param.key} label={param.label}>
                  <Select
                    value={state.templateParams[param.key] ?? param.default}
                    onChange={(value) => dispatch({ type: 'set-template-param', key: param.key, value })}
                    options={param.options.map((option) => ({ value: option.value, label: option.label }))}
                    ariaLabel={param.label}
                  />
                </Field>
              ) : (
                <Field key={param.key} label={param.label}>
                  <TextInput
                    mono
                    value={state.templateParams[param.key] ?? param.default}
                    onChange={(value) => dispatch({ type: 'set-template-param', key: param.key, value })}
                    ariaLabel={param.label}
                  />
                </Field>
              ),
            )}
          </div>
        ) : null}

        {state.templateError ? <Callout kind="error">{state.templateError}</Callout> : null}
      </Section>

      <Section
        title="Вершины"
        actions={
          <Button size="sm" onClick={() => dispatch({ type: 'add-vertex' })}>
            + вершина
          </Button>
        }
        hint="Координаты можно править прямо в таблице — фигура перестроится сразу."
      >
        {vertices.length === 0 ? (
          <p className="empty">Вершин пока нет. Добавьте вершину или постройте заготовку.</p>
        ) : (
          <table className="coords">
            <thead>
              <tr>
                <th scope="col">имя</th>
                <th scope="col">x</th>
                <th scope="col">y</th>
                <th scope="col">z</th>
                <th aria-label="удалить" />
              </tr>
            </thead>
            <tbody>
              {vertices.map((point) => {
                const def = point.def as Extract<PointDef, { kind: 'coords' }>;
                const error = resolved.byId.get(point.id)?.error ?? null;
                return (
                  <tr key={point.id}>
                    <td>
                      <TextInput
                        value={point.name}
                        onChange={(name) => dispatch({ type: 'rename-point', id: point.id, name })}
                        width="3.6em"
                        ariaLabel={`Имя вершины ${point.name}`}
                      />
                    </td>
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <td key={axis}>
                        <TextInput
                          mono
                          value={def[axis]}
                          invalid={!tryParseExact(def[axis]).ok}
                          onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
                          ariaLabel={`${axis} вершины ${point.name}`}
                        />
                      </td>
                    ))}
                    <td>
                      <IconButton
                        label="×"
                        variant="danger"
                        title={`Удалить вершину ${point.name}`}
                        onClick={() => dispatch({ type: 'remove-point', id: point.id })}
                      />
                    </td>
                    {error ? (
                      <td className="coords__error" colSpan={5}>
                        {error}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {facesNote ? <Callout kind="warning">{facesNote}</Callout> : null}
      </Section>

      <Section title="Дополнительные точки" collapsible defaultOpen={derived.length > 0}>
        {derived.length > 0 ? (
          <ul className="point-list">
            {derived.map((point) => (
              <li key={point.id}>
                <span className="point-list__name" style={{ color: cssColor(PALETTE.aux) }}>
                  {point.name}
                </span>
                <span className="point-list__def">{describeDefinition(scene, point.def)}</span>
                <span className="point-list__error">{resolved.byId.get(point.id)?.error ?? ''}</span>
                <IconButton
                  label="×"
                  variant="danger"
                  title={`Удалить точку ${point.name}`}
                  onClick={() => dispatch({ type: 'remove-point', id: point.id })}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <DerivedPointForm scene={scene} dispatch={dispatch} />
      </Section>

      <Section
        title="Отрезки"
        collapsible
        defaultOpen
        hint="Чтобы соединить вершины, включите режим «Строить отрезки» над сценой и щёлкните по двум вершинам."
        actions={
          scene.segments.some((s) => s.kind === 'drawn') ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                for (const segment of scene.segments.filter((s) => s.kind === 'drawn')) {
                  dispatch({ type: 'remove-segment', id: segment.id });
                }
              }}
            >
              убрать построенные
            </Button>
          ) : null
        }
      >
        <SegmentList scene={scene} dispatch={dispatch} />
      </Section>
    </div>
  );
}

function SegmentList({ scene, dispatch }: { scene: Scene; dispatch: (action: Action) => void }): ReactNode {
  const nameOf = (id: string) => scene.points.find((p) => p.id === id)?.name ?? '?';
  if (scene.segments.length === 0) return <p className="empty">Отрезков нет.</p>;

  const drawn = scene.segments.filter((s) => s.kind === 'drawn');
  const edges = scene.segments.filter((s) => s.kind === 'edge');

  const renderGroup = (title: string, items: typeof scene.segments, color: string) => (
    <div className="segment-group">
      <span className="segment-group__title">{title}</span>
      <div className="chips">
        {items.map((segment) => (
          <span key={segment.id} className="chip chip--segment" style={{ borderColor: color }}>
            <button
              type="button"
              className="chip__main"
              title={segment.kind === 'edge' ? 'Сделать построенным отрезком' : 'Сделать ребром многогранника'}
              onClick={() =>
                dispatch({
                  type: 'set-segment-kind',
                  id: segment.id,
                  kind: segment.kind === 'edge' ? 'drawn' : 'edge',
                })
              }
            >
              {nameOf(segment.a)}
              {nameOf(segment.b)}
            </button>
            <button
              type="button"
              className="chip__remove"
              onClick={() => dispatch({ type: 'remove-segment', id: segment.id })}
              aria-label="Удалить отрезок"
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <>
      {drawn.length > 0 ? renderGroup('Построенные', drawn, cssColor(PALETTE.drawn)) : null}
      {edges.length > 0 ? renderGroup('Рёбра фигуры', edges, cssColor(PALETTE.edge)) : null}
    </>
  );
}

function DerivedPointForm({ scene, dispatch }: { scene: Scene; dispatch: (action: Action) => void }): ReactNode {
  const [kind, setKind] = useState<DerivedKind>('midpoint');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [third, setThird] = useState('');
  const [fourth, setFourth] = useState('');
  const [m, setM] = useState('1');
  const [n, setN] = useState('1');

  const options = useMemo(
    () => [{ value: '', label: '— точка —' }, ...scene.points.map((p) => ({ value: p.id, label: p.name }))],
    [scene.points],
  );

  const canAdd =
    kind === 'centroid'
      ? first !== '' && second !== '' && third !== ''
      : first !== '' && second !== '' && first !== second;

  const add = () => {
    let def: PointDef;
    if (kind === 'midpoint') def = { kind: 'midpoint', a: first, b: second };
    else if (kind === 'ratio') def = { kind: 'ratio', a: first, b: second, m, n };
    else {
      const refs = [first, second, third, fourth].filter((id) => id !== '');
      def = { kind: 'centroid', refs };
    }
    dispatch({ type: 'add-derived-point', def });
    setFirst('');
    setSecond('');
    setThird('');
    setFourth('');
  };

  return (
    <div className="derived-form">
      <Field label="Новая точка">
        <Select
          value={kind}
          onChange={setKind}
          options={[
            { value: 'midpoint', label: 'середина отрезка' },
            { value: 'ratio', label: 'делит отрезок в отношении' },
            { value: 'centroid', label: 'центр грани' },
          ]}
          ariaLabel="Способ задания точки"
        />
      </Field>

      <div className="derived-form__row">
        <Select value={first} onChange={setFirst} options={options} ariaLabel="Первая точка" />
        <Select value={second} onChange={setSecond} options={options} ariaLabel="Вторая точка" />
        {kind === 'centroid' ? (
          <>
            <Select value={third} onChange={setThird} options={options} ariaLabel="Третья точка" />
            <Select value={fourth} onChange={setFourth} options={options} ariaLabel="Четвёртая точка" />
          </>
        ) : null}
      </div>

      {kind === 'ratio' ? (
        <div className="derived-form__row derived-form__row--ratio">
          <span className="hint hint--tight">отношение от первой точки</span>
          <TextInput mono value={m} onChange={setM} width="3.2em" ariaLabel="Первая часть отношения" />
          <span aria-hidden="true">:</span>
          <TextInput mono value={n} onChange={setN} width="3.2em" ariaLabel="Вторая часть отношения" />
        </div>
      ) : null}

      <Button size="sm" onClick={add} disabled={!canAdd}>
        Добавить точку
      </Button>
    </div>
  );
}
