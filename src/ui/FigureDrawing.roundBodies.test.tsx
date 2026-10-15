import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { FigureDrawing, sceneFigureProjection } from './TaskFigurePreview';

/**
 * The drawing of a round solid, read back from the SVG that the taskbook preview and the printed cards share.
 *
 * A circle of a solid is one ellipse on the drawing. The far half goes behind the solid, so it is cut into pieces —
 * the visible ones solid, the hidden ones dashed — but the pieces are one curve: they chain into a single closed
 * loop on one ellipse, and the silhouette generatrices touch that ellipse where the pieces change from visible to
 * hidden. (That is not the extreme left and right point of the ellipse: seen from above, the apex's tangents touch
 * the base circle on its far side, and the hidden arc between the two points is the part of the ellipse the cone
 * covers. A «second, flatter arc» beside the solid one would be a defect; this keeps it from being one.)
 */

type Pt = [number, number];
interface Piece {
  at: Pt[];
  hidden: boolean;
}

const BOX = { width: 265, height: 208 };

function drawingOf(id: string): { pieces: Piece[]; lines: [Pt, Pt][] } {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(`no task ${id}`);
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const drawing = sceneFigureProjection(loaded.loaded.scene);
  if (!drawing) throw new Error('nothing to draw');
  const markup = renderToStaticMarkup(<FigureDrawing drawing={drawing} width={BOX.width} height={BOX.height} label={id} />);
  const pieces: Piece[] = [...markup.matchAll(/<polyline class="([^"]*)" points="([^"]*)"/g)].map((match) => ({
    hidden: match[1].includes('--hidden'),
    at: match[2].split(' ').map((pair) => pair.split(',').map(Number) as Pt),
  }));
  const lines: [Pt, Pt][] = [...markup.matchAll(/<line class="[^"]*" x1="([^"]*)" y1="([^"]*)" x2="([^"]*)" y2="([^"]*)"/g)].map(
    (match) => [
      [Number(match[1]), Number(match[2])],
      [Number(match[3]), Number(match[4])],
    ],
  );
  return { pieces, lines };
}

const same = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;

/** The pieces chained end to end into closed loops, each a list of the pieces in order. */
function loopsOf(pieces: readonly Piece[]): Piece[][] {
  const left = [...pieces];
  const loops: Piece[][] = [];
  while (left.length > 0) {
    const loop = [left.shift() as Piece];
    for (;;) {
      const end = loop[loop.length - 1].at.at(-1) as Pt;
      if (same(end, loop[0].at[0])) break;
      const next = left.findIndex((piece) => same(piece.at[0], end));
      if (next < 0) throw new Error('an arc does not continue into another: the circle is not one curve');
      loop.push(left.splice(next, 1)[0]);
    }
    loops.push(loop);
  }
  return loops;
}

/** The axis-aligned ellipse through a loop: its centre and radii from the extent of all of its points. */
function ellipseOf(loop: readonly Piece[]) {
  const points = loop.flatMap((piece) => piece.at);
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const [cx, cy] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const [a, b] = [(Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / 2];
  const residual = (point: Pt) => Math.abs(Math.hypot((point[0] - cx) / a, (point[1] - cy) / b) - 1);
  return { cx, cy, a, b, points, residual };
}

describe('the circles of a round solid on the drawing', () => {
  it.each(['cone-surface-area', 'cylinder-volume'])('%s: every circle is one closed loop on one ellipse, half of it dashed', (id) => {
    const { pieces } = drawingOf(id);
    const loops = loopsOf(pieces);
    expect(loops).toHaveLength(id === 'cone-surface-area' ? 1 : 2);
    for (const loop of loops) {
      const ellipse = ellipseOf(loop);
      // Every point of every piece, visible or hidden, lies on the loop's one ellipse.
      for (const point of ellipse.points) expect(ellipse.residual(point)).toBeLessThan(2e-3);
      expect(ellipse.b).toBeLessThan(ellipse.a);
      expect(loop.some((piece) => !piece.hidden)).toBe(true);
    }
    // Seen from above, the near half of a base is solid and its far half, behind the solid, dashed; the top
    // circle of a cylinder is in front of everything and has no dashed part.
    const lowest = loops.map(ellipseOf).reduce((one, other) => (other.cy > one.cy ? other : one));
    const base = loops.find((loop) => ellipseOf(loop).cy === lowest.cy) as Piece[];
    expect(base.some((piece) => piece.hidden)).toBe(true);
    if (loops.length === 2) expect(loops.find((loop) => loop !== base)?.some((piece) => piece.hidden)).toBe(false);
  });

  it('cone: the generatrices end on the base ellipse and touch it', () => {
    const { pieces, lines } = drawingOf('cone-surface-area');
    const ellipse = ellipseOf(loopsOf(pieces)[0]);
    expect(lines).toHaveLength(2);
    for (const [from, to] of lines) {
      // The end that is not the apex is the lower one on the page.
      const foot = from[1] > to[1] ? from : to;
      const apex = foot === from ? to : from;
      expect(ellipse.residual(foot) * Math.min(ellipse.a, ellipse.b)).toBeLessThan(0.3);
      // The normal of the ellipse at the foot is perpendicular to the generatrix: tangent, not secant.
      const normal: Pt = [(foot[0] - ellipse.cx) / ellipse.a ** 2, (foot[1] - ellipse.cy) / ellipse.b ** 2];
      const direction: Pt = [foot[0] - apex[0], foot[1] - apex[1]];
      const cosine = (normal[0] * direction[0] + normal[1] * direction[1]) / (Math.hypot(...normal) * Math.hypot(...direction));
      expect(Math.abs(cosine)).toBeLessThan(0.01);
    }
  });

  it('cylinder: the generatrices join the two ellipses at their tangent points', () => {
    const { pieces, lines } = drawingOf('cylinder-volume');
    const ellipses = loopsOf(pieces)
      .map(ellipseOf)
      .sort((one, other) => one.cy - other.cy);
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      const [top, bottom] = [...line].sort((one, other) => one[1] - other[1]);
      expect(ellipses[0].residual(top) * ellipses[0].b).toBeLessThan(0.3);
      expect(ellipses[1].residual(bottom) * ellipses[1].b).toBeLessThan(0.3);
      // Parallel to the axis, which is vertical on the page: the tangent of the ellipse at its extreme left and right.
      expect(Math.abs(top[0] - bottom[0])).toBeLessThan(1e-6);
    }
  });

  it('sphere: the equator is one ellipse inside a round outline of the same centre', () => {
    const { pieces } = drawingOf('sphere-volume');
    const loops = loopsOf(pieces).map(ellipseOf);
    expect(loops).toHaveLength(2);
    const [outline, equator] = [...loops].sort((one, other) => other.b - one.b);
    expect(Math.abs(outline.a - outline.b)).toBeLessThan(0.5);
    expect(Math.hypot(outline.cx - equator.cx, outline.cy - equator.cy)).toBeLessThan(0.5);
    expect(equator.a).toBeCloseTo(outline.a, 0);
    expect(equator.b).toBeLessThan(equator.a);
    for (const ellipse of loops) for (const point of ellipse.points) expect(ellipse.residual(point)).toBeLessThan(2e-3);
  });
});
