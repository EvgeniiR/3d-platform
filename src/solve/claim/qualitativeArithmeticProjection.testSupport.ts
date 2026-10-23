/** Arithmetic-key equivalence only; concrete certificates and A decoding retain every raw record. */
import { finiteSupportArenaView, type FiniteSupportArena } from './finiteSupportArena';
import { factKey } from './identity';
import type { InferenceTemplate } from './inferenceWorkspace';
import type { Application, Claim, RuleId, RuleSpec } from './types';
import { sectionParallelogram, sectionShape } from '../rules/sectionShapes';
import { sectionBoundary } from '../rules/sectionIncidence';
import { sectionAreaFan } from '../rules/sectionAreas';
import { sectionPolygonPartition } from '../rules/polygonPartitions';

type Descriptor = Pick<Application, 'snapshot' | 'rule' | 'revision' | 'binding' | 'outputs' | 'introduces'>;
export interface QualitativeArithmeticProjection {
  /** Only exact owned selected producer/slot pairs may bypass B's raw-output equality guard. */
  acceptsSelectedOutput(edge: InferenceTemplate, output: number): boolean;
  /** Call only for an owned instruction or a freshly replayed B proof, after selected-output admission. */
  projectPremises(
    app: Descriptor,
    premises: readonly Claim[],
    producers?: readonly { readonly producer: Application; readonly output: number }[],
  ): readonly Claim[];
}
const trusted: readonly RuleSpec[] = [sectionParallelogram, sectionBoundary, sectionShape, sectionAreaFan, sectionPolygonPartition];
const qualitativeKinds = new Set<Claim['kind']>([
  'convex-polygon',
  'shape',
  'equal-directed-segments',
  'parallel-directions',
  'section-boundary',
]);
/** Exact dihedral claim equivalence, never a same-vertex-set or equal-value alias. */
function cycleEquivalent(raw: Claim, canonical: Claim, key: (data: unknown) => string): boolean {
  if (canonical.kind !== 'convex-polygon' && !(canonical.kind === 'shape' && canonical.property === 'parallelogram')) return false;
  if (raw.kind !== canonical.kind || !('cycle' in raw) || raw.cycle.length !== 4 || canonical.cycle.length !== 4) return false;
  if (new Set(raw.cycle).size !== 4 || new Set(canonical.cycle).size !== 4) return false;
  // factKey canonicalizes precisely rotations/reversal and keeps every other field.
  key(raw);
  key(canonical);
  return factKey(raw) === factKey(canonical);
}

/**
 * Source-proved Q39 profile: whole producer bundles are scalar-free, consumer checkers return
 * binding-fixed raw outputs, and only their qualified arithmetic premise representations change.
 * B's unique-effectful-site, needed-slot and sibling-order guards remain independently required.
 */
