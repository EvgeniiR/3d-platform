/** Closed value-free school vocabulary. These descriptions carry no source, proof or prefix authority. */
import type { Claim, Cycle, LineRef, ProofSnapshot, RuleBinding, Square, Triple } from '../claim/types';

export const NATIVE_SECTION_EXPLORATION_PROFILE = 'native-section-area-exploration-v1' as const;
export const NATIVE_SECTION_EXPLORATION_ACTIONS = 'native-section-school-actions-v1' as const;
export type NativeSectionAreaMethod = 'rectangle' | 'fan' | 'partition';
export interface NativeSectionAreaIntent {
  readonly kind: 'section-area';
  readonly areaMethod: NativeSectionAreaMethod;
}
export type NativeSectionGoal =
  | { readonly kind: 'segment-length'; readonly segment: LineRef }
  | { readonly kind: 'triangle-area'; readonly triangle: Triple }
  | { readonly kind: 'polygon-area'; readonly cycle: Cycle }
  | { readonly kind: 'section-area'; readonly plane: Triple; readonly cycle: Cycle }
  | { readonly kind: 'point-in-plane' | 'point-not-in-plane'; readonly point: string; readonly plane: Triple }
  | { readonly kind: 'line-in-plane' | 'direction-in-plane' | 'line-perpendicular-plane'; readonly line: LineRef; readonly plane: Triple }
  | { readonly kind: 'noncollinear'; readonly triangle: Triple }
  | {
      readonly kind: 'parallel-directions' | 'orthogonal-directions' | 'equal-directed-segments' | 'equal-length';
      readonly first: LineRef;
      readonly second: LineRef;
    }
  | { readonly kind: 'convex-polygon'; readonly cycle: Cycle }
  | { readonly kind: 'polygon-shape'; readonly cycle: Cycle; readonly property: 'parallelogram' | 'rectangle' }
  | { readonly kind: 'section-boundary'; readonly plane: Triple; readonly cycle: Cycle }
  | { readonly kind: 'polygon-partition'; readonly cycle: Cycle; readonly parts: readonly Cycle[] };
export type NativeSectionGeometricWitness =
  | { readonly kind: 'point'; readonly point: string }
  | { readonly kind: 'line'; readonly line: LineRef }
  | { readonly kind: 'plane'; readonly plane: Triple }
  | { readonly kind: 'triangle'; readonly triangle: Triple }
  | { readonly kind: 'polygon'; readonly cycle: Cycle }
  | { readonly kind: 'box'; readonly bottom: Square; readonly top: Square }
  | { readonly kind: 'edge-placement'; readonly point: string; readonly edge: LineRef }
  | { readonly kind: 'fan'; readonly cycle: Cycle; readonly triangles: readonly Triple[] }
  | { readonly kind: 'partition'; readonly cycle: Cycle; readonly parts: readonly Cycle[] };
export type NativeSectionSchoolTheorem =
  | 'given-edge-length'
  | 'box-relations'
  | 'defining-plane-membership'
  | 'line-through-two-points'
  | 'noncollinear-from-plane'
  | 'pythagoras'
  | 'pythagoras-leg'
  | 'congruent-right-triangles'
  | 'equal-segment-length'
  | 'normal-to-plane-direction'
  | 'native-face-separation'
  | 'plane-defining-points'
  | 'native-face-membership'
  | 'contained-direction'
  | 'parallel-membership'
  | 'parallelogram'
  | 'rectangle'
  | 'section-boundary'
  | 'right-triangle-area'
  | 'heron-area'
  | 'polygon-partition'
  | 'polygon-area-fan'
  | 'polygon-area-partition'
  | 'rectangle-area'
  | 'section-area-transfer';
export type NativeSectionAction =
  | {
      readonly kind: 'school-theorem';
      readonly theorem: NativeSectionSchoolTheorem;
      readonly target: NativeSectionGoal;
      readonly requires: readonly NativeSectionGoal[];
      readonly witnesses: readonly NativeSectionGeometricWitness[];
    }
  | {
      readonly kind: 'section-area-method';
      readonly method: NativeSectionAreaMethod;
      readonly target: Extract<NativeSectionGoal, { kind: 'section-area' }>;
      readonly requires: readonly NativeSectionGoal[];
      readonly witnesses: readonly NativeSectionGeometricWitness[];
    };
