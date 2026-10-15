/**
 * The layers the “Sketch” page draws over its artwork: the squared paper, the handles of a
 * selected circle or cloud, and the live previews of a gesture and of a placement. All of them
 * are functions of the state they are given; none reads the DOM.
 */

import type { ReactNode } from 'react';
import type { SketchPoint } from '../../model/types';
import type { ViewBox } from '../flatFrame';
import { SKETCH_UNIT as UNIT } from './SketchArtwork';
import { cloudPath, smoothClosedPathD } from './sketchCloud';
import type { gridLines } from './sketchGrid';
import type { SketchSnapResult } from './sketchSnap';
import { smoothOpenPathD } from './sketchStroke';
import type { BlobHandles, CircleHandles } from './sketchTransform';
import { toSvg, type Pt2 } from './sketchView';

/** Line ends in the sketch's coordinates: what a drawn line is, minus its identity. */
type Ends = { id: string; a: SketchPoint; b: SketchPoint };

export function SketchGridLayer({ span, step, lines }: { span: ViewBox; step: number; lines: ReturnType<typeof gridLines> }): ReactNode {
  return (
    <g
      className="sketch-grid"
      data-testid="sketch-grid"
      data-step={step}
      // Paper, not drawing: the grid does not take part in the “fit” measurement (`inkOf` in `flatFrame.ts`).
      data-ink="none"
      aria-hidden="true"
    >
      {lines.verticals.map((line) => (
        <line
          key={`v${line.at}`}
          className={line.major ? 'sketch-grid-line sketch-grid-line--major' : 'sketch-grid-line'}
          x1={line.at}
          y1={span.y}
          x2={line.at}
          y2={span.y + span.h}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {lines.horizontals.map((line) => (
        <line
          key={`h${line.at}`}
          className={line.major ? 'sketch-grid-line sketch-grid-line--major' : 'sketch-grid-line'}
          x1={span.x}
          y1={line.at}
          x2={span.x + span.w}
          y2={line.at}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </g>
  );
}

interface HandleSizes {
  half: number;
  radius: number;
}

export function SketchCircleHandles({ handles, sizes }: { handles: CircleHandles; sizes: HandleSizes }): ReactNode {
  const stemFrom = toSvg(handles.y);
  const stemTo = toSvg(handles.rotate);
  const rotate = toSvg(handles.rotate);
  return (
    <g className="sketch-transform" data-testid="sketch-circle-handles">
      <line
        className="sketch-transform__stem"
        x1={stemFrom[0]}
        y1={stemFrom[1]}
        x2={stemTo[0]}
        y2={stemTo[1]}
        vectorEffect="non-scaling-stroke"
      />
      {[handles.x, handles.y].map((point, index) => (
        <rect
          key={index}
          className="sketch-transform__handle"
          x={toSvg(point)[0] - sizes.half}
          y={toSvg(point)[1] - sizes.half}
          width={sizes.half * 2}
          height={sizes.half * 2}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <circle
        className="sketch-transform__handle sketch-transform__handle--rotate"
        cx={rotate[0]}
        cy={rotate[1]}
        r={sizes.radius}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

export function SketchBlobHandles({ handles, sizes }: { handles: BlobHandles; sizes: HandleSizes }): ReactNode {
  const top = toSvg(handles.top);
  const rotate = toSvg(handles.rotate);
  const resize = toSvg(handles.resize);
  return (
    <g className="sketch-transform" data-testid="sketch-blob-handles">
      <polygon
        className="sketch-transform__box"
        points={handles.corners.map((point) => toSvg(point).join(',')).join(' ')}
        vectorEffect="non-scaling-stroke"
      />
      <line className="sketch-transform__stem" x1={top[0]} y1={top[1]} x2={rotate[0]} y2={rotate[1]} vectorEffect="non-scaling-stroke" />
      <rect
        className="sketch-transform__handle"
        x={resize[0] - sizes.half}
        y={resize[1] - sizes.half}
        width={sizes.half * 2}
        height={sizes.half * 2}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        className="sketch-transform__handle sketch-transform__handle--rotate"
        cx={rotate[0]}
        cy={rotate[1]}
        r={sizes.radius}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

export interface SketchPreviewLayerProps {
  marquee: { start: Pt2; end: Pt2 } | null;
  stroke: Pt2[] | null;
  circle: { cx: number; cy: number; rx: number; ry: number } | null;
  blob: { start: Pt2; end: Pt2 } | null;
  /** The placement the pointer would make, with the guides that explain it. */
  snap: SketchSnapResult | null;
  /** The first point of the line in progress, when the draw tool has one. */
  lineStart: SketchPoint | undefined;
  /** Lines named by the snap's guides (a continuation, a parallel, a crossing), highlighted apart from the rest. */
  guideLines: readonly Ends[];
  /** The points picked so far by the angle-mark tool, vertex first. */
  anglePicks: readonly SketchPoint[];
  /** The points an alignment guide comes from. */
  alignSources: readonly SketchPoint[];
}

export function SketchPreviewLayer({
  marquee,
  stroke,
  circle,
  blob,
  snap,
  lineStart,
  guideLines,
  anglePicks,
  alignSources,
}: SketchPreviewLayerProps): ReactNode {
  const guides = snap?.guides ?? [];
  const previewPoint = snap?.point;
  return (
    <>
      {marquee ? (
        <rect
          className="sketch-marquee"
          data-testid="sketch-marquee"
          x={Math.min(marquee.start[0], marquee.end[0])}
          y={Math.min(-marquee.start[1], -marquee.end[1])}
          width={Math.abs(marquee.end[0] - marquee.start[0])}
          height={Math.abs(marquee.end[1] - marquee.start[1])}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {stroke && stroke.length > 1 ? (
        <path
          className="sketch-stroke sketch-stroke--preview"
          data-testid="sketch-stroke-preview"
          d={smoothOpenPathD(stroke.map(toSvg))}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {circle ? (
        <ellipse
          className="sketch-circle sketch-circle--preview"
          data-testid="sketch-circle-preview"
          cx={toSvg([circle.cx, circle.cy])[0]}
          cy={toSvg([circle.cx, circle.cy])[1]}
          rx={circle.rx}
          ry={circle.ry}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {blob ? (
        <path
          className="sketch-blob sketch-blob--preview"
          data-testid="sketch-blob-preview"
          d={smoothClosedPathD(cloudPath(blob.start, blob.end).map(toSvg))}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {/* What will be built is visible before the tap, not after: the rubber-band line follows
          the pointer from the started point, and the direction lock shows where exactly it will
          settle and what is responsible for that — the guide, and on a continuation or a
          parallel the source line itself too, highlighted apart from the rest; on an alignment
          the source point, by the same device. */}
      {guideLines.map((line) => (
        <line
          key={line.id}
          className="sketch-guide-source"
          data-testid="sketch-guide-source"
          x1={toSvg([line.a.x, line.a.y])[0]}
          y1={toSvg([line.a.x, line.a.y])[1]}
          x2={toSvg([line.b.x, line.b.y])[0]}
          y2={toSvg([line.b.x, line.b.y])[1]}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {/* The angle-mark tool collects three points in a row, and without a mark on those already
          chosen the teacher on the third click does not remember which one was the vertex. */}
      {anglePicks.map((point, index) => (
        <circle
          key={point.id}
          className={`sketch-angle-pick${index === 0 ? ' sketch-angle-pick--vertex' : ''}`}
          data-testid="sketch-angle-pick"
          cx={toSvg([point.x, point.y])[0]}
          cy={toSvg([point.x, point.y])[1]}
          r={UNIT * (index === 0 ? 0.8 : 0.62)}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {alignSources.map((point) => (
        <circle
          key={point.id}
          className="sketch-align-source"
          data-testid="sketch-align-source"
          cx={toSvg([point.x, point.y])[0]}
          cy={toSvg([point.x, point.y])[1]}
          r={UNIT * 0.7}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {guides.map((guide, index) => (
        <line
          key={index}
          className="sketch-guide"
          data-testid="sketch-guide"
          x1={toSvg([guide.from[0], guide.from[1]])[0]}
          y1={toSvg([guide.from[0], guide.from[1]])[1]}
          x2={toSvg([guide.to[0], guide.to[1]])[0]}
          y2={toSvg([guide.to[0], guide.to[1]])[1]}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {lineStart && previewPoint ? (
        <line
          className="sketch-draw-preview"
          data-testid="sketch-draw-preview"
          x1={toSvg([lineStart.x, lineStart.y])[0]}
          y1={toSvg([lineStart.x, lineStart.y])[1]}
          x2={toSvg([previewPoint[0], previewPoint[1]])[0]}
          y2={toSvg([previewPoint[0], previewPoint[1]])[1]}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}

      {snap && previewPoint ? (
        <circle
          className={`sketch-snap-marker sketch-snap-marker--${snap.kind}`}
          data-testid="sketch-snap-marker"
          data-snap-kind={snap.kind}
          cx={toSvg([previewPoint[0], previewPoint[1]])[0]}
          cy={toSvg([previewPoint[0], previewPoint[1]])[1]}
          r={snap.kind === 'point' ? UNIT * 0.42 : UNIT * 0.3}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </>
  );
}
