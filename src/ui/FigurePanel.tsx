/** Левая колонка: шаблон многогранника, таблица координат, отрезки, дополнительные точки. */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { type Rad, radSign, radToNumber } from '../math/rad';
import { formatNumber, radToPlain, rootValue } from '../math/format';
import { tryParseExact } from '../math/parse';
import { ratSign } from '../math/rational';
import { vApprox, type V3 } from '../math/vec3';
import { faceParameters, insideFace, type Vec } from '../model/onFace';
import type { ResolvedBody } from '../model/bodies';
import type { ResolvedCircle } from '../model/circles';
import { bodyWord, describeBody, describeCircle, describeDefinition, edgeName, faceEdges, parseRatioPart, pointName } from '../model/scene';
import type { FigureAnalysis, FigureFace } from '../model/figure';
import { recognizeFaceCenter } from '../model/faceCenter';
import { faceCircumcircle, faceIncircle } from '../model/faceCircles';
import { TEMPLATES, defaultParams, getTemplate } from '../model/templates';
import type { BodyRadius, NewBody, PointDef, ResolvedScene, Scene, SceneBody, SceneCircle, ScenePoint, Segment } from '../model/types';
import { describeLoss, isLossless, rebuildLoss, type Action, type AppState } from '../app/store';
import { measuredLabel, PLAIN_SCALE, SYMBOL_SCALE, unitScale, type MeasureScale } from '../math/dimension';
import { LENGTH_UNITS, unitLabel, type LengthUnit } from '../i18n/locale';
import { cssColor, PALETTE, SEGMENT_COLORS, segmentColor } from '../scene/palette';
import { Button, Callout, Field, IconButton, Section, Segmented, Select, TextInput } from './atoms';
import { ConfirmModal } from './Modals';

type DerivedKind = 'coords' | 'midpoint' | 'ratio' | FaceKind;

/**
 * Three points a face can give, and they are three different points: the centre of
 * D-013 coincides with the other two only on a regular face. Each answers for itself
 * whether the face it is asked about has it.
 */
type FaceKind = 'face-center' | 'face-incenter' | 'face-circumcenter';

const FACE_KINDS: readonly FaceKind[] = ['face-center', 'face-incenter', 'face-circumcenter'];

function isFaceKind(kind: DerivedKind): kind is FaceKind {
  return (FACE_KINDS as readonly string[]).includes(kind);
}

type FaceSupport = { supported: true; label: string } | { supported: false; reason: string };

/** Радиус обычным текстом: точный, когда корень извлекается, иначе «≈». */
function radiusText(radiusSq: Rad): string {
  const value = rootValue(radiusSq);
  return value.exact ? radToPlain(value.exact) : `≈ ${formatNumber(value.approx)}`;
}

function faceSupport(kind: FaceKind, positions: readonly V3[]): FaceSupport {
  if (kind === 'face-center') {
    const support = recognizeFaceCenter(positions);
    return support.supported ? { supported: true, label: support.label } : { supported: false, reason: support.reason };
  }
  const outcome = kind === 'face-incenter' ? faceIncircle(positions) : faceCircumcircle(positions);
  if (!outcome.ok) return { supported: false, reason: outcome.reason };
  const letter = kind === 'face-incenter' ? 'r' : 'R';
  return { supported: true, label: `${letter} = ${radiusText(outcome.circle.radiusSq)}` };
}

/**
 * Выбор величины одним списком. Прежде это был переключатель «Единица длины a»: он
 * умел ровно два состояния и не оставлял места для «в сантиметрах», хотя именно так
 * написано в большинстве условий.
 */
const SCALE_OPTIONS: { value: string; label: string }[] = [
  { value: 'plain', label: 'без единицы' },
  { value: 'symbol', label: 'масштаб a' },
  ...LENGTH_UNITS.map((unit) => ({ value: `unit:${unit}`, label: unitLabel(unit) })),
];

function scaleOptionValue(scale: MeasureScale): string {
  return scale.kind === 'unit' ? `unit:${scale.unit}` : scale.kind;
}

function scaleFromOption(value: string): MeasureScale {
  if (value === 'symbol') return SYMBOL_SCALE;
  if (value.startsWith('unit:')) return unitScale(value.slice(5) as LengthUnit);
  return PLAIN_SCALE;
}