export interface NativeSectionExplorationLanguage {
  readonly profile: typeof NATIVE_SECTION_EXPLORATION_PROFILE;
  readonly actions: typeof NATIVE_SECTION_EXPLORATION_ACTIONS;
  readonly goal: NativeSectionGoal;
  readonly action: NativeSectionAction;
}
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const line = (input: LineRef): LineRef => (compare(input[0], input[1]) <= 0 ? [input[0], input[1]] : [input[1], input[0]]);
const triangle = (input: Triple): Triple => [...input].sort(compare) as unknown as Triple;
function cycle(input: Cycle): Cycle {
  const variants = [input, [...input].reverse()].flatMap((order) =>
    order.map((_, index) => [...order.slice(index), ...order.slice(0, index)]),
  );
  return variants.sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b)))[0] ?? [];
}
function freezeDescription<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  const copied = Array.isArray(value)
    ? value.map((item) => freezeDescription(item))
    : Object.fromEntries(Object.entries(value).map(([field, item]) => [field, freezeDescription(item)]));
  return Object.freeze(copied) as T;
}
function directedPair(first: LineRef, second: LineRef): readonly [LineRef, LineRef] {
  const reversed: readonly [LineRef, LineRef] = [
    [first[1], first[0]],
    [second[1], second[0]],
  ];
  const variants: readonly (readonly [LineRef, LineRef])[] = [[first, second], [second, first], reversed, [reversed[1], reversed[0]]];
  return [...variants].sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b)))[0];
}
function plane(snapshot: Pick<ProofSnapshot, 'planes'>, id: string): Triple | undefined {
  const record = snapshot.planes[id];
  return record && 'triple' in record ? triangle(record.triple) : undefined;
}
/** Exact values and archive identities are deliberately absent from every returned description. */
function goalDescription(snapshot: Pick<ProofSnapshot, 'planes'>, claim: Claim): NativeSectionGoal | undefined {
  switch (claim.kind) {
    case 'length-sq':
      return { kind: 'segment-length', segment: line(claim.segment) };
    case 'triangle-area-sq':
      return { kind: 'triangle-area', triangle: triangle(claim.triangle) };
    case 'polygon-area-sq':
      return { kind: 'polygon-area', cycle: cycle(claim.cycle) };
    case 'noncollinear':
      return { kind: 'noncollinear', triangle: triangle(claim.triangle) };
    case 'convex-polygon':
      return { kind: 'convex-polygon', cycle: cycle(claim.cycle) };
    case 'shape':
      return claim.property === 'parallelogram' || claim.property === 'rectangle'
        ? { kind: 'polygon-shape', cycle: cycle(claim.cycle), property: claim.property }
        : undefined;
    case 'polygon-partition':
      return {
        kind: 'polygon-partition',
        cycle: cycle(claim.cycle),
        parts: claim.parts.map(cycle).sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
      };
    case 'parallel-directions':
    case 'orthogonal-directions':
    case 'equal-length': {
      const pair = [line(claim.first), line(claim.second)].sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b)));
      return { kind: claim.kind, first: pair[0], second: pair[1] };
    }
    case 'equal-directed-segments': {
      const pair = directedPair(claim.first, claim.second);
      return { kind: claim.kind, first: pair[0], second: pair[1] };
    }
    case 'section-area-sq': {
      const p = plane(snapshot, claim.plane);
      return p ? { kind: 'section-area', plane: p, cycle: cycle(claim.cycle) } : undefined;
    }
    case 'section-boundary': {
      const p = plane(snapshot, claim.plane);
      return p ? { kind: 'section-boundary', plane: p, cycle: cycle(claim.cycle) } : undefined;
    }
    case 'in-plane':
    case 'not-in-plane': {
      const p = plane(snapshot, claim.plane);
      return p ? { kind: claim.kind === 'in-plane' ? 'point-in-plane' : 'point-not-in-plane', point: claim.point, plane: p } : undefined;
    }
    case 'line-in-plane':
    case 'direction-in-plane':
    case 'line-perp-plane': {
      const p = plane(snapshot, claim.plane);
      return p
        ? { kind: claim.kind === 'line-perp-plane' ? 'line-perpendicular-plane' : claim.kind, line: line(claim.line), plane: p }
        : undefined;
    }
    default:
      return undefined;
  }
}
export function nativeSectionGoal(snapshot: Pick<ProofSnapshot, 'planes'>, claim: Claim): NativeSectionGoal | undefined {
  return freezeDescription(goalDescription(snapshot, claim));
}
/** Value-free geometric identity only; the provider separately authenticates the current source and goal role. */
export function nativeSectionGoalKey(goal: NativeSectionGoal): string {
  return JSON.stringify(goal);
}
const THEOREMS = {
  'source.admit': 'given-edge-length',
  'definition.box': 'box-relations',
  'incidence.definition': 'defining-plane-membership',
  'incidence.line-in-plane': 'line-through-two-points',
  'incidence.noncollinear-plane': 'noncollinear-from-plane',
  'metric.pythagoras': 'pythagoras',
  'metric.pythagoras-leg': 'pythagoras-leg',
  'metric.congruent-right-triangles': 'congruent-right-triangles',
  'metric.equal-segment': 'equal-segment-length',
  'perpendicular.plane-direction': 'normal-to-plane-direction',
  'position.native-outside': 'native-face-separation',
  'section.plane-definition': 'plane-defining-points',
  'section.native-face': 'native-face-membership',
  'section.direction-contained': 'contained-direction',
  'section.parallel-membership': 'parallel-membership',
  'section.parallelogram': 'parallelogram',
  'section.shape': 'rectangle',
  'section.boundary': 'section-boundary',
  'area.right-triangle': 'right-triangle-area',
  'area.heron': 'heron-area',
  'section.polygon-partition': 'polygon-partition',
  'section.area-fan': 'polygon-area-fan',
  'section.area-partition': 'polygon-area-partition',
  'section.area-rectangle': 'rectangle-area',
  'section.area-goal': 'section-area-transfer',
} as const satisfies Partial<Record<RuleBinding['kind'], NativeSectionSchoolTheorem>>;
function geometry(
  snapshot: Pick<ProofSnapshot, 'planes' | 'figure'>,
  binding: RuleBinding,
): readonly NativeSectionGeometricWitness[] | undefined {
  const p = (id: string): NativeSectionGeometricWitness | undefined => {
    const value = plane(snapshot, id);
    return value ? { kind: 'plane', plane: value } : undefined;
  };
  switch (binding.kind) {
    case 'source.admit':
      return [];
    case 'definition.box':
      return snapshot.figure?.kind === 'box' ? [{ kind: 'box', bottom: snapshot.figure.bottom, top: snapshot.figure.top }] : undefined;
    case 'incidence.definition':
      return binding.carrier.kind === 'plane' && p(binding.carrier.plane)
        ? [{ kind: 'point', point: binding.point }, p(binding.carrier.plane)!]
        : undefined;
    case 'incidence.line-in-plane':
      return p(binding.plane) ? [{ kind: 'line', line: binding.line }, p(binding.plane)!] : undefined;
    case 'incidence.noncollinear-plane':
      return p(binding.plane) ? [{ kind: 'triangle', triangle: binding.triangle }, p(binding.plane)!] : undefined;
    case 'metric.pythagoras':
    case 'metric.pythagoras-leg':
      return [
        { kind: 'triangle', triangle: [binding.at, binding.a, binding.b] },
        { kind: 'point', point: binding.at },
      ];
    case 'metric.congruent-right-triangles':
      return [
        { kind: 'triangle', triangle: binding.first },
        { kind: 'triangle', triangle: binding.second },
        { kind: 'point', point: binding.first[0] },
        { kind: 'point', point: binding.second[0] },
      ];
    case 'metric.equal-segment':
      return [
        { kind: 'line', line: binding.first },
        { kind: 'line', line: binding.second },
      ];
    case 'perpendicular.plane-direction':
      return p(binding.plane)
        ? [{ kind: 'line', line: binding.normal }, { kind: 'line', line: binding.line }, p(binding.plane)!]
        : undefined;
    case 'position.native-outside':
      return p(binding.plane)
        ? [{ kind: 'point', point: binding.point }, { kind: 'polygon', cycle: binding.face }, p(binding.plane)!]
        : undefined;
    case 'section.plane-definition':
      return p(binding.plane) ? [p(binding.plane)!] : undefined;
    case 'section.native-face':
      return p(binding.plane) ? [{ kind: 'polygon', cycle: binding.cycle }, p(binding.plane)!] : undefined;
    case 'section.direction-contained':
      return p(binding.plane) ? [{ kind: 'line', line: binding.line }, p(binding.plane)!] : undefined;
    case 'section.parallel-membership':
      return p(binding.plane)
        ? [
            { kind: 'point', point: binding.point },
            { kind: 'point', point: binding.through },
            { kind: 'line', line: binding.direction },
            p(binding.plane)!,
          ]
        : undefined;
    case 'section.parallelogram':
      return [{ kind: 'polygon', cycle: binding.cycle }];
    case 'section.shape':
      return binding.property === 'rectangle' ? [{ kind: 'polygon', cycle: binding.cycle }] : undefined;
    case 'section.boundary':
      return p(binding.plane)
        ? [
            p(binding.plane)!,
            { kind: 'polygon', cycle: binding.cycle },
            ...binding.placements.map(({ point, edge }): NativeSectionGeometricWitness => ({ kind: 'edge-placement', point, edge })),
            ...binding.faces.map((face): NativeSectionGeometricWitness => ({ kind: 'polygon', cycle: face })),
          ]
        : undefined;
    case 'area.right-triangle':
      return [
        { kind: 'triangle', triangle: binding.triangle },
        { kind: 'point', point: binding.rightVertex },
      ];
    case 'area.heron':
      return [{ kind: 'triangle', triangle: binding.triangle }];
    case 'section.polygon-partition':
    case 'section.area-partition':
      return [{ kind: 'partition', cycle: binding.cycle, parts: binding.parts }];
    case 'section.area-fan':
      return [{ kind: 'fan', cycle: binding.cycle, triangles: binding.triangles }];
    case 'section.area-rectangle':
      return [{ kind: 'polygon', cycle: binding.cycle }];
    case 'section.area-goal':
      return p(binding.plane) ? [p(binding.plane)!, { kind: 'polygon', cycle: binding.cycle }] : undefined;
    default:
      return undefined;
  }
}
/** Describe one already checked theorem. An unknown port/schema has no generic fallback. */
export function nativeSectionTheoremAction(
  snapshot: Pick<ProofSnapshot, 'planes' | 'figure'>,
  binding: RuleBinding,
  selected: Claim,
  premises: readonly Claim[],
): NativeSectionAction | undefined {
  const theorem = Object.hasOwn(THEOREMS, binding.kind) ? THEOREMS[binding.kind as keyof typeof THEOREMS] : undefined;
  const target = nativeSectionGoal(snapshot, selected),
    requires = premises.map((claim) => nativeSectionGoal(snapshot, claim)),
    witnesses = geometry(snapshot, binding);
  return theorem && target && witnesses && requires.every((goal) => goal !== undefined)
    ? freezeDescription({ kind: 'school-theorem' as const, theorem, target, requires, witnesses })
    : undefined;
}
/** The registered two-application macro describes the actual area producer followed by its section goal. */
export function nativeSectionAreaMethodAction(
  snapshot: Pick<ProofSnapshot, 'planes' | 'figure'>,
  goal: Extract<RuleBinding, { kind: 'section.area-goal' }>,
  area: RuleBinding,
  selected: Claim,
  premises: readonly Claim[],
): NativeSectionAction | undefined {
  const method =
    area.kind === 'section.area-rectangle'
      ? 'rectangle'
      : area.kind === 'section.area-fan'
        ? 'fan'
        : area.kind === 'section.area-partition'
          ? 'partition'
          : undefined;
  if (selected.kind !== 'section-area-sq' || selected.plane !== goal.plane) return undefined;
  const target = nativeSectionGoal(snapshot, selected),
    requires = premises.map((claim) => nativeSectionGoal(snapshot, claim)),
    witnesses = geometry(snapshot, area),
    goalWitness = geometry(snapshot, goal);
  return method &&
    target?.kind === 'section-area' &&
    witnesses &&
    goalWitness &&
    requires.every((item) => item !== undefined) &&
    JSON.stringify(cycle(goal.cycle)) === JSON.stringify(target.cycle) &&
    'cycle' in area &&
    JSON.stringify(cycle(area.cycle)) === JSON.stringify(target.cycle)
    ? freezeDescription({ kind: 'section-area-method' as const, method, target, requires, witnesses: [...goalWitness, ...witnesses] })
    : undefined;
}
/** A provider may use this after certifying the full schema and original consumed-role correspondence. */
export function nativeSectionActionChoiceKey(action: NativeSectionAction): string {
  return JSON.stringify(action);
}
/** Parsing describes an intent only; neither a parsed method nor its text supplies proof authority. */
export function parseNativeSectionAreaIntent(value: unknown): NativeSectionAreaIntent | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return undefined;
  const fields = Object.getOwnPropertyDescriptors(value);
  if (
    Reflect.ownKeys(fields).length !== 2 ||
    !('kind' in fields) ||
    !('areaMethod' in fields) ||
    !('value' in fields.kind) ||
    !('value' in fields.areaMethod)
  )
    return undefined;
  return fields.kind.value === 'section-area' && ['rectangle', 'fan', 'partition'].includes(fields.areaMethod.value)
    ? Object.freeze({ kind: 'section-area', areaMethod: fields.areaMethod.value as NativeSectionAreaMethod })
    : undefined;
}
