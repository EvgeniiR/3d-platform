import type { Vec } from '../../geometry/vec';
import type { Theme } from '../engine/topic';

/** The rectangle of the canvas a view is fitted to, in CSS pixels. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Pixels of the rect per pixel of the composition at 1080: what stands in the picture has this scale, not that of the screen. */
  readonly k: number;
}

/** Where the camera stands: around a target, at a half height of the frame, through a lens. */
export interface View {
  readonly az: number;
  readonly el: number;
  readonly fov: number;
  readonly H: number;
  readonly t: Vec;
}

/** One group of the coloured shadows of the sheet: plain, then the two accents. */
export type ShadowGroup = 0 | 1 | 2;

/** A rod in space and its traced shadow. `da`, `db`: depth at its ends, 0 far to 1 near. */
export interface Rod {
  readonly a: Vec;
  readonly b: Vec;
  readonly r: number;
  readonly sr: number;
  readonly color: number;
  readonly alpha: number;
  readonly shadow: number;
  readonly group: ShadowGroup;
  readonly cue: number;
  readonly ao: number;
  readonly da?: number;
  readonly db?: number;
}

export interface Ball {
  readonly c: Vec;
  readonly r: number;
  readonly color: number;
  readonly alpha: number;
  readonly shadow: number;
  readonly d?: number;
  readonly cue?: number;
}

/** A stroke on the sheet. `full`: the length of the whole stroke, while it is still growing. */
export interface Ink {
  readonly a: Vec;
  readonly b: Vec;
  readonly w: number;
  readonly alpha: number;
  readonly color: number;
  readonly full?: number;
  readonly dash?: number;
}

/** A thin line in space, of constant width in pixels at 1080. */
export interface Ribbon {
  readonly a: Vec;
  readonly b: Vec;
  readonly from: readonly [color: number, alpha: number];
  readonly to: readonly [color: number, alpha: number];
  readonly w: number;
}

/** A translucent plate swept by an edge along the rays. */
export interface Plate {
  readonly a: Vec;
  readonly b: Vec;
  readonly ap: Vec;
  readonly bp: Vec;
  readonly alpha: number;
  readonly fade: number;
  readonly color: number;
}

/** What the sheet and the air need from a frame: all of it numbers, none of it a Three.js object. */
export interface SheetFrame {
  /** The unit direction to the sun. */
  readonly s: Vec;
  /** xyz: the direction to the sun (w = 0) or the lamp position (w = 1). */
  readonly light: readonly [number, number, number, number];
  readonly lampPos: Vec | null;
  readonly lampR2: number;
  readonly lit: number;
  readonly ambient: number;
  shadowOf(point: Vec): Vec;
  readonly rods: readonly Rod[];
  readonly balls: readonly Ball[];
  readonly ink: readonly Ink[];
  readonly ribbons: readonly Ribbon[];
  readonly sheets: readonly Plate[];
}

/** The colours of the two rooms. `back` is what the sheet lies on: the sheet reads as a separate object in both. */
export interface Palette {
  readonly paper: number;
  readonly gain: number;
  readonly grid: number;
  readonly margin: number;
  readonly ink: number;
  readonly shadow: number;
  readonly ray: number;
  readonly rayLow: number;
  readonly copper: number;
  readonly far: number;
  readonly verm: number;
  readonly teal: number;
  readonly tealRod: number;
  readonly redRod: number;
  readonly amberRod: number;
  readonly veil: number;
  readonly back: number;
  readonly ambient: number;
  readonly drop: number;
  readonly ambTint: Vec;
  readonly sunTint: Vec;
}

export const PALETTES: Readonly<Record<Theme, Palette>> = {
  dark: {
    paper: 0xfffbf1,
    gain: 0.86,
    grid: 0xc4d4ec,
    margin: 0xeeb0aa,
    ink: 0x1c3aa9,
    shadow: 0x0b1020,
    ray: 0xffd27a,
    rayLow: 0xdd5a00,
    copper: 0xf0a070,
    far: 0x4a2f28,
    verm: 0xe0261a,
    teal: 0x0a86b4,
    tealRod: 0x5cc8ee,
    redRod: 0xff5a48,
    amberRod: 0xffa21f,
    veil: 0xffe2c4,
    back: 0x0f1115,
    ambient: 0.06,
    drop: 0,
    ambTint: [0.62, 0.72, 1.0],
    sunTint: [1.0, 0.975, 0.93],
  },
  light: {
    paper: 0xfffdf7,
    gain: 1,
    grid: 0xc4d4ec,
    margin: 0xeeb0aa,
    ink: 0x1c3aa9,
    shadow: 0x1a1f2e,
    ray: 0xb84400,
    rayLow: 0xb84400,
    copper: 0xc97a3c,
    far: 0xd8bfa8,
    verm: 0xc81e14,
    teal: 0x08749e,
    tealRod: 0x08749e,
    redRod: 0xc81e14,
    amberRod: 0xc85a00,
    veil: 0xc26a3a,
    back: 0xcfc8ba,
    ambient: 0.05,
    drop: 0.42,
    ambTint: [0.86, 0.9, 1.0],
    sunTint: [1.0, 0.985, 0.95],
  },
};
