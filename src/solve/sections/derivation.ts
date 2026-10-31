/** A local table of checked facts built by applying registered theorems to demanded or proposed premises; nothing here is evidence by itself. */
import { applicationId, factKey, immutable, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import type { CheckedFragmentData } from '../claim/checkedFragments';
import type {
  Application,
  Claim,
  EvidenceRef,
  FactEntry,
  ProofContext,
  ProofSnapshot,
  RuleBinding,
  RuleRegistry,
  RuleSpec,
  RuleView,
} from '../claim/types';
import type { RuleDemand } from '../planning/demandTypes';
import { bindSourceDeclarationPlanes } from '../rules/definitionBoxPrism';

export interface DerivedFact {
  readonly claim: Claim;
  readonly ref: EvidenceRef;
}

export class Derivation {
  readonly facts = new Map<string, DerivedFact>();
  readonly applications: Application[] = [];
  /** Facts by key, in the order they were established. */
  private readonly entries: FactEntry[] = [];
  private readonly entryByKey = new Map<string, FactEntry>();
  private readonly byKey = new Map<string, DerivedFact>();
  /** Proposals of `saturate` already applied, so that a later call continues instead of repeating. */
  private readonly saturated = new Set<string>();

  constructor(
    readonly snapshot: ProofSnapshot,
    readonly registry: RuleRegistry,
    public spend: () => boolean,
  ) {}

  /** A copy that continues from these facts without disturbing them if the attempt fails. */
  fork(): Derivation {
    const copy = new Derivation(this.snapshot, this.registry, this.spend);
    for (const [shape, fact] of this.facts) copy.facts.set(shape, fact);
    for (const entry of this.entries) copy.entries.push(entry);
    for (const [key, fact] of this.byKey) copy.byKey.set(key, fact);
    for (const [key, entry] of this.entryByKey) copy.entryByKey.set(key, entry);
    copy.applications.push(...this.applications);
    for (const key of this.saturated) copy.saturated.add(key);
    return copy;
  }

  /** Continues from the facts of a fork that succeeded, where this one is to follow it. */
  adopt(other: Derivation): void {
    this.facts.clear();
    for (const [shape, fact] of other.facts) this.facts.set(shape, fact);
    this.entries.length = 0;
    this.entries.push(...other.entries);
    this.byKey.clear();
    for (const [key, fact] of other.byKey) this.byKey.set(key, fact);
    this.entryByKey.clear();
    for (const [key, entry] of other.entryByKey) this.entryByKey.set(key, entry);
    this.applications.length = 0;
    this.applications.push(...other.applications);
    for (const key of other.saturated) this.saturated.add(key);
  }

  refOf(claim: Claim): EvidenceRef | undefined {
    return this.byKey.get(factKey(claim))?.ref;
  }

  fact(pattern: Parameters<typeof factShape>[0]): DerivedFact | undefined {
    return this.facts.get(factShape(pattern));
  }

  private rule(id: string): RuleSpec | undefined {
    return this.registry.find((candidate) => candidate.id === id);
  }

  /** Applies one rule instance to the given premises; false when the original checker refuses it or work runs out. */
  apply(rule: RuleSpec, binding: RuleBinding, premises: readonly DerivedFact[]): boolean {
    const checked = rule.check(
      this.snapshot,
      binding,
      premises.map((premise) => premise.claim),
    );
    if (!checked) return false;
    const data = immutable({
      snapshot: this.snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding,
      premises: premises.map((premise) => premise.ref),
      ...checked,
    });
    const application = immutable({ ...data, id: applicationId(data) });
    this.applications.push(application);
    for (const [output, claim] of application.outputs.entries()) {
      if (!this.spend()) return false;
      const shape = factShape(claim);
      if (this.facts.has(shape)) continue;
      const fact = { claim, ref: { app: application.id, output, fact: factKey(claim) } };
      this.facts.set(shape, fact);
      const entry = { claim, key: fact.ref.fact };
      this.entries.push(entry);
      this.entryByKey.set(entry.key, entry);
      this.byKey.set(fact.ref.fact, fact);
    }
    return true;
  }

  /** One demand of a recipe: the bound rule, its premises named by pattern, with the rule's own order selection as a fallback. */
  demand(demand: RuleDemand): boolean {
    const binding: RuleBinding = bindSourceDeclarationPlanes(this.snapshot, demand.binding);
    const rule = this.rule(binding.kind);
    const premises = demand.facts.map((pattern) => this.facts.get(factShape(pattern)));
    if (!rule || premises.some((premise) => !premise)) return false;
    if (this.apply(rule, binding, premises as DerivedFact[])) return true;
    // The algorithm proposes roles, not an ordered hypothesis schema. The original theorem package selects that order.
    for (const candidate of rule.boundDiscovery?.propose(this.view([binding]), binding) ?? rule.propose(this.view([binding]))) {
      if (!this.spend()) return false;
      if (stableKey(candidate.binding) !== stableKey(binding)) continue;
      const selected = candidate.premises.map((key) => this.byKey.get(key));
      if (selected.some((premise) => !premise)) continue;
      if (this.apply(rule, binding, selected as DerivedFact[])) return true;
    }
    return false;
  }

  view(requestedBindings?: readonly RuleBinding[]): RuleView {
    return {
      snapshot: this.snapshot,
      facts: this.entries,
      byKey: this.entryByKey,
      ...(requestedBindings ? { requestedBindings } : {}),
      spend: this.spend,
    };
  }

  /** Every proposal of the named rules over the current facts, applied once; returns how many new facts appeared. */
  saturate(ruleIds: readonly string[], rounds: number): number {
    const before = this.facts.size;
    const done = this.saturated;
    for (let round = 0; round < rounds; round++) {
      const start = this.facts.size;
      for (const id of ruleIds) {
        const rule = this.rule(id);
        if (!rule) continue;
        for (const proposal of [...rule.propose(this.view())]) {
          if (!this.spend()) return this.facts.size - before;
          const key = stableKey([proposal.binding, proposal.premises]);
          if (done.has(key)) continue;
          done.add(key);
          const premises = proposal.premises.map((fact) => this.byKey.get(fact));
          if (premises.some((premise) => !premise)) continue;
          this.apply(rule, proposal.binding, premises as DerivedFact[]);
        }
      }
      if (this.facts.size === start) break;
    }
    return this.facts.size - before;
  }

  /** The fragment that exposes one fact together with exactly the applications it rests on. */
  fragment(context: ProofContext, output: EvidenceRef): CheckedFragmentData {
    // Equal applications share their content-derived id; a fragment lists each once.
    const byId = new Map(this.applications.map((app) => [app.id, app])),
      ancestry = new Set<string>();
    const visit = (ref: EvidenceRef) => {
      if (ancestry.has(ref.app)) return;
      const app = byId.get(ref.app);
      if (!app) throw Error('Section certificate has an unknown producer');
      ancestry.add(ref.app);
      app.premises.forEach(visit);
    };
    visit(output);
    return immutable({
      snapshot: this.snapshot,
      context,
      outputs: [output],
      applications: [...byId.values()].filter((app) => ancestry.has(app.id)),
    });
  }
}
