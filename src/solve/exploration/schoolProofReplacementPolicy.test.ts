/** Real checking, competition, publication and session replacement over a controlled registered theorem graph. */
import { afterEach, expect, it, vi } from 'vitest';
import { radEq } from '../../math/rad';
import { compete, type CompetitionPlan } from '../claim/competition';
import { activeCompetitionScope, withCompetitionScope } from '../claim/competitionScope';
import { application, fixtureAuthority, graphRule, GOAL, q, R, ref, source, world, X, Y } from '../claim/core.testSupport';
import { createCheckedFragmentScope } from '../claim/checkedFragments';
import { replay, searchLimits } from '../claim/replay';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { proofSemanticSignature } from '../claim/proofQuality';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import { valueFreeKey } from '../claim/valueFree';
import type { Claim, ReplayedProof, RuleBinding, RuleSpec } from '../claim/types';
import { solve } from '../solvers';
import type { Solution, SolveOutcome } from '../types';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import { createSchoolProofProvider, registerSchoolProofSession } from './schoolProofProvider';
import { createGuidedSession, guidedContinuationControl } from './session';
import { schoolFragmentData } from './schoolProofFragments';
import { transferOf } from './schoolProofTransfer';
import type { SchoolProofTransfer } from './schoolProofSearchTypes';
import { expectOk, libraryRequest, walkToCompletion, type SchoolView } from './schoolProofExploration.testSupport';

vi.mock('../solvers', () => ({ solve: vi.fn() }));
afterEach(() => vi.mocked(solve).mockReset());

const oldHeight: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'D'] };
const alternateHeight: RuleBinding = { kind: 'metric.equal-segment', first: ['B', 'A'], second: ['D', 'A'] };
const otherLength: RuleBinding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'C'] };
const extraWork: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const otherConsumer: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'D', b: 'B' };
const diagonal: Claim = { kind: 'length-sq', segment: ['B', 'C'], value: q('2') };
const slant: Claim = { kind: 'length-sq', segment: ['B', 'D'], value: q('2') };
const sameBinding = (a: RuleBinding, b: RuleBinding) => stableKey(a) === stableKey(b);
const root = (proof: ReplayedProof) => proof.applications.find((app) => app.id === proof.root.app)!;
const rootFoot = (proof: ReplayedProof) => {
  const binding = root(proof).binding;
  return binding.kind === 'distance.perpendicular' ? binding.foot : undefined;
};

function combine(variants: readonly RuleSpec[], family: RuleSpec['family']): RuleSpec {
  return {
    ...variants[0],
    family,
    *propose(view) {
      for (const rule of variants) yield* rule.propose(view);
    },
    check: (...args) => {
      for (const rule of variants) {
        const checked = rule.check(...args);
        if (checked) return checked;
      }
      return null;
    },
  };
}

