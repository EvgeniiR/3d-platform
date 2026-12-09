/** Persisted requests for choices, never computed evidence or publication authority. */
import type { Claim, Placement, PlaneRecord, PointDefinition, ProofContext, RuleBinding } from '../claim/types';
import type { RouteCode } from '../routes';
import type { Rad } from '../../math/rad';

/** Stable mathematical owner identity independent of the current discovery backend. */
export const ANGLE_ARGUMENT_OWNER = 'ordinary.angle.acyclic-v1' as const;
export const LEGACY_ARGUMENT_PROFILE = 'ordinary-school-argument-v1' as const;
export const ARGUMENT_PROFILE = 'ordinary-school-argument-v2' as const;
export const TRACE_SECTION_ARGUMENT_PROFILE = 'ordinary-trace-section-argument-v1' as const;
export const ARGUMENT_LIMITS = Object.freeze({ bytes: 65536, nodes: 128, ports: 2048, depth: 24, string: 1024, entries: 8192 });
export const ARGUMENT_KINDS = [
  'angle-lines',
  'angle-line-plane',
  'angle-planes',
  'dihedral-edge',
  'distance-point-line',
  'distance-point-plane',
  'distance-skew-lines',
  'segment-length',
  'segment-ratio',
  'triangle-area',
  'tetrahedron-volume',
  'solid-volume',
  'solid-surface-area',
  'volume-ratio',
  'polyhedron-kind',
  'prove-lines-parallel',
  'prove-line-plane-parallel',
  'prove-planes-parallel',
  'prove-lines-skew',
  'lines-position',
  'prove-segments-concurrent',
  'prove-lines-perpendicular',
  'prove-line-plane-perpendicular',
  'prove-planes-perpendicular',
  'section',
  'section-kind',
  'segment-plane-ratio',
  'segment-plane-length',
] as const;
export type ArgumentKind = (typeof ARGUMENT_KINDS)[number];
export interface ExactLiteral {
  readonly terms: readonly { readonly r: string; readonly n: string; readonly d: string }[];
}
/** Exact literals occur only where an original binding or relative definition chooses them. */
export type StoredValue<T> = T extends Rad
  ? ExactLiteral
  : T extends readonly unknown[]
    ? { readonly [K in keyof T]: StoredValue<T[K]> }
    : T extends object
      ? { readonly [K in keyof T]: StoredValue<T[K]> }
      : T;
export type StoredBinding = StoredValue<RuleBinding>;
export type OutputRole = { [K in Claim['kind']]: Omit<Extract<Claim, { kind: K }>, 'value' | 't' | 'scale' | 'terms'> }[Claim['kind']];
export type StoredDefinition = StoredValue<PointDefinition>;
export type ArgumentFamily =
  | 'point-line'
  | 'point-plane'
  | 'skew'
  | 'solid'
  | 'angle'
  | 'measure'
  | 'position'
  | 'perpendicular'
  | 'section'
  | 'part'
  | 'classification'
  | 'trace-measure';
export interface ArgumentOwner {
  readonly family: ArgumentFamily;
  /** Stable auxiliary names for a selected argument; authored source labels are read fresh. */
  readonly names?: readonly { readonly point: string; readonly name: string }[];
  readonly plan: string;
  readonly argument: string;
  readonly requiredChapters: readonly 'volumes'[];
  readonly points: readonly string[];
  readonly givenDefinitions: readonly { readonly id: string; readonly definition: StoredDefinition }[];
  readonly auxiliaries: readonly { readonly id: string; readonly definition: StoredDefinition }[];
  readonly planes: readonly (
    { readonly id: string; readonly triple: readonly [string, string, string] } | { readonly id: string; readonly definition: PlaneRecord }
  )[];
  readonly sources: readonly { readonly id: string; readonly role: OutputRole; readonly origin: string }[];
  readonly section?: { readonly goalCorners: readonly Placement[] };
}
interface ArgumentPort {
  readonly producer: number;
  readonly output: number;
}
export interface ArgumentNode {
  readonly rule: StoredBinding['kind'];
  readonly revision: number;
  readonly binding: StoredBinding;
  readonly premises: readonly ArgumentPort[];
  /** Complete ordered bundle, including every unconsumed cooutput. */
  readonly outputs: readonly OutputRole[];
  readonly introduces: readonly string[];
}
export type StoredTraceSectionInstruction = readonly [
  binding: StoredBinding,
  revision: number,
  premisePorts: readonly number[],
  outputs: readonly OutputRole[],
  introduces: readonly string[],
];
export interface ArgumentChoices {
  readonly profile: typeof ARGUMENT_PROFILE | typeof LEGACY_ARGUMENT_PROFILE;
  readonly kind: ArgumentKind;
  readonly context: ProofContext;
  readonly route: RouteCode | null;
  readonly selectedRoute?: RouteCode;
  readonly sourceFingerprint: string;
  readonly owner: ArgumentOwner;
  readonly nodes: readonly ArgumentNode[];
  readonly root: ArgumentPort;
  readonly goal: OutputRole;
}
interface PackedTraceSectionIntent extends Omit<ArgumentChoices, 'profile' | 'nodes'> {
  readonly profile: typeof TRACE_SECTION_ARGUMENT_PROFILE;
  readonly identifiers: readonly string[];
  readonly nodes: readonly [];
  readonly program: readonly StoredTraceSectionInstruction[];
}
export type StoredArgumentIntent = ArgumentChoices | PackedTraceSectionIntent;
export type ArgumentParseResult =
  | { readonly status: 'ready'; readonly intent: StoredArgumentIntent; readonly bytes: number }
  | { readonly status: 'invalid' | 'capacity' | 'unsupported'; readonly reason: string };
