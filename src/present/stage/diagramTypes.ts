import type { Vec } from '../../geometry/vec';
import type { PresentationText } from '../engine/topic';
import type { State } from '../engine/timeline';

/** A topic chooses semantic colours. Each has its own contrast in the two rooms. */
export type Tone = 'ink' | 'muted' | 'copper' | 'teal' | 'red' | 'blue' | 'gold';
export type DiagramText = PresentationText;

/** A closed convex shell; each face lists its vertices in boundary order. */
export interface DiagramSolid {
  vertices: readonly Vec[];
  faces: readonly (readonly number[])[];
  tone?: Tone;
  /** Opacity of the whole body, including its visible and hidden edges. */
  opacity?: number;
  /** Multiplies the opacity of the face washes, leaving the boundary ink unchanged. */
  fillOpacity?: number;
}

export interface DiagramFace {
  points: readonly Vec[];
  tone?: Tone;
  opacity?: number;
  outline?: boolean;
}

export interface DiagramLine {
  points: readonly Vec[];
  tone?: Tone;
  width?: number;
  dashed?: boolean;
  hiddenBySolid?: boolean;
  opacity?: number;
  arrow?: boolean;
}

export interface DiagramPoint {
  at: Vec;
  tone?: Tone;
  radius?: number;
  opacity?: number;
}

export interface DiagramLabel {
  at: Vec;
  text: DiagramText;
  tone?: Tone;
  /** Shift from the projected anchor in nominal plate pixels, positive y downwards. */
  offset?: readonly [number, number];
  size?: number;
  opacity?: number;
}

export interface DiagramHand {
  /** Screen displacement since the press in fractions of the shorter view dimension. */
  dx: number;
  dy: number;
  /** The hand's parameter on the projected line, preserving the initial offset from the handle. */
  along(from: Vec, to: Vec): number;
  deltaAlong(from: Vec, to: Vec): number;
  /** The world point where the viewing ray meets the constrained plane. */
  onPlane(point: Vec, normal: Vec): Vec | null;
}

export interface DiagramHandle {
  at: Vec;
  label?: DiagramText;
  tone?: Tone;
  /** A partial state, measured from the figure at the press. */
  move(hand: DiagramHand, initial: State): State;
  settle?(state: State): { held: State; answer: string | null };
}

export interface DiagramView {
  /** Left, top, width and height as fractions of the space between the shell bands. */
  rect?: readonly [number, number, number, number];
  target?: Vec;
  /** Direction from the target towards the viewer, and the reference vertical (normally world z). */
  eye?: Vec;
  up?: Vec;
  /** Half the world extent along the shorter screen dimension of this view. */
  radius: number;
  /** Minimum visible horizontal world extent, for a wide construction or unfolded net. */
  minWidth?: number;
  solids?: readonly DiagramSolid[];
  faces?: readonly DiagramFace[];
  lines?: readonly DiagramLine[];
  points?: readonly DiagramPoint[];
  labels?: readonly DiagramLabel[];
  handles?: readonly DiagramHandle[];
}

export interface DiagramChoice {
  id: string;
  label: DiagramText;
  /** Partial state consisting of keys declared in the topic's base. */
  set: State;
  /** Read from the current frame state, for options that have a persistent selection. */
  selected?: boolean;
}

export interface DiagramChoiceGroup {
  label: DiagramText;
  options: readonly DiagramChoice[];
}

export interface DiagramFrame {
  views: readonly DiagramView[];
  /** Current readings, keyed by a row of the topic's table. Missing rows have no current reading. */
  rows?: Readonly<Record<string, DiagramText>>;
  instruction?: DiagramText;
  choices?: readonly DiagramChoiceGroup[];
}

export type DiagramAuthor = (state: State, step: string, branch?: string) => DiagramFrame;