function fixture(strictDonor: boolean) {
  const base = world(),
    snapshot = freezeSnapshot({
      ...base,
      sources: {
        ...base.sources,
        'edge-copy': { claim: R, origin: { kind: 'template', clause: 'another-stated-edge' } },
      },
    });
  const rootA: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const rootB: RuleBinding = { ...rootA, foot: 'B' };
  const rules = [
    combine(
      ['edge', 'edge-copy'].map((source) => graphRule({ kind: 'source.admit', source }, [], [R])),
      'definition',
    ),
    combine(
      [graphRule(oldHeight, [R], [Y], 1), graphRule(alternateHeight, [R], [Y], 1), graphRule(otherLength, [R], [X], 1)],
      'planimetry',
    ),
    combine(
      [
        graphRule(extraWork, [R], [diagonal], 2),
        graphRule(otherConsumer, [R, diagonal], [slant], 2),
        graphRule(otherConsumer, [R], [slant], 2),
      ],
      'definition',
    ),
    combine([graphRule(rootA, [Y, X, slant], [GOAL], 1), graphRule(rootB, [Y, X, slant], [GOAL], 1)], 'definition'),
  ];
  const policies: { plan: string; accepted: boolean; foot: string | undefined; alternate: boolean }[] = [];
  const published: { plan: string; proof: ReplayedProof; auxiliaries: number }[] = [];
  const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
  const producer = (proof: ReplayedProof, claim: Claim) => {
    const ref = root(proof).premises.find((ref) => ref.fact === factKey(claim))!;
    return proof.applications.find((app) => app.id === ref.app)!;
  };
  const sourceOf = (proof: ReplayedProof, app: ReplayedProof['applications'][number]) => {
    const parent = proof.applications.find((other) => other.id === app.premises[0]?.app);
    return parent?.binding.kind === 'source.admit' ? parent.binding.source : undefined;
  };
  const plans = (): CompetitionPlan[] =>
    ['a-old', 'b-donor', 'c-extra', 'd-extra'].map((id) => {
      const donor = id === 'b-donor',
        long = id === 'a-old' || donor;
      return {
        id,
        snapshot,
        goal,
        producers: 'all',
        ...(donor ? { auxiliaryAllowance: 4 as const } : {}),
        rules: rules.map((rule) => ({
          ...rule,
          *propose(view) {
            for (const proposal of rule.propose(view)) {
              const binding = proposal.binding;
              if (binding.kind === 'source.admit' && binding.source === 'edge-copy' && id !== 'd-extra') continue;
              if (
                binding.kind === 'metric.equal-segment' &&
                !sameBinding(binding, otherLength) &&
                !sameBinding(binding, donor ? alternateHeight : oldHeight)
              )
                continue;
              if (
                binding.kind === 'metric.pythagoras' &&
                (sameBinding(binding, extraWork) ? !long : proposal.premises.length !== (long ? 2 : 1))
              )
                continue;
              if (binding.kind === 'distance.perpendicular' && binding.foot !== (donor ? 'B' : 'A')) continue;
              yield proposal;
            }
          },
        })),
        goalPolicy: {
          id,
          accept: (_snapshot, proof) => {
            const height = producer(proof, Y),
              other = producer(proof, slant),
              length = producer(proof, X);
            const alternate = sameBinding(height.binding, alternateHeight);
            const accepted =
              sameBinding(height.binding, donor ? alternateHeight : oldHeight) &&
              sourceOf(proof, height) === 'edge' &&
              sourceOf(proof, length) === 'edge' &&
              other.premises.length === (long ? 2 : 1) &&
              (long || sourceOf(proof, other) === (id === 'd-extra' ? 'edge-copy' : 'edge')) &&
              (donor ? !strictDonor || rootFoot(proof) === 'B' : rootFoot(proof) === 'A');
            policies.push({ plan: id, accepted, foot: rootFoot(proof), alternate });
            return accepted;
          },
        },
      };
    });
  const finalize = (proof: ReplayedProof) => {
    const steps = proof.applications.map((app) => ({
      id: app.id,
      title: app.rule,
      note: 'Checked fixture theorem.',
      lines: ['1=1'],
      cues: [],
    }));
    const solution: Solution = { method: 'synthetic', question: 'Distance', answerTex: '1', steps, cues: [], warnings: [] };
    return {
      solution,
      rendered: { names: { A: 'A', B: 'B', C: 'C', D: 'D' }, diagnostics: Object.fromEntries(steps.map((step) => [step.id, [step.id]])) },
    };
  };
  const run = (): SolveOutcome => {
    const result = compete({
      plans: plans(),
      candidateBudget: 1,
      context,
      registry: rules,
      authority: fixtureAuthority,
      renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
      readValue: (_plan, claim) => (goal(claim) ? q('1') : null),
      equalValues: radEq,
      finalize: (_plan, proof) => finalize(proof),
      observeCandidates: (pool) => {
        for (const entry of pool.candidates)
          published.push({ plan: entry.plan.id, proof: entry.proof, auxiliaries: entry.limits.auxiliaries });
      },
    });
    if (result.status !== 'proved') return { ok: false, error: result.status };
    const publication = finalize(result.proof);
    return {
      ok: true,
      solution: publication.solution,
      diagnostics: {
        kind: 'semantic-proof',
        snapshot: result.snapshot,
        proof: result.proof,
        blocks: publication.rendered.diagnostics,
        names: publication.rendered.names,
      },
    };
  };
  const transfer = (plan: string): SchoolProofTransfer => {
    let result: SchoolProofTransfer | undefined;
    withCompetitionScope(
      {
        id: `fixture:${plan}`,
        plans: (_competition, entry) => entry.id === plan,
        collect: (pool, competition) => {
          const entry = pool.candidates.find((entry) => entry.plan.id === plan);
          if (entry) result = transferOf(competition, entry);
        },
      },
      run,
    );
    if (!result) throw Error(`No checked fixture transfer ${plan}`);
    return result;
  };
  const request = { ...libraryRequest('cube-line-plane'), options: { limits: { witnesses: 4 } } };
  vi.mocked(solve).mockImplementation(run);
  const provider = createSchoolProofProvider(request);
  provider.advance();
  if (!provider.witnesses.length) throw Error(`Fixture admission failed: ${provider.stops}`);
  const session = createGuidedSession(provider);
  registerSchoolProofSession(session, provider);
  const original = published.find((entry) => entry.plan === 'a-old')!.proof;
  return { snapshot, rules, policies, published, provider, session, original, transfer };
}

