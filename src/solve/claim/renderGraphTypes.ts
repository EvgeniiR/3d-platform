import type { V3 } from '../../math/vec3';
import type { PlaneRef } from '../../model/planeRef';
import type { Cue, Pt, SolutionStep } from '../types';

/** Presentation identity only; the payload and its mathematical validation belong to the method. */
export interface RenderApplication {
  readonly id: string;
  /** At most one point per application; multi-point blocks contain ordered applications. */
  readonly introduces: readonly string[];
}

/**
 * A method's checked graph, with stable semantic signatures and transitive ancestry.
 * Source admission, point/symbol ancestry and pedagogical cost are checked before this boundary.
 * Neither a graph nor a rendered block is a mathematical certificate.
 */
export interface RenderGraph<A extends RenderApplication> {
  readonly applications: ReadonlyMap<string, A>;
  readonly dependencies: ReadonlyMap<string, ReadonlySet<string>>;
  readonly signatures: ReadonlyMap<string, string>;
  /** Keys of the mathematical structure alone, independent of how lines and planes were written; for choices, not for identity. */
  readonly orderKeys?: ReadonlyMap<string, string>;
  readonly order: readonly string[];
  readonly introductions: ReadonlyMap<string, string>;
  readonly ancestry: ReadonlyMap<string, ReadonlySet<string>>;
  readonly cost: number;
  /** Method-owned restrictions, also applied when validating an externally supplied plan. */
  readonly checkIntroductions: (applications: readonly string[], grouped: boolean) => void;
}

export interface RenderPoint {
  readonly origin: 'given' | 'auxiliary';
  readonly name?: string;
  readonly preferredName?: string;
  readonly parents: readonly string[];
}

/** Method-owned identity evidence is checked before presentation; the kernel checks allocation and exact given-target coherence. */
export interface RenderPointAlias {
  readonly point: string;
  readonly target: string;
  readonly owner: string;
}
/** Presentation-only aliases already announced or performed; inactive worksheet labels remain reserved. */
export interface RenderNamePins {
  readonly points: Readonly<Record<string, string>>;
  readonly reserved?: readonly string[];
}

export interface RenderScene {
  readonly namePins?: RenderNamePins;
  readonly pointAliases?: readonly RenderPointAlias[];
  readonly points: Readonly<Record<string, RenderPoint>>;
  readonly positions: Readonly<Record<string, V3>>;
  readonly planes: Readonly<
    Record<
      string,
      {
        readonly ref: Readonly<PlaneRef>;
        /** Present only for a plane actually defined through these points, in display order. */
        readonly through?: readonly string[];
      }
    >
  >;
  readonly reservedNames: readonly string[];
}

export interface GraphRenderBlock<A> {
  readonly id: string;
  readonly applications: readonly A[];
  readonly dependsOn: readonly string[];
  readonly defines?: string;
  readonly definedPoints?: readonly string[];
  /** Explicit policy merge; every fragment must visit its application in order. */
  readonly grouped?: true;
}

export interface GraphRenderPlan<A> {
  readonly blocks: readonly GraphRenderBlock<A>[];
  readonly cost: number;
}

/** Method closures retain their own checked proof; the kernel has no proof-language parameter. */
export interface GraphRenderPolicy<A> {
  readonly id: string;
  /** Nonnegative safe integer preference, used only among dependency-ready blocks. */
  priority?(applications: readonly A[]): number;
  partition?(): readonly (readonly string[])[] | null;
  group?(blocks: readonly GraphRenderBlock<A>[]): readonly (readonly string[])[];
  split(block: GraphRenderBlock<A>): readonly (readonly string[])[];
}

export interface GraphRenderOptions<A> {
  readonly anchors: ReadonlySet<string>;
  /** Whether an inline application first tries its latest preceding anchor. Default true. */
  readonly inlineToAncestor?: (application: A) => boolean;
  readonly requestedGroups?: readonly (readonly string[])[];
  readonly policy?: GraphRenderPolicy<A>;
}

export interface GraphNamingContext {
  readonly names: Readonly<Record<string, string>>;
  readonly sectionOrder?: readonly string[];
  /** A checked point-triple spelling for the supporting plane of a perpendicular angle. */
  readonly perpendicularCarrier?: ReturnType<typeof import('./perpendicularCarrierReading').checkedPerpendicularCarrier>;
  readonly prismChordComparison?: import('./hexagonalPrismChordReading').HexagonalPrismChordReading;
  point(id: string): Pt;
  plane(id: string): readonly Pt[];
  planeRef(id: string): Readonly<PlaneRef>;
  forApplication(id: string): GraphNamingContext;
}

interface GraphBlockText {
  readonly title: string;
  readonly lines: readonly string[];
  readonly note: string;
  readonly cues: readonly Cue[];
  /** Every point named in prose, formulas or cues, by semantic ID. */
  readonly uses: readonly string[];
}
export type GraphBlockTemplate<A> = (block: GraphRenderBlock<A>, context: GraphNamingContext) => GraphBlockText;

export interface GraphRenderedProof {
  readonly steps: readonly SolutionStep[];
  readonly names: Readonly<Record<string, string>>;
  readonly diagnostics: Readonly<Record<string, readonly string[]>>;
  /** Existing method-owned alias evidence, exposed only after the rendering boundary validates it. */
  readonly pointAliases?: readonly RenderPointAlias[];
  /** Proposed mathematical display content; independent checking grants its authority. */
  readonly semanticExplanation?: import('./semanticExplanationTypes').SemanticExplanation;
  /** Locale is a formatting input, outside mathematical explanation identity. */
  readonly semanticLocale?: import('../../i18n/locale').AppLocale;
  /** The checked section contour in the order shared with the public answer. */
  readonly sectionOrder?: readonly string[];
}
