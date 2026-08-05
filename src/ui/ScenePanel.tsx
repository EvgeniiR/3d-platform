/** Центральная колонка: 3D-сцена с панелью управления видом и режимом работы. */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { surfaceMarks, surfaceSegments, type Unfolding, type Vec } from '../geometry/unfold';
import {
  Viewport,
  type DragAxis,
  type DragFreezeReason,
  type FacePickHit,
  type FacePreview,
  type PickKind,
  type RenderFigure,
  type StandardView,
  type ViewportFlags,
} from '../scene/viewport';
import { tryParseExact } from '../math/parse';
import type { DragConstraint } from '../model/drag';
import type { Cue } from '../solve/types';
import type { InteractionMode } from '../app/store';
import { Button, Segmented, Switch, TextInput } from './atoms';

export interface ScenePanelProps {
  figure: RenderFigure;
  /** Развёртка этой же фигуры — по ней считается складывание. */
  unfolding: Unfolding;
  cues: readonly Cue[];
  selection: readonly string[];
  selectedSegmentId: string | null;
  flags: ViewportFlags;
  refitToken: number;
  mode: InteractionMode;
  /** Временный выбор ссылки для условия не меняет основной режим построения. */
  referencePickActive?: boolean;
  /** Какие точки можно двигать мышью и по какой поверхности каждая едет. */
  draggable: ReadonlyMap<string, DragConstraint>;
  /** Куда ведёт перенос свободной точки — выбирается кнопкой, без клавиатуры. */
  dragAxis: DragAxis;
  /** Первый конец начатого отрезка: от него тянется подсветка будущего отрезка. */
  segmentStart: string | null;
  /** Отрезок начат — можно задать второй конец координатами. */
  awaitingSegmentEnd: boolean;
  status: ReactNode;
  /** Доступен ли расчёт невидимых линий для проверенной поверхности. */
  dashedAvailable: boolean;
  onPickPoint: (id: string) => void;
  onHoverPoint: (id: string | null) => void;
  onPickSegment: (ids: [string, string], at: [number, number, number]) => void;
  onPickFace: (ids: string[], hit: FacePickHit) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, at: [number, number, number]) => void;
  onDragEnd: () => void;
  /** Жест оборван: точка возвращается туда, где её взяли. */
  onDragCancel: () => void;
  /** Где окажется точка при щелчке по грани — для подсветки под курсором. */
  onPreviewFace: (ids: string[], hit: FacePickHit) => FacePreview | null;
  /** То же для отрезка: где и что появится при щелчке по нему. */
  onPreviewSegment: (ids: string[], at: [number, number, number]) => FacePreview | null;
  onDragAxisChange: (axis: DragAxis) => void;
  onFinishSegmentAt: (x: string, y: string, z: string) => void;
  onCancelSegment: () => void;
  onFlagChange: (key: keyof ViewportFlags, value: boolean) => void;
}

/**
 * Что вообще ловит щелчок в каждом режиме. Перечислено ровно то, на что режим
 * отвечает делом: иначе невидимый цилиндр ребра или вершина перехватывали щелчок,
 * предназначенный грани, и он молча пропадал.
 */
const PICK_ORDER: Record<InteractionMode, readonly PickKind[]> = {
  select: ['point', 'segment', 'face'],
  // Щелчок по вершине здесь и так разбирается привязкой грани — «уже есть точка A».
  // Отрезок идёт раньше грани: диагональ, лежащая на грани, важнее самой грани,
  // а отрезок внутри фигуры иначе не поймать вовсе.
  points: ['segment', 'face'],
  draw: ['point', 'segment', 'face'],
  move: ['point'],
};

