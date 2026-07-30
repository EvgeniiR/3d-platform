/** Центральная колонка: 3D-сцена с панелью управления видом и режимом работы. */

import { type ReactNode, useEffect, useRef } from 'react';
import { Viewport, type RenderFigure, type StandardView, type ViewportFlags } from '../scene/viewport';
import type { Cue } from '../solve/types';
import type { InteractionMode } from '../app/store';
import { Segmented, Switch } from './atoms';

export interface ScenePanelProps {
  figure: RenderFigure;
  cues: readonly Cue[];
  selection: readonly string[];
  flags: ViewportFlags;
  refitToken: number;
  mode: InteractionMode;
  status: ReactNode;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string]) => void;
  onPickFace: (ids: string[]) => void;
  onModeChange: (mode: InteractionMode) => void;
  onFlagChange: (key: keyof ViewportFlags, value: boolean) => void;
}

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
      onPickFace: (ids) => latest.current.onPickFace(ids),
      onHoverPoint: () => undefined,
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

  const setView = (view: StandardView) => viewportRef.current?.setStandardView(view);

  return (
    <div className="scene-panel">
      <div className="scene-toolbar">
        <Segmented
          value={props.mode}
          onChange={props.onModeChange}
          options={[
            { value: 'select', label: 'Выбор объектов', title: 'Щелчок по вершине, ребру или грани заполняет условие задачи' },
            { value: 'draw', label: 'Строить отрезки', title: 'Щелчок по двум вершинам проводит между ними отрезок' },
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

      <div className="scene-footer">
        <div className="scene-status">{props.status}</div>
        <div className="scene-flags">
          <Switch checked={props.flags.labels} onChange={(v) => props.onFlagChange('labels', v)} label="подписи" />
          <Switch checked={props.flags.faces} onChange={(v) => props.onFlagChange('faces', v)} label="грани" />
          <Switch checked={props.flags.axes} onChange={(v) => props.onFlagChange('axes', v)} label="оси" />
          <Switch checked={props.flags.grid} onChange={(v) => props.onFlagChange('grid', v)} label="сетка" />
        </div>
      </div>
    </div>
  );
}
