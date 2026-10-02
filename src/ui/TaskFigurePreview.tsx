import { tr } from '../i18n/messages';
/**
 * A static drawing of a taskbook entry's figure, for the library preview panel.
 *
 * A teacher scanning the taskbook chooses by the shape as much as by the words — “a pyramid is given” reads the same for a lot of different exercises. The drawing reuses the exact
 * orthographic layout the workspace's own “Projection” panel is built on
 * (`geometry/project.ts`): a fixed oblique look, close to how a textbook draws a solid,
 * with visible edges solid and hidden ones dashed. It is not interactive and does not
 * reuse `ProjectionPanel` — that component drives picking, dragging and overlay cues the
 * catalogue has no use for, and pulling it in would pull in that machinery too.
 *
 * It must never disclose an answer. `libraryProjectionInput` already keeps this drawing to
 * exactly the scene `loadLibraryTask` builds — no section, nothing the solver computed —
 * so this component only has to render what it is given, and a round solid draws exactly
 * as a polyhedron does: `project()` already handles both from one direction.
 */

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { project } from '../geometry/project';
import { radFromInt } from '../math/rad';
import { v3, V3_ZERO } from '../math/vec3';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import { libraryProjectionInput } from '../tasks/libraryFigure';

/**
 * The look the board itself opens with: `Viewport.setStandardView('iso')` puts the camera
 * along (0.95, −1.35, 0.85) from the figure — A at the front left, B to the right, D behind,
 * A₁ above A — and the drawing looks the opposite way, from the viewer into the figure.
 * (−19, 27, −17) is that vector as the smallest exact integers (the constants divide by 5),
 * so a solid opens in the taskbook the way a teacher sees it on the board a moment later.
 * `project()` keeps world Z as the drawing's up, and normalises the direction itself.
 *
 * `DirectionBase` carries exact numbers because the same field also carries a solution
 * step's own plane; here a fixed viewing angle is exact by construction. The plane's
 * `through` point only fixes the drawing's local origin, and the fit below re-centres on the
 * drawn bounds, so the world origin serves as well as any other point.
 */
const PREVIEW_DIRECTION = v3(radFromInt(-19), radFromInt(27), radFromInt(-17));

/**
 * Sizes in CSS pixels. The SVG's viewBox is the box's own pixel size, so a unit here is a
 * pixel on screen at any figure size: a label is as large on a big cube as on a small
 * one, and as large as the workspace's own flat drawings (≈13–14 px), which a whiteboard
 * needs. Scaling the geometry into a viewBox of its own units would have scaled the text
 * with it.
 */
const FONT_PX = 14;
const DOT_PX = 3;
const HALO_PX = 3.5;
/** Room kept clear around the figure, so an outermost label is never cut by the box. */
const MARGIN_PX = { x: 24, y: 20 };
/** How far a label stands from its dot, along the line out from the figure's centre. */
const LABEL_GAP_PX = 13;

/** The rendered size of an element in CSS pixels, kept current as the window changes it. */
function useBoxSize(ref: { readonly current: Element | null }, present: boolean): { width: number; height: number } | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!present || !element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setSize((known) => known && known.width === width && known.height === height ? known : { width, height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, present]);
  return size;
}

export function TaskFigurePreview({ task }: { task: LibraryTask }): ReactNode {
  const drawing = useMemo(() => {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) return null;
    const input = libraryProjectionInput(loaded.loaded.scene);
    const projection = project(input, { kind: 'direction', direction: PREVIEW_DIRECTION, through: V3_ZERO });
    return projection.warning ? null : projection;
  }, [task]);
  const ref = useRef<SVGSVGElement>(null);
  const box = useBoxSize(ref, drawing !== null);

  if (!drawing || (drawing.edges.length === 0 && drawing.bodies.length === 0)) return null;

  const label = tr("Чертёж фигуры: {{0}}", [tr(task.title)]);
  // Until the box has been measured (one layout pass) the SVG is an empty box of its own
  // CSS size — that size is what gets measured.
  if (!box) return <svg ref={ref} className="task-figure-preview" role="img" aria-label={label} />;

  const { min, max } = drawing.bounds;
  const spanX = Math.max(max[0] - min[0], 1e-6);
  const spanY = Math.max(max[1] - min[1], 1e-6);
  const scale = Math.max(1e-6, Math.min((box.width - 2 * MARGIN_PX.x) / spanX, (box.height - 2 * MARGIN_PX.y) / spanY));
  const centre: [number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  // Drawing units → box pixels. The drawing's y grows up and an SVG's grows down.
  const stage = (at: readonly [number, number]): [number, number] => [
    box.width / 2 + (at[0] - centre[0]) * scale,
    box.height / 2 - (at[1] - centre[1]) * scale,
  ];
  const line = (a: readonly [number, number], b: readonly [number, number], key: string, hidden: boolean) => {
    const from = stage(a);
    const to = stage(b);
    return <line key={key} className={`task-figure-preview__edge${hidden ? ' task-figure-preview__edge--hidden' : ''}`} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />;
  };

  return <svg ref={ref} className="task-figure-preview" viewBox={`0 0 ${box.width} ${box.height}`} role="img" aria-label={label}>
    {drawing.bodies.map((body) => <g key={body.id}>
      {body.segments.map(([a, b], index) => line(a, b, `s${index}`, false))}
      {body.arcs.map((arc, index) => (
        <polyline
          key={`a${index}`}
          className={`task-figure-preview__edge${arc.hidden ? ' task-figure-preview__edge--hidden' : ''}`}
          points={arc.at.map((point) => stage(point).join(',')).join(' ')}
        />
      ))}
    </g>)}
    {drawing.edges.map((edge) => line(edge.a, edge.b, edge.id, edge.hidden))}
    {drawing.points.map((point) => {
      // The label stands outward from the figure's own centre, away from the body it names,
      // rather than always to the upper right: a fixed direction ran a label on the left or
      // bottom straight back over the outline.
      const [x, y] = stage(point.at);
      const cx = box.width / 2;
      const cy = box.height / 2;
      const length = Math.hypot(x - cx, y - cy) || 1;
      const [ux, uy] = [(x - cx) / length, (y - cy) / length];
      const anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
      return <g key={point.id}>
        <circle className="task-figure-preview__point" cx={x} cy={y} r={DOT_PX} />
        <text
          className="task-figure-preview__label"
          x={x + ux * LABEL_GAP_PX} y={y + uy * LABEL_GAP_PX}
          textAnchor={anchor}
          dominantBaseline="middle"
          fontSize={FONT_PX}
          strokeWidth={HALO_PX}
        >{point.name}</text>
      </g>;
    })}
  </svg>;
}
