/** Persisted requests for choices, never computed evidence or publication authority. */
import type { Claim, PointDefinition, ProofContext, RuleBinding } from '../claim/types';

export const ARGUMENT_PROFILE = 'ordinary-school-argument-v1' as const;
export const ARGUMENT_LIMITS = Object.freeze({ bytes: 65536, nodes: 128, ports: 2048, depth: 24, string: 1024, entries: 8192 });
export type ArgumentKind = 'distance-point-plane' | 'solid-volume';
export interface ExactLiteral {
  readonly terms: readonly { readonly r: string; readonly n: string; readonly d: string }[];
}
type StructuralRule =
  | 'source.admit'
  | 'definition.box'
  | 'definition.prism'
  | 'definition.regular-base'
  | 'incidence.definition'
  | 'incidence.affine'
  | 'construction.midpoint'
  | 'metric.pythagoras'
  | 'area.base-altitude'
  | 'area.equilateral'
  | 'volume.base-height'
  | 'distance.from-volume'
  | 'section.area-rectangle'
  | 'regular.side-altitude'
  | 'incidence.line-in-plane'
  | 'incidence.point-on-contained-line'
  | 'perpendicular.plane-direction'
  | 'area.right-triangle'
  | 'area.heron'
  | 'regular.centre'
  | 'pyramid.height-direction'
  | 'pyramid.stated-height'
  | 'solid.pyramid-volume';
export type StoredBinding =
  | Extract<RuleBinding, { kind: StructuralRule }>
  | (Omit<Extract<RuleBinding, { kind: 'construction.division' }>, 't'> & { readonly t: ExactLiteral });
type RoleKind =
  | 'length-sq'
  | 'triangle-area-sq'
  | 'tetra-volume-sq'
  | 'solid-volume-sq'
  | 'distance-sq'
  | 'polygon-area-sq'
  | 'regular-polygon'
  | 'polygon-centre'
  | 'square'
  | 'division'
  | 'in-plane'
  | 'on-line'
  | 'line-in-plane'
  | 'orthogonal-directions'
  | 'parallel-directions'
  | 'equal-directed-segments'
  | 'line-perp-plane';
export type OutputRole = { [K in RoleKind]: Omit<Extract<Claim, { kind: K }>, 'value' | 't'> }[RoleKind];
export type StoredDefinition =
  | Extract<PointDefinition, { kind: 'midpoint' | 'foot-line' | 'foot-plane' }>
  | (Omit<Extract<PointDefinition, { kind: 'division' }>, 't'> & { readonly t: ExactLiteral });
export interface ArgumentOwner {
  readonly family: 'point-plane' | 'solid';
  readonly plan: string;
  readonly argument: string;
  readonly requiredChapters: readonly 'volumes'[];
  readonly points: readonly string[];
  readonly givenDefinitions: readonly { readonly id: string; readonly definition: StoredDefinition }[];
  readonly auxiliaries: readonly { readonly id: string; readonly definition: StoredDefinition }[];
  readonly planes: readonly { readonly id: string; readonly triple: readonly [string, string, string] }[];
  readonly sources: readonly { readonly id: string; readonly role: OutputRole; readonly origin: string }[];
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
export interface StoredArgumentIntent {
  readonly profile: typeof ARGUMENT_PROFILE;
  readonly kind: ArgumentKind;
  readonly context: ProofContext;
  readonly route: null;
  readonly sourceFingerprint: string;
  readonly owner: ArgumentOwner;
  readonly nodes: readonly ArgumentNode[];
  readonly root: ArgumentPort;
  readonly goal: OutputRole;
}
export type ArgumentParseResult =
  | { readonly status: 'ready'; readonly intent: StoredArgumentIntent; readonly bytes: number }
  | { readonly status: 'invalid' | 'capacity' | 'unsupported'; readonly reason: string };