export function createQualitativeArithmeticProjection(
  arena: FiniteSupportArena,
  accounting: { readonly key: (data: unknown) => string; readonly reserve: (bytes: number) => void },
): QualitativeArithmeticProjection {
  const source = finiteSupportArenaView(arena),
    { key, reserve } = accounting;
  const valid = () => {
    if (finiteSupportArenaView(arena) !== source) throw Error('Changed qualitative projection source');
  };
  // Trusted internal callbacks charge bounded key serialization and retained structural content.
  reserve(
    256 +
      96 * (source.facts.length + source.activeEdgeIds.length + source.productions.length + source.registry.length + source.roots.length),
  );
  const spec = new Map(source.registry.map((rule) => [rule.id, rule]));
  const stock = (id: RuleId) => {
    const original = trusted.find((rule) => rule.id === id),
      actual = spec.get(id);
    return !!original && actual?.check === original.check && actual.revision === original.revision;
  };
  const facts = new Map(
    source.facts.map((claim, id) => {
      key(claim);
      return [factKey(claim), id] as const;
    }),
  );
  const rootFacts = new Set(source.roots.map((id) => source.families[id].fact));
  const approved = new Map<InferenceTemplate, Set<number>>(),
    variants = new Map<number, Set<string>>();
  const candidates = new Set<number>();
  const producer = (edge: InferenceTemplate): boolean => {
    if (!stock(edge.rule) || edge.introduces.length || !edge.conclusions.every((claim) => qualitativeKinds.has(claim.kind))) return false;
    if (edge.binding.kind === 'section.parallelogram')
      return (
        edge.rule === edge.binding.kind &&
        edge.premises.length === 1 &&
        source.facts[edge.premises[0]].kind === 'equal-directed-segments' &&
        edge.conclusions.length === 4 &&
        edge.conclusions[0].kind === 'convex-polygon' &&
        edge.conclusions[1].kind === 'shape' &&
        edge.conclusions[1].property === 'parallelogram' &&
        edge.conclusions[2].kind === 'equal-directed-segments' &&
        edge.conclusions[3].kind === 'parallel-directions'
      );
    return (
      edge.rule === 'section.boundary' &&
      edge.binding.kind === edge.rule &&
      edge.conclusions.length === 2 &&
      edge.conclusions[0].kind === 'section-boundary' &&
      edge.conclusions[1].kind === 'convex-polygon'
    );
  };
  for (const production of source.productions) {
    const edge = production.edge,
      raw = edge.conclusions[production.output],
      canonical = source.facts[source.families[production.family].fact];
    if (key(raw) === key(canonical)) continue;
    if (!cycleEquivalent(raw, canonical, key) || !producer(edge)) continue;
    candidates.add(edge.outputs[production.output]);
  }
  const consumerRole = (edge: InferenceTemplate, role: number): boolean => {
    if (!stock(edge.rule) || edge.rule !== edge.binding.kind || edge.introduces.length || !('cycle' in edge.binding)) return false;
    const expected = source.facts[edge.premises[role]],
      cycle = edge.binding.cycle;
    if (
      !cycleEquivalent(expected, { kind: 'convex-polygon', cycle }, key) &&
      !cycleEquivalent(expected, { kind: 'shape', cycle, property: 'parallelogram' }, key)
    )
      return false;
    if (edge.binding.kind === 'section.shape')
      return (
        edge.binding.property === 'rectangle' &&
        edge.premises.length === 3 &&
        source.facts[edge.premises[0]].kind === 'convex-polygon' &&
        source.facts[edge.premises[1]].kind === 'shape' &&
        source.facts[edge.premises[2]].kind === 'orthogonal-directions' &&
        ((role === 0 && expected.kind === 'convex-polygon') ||
          (role === 1 && expected.kind === 'shape' && expected.property === 'parallelogram'))
      );
    if (edge.binding.kind === 'section.area-fan')
      return (
        role === 0 &&
        expected.kind === 'convex-polygon' &&
        edge.premises.length === edge.binding.triangles.length + 1 &&
        edge.premises.slice(1).every((id) => source.facts[id].kind === 'triangle-area-sq')
      );
    return (
      edge.binding.kind === 'section.polygon-partition' && role === 0 && expected.kind === 'convex-polygon' && edge.premises.length === 1
    );
  };
  if (candidates.size > 16) throw Error('Qualitative projection fact capacity');
  for (const fact of candidates) {
    if (rootFacts.has(fact)) throw Error('Qualitative arithmetic projection cannot replace a root');
    for (const id of source.activeEdgeIds) {
      const edge = source.sourceEdges[id];
      reserve(32 + 8 * edge.premises.length);
      for (let role = 0; role < edge.premises.length; role++)
        if (edge.premises[role] === fact && !consumerRole(edge, role)) throw Error('Unproved qualitative consumer role');
    }
  }
  for (const production of source.productions) {
    const edge = production.edge,
      output = production.output,
      fact = edge.outputs[output];
    if (!candidates.has(fact) || !producer(edge) || !cycleEquivalent(edge.conclusions[output], source.facts[fact], key)) continue;
    const slots = approved.get(edge) ?? new Set<number>();
    slots.add(output);
    approved.set(edge, slots);
    const raw = variants.get(fact) ?? new Set<string>();
    raw.add(key(edge.conclusions[output]));
    variants.set(fact, raw);
  }
  const descriptors = new Map<string, InferenceTemplate>();
  const descriptorKey = (app: Descriptor, ids: readonly number[]) => {
    if (app.snapshot !== source.snapshot.id) throw Error('Foreign qualitative application snapshot');
    return key([app.rule, app.revision, app.binding, ids]);
  };
  for (const id of source.activeEdgeIds) {
    const edge = source.sourceEdges[id];
    reserve(64);
    descriptors.set(descriptorKey({ ...edge, snapshot: source.snapshot.id, outputs: edge.conclusions }, edge.premises), edge);
  }
  valid();
  return Object.freeze({
    acceptsSelectedOutput(edge: InferenceTemplate, output: number): boolean {
      valid();
      return source.sourceEdges[edge.id] === edge && Number.isSafeInteger(output) && (approved.get(edge)?.has(output) ?? false);
    },
    projectPremises(
      app: Descriptor,
      premises: readonly Claim[],
      producers?: readonly { readonly producer: Application; readonly output: number }[],
    ): readonly Claim[] {
      valid();
      if (premises.length > 512) throw Error('Qualitative premise capacity');
      if (producers && producers.length !== premises.length) throw Error('Qualitative producer vector dimension');
      reserve(32 + 16 * premises.length);
      const ids = premises.map((claim) => {
        key(claim);
        const id = facts.get(factKey(claim));
        if (id === undefined) throw Error('Unknown qualitative premise');
        return id;
      });
      const edge = descriptors.get(descriptorKey(app, ids));
      if (!edge || key(app.outputs) !== key(edge.conclusions) || key(app.introduces) !== key(edge.introduces))
        throw Error('Unknown qualitative application descriptor');
      const result = Object.freeze(
        premises.map((claim, role) => {
          const canonical = source.facts[ids[role]];
          if (key(claim) === key(canonical)) return claim;
          const ref = producers?.[role];
          if (ref && ref.producer.premises.length > 512) throw Error('Qualitative producer premise capacity');
          reserve(32 + 16 * (ref?.producer.premises.length ?? 0));
          const producerIds = ref?.producer.premises.map((premise) => facts.get(premise.fact));
          const producerEdge =
            ref && producerIds?.every((id): id is number => id !== undefined)
              ? descriptors.get(descriptorKey(ref.producer, producerIds))
              : undefined;
          if (
            !candidates.has(ids[role]) ||
            !ref ||
            !producerEdge ||
            !approved.get(producerEdge)?.has(ref.output) ||
            producerEdge.outputs[ref.output] !== ids[role] ||
            key(ref.producer.outputs) !== key(producerEdge.conclusions) ||
            key(ref.producer.introduces) !== key(producerEdge.introduces) ||
            key(ref.producer.outputs[ref.output]) !== key(claim) ||
            !consumerRole(edge, role) ||
            !variants.get(ids[role])?.has(key(claim)) ||
            !cycleEquivalent(claim, canonical, key)
          )
            throw Error('Unproved qualitative arithmetic premise');
          return canonical;
        }),
      );
      valid();
      return result;
    },
  });
}
