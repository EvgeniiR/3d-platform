/** Immutable inference records shared only by exact source and semantic proof context (D-100). */
import { applicationId, factKey, hasSnapshotIdentity, immutable, isImmutableData, stableKey } from './identity';
import { applicationCost, proofContext, ruleAllowed } from './policy';
import { bindingPoints } from './replay';
import type { RuleCheckMemo } from './ruleCheckMemo';
import { claimPoints, definitionParents, holds } from './truth';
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
  SearchLimits,
  SourceAuthority,
} from './types';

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

export interface InferenceTemplate extends InferenceEdge {
  readonly key: string;
  /** Exact checked output representation, independently of interned semantic fact identity. */
  readonly conclusions: readonly Claim[];
  readonly rule: RuleBinding['kind'];
  readonly revision: 1;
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
  readonly authorized: boolean;
  fact(key: string): number | undefined;
  witness(fact: number): InferenceSupportRef | undefined;
  establish(fact: number, support: InferenceSupportRef): void;
  intern(
    binding: RuleBinding,
    premises: readonly number[],
    memo?: RuleCheckMemo,
    capacity?: Pick<SearchLimits, 'facts' | 'applications'>,
  ): { readonly edge: InferenceTemplate; readonly added: boolean } | null;
  materialize(root: InferenceSupportRef, memo?: RuleCheckMemo): { readonly candidate: Candidate; readonly store: ApplicationStore };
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

// Factory membership authenticates the producer object, not a caller's choice of authority.
const ownedWorkspaces = new WeakMap<
  object,
  {
    readonly prototype: object | null;
    readonly properties: PropertyDescriptorMap;
    readonly producerFrame: () => boolean;
    readonly guardWork: number;
  }
>();

/** Logical descriptor visits charged by consumers that repeatedly authenticate a borrowed capability. */
export function inferenceWorkspaceGuardWork(value: object): number {
  return ownedWorkspaces.get(value)?.guardWork ?? 1;
}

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

export function createInferenceWorkspace(
  input: ProofSnapshot,
  inputContext: ProofContext,
  inputRegistry: RuleRegistry,
  authority: SourceAuthority,
  inputMaterializationLimits: InferenceMaterializationLimits = INFERENCE_MATERIALIZATION_LIMITS,
): InferenceWorkspace {
  const materializationLimits = Object.freeze({ ...inputMaterializationLimits });
  for (const limit of Object.values(materializationLimits))
    if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid materialization cache limit');
  const snapshot = immutable(input),
    context = proofContext(inputContext);
  const registry = Object.freeze(inputRegistry.map((rule) => Object.freeze({ ...rule })));
  if (new Set(registry.map((rule) => rule.id)).size !== registry.length) throw Error('Duplicate rule registration');
  const producerFrame = producerMetadataFrame(registry);
  const namespace = immutable({});
  const sourceKey = stableKey(snapshot),
    contextKey = stableKey(context);
  const validate = authority.validate,
    goalCorner = authority.goalCorner;
  const authorized = hasSnapshotIdentity(snapshot) && validate(snapshot);
  const metadata = (rules: RuleRegistry) =>
    stableKey(
      rules
        .map(({ id, revision, cost, chapter, family, print }) => ({ id, revision, cost, chapter, family, print }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  const registryKey = metadata(registry);
  const make = (archive?: WorkspaceArchive): InferenceWorkspace => {
    // Weak keys do not retain a support's ancestry; each immutable application is charged in full.
    // Forks share checked templates but start a fresh memo, including its admission bounds.
    const materialized = new WeakMap<InferenceSupportRef['node'], Application>();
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
    let factView = Object.freeze([...facts]),
      edgeView = Object.freeze([...edges]);
    const workspace: InferenceWorkspace = {
      snapshot,
      context,
      registry,
      authorized,
      namespace,
      get facts() {
        return factView;
      },
      get edges() {
        return edgeView;
      },
      fact: (key) => factIds.get(key),
      witness: (fact) => witnesses[fact],
      establish(fact, support) {
        if (
          support.node.namespace !== namespace ||
          support.node.edge !== edges[support.node.inference] ||
          edges[support.node.inference]?.outputs[support.output] !== fact
        )
          throw Error('Foreign inference support');
        if (!witnesses[fact]) witnesses[fact] = immutable(support);
      },
      producers: (fact) => Object.freeze([...(producers.get(fact) ?? [])]),
      intern(binding, premises, memo, capacity) {
        binding = immutable(binding);
        premises = immutable(premises);
        if (!authorized || premises.some((id) => !facts[id])) return null;
        const rule = registry.find((item) => item.id === binding.kind);
        if (!rule || !ruleAllowed(rule, context)) return null;
        const inputs = premises.map((id) => facts[id]);
        const checked = memo ? memo.check(snapshot, context, rule, binding, inputs) : rule.check(snapshot, binding, inputs);
        if (!checked || !checked.outputs.length || checked.introduces.length > 1) return null;
        const keys = checked.outputs.map(factKey);
        if (new Set(keys).size !== keys.length || !checked.outputs.every((claim) => holds(snapshot, claim))) return null;
        const key = stableKey([rule.id, rule.revision, binding, premises]);
        const previous = templateIds.get(key);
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
        templateIds.set(key, edge.id);
        edges.push(edge);
        factView = Object.freeze([...facts]);
        edgeView = Object.freeze([...edges]);
        for (const [output, fact] of edge.outputs.entries()) {
          const refs = producers.get(fact) ?? [];
          refs.push({ inference: edge.id, output });
          producers.set(fact, refs);
        }
        return { edge, added: true };
      },
      materialize(root, memo) {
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
          if (cached) {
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
            : memo
              ? memo.check(snapshot, context, rule, edge.binding, inputs)
              : rule.check(snapshot, edge.binding, inputs);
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
          otherAuthority === authority &&
          otherAuthority.validate === validate &&
          otherAuthority.goalCorner === goalCorner &&
          stableKey(other) === sourceKey &&
          stableKey(proofContext(otherContext)) === contextKey &&
          metadata(otherRegistry) === registryKey &&
          otherRegistry.every((rule) => registry.find((item) => item.id === rule.id)?.check === rule.check)
        );
      },
      fork: () => make({ facts, templates: edges, witnesses }),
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
    ownedWorkspaces.set(workspace, {
      prototype: Object.getPrototypeOf(workspace),
      properties: Object.getOwnPropertyDescriptors(workspace),
      producerFrame: producerFrame.valid,
      guardWork: 24 + producerFrame.work,
    });
    return workspace;
  };
  return make();
}
