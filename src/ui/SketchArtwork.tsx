/**
 * The pure drawing of a `Sketch`: blobs, lines with their tick marks, points, and labels
 * — the same warm "pencil" markup for every place that shows a sketch, whether that
 * place lets a teacher click on it or not.
 *
 * Pulled out of `SketchPanel.tsx` so the preset picker's preview (`SketchPresetPicker.tsx`)
 * draws a candidate sketch with the exact rules the real page uses instead of a second,
 * drifting copy — same classes, same tick and chevron geometry, same stacking order. The
 * interactive page adds pointer handling, hover, pan/zoom and drag previews around this;
 * none of that belongs here, and this component takes no pointer props at all.
 */

import { type ReactNode, useId, useMemo } from 'react';
import type { SketchSelection } from '../app/sketchSelection';
import { displayName } from '../math/format';
import type { Sketch } from '../model/types';
import { angleMark } from './sketchAngle';
import { smoothClosedPathD } from './sketchCloud';
import { smoothOpenPathD } from './sketchStroke';
import {
  lineCaptionAnchor,
  lineDisplayEnds,
  sketchBlobLabelAnchor,
  sketchDisplayBounds,
  sketchPlacedTextAnchor,
  sketchVisibleLineSegments,
  SKETCH_UNIT,
} from './sketchGeometry';

export { SKETCH_UNIT } from './sketchGeometry';

type Pt2 = [number, number];

/**
 * Ореол подписи, в координатах чертежа — обязательно инлайновое число, а не CSS:
 * `stroke-width` в стилях SVG-текста читается в пользовательских единицах чертежа, и
 * фиксированное «3px» там означало бы три единицы чертежа — во много раз больше подписи.
 */
export const SKETCH_HALO = SKETCH_UNIT * 0.16;

export function toSketchSvg([x, y]: Pt2): Pt2 {
  return [x, -y];
}

function sameSelection(selections: readonly SketchSelection[], kind: SketchSelection['kind'], id: string): boolean {
  return selections.some((selection) => selection.kind === kind && selection.id === id);
}

/**
 * The two state classes every drawn object carries: selected (a workspace state) and
 * accented (a property of the document — `SketchAccent` in `model/types.ts`). They are
 * independent, and both are plain modifier classes on the object's own class, so the warm
 * pencil palette stays in `styles.css` and nothing here reaches for a colour by value.
 */
function marks(base: string, selected: boolean, accent: boolean | undefined): string {
  return `${base}${selected ? ' is-selected' : ''}${accent ? ' is-accent' : ''}`;
}

/**
 * Короткие перпендикулярные засечки равенства у середины отрезка — 0..3 штуки.
 *
 * `centerT` (0..1 along `a`→`b`, default the true midpoint) exists for the rare segment
 * that carries both an equal-length tick and a parallel chevron at once (`square-trapezoid`'s
 * `KL`, marked equal to the square's other sides *and* parallel to `AD`): both groups
 * default to the same midpoint, and a chevron's stroke fully overlaps a tick's, silently
 * erasing whichever one draws on top even though the data model still carries both. The
 * caller nudges the two groups apart along the segment instead of layering them.
 */
function equalTicks(a: Pt2, b: Pt2, count: number, centerT = 0.5): [Pt2, Pt2][] {
  if (count === 0) return [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const mid: Pt2 = [a[0] + dx * centerT, a[1] + dy * centerT];
  const spacing = SKETCH_UNIT * 0.32;
  const half = SKETCH_UNIT * 0.26;
  const ticks: [Pt2, Pt2][] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = (i - (count - 1) / 2) * spacing;
    const cx = mid[0] + ux * offset;
    const cy = mid[1] + uy * offset;
    ticks.push([[cx - px * half, cy - py * half], [cx + px * half, cy + py * half]]);
  }
  return ticks;
}

