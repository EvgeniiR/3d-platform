/** Центральная колонка: 3D-сцена с панелью управления видом и режимом работы. */

import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Viewport,
  type DragAxis,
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
  cues: readonly Cue[];
  selection: readonly string[];
  flags: ViewportFlags;
  refitToken: number;
  mode: InteractionMode;
  faceSnap: boolean;
  /** Какие точки можно двигать мышью и по какой поверхности каждая едет. */
  draggable: ReadonlyMap<string, DragConstraint>;
  /** Куда ведёт перенос свободной точки — выбирается кнопкой, без клавиатуры. */
  dragAxis: DragAxis;
  canUndo: boolean;
  canRedo: boolean;
  /** Первый конец начатого отрезка: от него тянется подсветка будущего отрезка. */
  segmentStart: string | null;
  /** Отрезок начат — можно задать второй конец координатами. */
  awaitingSegmentEnd: boolean;
  status: ReactNode;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string], at: [number, number, number]) => void;
  onPickFace: (ids: string[], hit: FacePickHit) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, at: [number, number, number]) => void;
  onDragEnd: () => void;
  /** Где окажется точка при щелчке по грани — для подсветки под курсором. */
  onPreviewFace: (ids: string[], hit: FacePickHit) => FacePreview | null;
  /** То же для отрезка: где и что появится при щелчке по нему. */
  onPreviewSegment: (ids: string[], at: [number, number, number]) => FacePreview | null;
  onModeChange: (mode: InteractionMode) => void;
  onDragAxisChange: (axis: DragAxis) => void;
  onUndo: () => void;
  onRedo: () => void;
  onFaceSnapChange: (value: boolean) => void;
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

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const viewport = new Viewport(host, {
      onPickPoint: (id) => latest.current.onPickPoint(id),
      onPickSegment: (ids, at) => latest.current.onPickSegment(ids, at),
      onPickFace: (ids, hit) => latest.current.onPickFace(ids, hit),
      onHoverPoint: (id) => setFocused(id),
      onDragStart: (id) => latest.current.onDragStart(id),
      onDragMove: (id, at) => latest.current.onDragMove(id, at),
      onDragEnd: () => latest.current.onDragEnd(),
      previewFace: (ids, hit) => latest.current.onPreviewFace(ids, hit),
      previewSegment: (ids, at) => latest.current.onPreviewSegment(ids, at),
    });
    viewportRef.current = viewport;
    return () => {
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
    viewportRef.current?.setFlags(props.flags);
  }, [props.flags]);

  useEffect(() => {
    viewportRef.current?.setPickOrder(PICK_ORDER[props.mode]);
    viewportRef.current?.setDragEnabled(props.mode === 'move');
    viewportRef.current?.setPreviewEnabled(props.mode === 'points' || props.mode === 'draw');
  }, [props.mode]);

  useEffect(() => {
    viewportRef.current?.setPreviewAnchor(props.segmentStart);
  }, [props.segmentStart]);

  useEffect(() => {
    viewportRef.current?.setDraggable(props.draggable);
  }, [props.draggable]);

  useEffect(() => {
    viewportRef.current?.setDragAxis(props.dragAxis);
  }, [props.dragAxis]);

  const setView = (view: StandardView) => viewportRef.current?.setStandardView(view);
  const focusedPoint = focused === null ? null : props.figure.points.find((point) => point.id === focused);

  return (
    <div className="scene-panel">
      <div className="scene-toolbar">
        <Segmented
          value={props.mode}
          onChange={props.onModeChange}
          options={[
            { value: 'select', label: 'Выбор объектов', title: 'Щелчок по вершине, ребру или грани заполняет условие задачи' },
            { value: 'points', label: 'Ставить точки', title: 'Щелчок по грани ставит на ней точку' },
            { value: 'draw', label: 'Строить отрезки', title: 'Щелчок по двум точкам проводит между ними отрезок' },
            {
              value: 'move',
              label: 'Двигать точки',
              title: 'Перетаскивайте точки мышью или пальцем',
            },
          ]}
        />

        <div className="scene-toolbar__history">
          <Button size="sm" onClick={props.onUndo} disabled={!props.canUndo} title="Отменить последнее изменение (Ctrl+Z)">
            ↶ Отменить
          </Button>
          <Button size="sm" onClick={props.onRedo} disabled={!props.canRedo} title="Вернуть отменённое (Ctrl+Shift+Z)">
            ↷ Вернуть
          </Button>
        </div>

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

      {props.mode === 'move' ? (
        <div className="scene-subtoolbar">
          <span className="scene-subtoolbar__label">Переносить точку</span>
          <Segmented
            value={props.dragAxis}
            onChange={props.onDragAxisChange}
            options={[
              { value: 'plane', label: 'по горизонтали', title: 'Точка ходит по плоскости, высота не меняется' },
              { value: 'vertical', label: 'вверх и вниз', title: 'Точка меняет только высоту' },
            ]}
          />
          <span className="hint hint--tight">то же делает Shift, пока он зажат</span>
        </div>
      ) : null}

      {props.awaitingSegmentEnd ? (
        <SegmentEndForm onSubmit={props.onFinishSegmentAt} onCancel={props.onCancelSegment} />
      ) : null}

      <div className="scene-footer">
        <div className="scene-status">{props.status}</div>
        <div className="scene-flags">
          {props.mode === 'select' ? null : (
            <Switch
              checked={props.faceSnap}
              onChange={props.onFaceSnapChange}
              label="привязка"
              title="Притягивать щелчок по грани к её вершинам, серединам рёбер, центру и сетке четвертей"
            />
          )}
          <Switch checked={props.flags.labels} onChange={(v) => props.onFlagChange('labels', v)} label="подписи" />
          <Switch
            checked={props.flags.coords}
            onChange={(v) => props.onFlagChange('coords', v)}
            label="координаты"
            title="Показывать координаты рядом с каждой точкой"
          />
          <Switch checked={props.flags.faces} onChange={(v) => props.onFlagChange('faces', v)} label="грани" />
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
