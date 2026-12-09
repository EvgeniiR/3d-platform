/** Immutable inference records shared only by exact source and semantic proof context (D-100). */
import { applicationId, factKey, hasSnapshotIdentity, immutable, isImmutableData, stableKey } from './identity';
import { applicationCost, proofContext, ruleAllowed } from './policy';
import { freezeConstructorCatalogue } from './constructorCatalogue';
import { bindingPoints } from './replay';
import { compatibleSourceExtension, mathematicalPoint, preservesOriginalMathematics } from './sourceLifecycle';
import { snapshotReadFootprint, type SnapshotReadFootprint } from './snapshotReadFootprint';
import { observationEnabled, observePhase } from '../observation';
import { claimPoints, definitionParents, holds, resolvePoint } from './truth';
import type { InferenceEdge, InferenceGraph, InferenceSupportRef } from './inferenceExtraction';
import type {
  Application,
  ApplicationStore,
  Candidate,
  Claim,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  RuleSpec,
  SearchLimits,
  SourceAuthority,
} from './types';

function checkRule(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, inputs: readonly Claim[]) {
  return observationEnabled()
    ? observePhase('rule-check', () => rule.check(snapshot, binding, inputs))
    : rule.check(snapshot, binding, inputs);
}

export interface InferenceMaterializationLimits {
  readonly nodes: number;
  readonly encodedBytes: number;
}
const INFERENCE_MATERIALIZATION_LIMITS: InferenceMaterializationLimits = Object.freeze({
  nodes: 4096,
  encodedBytes: 1_048_576,
});
interface InferenceMaterializationStats {
  visits: number;
  hits: number;
  misses: number;
  bypasses: number;
  saturated: boolean;
  /** Admission totals bound retention even when weak keys are collected earlier. */
  retainedNodes: number;
  /** Full UTF-16 application content weight, excluding JavaScript object/WeakMap overhead. */
  retainedBytes: number;
}

interface InferenceTemplate extends InferenceEdge {
  readonly key: string;
  /** Exact checked output representation, independently of interned semantic fact identity. */
  readonly conclusions: readonly Claim[];
  readonly rule: RuleBinding['kind'];
  readonly revision: number;
  readonly binding: RuleBinding;
  /** Object identities required in premise ancestry, excluding this inference's own introductions. */
  readonly requires: readonly string[];
  readonly introduces: readonly string[];
}
interface WorkspaceArchive {
  readonly facts: readonly Claim[];
  readonly templates: readonly InferenceTemplate[];
  readonly witnesses: readonly (InferenceSupportRef | undefined)[];
}
export interface InferenceWorkspace extends InferenceGraph {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly facts: readonly Claim[];
  readonly edges: readonly InferenceTemplate[];
  readonly factCount: number;
  readonly edgeCount: number;
  readonly authorized: boolean;
  /** Read by an already issued fact index without creating an array snapshot. */
  factAt(index: number): Claim;
  edgeAt(index: number): InferenceTemplate;
  fact(key: string): number | undefined;
  witness(fact: number): InferenceSupportRef | undefined;
  establish(fact: number, support: InferenceSupportRef, options?: { readonly preferred: true }): void;
  intern(
    binding: RuleBinding,
    premises: readonly number[],
    capacity?: Pick<SearchLimits, 'facts' | 'applications'>,
  ): { readonly edge: InferenceTemplate; readonly added: boolean } | null;
  materialize(root: InferenceSupportRef): { readonly candidate: Candidate; readonly store: ApplicationStore };
  matches(snapshot: ProofSnapshot, context: ProofContext, registry: RuleRegistry, authority: SourceAuthority): boolean;
  /** A new mutable index over shared immutable records; no rival's mutable search state escapes. */
  fork(): InferenceWorkspace;
  statistics(): {
    readonly facts: number;
    readonly templates: number;
    readonly premiseLinks: number;
    readonly witnessLinks: number;
    readonly encodedBytes: number;
    readonly materialization: Readonly<InferenceMaterializationStats>;
  };
}

