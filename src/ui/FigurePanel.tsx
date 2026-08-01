/** Левая колонка: шаблон многогранника, таблица координат, дополнительные точки, отрезки. */

import { Fragment, type ReactNode, useMemo, useState } from 'react';
import { radToNumber } from '../math/rad';
import { tryParseExact } from '../math/parse';
import { vApprox } from '../math/vec3';
import { faceParameters, insideFace, type Vec } from '../model/onFace';
import { describeDefinition, edgeName, faceEdges, pointName } from '../model/scene';
import { TEMPLATES, defaultParams, getTemplate } from '../model/templates';
import type { PointDef, ResolvedScene, Scene, ScenePoint, Segment } from '../model/types';
import { describeLoss, isLossless, rebuildLoss, type Action, type AppState } from '../app/store';
import { cssColor, PALETTE, SEGMENT_COLORS, segmentColor } from '../scene/palette';
import { Button, Callout, Field, IconButton, Section, Select, TextInput } from './atoms';
import { ConfirmModal } from './Modals';

type DerivedKind = 'coords' | 'midpoint' | 'ratio' | 'centroid';

export interface FigurePanelProps {
  state: AppState;
  resolved: ResolvedScene;
  facesNote: string | null;
  dispatch: (action: Action) => void;
}

export function FigurePanel({ state, resolved, facesNote, dispatch }: FigurePanelProps): ReactNode {
  const { scene } = state;
  const template = getTemplate(state.templateId);
  const [confirm, setConfirm] = useState<{ action: Action; lost: string } | null>(null);

  /**
   * Смена заготовки или числа сторон основания — это уже другая фигура: построенное
   * поверх неё держаться не на чем. Пока терять нечего, вопрос не задаётся вовсе.
   */
  const ask = (action: Action, templateId: string, params: Record<string, string>): void => {
    const loss = rebuildLoss(state, templateId, params);
    if (isLossless(loss)) dispatch(action);
    else if (loss) setConfirm({ action, lost: describeLoss(loss) });
    // Значения не читаются — собирать нечего, но выбор запомнить нужно: ошибку покажет панель.
    else dispatch(action);
  };

  const paramsWith = (key: string, value: string): Record<string, string> => ({
    ...state.templateParams,
    [key]: value,
  });

  const defaultParamsOf = (id: string): Record<string, string> => {
    const next = getTemplate(id);
    return next ? defaultParams(next) : {};
  };

  // Делим по роли, а не по способу задания: свободная точка тоже задана координатами,
  // но вершиной многогранника не является и в таблице вершин ей не место.
  const vertices = scene.points.filter((p) => p.role === 'vertex' && p.def.kind === 'coords');
  const derived = scene.points.filter((p) => p.role === 'aux');

  return (
    <div className="panel">
      {confirm ? (
        <ConfirmModal
          title="Это другая фигура"
          lost={confirm.lost}
          confirmLabel="Собрать заново"
          onConfirm={() => dispatch(confirm.action)}
          onClose={() => setConfirm(null)}
        />
      ) : null}

      <Section
        title="Многогранник"
        hint="Выберите заготовку и задайте размеры — фигура перестроится сразу. Значения можно писать выражениями: 2, 5/2, √3, 2√3, 4cos(30)."
      >
        <Field label="Заготовка">
          <Select
            value={state.templateId}
            onChange={(id) => ask({ type: 'set-template', id }, id, defaultParamsOf(id))}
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
                    onChange={(value) =>
                      ask(
                        { type: 'set-template-param', key: param.key, value },
                        state.templateId,
                        paramsWith(param.key, value),
                      )
                    }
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
        {state.figureEdited && scene.template ? (
          <Callout kind="warning">
            Вершины двигали вручную — фигура больше не совпадает с заготовкой.
            <div className="callout__action">
              <Button
                size="sm"
                onClick={() => dispatch({ type: 'restore-template' })}
                title="Вернуть вершинам координаты заготовки. Дополнительные точки и отрезки останутся"
              >
                Вернуть заготовку
              </Button>
            </div>
          </Callout>
        ) : null}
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
        {facesNote ? (
          <Callout kind="warning">
            {facesNote}
            {scene.faces ? (
              <div className="callout__action">
                <Button size="sm" onClick={() => dispatch({ type: 'recompute-faces' })}>
                  Пересчитать грани
                </Button>
              </div>
            ) : null}
          </Callout>
        ) : null}
      </Section>

      <Section
        title="Дополнительные точки"
        collapsible
        defaultOpen={derived.length > 0}
        hint="Точку можно задать координатами или поставить щелчком по грани — включите над сценой режим «Ставить точки»."
      >
        {derived.length > 0 ? (
          <ul className="point-list">
            {derived.map((point) => (
              <li key={point.id} data-testid="point-row">
                <span className="point-list__name" style={{ color: cssColor(PALETTE.aux) }}>
                  {point.name}
                </span>
                <span className="point-list__def" data-testid="point-def">
                  {describeDefinition(scene, point.def)}
                </span>
                <span className="point-list__error">
                  {resolved.byId.get(point.id)?.error ?? (offFace(point.def, resolved) ? 'вне грани' : '')}
                </span>
                <IconButton
                  label="×"
                  variant="danger"
                  title={`Удалить точку ${point.name}`}
                  onClick={() => dispatch({ type: 'remove-point', id: point.id })}
                />
                <PointEditor point={point} scene={scene} dispatch={dispatch} />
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
        hint="Включите над сценой режим «Строить отрезки»: щёлкайте по точкам или по грани, а второй конец можно задать координатами."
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

/**
 * Ушла ли точка за край своей грани. Перетаскивание за край не пускает, а поле ввода
 * принимает любое число, и точка молча улетала от грани с подписью «на грани ABCD».
 * Запрещать не будем — учитель может делать это намеренно, — но сказать обязаны.
 */
function offFace(def: PointDef, resolved: ResolvedScene): boolean {
  if (def.kind !== 'on-face') return false;
  const u = tryParseExact(def.u);
  const v = tryParseExact(def.v);
  if (!u.ok || !v.ok) return false;

  const corners: Vec[] = [];
  for (const id of def.refs) {
    const position = resolved.byId.get(id)?.position;
    if (!position) return false;
    corners.push(vApprox(position));
  }
  const polygon = corners
    .map((corner) => faceParameters(corners, corner))
    .filter((p): p is { u: number; v: number } => p !== null);
  if (polygon.length !== corners.length) return false;
  return !insideFace(polygon, radToNumber(u.value), radToNumber(v.value));
}

/**
 * Правка тех дополнительных точек, у которых есть числовые параметры:
 * свободной точки (x, y, z) и точки на грани (u, v).
 */
function PointEditor({
  point,
  scene,
  dispatch,
}: {
  point: ScenePoint;
  scene: Scene;
  dispatch: (action: Action) => void;
}): ReactNode {
  if (point.def.kind === 'coords') {
    const def = point.def;
    return (
      <div className="point-list__edit">
        {(['x', 'y', 'z'] as const).map((axis) => (
          <TextInput
            key={axis}
            mono
            width="4.6em"
            value={def[axis]}
            invalid={!tryParseExact(def[axis]).ok}
            onChange={(value) => dispatch({ type: 'set-point-coord', id: point.id, axis, value })}
            ariaLabel={`${axis} точки ${point.name}`}
          />
        ))}
      </div>
    );
  }

  if (point.def.kind === 'on-face') {
    const def = point.def;
    // Подписи полей — имена рёбер, а не буквы u и v: считать доли «по AB» и «по AA1»
    // понятнее, чем помнить, какая буква к какому ребру относится.
    const edges = faceEdges(scene, def.refs);
    const fields = [
      { key: 'u' as const, edge: edges.along },
      { key: 'v' as const, edge: edges.across },
    ];
    return (
      <div className="point-list__edit">
        {fields.map(({ key, edge }) => (
          <label key={key} className="point-list__param">
            <span aria-hidden="true">по {edge}</span>
            <TextInput
              mono
              width="4.6em"
              value={def[key]}
              invalid={!tryParseExact(def[key]).ok}
              onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key, value })}
              ariaLabel={`Доля вдоль ${edge} для точки ${point.name}`}
            />
          </label>
        ))}
      </div>
    );
  }

  if (point.def.kind === 'on-line') {
    const def = point.def;
    const line = edgeName(scene, def.a, def.b);
    return (
      <div className="point-list__edit point-list__edit--ratio">
        <span className="hint hint--tight">
          {pointName(scene, def.a)}P = 
        </span>
        <TextInput
          mono
          width="4.2em"
          value={def.t}
          invalid={!tryParseExact(def.t).ok}
          onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 't', value })}
          ariaLabel={`Коэффициент вдоль ${line} для точки ${point.name}`}
        />
        <span className="hint hint--tight">·{line}</span>
      </div>
    );
  }

  if (point.def.kind === 'ratio') {
    const def = point.def;
    return (
      <div className="point-list__edit point-list__edit--ratio">
        <span className="hint hint--tight">
          {edgeName(scene, def.a, def.b)}, от {pointName(scene, def.a)}
        </span>
        <TextInput
          mono
          width="3.2em"
          value={def.m}
          invalid={!tryParseExact(def.m).ok}
          onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'm', value })}
          ariaLabel={`Первая часть отношения для точки ${point.name}`}
        />
        <span aria-hidden="true">:</span>
        <TextInput
          mono
          width="3.2em"
          value={def.n}
          invalid={!tryParseExact(def.n).ok}
          onChange={(value) => dispatch({ type: 'set-point-param', id: point.id, key: 'n', value })}
          ariaLabel={`Вторая часть отношения для точки ${point.name}`}
        />
      </div>
    );
  }

  return null;
}

