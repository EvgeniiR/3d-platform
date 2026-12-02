import { add, cross, dot, length, scale, sub, type Vec } from '../../../geometry/vec';
import { edgeKey, frontFaces, visibleEdgeKeys, type VisibleFace } from '../../../geometry/visible';
import type { State } from '../../engine/timeline';
import { clamp01, direction, mix, shadow } from '../../fx/geo';
import type { Ball, Ink, Palette, Plate, Ribbon, Rod, ShadowGroup, SheetFrame } from '../../stage/sheetFrame';
import { trapCross } from './claims';
import {
  CUBE_C,
  CUBE_E,
  CUBE_F,
  CUBE_NAMES,
  CUBE_V,
  HALF,
  HOME,
  PAGE,
  SUN_H,
  cubeCentre,
  discAt,
  lampOf,
  pyramidPoints,
  shadowPt,
  turned,
  type CubeVertex,
  type PyramidPoint,
} from './model';

/**
 * The frame: everything on the stage as a pure function of the state. Nothing here keeps a value
 * between calls, so that going back, a jump and the checks all see the same picture, and all of it
 * is plain numbers, so that the tests read the frame the renderer draws.
 */

/** The two bodies of the show: their plain rods and joints are drawn as copper. */
type Body = 'cube' | 'pyr';
export interface BodyRod extends Rod {
  readonly plain?: Body;
}
export interface BodyBall extends Ball {
  readonly plain?: Body;
}

/** What the question of a step is about, for the marks. */
interface Focus {
  ang?: { readonly v: Vec; readonly a: Vec; readonly b: Vec; readonly k: number };
  /** `c`: the middle of the body. A length that can change, which feeds its row of the table. */
  len?: { readonly a: Vec; readonly b: Vec; readonly c: Vec; readonly k: number };
  /** A length that is kept. */
  flat?: { readonly a: Vec; readonly b: Vec; readonly c: Vec; readonly k: number };
  mid?: { readonly a: Vec; readonly b: Vec; readonly k: number };
}

export interface Veil {
  readonly points: readonly Vec[];
  readonly alpha: number;
}
interface Chip {
  readonly at: Vec;
  readonly text: string;
  readonly tone: string;
  readonly alpha: number;
}
interface Fill {
  readonly key: 'fa' | 'fb';
  readonly at: readonly string[];
  readonly color: number;
  readonly alpha: number;
}
interface Label {
  readonly at: string;
  readonly text: string;
}

export interface Frame extends SheetFrame {
  readonly rods: readonly BodyRod[];
  readonly balls: readonly BodyBall[];
  /** The middle of the cube where it stands now. */
  readonly c0: Vec;
  /** Points by name: `A` on the body, `A'` its shadow, `lenMid` and the like where the row of a step starts from. */
  readonly points: Readonly<Record<string, Vec>>;
  /** The vertices the rays of the light pass through. */
  readonly vertices: readonly Vec[];
  readonly veils: readonly Veil[];
  readonly chips: readonly Chip[];
  readonly fills: readonly Fill[];
  readonly labels: readonly Label[];
  readonly focus: Focus;
  /** The cube as a solid body, with the outline of its shadow. */
  readonly solid: { readonly alpha: number; readonly outline: readonly Vec[]; readonly corners: Readonly<Record<CubeVertex, Vec>> } | null;
  /** The real crossing of the diagonals, which keeps its letter. */
  readonly realAt: { readonly p: Vec; readonly k: number } | null;
  /** The middle of the drawing of the pyramid: its letters stand outward from it. */
  readonly pyrMid: Vec | null;
}

const VISIBLE = 0.004;
/**
 * How far a body in the background sinks. Not further: on a projector the blacks are lifted, and past
 * this the cube is gone and the edge in focus floats in the dark with nothing to belong to.
 */
export const DIMMED = 0.42;
/** Period of the dashes of a hidden line. */
const DASH = 0.21;
/** Where the veils of the faces are lit from: a fixed eye, so that a face does not flicker with the camera. */
const VEIL_EYE = direction([Math.sin(-0.47), Math.sin(0.157), 0.87]);
const BEAD = 0xffffff;
/** The side of the mark of a right angle, on the sheet. */
const SQUARE = 0.2;
const FACE_FILL = 0x8fb4ff;