/** Стрелки-«галочки» параллельности вдоль отрезка у его середины — 0..2 штуки. `centerT` — see `equalTicks`. */
function parallelChevrons(a: Pt2, b: Pt2, count: number, centerT = 0.5): Pt2[][] {
  if (count === 0) return [];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const mid: Pt2 = [a[0] + dx * centerT, a[1] + dy * centerT];
  const spacing = SKETCH_UNIT * 0.34;
  const wing = SKETCH_UNIT * 0.22;
  const chevrons: Pt2[][] = [];
  for (let i = 0; i < count; i += 1) {
    const offset = (i - (count - 1) / 2) * spacing;
    const tip: Pt2 = [mid[0] + ux * (offset + wing * 0.6), mid[1] + uy * (offset + wing * 0.6)];
    const back: Pt2 = [mid[0] + ux * (offset - wing * 0.6), mid[1] + uy * (offset - wing * 0.6)];
    chevrons.push([
      [back[0] + px * wing, back[1] + py * wing],
      tip,
      [back[0] - px * wing, back[1] - py * wing],
    ]);
  }
  return chevrons;
}

function perpendicularGlyph(a: Pt2, b: Pt2, at: 'a' | 'b'): Pt2[] {
  const foot = at === 'a' ? a : b;
  const toward = at === 'a' ? b : a;
  const dx = toward[0] - foot[0];
  const dy = toward[1] - foot[1];
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const px = -uy;
  const py = ux;
  const size = SKETCH_UNIT * 0.58;
  return [
    [foot[0] + ux * size, foot[1] + uy * size],
    [foot[0] + ux * size + px * size, foot[1] + uy * size + py * size],
    [foot[0] + px * size, foot[1] + py * size],
  ];
}

export interface SketchArtworkProps {
  sketch: Sketch;
  /** Highlights the selected object — omitted (or `null`) for a read-only preview. */
  selection?: SketchSelection | null;
  /** Every member of a board/marquee selection. Takes precedence over `selection`. */
  selections?: readonly SketchSelection[];
  /** Plane clouds chosen in the active canvas relation workflow. */
  relationBlobIds?: readonly string[];
}

/**
 * The layers of a sketch, bottom to top: plane clouds, circles, freehand strokes, lines
 * with their marks and captions, angle marks, points, labels — so a point or a label never
 * ends up hidden under a cloud, and the marks that explain a corner always draw over the
 * lines forming it.
 *
 * A line may explicitly name plane clouds it passes behind. In that case two complementary
 * SVG masks split the very same stroke: outside the cloud it remains solid, inside it is
 * dashed. Mere overlap never creates depth — a line lying in the plane must stay solid —
 * so the relation is authored in the inspector and stored on the line.
 */