function SegmentList({ scene, dispatch }: { scene: Scene; dispatch: (action: Action) => void }): ReactNode {
  const nameOf = (id: string) => scene.points.find((p) => p.id === id)?.name ?? '?';
  // Оформление правится у одного отрезка за раз: иначе список из двенадцати рёбер куба
  // развернётся во весь экран.
  const [openId, setOpenId] = useState<string | null>(null);
  if (scene.segments.length === 0) return <p className="empty">Отрезков нет.</p>;

  const drawn = scene.segments.filter((s) => s.kind === 'drawn');
  const edges = scene.segments.filter((s) => s.kind === 'edge');

  const renderGroup = (title: string, items: typeof scene.segments, color: string) => (
    <div className="segment-group">
      <span className="segment-group__title">{title}</span>
      <div className="chips">
        {items.map((segment) => (
          <Fragment key={segment.id}>
          <span className="chip chip--segment" style={{ borderColor: color }}>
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
              className={`chip__extend${segment.extend ? ' is-active' : ''}`}
              onClick={() => dispatch({ type: 'toggle-segment-extend', id: segment.id })}
              title={
                segment.extend
                  ? 'Убрать продолжение прямой'
                  : 'Продолжить прямую за концы: по пунктиру можно ставить точки'
              }
              aria-label={`Продолжение прямой ${nameOf(segment.a)}${nameOf(segment.b)}`}
              aria-pressed={segment.extend === true}
            >
              ⇢
            </button>
            <button
              type="button"
              className={`chip__style${openId === segment.id ? ' is-active' : ''}`}
              onClick={() => setOpenId(openId === segment.id ? null : segment.id)}
              title="Оформление: цвет, толщина, стрелка"
              aria-label={`Оформление отрезка ${nameOf(segment.a)}${nameOf(segment.b)}`}
              aria-expanded={openId === segment.id}
            >
              ✎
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
          {openId === segment.id ? (
            <SegmentStyle segment={segment} name={`${nameOf(segment.a)}${nameOf(segment.b)}`} dispatch={dispatch} />
          ) : null}
          </Fragment>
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

/**
 * Оформление отрезка: цвет, толщина, стрелка. Строка занимает всю ширину списка,
 * поэтому встаёт ровно под своей фишкой, а не сбоку от неё.
 */
function SegmentStyle({
  segment,
  name,
  dispatch,
}: {
  segment: Segment;
  name: string;
  dispatch: (action: Action) => void;
}): ReactNode {
  const current = segment.color ?? 'default';
  return (
    <div className="chip-style" data-testid="segment-style">
      <div className="chip-style__colors">
        {SEGMENT_COLORS.map((option) => (
          <button
            key={option.key}
            type="button"
            className={`chip-style__color${current === option.key ? ' is-active' : ''}`}
            style={{ background: cssColor(segmentColor(segment.kind, option.key)) }}
            onClick={() => dispatch({ type: 'set-segment-color', id: segment.id, color: option.key })}
            title={option.label}
            aria-label={`Цвет ${option.label} для ${name}`}
            aria-pressed={current === option.key}
          />
        ))}
      </div>
      <button
        type="button"
        className={`chip-style__toggle${segment.bold ? ' is-active' : ''}`}
        onClick={() => dispatch({ type: 'toggle-segment-bold', id: segment.id })}
        aria-pressed={segment.bold === true}
        title="Жирная линия"
      >
        жирный
      </button>
      <button
        type="button"
        className={`chip-style__toggle${segment.arrow ? ' is-active' : ''}`}
        onClick={() => dispatch({ type: 'toggle-segment-arrow', id: segment.id })}
        aria-pressed={segment.arrow === true}
        title={`Стрелка на конце: отрезок ${name} становится вектором`}
      >
        вектор
      </button>
    </div>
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
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });

  const options = useMemo(
    () => [{ value: '', label: '— точка —' }, ...scene.points.map((p) => ({ value: p.id, label: p.name }))],
    [scene.points],
  );

  const coordsValid = (['x', 'y', 'z'] as const).every((axis) => tryParseExact(coords[axis]).ok);
  // Центр считается средним, поэтому повторённая точка перетянула бы его на себя.
  const centroidRefs = [first, second, third, fourth].filter((id) => id !== '');
  const centroidDistinct = new Set(centroidRefs).size === centroidRefs.length;
  const canAdd =
    kind === 'coords'
      ? coordsValid
      : kind === 'centroid'
        ? first !== '' && second !== '' && third !== '' && centroidDistinct
        : first !== '' && second !== '' && first !== second;

  const add = () => {
    let def: PointDef;
    if (kind === 'coords') def = { kind: 'coords', x: coords.x, y: coords.y, z: coords.z };
    else if (kind === 'midpoint') def = { kind: 'midpoint', a: first, b: second };
    else if (kind === 'ratio') def = { kind: 'ratio', a: first, b: second, m, n };
    else def = { kind: 'centroid', refs: centroidRefs };
    dispatch({ type: 'add-derived-point', def });
    setFirst('');
    setSecond('');
    setThird('');
    setFourth('');
    setCoords({ x: '0', y: '0', z: '0' });
  };

  return (
    <div className="derived-form">
      <Field label="Новая точка">
        <Select
          value={kind}
          onChange={setKind}
          options={[
            { value: 'coords', label: 'по координатам' },
            { value: 'midpoint', label: 'середина отрезка' },
            { value: 'ratio', label: 'делит отрезок в отношении' },
            { value: 'centroid', label: 'центр грани' },
          ]}
          ariaLabel="Способ задания точки"
        />
      </Field>

      {kind === 'coords' ? (
        <div className="derived-form__row">
          {(['x', 'y', 'z'] as const).map((axis) => (
            <TextInput
              key={axis}
              mono
              width="5.4em"
              value={coords[axis]}
              invalid={!tryParseExact(coords[axis]).ok}
              onChange={(value) => setCoords((prev) => ({ ...prev, [axis]: value }))}
              onEnter={() => canAdd && add()}
              ariaLabel={`Координата ${axis} новой точки`}
            />
          ))}
        </div>
      ) : (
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
      )}

      {kind === 'ratio' ? (
        <div className="derived-form__row derived-form__row--ratio">
          <span className="hint hint--tight">отношение от первой точки</span>
          <TextInput mono value={m} onChange={setM} width="3.2em" ariaLabel="Первая часть отношения" />
          <span aria-hidden="true">:</span>
          <TextInput mono value={n} onChange={setN} width="3.2em" ariaLabel="Вторая часть отношения" />
        </div>
      ) : null}

      {kind === 'centroid' && !centroidDistinct ? (
        <p className="hint hint--tight">Точки центра должны быть разными.</p>
      ) : null}

      <Button size="sm" onClick={add} disabled={!canAdd}>
        Добавить точку
      </Button>
    </div>
  );
}