const target = (view: SchoolView) => {
  const result = view.outline!.nodes.find((node) => valueFreeKey(node.quantity.claim) === valueFreeKey(Y));
  if (!result) throw Error('No interior height goal');
  return result;
};

it("replays downstream roles against a performed producer while preserving the other producer's cooutputs", () => {
  const snapshot = world();
  const rootBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const rules = [
    source(),
    combine([graphRule(oldHeight, [R], [Y, X]), graphRule(alternateHeight, [R], [Y, slant])], 'planimetry'),
    graphRule(rootBinding, [X, slant, Y, Y], [GOAL]),
  ];
  const given = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const first = application(snapshot, oldHeight, [ref(given)], [Y, X]);
  const second = application(snapshot, alternateHeight, [ref(given)], [Y, slant]);
  const reading = application(snapshot, rootBinding, [ref(first, 1), ref(second, 1), ref(first), ref(second)], [GOAL]);
  const apps = [given, first, second, reading];
  const initial = {
    plan: 'duplicated-conclusions',
    candidate: { root: ref(reading), applications: apps.map((app) => app.id) },
    store: Object.fromEntries(apps.map((app) => [app.id, app])),
    limits: searchLimits(),
  };
  const finalize = (proof: ReplayedProof) => {
    const steps = proof.applications.map((app) => ({
      id: app.id,
      title: app.rule,
      note: 'Checked fixture theorem.',
      lines: ['1=1'],
      cues: [],
    }));
    const solution: Solution = { method: 'synthetic', question: 'Repeated quantity', answerTex: '1', steps, cues: [], warnings: [] };
    return {
      solution,
      rendered: { names: { A: 'A', B: 'B', C: 'C', D: 'D' }, diagnostics: Object.fromEntries(steps.map((step) => [step.id, [step.id]])) },
    };
  };
  vi.mocked(solve).mockImplementation(() => {
    const outer = activeCompetitionScope();
    return withCompetitionScope(
      { ...outer, id: outer?.id ?? 'duplicated-fixture', inject: (competition) => outer?.inject?.(competition) ?? initial },
      () => {
        const outcome = compete({
          identity: 'duplicated-conclusion-fixture',
          plans: [
            {
              id: initial.plan,
              snapshot,
              goal: (claim) => factKey(claim) === factKey(GOAL),
              goalPolicy: { id: 'duplicated-conclusion-root', accept: (_source, proof) => proof.root.fact === factKey(GOAL) },
              rules,
            },
          ],
          context,
          registry: rules,
          authority: fixtureAuthority,
          renderPolicy: { id: 'fixture', split: (block) => [block.applications.map((app) => app.id)] },
          readValue: (_plan, claim) => (factKey(claim) === factKey(GOAL) ? q('1') : null),
          equalValues: radEq,
          finalize: (_plan, proof) => finalize(proof),
        });
        if (outcome.status !== 'proved') throw Error(outcome.status);
        const printed = finalize(outcome.proof);
        return {
          ok: true,
          solution: printed.solution,
          diagnostics: {
            kind: 'semantic-proof',
            snapshot: outcome.snapshot,
            proof: outcome.proof,
            blocks: printed.rendered.diagnostics,
            names: printed.rendered.names,
          },
        };
      },
    );
  });
  const provider = createSchoolProofProvider(libraryRequest('cube-line-plane'));
  provider.advance();
  expect(provider.witnesses).toHaveLength(1);
  const session = createGuidedSession(provider);
  registerSchoolProofSession(session, provider);
  const start = expectOk(session.view());
  const otherReading = application(snapshot, rootBinding, [ref(first, 1), ref(second, 1), ref(second), ref(second)], [GOAL]);
  const otherApps = [given, first, second, otherReading];
  expect(
    provider.adopt([
      {
        ...initial,
        competition: provider.searchJob({ prefix: provider.prefix.initial, commitments: [] })!.primary,
        candidate: { root: ref(otherReading), applications: otherApps.map((app) => app.id) },
        store: Object.fromEntries(otherApps.map((app) => [app.id, app])),
        signature: proofSemanticSignature({ applications: otherApps, root: ref(otherReading) }),
      },
    ]).adopted,
  ).toBe(1);
  const selectedRoot = expectOk(session.choose(start.state, start.choices[0].ref));
  const selectedFirst = expectOk(session.choose(selectedRoot.state, selectedRoot.choices[0].ref));
  const performedFirst = expectOk(session.choose(selectedFirst.state, selectedFirst.choices[0].ref));
  const prefix = expectOk(guidedContinuationControl(session)!.target(performedFirst.state)).prefix;
  // The alternate proof contains Y as an unused cooutput of the first producer,
  // but consumes only the second producer's Y. Worksheet equality cannot rewire it.
  expect(provider.prefix.compatible(prefix, provider.witnesses[0])).toBe(true);
  expect(provider.prefix.compatible(prefix, provider.witnesses[1])).toBe(false);
  const done = walkToCompletion(session, performedFirst);
  const completed = expectOk(session.complete(done.state));
  if (completed.evidence.kind !== 'semantic-proof') throw Error('No checked completion');
  const proof = completed.evidence.proof;
  const final = root(proof);
  expect(final.premises[2]).toEqual(final.premises[3]);
  expect(proof.applications.some((app) => sameBinding(app.binding, oldHeight) && app.outputs.length === 2)).toBe(true);
  expect(proof.applications.some((app) => sameBinding(app.binding, alternateHeight) && app.outputs.length === 2)).toBe(true);
  expect(
    replay(
      snapshot,
      { root: proof.root, applications: proof.applications.map((app) => app.id) },
      Object.fromEntries(proof.applications.map((app) => [app.id, app])),
      rules,
      undefined,
      fixtureAuthority,
      { context },
    ).ok,
  ).toBe(true);
  const publications = vi.mocked(solve).mock.calls.length;
  const repeated = walkToCompletion(session, expectOk(session.backtrack(done.state, start.state)));
  expectOk(session.complete(repeated.state));
  expect(vi.mocked(solve).mock.calls).toHaveLength(publications);

  // Performing the other concrete producer first changes the checked root,
  // despite equal values and identical source and public theorem labels.
  const back = expectOk(session.backtrack(repeated.state, start.state));
  const committed = expectOk(session.choose(back.state, back.choices[0].ref));
  const laterGoal = committed.openGoals.find(({ quantity }) => valueFreeKey(quantity.claim) === valueFreeKey(slant))!;
  expect(laterGoal).toBeDefined();
  const focused = expectOk(session.view(committed.state, laterGoal.ref));
  const selected = expectOk(session.choose(focused.state, focused.choices[0].ref));
  const performed = expectOk(session.choose(selected.state, selected.choices[0].ref));
  const alternate = walkToCompletion(session, performed);
  const alternateCompletion = expectOk(session.complete(alternate.state));
  expect(vi.mocked(solve).mock.calls.length).toBeGreaterThan(publications);
  if (alternateCompletion.evidence.kind !== 'semantic-proof') throw Error('No checked alternate completion');
  const alternateRoot = root(alternateCompletion.evidence.proof);
  expect(alternateRoot.premises[2]).toEqual(alternateRoot.premises[3]);
  expect(alternateRoot.premises[2].app).not.toBe(final.premises[2].app);
});