export function ScenePanel(props: ScenePanelProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const lastRefit = useRef(-1);
  // Наведение живёт в самой панели: гонять его через общее состояние незачем,
  // а перерисовывать всю страницу на каждое движение мыши тем более.
  const [focused, setFocused] = useState<string | null>(null);
  // Замерший перенос — тоже состояние вида, а не работы: приходит покадрово.
  const [dragFreeze, setDragFreeze] = useState<DragFreezeReason | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const viewport = new Viewport(host, {
      onPickPoint: (id) => latest.current.onPickPoint(id),
      onPickSegment: (ids, at) => latest.current.onPickSegment(ids, at),
      onPickFace: (ids, hit) => latest.current.onPickFace(ids, hit),
      onHoverPoint: (id) => {
        setFocused(id);
        latest.current.onHoverPoint(id);
      },
      onDragStart: (id) => latest.current.onDragStart(id),
      onDragMove: (id, at) => latest.current.onDragMove(id, at),
      onDragEnd: () => latest.current.onDragEnd(),
      onDragCancel: () => latest.current.onDragCancel(),
      onDragStatus: (status) => setDragFreeze(status),
      previewFace: (ids, hit) => latest.current.onPreviewFace(ids, hit),
      previewSegment: (ids, at) => latest.current.onPreviewSegment(ids, at),
    });
    viewportRef.current = viewport;
    return () => {
      latest.current.onHoverPoint(null);
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

  useEffect(() => {
    const refit = lastRefit.current !== props.refitToken;
    lastRefit.current = props.refitToken;
    viewportRef.current?.setFigure(props.figure, { refit });
  }, [props.figure, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.setCues(props.cues);
  }, [props.cues]);

  const selectionKey = props.selection.join(',');
  useEffect(() => {
    viewportRef.current?.setSelection(selectionKey === '' ? [] : selectionKey.split(','));
  }, [selectionKey]);

  useEffect(() => {
    viewportRef.current?.setSelectedSegment(props.selectedSegmentId);
  }, [props.selectedSegmentId]);

  useEffect(() => {
    viewportRef.current?.setFlags(props.flags);
  }, [props.flags]);

  useEffect(() => {
    viewportRef.current?.setPickOrder(props.referencePickActive ? PICK_ORDER.select : PICK_ORDER[props.mode]);
    viewportRef.current?.setDragEnabled(!props.referencePickActive && props.mode === 'move');
    viewportRef.current?.setPreviewEnabled(!props.referencePickActive && (props.mode === 'points' || props.mode === 'draw'));
  }, [props.mode, props.referencePickActive]);

  useEffect(() => {
    viewportRef.current?.setPreviewAnchor(props.segmentStart);
  }, [props.segmentStart]);

  useEffect(() => {
    viewportRef.current?.setDraggable(props.draggable);
  }, [props.draggable]);

  useEffect(() => {
    viewportRef.current?.setDragAxis(props.dragAxis);
  }, [props.dragAxis]);

  /**
   * Степень раскрытия живёт здесь, а не в общем состоянии: это вид, а не работа,
   * и гонять шестьдесят кадров в секунду через редьюсер незачем.
   */
  const [foldT, setFoldT] = useState(0);
  const foldPlay = useRef(0);

  /** Что рисовать при складывании — то же самое, что показывает и плоская развёртка. */
  const foldSurface = useMemo(
    () => ({
      marks: surfaceMarks(
        props.unfolding,
        props.figure.points.map((point) => ({
          id: point.id,
          name: point.name,
          role: point.role,
          at: point.xyz as Vec,
        })),
      ),
      segments: surfaceSegments(
        props.unfolding,
        props.figure.segments
          .filter((segment) => segment.kind === 'drawn')
          .map((segment) => ({ id: segment.id, a: segment.a as Vec, b: segment.b as Vec })),
      ),
    }),
    [props.unfolding, props.figure],
  );

  useEffect(() => {
    viewportRef.current?.setFold(
      foldT > 0 ? { unfolding: props.unfolding, surface: foldSurface, t: foldT } : null,
    );
  }, [foldT, props.unfolding, foldSurface]);

  // Взялись за работу — фигура складывается сама. Иначе учитель у доски остаётся
  // с раскрытой фигурой, по которой ничего не ставится, и не знает почему.
  useEffect(() => {
    cancelAnimationFrame(foldPlay.current);
    setFoldT(0);
  }, [props.mode]);

  useEffect(() => () => cancelAnimationFrame(foldPlay.current), []);

  /** Плавный проигрыш до цели: за него и любят такие показы у доски. */
  const playFold = (to: number): void => {
    cancelAnimationFrame(foldPlay.current);
    const from = foldT;
    const started = performance.now();
    const duration = 1200 * Math.max(0.25, Math.abs(to - from));
    const step = (now: number) => {
      const share = Math.min(1, (now - started) / duration);
      // Сглаживание на обоих концах: движение начинается и заканчивается мягко.
      const eased = share < 0.5 ? 2 * share * share : 1 - (-2 * share + 2) ** 2 / 2;
      setFoldT(from + (to - from) * eased);
      if (share < 1) foldPlay.current = requestAnimationFrame(step);
    };
    foldPlay.current = requestAnimationFrame(step);
  };

  const setView = (view: StandardView) => viewportRef.current?.setStandardView(view);
  const focusedPoint = focused === null ? null : props.figure.points.find((point) => point.id === focused);

  return (
    <div className="scene-panel">
      <div className="scene-toolbar">
        <div className="scene-toolbar__views">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setView('iso')} title="Изометрия">
            изометрия
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setView('top')} title="Вид сверху, вдоль Oz">
            сверху
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setView('front')} title="Вид спереди, вдоль Oy">
            спереди
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setView('side')} title="Вид сбоку, вдоль Ox">
            сбоку
          </button>
        </div>
      </div>

      <div className="viewport" ref={hostRef}>
        {/* Координаты той точки, о которой сейчас идёт речь: под курсором, под пальцем
            или в переносе. В углу, чтобы не засорять сам чертёж. */}
        {focusedPoint ? (
          <div className="scene-readout" data-testid="point-readout">
            <span className="scene-readout__name">{focusedPoint.name}</span>
            <span className="scene-readout__coords">{focusedPoint.coords}</span>
          </div>
        ) : null}
      </div>

      {/*
        Полоса под сценой одна и та же во всех режимах: раньше она появлялась только
        в переносе, и при смене режима сцена меняла высоту, а фигура заметно прыгала.
        Складывание живёт здесь же — отдельной строки оно не заслуживает.
      */}
      <div className="scene-subtoolbar">
        {props.awaitingSegmentEnd ? (
          <SegmentEndForm onSubmit={props.onFinishSegmentAt} onCancel={props.onCancelSegment} />
        ) : (
          <>
            {props.unfolding.faces.length > 0 ? (
              <>
                <Button
                  size="sm"
                  variant={foldT > 0 ? 'primary' : 'default'}
                  onClick={() => playFold(foldT > 0.5 ? 0 : 1)}
                  title="Разложить фигуру на плоскость и собрать обратно"
                >
                  {foldT > 0.5 ? 'Сложить' : 'Разложить'}
                </Button>
                <input
                  type="range"
                  className="fold-range"
                  min={0}
                  max={100}
                  value={Math.round(foldT * 100)}
                  onChange={(event) => {
                    cancelAnimationFrame(foldPlay.current);
                    setFoldT(Number(event.target.value) / 100);
                  }}
                  aria-label="Степень раскрытия фигуры"
                />
              </>
            ) : null}

            {props.mode === 'move' ? (
              <>
                <span className="scene-subtoolbar__label">Переносить</span>
                <Segmented
                  value={props.dragAxis}
                  onChange={props.onDragAxisChange}
                  options={[
                    { value: 'plane', label: 'по горизонтали', title: 'Точка ходит по плоскости, высота не меняется' },
                    { value: 'vertical', label: 'вверх и вниз', title: 'Точка меняет только высоту' },
                  ]}
                />
              </>
            ) : null}
          </>
        )}
      </div>

      <div className="scene-footer">
        {/* Пока фигура раскрыта, строка состояния объясняет, почему щелчки не работают:
            иначе учитель у доски решит, что площадка сломалась. */}
        <div className="scene-status">
          {foldT > 0 ? (
            <span className="status status--action">
              Фигура разложена — точки не ставятся; любой режим работы сложит её обратно
            </span>
          ) : dragFreeze === 'discontinuous' ? (
            <span className="status status--warning" data-testid="drag-status">
              Перенос приостановлен: точка ушла бы скачком. Ведите медленнее или поверните сцену
            </span>
          ) : dragFreeze === 'grazing' ? (
            <span className="status status--warning" data-testid="drag-status">
              Под этим углом точку не поймать: луч скользит вдоль поверхности переноса — поверните
              сцену или смените направление переноса
            </span>
          ) : (
            props.status
          )}
        </div>
        <div className="scene-flags">
          <Switch checked={props.flags.labels} onChange={(v) => props.onFlagChange('labels', v)} label="подписи" />
          <Switch
            checked={props.flags.coords}
            onChange={(v) => props.onFlagChange('coords', v)}
            label="координаты"
            title="Показывать координаты рядом с каждой точкой"
          />
          <Switch
            checked={props.flags.dashed}
            onChange={(v) => props.onFlagChange('dashed', v)}
            label="пунктир"
            disabled={!props.dashedAvailable}
            title={
              props.dashedAvailable
                ? 'Невидимые рёбра и отрезки — штриховой линией, как на чертеже'
                : 'Пунктир доступен только для проверенной выпуклой фигуры'
            }
          />
          <Switch
            checked={props.flags.faces}
            onChange={(v) => props.onFlagChange('faces', v)}
            label="грани"
            title="Выключите грани, чтобы выбирать каркас насквозь: точки ставятся только на рёбра и отрезки"
          />
          <Switch checked={props.flags.axes} onChange={(v) => props.onFlagChange('axes', v)} label="оси" />
          <Switch checked={props.flags.grid} onChange={(v) => props.onFlagChange('grid', v)} label="сетка" />
        </div>
      </div>
    </div>
  );
}

