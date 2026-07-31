/** Центральная колонка: 3D-сцена с панелью управления видом и режимом работы. */

import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Viewport,
  type FacePickHit,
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
  /** Отрезок начат — можно задать второй конец координатами. */
  awaitingSegmentEnd: boolean;
  status: ReactNode;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string]) => void;
  onPickFace: (ids: string[], hit: FacePickHit) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, at: [number, number, number]) => void;
  onDragEnd: () => void;
  onModeChange: (mode: InteractionMode) => void;
  onFaceSnapChange: (value: boolean) => void;
  onFinishSegmentAt: (x: string, y: string, z: string) => void;
  onFlagChange: (key: keyof ViewportFlags, value: boolean) => void;
}

/** В режимах постановки точек грань должна выигрывать у невидимых цилиндров рёбер. */
const PICK_ORDER: Record<InteractionMode, readonly PickKind[]> = {
  select: ['point', 'segment', 'face'],
  points: ['point', 'face', 'segment'],
  draw: ['point', 'face', 'segment'],
  move: ['point', 'face', 'segment'],
};

export function ScenePanel(props: ScenePanelProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const lastRefit = useRef(-1);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const viewport = new Viewport(host, {
      onPickPoint: (id) => latest.current.onPickPoint(id),
      onPickSegment: (ids) => latest.current.onPickSegment(ids),
      onPickFace: (ids, hit) => latest.current.onPickFace(ids, hit),
      onHoverPoint: () => undefined,
      onDragStart: (id) => latest.current.onDragStart(id),
      onDragMove: (id, at) => latest.current.onDragMove(id, at),
      onDragEnd: () => latest.current.onDragEnd(),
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
  }, [props.mode]);

  useEffect(() => {
    viewportRef.current?.setDraggable(props.draggable);
  }, [props.draggable]);

  const setView = (view: StandardView) => viewportRef.current?.setStandardView(view);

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
              title: 'Перетаскивайте точки мышью; с зажатым Shift свободная точка идёт вверх и вниз',
            },
          ]}
        />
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

      <div className="viewport" ref={hostRef} />

      {props.awaitingSegmentEnd ? <SegmentEndForm onSubmit={props.onFinishSegmentAt} /> : null}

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
          <Switch checked={props.flags.faces} onChange={(v) => props.onFlagChange('faces', v)} label="грани" />
          <Switch checked={props.flags.axes} onChange={(v) => props.onFlagChange('axes', v)} label="оси" />
          <Switch checked={props.flags.grid} onChange={(v) => props.onFlagChange('grid', v)} label="сетка" />
        </div>
      </div>
    </div>
  );
}

/** Второй конец отрезка — точка в пространстве, которой ещё нет в сцене. */
function SegmentEndForm({ onSubmit }: { onSubmit: (x: string, y: string, z: string) => void }): ReactNode {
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
    </div>
  );
}