const axisOf = (a: CubeVertex, b: CubeVertex) => (CUBE_V[a][0] !== CUBE_V[b][0] ? 'x' : CUBE_V[a][1] !== CUBE_V[b][1] ? 'y' : 'z');
const DEPTH_EDGES = CUBE_E.filter(([a, b]) => axisOf(a, b) === 'z');
const middle = (a: Vec, b: Vec) => mix(a, b, 0.5);
/** How far inside the edge of the page a line drawn across it stops: it is drawn on the page, not off it. */
const PAGE_INSET = 0.3;
/** Where the line through `p` along the unit `d` enters and leaves the page, kept a little inside it; null if `p` is not inside. */
function acrossPage(p: Vec, d: Vec): readonly [Vec, Vec] | null {
  let lo = -Infinity;
  let hi = Infinity;
  const bounds = [
    [PAGE.x0 + PAGE_INSET, PAGE.x1 - PAGE_INSET],
    [PAGE.y0 + PAGE_INSET, PAGE.y1 - PAGE_INSET],
  ] as const;
  bounds.forEach(([min, max], k) => {
    if (Math.abs(d[k]) < 1e-12) return;
    const [t0, t1] = [(min - p[k]) / d[k], (max - p[k]) / d[k]];
    lo = Math.max(lo, Math.min(t0, t1));
    hi = Math.min(hi, Math.max(t0, t1));
  });
  return lo < 0 && hi > 0 ? [add(p, scale(d, lo)), add(p, scale(d, hi))] : null;
}
/**
 * The half width of the lines drawn across the page in `line` and `par`, a touch over the arrowheads of `par`. Thinner, a line across
 * the page is a hairline on a 1024 x 768 projector, where the page is about 60 pixels to the unit.
 */
export const PAR_LINE = 0.032;
const unitPart = (x: number) => clamp01(x);

interface Draft {
  readonly S: State;
  readonly C: Palette;
  /** The direction of a ray: towards the sun, not normalized. */
  readonly ray: Vec;
  readonly s: Vec;
  readonly lamp: Vec | null;
  readonly shadowOf: (p: Vec) => Vec;
  /** The start of a ray drawn by hand, above the body. */
  readonly sourceOf: (p: Vec) => Vec;
  readonly shift: Vec;
  readonly rods: BodyRod[];
  readonly balls: BodyBall[];
  readonly ink: Ink[];
  readonly ribbons: Ribbon[];
  readonly sheets: Plate[];
  readonly points: Record<string, Vec>;
  readonly veils: Veil[];
  readonly chips: Chip[];
  readonly fills: Fill[];
  readonly labels: Label[];
  readonly focus: Focus;
  vertices: readonly Vec[] | null;
  solid: Frame['solid'];
  realAt: Frame['realAt'];
  pyrMid: Vec | null;
  /** A focus is a brighter rod laid over the plain one, with a shadow of the same colour: what the question is about has one colour on the body and on the sheet. */
  over(a: Vec, b: Vec, color: number, group: ShadowGroup, k: number): void;
  ribbon(a: Vec, b: Vec, from: readonly [number, number], to: readonly [number, number], w: number): void;
}