export function SketchArtwork({ sketch, selection = null, selections, relationBlobIds = [] }: SketchArtworkProps): ReactNode {
  const activeSelections = selections ?? (selection ? [selection] : []);
  const idPrefix = useId().replace(/:/g, '');
  const byId = useMemo(() => new Map(sketch.points.map((point) => [point.id, point])), [sketch.points]);
  const blobById = useMemo(() => new Map(sketch.blobs.map((blob) => [blob.id, blob])), [sketch.blobs]);

  // Every drawn line, in the same SVG coordinates as a blob's own outline — the label
  // avoidance rule (`blobLabelAnchor`'s doc comment) checks against all of them, not just
  // the ones a preset happens to draw inside a particular cloud: the model has no notion
  // of "this segment belongs to that plane," and a label must clear whatever it would
  // otherwise sit on regardless of which plane a teacher meant it for.
  const lineSegments = useMemo(
    () => sketchVisibleLineSegments(sketch),
    [sketch.lines, sketch.points],
  );

  /**
   * Lines that pass behind the same set of planes share the same pair of masks. Plane
   * paths are defined once and referenced with `<use>` from those masks, so a dense
   * construction does not duplicate every cloud for every line. Numeric indices keep
   * document-authored ids out of SVG fragment URLs, and the mask rectangle follows the
   * actual drawing instead of silently clipping sketches outside a fixed ±10000 box.
   */
  const maskData = useMemo(() => {
    const blobIndex = new Map(sketch.blobs.map((blob, index) => [blob.id, index]));
    const groups: { planes: number[] }[] = [];
    const groupByKey = new Map<string, number>();
    const lineGroups = sketch.lines.map((line): number | null => {
      if (line.dashed) return null;
      const planes = [...new Set((line.occludedBy ?? []).flatMap((blobId) => {
        const index = blobIndex.get(blobId);
        return index === undefined ? [] : [index];
      }))].sort((one, two) => one - two);
      if (planes.length === 0) return null;
      const key = planes.join(',');
      const existing = groupByKey.get(key);
      if (existing !== undefined) return existing;
      const index = groups.length;
      groups.push({ planes });
      groupByKey.set(key, index);
      return index;
    });
    const bounds = sketchDisplayBounds(sketch) ?? { minX: -10, minY: -10, maxX: 10, maxY: 10 };
    const padding = SKETCH_UNIT * 4;
    return {
      groups,
      lineGroups,
      bounds: {
        x: bounds.minX - padding,
        y: -bounds.maxY - padding,
        width: Math.max(1, bounds.maxX - bounds.minX + padding * 2),
        height: Math.max(1, bounds.maxY - bounds.minY + padding * 2),
      },
    };
  }, [sketch]);

  return (
    <>
      <defs>
        <marker
          id={`${idPrefix}-arrow`}
          markerWidth={SKETCH_UNIT * 0.9}
          markerHeight={SKETCH_UNIT * 0.9}
          refX={SKETCH_UNIT * 0.72}
          refY={SKETCH_UNIT * 0.45}
          orient="auto"
          markerUnits="userSpaceOnUse"
          viewBox={`0 0 ${SKETCH_UNIT * 0.9} ${SKETCH_UNIT * 0.9}`}
        >
          <path
            d={`M 0 0 L ${SKETCH_UNIT * 0.9} ${SKETCH_UNIT * 0.45} L 0 ${SKETCH_UNIT * 0.9}`}
            fill="none"
            stroke="context-stroke"
            strokeWidth={SKETCH_UNIT * 0.16}
            strokeLinejoin="round"
          />
        </marker>
        {(['plain', 'accent'] as const).map((tone) => (
          <pattern
            key={tone}
            id={`${idPrefix}-area-hatch-${tone}`}
            patternUnits="userSpaceOnUse"
            width={SKETCH_UNIT * 0.75}
            height={SKETCH_UNIT * 0.75}
            patternTransform="rotate(35)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2={SKETCH_UNIT * 0.75}
              className={`sketch-area__hatch-line${tone === 'accent' ? ' is-accent' : ''}`}
              vectorEffect="non-scaling-stroke"
            />
          </pattern>
        ))}
        {sketch.blobs.map((blob, index) => (
          <path
            key={blob.id}
            id={`${idPrefix}-plane-${index}`}
            d={smoothClosedPathD(blob.path.map(toSketchSvg))}
          />
        ))}
        {maskData.groups.map((group, groupIndex) => (
          <g key={groupIndex}>
            <mask
              id={`${idPrefix}-mask-${groupIndex}-inside`}
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              {...maskData.bounds}
            >
              <rect {...maskData.bounds} fill="black" />
              {group.planes.map((planeIndex) => (
                <use
                  key={planeIndex}
                  href={`#${idPrefix}-plane-${planeIndex}`}
                  fill="white"
                  stroke="white"
                  strokeWidth={SKETCH_UNIT * 0.15}
                />
              ))}
            </mask>
            <mask
              id={`${idPrefix}-mask-${groupIndex}-outside`}
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              {...maskData.bounds}
            >
              <rect {...maskData.bounds} fill="white" />
              {group.planes.map((planeIndex) => (
                <use
                  key={planeIndex}
                  href={`#${idPrefix}-plane-${planeIndex}`}
                  fill="black"
                  stroke="black"
                  strokeWidth={SKETCH_UNIT * 0.15}
                />
              ))}
            </mask>
          </g>
        ))}
      </defs>
      <g>
        {sketch.blobs.map((blob) => {
          const svgPath = blob.path.map(toSketchSvg);
          const centre = toSketchSvg(sketchPlacedTextAnchor(
            sketchBlobLabelAnchor(blob.path, lineSegments, SKETCH_UNIT * 0.9),
            blob.labelPlacement,
          ));
          const relationTarget = relationBlobIds.includes(blob.id);
          return (
            <g key={blob.id} data-testid="sketch-blob" data-selected={sameSelection(activeSelections, 'blob', blob.id)}>
              <path
                className={`${marks('sketch-blob', sameSelection(activeSelections, 'blob', blob.id), blob.accent)}${relationTarget ? ' is-relation-target' : ''}`}
                d={smoothClosedPathD(svgPath)}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {blob.label && !blob.labelPlacement?.hidden ? (
                <text
                  className="sketch-blob-label"
                  data-testid="sketch-blob-label"
                  x={centre[0]}
                  y={centre[1]}
                  fontSize={SKETCH_UNIT * 1.5}
                  strokeWidth={SKETCH_HALO * 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {blob.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>

      <g>
        {sketch.areas.map((area) => {
          const points = area.points.map((id) => byId.get(id));
          if (points.some((point) => !point)) return null;
          const selected = sameSelection(activeSelections, 'area', area.id);
          const d = `${points.map((point, index) => {
            const [x, y] = toSketchSvg([point!.x, point!.y]);
            return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
          }).join(' ')} Z`;
          return (
            <path
              key={area.id}
              data-testid="sketch-area"
              data-selected={selected}
              className={marks('sketch-area', selected, area.accent)}
              d={d}
              style={area.style === 'hatch' ? {
                fill: `url(#${idPrefix}-area-hatch-${area.accent ? 'accent' : 'plain'})`,
              } : undefined}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>

      <g>
        {sketch.circles.map((circle) => {
          const selected = sameSelection(activeSelections, 'circle', circle.id);
          const [cx, cy] = toSketchSvg([circle.cx, circle.cy]);
          const className = marks('sketch-circle', selected, circle.accent);
          // «Дальняя половина штрихом» is two arcs rather than one outline: the half of the
          // base a solid stands on that runs behind it is hidden, and that is a different
          // statement from the whole circle being hidden. Sweep 1 in SVG's y-down space
          // runs left → top → right, which is the far half of a base seen from above.
          return (
            <g
              key={circle.id}
              data-testid="sketch-circle"
              data-selected={selected}
              transform={circle.rotation ? `rotate(${-circle.rotation} ${cx} ${cy})` : undefined}
            >
              {circle.style === 'far-dashed' ? (
                <>
                  <path
                    className={`${className} sketch-circle--dashed`}
                    d={`M ${cx - circle.rx} ${cy} A ${circle.rx} ${circle.ry} 0 0 1 ${cx + circle.rx} ${cy}`}
                    fill="none"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path
                    className={className}
                    d={`M ${cx - circle.rx} ${cy} A ${circle.rx} ${circle.ry} 0 0 0 ${cx + circle.rx} ${cy}`}
                    fill="none"
                    vectorEffect="non-scaling-stroke"
                  />
                </>
              ) : (
                <ellipse
                  className={`${className}${circle.style === 'dashed' ? ' sketch-circle--dashed' : ''}`}
                  cx={cx}
                  cy={cy}
                  rx={circle.rx}
                  ry={circle.ry}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </g>
          );
        })}
      </g>

      <g>
        {sketch.strokes.map((stroke) => {
          const selected = sameSelection(activeSelections, 'stroke', stroke.id);
          return (
            <path
              key={stroke.id}
              data-testid="sketch-stroke"
              data-selected={selected}
              className={marks(`sketch-stroke${stroke.dashed ? ' sketch-stroke--dashed' : ''}`, selected, stroke.accent)}
              d={smoothOpenPathD(stroke.path.map(toSketchSvg))}
              fill="none"
              markerEnd={stroke.arrow ? `url(#${idPrefix}-arrow)` : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>

      <g>
        {sketch.lines.map((line, lineIndex) => {
          const a = byId.get(line.a);
          const b = byId.get(line.b);
          if (!a || !b) return null;
          const svgA = toSketchSvg([a.x, a.y]);
          const svgB = toSketchSvg([b.x, b.y]);
          const kind = line.kind ?? 'segment';
          const [displayA, displayB] = lineDisplayEnds(svgA, svgB, kind);
          const selected = sameSelection(activeSelections, 'line', line.id);
          const groupIndex = maskData.lineGroups[lineIndex];
          const occluded = groupIndex !== null;
          const baseClass = marks('sketch-line', selected, line.accent);
          const outsideMask = occluded ? `url(#${idPrefix}-mask-${groupIndex}-outside)` : undefined;
          const insideMask = occluded ? `url(#${idPrefix}-mask-${groupIndex}-inside)` : undefined;
          const markerEnd = kind === 'vector' || kind === 'ray' ? `url(#${idPrefix}-arrow)` : undefined;
          const caption = line.caption && !line.labelPlacement?.hidden
            ? toSketchSvg(sketchPlacedTextAnchor(
              lineCaptionAnchor([a.x, a.y], [b.x, b.y]),
              line.labelPlacement,
            ))
            : null;
          const equalMarkLines = equalTicks(svgA, svgB, line.equalMarks, line.parallelMarks > 0 ? 0.36 : 0.5);
          const parallelMarkLines = parallelChevrons(svgA, svgB, line.parallelMarks, line.equalMarks > 0 ? 0.64 : 0.5);
          const perpendicularMark = line.perpendicularTo && blobById.has(line.perpendicularTo.blobId)
            ? perpendicularGlyph(svgA, svgB, line.perpendicularTo.at)
            : null;
          const relationMarks = (hidden: boolean): ReactNode => (
            <g
              mask={hidden ? insideMask : outsideMask}
              data-testid={hidden ? 'sketch-line-hidden-marks' : 'sketch-line-visible-marks'}
            >
              {equalMarkLines.map(([p1, p2], index) => (
                <line
                  key={`equal-${index}`}
                  className={`sketch-mark${hidden ? ' sketch-mark--occluded' : ''}`}
                  data-testid={hidden ? 'sketch-equal-mark-hidden' : 'sketch-equal-mark'}
                  x1={p1[0]}
                  y1={p1[1]}
                  x2={p2[0]}
                  y2={p2[1]}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {parallelMarkLines.map((chevron, index) => (
                <polyline
                  key={`parallel-${index}`}
                  className={`sketch-mark${hidden ? ' sketch-mark--occluded' : ''}`}
                  data-testid={hidden ? 'sketch-parallel-mark-hidden' : 'sketch-parallel-mark'}
                  points={chevron.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {perpendicularMark ? (
                <polyline
                  className={`${marks('sketch-mark sketch-perpendicular-mark', selected, line.accent)}${hidden ? ' sketch-mark--occluded' : ''}`}
                  data-testid={hidden ? 'sketch-perpendicular-mark-hidden' : 'sketch-perpendicular-mark'}
                  points={perpendicularMark.map((point) => point.join(',')).join(' ')}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </g>
          );
          return (
            <g key={line.id} data-testid="sketch-line" data-selected={selected}>
              <line
                className={`${baseClass}${line.dashed ? ' sketch-line--dashed' : ''}`}
                x1={displayA[0]}
                y1={displayA[1]}
                x2={displayB[0]}
                y2={displayB[1]}
                mask={outsideMask}
                markerEnd={markerEnd}
                vectorEffect="non-scaling-stroke"
              />
              {occluded ? (
                <line
                  className={`${baseClass} sketch-line--dashed`}
                  data-testid="sketch-line-hidden-fragment"
                  x1={displayA[0]}
                  y1={displayA[1]}
                  x2={displayB[0]}
                  y2={displayB[1]}
                  mask={insideMask}
                  markerEnd={markerEnd}
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              {/* A segment carrying both kinds of mark (`square-trapezoid`'s `KL`: equal to
                  the square's other sides, parallel to `AD`) nudges them apart along the
                  line so neither draws directly on top of the other. */}
              {relationMarks(false)}
              {occluded ? relationMarks(true) : null}
              {/* Captions explain the complete authored line. Keeping text outside the
                  geometry mask prevents a long label from being clipped by a plane that
                  hides only a fragment of the stroke. */}
              {caption ? (
                <text
                  className="sketch-line-caption"
                  data-testid="sketch-line-caption"
                  x={caption[0]}
                  y={caption[1]}
                  fontSize={SKETCH_UNIT * 0.9}
                  strokeWidth={SKETCH_HALO}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {line.caption}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>

      <g>
        {sketch.angles.map((angle) => {
          const vertex = byId.get(angle.vertex);
          const a = byId.get(angle.a);
          const b = byId.get(angle.b);
          if (!vertex || !a || !b) return null;
          const mark = angleMark(
            toSketchSvg([vertex.x, vertex.y]),
            toSketchSvg([a.x, a.y]),
            toSketchSvg([b.x, b.y]),
            SKETCH_UNIT * 1.1,
            { arcs: angle.arcs, square: angle.square },
          );
          if (!mark) return null;
          const selected = sameSelection(activeSelections, 'angle', angle.id);
          const className = marks('sketch-angle-mark', selected, angle.accent);
          const labelAt = toSketchSvg(sketchPlacedTextAnchor(toSketchSvg(mark.labelAt), angle.labelPlacement));
          return (
            <g key={angle.id} data-testid="sketch-angle" data-selected={selected}>
              {mark.square ? (
                <polyline
                  className={className}
                  points={mark.square.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                mark.arcs.map((d, index) => (
                  <path key={index} className={className} d={d} fill="none" vectorEffect="non-scaling-stroke" />
                ))
              )}
              {angle.label && !angle.labelPlacement?.hidden ? (
                <text
                  className={marks('sketch-angle-label', selected, angle.accent)}
                  data-testid="sketch-angle-label"
                  x={labelAt[0]}
                  y={labelAt[1]}
                  fontSize={SKETCH_UNIT * 0.9}
                  strokeWidth={SKETCH_HALO}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {angle.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>

      <g>
        {sketch.points.map((point) => {
          const spot = toSketchSvg([point.x, point.y]);
          const nameAt = toSketchSvg(sketchPlacedTextAnchor(
            [point.x + SKETCH_UNIT * 0.3, point.y + SKETCH_UNIT * 0.3],
            point.labelPlacement,
          ));
          const selected = sameSelection(activeSelections, 'point', point.id);
          return (
            <g key={point.id} data-testid="sketch-point" data-selected={selected}>
              <circle
                data-point-id={point.id}
                className={marks('sketch-dot', selected, point.accent)}
                cx={spot[0]}
                cy={spot[1]}
                r={SKETCH_UNIT * 0.22}
              />
              {!point.labelPlacement?.hidden ? (
                <text
                  className="sketch-name"
                  data-testid="sketch-point-name"
                  x={nameAt[0]}
                  y={nameAt[1]}
                  fontSize={SKETCH_UNIT}
                  strokeWidth={SKETCH_HALO}
                >
                  {displayName(point.name)}
                </text>
              ) : null}
            </g>
          );
        })}
      </g>

      <g>
        {sketch.labels.map((label) => {
          const spot = toSketchSvg([label.x, label.y]);
          const selected = sameSelection(activeSelections, 'label', label.id);
          return (
            <g key={label.id} data-testid="sketch-label" data-selected={selected}>
              {label.text.trim() === '' ? (
                // An unwritten label must read as "an empty label, waiting for text" on
                // sight, not as a stray mark: a bare dashed dot this size was easy to miss
                // entirely and gave no hint what it even was (see `SketchPanel.tsx`'s doc
                // comment on the `label` tap handler for the rest of the fix — selecting a
                // freshly placed label and focusing its text field).
                <>
                  <circle className="sketch-label-empty" cx={spot[0]} cy={spot[1]} r={SKETCH_UNIT * 0.42} />
                  <text
                    className="sketch-label-placeholder"
                    x={spot[0] + SKETCH_UNIT * 0.65}
                    y={spot[1]}
                    fontSize={SKETCH_UNIT * 0.85}
                    strokeWidth={SKETCH_HALO}
                    dominantBaseline="middle"
                  >
                    надпись…
                  </text>
                </>
              ) : (
                <text
                className={marks('sketch-label-text', selected, label.accent)}
                x={spot[0]}
                y={spot[1]}
                fontSize={SKETCH_UNIT * 0.95}
                strokeWidth={SKETCH_HALO}
              >
                  {label.text}
                </text>
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}
