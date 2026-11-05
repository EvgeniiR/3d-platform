/**
 * Where each label of the scene stands on screen so that none covers another or leaves the canvas.
 *
 * The solver is pure: boxes in, offsets out. The caller measures every chip where it sits with no
 * offset of its own and hands the boxes over in priority order; because every candidate differs from
 * that box by a translation and nothing else, the candidates are compared arithmetically instead of
 * being written to the element and measured back (which makes the browser recompute the chip's style
 * once per candidate, every frame). `labelLayer.ts` is the DOM adapter.
 *
 * Priority is the order of the requests: vertices outrank auxiliary points, the measure of the
 * selected object goes before the solution cues, and the axes yield to every mathematical label.
 * The detached projection reuses the solver (`ui/projectionLabels.ts`), with its marks as obstacles.
 */

export type Offset = readonly [number, number];

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** One label to place; its `base` is where it sits with no offset of its own. */
export type LabelRequest =
  | {
      kind: 'point';
      id: string;
      base: Box;
      /** The offset it was given last time: kept while it still fits, so labels do not jump on small camera moves. */
      previous?: Offset;
      /** The same label with its coordinate row dropped, measured only if the full one does not fit. */
      compactBase?: () => Box;
      /** A chip wide with coordinates would cover its own marker at the short offsets: it stands beside it first. */
      beside?: true;
      /**
       * Where the marker itself is on screen (the box's own centre is pushed off it, and the chip is wide).
       * Given, the chip is placed around the marker and a line back to it is drawn whenever it stands apart.
       */
      marker?: Offset;
    }
  | {
      /** A label anchored to mathematical content: it never silently vanishes. */
      kind: 'anchored';
      id: string;
      base: Box;
      previous?: Offset;
      /** Offsets tried first, after `previous`. */
      preferred?: readonly Offset[];
      /** Adapter-owned overflow positions, tried only after the ordinary local search. */
      fallback?: readonly Offset[];
      /** Boxes this label alone keeps clear of, like the line of an axis that a plane's letter must not stand on. */
      avoid?: readonly Box[];
    }
  | { kind: 'axis'; id: string; base: Box }
  /**
   * The number on a tick of an axis: it stands exactly where its tick puts it or it is not written. Moved
   * along, it would name another tick, so it never steps aside, only yields to everything placed before it.
   */
  | { kind: 'tick'; id: string; base: Box };

/** The line from a displaced label back to its marker, in the label's own CSS terms. */
interface Leader {
  x: number;
  y: number;
  length: number;
  angle: number;
}

export interface LabelResult {
  id: string;
  offset: Offset;
  /** The coordinate row was dropped; the point's name remains. */
  compact: boolean;
  /** Only an axis letter or the number on an axis can be left unplaced. */
  hidden: boolean;
  /** Set when the label stands far enough from its marker to need a line back to it. */
  leader: Leader | null;
}

/** Half the side, in pixels at step 1, of the square a marker keeps clear: its dot and the halo of a chosen one. */
export const MARKER_HALF = 11;

/** The inset from the edge of the canvas, in pixels: a margin is a margin at any size. */
const INSET = 4;

/**
 * Place the labels, in the order given. `step` is the drawing's size factor: every distance below
 * is tuned for the chip this layout was written against, and a larger chip needs them all larger in
 * the same proportion, or an enlarged label would sit on the very marker the offset exists to clear.
 */
