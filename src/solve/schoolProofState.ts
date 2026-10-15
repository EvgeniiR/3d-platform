import { type Rad, radDiv, radFromInt, radFromRat } from '../math/rad';
import { rat } from '../math/rational';
import { type V3 } from '../math/vec3';
import type { Scene } from '../model/types';
import { type Pt, type SolutionStep } from './types';

/**
 * The record of a `SchoolProof` and the values its modules share: the points, facts and divisions it
 * has accumulated, and the template lists the proof supports.
 */

/**
 * The templates whose definitions the geometric and volume arguments know: the general
 * bodies do not imply these regularity and perpendicularity premises; their general
 * metric questions are solved by coordinates instead (D-091).
 */
export const SCHOOL_PROOF_TEMPLATES = ['cube', 'box', 'prism', 'pyramid', 'tetrahedron', 'octahedron'] as const;
/**
 * The general bodies deliberately seed no metric facts here. Their supported similarity
 * arguments derive the required base area and height from the selected template givens
 * in `similarityBodySchool.ts` (`SchoolProof`'s `general` option).
 */
export const GENERAL_PROOF_TEMPLATES = [
  'parallelepiped',
  'general-prism',
  'parallelogram-pyramid',
  'general-triangular-pyramid',
  'general-tetrahedron',
] as const;

/** What a seeded length measures: the merge identity and the title the class reads. */
export interface Dimension {
  code: string;
  title: string;
  plural?: string;
}
export interface LengthFact {
  a: Pt;
  b: Pt;
  sq: Rad;
  steps: SolutionStep[];
}
export interface Division {
  a: Pt;
  b: Pt;
  t: Rad;
  steps: SolutionStep[];
}
export const HALF = radDiv(radFromInt(1), radFromInt(2))!;
export const TWO = radFromInt(2);
export const ZERO = radFromInt(0);
export const radRatio = (n: number, d: number): Rad => radFromRat(rat(BigInt(n), BigInt(d)));
export const QUARTER = radRatio(1, 4);
export const MINUS_ONE = radFromInt(-1);
/**
 * Everything a proof writes while it argues, in one place so that an attempt can be tried on a copy
 * (`SchoolProof.fork`) and kept or thrown away whole. What stays outside is fixed once the proof is
 * built: the figure, its vertices and the scene the premises came from.
 */
export interface ProofState {
  /** The points of the proof, the auxiliary ones an argument builds after the figure's own. */
  points: Pt[];
  facts: Map<string, LengthFact>;
  divisions: Map<string, Division>;
  transferredLengths: Map<string, { a: Pt; b: Pt; steps: SolutionStep[] }>;
  aliases: Map<string, { point: Pt; steps: SolutionStep[] }>;
  alternatives: Map<string, Division[]>;
  /*
   * The bare step `divide` writes for a point it has just built, kept per point so that a
   * theorem landing on the same point can take its place. Only auxiliary points are here:
   * a point the statement gives keeps the step that says so.
   */
  construction: Map<string, SolutionStep>;
  /**
   * Ids of the steps that only restate what the statement gives: a point defined as a
   * midpoint or a ratio of a segment, and the plane a point of such a line belongs to.
   * The graph keeps them so that every premise stays derived or given (D-091), but the
   * printed solution omits them (`solveSchool`): the class has the statement in front of
   * it, and each step that relies on the fact says it in its own sentence.
   */
  statedIds: Set<string>;
  /** Points the statement itself defines as a midpoint or a ratio of a segment. */
  givenPoints: Set<string>;
  baseCenters: Map<string, Pt[]>;
  centerDefinitions: Map<string, SolutionStep[]>;
  serial: number;
  // Proof premises are local, but auxiliary identifiers belong to the whole drawing.
  reservedNames: Set<string>;
  /** Auxiliary names handed out, in the order they were handed out (`closeNameGaps`). */
  allocatedNames: string[];
  reservedIds: Set<string>;
  /** Steps that state the length of a part of a segment as a share of it (`CN = ½·CC₁`), which a step using the length may say in its own lines. */
  shareSteps: Set<string>;
  /**
   * Right angles a step has already stated inside its own lines (the Pythagorean step folds the
   * figure's premise into itself), so that a later step about the same angle cites that step
   * instead of saying the premise again.
   */
  rightStated: { at: Pt; rays: [Pt, Pt]; step: SolutionStep }[];
  /** The scene the premises are read from; a centre the task names is added to it when the proof needs it. */
  source: Scene;
  /**
   * Similarities the construction has already proved (`recordSimilarity`): a length that is a proved share of
   * another is said to follow from them, not proved again backwards.
   */
  similarities: RecordedSimilarity[];
  /** Parallels the construction drew and the step that drew them: a later step that needs one cites that step. */
  constructed: { ends: [V3, V3, V3, V3]; step: SolutionStep }[];
  /** Ids of the steps that state a right angle by the inscribed angle on a diameter: the one right angle of the figure that is not its definition. */
  inscribed: Set<string>;
}
/** `|first| = k·|second|` by a similarity the step proved; the triangles are named for the note. */
export interface RecordedSimilarity {
  first: [V3, V3];
  second: [V3, V3];
  k: Rad;
  step: SolutionStep;
  triangles: [string, string];
  /** The two triangles stand in one angle and the segment is the line joining points of its sides: a midline at `k = ½`. */
  shared: boolean;
}
export function emptyState(source: Scene): ProofState {
  return {
    points: [],
    facts: new Map(),
    divisions: new Map(),
    transferredLengths: new Map(),
    aliases: new Map(),
    alternatives: new Map(),
    construction: new Map(),
    statedIds: new Set(),
    givenPoints: new Set(),
    baseCenters: new Map(),
    centerDefinitions: new Map(),
    serial: 0,
    reservedNames: new Set(),
    allocatedNames: [],
    reservedIds: new Set(),
    shareSteps: new Set(),
    rightStated: [],
    source,
    similarities: [],
    constructed: [],
    inscribed: new Set(),
  };
}
/**
 * A copy that shares no collection and no object that is written in place with the original.
 * A division is rewritten in place when a point gets a second witness (`registerDivision`), so
 * it is copied itself; every other value is replaced, never edited, once it is stored.
 */
export function cloneState(state: ProofState): ProofState {
  const division = (d: Division): Division => ({ ...d });
  return {
    ...state,
    points: [...state.points],
    facts: new Map(state.facts),
    divisions: new Map([...state.divisions].map(([id, d]) => [id, division(d)] as const)),
    transferredLengths: new Map(state.transferredLengths),
    aliases: new Map(state.aliases),
    alternatives: new Map([...state.alternatives].map(([id, list]) => [id, list.map(division)] as const)),
    construction: new Map(state.construction),
    statedIds: new Set(state.statedIds),
    givenPoints: new Set(state.givenPoints),
    baseCenters: new Map(state.baseCenters),
    centerDefinitions: new Map(state.centerDefinitions),
    reservedNames: new Set(state.reservedNames),
    allocatedNames: [...state.allocatedNames],
    reservedIds: new Set(state.reservedIds),
    shareSteps: new Set(state.shareSteps),
    rightStated: [...state.rightStated],
    similarities: [...state.similarities],
    constructed: [...state.constructed],
    inscribed: new Set(state.inscribed),
  };
}