export interface FigurePanelProps {
  state: AppState;
  resolved: ResolvedScene;
  /** Разрешённые окружности сцены: считает их App, панель их только показывает. */
  circles: readonly ResolvedCircle[];
  /** То же для круглых тел. */
  bodies: readonly ResolvedBody[];
  figureAnalysis: FigureAnalysis;
  faces: readonly FigureFace[];
  /** Рёбра многогранника: по ним подписи отличают ребро от проведённого отрезка. */
  edges: ReadonlySet<string>;
  dispatch: (action: Action) => void;
}

export function FigurePanel({ state, resolved, circles, bodies, figureAnalysis, faces, edges, dispatch }: FigurePanelProps): ReactNode {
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
                <Field key={param.key} label={measuredLabel(param.label, state.scale)}>
                  <TextInput
                    mono
                    value={state.templateParams[param.key] ?? param.default}
                    onChange={(value) => dispatch({ type: 'set-template-param', key: param.key, value })}
                    ariaLabel={measuredLabel(param.label, state.scale)}
                  />
                </Field>
              ),
            )}
          </div>
        ) : null}

        <div className="scale-mode">
          <Field label="Единица длины">
            <Select
              value={scaleOptionValue(state.scale)}
              onChange={(value) => dispatch({ type: 'set-scale', scale: scaleFromOption(value) })}
              options={SCALE_OPTIONS}
              ariaLabel="Единица длины"
            />
          </Field>
          {state.scale.kind === 'symbol' ? (
            <p className="hint hint--tight">
              a &gt; 0. Все числа в размерах и координатах — коэффициенты при a: например,
              координата 2 означает 2a.
            </p>
          ) : state.scale.kind === 'unit' ? (
            <p className="hint hint--tight">
              Размеры и координаты заданы в {unitLabel(state.scale.unit)}. Ответ получит{' '}
              {unitLabel(state.scale.unit)}, площадь — {unitLabel(state.scale.unit)}², объём —{' '}
              {unitLabel(state.scale.unit)}³.
            </p>
          ) : (
            <p className="hint hint--tight">
              Выберите единицу, чтобы ответ получил размерность, или масштаб a — чтобы задать
              размеры коэффициентом при одной букве.
            </p>
          )}
        </div>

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
                <th scope="col">{measuredLabel('x', state.scale)}</th>
                <th scope="col">{measuredLabel('y', state.scale)}</th>
                <th scope="col">{measuredLabel('z', state.scale)}</th>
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
        {figureAnalysis.notice ? <Callout kind="info">{figureAnalysis.notice}</Callout> : null}
        {figureAnalysis.issues.length > 0 ? (
          <Callout kind={figureAnalysis.status === 'invalid' ? 'error' : 'warning'}>
            {figureAnalysis.issues.map((issue) => <div key={`${issue.code}:${issue.message}`}>{issue.message}</div>)}
          </Callout>
        ) : null}
      </Section>

      <Section
        title="Отрезки"
        collapsible
        defaultOpen={state.mode === 'draw' || scene.segments.some((s) => s.kind === 'drawn')}
        hint="Включите над сценой режим «Строить отрезки»: щёлкайте по точкам или по грани, а второй конец можно задать координатами."
        actions={
          scene.segments.some((s) => s.kind === 'drawn') ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => dispatch({ type: 'remove-drawn-segments' })}
              title="Удалить построенные отрезки и созданные вместе с ними точки"
            >
              убрать построенные
            </Button>
          ) : null
        }
      >
        <SegmentList state={state} dispatch={dispatch} />
      </Section>

      <Section
        title="Окружности"
        collapsible
        defaultOpen={scene.circles.length > 0}
        hint="Вписанная и описанная окружности грани. Строятся точно: грань, у которой такой окружности нет, об этом говорит."
      >
        <CircleList scene={scene} faces={faces} circles={circles} dispatch={dispatch} />
      </Section>

      <Section
        title="Круглые тела"
        collapsible
        defaultOpen={scene.bodies.length > 0}
        hint="Цилиндр, конус и шар стоят рядом с многогранником. Ось и центр задаются точками сцены, поэтому вписанное тело остаётся вписанным при изменении размеров."
      >
        <BodyList scene={scene} faces={faces} bodies={bodies} dispatch={dispatch} />
      </Section>

      <Section
        title="Дополнительные точки"
        collapsible
        defaultOpen={state.mode === 'points' || derived.length > 0}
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
                  {describeDefinition(scene, edges, point.def)}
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
                <PointEditor point={point} scene={scene} scale={state.scale} dispatch={dispatch} />
              </li>
            ))}
          </ul>
        ) : null}
        <DerivedPointForm scene={scene} faces={faces} scale={state.scale} dispatch={dispatch} />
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
  scale,
  dispatch,
}: {
  point: ScenePoint;
  scene: Scene;
  scale: MeasureScale;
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
            placeholder={measuredLabel(axis, scale)}
            ariaLabel={`${measuredLabel(axis, scale)} точки ${point.name}`}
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

function SegmentList({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }): ReactNode {
  const { scene } = state;
  const nameOf = (id: string) => scene.points.find((p) => p.id === id)?.name ?? '?';
  const [groups, setGroups] = useState({ drawn: true, edge: false });
  const selected = scene.segments.find((segment) => segment.id === state.selectedSegmentId) ?? null;
  // Список полностью уступает место инспектору — иначе фокус после «К списку»
  // терялся бы в пустоте вместо возврата на ту же строку.
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const lastSelectedId = useRef<string | null>(null);

  useEffect(() => {
    if (state.selectedSegmentId && !selected) dispatch({ type: 'select-segment', id: null });
  }, [dispatch, selected, state.selectedSegmentId]);

  useEffect(() => {
    if (selected) lastSelectedId.current = selected.id;
  }, [selected]);

  useEffect(() => {
    if (selected) return;
    const id = lastSelectedId.current;
    if (!id) return;
    rowRefs.current.get(id)?.focus();
    lastSelectedId.current = null;
  }, [selected]);

  if (scene.segments.length === 0) return <p className="empty">Отрезков нет.</p>;

  const drawn = scene.segments.filter((s) => s.kind === 'drawn');

  const renderGroup = (kind: 'drawn' | 'edge', title: string, items: typeof scene.segments) => (
    <div className="segment-group">
      <button
        type="button"
        className="segment-group__toggle"
        onClick={() => setGroups((current) => ({ ...current, [kind]: !current[kind] }))}
        aria-expanded={groups[kind]}
      >
        <span className={`chevron${groups[kind] ? ' chevron--open' : ''}`} aria-hidden="true" />
        <span>{title}</span>
        <span className="segment-group__count">{items.length}</span>
      </button>
      {groups[kind] ? (
        <div className="segment-list">
          {items.map((segment) => {
            const name = `${nameOf(segment.a)}${nameOf(segment.b)}`;
            const color = cssColor(segmentColor(segment.kind, segment.color));
            return (
              <button
                key={segment.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(segment.id, el);
                  else rowRefs.current.delete(segment.id);
                }}
                type="button"
                className={`segment-row${selected?.id === segment.id ? ' is-selected' : ''}`}
                onClick={() => dispatch({ type: 'select-segment', id: segment.id })}
                aria-pressed={selected?.id === segment.id}
                data-testid="segment-row"
              >
                <SegmentPreview segment={segment} color={color} />
                <span className="segment-row__name">{name}</span>
                <span className="segment-row__states">
                  {segment.extend ? <span>прямая</span> : null}
                  {segment.bold ? <span>жирный</span> : null}
                  {segment.arrow ? <span>вектор {nameOf(segment.a)} → {nameOf(segment.b)}</span> : null}
                </span>
                <span className="segment-row__disclosure" aria-hidden="true">›</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  if (selected) {
    return (
      <div className="segment-editor">
        <SegmentInspector segment={selected} nameOf={nameOf} dispatch={dispatch} />
      </div>
    );
  }

  return (
    <div className="segment-editor">
      <div className="segment-inspector-empty">
        Выберите отрезок ниже, чтобы изменить его геометрию и оформление.
      </div>
      {drawn.length > 0 ? renderGroup('drawn', 'Построенные', drawn) : null}
    </div>
  );
}

function SegmentPreview({ segment, color }: { segment: Segment; color: string }): ReactNode {
  return (
    <svg className="segment-preview" viewBox="0 0 64 24" aria-hidden="true">
      {segment.extend ? (
        <>
          <line x1="1" y1="12" x2="12" y2="12" stroke={color} strokeDasharray="3 3" />
          <line x1="52" y1="12" x2="63" y2="12" stroke={color} strokeDasharray="3 3" />
        </>
      ) : null}
      <line x1="12" y1="12" x2={segment.arrow ? 48 : 52} y2="12" stroke={color} strokeWidth={segment.bold ? 5 : 3} />
      <circle cx="12" cy="12" r="3.2" fill={color} />
      {segment.arrow ? (
        <path d="M 63 12 L 48 4 L 48 20 Z" fill={color} />
      ) : (
        <circle cx="52" cy="12" r="3.2" fill={color} />
      )}
    </svg>
  );
}

/** Все свойства выбранного отрезка находятся в одном стабильном полноразмерном блоке. */
function SegmentInspector({
  segment,
  nameOf,
  dispatch,
}: {
  segment: Segment;
  nameOf: (id: string) => string;
  dispatch: (action: Action) => void;
}): ReactNode {
  const current = segment.color ?? 'default';
  const name = `${nameOf(segment.a)}${nameOf(segment.b)}`;
  const headingRef = useRef<HTMLElement>(null);
  // Список уступает место инспектору целиком — без переноса фокуса на его
  // заголовок клавиатурный пользователь остался бы там, где список только что был.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  return (
    <div className="segment-inspector" data-testid="segment-inspector">
      <header className="segment-inspector__head">
        <div>
          <span className="segment-inspector__eyebrow">Свойства отрезка</span>
          <strong ref={headingRef} tabIndex={-1}>{name}</strong>
        </div>
        <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'select-segment', id: null })}>
          ← К списку
        </Button>
      </header>

      <fieldset className="segment-inspector__fieldset">
        <legend>Геометрия</legend>
        <button
          type="button"
          className={`segment-choice${!segment.extend ? ' is-active' : ''}`}
          onClick={() => segment.extend && dispatch({ type: 'toggle-segment-extend', id: segment.id })}
          aria-pressed={!segment.extend}
        >
          <span className="segment-choice__symbol">●━━●</span>
          <span><strong>Отрезок</strong><small>только между концами</small></span>
        </button>
        <button
          type="button"
          className={`segment-choice${segment.extend ? ' is-active' : ''}`}
          onClick={() => !segment.extend && dispatch({ type: 'toggle-segment-extend', id: segment.id })}
          aria-pressed={segment.extend === true}
        >
          <span className="segment-choice__symbol">╌●━━●╌</span>
          <span><strong>Продолжить как прямую</strong><small>пунктиром за оба конца</small></span>
        </button>
      </fieldset>

      <fieldset className="segment-inspector__fieldset">
        <legend>Оформление</legend>
        <div className="segment-inspector__field">
          <span className="segment-inspector__label">Цвет</span>
          <div className="segment-colors">
            {SEGMENT_COLORS.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`segment-color${current === option.key ? ' is-active' : ''}`}
                style={{ background: cssColor(segmentColor(segment.kind, option.key)) }}
                onClick={() => dispatch({ type: 'set-segment-color', id: segment.id, color: option.key })}
                title={option.label}
                aria-label={`Цвет ${option.label} для ${name}`}
                aria-pressed={current === option.key}
              />
            ))}
          </div>
          {/* Не только цветовое пятно: постоянно видимая подпись, не только hover/aria. */}
          <p className="hint hint--tight">
            Выбран: {SEGMENT_COLORS.find((option) => option.key === current)?.label ?? 'обычный'}
          </p>
        </div>
        <div className="segment-inspector__field">
          <span className="segment-inspector__label">Толщина</span>
          <Segmented
            value={segment.bold ? 'bold' : 'normal'}
            onChange={(value) => {
              if ((value === 'bold') !== Boolean(segment.bold)) {
                dispatch({ type: 'toggle-segment-bold', id: segment.id });
              }
            }}
            options={[
              { value: 'normal', label: 'Обычная' },
              { value: 'bold', label: 'Жирная' },
            ]}
          />
        </div>
        <div className="segment-inspector__field">
          <span className="segment-inspector__label">Вектор</span>
          <Segmented
            value={segment.arrow ? 'arrow' : 'none'}
            onChange={(value) => {
              if ((value === 'arrow') !== Boolean(segment.arrow)) {
                dispatch({ type: 'toggle-segment-arrow', id: segment.id });
              }
            }}
            options={[
              { value: 'none', label: `Отрезок ${name}` },
              { value: 'arrow', label: `Вектор ${nameOf(segment.a)} → ${nameOf(segment.b)}` },
            ]}
          />
        </div>
      </fieldset>

      <div className="segment-inspector__actions">
        {segment.arrow ? (
          <Button onClick={() => dispatch({ type: 'reverse-segment', id: segment.id })}>
            Обратить вектор: {nameOf(segment.b)} → {nameOf(segment.a)}
          </Button>
        ) : null}
        {segment.kind === 'drawn' ? (
          <Button variant="danger" onClick={() => dispatch({ type: 'remove-segment', id: segment.id })}>
            Удалить отрезок
          </Button>
        ) : (
          <p className="hint hint--tight">Ребро задаётся гранями многогранника и не удаляется как построение.</p>
        )}
      </div>
    </div>
  );
}