function drawCube(f: Draft, c0: Vec): void {
  const { S, C, s, shift, shadowOf, over } = f;
  const home: Partial<Record<CubeVertex, Vec>> = {};
  const moved: Partial<Record<CubeVertex, Vec>> = {};
  for (const name of CUBE_NAMES) {
    const [x, y, z] = CUBE_V[name];
    const p = add(turned([x * HALF, y * HALF, z * HALF], S.turn), c0);
    home[name] = p;
    moved[name] = add(p, shift);
    f.points[name] = moved[name];
    f.points[`${name}'`] = shadowOf(p);
  }
  const W0 = home as Record<CubeVertex, Vec>;
  const W = moved as Record<CubeVertex, Vec>;
  const zs = CUBE_NAMES.map((name) => W0[name][2]);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  const depth = (p: Vec) => (p[2] - z0) / (z1 - z0);

  // From the sun the hidden edges are the ones the solid hides from any viewer there: the one rule of the product.
  const faces: VisibleFace[] = CUBE_F.map((names) => ({ ids: names, corners: names.map((name) => W0[name]) }));
  const seen = visibleEdgeKeys(faces, frontFaces(faces, c0, { kind: 'parallel', direction: scale(s, -1) }));

  // Strokes of the drawing: the visible edges first, the three hidden ones last, as a hand would.
  const order = CUBE_E.map(([a, b], edge) => ({ a, b, edge, hidden: !seen.has(edgeKey(a, b)) })).sort(
    (p, q) => Number(p.hidden) - Number(q.hidden),
  );
  const plain: BodyRod[] = [];
  order.forEach(({ a, b, edge, hidden }, i) => {
    const grown = unitPart(S.inkGrow - i);
    const replaced = 1 - grown * S.replace * (S.ink > 0.5 ? 1 : 0);
    // The two readings of a drawing without dashes: with one face in front, the three edges at the far vertex sink. Only while the
    // cube stands over its drawing: once it has gone into the sheet the tint only names the front face, and each hidden edge stays
    // full until its own beat turns it into dashes. Sunk there, all three would fade at once and jump back together at the last beat.
    const reading = S.solidK > 0 && S.slide < VISIBLE;
    const sunk = reading ? 1 - 0.8 * Math.max(a === 'D' || b === 'D' ? S.faceA : 0, a === 'B1' || b === 'B1' ? S.faceB : 0) : 1;
    // By edge, not by stroke: the copper lays the joints of a rod by its index, once.
    plain[edge] = {
      plain: 'cube',
      a: W[a],
      b: W[b],
      r: 0.05,
      sr: 0.042,
      color: C.copper,
      alpha: S.cube * (1 - DIMMED * S.dim),
      shadow: S.wire * (0.34 + 0.66 * (1 - S.dim)) * replaced * (1 - S.solid),
      group: 0,
      da: depth(W0[a]),
      db: depth(W0[b]),
      cue: 1,
      ao: 1,
    };
    if (S.ink > VISIBLE && grown > 0) {
      const pa = shadowOf(W0[a]);
      const pb = shadowOf(W0[b]);
      const full = length(sub(pa, pb));
      f.ink.push({ a: pa, b: mix(pa, pb, grown), full, dash: hidden ? DASH : 0, w: 0.03, alpha: S.ink * sunk, color: C.ink });
      if (hidden && S.solidK > 0) {
        const k = unitPart(S.solidK - (i - 9));
        if (k > 0) f.ink.push({ a: pa, b: mix(pa, pb, k), w: 0.03, alpha: S.ink * sunk, color: C.ink });
      }
    }
  });
  f.rods.push(...plain);
  for (const name of CUBE_NAMES) {
    f.balls.push({
      plain: 'cube',
      c: W[name],
      r: 0.092,
      color: C.copper,
      alpha: S.cube * (1 - DIMMED * S.dim),
      shadow: S.wire * (0.34 + 0.66 * (1 - S.dim)) * (1 - S.replace * (S.ink > 0.5 ? 1 : 0)) * (1 - S.solid),
      d: depth(W0[name]),
      cue: 1,
    });
  }

  // A depth edge, in the colour of what can change. Opposite the edge below on the body and in the drawing: at the rest
  // of the step both stand with their numbers. Any depth edge would say the same.
  if (S.fLen > VISIBLE) {
    over(W.B1, W.C1, C.redRod, 1, S.fLen);
    f.focus.len = { a: W.B1, b: W.C1, k: S.fLen, c: c0 };
    f.points.lenMid = shadowOf(middle(W.B1, W.C1));
  }
  // An edge parallel to the sheet, in the colour of what is kept: the row of the table stays with the edge above.
  if (S.fFlat > VISIBLE) {
    over(W.A, W.B, C.tealRod, 2, S.fFlat);
    f.focus.flat = { a: W.A, b: W.B, k: S.fFlat, c: c0 };
  }
  if (S.fAng > VISIBLE) {
    over(W.B, W.B1, C.redRod, 1, S.fAng);
    over(W.B, W.C, C.redRod, 1, S.fAng);
    f.focus.ang = { v: W.B, a: W.B1, b: W.C, k: S.fAng };
    f.points.angAt = shadowOf(W.B);
  }
  // The two faces parallel to the sheet: their shadows stay the same squares under every sun.
  if (S.fFace > VISIBLE) {
    const edges: readonly (readonly [CubeVertex, CubeVertex])[] = [
      ['D', 'C'],
      ['C', 'C1'],
      ['C1', 'D1'],
      ['D1', 'D'],
      ['A', 'B'],
      ['B', 'B1'],
      ['B1', 'A1'],
      ['A1', 'A'],
    ];
    // An arm of the angle of this step lies on one of them: there the angle keeps its colour, or the two would fight on one rod.
    for (const [a, b] of edges) over(W[a], W[b], C.tealRod, 2, a === 'B' && b === 'B1' ? S.fFace * (1 - S.fAng) : S.fFace);
    f.points.flatAt = shadowOf(middle(W.D, W.C1));
  }
  // Three points of one line. Level, across the cube: nothing like the diagonal that has just become a point.
  if (S.fLine > VISIBLE) {
    const l0 = middle(W.B, W.B1);
    const l1 = middle(W.D, W.D1);
    over(l0, l1, C.tealRod, 2, S.fLine);
    for (const t of [0.2, 0.5, 0.8]) {
      const p = mix(l0, l1, t);
      const q = shadowOf(p);
      f.balls.push({ c: p, r: 0.11, color: BEAD, alpha: S.fLine, shadow: 0 });
      f.ink.push({ a: q, b: q, w: 0.085, alpha: S.fLine, color: C.ink });
      f.ribbon(p, q, [C.ray, 0.75 * S.fLine], [C.rayLow, 0.9 * S.fLine], 1.5);
    }
    f.points.lineAt = shadowOf(middle(l0, l1));
    // The shadow of the whole line, grown from the middle out to the margins of the page: it passes the three marks under every sun.
    const along = sub(shadowOf(l1), shadowOf(l0));
    const m = shadowOf(middle(l0, l1));
    const span = S.lineTrace > VISIBLE && length(along) > 1e-6 ? acrossPage(m, direction(along)) : null;
    if (span)
      f.ink.push({ a: mix(m, span[0], S.lineTrace), b: mix(m, span[1], S.lineTrace), w: PAR_LINE, alpha: 0.9 * S.fLine, color: C.teal });
  }
  if (S.fPar > VISIBLE) {
    for (const [a, b] of DEPTH_EDGES) over(W[a], W[b], C.tealRod, 2, S.fPar);
    // One arrowhead on each shadow, all pointing the same way: the drawing's sign for parallel. Double ticks read as "equal".
    for (const [a, b] of DEPTH_EDGES) {
      const [near, far] = W[a][2] > W[b][2] ? [W[a], W[b]] : [W[b], W[a]];
      const sa = shadowOf(near);
      const sb = shadowOf(far);
      const d = direction(sub(sb, sa));
      const n: Vec = [-d[1], d[0], 0];
      const tip = add(middle(sa, sb), scale(d, 0.12));
      for (const k of [1, -1]) {
        f.ink.push({ a: tip, b: add(add(tip, scale(d, -0.2)), scale(n, 0.13 * k)), w: 0.03, alpha: S.fPar, color: C.teal });
      }
    }
    f.points.parAt = shadowOf(middle(W.B1, W.C1));
  }
  // The point each depth edge becomes under a sun along the edges, marked in the colour of the edges.
  if (S.parPoints > VISIBLE) {
    for (const [a, b] of DEPTH_EDGES) {
      const q = middle(shadowOf(W0[a]), shadowOf(W0[b]));
      f.ink.push({ a: q, b: q, w: 0.13, alpha: S.parPoints, color: C.teal });
    }
  }
  // The ray along each depth edge, from the depth of the disc to the point on the sheet. Seen from the main view the edges are short
  // and stand around the disc, not on it, so drawn out by eye they missed it and the light seemed to come from elsewhere: four long
  // parallel rays, the disc in their middle, say where the light comes from as the flood does. They pass beside the disc, not into
  // it, so unlike the ray of the diagonal their far ends are not hidden in its glow: faded out there they stopped in mid-air short of
  // it. They stay bright to the depth of the disc.
  if (S.parRays > VISIBLE) {
    const top = discAt(S)[2];
    for (const [a, b] of DEPTH_EDGES) {
      const near = W[a][2] > W[b][2] ? W[a] : W[b];
      const k = S.parRays;
      f.ribbon(add(near, scale(f.ray, top - near[2])), near, [C.ray, 0.7 * k], [C.ray, k], 1.6);
      f.ribbon(near, shadowOf(near), [C.ray, k], [C.rayLow, k], 1.6);
    }
  }
  // The trace of each whole ribbon: the line through the shadow of an edge, drawn from it outward to the margins of the page.
  // A short dash on a sheet says nothing about its direction; four lines across the page can be compared by eye. The line is
  // exact: it is the shadow of the whole line of the edge, and where two edges share a plane of rays their lines become one.
  if (S.parLines > VISIBLE) {
    for (const [a, b] of DEPTH_EDGES) {
      const sa = shadowOf(W0[a]);
      const sb = shadowOf(W0[b]);
      const along = sub(sb, sa);
      if (length(along) < 1e-6) continue;
      const m = middle(sa, sb);
      const span = acrossPage(m, direction(along));
      if (span) f.ink.push({ a: mix(m, span[0], S.parLines), b: mix(m, span[1], S.parLines), w: PAR_LINE, alpha: 0.9, color: C.teal });
    }
  }
  // A segment cut into four equal parts by parallel rays: Thales in one picture. The middle is the point of the question.
  // The diagonal of the near side face: a depth edge is short on the screen and the action would sit small in a corner.
  if (S.fMid > VISIBLE) {
    over(W.B, W.C1, C.amberRod, 0, S.fMid);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const p = mix(W.B, W.C1, t);
      const q = shadowOf(p);
      if (t !== 0.5) f.ribbon(p, q, [C.ray, 0.7 * S.fMid], [C.rayLow, 0.85 * S.fMid], 1.3);
      if (t === 0.25 || t === 0.75) {
        f.balls.push({ c: p, r: 0.08, color: BEAD, alpha: S.fMid, shadow: 0 });
        f.ink.push({ a: q, b: q, w: 0.055, alpha: S.fMid, color: C.ink });
      }
    }
    f.focus.mid = { a: W.B, b: W.C1, k: S.fMid };
    f.points.midAt = shadowOf(middle(W.B, W.C1));
  }
  if (S.fDiag > VISIBLE) over(W.D, W.B1, C.redRod, 1, S.fDiag);
  // The ray through the end of the diagonal nearer the sun, from the height of the disc to the sheet. While the sun walks it
  // leaves the diagonal at an angle and lands on one end of its red shadow; once the light runs along the diagonal it lies on the
  // rod from end to end and starts in the middle of the disc. Seen from the main view the diagonal points half at the camera and
  // is short on the screen, so without the ray the class took another, longer-looking diagonal for the one the light runs along.
  if (S.diagRay > VISIBLE) {
    const near = W.D[2] > W.B1[2] ? W.D : W.B1;
    const k = S.diagRay;
    f.ribbon(add(near, scale(f.ray, discAt(S)[2] - near[2])), near, [C.ray, 0.15 * k], [C.ray, k], 2.2);
    f.ribbon(near, shadowOf(near), [C.ray, k], [C.rayLow, k], 2.2);
  }
  // What the diagonal became: a point. It swells once, so that it does not pass for one more joint of the drawing.
  if (S.fPoint > VISIBLE) {
    const near = W.D[2] > W.B1[2] ? W.D : W.B1;
    f.balls.push({ c: near, r: 0.13 + 0.09 * Math.sin(Math.PI * S.fPoint), color: C.redRod, alpha: clamp01(S.fPoint * 4), shadow: 0 });
    const tag = add(shadowOf(c0), [0.62, 0.9, 0]);
    const shown = clamp01(S.fPoint * 2 - 1);
    f.ink.push({ a: shadowOf(c0), b: tag, w: 0.012, alpha: shown, color: C.verm });
    f.chips.push({ at: tag, text: 'точка', tone: 'red', alpha: shown });
  }
  // The name of the row leaves from a vertex of the hexagon, the lower right one at the rest of `hex`: the label of the point stands up
  // and to the right of the centre, and a name leaving the centre for the table on the right would cross it and its leader.
  f.points.hexAt = shadowOf(W0.B);

  // Under the sun the rays through the vertices are those of the light front; only the lamp's rays spread, so only they are drawn here.
  if (S.rays > VISIBLE && f.lamp) {
    for (const name of CUBE_NAMES) {
      f.ribbon(f.lamp, W[name], [C.ray, 0.12 * S.rays], [C.ray, 0.9 * S.rays], 1.5);
      f.ribbon(W[name], shadowOf(W0[name]), [C.ray, 0.8 * S.rays], [C.rayLow, 0.95 * S.rays], 1.5);
    }
  }
  f.vertices = CUBE_NAMES.map((name) => W0[name]);

  // The two skew diagonals, and the one ray that passes both.
  if (S.fTrap > VISIBLE) {
    over(W.A1, W.B, C.redRod, 1, S.fTrap);
    over(W.D, W.C1, C.tealRod, 2, S.fTrap);
    const { t, r } = trapCross(S.u, S.v);
    if (S.trapRay > VISIBLE && t >= 0 && t <= 1 && r >= 0 && r <= 1) {
      const X = mix(W.A1, W.B, t);
      const Y = mix(W.D, W.C1, r);
      const high = X[2] > Y[2] ? X : Y;
      const Z = shadowOf(X);
      const k = S.trapRay;
      f.points.crossAt = Z;
      f.ribbon(f.sourceOf(high), high, [C.ray, 0.1 * k], [C.ray, k], 2.2);
      f.ribbon(high, Z, [C.ray, k], [C.rayLow, k], 2.2);
      const beat = (from: number) => 0.09 * Math.sin(Math.PI * clamp01(S.fBeat - from));
      f.balls.push(
        { c: X, r: 0.1 + beat(0), color: C.redRod, alpha: k, shadow: 0 },
        { c: Y, r: 0.1 + beat(1), color: C.tealRod, alpha: k, shadow: 0 },
      );
    }
  }
  // Two diagonals that truly cross: the point stays whatever the sun does.
  if (S.real > VISIBLE) {
    over(W.A, W.C1, C.redRod, 1, S.real);
    over(W.B, W.D1, C.tealRod, 2, S.real);
    f.sheets.push({ a: W.A, b: W.B, ap: W.D1, bp: W.C1, alpha: 0.26 * S.real, fade: 1, color: C.tealRod });
    const O = middle(W.A, W.C1);
    const o = shadowOf(O);
    f.balls.push({ c: O, r: 0.12, color: BEAD, alpha: S.real, shadow: 0 });
    f.ink.push({ a: o, b: o, w: 0.09, alpha: S.real, color: C.ink });
    f.realAt = { p: o, k: S.real };
    f.ribbon(O, o, [C.ray, S.real], [C.rayLow, S.real], 2);
  }
  // Plates of rays swept by the four depth edges.
  if (S.plates > VISIBLE) {
    for (const [a, b] of DEPTH_EDGES) {
      f.sheets.push({ a: W[a], b: W[b], ap: shadowOf(W[a]), bp: shadowOf(W[b]), alpha: 0.34 * S.plates, fade: 0.75, color: C.tealRod });
    }
  }
  // The outline of the hexagon, side by side: six edges of the body itself, so it stays on its shadow.
  if (S.hexInk > VISIBLE) {
    const outline: readonly (readonly [CubeVertex, CubeVertex])[] = [
      ['A', 'A1'],
      ['A1', 'D1'],
      ['D1', 'C1'],
      ['C1', 'C'],
      ['C', 'B'],
      ['B', 'A'],
    ];
    outline.forEach(([a, b], i) => {
      const g = unitPart(S.hexInk - i);
      if (g > 0) over(W[a], mix(W[a], W[b], g), C.redRod, 1, 1);
    });
  }
  drawFronts(f, W);
  if (S.faceA > VISIBLE) f.fills.push({ key: 'fa', at: ["A'", "B'", "B1'", "A1'"], color: FACE_FILL, alpha: 0.7 * S.faceA });
  if (S.faceB > VISIBLE) f.fills.push({ key: 'fb', at: ["D'", "C'", "C1'", "D1'"], color: FACE_FILL, alpha: 0.7 * S.faceB });
  if (S.solid > VISIBLE) f.solid = { alpha: S.solid, outline: CUBE_NAMES.map((name) => shadowOf(W0[name])), corners: W };

  if (S.cube > 0.05 && S.solid < 0.5) {
    const centre = add(c0, shift);
    for (const names of CUBE_F) {
      const points = names.map((name) => W[name]);
      const facing = dot(direction(sub(scale(points.reduce(add), 0.25), centre)), VEIL_EYE);
      if (facing > 0.02) f.veils.push({ points, alpha: S.cube * (1 - 0.72 * S.dim) * 0.1 * Math.min(1, facing * 2) });
    }
  }
}