export function placeLabels(
  host: Box,
  step: number,
  requests: readonly LabelRequest[],
  /** Marks a label must not cover: exact boxes, with no reading gap, taken before the first label. */
  obstacles: readonly Box[] = [],
  /** The markers of the points, which the letters of planes and the other anchored labels yield to as well. */
  markers: readonly Box[] = [],
): LabelResult[] {
  const hostRight = host.left + host.width;
  const hostBottom = host.top + host.height;
  const occupied: Box[] = [];

  // Leave a six-pixel reading gap, including around point names under step cues.
  const gap = 6 * step;
  const meets = (box: Box, other: Box): boolean =>
    box.left < other.left + other.width &&
    box.left + box.width > other.left &&
    box.top < other.top + other.height &&
    box.top + box.height > other.top;
  const covers = (box: Box): boolean => obstacles.some((other) => meets(box, other));
  let yieldToMarkers = false;
  /** What only the label being placed keeps clear of. */
  let avoided: readonly Box[] = [];
  const overlaps = (box: Box): boolean =>
    covers(box) ||
    avoided.some((other) => meets(box, other)) ||
    (yieldToMarkers && markers.some((other) => meets(box, other))) ||
    occupied.some(
      (other) =>
        box.left < other.left + other.width + gap &&
        box.left + box.width + gap > other.left &&
        box.top < other.top + other.height + gap &&
        box.top + box.height + gap > other.top,
    );
  const inside = (box: Box): boolean =>
    box.left >= host.left + INSET &&
    box.left + box.width <= hostRight - INSET &&
    box.top >= host.top + INSET &&
    box.top + box.height <= hostBottom - INSET;
  const shifted = (box: Box, [x, y]: Offset): Box => ({ ...box, left: box.left + x, top: box.top + y });

  const candidates = (box: Box): Offset[] => {
    const dx = Math.sign(box.left + box.width / 2 - (host.left + host.width / 2)) || 1;
    const dy = Math.sign(box.top + box.height / 2 - (host.top + host.height / 2)) || -1;
    return (
      [
        [dx * 7, dy * 5],
        [dx * 15, dy * 11],
        [-dy * 17, dx * 13],
        [dy * 17, -dx * 13],
        [dx * 24, dy * 18],
      ] as Offset[]
    ).map(([x, y]): Offset => [x * step, y * step]);
  };
  /** Touching the marker from each side, outwards from the drawing first. */
  const besideOffsets = (box: Box): Offset[] => {
    const dx = Math.sign(box.left + box.width / 2 - (host.left + host.width / 2)) || 1;
    const dy = Math.sign(box.top + box.height / 2 - (host.top + host.height / 2)) || -1;
    const x = box.width / 2 + 10 * step;
    const y = box.height / 2 + 10 * step;
    return [
      [0, dy * y],
      [0, -dy * y],
      [dx * x, 0],
      [-dx * x, 0],
      [dx * x, dy * y],
      [-dx * x, dy * y],
      [dx * x, -dy * y],
      [-dx * x, -dy * y],
    ];
  };
  /** Around the marker, touching its square: outwards from the drawing first, the corners last. */
  const aroundMarker = (box: Box, [mx, my]: Offset): Offset[] => {
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const dx = Math.sign(cx - (host.left + host.width / 2)) || 1;
    const dy = Math.sign(cy - (host.top + host.height / 2)) || -1;
    const reach = (MARKER_HALF + 3) * step;
    const x = box.width / 2 + reach;
    const y = box.height / 2 + reach;
    const corner = (box.width / 2 + reach / 2) * 1;
    const cornerY = box.height / 2 + reach / 2;
    return (
      [
        [0, dy * y],
        [0, -dy * y],
        [dx * x, 0],
        [-dx * x, 0],
        [dx * corner, dy * cornerY],
        [-dx * corner, dy * cornerY],
        [dx * corner, -dy * cornerY],
        [-dx * corner, -dy * cornerY],
      ] as Offset[]
    ).map(([ox, oy]): Offset => [mx + ox - cx, my + oy - cy]);
  };
  /** How far the marker's square is from the box: 0 when they touch. */
  const apart = (box: Box, [mx, my]: Offset): number => {
    const half = MARKER_HALF * step;
    const gx = Math.max(box.left - (mx + half), mx - half - (box.left + box.width), 0);
    const gy = Math.max(box.top - (my + half), my - half - (box.top + box.height), 0);
    return Math.hypot(gx, gy);
  };
  // Beyond this the chip is no longer beside its marker, and a line shows whose it is.
  const joined = 7 * step;
  const leaderToMarker = (box: Box, [mx, my]: Offset): Leader | null => {
    if (apart(box, [mx, my]) <= joined) return null;
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const distance = Math.hypot(mx - cx, my - cy);
    const ux = (mx - cx) / distance;
    const uy = (my - cy) / distance;
    const edge =
      Math.min(
        Math.abs(ux) > 1e-6 ? box.width / 2 / Math.abs(ux) : Infinity,
        Math.abs(uy) > 1e-6 ? box.height / 2 / Math.abs(uy) : Infinity,
      ) +
      1 * step;
    return { x: ux * edge, y: uy * edge, length: Math.max(0, distance - edge - 6 * step), angle: Math.atan2(uy, ux) };
  };
  // Complete concentric rings: looking nearly along a height can project its midpoint and both
  // endpoints into the same small screen region.
  const extended: Offset[] = [];
  for (const ring of [28, 40, 52, 64, 80]) {
    for (let i = 0; i < 16; i += 1) {
      const radius = ring * step;
      const angle = (i * Math.PI) / 8;
      extended.push([Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))]);
    }
  }
  const clampedOffset = (box: Box): Offset => {
    const left = host.left + INSET;
    const right = hostRight - INSET;
    const top = host.top + INSET;
    const bottom = hostBottom - INSET;
    const x = box.left < left ? left - box.left : box.left + box.width > right ? right - (box.left + box.width) : 0;
    const y = box.top < top ? top - box.top : box.top + box.height > bottom ? bottom - (box.top + box.height) : 0;
    return [x, y];
  };

  // Beyond this the label has left its marker and needs a line back to it.
  const displaced = 28 * step;
  const leaderOf = ([x, y]: Offset, box: Box): Leader | null => {
    const distance = Math.hypot(x, y);
    if (distance <= displaced) return null;
    const ux = -x / distance;
    const uy = -y / distance;
    const edge =
      Math.min(
        Math.abs(ux) > 1e-6 ? box.width / 2 / Math.abs(ux) : Infinity,
        Math.abs(uy) > 1e-6 ? box.height / 2 / Math.abs(uy) : Infinity,
      ) +
      2 * step;
    return { x: ux * edge, y: uy * edge, length: Math.max(0, distance - edge), angle: Math.atan2(uy, ux) };
  };

  /** The first offset that keeps the chip on the canvas and clear of everything placed before it. */
  const tryPlace = (base: Box, offsets: readonly Offset[]): { offset: Offset; box: Box } | null => {
    for (const offset of offsets) {
      const box = shifted(base, offset);
      if (!inside(box) || overlaps(box)) continue;
      return { offset, box };
    }
    return null;
  };

  const results: LabelResult[] = [];
  for (const request of requests) {
    const previous: Offset[] = !('previous' in request) || !request.previous ? [] : [request.previous];
    let base = request.base;
    let compact = false;
    let placed: { offset: Offset; box: Box } | null = null;
    let hidden = false;

    if (request.kind === 'point' && request.marker) {
      // A chip with its coordinates: beside its own marker, or without the coordinate row; far away only when
      // neither fits, and then with a line back to the marker. It never stands on its own marker.
      const marker = request.marker;
      const near = (offset: Offset, box: Box): boolean => apart(shifted(box, offset), marker) <= joined;
      placed = tryPlace(base, [...previous.filter((offset) => near(offset, base)), ...aroundMarker(base, marker)]);
      if (!placed && request.compactBase) {
        compact = true;
        base = request.compactBase();
        placed = tryPlace(base, [...previous.filter((offset) => near(offset, base)), ...aroundMarker(base, marker), ...candidates(base)]);
      }
      placed ??= tryPlace(base, extended);
      if (!placed) {
        // Crowded past any free place: clear of the marker at least.
        const offset = aroundMarker(base, marker).find((candidate) => !covers(shifted(base, candidate))) ?? aroundMarker(base, marker)[0];
        placed = { offset, box: shifted(base, offset) };
      }
      yieldToMarkers = false;
      occupied.push(placed.box);
      results.push({ id: request.id, offset: placed.offset, compact, hidden: false, leader: leaderToMarker(placed.box, marker) });
      continue;
    }
    if (request.kind === 'point') {
      placed = tryPlace(base, [...previous, ...(request.beside ? besideOffsets(base) : []), ...candidates(base)]);
      if (!placed && request.compactBase) {
        compact = true;
        base = request.compactBase();
        placed = tryPlace(base, candidates(base));
      }
      placed ??= tryPlace(base, extended);
      if (!placed) {
        const offset = candidates(base).at(-1) ?? [0, 0];
        placed = { offset, box: shifted(base, offset) };
      }
    } else if (request.kind === 'anchored') {
      yieldToMarkers = true;
      avoided = request.avoid ?? [];
      const clamped = clampedOffset(base);
      placed = tryPlace(base, [
        ...previous,
        ...(request.preferred ?? []),
        ...candidates(base),
        ...extended,
        ...(request.fallback ?? []),
        clamped,
        [clamped[0] - 18 * step, clamped[1]],
        [clamped[0] + 18 * step, clamped[1]],
        [clamped[0], clamped[1] - 18 * step],
        [clamped[0], clamped[1] + 18 * step],
      ]);
      // Clamping into the canvas is the deterministic last resort — a plane corner may be outside
      // the camera even though the labelled plane crosses the visible drawing.
      placed ??= { offset: clamped, box: shifted(base, clamped) };
      yieldToMarkers = false;
      avoided = [];
    } else if (request.kind === 'tick') {
      yieldToMarkers = true;
      placed = tryPlace(base, [[0, 0]]);
      yieldToMarkers = false;
      hidden = placed === null;
    } else {
      // The axis letter is offset by the same shifts as a point's label: an axis end may hold a
      // vertex or a base centre, and it must not sit right on them.
      placed = tryPlace(base, candidates(base));
      hidden = placed === null;
    }

    if (placed) occupied.push(placed.box);
    results.push({
      id: request.id,
      offset: placed?.offset ?? [0, 0],
      compact,
      hidden,
      leader: placed ? leaderOf(placed.offset, placed.box) : null,
    });
  }
  return results;
}

