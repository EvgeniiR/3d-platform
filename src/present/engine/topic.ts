import type { Tier } from './tier';
import type { Action, State } from './timeline';

export type Theme = 'dark' | 'light';

/** The part of the page a stage draws on. The shell owns these elements and leaves their contents to the stage. */
export interface StageMounts {
  readonly canvas: HTMLCanvasElement;
  /** Words tied to a point of the scene. */
  readonly labels: HTMLElement;
  /** The table: the elements of `ui/Rail`. */
  readonly rail: HTMLElement;
  /** Above everything: what flies from the scene into the table. */
  readonly top: HTMLElement;
  /** The picture no longer matches and must be drawn again. */
  invalidate(): void;
  /** Apply a discrete selection to the interactive frame. */
  choose?(set: State): void;
}

/** Something of the scene the hand can take. */
export interface Grip {
  /** The values the hand asks for at this pixel. */
  move(x: number, y: number): State;
  /** Where the hand has come to rest: the values it stops on, and the answer true of them. */
  settle(held: State): { readonly held: State; readonly answer: string | null };
}

/**
 * A stage reconstructs the picture from the current frame and step. The player exposes hands only
 * at an interactive rest and redraws when the frame changes or the picture is invalidated.
 */
export interface Stage {
  resize(width: number, height: number, pixelRatio: number): void;
  draw(state: State, step: string, canDrag: boolean, branch?: string): void;
  /** What the hand would take at this pixel of this state, in a step that allows it. */
  grab(x: number, y: number, step: string, state: State): Grip | null;
  /** The hand is on what it took, which shows it. */
  hand(on: boolean): void;
  dispose(): void;
}

export type PresentationText = string | { source: string; values: readonly (string | number)[] };

interface InteractiveExplanation {
  /** The conclusion for the configuration the teacher has chosen or finished dragging. */
  selectedAnswer?(state: State): PresentationText;
}

export interface Step extends InteractiveExplanation {
  readonly id: string;
  /** Index into `Topic.parts`. */
  readonly part: number;
  readonly question: string;
  readonly actions: readonly Action[];
  /** Complete initial frame for a first step that can be entered from the part navigation. */
  readonly entry?: State;
  /** A part starts at its first question when selected. Linear playback includes the setup. */
  readonly entryAtQuestion?: true;
  /** This step completes the route. Its following steps are reached through their part buttons. */
  readonly end?: boolean;
  /** At rest the teacher may take the scene by hand. */
  readonly drag?: boolean;
  /** Ids of `Topic.branches` offered once this step is at rest. */
  readonly branches?: readonly string[];
}

/** A side path played over the resting frame of its step. */
export interface Branch extends InteractiveExplanation {
  /** A symbolic explanation can return at once. A geometric demonstration normally rewinds. */
  readonly returnMode?: 'direct';
  readonly label: string;
  readonly question: string;
  readonly actions: readonly Action[];
  /** At the end of the investigation the teacher may interact with its frame. */
  readonly drag?: boolean;
}

/** A row is a property, which arrives in the table during the show. */
export interface TableRow {
  readonly id: string;
  readonly name: string;
  /** It carries a mark with its numbers, not only its name. */
  readonly marked?: boolean;
  /** Its two values stand as a ratio, with no arrow: nothing here changes. */
  readonly ratio?: boolean;
  /** The one exception to the row, always under it once it has come. */
  readonly note?: string;
  /** A small drawing beside a name that has no numbers: the same before-and-after the marked rows have. */
  readonly drawing?: 'shape' | 'crossing';
}

interface TableColumn {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly TableRow[];
}

export interface Table {
  /** The subject of the table, always in sight above it. */
  readonly condition: string;
  readonly columns: readonly TableColumn[];
}

/** One authored presentation. All words are Russian message sources, translated at display time. */
export interface Topic {
  readonly title: string;
  readonly parts: readonly string[];
  readonly guide?: {
    readonly prerequisites: string;
    readonly outcomes: string;
  };
  /** The state before the first step: every value any action may set. */
  readonly base: State;
  readonly steps: readonly Step[];
  readonly branches: Readonly<Record<string, Branch>>;
  readonly table: Table;
  /** Where the last step leads: an address of the workspace, as a hash. */
  readonly workspace?: string;
  createStage(mounts: StageMounts, theme: Theme, tier: Tier): Stage;
}