/** The front face of the cube: the one towards the sun in both places. */
const FRONT = ['A', 'B', 'B1', 'A1'] as const;

/**
 * The two cubes of one shadow. The first stays as a ghost where it stood, under the sun of the show;
 * each front face is marked with the square it lands on, in one colour: the same drawing, read two ways.
 */
function drawFronts(f: Draft, W: Record<CubeVertex, Vec>): void {
  const { S, C, over } = f;
  const first = (name: CubeVertex): Vec => {
    const [x, y, z] = CUBE_V[name];
    return add([x * HALF, y * HALF, z * HALF], CUBE_C);
  };
  if (S.ghost > VISIBLE) {
    for (const [a, b] of CUBE_E)
      f.rods.push({
        a: first(a),
        b: first(b),
        r: 0.034,
        sr: 0.03,
        color: C.copper,
        alpha: 0.5 * S.ghost,
        shadow: 0,
        group: 0,
        cue: 0,
        ao: 0,
      });
  }
  FRONT.forEach((name, i) => {
    const next = FRONT[(i + 1) % FRONT.length];
    if (S.frontA > VISIBLE) {
      f.rods.push({
        a: first(name),
        b: first(next),
        r: 0.06,
        sr: 0.03,
        color: C.tealRod,
        alpha: S.frontA,
        shadow: 0,
        group: 0,
        cue: 0,
        ao: 0,
      });
      f.ink.push({
        a: shadow(first(name), HOME[0], HOME[1]),
        b: shadow(first(next), HOME[0], HOME[1]),
        w: 0.05,
        alpha: S.frontA,
        color: C.teal,
      });
    }
    over(W[name], W[next], C.redRod, 1, S.frontB);
  });
}

