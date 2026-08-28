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

import { type ReactNode, useMemo } from 'react';
import type { SketchSelection } from '../app/sketchSelection';
import { displayName } from '../math/format';
import type { Sketch } from '../model/types';
import { angleMark } from './sketchAngle';
import { smoothClosedPathD } from './sketchCloud';
import { blobLabelAnchor } from './sketchPick';
import { smoothOpenPathD } from './sketchStroke';

type Pt2 = [number, number];

/** Единица оформления: размер засечек, стрелок и подписей в координатах чертежа. */
export const SKETCH_UNIT = 0.6;

/**
 * Ореол подписи, в координатах чертежа — обязательно инлайновое число, а не CSS:
 * `stroke-width` в стилях SVG-текста читается в пользовательских единицах чертежа, и
 * фиксированное «3px» там означало бы три единицы чертежа — во много раз больше подписи.
 */
export const SKETCH_HALO = SKETCH_UNIT * 0.16;

export function toSketchSvg([x, y]: Pt2): Pt2 {
  return [x, -y];
}

function sameSelection(a: SketchSelection | null, kind: SketchSelection['kind'], id: string): boolean {
  return a?.kind === kind && a.id === id;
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
 * Where a line's caption sits: off the middle of the line, on the perpendicular, always on
 * the upper side when there is one. It is not rotated to the line. A textbook writes «5 см»
 * upright beside a slanted segment rather than lying along it, and upright text is the only
 * kind that stays legible at every angle a schematic uses — including upside down, which a
 * rotated caption reaches as soon as a teacher drags an endpoint past the vertical.
 */
function captionAnchor(a: Pt2, b: Pt2): Pt2 {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy) || 1;
  let px = -dy / length;
  let py = dx / length;
  // In SVG coordinates «up» is negative y; a caption below the line reads as belonging to
  // whatever is under it instead.
  if (py > 0) {
    px = -px;
    py = -py;
  }
  const reach = SKETCH_UNIT * 0.62;
  return [(a[0] + b[0]) / 2 + px * reach, (a[1] + b[1]) / 2 + py * reach];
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

export interface SketchArtworkProps {
  sketch: Sketch;
  /** Highlights the selected object — omitted (or `null`) for a read-only preview. */
  selection?: SketchSelection | null;
}

/**
 * The layers of a sketch, bottom to top: plane clouds, circles, freehand strokes, lines
 * with their marks and captions, angle marks, points, labels — so a point or a label never
 * ends up hidden under a cloud, and the marks that explain a corner always draw over the
 * lines forming it.
 *
 * A cloud's own outline is always drawn as one solid stroke, never partially dashed. The
 * reference textbook page dashes the far half of a plane's outline where a nearer solid
 * passes in front of it — a real occlusion between two drawn surfaces. This sketch has no
 * such surface to occlude against: a cloud is a label for "here is a plane," always the
 * bottommost layer with nothing else in the model recording which of its own points sit in
 * front of or behind it, and adding that would mean inventing a depth/occlusion concept
 * this deliberately flat, coordinate-for-coordinate schematic does not otherwise have (see
 * `docs/architecture.md`, «Набросок»). Where a preset config actually has one object pass
 * in front of another — `sketchPresets.ts`'s `square-trapezoid`, the one case in the
 * library — the hidden object's own edge is dashed instead (`BC` there), the same device
 * `quad-midpoints` already uses for its own non-planar quadrilateral.
 */
export function SketchArtwork({ sketch, selection = null }: SketchArtworkProps): ReactNode {
  const byId = useMemo(() => new Map(sketch.points.map((point) => [point.id, point])), [sketch.points]);

  // Every drawn line, in the same SVG coordinates as a blob's own outline — the label
  // avoidance rule (`blobLabelAnchor`'s doc comment) checks against all of them, not just
  // the ones a preset happens to draw inside a particular cloud: the model has no notion
  // of "this segment belongs to that plane," and a label must clear whatever it would
  // otherwise sit on regardless of which plane a teacher meant it for.
  const lineSegments = useMemo(
    () =>
      sketch.lines
        .map((line) => {
          const a = byId.get(line.a);
          const b = byId.get(line.b);
          return a && b ? { a: toSketchSvg([a.x, a.y]), b: toSketchSvg([b.x, b.y]) } : null;
        })
        .filter((segment): segment is { a: Pt2; b: Pt2 } => segment !== null),
    [sketch.lines, byId],
  );

  return (
    <>
      <g>
        {sketch.blobs.map((blob) => {
          const svgPath = blob.path.map(toSketchSvg);
          const centre = blobLabelAnchor(svgPath, lineSegments, SKETCH_UNIT * 0.9);
          return (
            <g key={blob.id} data-testid="sketch-blob" data-selected={sameSelection(selection, 'blob', blob.id)}>
              <path
                className={marks('sketch-blob', sameSelection(selection, 'blob', blob.id), blob.accent)}
                d={smoothClosedPathD(svgPath)}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {blob.label ? (
                <text
                  className="sketch-blob-label"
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
        {sketch.circles.map((circle) => {
          const selected = sameSelection(selection, 'circle', circle.id);
          const [cx, cy] = toSketchSvg([circle.cx, circle.cy]);
          const className = marks('sketch-circle', selected, circle.accent);
          // «Дальняя половина штрихом» is two arcs rather than one outline: the half of the
          // base a solid stands on that runs behind it is hidden, and that is a different
          // statement from the whole circle being hidden. Sweep 1 in SVG's y-down space
          // runs left → top → right, which is the far half of a base seen from above.
          return (
            <g key={circle.id} data-testid="sketch-circle" data-selected={selected}>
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
          const selected = sameSelection(selection, 'stroke', stroke.id);
          return (
            <path
              key={stroke.id}
              data-testid="sketch-stroke"
              data-selected={selected}
              className={marks(`sketch-stroke${stroke.dashed ? ' sketch-stroke--dashed' : ''}`, selected, stroke.accent)}
              d={smoothOpenPathD(stroke.path.map(toSketchSvg))}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </g>

      <g>
        {sketch.lines.map((line) => {
          const a = byId.get(line.a);
          const b = byId.get(line.b);
          if (!a || !b) return null;
          const svgA = toSketchSvg([a.x, a.y]);
          const svgB = toSketchSvg([b.x, b.y]);
          const selected = sameSelection(selection, 'line', line.id);
          return (
            <g key={line.id} data-testid="sketch-line" data-selected={selected}>
              <line
                className={marks(`sketch-line${line.dashed ? ' sketch-line--dashed' : ''}`, selected, line.accent)}
                x1={svgA[0]}
                y1={svgA[1]}
                x2={svgB[0]}
                y2={svgB[1]}
                vectorEffect="non-scaling-stroke"
              />
              {/* A segment carrying both kinds of mark (`square-trapezoid`'s `KL`: equal to
                  the square's other sides, parallel to `AD`) nudges them apart along the
                  line so neither draws directly on top of the other. */}
              {equalTicks(svgA, svgB, line.equalMarks, line.parallelMarks > 0 ? 0.36 : 0.5).map(([p1, p2], index) => (
                <line
                  key={index}
                  className="sketch-mark"
                  data-testid="sketch-equal-mark"
                  x1={p1[0]}
                  y1={p1[1]}
                  x2={p2[0]}
                  y2={p2[1]}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {parallelChevrons(svgA, svgB, line.parallelMarks, line.equalMarks > 0 ? 0.64 : 0.5).map((chevron, index) => (
                <polyline
                  key={index}
                  className="sketch-mark"
                  data-testid="sketch-parallel-mark"
                  points={chevron.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {line.caption ? (
                <text
                  className="sketch-line-caption"
                  data-testid="sketch-line-caption"
                  x={captionAnchor(svgA, svgB)[0]}
                  y={captionAnchor(svgA, svgB)[1]}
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
          const selected = sameSelection(selection, 'angle', angle.id);
          const className = marks('sketch-angle-mark', selected, angle.accent);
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
              {angle.label ? (
                <text
                  className={marks('sketch-angle-label', selected, angle.accent)}
                  data-testid="sketch-angle-label"
                  x={mark.labelAt[0]}
                  y={mark.labelAt[1]}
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
          const selected = sameSelection(selection, 'point', point.id);
          return (
            <g key={point.id} data-testid="sketch-point" data-selected={selected}>
              <circle
                data-point-id={point.id}
                className={marks('sketch-dot', selected, point.accent)}
                cx={spot[0]}
                cy={spot[1]}
                r={SKETCH_UNIT * 0.22}
              />
              <text
                className="sketch-name"
                x={spot[0] + SKETCH_UNIT * 0.3}
                y={spot[1] - SKETCH_UNIT * 0.3}
                fontSize={SKETCH_UNIT}
                strokeWidth={SKETCH_HALO}
              >
                {displayName(point.name)}
              </text>
            </g>
          );
        })}
      </g>

      <g>
        {sketch.labels.map((label) => {
          const spot = toSketchSvg([label.x, label.y]);
          const selected = sameSelection(selection, 'label', label.id);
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
