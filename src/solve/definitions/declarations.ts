/** Shared definition semantics. Discovery requests these declarations; original rule checkers authenticate them. */
import { definitionRefs, parseRatioParts } from '../../model/definitions';
import type { PointDef } from '../../model/types';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radAdd, radAsRat, radDiv, radFromRat, radSub } from '../../math/rad';
import { auxiliaryId, canonicalLine, compare, factKey, planeId, stableKey } from '../claim/identity';
import type {
  Claim,
  ClaimPattern,
  PlaneRecord,
  PointDefinition,
  PointRecord,
  ProofSnapshot,
  RuleBinding,
  RuleId,
  Triple,
} from '../claim/types';

const HALF = parseExact('1/2');
type Definition<K extends PointDefinition['kind']> = Extract<PointDefinition, { kind: K }>;
interface DeclarationPackage<K extends PointDefinition['kind']> {
  readonly generated: boolean | ((definition: Definition<K>) => boolean);
  readonly sourceOnly?: boolean;
  parents(definition: Definition<K>): readonly string[];
  identity(definition: Definition<K>): unknown;
  witnesses(point: string, definition: Definition<K>): readonly Claim[];
  /** A checked property can carry an already introduced point without restating its birth definition. */
  existenceWitness?(point: string, definition: Definition<K>, claim: Claim): boolean;
  readonly rule?: RuleId;
}
const packages: { [K in PointDefinition['kind']]: DeclarationPackage<K> } = {
  fixed: {
    generated: false,
    parents: () => [],
    identity: (d) => d,
    witnesses: () => [],
  },
  'authored-intersection': {
    generated: false,
    sourceOnly: true,
    parents: (d) => definitionRefs(d.definition),
    identity: (d) => d,
    witnesses: () => [],
  },
  'face-center': {
    generated: false,
    sourceOnly: true,
    parents: (d) => d.refs,
    identity: (d) => ({ ...d, refs: [...d.refs].sort(compare) }),
    witnesses: (point, d) =>
      d.definition === 'triangle-medians'
        ? [{ kind: 'triangle-centroid', point, triangle: d.refs }]
        : [{ kind: 'parallelogram-centre', point, cycle: d.refs }],
  },
  midpoint: {
    generated: true,
    parents: (d) => [d.a, d.b],
    identity: (d) => ({ kind: d.kind, ends: canonicalLine([d.a, d.b]) }),
    witnesses: (point, d) => [{ kind: 'division', point, a: d.a, b: d.b, t: HALF }],
    existenceWitness: (point, _definition, claim) => claim.kind === 'division' && claim.point === point,
    rule: 'construction.midpoint',
  },
  division: {
    generated: (d) => !!radAsRat(d.t),
    parents: (d) => [d.a, d.b],
    identity: (d) => (compare(d.a, d.b) <= 0 ? { ...d, point: '' } : { ...d, point: '', a: d.b, b: d.a, t: radSub(RAD_ONE, d.t) }),
    witnesses: (point, d) => [{ kind: 'division', point, a: d.a, b: d.b, t: d.t }],
    existenceWitness: (point, _definition, claim) => claim.kind === 'division' && claim.point === point,
    rule: 'construction.division',
  },
  'foot-line': {
    generated: true,
    parents: (d) => [d.point, ...d.line],
    identity: (d) => ({ ...d, line: canonicalLine(d.line) }),
    witnesses: (foot, d) => [{ kind: 'foot-line', point: d.point, line: d.line, foot }],
    existenceWitness: (point, _definition, claim) => claim.kind === 'foot-line' && claim.foot === point,
    rule: 'construction.foot-line',
  },
  'foot-plane': {
    generated: true,
    parents: (d) => [d.point, ...d.plane],
    identity: (d) => ({ ...d, plane: [...d.plane].sort(compare) }),
    witnesses: (foot, d) => [{ kind: 'foot-plane', point: d.point, plane: planeId(d.plane), foot }],
    existenceWitness: (point, _definition, claim) => claim.kind === 'foot-plane' && claim.foot === point,
    rule: 'construction.foot-plane',
  },
  translation: {
    generated: true,
    parents: (d) => [d.origin, d.from, d.to],
    identity: (d) => d,
    witnesses: (point, d) => [{ kind: 'equal-directed-segments', first: [d.origin, point], second: [d.from, d.to] }],
    rule: 'construction.translation',
  },
  'line-intersection': {
    generated: true,
    parents: (d) => [...d.first, ...d.second],
    identity: (d) => ({
      kind: d.kind,
      lines: [canonicalLine(d.first), canonicalLine(d.second)].sort((a, b) => compare(stableKey(a), stableKey(b))),
    }),
    witnesses: (point, d) => [d.first, d.second].map((line) => ({ kind: 'on-line', point, line })),
    rule: 'construction.line-intersection',
  },
  'parallel-intersection': {
    generated: true,
    parents: (d) => [d.through, ...d.direction, ...d.carrier],
    identity: (d) => ({ ...d, direction: canonicalLine(d.direction), carrier: canonicalLine(d.carrier) }),
    witnesses: (point, d) => [{ kind: 'on-line', point, line: d.carrier }],
    rule: 'construction.parallel-intersection',
  },
  'parallel-plane-intersection': {
    generated: true,
    parents: (d) => [d.through, ...d.direction, ...d.plane],
    identity: (d) => ({ ...d, direction: canonicalLine(d.direction), plane: [...d.plane].sort(compare) }),
    witnesses: (point, d) => [{ kind: 'in-plane', point, plane: planeId(d.plane) }],
    rule: 'construction.parallel-plane-intersection',
  },
};
function declarationPackage(definition: PointDefinition): DeclarationPackage<PointDefinition['kind']> {
  return packages[definition.kind] as DeclarationPackage<PointDefinition['kind']>;
}
export function definitionParents(definition: PointDefinition): readonly string[] {
  return declarationPackage(definition).parents(definition);
}
export function generatedDefinitionEligible(definition: PointDefinition): boolean {
  const generated = declarationPackage(definition).generated;
  return typeof generated === 'boolean' ? generated : generated(definition);
}
/** Source-only definitions retain their separate original admission check; fixed positions are not relative resources. */
export function relativeDefinitionEligible(definition: PointDefinition): boolean {
  return declarationPackage(definition).sourceOnly === true || generatedDefinitionEligible(definition);
}
export function definitionHasAuxiliaryIdentity(definition: PointDefinition): boolean {
  return declarationPackage(definition).rule !== undefined;
}
/** Birth identities keep their established encoding; mathematical equivalence has a separate comparison. */
export function definitionIdentity(definition: PointDefinition): unknown {
  return declarationPackage(definition).identity(definition);
}
export function definitionSemanticKey(definition: PointDefinition): string {
  const normalized =
    definition.kind === 'midpoint'
      ? definitionIdentity({ kind: 'division', a: definition.a, b: definition.b, t: HALF })
      : definitionIdentity(definition);
  return stableKey(normalized);
}
export function sameDefinition(first: PointDefinition, second: PointDefinition): boolean {
  return definitionSemanticKey(first) === definitionSemanticKey(second);
}
export function definitionWitnesses(point: string, definition: PointDefinition): readonly Claim[] {
  return declarationPackage(definition).witnesses(point, definition);
}
export function authoredDivisionWitnesses(point: string, record: PointRecord | undefined): readonly Extract<Claim, { kind: 'division' }>[] {
  return record?.origin === 'given' ? definitionWitnesses(point, record.definition).filter((claim) => claim.kind === 'division') : [];
}
export function definitionPlanes(definition: PointDefinition): Readonly<Record<string, PlaneRecord>> {
  return definition.kind === 'foot-plane' || definition.kind === 'parallel-plane-intersection'
    ? { [planeId(definition.plane)]: { triple: definition.plane } }
    : {};
}
export const CONSTRUCTOR_DECLARATION_RULES: readonly RuleId[] = Object.freeze(
  Object.values(packages).flatMap((entry) => (entry.rule ? [entry.rule] : [])),
);
/** Claims through which a relative definition can establish an object's existence. */
export const definitionEvidenceKinds: readonly Claim['kind'][] = Object.freeze([
  'division',
  'foot-line',
  'foot-plane',
  'on-line',
  'equal-directed-segments',
  'in-plane',
  'triangle-centroid',
  'parallelogram-centre',
]);