it('does not offer an aggregate-valid substitution rejected by both enrolled recipient policies', () => {
  const f = fixture(true),
    initial = expectOk(f.session.view()),
    donor = f.transfer('b-donor');
  const installed = expectOk(adoptSchoolProofs(f.session, initial.state, [donor]));
  const done = walkToCompletion(f.session, installed.view);
  const scope = createCheckedFragmentScope({ snapshot: f.snapshot, context, rules: f.rules, authority: fixtureAuthority });
  const old = f.original.applications.find((app) => sameBinding(app.binding, oldHeight))!;
  const alternate = Object.values(donor.store).find((app) => sameBinding(app.binding, alternateHeight))!;
  const oldPort = { app: old.id, output: 0, fact: factKey(Y) },
    alternatePort = { app: alternate.id, output: 0, fact: factKey(Y) };
  const original = scope.check(schoolFragmentData(f.snapshot, f.original, [f.original.root, oldPort]));
  const alternateProof = f.published.find((entry) => entry.plan === 'b-donor')!.proof;
  const replacement = scope.check(schoolFragmentData(f.snapshot, alternateProof, [alternatePort]));
  if (!original.ok || !replacement.ok) throw Error('Fixture fragment did not check');
  expect(scope.replace(original.fragment, replacement.fragment, [{ from: oldPort, to: alternatePort }]).ok).toBe(true);
  const before = f.provider.retention.witnesses;
  const focused = expectOk(f.session.view(done.state, target(done).goal));
  expect(focused.choices).toEqual([]);
  expect(focused.history).toEqual(done.history);
  expect(f.provider.retention.witnesses).toBe(before);
  expect(f.policies).toEqual(
    expect.arrayContaining([
      { plan: 'a-old', accepted: false, foot: 'A', alternate: true },
      { plan: 'b-donor', accepted: false, foot: 'A', alternate: true },
    ]),
  );
});