/** Второй конец отрезка — точка в пространстве, которой ещё нет в сцене. */
function SegmentEndForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (x: string, y: string, z: string) => void;
  onCancel: () => void;
}): ReactNode {
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });
  const invalid = (['x', 'y', 'z'] as const).filter((axis) => !tryParseExact(coords[axis]).ok);

  const submit = () => {
    if (invalid.length > 0) return;
    onSubmit(coords.x, coords.y, coords.z);
    setCoords({ x: '0', y: '0', z: '0' });
  };

  return (
    <div className="segment-end">
      <span className="segment-end__label">…в точку с координатами</span>
      {(['x', 'y', 'z'] as const).map((axis) => (
        <TextInput
          key={axis}
          value={coords[axis]}
          onChange={(value) => setCoords((prev) => ({ ...prev, [axis]: value }))}
          onEnter={submit}
          ariaLabel={`Координата ${axis} второго конца отрезка`}
          mono
          width="70px"
          invalid={!tryParseExact(coords[axis]).ok}
        />
      ))}
      <Button size="sm" variant="primary" onClick={submit} disabled={invalid.length > 0}>
        провести
      </Button>
      {/* Отменить начатый отрезок можно и клавишей Esc, но на доске клавиатуры нет. */}
      <Button size="sm" variant="ghost" onClick={onCancel} title="Отменить начатый отрезок (Esc)">
        отменить
      </Button>
    </div>
  );
}