/** Editor spellings enter the common relative language only when their exact meaning is represented. */
export function authoredRelativeDefinition(definition: PointDef): PointDefinition | null {
  try {
    switch (definition.kind) {
      case 'midpoint':
        return { kind: 'division', a: definition.a, b: definition.b, t: HALF };
      case 'on-line':
        // Frame references never reach the solver: solverFrameView (D-069).
        if (definition.axis !== undefined) return null;
        return { kind: 'division', a: definition.a, b: definition.b, t: parseExact(definition.t) };
      case 'ratio': {
        const { m, n, bothZero } = parseRatioParts(definition.m, definition.n);
        if (!m.ok || !n.ok || bothZero) return null;
        const numerator = radFromRat(m.value),
          t = radDiv(numerator, radAdd(numerator, radFromRat(n.value)));
        return t ? { kind: 'division', a: definition.a, b: definition.b, t } : null;
      }
      case 'foot-line':
        // Frame references never reach the solver: solverFrameView (D-069).
        if (definition.axis !== undefined) return null;
        return { kind: 'foot-line', point: definition.point, line: [definition.a, definition.b] };
      case 'foot-plane':
        // A coordinate form is a frame reference (solverFrameView, D-069): it has a form, so it is refused here.
        return !definition.form && definition.refs.length === 3 && new Set(definition.refs).size === 3
          ? { kind: 'foot-plane', point: definition.point, plane: definition.refs as unknown as Triple }
          : null;
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/** Provenance changes introduction history, never the defining mathematical assertions. */
export function definitionIntroduces(record: PointRecord, point: string): readonly string[] {
  return record.origin === 'auxiliary' ? [point] : [];
}
export function constructionDefinitionMatches(snapshot: ProofSnapshot, point: string, requested: PointDefinition): boolean {
  const record = snapshot.points[point];
  if (!record || !sameDefinition(record.definition, requested)) return false;
  if (record.origin === 'given') return true;
  try {
    return generatedDefinitionEligible(record.definition) && auxiliaryId(record.definition) === point && auxiliaryId(requested) === point;
  } catch {
    return false;
  }
}

/** Full definition outputs; the original checker supplies any geometric side-condition decision. */
export function definitionOutputs(
  point: string,
  definition: PointDefinition,
  plane?: string,
  secondaryTranslation = true,
): readonly Claim[] {
  const witnesses = definitionWitnesses(point, definition);
  switch (definition.kind) {
    case 'foot-line':
      return [
        ...witnesses,
        { kind: 'on-line', point, line: definition.line },
        { kind: 'orthogonal-directions', first: canonicalLine([definition.point, point]), second: canonicalLine(definition.line) },
      ];
    case 'foot-plane':
      return [
        ...witnesses,
        { kind: 'in-plane', point, plane: plane ?? planeId(definition.plane) },
        { kind: 'line-perp-plane', line: canonicalLine([definition.point, point]), plane: plane ?? planeId(definition.plane) },
      ];
    case 'translation':
      return [
        ...witnesses,
        { kind: 'parallel-directions', first: [definition.origin, point], second: [definition.from, definition.to] },
        ...(secondaryTranslation
          ? [
              {
                kind: 'equal-directed-segments' as const,
                first: [definition.to, point] as const,
                second: [definition.from, definition.origin] as const,
              },
            ]
          : []),
      ];
    case 'line-intersection':
      return plane ? [...witnesses, { kind: 'in-plane', point, plane }] : witnesses;
    case 'parallel-intersection':
      return [
        ...witnesses,
        { kind: 'parallel-directions', first: [definition.through, point], second: definition.direction },
        ...(plane ? [{ kind: 'in-plane' as const, point, plane }] : []),
      ];
    case 'parallel-plane-intersection':
      return [
        { kind: 'in-plane', point, plane: plane ?? planeId(definition.plane) },
        { kind: 'parallel-directions', first: [definition.through, point], second: definition.direction },
      ];
    default:
      return witnesses;
  }
}
/** Geometric prerequisites of finite intersection declarations; existence ports are accounted separately. */
export function definitionPrerequisites(definition: PointDefinition, plane?: string): readonly Claim[] {
  if (!plane) return [];
  switch (definition.kind) {
    case 'line-intersection':
      return [
        { kind: 'line-in-plane', line: definition.first, plane },
        { kind: 'line-in-plane', line: definition.second, plane },
        { kind: 'not-parallel-directions', first: definition.first, second: definition.second },
      ];
    case 'parallel-intersection':
      return [
        { kind: 'in-plane', point: definition.through, plane },
        { kind: 'direction-in-plane', line: definition.direction, plane },
        { kind: 'line-in-plane', line: definition.carrier, plane },
        { kind: 'not-parallel-directions', first: definition.carrier, second: definition.direction },
      ];
    case 'parallel-plane-intersection':
      return [
        { kind: 'in-plane', point: definition.direction[0], plane },
        { kind: 'not-in-plane', point: definition.direction[1], plane },
      ];
    default:
      return [];
  }
}
export interface DefinitionDeclaration {
  readonly binding: RuleBinding;
  readonly outputs: readonly ClaimPattern[];
  readonly parents: readonly string[];
  readonly existenceParents: readonly string[];
  readonly prerequisites: readonly ClaimPattern[];
}
/** Open introduction obligations include every currently supported finite constructor, without granting evidence. */
export function* definitionDeclarations(
  snapshot: Pick<ProofSnapshot, 'points' | 'planes'>,
  point: string,
): Iterable<DefinitionDeclaration> {
  const record = snapshot.points[point];
  if (!record) return;
  const d = record.definition,
    parents = definitionParents(d);
  const emit = (binding: RuleBinding, plane?: string): DefinitionDeclaration => ({
    binding,
    outputs: definitionOutputs(point, d, plane),
    parents,
    prerequisites: definitionPrerequisites(d, plane),
    existenceParents: d.kind === 'line-intersection' || d.kind === 'parallel-intersection' ? [] : parents,
  });
  switch (d.kind) {
    case 'midpoint':
      yield emit({ kind: 'construction.midpoint', point, a: d.a, b: d.b });
      return;
    case 'division':
      yield emit({ kind: 'construction.division', point, a: d.a, b: d.b, t: d.t });
      return;
    case 'foot-line':
      yield emit({ kind: 'construction.foot-line', point: d.point, line: d.line, foot: point });
      return;
    case 'foot-plane':
      yield emit({ kind: 'construction.foot-plane', point: d.point, plane: planeId(d.plane), foot: point });
      return;
    case 'translation':
      yield emit({ kind: 'construction.translation', point, origin: d.origin, from: d.from, to: d.to });
      return;
    case 'parallel-plane-intersection': {
      const plane = planeId(d.plane);
      yield emit({ kind: 'construction.parallel-plane-intersection', point, through: d.through, direction: d.direction, plane }, plane);
      return;
    }
    case 'line-intersection':
      for (const plane of Object.keys(snapshot.planes).sort(compare))
        yield emit({ kind: 'construction.line-intersection', point, first: d.first, second: d.second, plane }, plane);
      return;
    case 'parallel-intersection':
      for (const plane of Object.keys(snapshot.planes).sort(compare))
        yield emit(
          { kind: 'construction.parallel-intersection', point, through: d.through, direction: d.direction, carrier: d.carrier, plane },
          plane,
        );
      return;
    default:
      return;
  }
}

/** Exact declaration matching for independent existence checking, including the supported witness alternatives. */
export function definitionWitnessMatches(snapshot: ProofSnapshot, point: string, claim: Claim): boolean {
  const definition = snapshot.points[point]?.definition;
  if (!definition) return false;
  const existenceWitness = declarationPackage(definition).existenceWitness;
  if (existenceWitness) return existenceWitness(point, definition, claim);
  if (definition.kind === 'parallel-plane-intersection' && claim.kind === 'in-plane' && claim.point === point) {
    const plane = snapshot.planes[claim.plane];
    return !!plane && 'triple' in plane && stableKey([...plane.triple].sort(compare)) === stableKey([...definition.plane].sort(compare));
  }
  return definitionWitnesses(point, definition).some((expected) => factKey(expected) === factKey(claim));
}
