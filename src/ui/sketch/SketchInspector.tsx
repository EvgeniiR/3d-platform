/**
 * Left column (“Construction”) for the “Sketch” page.
 *
 * Mirrors the shape of `FigurePanel`'s overview + object inspector — the same place the
 * platform already puts per-object properties and actions — but is its own component
 * rather than a branch inside `FigurePanel`. `FigurePanel` and its
 * `SceneObjectSelection`/`objectActions.ts` machinery belong to the exact model: task
 * slots, `StatementReference`, and every solver read through that one selection type. A
 * sketch object must never reach any of those (see `model/sketch.ts`'s doc comment), so
 * giving it a parallel, independent inspector keeps that boundary a structural fact
 * instead of a promise kept by convention inside one large switch.
 *
 * This file only chooses the route; each route is a component of its own in `inspector/`.
 */

import { type ReactNode, useEffect, useState } from 'react';
import { duplicateSketchObjects } from '../../model/sketch';
import type { SketchSelection } from '../../app/sketchSelection';
import { AngleInspector, angleTitle } from './inspector/AngleInspector';
import { AreaInspector, areaTitle } from './inspector/AreaInspector';
import { BlobInspector, blobTitle } from './inspector/BlobInspector';
import { CircleInspector, circleTitle } from './inspector/CircleInspector';
import { focusObjectRoute } from './inspector/focusObjectRoute';
import { GroupInspector, groupTitle } from './inspector/GroupInspector';
import { LabelInspector, labelTitle } from './inspector/LabelInspector';
import { LineInspector, lineTitle } from './inspector/LineInspector';
import { ObjectRoute } from './inspector/ObjectRoute';
import { PointInspector, pointTitle } from './inspector/PointInspector';
import { SketchObjectPicker } from './inspector/SketchObjectPicker';
import { SketchOverview } from './inspector/SketchOverview';
import { SketchPresetPicker } from './inspector/SketchPresetPicker';
import { StrokeInspector, strokeTitle } from './inspector/StrokeInspector';
import type { ObjectRouteProps, SketchInspectorProps } from './inspector/types';
import './sketch.css';

export type { SketchInspectorProps } from './inspector/types';

export function SketchInspector(props: SketchInspectorProps): ReactNode {
  const { sketch, selection, onSelect, dispatch } = props;
  const activeSelections = props.selections ?? (selection ? [selection] : []);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [objectsOpen, setObjectsOpen] = useState(false);

  // Picking an object on the canvas (still reachable while the picker is open) should
  // land on that object's own route next time the sidebar has a chance to render it, not
  // reopen a stale picker the moment the selection is cleared again.
  useEffect(() => {
    if (activeSelections.length > 0) setPresetsOpen(false);
  }, [activeSelections.length]);

  const overview = (
    <SketchOverview
      {...props}
      onOpenPresets={() => setPresetsOpen(true)}
      onOpenObjects={() => {
        dispatch({ type: 'set-mode', mode: 'select' });
        setObjectsOpen(true);
      }}
    />
  );

  if (objectsOpen) {
    return (
      <SketchObjectPicker
        sketch={sketch}
        selections={activeSelections}
        onSelectionsChange={(next) => {
          if (props.onSelectionsChange) props.onSelectionsChange(next);
          else onSelect(next[0] ?? null);
        }}
        onClose={() => {
          const single = activeSelections.length === 1 ? activeSelections[0] : null;
          setObjectsOpen(false);
          if (!single) {
            props.onObjectPickerDone?.();
            return;
          }
          focusObjectRoute(single);
        }}
      />
    );
  }

  if (!selection) {
    if (presetsOpen) {
      return <SketchPresetPicker sketch={sketch} dispatch={dispatch} onClose={() => setPresetsOpen(false)} />;
    }
    return overview;
  }

  const selectCopies = (refs: readonly SketchSelection[]): void => {
    const prediction = duplicateSketchObjects(sketch, refs);
    dispatch({ type: 'duplicate-sketch-objects', refs });
    if (props.onSelectionsChange) props.onSelectionsChange(prediction.refs);
    else onSelect(prediction.refs[0] ?? null);
  };
  const back = (): void => onSelect(null);

  // One shared frame for every route, so moving between objects of different kinds keeps
  // the heading mounted instead of re-focusing it.
  if (activeSelections.length > 1) {
    return (
      <ObjectRoute route="group" title={groupTitle(activeSelections)} onBack={back}>
        <GroupInspector
          sketch={sketch}
          selections={activeSelections}
          dispatch={dispatch}
          onSelect={onSelect}
          onSelectionsChange={props.onSelectionsChange}
          onDuplicate={() => selectCopies(activeSelections)}
        />
      </ObjectRoute>
    );
  }

  const common: ObjectRouteProps = { sketch, dispatch, onSelect, onDuplicate: () => selectCopies([selection]) };

  switch (selection.kind) {
    case 'point': {
      const point = sketch.points.find((p) => p.id === selection.id);
      if (!point) return overview;
      return (
        <ObjectRoute route="point" title={pointTitle(point)} onBack={back}>
          <PointInspector {...common} point={point} />
        </ObjectRoute>
      );
    }
    case 'line': {
      const line = sketch.lines.find((l) => l.id === selection.id);
      if (!line) return overview;
      return (
        <ObjectRoute route="line" title={lineTitle(sketch, line)} onBack={back}>
          <LineInspector {...common} line={line} onStartRelationPick={props.onStartRelationPick} />
        </ObjectRoute>
      );
    }
    case 'blob': {
      const blob = sketch.blobs.find((b) => b.id === selection.id);
      if (!blob) return overview;
      return (
        <ObjectRoute route="blob" title={blobTitle(blob)} onBack={back} focusOnMount={false}>
          <BlobInspector {...common} blob={blob} />
        </ObjectRoute>
      );
    }
    case 'stroke': {
      const stroke = sketch.strokes.find((s) => s.id === selection.id);
      if (!stroke) return overview;
      return (
        <ObjectRoute route="stroke" title={strokeTitle()} onBack={back}>
          <StrokeInspector {...common} stroke={stroke} />
        </ObjectRoute>
      );
    }
    case 'circle': {
      const circle = sketch.circles.find((c) => c.id === selection.id);
      if (!circle) return overview;
      return (
        <ObjectRoute route="circle" title={circleTitle(circle)} onBack={back}>
          <CircleInspector {...common} circle={circle} />
        </ObjectRoute>
      );
    }
    case 'angle': {
      const angle = sketch.angles.find((a) => a.id === selection.id);
      if (!angle) return overview;
      return (
        <ObjectRoute route="angle" title={angleTitle(sketch, angle)} onBack={back}>
          <AngleInspector {...common} angle={angle} />
        </ObjectRoute>
      );
    }
    case 'area': {
      const area = sketch.areas.find((candidate) => candidate.id === selection.id);
      if (!area) return overview;
      return (
        <ObjectRoute route="area" title={areaTitle()} onBack={back}>
          <AreaInspector {...common} area={area} />
        </ObjectRoute>
      );
    }
    case 'label': {
      const label = sketch.labels.find((l) => l.id === selection.id);
      if (!label) return overview;
      return (
        <ObjectRoute route="label" title={labelTitle()} onBack={back} focusOnMount={false}>
          <LabelInspector {...common} label={label} />
        </ObjectRoute>
      );
    }
  }
}