interface InferenceExtensionStats {
  readonly checked: number;
  readonly reused: number;
  readonly extensions: number;
  readonly retainedTemplates: number;
  readonly invalidations: number;
}
export interface ExtensibleInferenceWorkspace extends InferenceWorkspace {
  readonly source: ProofSnapshot;
  /** Append immutable definitions under the original source authority; a refusal closes this session. */
  extend(snapshot: ProofSnapshot): { readonly ok: true } | { readonly ok: false; readonly reason: string };
  extensionStatistics(): InferenceExtensionStats;
}

/**
 * A request-owned growing arena. Its original premises and complete source frame remain fixed;
 * ordinary workspaces retain their existing fixed-world sharing contract.
 */
export function createExtensibleInferenceWorkspace(
  input: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  authority: SourceAuthority,
  materializationLimits: InferenceMaterializationLimits = INFERENCE_MATERIALIZATION_LIMITS,
  definitionStableChecks: readonly RuleSpec['check'][] = [],
): ExtensibleInferenceWorkspace {
  return createWorkspace(
    input,
    context,
    registry,
    authority,
    materializationLimits,
    true,
    definitionStableChecks,
  ) as ExtensibleInferenceWorkspace;
}

// Factory membership authenticates the producer object, not a caller's choice of authority.
interface InferenceEdgeReader {
  readonly count: () => number;
  readonly at: (index: number) => InferenceEdge;
}

const ownedWorkspaces = new WeakMap<
  object,
  {
    readonly prototype: object | null;
    readonly properties: PropertyDescriptorMap;
    readonly producerFrame: () => boolean;
    readonly guardWork: number;
    readonly edges: InferenceEdgeReader;
  }
>();

/** Bounded issuance observation only; an oversized frame disables opt-in ownership, never ordinary search. */
function producerMetadataFrame(registry: RuleRegistry) {
  const seen = new WeakSet<object>();
  const records: { object: object; prototype: object | null; descriptors: PropertyDescriptorMap }[] = [];
  let valid = true,
    work = 0,
    fields = 0;
  const visit = (value: unknown, depth = 0) => {
    if (!valid) return;
    if (depth > 64) {
      valid = false;
      return;
    }
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value) && value.length > 65_536 - fields) {
      valid = false;
      return;
    }
    const keys = Reflect.ownKeys(value);
    if (keys.length > 65_536 - fields) {
      valid = false;
      return;
    }
    fields += keys.length;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (!Object.isFrozen(value)) {
      records.push({ object: value, prototype: Object.getPrototypeOf(value), descriptors });
      work += 1 + Reflect.ownKeys(descriptors).length;
    }
    for (const descriptor of Object.values(descriptors)) {
      if (!('value' in descriptor)) valid = false;
      else visit(descriptor.value, depth + 1);
    }
  };
  for (const rule of registry) {
    visit(rule.backwardKinds);
    visit(rule.boundDiscovery);
    visit(rule.discovery);
    visit(rule.theorem);
  }
  return {
    work,
    valid: () =>
      valid &&
      records.every((record) => {
        const current = Object.getOwnPropertyDescriptors(record.object);
        const keys = Reflect.ownKeys(record.descriptors);
        return (
          Object.getPrototypeOf(record.object) === record.prototype &&
          Reflect.ownKeys(current).length === keys.length &&
          keys.every((key) => {
            const before = Reflect.get(record.descriptors, key) as PropertyDescriptor;
            const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
            return (
              after &&
              ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
                (field) => Reflect.get(before, field) === Reflect.get(after, field),
              )
            );
          })
        );
      }),
  };
}