const PYR = pyramidPoints();
const PYR_NAMES = Object.keys(PYR) as readonly PyramidPoint[];
const PYR_CORNERS = [PYR.A, PYR.B, PYR.C, PYR.S];
const PYR_CENTRE = scale(PYR_CORNERS.reduce(add), 0.25);
const PYR_FACES: readonly VisibleFace[] = [
  { ids: ['S', 'A', 'B'], corners: [PYR.S, PYR.A, PYR.B] },
  { ids: ['S', 'B', 'C'], corners: [PYR.S, PYR.B, PYR.C] },
  { ids: ['S', 'C', 'A'], corners: [PYR.S, PYR.C, PYR.A] },
  { ids: ['A', 'B', 'C'], corners: [PYR.A, PYR.B, PYR.C] },
];
const BASE_FACE = 3;

function drawPyramid(f: Draft): void {
  const { S, C, s, shift, shadowOf, over } = f;
  const zs = PYR_CORNERS.map((p) => p[2]);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  const depth = (p: Vec) => (p[2] - z0) / (z1 - z0);
  const moved: Partial<Record<PyramidPoint, Vec>> = {};
  for (const name of PYR_NAMES) {
    moved[name] = add(PYR[name], shift);
    f.points[name] = moved[name];
    f.points[`${name}'`] = shadowOf(PYR[name]);
  }
  const W = moved as Record<PyramidPoint, Vec>;
  const onSheet = (name: PyramidPoint) => shadowOf(PYR[name]);

  const front = frontFaces(PYR_FACES, PYR_CENTRE, { kind: 'parallel', direction: scale(s, -1) });
  const seen = visibleEdgeKeys(PYR_FACES, front);
  const dashOf = (a: PyramidPoint, b: PyramidPoint) => (seen.has(edgeKey(a, b)) ? 0 : DASH);
  const inner = 1 - S.pFade;
  // Each edge knows how far its stroke has come: where ink has traced the shadow, the shadow is gone, so no black shows through the gaps of a dashed line.
  const edge = (a: PyramidPoint, b: PyramidPoint, grown: number) => {
    f.rods.push({
      plain: 'pyr',
      a: W[a],
      b: W[b],
      r: 0.05,
      sr: 0.046,
      color: C.copper,
      alpha: S.pyr,
      shadow: S.pyrSh * (1 - grown),
      group: 0,
      da: depth(PYR[a]),
      db: depth(PYR[b]),
      cue: 1,
      ao: 1,
    });
  };
  const base = [0, 1, 2].map((i) => unitPart(S.pBase - i));
  const lateral = [0, 1, 2].map((i) => unitPart(S.pLat - i));
  const medians = [0, 1].map((i) => unitPart(S.pMed - i));
  if (S.fBase > VISIBLE) {
    over(W.A, W.B, C.tealRod, 2, S.fBase);
    over(W.B, W.C, C.tealRod, 2, S.fBase);
    over(W.C, W.A, C.tealRod, 2, S.fBase);
  }
  edge('A', 'B', base[0]);
  edge('B', 'C', base[1]);
  edge('C', 'A', base[2]);
  edge('S', 'A', lateral[0]);
  edge('S', 'B', lateral[1]);
  edge('S', 'C', lateral[2]);
  const thin = (a: PyramidPoint, b: PyramidPoint, g: number) => {
    if (g * inner > VISIBLE)
      f.rods.push({ a: W[a], b: W[b], r: 0.03, sr: 0.03, color: C.tealRod, alpha: S.pyr * g * inner, shadow: 0, group: 0, cue: 0, ao: 0 });
  };
  thin('B', 'M', medians[0]);
  thin('A', 'N', medians[1]);
  thin('S', 'O', S.pH);
  for (const name of ['A', 'B', 'C', 'S'] as const) {
    f.balls.push({
      plain: 'pyr',
      c: W[name],
      r: 0.09,
      color: C.copper,
      alpha: S.pyr,
      shadow: S.pyrSh * (name === 'S' ? 1 - lateral[0] : 1 - base[0]),
      d: depth(PYR[name]),
      cue: 1,
    });
  }
  for (const [name, g] of [
    ['M', S.pMid],
    ['N', S.pMid],
    ['O', S.pO],
  ] as const) {
    if (g * inner > VISIBLE) f.balls.push({ c: W[name], r: 0.085, color: C.tealRod, alpha: S.pyr * g * inner, shadow: 0 });
  }
  if (S.pyr > 0.05) {
    const centre = add(PYR_CENTRE, shift);
    for (const face of PYR_FACES) {
      const points = face.ids.map((name) => W[name as PyramidPoint]);
      let normal = direction(cross(sub(points[1], points[0]), sub(points[2], points[0])));
      if (dot(normal, sub(points[0], centre)) < 0) normal = scale(normal, -1);
      const facing = dot(normal, VEIL_EYE);
      if (facing > 0.02) f.veils.push({ points, alpha: S.pyr * 0.1 * Math.min(1, facing * 2) * inner });
    }
  }
  const stroke = (a: PyramidPoint, b: PyramidPoint, g: number, w = 0.03, dash = dashOf(a, b)) => {
    if (g <= VISIBLE) return;
    const p = onSheet(a);
    const q = onSheet(b);
    f.ink.push({ a: p, b: mix(p, q, g), full: length(sub(p, q)), w, alpha: S.pInk, color: C.ink, dash });
  };
  const dotAt = (name: PyramidPoint, g: number, w = 0.062, color = C.ink) => {
    if (g <= VISIBLE) return;
    const p = onSheet(name);
    f.ink.push({ a: p, b: p, w, alpha: S.pInk * Math.min(1, g * 3), color });
  };
  stroke('A', 'B', base[0]);
  stroke('B', 'C', base[1]);
  stroke('C', 'A', base[2]);
  stroke('S', 'A', lateral[0]);
  stroke('S', 'B', lateral[1]);
  stroke('S', 'C', lateral[2]);
  const inBase = front[BASE_FACE] ? 0 : DASH;
  stroke('B', 'M', medians[0], 0.022, inBase);
  stroke('A', 'N', medians[1], 0.022, inBase);
  stroke('O', 'S', S.pH, 0.022, DASH);
  if (base[0] > 0.5) dotAt('A', 1);
  if (base[0] > 0.98) dotAt('B', 1);
  if (base[1] > 0.98) dotAt('C', 1);
  dotAt('S', Math.max(S.pH > 0.98 ? 1 : 0, lateral[0]));
  // Under the points: the median is what O divides, and O is the answer to the step.
  if (S.two > VISIBLE) f.ink.push({ a: onSheet('B'), b: onSheet('M'), w: 0.036, alpha: S.two, color: C.teal });
  dotAt('M', S.pMid);
  dotAt('N', S.pMid);
  dotAt('O', S.pO, 0.08, C.verm);
  if (S.perp > VISIBLE) {
    const a = onSheet('A');
    const b = onSheet('B');
    const d = sub(onSheet('C'), a);
    const foot = add(a, scale(d, dot(sub(b, a), d) / dot(d, d)));
    f.ink.push({ a: b, b: mix(b, foot, S.perp), w: 0.03, alpha: 1, color: C.verm });
    f.ink.push({ a: foot, b: foot, w: 0.07, alpha: S.perp, color: C.verm });
    if (S.perpGap > VISIBLE) f.ink.push({ a: foot, b: mix(foot, onSheet('M'), S.perpGap), w: 0.05, alpha: 1, color: C.verm });
    // The mark of a right angle: on the sheared sheet the eye does not take it for one, and the argument starts from it.
    const along = scale(direction(d), SQUARE);
    const up = scale(direction(sub(b, foot)), SQUARE);
    const k = clamp01(S.perp * 4 - 3);
    if (k > VISIBLE) {
      f.ink.push({ a: add(foot, along), b: add(add(foot, along), up), w: 0.018, alpha: k, color: C.verm });
      f.ink.push({ a: add(add(foot, along), up), b: add(foot, up), w: 0.018, alpha: k, color: C.verm });
    }
  }
  if (S.pRise > VISIBLE && S.pRise < 1) {
    const k = Math.sin(Math.PI * S.pRise);
    f.balls.push({ c: mix(W.O, W.S, S.pRise), r: 0.1, color: C.tealRod, alpha: clamp01(k * 4), shadow: 0 });
    const at = mix(onSheet('O'), onSheet('S'), S.pRise);
    f.ink.push({ a: at, b: at, w: 0.08, alpha: clamp01(k * 4), color: C.teal });
  }
  if (S.pRay > VISIBLE) {
    for (const name of ['M', 'N'] as const) f.ribbon(W[name], onSheet(name), [C.ray, S.pRay], [C.rayLow, S.pRay], 2);
  }
  // Letters stay clear of the drawing at any sun: each is pushed outward from the middle of the shadow.
  f.pyrMid = onSheet('O');
  if (S.two > VISIBLE) {
    // The label stands on the line of the segment it is about, the median from B divided at O, past its end M: from anywhere on
    // the median a leader out of the base would cross one of its sides, and on its own line it leaves the base through M only.
    const on = onSheet('M');
    const tag = add(on, scale(direction(sub(onSheet('M'), onSheet('B'))), 1.1));
    f.ink.push({ a: on, b: tag, w: 0.012, alpha: S.two, color: C.teal });
    f.chips.push({ at: tag, text: '2 : 1', tone: 'teal', alpha: S.two });
  }
  const letter = (name: PyramidPoint, g: number) => {
    if (g > 0.5) f.labels.push({ at: `${name}'`, text: name });
  };
  letter('A', base[0]);
  letter('B', base[0]);
  letter('C', base[1]);
  letter('M', S.pMid);
  letter('N', S.pMid);
  letter('O', S.pO);
  letter('S', Math.max(S.pH, lateral[0]));
}