/**
 * Where to move a length label: across the line, outwards from the drawing first.
 *
 * A step away from the centre of the figure taken in space does not help a line: the direction that
 * leads outwards may be the one the camera looks along, and then the number keeps lying on the very
 * line it measures. Where the line points on screen is known only at layout time, hence here.
 * `a` and `b` are the line's ends on screen, relative to the canvas; `label` is the chip's size.
 */
export function measureOffsets(
  canvas: { width: number; height: number },
  a: Offset,
  b: Offset,
  label: { width: number; height: number },
  step: number,
): Offset[] {
  if (canvas.width <= 0 || canvas.height <= 0) return [];
  const [ax, ay] = a;
  const [bx, by] = b;
  const length = Math.hypot(bx - ax, by - ay);
  // A line pointing at the viewer degenerates to a dot: it has no across.
  if (length < 1) return [];
  const nx = -(by - ay) / length;
  const ny = (bx - ax) / length;
  const outward = nx * ((ax + bx) / 2 - canvas.width / 2) + ny * ((ay + by) / 2 - canvas.height / 2) >= 0 ? 1 : -1;
  // How far across is «clear of the line»: half the extent of the label itself along that direction,
  // and a couple of pixels more. A short number beside a horizontal edge steps aside by its own
  // height; a long one across a diagonal has to step by most of its width, or a corner of it would
  // still lie on the line.
  const gap = (label.width * Math.abs(nx) + label.height * Math.abs(ny)) / 2 + 5 * step;
  return [gap, gap + 14 * step].flatMap((distance): Offset[] => [
    [nx * outward * distance, ny * outward * distance],
    [-nx * outward * distance, -ny * outward * distance],
  ]);
}