/** Does not call workspace methods/getters: structural impostors cannot assert their own ownership. */
export function isOwnedInferenceWorkspace(value: unknown): value is InferenceWorkspace {
  if (!value || typeof value !== 'object') return false;
  const owned = ownedWorkspaces.get(value);
  if (!owned || Object.getPrototypeOf(value) !== owned.prototype || !owned.producerFrame()) return false;
  const current = Object.getOwnPropertyDescriptors(value);
  const keys = Reflect.ownKeys(owned.properties);
  return (
    Reflect.ownKeys(current).length === keys.length &&
    keys.every((key) => {
      const before = Reflect.get(owned.properties, key) as PropertyDescriptor;
      const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
      return (
        after &&
        ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].every(
          (field) => Reflect.get(before, field) === Reflect.get(after, field),
        )
      );
    })
  );
}

/** An issued reader can inspect immutable records without borrowing the mutable edge array. */
export function ownedInferenceEdgeReader(graph: InferenceGraph): InferenceEdgeReader | undefined {
  return isOwnedInferenceWorkspace(graph) ? ownedWorkspaces.get(graph)!.edges : undefined;
}

export function createInferenceWorkspace(
  input: ProofSnapshot,
  inputContext: ProofContext,
  inputRegistry: RuleRegistry,
  authority: SourceAuthority,
  inputMaterializationLimits: InferenceMaterializationLimits = INFERENCE_MATERIALIZATION_LIMITS,
): InferenceWorkspace {
  return createWorkspace(input, inputContext, inputRegistry, authority, inputMaterializationLimits, false);
}
function createWorkspace(
  input: ProofSnapshot,
  inputContext: ProofContext,
  inputRegistry: RuleRegistry,
  authority: SourceAuthority,
  inputMaterializationLimits: InferenceMaterializationLimits,
  extensible: boolean,
  definitionStableChecks: readonly RuleSpec['check'][] = [],
): InferenceWorkspace {
  const materializationLimits = Object.freeze({ ...inputMaterializationLimits });
  for (const limit of Object.values(materializationLimits))
    if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid materialization cache limit');
  const originalSnapshot = immutable(input),
    context = proofContext(inputContext);
  const registry = Object.freeze(inputRegistry.map((rule) => Object.freeze({ ...rule })));
  const byRule = new Map(registry.map((rule) => [rule.id, rule]));
  if (byRule.size !== registry.length) throw Error('Duplicate rule registration');
  const producerFrame = producerMetadataFrame(registry);
  const namespace = immutable({});
  const contextKey = stableKey(context);
  const validate = authority.validate,
    goalCorner = authority.goalCorner,
    compatibleExtension = authority.compatibleExtension;
  const originallyAuthorized = hasSnapshotIdentity(originalSnapshot) && validate(originalSnapshot);
  const metadata = (rules: RuleRegistry) =>
    stableKey(
      rules
        .map(({ id, revision, cost, chapter, family, print }) => ({ id, revision, cost, chapter, family, print }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  const registryKey = metadata(registry);
  // This policy belongs to an audited original-rule package, never a serialized graph,
  // source hash or discovery hook. Unknown checker callbacks remain read-tracked.
  const stableChecks = new Set(definitionStableChecks);
  if ([...stableChecks].some((check) => !registry.some((rule) => rule.check === check)))
    throw Error('Extension policy names a foreign rule checker');
  const make = (archive?: WorkspaceArchive, initialSnapshot = originalSnapshot, allowExtension = extensible): InferenceWorkspace => {
    let snapshot = initialSnapshot,
      authorized = originallyAuthorized,
      sourceKey = stableKey(snapshot);
    const extension = { checked: 0, reused: 0, extensions: 0, retainedTemplates: 0, invalidations: 0 };
    const footprints = new Map<InferenceTemplate, SnapshotReadFootprint>();
    // Weak keys do not retain a support's ancestry; each immutable application is charged in full.
    // Forks share checked templates but start a fresh memo, including its admission bounds.
    let materialized = new WeakMap<InferenceSupportRef['node'], Application>();
    const materialization: InferenceMaterializationStats = {
      visits: 0,
      hits: 0,
      misses: 0,
      bypasses: 0,
      saturated: false,
      retainedNodes: 0,
      retainedBytes: 0,
    };
    const facts: Claim[] = [...(archive?.facts ?? [])];
    const edges: InferenceTemplate[] = [...(archive?.templates ?? [])];
    const edgeAt = (index: number) => edges[index];
    const witnesses: (InferenceSupportRef | undefined)[] = [...(archive?.witnesses ?? [])];
    const factIds = new Map(facts.map((claim, index) => [factKey(claim), index]));
    const templateIds = new Map(edges.map((edge) => [edge.key, edge.id]));
    const producers = new Map<number, { inference: number; output: number }[]>();
    for (const edge of edges)
      for (const [output, fact] of edge.outputs.entries()) {
        const refs = producers.get(fact) ?? [];
        refs.push({ inference: edge.id, output });
        producers.set(fact, refs);
      }
    const internFact = (input: Claim): number => {
      const claim = immutable(input),
        key = factKey(claim);
      let id = factIds.get(key);
      if (id === undefined) {
        id = facts.length;
        factIds.set(key, id);
        facts.push(claim);
      }
      return id;
    };
    // Indexed consumers can read immutable records without copying a snapshot.
    // Array consumers still get a frozen view of one revision.
    let factView: readonly Claim[] | undefined, edgeView: readonly InferenceTemplate[] | undefined;
    const workspace: InferenceWorkspace = {
      get snapshot() {
        return snapshot;
      },
      context,
      registry,
      get authorized() {
        return authorized;
      },
      namespace,
      get facts() {
        return (factView ??= Object.freeze([...facts]));
      },
      get edges() {
        return (edgeView ??= Object.freeze([...edges]));
      },
      get factCount() {
        return facts.length;
      },
      get edgeCount() {
        return edges.length;
      },
      factAt: (index) => facts[index],
      edgeAt,
      fact: (key) => factIds.get(key),
      witness: (fact) => witnesses[fact],
      establish(fact, support, options) {
        if (
          support.node.namespace !== namespace ||
          support.node.edge !== edges[support.node.inference] ||
          edges[support.node.inference]?.outputs[support.output] !== fact
        )
          throw Error('Foreign inference support');
        if (!witnesses[fact] || options?.preferred) witnesses[fact] = immutable(support);
      },
      producers: (fact) => Object.freeze([...(producers.get(fact) ?? [])]),
      intern(binding, premises, capacity) {
        binding = immutable(binding);
        premises = immutable(premises);
        if (!authorized || premises.some((id) => !facts[id])) return null;
        const rule = byRule.get(binding.kind);
        if (!rule || !ruleAllowed(rule, context)) return null;
        const key = stableKey([rule.id, rule.revision, binding, premises]);
        const previous = templateIds.get(key);
        if (allowExtension && previous !== undefined) {
          extension.reused++;
          return { edge: edges[previous], added: false };
        }
        const inputs = premises.map((id) => facts[id]);
        extension.checked++;
        const footprint = allowExtension && !stableChecks.has(rule.check) ? snapshotReadFootprint(snapshot) : undefined;
        const checked = checkRule(rule, footprint?.snapshot ?? snapshot, binding, inputs);
        if (!checked || !checked.outputs.length || checked.introduces.length > 1) return null;
        const keys = checked.outputs.map(factKey);
        if (new Set(keys).size !== keys.length || !checked.outputs.every((claim) => holds(snapshot, claim))) return null;
        if (previous !== undefined) return { edge: edges[previous], added: false };
        const introduced = new Set(checked.introduces);
        let required: string[];
        try {
          required = [
            ...new Set([
              ...bindingPoints(snapshot, binding),
              ...checked.outputs.flatMap((claim) => claimPoints(snapshot, claim)),
              ...checked.introduces.flatMap((point) => definitionParents(snapshot.points[point].definition)),
            ]),
          ]
            .filter((point) => !introduced.has(point))
            .sort();
        } catch {
          return null;
        }
        if (capacity && edges.length >= capacity.applications) throw Error('Inference applications capacity');
        if (capacity && facts.length + new Set(keys.filter((key) => !factIds.has(key))).size > capacity.facts)
          throw Error('Inference facts capacity');
        const edge: InferenceTemplate = immutable({
          id: edges.length,
          key,
          rule: rule.id,
          revision: rule.revision,
          binding,
          conclusions: checked.outputs,
          premises,
          outputs: checked.outputs.map(internFact),
          introduces: checked.introduces,
          requires: required,
          estimate: applicationCost(rule, checked, context),
        });
        if (footprint) footprints.set(edge, footprint);
        templateIds.set(key, edge.id);
        edges.push(edge);
        factView = undefined;
        edgeView = undefined;
        for (const [output, fact] of edge.outputs.entries()) {
          const refs = producers.get(fact) ?? [];
          refs.push({ inference: edge.id, output });
          producers.set(fact, refs);
        }
        return { edge, added: true };
      },
      materialize(root) {
        if (allowExtension && !authorized) throw Error('Invalidated inference source');
        const store: Record<string, Application> = Object.create(null);
        const built = new Map<InferenceSupportRef['node'], Application>();
        const active = new Set<InferenceSupportRef['node']>();
        const record = (node: InferenceSupportRef['node'], app: Application): Application => {
          if (store[app.id] && stableKey(store[app.id]) !== stableKey(app)) throw Error('Application identity collision');
          store[app.id] = app;
          built.set(node, app);
          active.delete(node);
          return app;
        };
        const build = (ref: InferenceSupportRef): Application => {
          if (ref.node.namespace !== namespace || ref.node.edge !== edges[ref.node.inference]) throw Error('Foreign inference support');
          const previous = built.get(ref.node);
          if (previous) return previous;
          if (active.has(ref.node)) throw Error('Circular inference support');
          const edge = edges[ref.node.inference];
          if (!edge || ref.node.premises.length !== edge.premises.length) throw Error('Invalid inference support');
          active.add(ref.node);
          const premises = ref.node.premises.map((premise, index) => {
            const producer = build(premise);
            const claim = producer.outputs[premise.output];
            if (!claim || factKey(claim) !== factKey(facts[edge.premises[index]])) throw Error('Substituted inference premise');
            return { app: producer.id, output: premise.output, fact: factKey(claim) };
          });
          materialization.visits++;
          // Identity ownership certifies the whole record; a caller's shallow freeze is insufficient.
          const cacheable = isImmutableData(ref.node);
          const cached = cacheable ? materialized.get(ref.node) : undefined;
          if (cached && cached.snapshot === snapshot.id) {
            materialization.hits++;
            if (
              stableKey(cached.premises) !== stableKey(premises) ||
              stableKey(cached.outputs.map(factKey)) !== stableKey(edge.outputs.map((id) => factKey(facts[id]))) ||
              stableKey(cached.introduces) !== stableKey(edge.introduces)
            )
              throw Error('Incompatible concrete inference');
            return record(ref.node, cached);
          }
          materialization.misses++;
          const inputs = premises.map((premise) => store[premise.app].outputs[premise.output]);
          const rule = registry.find((item) => item.id === edge.rule)!;
          const checked = inputs.every((claim, index) => stableKey(claim) === stableKey(facts[edge.premises[index]]))
            ? { outputs: edge.conclusions, introduces: edge.introduces }
            : checkRule(rule, snapshot, edge.binding, inputs);
          if (
            !checked ||
            stableKey(checked.outputs.map(factKey)) !== stableKey(edge.outputs.map((id) => factKey(facts[id]))) ||
            stableKey(checked.introduces) !== stableKey(edge.introduces)
          )
            throw Error('Incompatible concrete inference');
          const payload = {
            snapshot: snapshot.id,
            rule: edge.rule,
            revision: edge.revision,
            binding: edge.binding,
            premises,
            outputs: checked.outputs,
            introduces: edge.introduces,
          };
          const app = immutable({ ...payload, id: applicationId(payload) });
          record(ref.node, app);
          if (!cacheable) materialization.bypasses++;
          else if (materialization.retainedNodes >= materializationLimits.nodes) {
            materialization.saturated = true;
            materialization.bypasses++;
          } else {
            const bytes = 2 * stableKey(app).length;
            if (materialization.retainedBytes + bytes > materializationLimits.encodedBytes) {
              materialization.saturated = true;
              materialization.bypasses++;
            } else {
              materialized.set(ref.node, app);
              materialization.retainedNodes++;
              materialization.retainedBytes += bytes;
            }
          }
          return app;
        };
        const app = build(root),
          claim = app.outputs[root.output];
        if (!claim) throw Error('Invalid inference output slot');
        return {
          candidate: immutable({
            root: { app: app.id, output: root.output, fact: factKey(claim) },
            applications: Object.keys(store).sort(),
          }),
          store: immutable(store),
        };
      },
      matches(other, otherContext, otherRegistry, otherAuthority) {
        return (
          (!allowExtension || authorized) &&
          otherAuthority === authority &&
          otherAuthority.validate === validate &&
          otherAuthority.goalCorner === goalCorner &&
          otherAuthority.compatibleExtension === compatibleExtension &&
          stableKey(other) === sourceKey &&
          stableKey(proofContext(otherContext)) === contextKey &&
          metadata(otherRegistry) === registryKey &&
          otherRegistry.every((rule) => registry.find((item) => item.id === rule.id)?.check === rule.check)
        );
      },
      fork: () => {
        if (allowExtension && !authorized) throw Error('Invalidated inference source');
        return make({ facts, templates: edges, witnesses }, snapshot, false);
      },
      ...(allowExtension && {
        source: originalSnapshot,
        extend(nextInput: ProofSnapshot) {
          const reject = (reason: string) => {
            if (authorized) extension.invalidations += edges.length;
            authorized = false;
            return { ok: false as const, reason };
          };
          if (!authorized) return reject('Session source is invalidated');
          if (
            authority.validate !== validate ||
            authority.goalCorner !== goalCorner ||
            authority.compatibleExtension !== compatibleExtension ||
            !producerFrame.valid()
          )
            return reject('Source authority or rule metadata changed');
          const next = immutable(nextInput);
          if (!hasSnapshotIdentity(next) || !validate(next)) return reject('Unauthenticated source extension');
          // Compare the complete original frame, not just names in a theorem conclusion.
          // Every rule may read figure dimensions, original givens or admission metadata.
          const frame = ({ id: _id, points: _points, constructors: _constructors, ...data }: ProofSnapshot) => data;
          if (!preservesOriginalMathematics(snapshot, next)) return reject('Original mathematical source changed');
          const familyExtension = compatibleExtension?.(snapshot, next) === true;
          if (compatibleExtension && !familyExtension) return reject('Family source extension policy rejected the domain');
          const evolvingSource = familyExtension || compatibleSourceExtension(snapshot, next);
          if (!evolvingSource && stableKey(frame(next)) !== stableKey(frame(snapshot))) return reject('Original source frame changed');
          if ((snapshot.section || next.section) && !familyExtension) return reject('Section construction authority is not extensible');
          for (const [point, record] of Object.entries(snapshot.points))
            if (
              !next.points[point] ||
              stableKey(evolvingSource ? mathematicalPoint(next.points[point]) : next.points[point]) !==
                stableKey(evolvingSource ? mathematicalPoint(record) : record)
            )
              return reject('An existing object definition changed');
          for (const [point, record] of Object.entries(next.points))
            if (!snapshot.points[point] && record.origin !== 'auxiliary' && !evolvingSource)
              return reject('A new source point is not a definition');
          if (!next.constructors) return reject('Missing constructor catalogue');
          if (!evolvingSource && snapshot.constructors && stableKey(snapshot.constructors.limits) !== stableKey(next.constructors.limits))
            return reject('Constructor bounds changed');
          const givens = { ...next, points: Object.fromEntries(Object.entries(next.points).filter(([, p]) => p.origin === 'given')) };
          const auxiliaries = Object.fromEntries(Object.entries(next.points).filter(([, p]) => p.origin === 'auxiliary'));
          const catalogue = freezeConstructorCatalogue(givens, auxiliaries, next.section?.goalCorners ?? [], next.constructors.limits);
          if (!catalogue.ok || stableKey(catalogue.catalogue) !== stableKey(next.constructors))
            return reject('Unauthenticated constructor catalogue');
          if (!Object.keys(auxiliaries).every((point) => resolvePoint(next, point))) return reject('Unresolved object definition');
          if (stableKey(next) === sourceKey) return { ok: true as const };
          const refreshed = new Map<InferenceTemplate, SnapshotReadFootprint>();
          for (const [edge, footprint] of footprints) {
            if (footprint.compatible(next)) continue;
            // A collection read can change after an append even when the theorem's actual result does not.
            // Recheck that original application, preserving every ordered premise and full cooutput bundle.
            const rule = byRule.get(edge.rule)!;
            const observation = snapshotReadFootprint(next);
            extension.checked++;
            const checked = checkRule(
              rule,
              observation.snapshot,
              edge.binding,
              edge.premises.map((fact) => facts[fact]),
            );
            if (
              !checked ||
              stableKey(checked.outputs) !== stableKey(edge.conclusions) ||
              stableKey(checked.introduces) !== stableKey(edge.introduces)
            )
              return reject('A checked inference depends on the changed object domain');
            refreshed.set(edge, observation);
          }
          for (const [edge, footprint] of refreshed) footprints.set(edge, footprint);
          snapshot = next;
          sourceKey = stableKey(next);
          // Concrete application ids bind their final source snapshot; templates and their
          // checked outputs retain their identities, while materialization binds them afresh.
          materialized = new WeakMap();
          extension.extensions++;
          extension.retainedTemplates += edges.length;
          return { ok: true as const };
        },
        extensionStatistics: () => Object.freeze({ ...extension }),
      }),
      statistics() {
        const nodes = new Set<InferenceSupportRef['node']>();
        let witnessLinks = 0;
        const visit = (ref: InferenceSupportRef) => {
          if (nodes.has(ref.node)) return;
          nodes.add(ref.node);
          witnessLinks += ref.node.premises.length;
          ref.node.premises.forEach(visit);
        };
        witnesses.forEach((ref) => {
          if (ref) visit(ref);
        });
        return {
          facts: facts.length,
          templates: edges.length,
          premiseLinks: edges.reduce((sum, edge) => sum + edge.premises.length, 0),
          witnessLinks,
          // Serialized immutable content weight, not an attribution of JavaScript heap overhead.
          encodedBytes: 2 * stableKey([facts, edges]).length,
          materialization: { ...materialization },
        };
      },
    };
    if (!allowExtension) {
      // Fixed-world consumers authenticate the original data-property descriptors;
      // mutations remain observable to that guard rather than failing at assignment.
      Object.defineProperties(workspace, {
        snapshot: { value: snapshot, writable: true, configurable: true, enumerable: true },
        authorized: { value: authorized, writable: true, configurable: true, enumerable: true },
      });
    }
    ownedWorkspaces.set(workspace, {
      prototype: Object.getPrototypeOf(workspace),
      properties: Object.getOwnPropertyDescriptors(workspace),
      producerFrame: producerFrame.valid,
      guardWork: 24 + producerFrame.work,
      edges: Object.freeze({ count: () => edges.length, at: edgeAt }),
    });
    return workspace;
  };
  return make();
}