export function describe(S: State, C: Palette): Frame {
  const ray: Vec = [S.u, S.v, 1];
  const s = direction(ray);
  const c0 = cubeCentre(S);
  const lamp = lampOf(S, c0);
  const shadowOf = (p: Vec) => shadowPt(p, S.u, S.v, lamp);
  const zTop = c0[2] + SUN_H;
  const rods: BodyRod[] = [];
  const ribbons: Ribbon[] = [];
  const f: Draft = {
    S,
    C,
    ray,
    s,
    lamp,
    shadowOf,
    sourceOf: (p) => lamp ?? add(p, scale(ray, zTop - p[2])),
    shift: scale([-S.u, -S.v, -1], S.slide),
    rods,
    balls: [],
    ink: [],
    ribbons,
    sheets: [],
    points: {},
    veils: [],
    chips: [],
    fills: [],
    labels: [],
    focus: {},
    vertices: null,
    solid: null,
    realAt: null,
    pyrMid: null,
    over(a, b, color, group, k) {
      if (k > VISIBLE) rods.push({ a, b, r: 0.066, sr: 0.058, color, alpha: k, shadow: k, group, cue: 0, ao: 0 });
    },
    ribbon(a, b, from, to, w) {
      ribbons.push({ a, b, from, to, w });
    },
  };
  if (S.cube > VISIBLE || S.ink > VISIBLE || S.wire > VISIBLE) drawCube(f, c0);
  if (S.pyr > VISIBLE || S.pyrSh > VISIBLE || S.pBase > VISIBLE) drawPyramid(f);
  return {
    s,
    light: lamp ? [lamp[0], lamp[1], lamp[2], 1] : [s[0], s[1], s[2], 0],
    lampPos: lamp,
    lampR2: lamp ? length(sub(shadowOf(c0), lamp)) ** 2 : 1,
    lit: S.lit,
    ambient: C.ambient + (1 - C.ambient) * S.room,
    shadowOf,
    rods,
    balls: f.balls,
    ink: f.ink,
    ribbons,
    sheets: f.sheets,
    c0,
    points: f.points,
    // Without the cube the front has no use for vertices: the light has long arrived.
    vertices: f.vertices ?? [],
    veils: f.veils,
    chips: f.chips,
    fills: f.fills,
    labels: f.labels,
    focus: f.focus,
    solid: f.solid,
    realAt: f.realAt,
    pyrMid: f.pyrMid,
  };
}
