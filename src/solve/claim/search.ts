import { createProofAgenda } from './agenda';
import { createFactIndex } from './factIndex';
import { applicationId, applicationShape, compare, factKey, immutable, stableKey } from './identity';
import { proofContext, ruleMetadata } from './policy';
import { buildSchoolRenderPlan } from './render';
import { schoolPlanRootBlock } from './schoolRenderPlan';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { createReplaySession, replay, searchLimits } from './replay';
import type {
  Application,
  Candidate,
  Claim,
  EvidenceRef,
  ReplayedProof,
  RuleProposal,
  RuleResult,
  SearchLimits,
  SearchRequest,
  SearchResult,
  SearchStats,
} from './types';

interface Alternative {
  readonly identity: string;
  readonly candidate: Candidate;
  readonly proof: ReplayedProof;
  /** `Infinity` for a proof the presenter cannot print, so it ranks after every printable one. */
  readonly blocks: number;
  readonly signature: string;
  /** False when building the render plan of this root throws. */
  readonly presentable: boolean;
  readonly renderError?: string;
}
const rank = (a: Alternative, b: Alternative): number =>
  a.proof.cost - b.proof.cost || a.blocks - b.blocks || compare(a.signature, b.signature);
/** Bounded alternative-DAG search. A frontier eviction never rewrites archived provenance. */
export function search(request: SearchRequest): SearchResult;
export function search(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchResult<SchoolRenderPlan>;
export function search(request: SearchRequest<SchoolContinuationPolicy | undefined>): SearchResult<SchoolRenderPlan> {
  const snapshot = immutable(request.snapshot);
  const limits = searchLimits(request.limits, snapshot);
  const context = proofContext(request.context);
  if ((context.method === 'volume' || request.snapshot.section) && !request.goalPolicy)
    throw new Error(request.snapshot.section ? 'Section proof requires a goal policy' : 'Volume proof requires a goal policy');
  const rules = [...request.rules].sort((a, b) => compare(a.id, b.id));
  if (new Set(rules.map((rule) => rule.id)).size !== rules.length) throw new Error('Duplicate rule registration');
  const replayCandidate = createReplaySession(snapshot, rules, limits, request.authority, context);
  const store: Record<string, Application> = Object.create(null);
  const facts = new Map<string, Claim>(),
    frontier = new Map<string, Alternative[]>();
  const frontierRevisions = new Map<string, number>();
  const chargedGoals: { root: EvidenceRef; accepted: boolean }[] = [];
  let attemptedHits = 0,
    frontierAdditions = 0,
    frontierEvictions = 0;
  const checkedBindings = new Map<string, RuleResult | null>();
  const attempted = new Set<string>(),
    caps = new Set<keyof SearchLimits>();
  const pruned = new Set<'incompatible-producers'>();
  const counters = { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0 };
  let stopped = false,
    best: Alternative | undefined;
  // With deferred producers, stage A keeps one per fact and the rest are widened in place afterwards.
  let alternativeCap =
      request.producers === undefined || request.producers === 'all' ? limits.alternatives : Math.min(1, limits.alternatives),
    proposalCeiling = limits.proposals;
  const reserve = new Set<string>();
  const charge = (key: 'proposals' | 'combinations' | 'expansions' | 'goals'): boolean => {
    if (counters[key] >= (key === 'proposals' ? Math.min(limits.proposals, proposalCeiling) : limits[key])) {
      caps.add(key);
      stopped = true;
      return false;
    }
    counters[key]++;
    return true;
  };
  const bounded = (key: keyof SearchLimits) => {
    caps.add(key);
    stopped = true;
  };
  const capFromReplay = (error: string) => {
    if (error.includes('depth budget')) caps.add('depth');
    if (error.includes('Goal corner budget')) caps.add('goalCorners');
    if (error.includes('Auxiliary point budget')) caps.add('auxiliaries');
    if (error.includes('operation budget')) caps.add('replayOperations');
  };
  // Semantic presentation can depend on the root output slot, as well as the immutable premise DAG.
  // A presentation error while ranking is a property of that candidate, never of the whole search.
  const plans = new Map<string, SchoolRenderPlan | { readonly failed: string }>();
  const renderRejected: { root: EvidenceRef; rule: string; error: string }[] = [];
  let renderRejectedCount = 0;
  const alternative = (candidate: Candidate, proof: ReplayedProof): Alternative => {
    let signature: string | undefined;
    const plan = (): SchoolRenderPlan | { readonly failed: string } => {
      const key = stableKey([candidate.root.app, candidate.root.output]);
      let found = plans.get(key);
      if (!found) {
        try {
          found = buildSchoolRenderPlan(snapshot, proof, rules, {
            policy: request.renderPolicy,
            schoolPresentation: request.schoolPresentation,
          });
        } catch (error) {
          found = { failed: error instanceof Error ? error.message : String(error) };
        }
        plans.set(key, found);
      }
      return found;
    };
    return {
      identity: stableKey([candidate.root, candidate.applications]),
      candidate,
      proof,
      get blocks() {
        const found = plan();
        return 'failed' in found ? Number.POSITIVE_INFINITY : found.blocks.length;
      },
      get presentable() {
        return !('failed' in plan());
      },
      get renderError() {
        const found = plan();
        return 'failed' in found ? found.failed : undefined;
      },
      get signature() {
        const found = plan();
        if ('failed' in found) return stableKey(['unpresentable', candidate.root, candidate.applications]);
        // Renderer IDs include ordered premise edges and their output slots, not only app shapes.
        const blocks = found.blocks;
        return (signature ??= stableKey([
          applicationShape(store[candidate.root.app]),
          candidate.root.output,
          schoolPlanRootBlock(found, candidate.root).id,
          [...blocks].sort((a, b) => compare(a.id, b.id)).map((block) => [block.id, block.dependsOn]),
        ]));
      },
    };
  };
  const index = createFactIndex();
  const agenda = createProofAgenda<Alternative>({
    rules: rules.filter((rule) => ruleMetadata(rule).family !== 'beyond-syllabus'),
    publish: (claims, spend) =>
      index.append(
        claims.map((claim) => ({ key: factKey(claim), claim })),
        spend,
      ),
    view: (spend, shapes) => {
      const entries = index.capture(shapes, spend);
      return (
        entries && {
          snapshot,
          facts: entries,
          byKey: index.keyed(entries),
          factRevision: shapes === undefined ? index.revision : undefined,
          spend,
        }
      );
    },
    frontier: (key) => ({ revision: frontierRevisions.get(key) ?? 0, alternatives: (frontier.get(key) ?? []).slice(0, alternativeCap) }),
    identity: (entry) => entry.identity,
    spend: charge,
    stopped: () => stopped,
    valid: (proposal, rule, binding) => {
      if (
        proposal.binding.kind === rule.id &&
        proposal.premises.length <= limits.facts &&
        (!binding || stableKey(binding) === stableKey(proposal.binding))
      )
        return true;
      counters.discarded++;
      return false;
    },
    admit,
  });
  agenda.run();
  if (!stopped && reserve.size && (!best || request.producers === 'first-then-all')) {
    // Stage B: re-admit the deferred producers of facts that had several, and combine only the new tuples.
    // A proof already found may use at most as much again to improve; without one, the whole budget remains.
    if (best) proposalCeiling = Math.min(limits.proposals, counters.proposals * 2);
    alternativeCap = limits.alternatives;
    const widened = [...reserve].sort(compare);
    for (const key of widened) frontierRevisions.set(key, (frontierRevisions.get(key) ?? 0) + 1);
    reserve.clear();
    agenda.notify([], widened);
    agenda.run();
  }
  // Deferred producers that were never combined make the closure bounded, not exhausted.
  if (reserve.size) caps.add('alternatives');
  const stats: SearchStats = immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] });
  const archive = immutable(store);
  const diagnose = () =>
    immutable({
      ...agenda.diagnostics(),
      attemptedHits,
      frontierAdditions,
      frontierEvictions,
      chargedGoals,
      renderRejected,
      renderRejectedCount,
    });
  if (!best)
    return {
      agenda: diagnose(),
      status: 'not-found',
      reason: caps.size ? 'budget' : renderRejectedCount ? 'presentation' : pruned.size ? 'pruned' : 'closure-exhausted',
      store: archive,
      stats,
    };
  const final = replay(snapshot, best.candidate, archive, rules, limits, request.authority, { context, goalPolicy: request.goalPolicy });
  if (!final.ok) throw new Error(`Final proof replay failed: ${final.error}`);
  let renderPlan: SchoolRenderPlan;
  try {
    renderPlan = buildSchoolRenderPlan(snapshot, final.proof, rules, {
      policy: request.renderPolicy,
      schoolPresentation: request.schoolPresentation,
    });
  } catch (error) {
    reject(best.candidate.root, error instanceof Error ? error.message : String(error));
    return { agenda: diagnose(), status: 'not-found', reason: 'presentation', store: archive, stats };
  }
  return {
    agenda: diagnose(),
    status: 'proved',
    renderPlan,
    candidate: best.candidate,
    proof: final.proof,
    store: archive,
    stats,
    search: caps.size || pruned.size ? 'bounded' : 'exhausted',
  };

  function reject(root: EvidenceRef, error: string): void {
    renderRejectedCount++;
    if (renderRejected.length < 16) renderRejected.push({ root, rule: store[root.app]?.rule ?? '', error });
  }

  function admit(proposal: RuleProposal, selected: readonly Alternative[]): void {
    const rule = rules.find((item) => item.id === proposal.binding.kind)!;
    const premises: EvidenceRef[] = selected.map((entry) => entry.candidate.root);
    const stamp = stableKey([proposal.binding, premises]);
    if (attempted.has(stamp)) {
      attemptedHits++;
      return;
    }
    attempted.add(stamp);
    const premiseClaims = premises.map((ref) => store[ref.app].outputs[ref.output]);
    const checkKey = stableKey([proposal.binding, premiseClaims]);
    let checked = checkedBindings.get(checkKey);
    if (checked === undefined) {
      checked = immutable(rule.check(snapshot, proposal.binding, premiseClaims));
      checkedBindings.set(checkKey, checked);
    }
    if (!checked || !checked.outputs.length || checked.outputs.length > limits.facts) {
      counters.discarded++;
      return;
    }
    const payload = {
      snapshot: snapshot.id,
      rule: rule.id,
      revision: rule.revision,
      binding: proposal.binding,
      premises,
      outputs: checked.outputs,
      introduces: checked.introduces,
    };
    const app: Application = immutable({ ...payload, id: applicationId(payload) });
    if (store[app.id]) {
      if (stableKey(store[app.id]) !== stableKey(app)) throw new Error('Application identity collision');
      return;
    }
    if (counters.applications >= limits.applications) {
      bounded('applications');
      return;
    }
    const added = new Set(app.outputs.map(factKey).filter((key) => !facts.has(key)));
    if (facts.size + added.size > limits.facts) {
      bounded('facts');
      return;
    }
    const ids = [...new Set([...selected.flatMap((entry) => entry.candidate.applications), app.id])].sort(compare);
    // Evidence refs keep their exact producers. Independent equal cooutputs may coexist;
    // replay owns ancestor-repeat normalization, construction ownership and full DAG validation.
    const root = { app: app.id, output: 0, fact: factKey(app.outputs[0]) };
    const candidate = immutable({ root, applications: ids });
    const result = replayCandidate(candidate, { ...store, [app.id]: app });
    if (!result.ok) {
      if (result.error === 'Conclusion depends on itself' || result.error === 'Conflicting construction ownership')
        pruned.add('incompatible-producers');
      capFromReplay(result.error);
      counters.discarded++;
      return;
    }
    store[app.id] = app;
    counters.applications++;
    const newClaims: Claim[] = [],
      changedKeys: string[] = [];
    for (const [output, claim] of app.outputs.entries()) {
      const key = factKey(claim);
      if (!facts.has(key)) {
        facts.set(key, claim);
        newClaims.push(claim);
        counters.facts++;
      }
      const nextCandidate = immutable({ ...candidate, root: { app: app.id, output, fact: key } });
      const proof = immutable({ ...result.proof, root: nextCandidate.root });
      const next = alternative(nextCandidate, proof);
      if (request.goal(claim)) {
        if (!charge('goals')) return;
        const accepted = !request.goalPolicy || request.goalPolicy.accept(snapshot, proof);
        chargedGoals.push({ root: nextCandidate.root, accepted });
        if (accepted && !next.presentable) {
          // A root that cannot be printed never becomes the answer; it may still print inside a larger proof.
          reject(nextCandidate.root, next.renderError!);
          counters.discarded++;
        } else if (accepted) {
          if (!best || rank(next, best) < 0) best = next;
        } else counters.discarded++;
      }
      const options = frontier.get(key) ?? [];
      if (options.some((existing) => stableKey(existing.candidate.applications) === stableKey(ids))) continue;
      const ranked = [...options, next].sort(rank);
      const retained = ranked.slice(0, limits.alternatives);
      if (ranked.length > retained.length) {
        counters.discarded += ranked.length - retained.length;
        caps.add('alternatives');
      }
      // The agenda sees only the active prefix; the rest waits in reserve for the widening stage.
      const before = options.slice(0, alternativeCap),
        active = retained.slice(0, alternativeCap);
      if (retained.length > active.length) reserve.add(key);
      if (active.length !== before.length || active.some((entry, i) => entry !== before[i])) {
        frontierRevisions.set(key, (frontierRevisions.get(key) ?? 0) + 1);
        changedKeys.push(key);
        frontierAdditions += active.filter((entry) => !before.includes(entry)).length;
        frontierEvictions += before.filter((entry) => !active.includes(entry)).length;
      }
      frontier.set(key, retained);
    }
    agenda.notify(
      newClaims.sort((a, b) => compare(factKey(a), factKey(b))),
      [...new Set(changedKeys)].sort(compare),
    );
  }
}