/**
 * Окружности грани: список построенных и форма для новой.
 *
 * Построение создаёт окружность и её центр одним шагом истории — учителю нужны обе
 * вещи, — а удаляются они порознь: центр остаётся точкой среди точек.
 */
function CircleList({
  scene,
  faces,
  circles,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  circles: readonly ResolvedCircle[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<SceneCircle['kind']>('face-incircle');
  const [faceKey, setFaceKey] = useState('');

  const choices = useMemo(
    () => faces.map((face) => ({ face, support: faceSupport(centreKindOf(kind), face.positions) })),
    [faces, kind],
  );
  const supported = choices.filter((choice) => choice.support.supported);
  const chosen = supported.find((choice) => choice.face.ids.join('|') === faceKey);
  const nameOfFace = (ids: readonly string[]) =>
    ids.map((id) => scene.points.find((point) => point.id === id)?.name ?? '?').join('');

  return (
    <>
      {circles.length > 0 ? (
        <ul className="point-list">
          {circles.map((circle) => (
            <li key={circle.id} data-testid="circle-row">
              <span className="point-list__def" data-testid="circle-def">
                {describeCircle(scene, circle)}
              </span>
              <span className="point-list__error">{circle.error ?? ''}</span>
              <IconButton
                label="×"
                variant="danger"
                title={`Удалить окружность грани ${nameOfFace(circle.refs)}`}
                onClick={() => dispatch({ type: 'remove-circle', id: circle.id })}
              />
              <div className="point-list__edit circle-style">
                <div className="segment-colors">
                  {SEGMENT_COLORS.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      className={`segment-color${(circle.color ?? 'default') === option.key ? ' is-active' : ''}`}
                      style={{ background: cssColor(segmentColor('drawn', option.key)) }}
                      onClick={() => dispatch({ type: 'set-circle-color', id: circle.id, color: option.key })}
                      title={option.label}
                      aria-label={`Цвет ${option.label} для окружности грани ${nameOfFace(circle.refs)}`}
                      aria-pressed={(circle.color ?? 'default') === option.key}
                    />
                  ))}
                </div>
                <Segmented
                  value={circle.bold ? 'bold' : 'normal'}
                  onChange={(value) => {
                    if ((value === 'bold') !== circle.bold) {
                      dispatch({ type: 'toggle-circle-bold', id: circle.id });
                    }
                  }}
                  options={[
                    { value: 'normal', label: 'Обычная' },
                    { value: 'bold', label: 'Жирная' },
                  ]}
                  ariaLabel={`Толщина окружности грани ${nameOfFace(circle.refs)}`}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="derived-form">
        <Field label="Новая окружность">
          <Select
            value={kind}
            onChange={(next) => {
              // Грань, у которой есть описанная окружность, не обязана иметь вписанную.
              setKind(next as SceneCircle['kind']);
              setFaceKey('');
            }}
            options={[
              { value: 'face-incircle', label: 'вписанная в грань' },
              { value: 'face-circumcircle', label: 'описанная около грани' },
            ]}
            ariaLabel="Вид окружности"
          />
        </Field>
        <Select
          value={faceKey}
          onChange={setFaceKey}
          options={[
            { value: '', label: '— выберите грань —' },
            ...supported.map(({ face, support }) => ({
              value: face.ids.join('|'),
              label: `${nameOfFace(face.ids)} — ${support.supported ? support.label : ''}`,
            })),
          ]}
          ariaLabel="Грань для окружности"
        />
        {choices.filter((choice) => !choice.support.supported).map(({ face, support }) => (
          <p className="hint hint--tight" key={face.ids.join('|')}>
            {nameOfFace(face.ids)}: {support.supported ? '' : support.reason}
          </p>
        ))}
        <Button
          size="sm"
          disabled={!chosen}
          onClick={() => {
            if (!chosen) return;
            dispatch({ type: 'add-face-circle', kind, refs: [...chosen.face.ids] });
            setFaceKey('');
          }}
        >
          Построить окружность
        </Button>
      </div>
    </>
  );
}

/** Какой центр отвечает за существование этой окружности. */
function centreKindOf(kind: SceneCircle['kind']): FaceKind {
  return kind === 'face-incircle' ? 'face-incenter' : 'face-circumcenter';
}

type RadiusKind = BodyRadius['kind'];

const BODY_ANCHORS: Record<SceneBody['kind'], { key: string; label: string }[]> = {
  cylinder: [
    { key: 'base', label: 'Центр нижнего основания' },
    { key: 'top', label: 'Центр верхнего основания' },
  ],
  cone: [
    { key: 'base', label: 'Центр основания' },
    { key: 'apex', label: 'Вершина' },
  ],
  sphere: [{ key: 'center', label: 'Центр' }],
};

/**
 * Круглые тела: список построенных и форма для нового.
 *
 * Радиус здесь такое же определение, как и всё остальное в сцене: «радиус вписанной
 * окружности основания» переживает изменение размеров пирамиды, а вписанное в неё число
 * — нет. Поэтому вид радиуса выбирается наравне с видом тела.
 */
function BodyList({
  scene,
  faces,
  bodies,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  bodies: readonly ResolvedBody[];
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<SceneBody['kind']>('cylinder');
  const [anchors, setAnchors] = useState<Record<string, string>>({});
  const [radiusKind, setRadiusKind] = useState<RadiusKind>('expr');
  const [radiusExpr, setRadiusExpr] = useState('2');
  const [radiusPoint, setRadiusPoint] = useState('');
  const [radiusFace, setRadiusFace] = useState('');

  const pointOptions = useMemo(
    () => [{ value: '', label: '— точка —' }, ...scene.points.map((point) => ({ value: point.id, label: point.name }))],
    [scene.points],
  );
  const faceChoices = useMemo(() => {
    if (radiusKind !== 'face-incircle' && radiusKind !== 'face-circumcircle') return [];
    return faces
      .map((face) => ({ face, support: faceSupport(centreKindOf(radiusKind), face.positions) }))
      .filter((choice) => choice.support.supported);
  }, [faces, radiusKind]);

  const needed = BODY_ANCHORS[kind];
  const filled = needed.every((anchor) => (anchors[anchor.key] ?? '') !== '');
  const distinct = new Set(needed.map((anchor) => anchors[anchor.key])).size === needed.length;
  const parsedRadius = radiusKind === 'expr' ? tryParseExact(radiusExpr) : null;
  const radiusReady =
    radiusKind === 'expr'
      ? Boolean(parsedRadius?.ok && radSign(parsedRadius.value) > 0)
      : radiusKind === 'to-point'
        ? radiusPoint !== '' && radiusPoint !== anchors[needed[0].key]
        : radiusFace !== '';

  const radiusOf = (): BodyRadius | null => {
    if (radiusKind === 'expr') return { kind: 'expr', value: radiusExpr };
    if (radiusKind === 'to-point') {
      // Отсчёт всегда от собственной опорной точки тела: «радиус шара равен OA».
      const from = anchors[needed[0].key];
      return from && radiusPoint ? { kind: 'to-point', from, to: radiusPoint } : null;
    }
    const face = faceChoices.find((choice) => choice.face.ids.join('|') === radiusFace);
    return face ? { kind: radiusKind, refs: [...face.face.ids] } : null;
  };

  const add = () => {
    const radius = radiusOf();
    if (!radius || !filled || !distinct) return;
    const body: NewBody | null =
      kind === 'sphere'
        ? { kind: 'sphere', center: anchors.center, radius }
        : kind === 'cylinder'
          ? { kind: 'cylinder', base: anchors.base, top: anchors.top, radius }
          : { kind: 'cone', base: anchors.base, apex: anchors.apex, radius };
    if (body) dispatch({ type: 'add-body', body });
  };

  return (
    <>
      {bodies.length > 0 ? (
        <ul className="point-list">
          {bodies.map((resolved) => {
            const body = scene.bodies.find((item) => item.id === resolved.id);
            if (!body) return null;
            return (
              <li key={resolved.id} data-testid="body-row">
                <span className="point-list__def" data-testid="body-def">{describeBody(scene, body)}</span>
                <span className="point-list__error">{resolved.error ?? ''}</span>
                <IconButton
                  label="×"
                  variant="danger"
                  title={`Удалить ${bodyWord(body.kind)}`}
                  onClick={() => dispatch({ type: 'remove-body', id: resolved.id })}
                />
                <div className="point-list__edit circle-style">
                  <div className="segment-colors">
                    {SEGMENT_COLORS.map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        className={`segment-color${(body.color ?? 'default') === option.key ? ' is-active' : ''}`}
                        style={{ background: cssColor(segmentColor('drawn', option.key)) }}
                        onClick={() => dispatch({ type: 'set-body-color', id: resolved.id, color: option.key })}
                        title={option.label}
                        aria-label={`Цвет ${option.label} для ${bodyWord(body.kind)}`}
                        aria-pressed={(body.color ?? 'default') === option.key}
                      />
                    ))}
                  </div>
                  <Segmented
                    value={body.bold ? 'bold' : 'normal'}
                    onChange={(value) => {
                      if ((value === 'bold') !== Boolean(body.bold)) {
                        dispatch({ type: 'toggle-body-bold', id: resolved.id });
                      }
                    }}
                    options={[
                      { value: 'normal', label: 'Обычная' },
                      { value: 'bold', label: 'Жирная' },
                    ]}
                    ariaLabel={`Толщина линий: ${bodyWord(body.kind)}`}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="derived-form">
        <Field label="Новое тело">
          <Select
            value={kind}
            onChange={(next) => {
              setKind(next as SceneBody['kind']);
              setAnchors({});
            }}
            options={[
              { value: 'cylinder', label: 'цилиндр' },
              { value: 'cone', label: 'конус' },
              { value: 'sphere', label: 'шар' },
            ]}
            ariaLabel="Вид круглого тела"
          />
        </Field>

        {needed.map((anchor) => (
          <Field key={anchor.key} label={anchor.label}>
            <Select
              value={anchors[anchor.key] ?? ''}
              onChange={(value) => setAnchors((prev) => ({ ...prev, [anchor.key]: value }))}
              options={pointOptions}
              ariaLabel={anchor.label}
            />
          </Field>
        ))}

        <Field label="Радиус">
          <Select
            value={radiusKind}
            onChange={(value) => setRadiusKind(value as RadiusKind)}
            options={[
              { value: 'expr', label: 'числом или выражением' },
              { value: 'to-point', label: 'расстоянием до точки' },
              { value: 'face-incircle', label: 'вписанной окружностью грани' },
              { value: 'face-circumcircle', label: 'описанной окружностью грани' },
            ]}
            ariaLabel="Способ задания радиуса"
          />
        </Field>

        {radiusKind === 'expr' ? (
          <TextInput
            mono
            value={radiusExpr}
            invalid={!parsedRadius?.ok || radSign(parsedRadius.value) <= 0}
            onChange={setRadiusExpr}
            onEnter={add}
            ariaLabel="Радиус тела"
          />
        ) : radiusKind === 'to-point' ? (
          <Select
            value={radiusPoint}
            onChange={setRadiusPoint}
            options={pointOptions}
            ariaLabel="Точка на поверхности"
          />
        ) : (
          <Select
            value={radiusFace}
            onChange={setRadiusFace}
            options={[
              { value: '', label: '— выберите грань —' },
              ...faceChoices.map(({ face, support }) => ({
                value: face.ids.join('|'),
                label: `${face.ids.map((id) => pointName(scene, id)).join('')} — ${support.supported ? support.label : ''}`,
              })),
            ]}
            ariaLabel="Грань для радиуса"
          />
        )}

        {filled && !distinct ? (
          <p className="hint hint--tight">Опорные точки тела должны быть разными.</p>
        ) : null}
        {radiusKind === 'expr' && parsedRadius?.ok && radSign(parsedRadius.value) <= 0 ? (
          <p className="hint hint--tight">Радиус должен быть положительным.</p>
        ) : null}
        {radiusKind === 'to-point' && radiusPoint !== '' && radiusPoint === anchors[needed[0].key] ? (
          <p className="hint hint--tight">Точка радиуса не должна совпадать с его началом.</p>
        ) : null}

        <Button size="sm" disabled={!filled || !distinct || !radiusReady} onClick={add}>
          Построить тело
        </Button>
      </div>
    </>
  );
}

function DerivedPointForm({
  scene,
  faces,
  scale,
  dispatch,
}: {
  scene: Scene;
  faces: readonly FigureFace[];
  scale: MeasureScale;
  dispatch: (action: Action) => void;
}): ReactNode {
  const [kind, setKind] = useState<DerivedKind>('midpoint');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [faceKey, setFaceKey] = useState('');
  const [m, setM] = useState('1');
  const [n, setN] = useState('1');
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });

  const options = useMemo(
    () => [{ value: '', label: '— точка —' }, ...scene.points.map((p) => ({ value: p.id, label: p.name }))],
    [scene.points],
  );

  const coordsValid = (['x', 'y', 'z'] as const).every((axis) => tryParseExact(coords[axis]).ok);
  const faceChoices = useMemo(
    () => (isFaceKind(kind) ? faces.map((face) => ({ face, support: faceSupport(kind, face.positions) })) : []),
    [faces, kind],
  );
  const supportedFaces = faceChoices.filter((choice) => choice.support.supported);
  const selectedFace = supportedFaces.find((choice) => choice.face.ids.join('|') === faceKey);
  const mResult = kind === 'ratio' ? parseRatioPart(m) : null;
  const nResult = kind === 'ratio' ? parseRatioPart(n) : null;
  const bothZero = mResult?.ok && nResult?.ok && ratSign(mResult.value) === 0 && ratSign(nResult.value) === 0;
  const ratioError = mResult && !mResult.ok ? mResult.error : nResult && !nResult.ok ? nResult.error : bothZero ? 'Обе части отношения не могут быть нулём одновременно' : null;
  const endpointsValid = first !== '' && second !== '' && first !== second;
  const canAdd =
    kind === 'coords'
      ? coordsValid
      : isFaceKind(kind)
        ? selectedFace !== undefined
        : kind === 'ratio'
          ? endpointsValid && ratioError === null
          : endpointsValid;

  const add = () => {
    let def: PointDef;
    if (kind === 'coords') def = { kind: 'coords', x: coords.x, y: coords.y, z: coords.z };
    else if (kind === 'midpoint') def = { kind: 'midpoint', a: first, b: second };
    else if (kind === 'ratio') def = { kind: 'ratio', a: first, b: second, m, n };
    else if (!selectedFace) return;
    else if (kind === 'face-center') {
      const support = recognizeFaceCenter(selectedFace.face.positions);
      if (!support.supported) return;
      def = { kind: 'face-center', refs: [...selectedFace.face.ids], definition: support.definition };
    } else {
      def = { kind, refs: [...selectedFace.face.ids] };
    }
    dispatch({ type: 'add-derived-point', def });
    setFirst('');
    setSecond('');
    setFaceKey('');
    setCoords({ x: '0', y: '0', z: '0' });
  };

  return (
    <div className="derived-form">
      <Field label="Новая точка">
        <Select
          value={kind}
          onChange={(next) => {
            // A face that has a centre need not have an incircle, so the chosen face
            // does not carry over: leaving it would offer a face the new kind refuses.
            setKind(next);
            setFaceKey('');
          }}
          options={[
            { value: 'coords', label: 'по координатам' },
            { value: 'midpoint', label: 'середина отрезка' },
            { value: 'ratio', label: 'делит отрезок в отношении' },
            { value: 'face-center', label: 'центр грани' },
            { value: 'face-incenter', label: 'центр вписанной окружности грани' },
            { value: 'face-circumcenter', label: 'центр описанной окружности грани' },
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
              placeholder={measuredLabel(axis, scale)}
              ariaLabel={`Координата ${measuredLabel(axis, scale)} новой точки`}
            />
          ))}
        </div>
      ) : isFaceKind(kind) ? (
        <>
          <Select
            value={faceKey}
            onChange={setFaceKey}
            options={[
              { value: '', label: '— выберите грань —' },
              ...supportedFaces.map(({ face, support }) => ({
                value: face.ids.join('|'),
                label: `${face.ids.map((id) => scene.points.find((point) => point.id === id)?.name ?? '?').join('')} — ${support.supported ? support.label : ''}`,
              })),
            ]}
            ariaLabel="Грань для центра"
          />
          {faceChoices.filter((choice) => !choice.support.supported).map(({ face, support }) => (
            <p className="hint hint--tight" key={face.ids.join('|')}>
              {face.ids.map((id) => scene.points.find((point) => point.id === id)?.name ?? '?').join('')}: {support.supported ? '' : support.reason}
            </p>
          ))}
        </>
      ) : (
        <div className="derived-form__row">
          <Select value={first} onChange={setFirst} options={options} ariaLabel="Первая точка" />
          <Select value={second} onChange={setSecond} options={options} ariaLabel="Вторая точка" />
        </div>
      )}

      {kind === 'ratio' ? (
        <>
          <div className="derived-form__row derived-form__row--ratio">
            <span className="hint hint--tight">отношение от первой точки</span>
            <TextInput
              mono
              value={m}
              onChange={setM}
              width="3.2em"
              invalid={mResult ? !mResult.ok : false}
              ariaLabel="Первая часть отношения"
            />
            <span aria-hidden="true">:</span>
            <TextInput
              mono
              value={n}
              onChange={setN}
              width="3.2em"
              invalid={nResult ? !nResult.ok : false}
              ariaLabel="Вторая часть отношения"
            />
          </div>
          {ratioError ? <p className="hint hint--tight">{ratioError}</p> : null}
        </>
      ) : null}

      <Button size="sm" onClick={add} disabled={!canAdd}>
        Добавить точку
      </Button>
    </div>
  );
}