it('preflights through the enrolled donor policy and its own limit without adopting before execution', () => {
  const f = fixture(false),
    initial = expectOk(f.session.view());
  const installed = expectOk(adoptSchoolProofs(f.session, initial.state, [f.transfer('b-donor')]));
  const done = walkToCompletion(f.session, installed.view),
    before = f.provider.retention.witnesses;
  const focused = expectOk(f.session.view(done.state, target(done).goal));
  expect(focused.choices.some((choice) => choice.kind === 'replace-method')).toBe(true);
  expect(f.provider.retention.witnesses).toBe(before);
  expect(f.published.some((entry) => entry.plan === 'b-donor' && rootFoot(entry.proof) === 'A' && entry.auxiliaries === 4)).toBe(true);
  const changed = expectOk(f.session.choose(focused.state, focused.choices[0].ref));
  expect(changed.history.slice(0, done.history.length)).toEqual(done.history);
  expect(f.provider.retention.witnesses).toBe(before + 1);
  const completed = expectOk(f.session.complete(changed.state));
  if (completed.evidence.kind !== 'semantic-proof') throw Error('No checked replacement completion');
  expect(root(completed.evidence.proof).binding).toEqual(root(f.original).binding);
  const retained = f.original.applications.find((app) => sameBinding(app.binding, extraWork))!;
  expect(completed.evidence.proof.applications.some((app) => app.id === retained.id)).toBe(true);
});

it('reserves the combined-root slot against background adoption and pins the issued replacement home', () => {
  const f = fixture(false),
    initial = expectOk(f.session.view());
  let view = expectOk(adoptSchoolProofs(f.session, initial.state, [f.transfer('b-donor')])).view;
  const first = view.choices.find(
    (choice) => choice.action.binding.kind === 'distance.perpendicular' && choice.action.binding.foot === 'A',
  )!;
  view = expectOk(f.session.choose(view.state, first.ref));
  const height = target(view);
  for (let step = 0; target(view).status !== 'proved' && step < 4; step++) {
    const focused = expectOk(f.session.view(view.state, height.goal));
    view = expectOk(f.session.choose(focused.state, focused.choices[0].ref));
  }
  expect(target(view).status).toBe('proved');
  const beforeRank = expectOk(schoolProofSearchJob(f.session, view.state)).incumbents!;
  const focused = expectOk(f.session.view(view.state, height.goal)),
    issued = focused.choices[0].ref;
  expect(focused.choices[0].kind).toBe('replace-method');
  expect(f.provider.retention.witnesses).toBe(2);
  const extra = expectOk(adoptSchoolProofs(f.session, focused.state, [f.transfer('c-extra')]));
  expect(extra.adoption.adopted).toBe(1);
  const afterRank = expectOk(schoolProofSearchJob(f.session, extra.view.state)).incumbents!;
  expect(Math.min(...afterRank.map((rank) => rank.cost))).toBeLessThan(Math.min(...beforeRank.map((rank) => rank.cost)));
  const blocked = expectOk(adoptSchoolProofs(f.session, extra.view.state, [f.transfer('d-extra')]));
  expect(blocked.adoption).toMatchObject({ adopted: 0, saturated: true });
  expect(f.provider.retention.witnesses).toBe(3);
  const changed = expectOk(f.session.choose(blocked.view.state, issued));
  expect(changed.history.at(-1)?.kind).toBe('replace');
  expect(f.provider.retention.witnesses).toBe(4);
  const completed = expectOk(f.session.complete(walkToCompletion(f.session, changed).state));
  if (completed.evidence.kind !== 'semantic-proof') throw Error('No checked race completion');
  expect(root(completed.evidence.proof).binding).toEqual(root(f.original).binding);
  const retained = f.original.applications.find((app) => sameBinding(app.binding, extraWork))!;
  expect(completed.evidence.proof.applications.some((app) => app.id === retained.id)).toBe(true);
});
