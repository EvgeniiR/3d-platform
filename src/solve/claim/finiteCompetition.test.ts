import { describe, expect, it } from 'vitest';
import { radEq, type Rad } from '../../math/rad';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { nativeTetrahedronAlternatives } from './episodeNativeAlternatives.testSupport';
import { admitExplanationProfile, renderExplanationProfile } from './explanationProfile';
import { auditExplanationProfile } from './explanationProfileAudit';
import { SECTION_TEACHING_WEIGHTS, TEACHING_WEIGHTS } from './teachingQuality';
import { teachingObjective } from './teachingObjective';
import { compete, ordinaryRenderPlan, type CompetitionPlan, type CompetitionRequest } from './competition';
import { fixtureAuthority as authority, GOAL, graphRule, R, source, world } from './core.testSupport';
import { FiniteCompetitionInterruption, type FiniteCompetitionManifest } from './finiteCompetition';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { finitePolicyOracle } from './inferencePolicyOracle.testSupport';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { renderProof } from './render';
import type { Claim, CompleteProofObjective, ReplayedProof, RuleBinding } from './types';
import type { SchoolRenderPlan } from './schoolRenderPlanTypes';

const a: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const b: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const u: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const rootRule = (proof: ReplayedProof) => proof.applications.find(({ id }) => id === proof.root.app)!.rule;
const renderPolicy = {
  id: 'finite-whole',
  split: (block: { applications: readonly { id: string }[] }) => [block.applications.map(({ id }) => id)],
};
type Mode = 'complete' | 'gapped' | 'rejected';

function fixture(options: { modes?: Partial<Record<string, Mode>>; rejectUnpricedRender?: boolean; distinctSources?: boolean } = {}) {
  const snapshot = freezeSnapshot({
    ...world(),
    points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
  });
  const rules = [source(), graphRule(a, [R], [GOAL], 6), graphRule(b, [R], [GOAL], 2), graphRule(u, [R], [GOAL], 98)];
  const plans: CompetitionPlan[] = [];
  const entries: FiniteCompetitionManifest['plans'][number][] = [];
  for (const [id, binding] of [
    ['b-teaching', a],
    ['a-cheap', b],
    ['z-unpriced', u],
  ] as const) {
    const ownSnapshot = options.distinctSources ? freezeSnapshot({ ...snapshot, reservedNames: [id] }) : snapshot;
    const workspace = createInferenceWorkspace(ownSnapshot, context, rules, authority);
    workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
    workspace.intern(binding, [workspace.fact(factKey(R))!]);
    const policy =
      options.rejectUnpricedRender && binding === u
        ? {
            id: 'finite-render-refusal',
            split: () => {
              throw Error('Cannot render unpriced witness');
            },
          }
        : renderPolicy;
    plans.push({ id, snapshot: ownSnapshot, rules, goal, goalPolicy: { id: 'finite-accept', accept: () => true }, renderPolicy: policy });
    entries.push({
      id,
      workspace,
      roots: [{ fact: workspace.fact(factKey(GOAL))! }],
      depth: 4,
      graph: 'declared-complete',
      generation: 'complete',
    });
  }
  const finalize = (plan: Pick<CompetitionPlan, 'snapshot' | 'id'>, proof: ReplayedProof, current: SchoolRenderPlan) => {
    const mode = options.modes?.[plan.id] ?? 'complete';
    const rendered = renderProof(
      plan.snapshot,
      proof,
      ordinaryRenderPlan(current),
      () => ({
        title: 'Distance',
        lines: mode === 'gapped' ? ['The distance follows from the data.'] : ['d=1'],
        note: 'A fixed finite graph checks independent proof selection and publication.',
        cues: [{ kind: 'point', at: proof.points.D, color: 'result' }],
        uses: ['A', 'B', 'C', 'D'],
      }),
      { A: 'A', B: 'B', C: 'C', D: 'D' },
    );
    return finalizePresentation({ rendered, solution: { steps: mode === 'rejected' ? [] : [...rendered.steps] } }, proof, plan.snapshot);
  };
  const finite: FiniteCompetitionManifest = { id: 'three-original-plan-pool', plans: entries };
  const request: CompetitionRequest<unknown> = {
    plans,
    finite,
    context,
    authority,
    registry: rules,
    renderPolicy,
    finalize,
    gaps: presentationGaps,
    readValue: (_plan, claim) => (claim.kind === 'distance-sq' && goal(claim) ? claim.value : null),
    equalValues: (left, right) => radEq(left as Rad, right as Rad),
  };
  return { request, entries, plans, rules, finalize };
}

function teaching(ledger = true, measuredFirst = false): CompleteProofObjective {
  const rated = new Map<string, boolean>();
  return {
    id: 'declared-finite-teaching',
    incomplete: measuredFirst ? 'measured-first' : 'control-pool',
    rank(plan, proof) {
      const measured = rootRule(proof) !== u.kind;
      rated.set(stableKey([plan.id, proof.root]), measured);
      return {
        cost:
          !measured && measuredFirst
            ? 1_000_000_000 + proof.quality!.cost
            : rootRule(proof) === a.kind
              ? 1
              : rootRule(proof) === b.kind
                ? 3
                : 99,
        signature: rootRule(proof),
        measured,
      };
    },
    ...(ledger
      ? {
          measurement: () => ({
            rated: rated.size,
            measured: [...rated.values()].filter(Boolean).length,
            unmeasured: [...rated.values()].filter((value) => !value).length,
            rejected: 0,
            unknown: [],
          }),
        }
      : {}),
  };
}

const proved = (result: ReturnType<typeof compete>) => {
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  return result;
};

describe('finite original-plan competition', () => {
  it('rejects invalid scheduling supply even when no candidate is scheduled', () => {
    const f = fixture();
    const result = compete({ ...f.request, candidateBudget: 0, finite: { ...f.request.finite!, supply: 0 } });
    expect(result.status).toBe('invalid-input');
    expect(result.completion?.stops.some((stop) => stop.includes('scheduling supply'))).toBe(true);
  });
  it.each([1, 2, 7, 64])(
    'certifies the global base winner with original publication and independent per-plan oracle (supply=%i)',
    (supply) => {
      const f = fixture();
      let observed: string[] = [];
      const result = proved(
        compete({
          ...f.request,
          finite: { ...f.request.finite!, supply },
          observeCandidates: (pool) => {
            observed = pool.candidates.map(({ plan, candidate, store }) => stableKey([plan.id, candidate, store]));
          },
        }),
      );
      const independent = f.entries
        .map((entry) => {
          const plan = f.plans.find(({ id }) => id === entry.id)!;
          const oracle = finitePolicyOracle({
            workspace: entry.workspace,
            fact: entry.roots[0].fact,
            plan,
            authority,
            finalize: f.finalize,
            gaps: presentationGaps,
          });
          if (oracle.status !== 'complete' || !oracle.winner) throw Error('Expected independent complete original pool');
          return {
            id: plan.id,
            proof: oracle.winner.proof,
            score: oracle.winner.score,
            signature: oracle.winner.signature,
            certificate: stableKey([plan.id, oracle.winner.candidate, oracle.winner.store]),
          };
        })
        .sort(
          (left, right) => left.score - right.score || left.signature.localeCompare(right.signature) || left.id.localeCompare(right.id),
        );
      expect(observed.sort()).toEqual(independent.map(({ certificate }) => certificate).sort());
      expect(result.proof.root).toEqual(independent[0].proof.root);
      expect(result.planId).toBe(independent[0].id);
      expect(result.completion).toMatchObject({
        verdict: 'exact-optimum-in-domain',
        grammar: 'complete',
        generation: 'complete',
        extraction: 'complete',
        checking: 'complete',
        publication: 'complete',
        evaluated: 3,
        retained: 3,
        stops: [],
      });
    },
  );

  it.each([true, false])('preserves the actual pre-render measurement-ledger policy (ledger=%s)', (ledger) => {
    const f = fixture({ rejectUnpricedRender: true });
    const result = proved(
      compete({
        ...f.request,
        completeObjective: teaching(ledger),
        finite: { ...f.request.finite!, callbacks: { id: 'original-ledger-control', deterministic: true } },
      }),
    );
    expect(rootRule(result.proof)).toBe(ledger ? b.kind : a.kind);
    expect(result.selection?.measurement?.ranking).toBe(ledger ? 'control-fallback' : 'objective');
    expect(result.completion?.policy).toMatchObject({ authority: 'declared-callback', status: 'complete' });
    expect(result.completion?.verdict).toBe('bounded-best-found');
  });

  it('retains the original measured-first cost tier and rates each certificate once', () => {
    const f = fixture();
    const original = teaching(true, true);
    let calls = 0;
    const objective: CompleteProofObjective = {
      ...original,
      rank: (...args) => {
        calls++;
        return original.rank(...args);
      },
    };
    const result = proved(
      compete({
        ...f.request,
        completeObjective: objective,
        finite: { ...f.request.finite!, callbacks: { id: 'measured-first-control', deterministic: true } },
      }),
    );
    expect(rootRule(result.proof)).toBe(a.kind);
    expect(calls).toBe(3);
    expect(result.selection?.measurement).toMatchObject({ ranking: 'measured-first', rated: 3, measured: 2, unmeasured: 1 });
  });

  it('defers a cheaper gapped proof to a later complete proof through the real finalizer', () => {
    const f = fixture({ modes: { 'a-cheap': 'gapped', 'z-unpriced': 'rejected' } });
    const result = proved(compete(f.request));
    expect(result.planId).toBe('b-teaching');
    expect(result.selection?.finalization?.incomplete?.map(({ plan }) => plan)).toContain('a-cheap');
    expect(result.completion?.verdict).toBe('exact-optimum-in-domain');
  });

  it('continues after actual publication rejection and keeps actual all-gapped fallback', () => {
    const f = fixture({ modes: { 'a-cheap': 'rejected', 'b-teaching': 'gapped', 'z-unpriced': 'gapped' } });
    const result = proved(compete(f.request));
    expect(result.planId).toBe('b-teaching');
    expect(result.selection?.finalization?.published?.plan).toBe('b-teaching');
    expect(result.completion?.verdict).toBe('exact-optimum-in-domain');
  });

  it('certifies exhausted publication refusals separately from checked/extracted proofs', () => {
    const f = fixture({ modes: { 'a-cheap': 'rejected', 'b-teaching': 'rejected', 'z-unpriced': 'rejected' } });
    const result = compete(f.request);
    expect(result.status).toBe('not-found');
    expect(result.completion).toMatchObject({
      verdict: 'exhausted-no-admissible-proof-in-domain',
      extraction: 'complete',
      checking: 'complete',
      publication: 'complete',
    });
  });

  it('breaks equal certificate/score ties by original plan identity independent of manifest order', () => {
    const f = fixture();
    const original = f.plans.find(({ id }) => id === 'a-cheap')!;
    const entry = f.entries.find(({ id }) => id === original.id)!;
    const plans = [
      { ...original, id: 'z' },
      { ...original, id: 'a' },
    ];
    for (const ordered of [plans, [...plans].reverse()]) {
      const result = proved(
        compete({
          ...f.request,
          plans: ordered,
          finite: { id: 'same-original-proof', plans: ordered.map(({ id }) => ({ ...entry, id })) },
        }),
      );
      expect(result.planId).toBe('a');
      expect(result.completion?.verdict).toBe('exact-optimum-in-domain');
    }
  });

  it.each(['plans', 'evaluations', 'retained', 'encodedBytes'] as const)('withholds complete status at zero %s capacity', (limit) => {
    const f = fixture();
    const result = compete({ ...f.request, finite: { ...f.request.finite!, limits: { [limit]: 0 } } });
    expect(result.completion?.verdict).toBe('inconclusive');
    expect(result.completion?.stops.join(' ')).toContain(limit);
  });

  it.each(['graph', 'generation'] as const)('does not promote complete extraction of a declared %s prefix', (field) => {
    const f = fixture();
    const entries = f.entries.map((entry) => ({ ...entry, [field]: field === 'graph' ? 'captured-prefix' : 'prefix' }));
    const result = proved(compete({ ...f.request, finite: { ...f.request.finite!, plans: entries } }));
    expect(result.completion?.verdict).toBe('bounded-best-found');
    expect(result.completion?.extraction).toBe('complete');
  });

  it('retains distinct original source snapshots and rejects foreign authority or focused-rule graphs', () => {
    const f = fixture({ distinctSources: true });
    const result = proved(compete(f.request));
    expect(new Set(f.entries.map(({ workspace }) => workspace.snapshot.id)).size).toBe(3);
    expect(result.completion?.verdict).toBe('exact-optimum-in-domain');
    expect(compete({ ...f.request, authority: { ...authority } }).status).toBe('invalid-input');
    const plans = f.plans.map((plan) => ({ ...plan, rules: [f.rules[0]] }));
    expect(compete({ ...f.request, plans }).status).toBe('invalid-input');
  });

  it('keeps explicit publication interruption inconclusive while retaining a later checked incumbent', () => {
    const f = fixture();
    const result = proved(
      compete({
        ...f.request,
        finalize: (plan, proof, renderPlan) => {
          if (plan.id === 'a-cheap') throw new FiniteCompetitionInterruption('Publisher cancelled');
          return f.finalize(plan, proof, renderPlan);
        },
      }),
    );
    expect(result.planId).toBe('b-teaching');
    expect(result.completion?.verdict).toBe('bounded-best-found');
    expect(result.completion?.publication).toBe('incomplete');
  });

  it('withholds actual publication completeness without a finalizer or with an unknown objective callback', () => {
    const f = fixture();
    const rendered = proved(compete({ ...f.request, finalize: undefined }));
    expect(rendered.completion).toMatchObject({ verdict: 'bounded-best-found', publication: 'not-requested' });
    const custom = proved(compete({ ...f.request, completeObjective: teaching() }));
    expect(custom.completion?.policy.status).toBe('unsupported');
    expect(custom.completion?.verdict).toBe('bounded-best-found');
  });

  it('detects changed graph authority after the last checked callback', () => {
    const f = fixture();
    const result = compete({
      ...f.request,
      finalize: (plan, proof, renderPlan) => {
        const workspace = f.entries.find(({ id }) => id === plan.id)!.workspace;
        workspace.intern(a, [workspace.fact(factKey(R))!]);
        return f.finalize(plan, proof, renderPlan);
      },
    });
    expect(result.completion?.verdict).not.toBe('exact-optimum-in-domain');
    expect(result.completion?.stops.join(' ')).toContain('changed');
  });

  it('consumes both original 16-application native certificates with actual bilingual R6 and P03 publication', () => {
    const native = nativeTetrahedronAlternatives();
    const { workspace } = native;
    const plan: CompetitionPlan = {
      id: 'native-tetrahedron-finite',
      snapshot: workspace.snapshot,
      rules: workspace.registry,
      goal: (claim) => factKey(claim) === factKey(native.rootClaim),
      goalPolicy: { id: 'native-metric-goal', accept: () => true },
      renderPolicy,
    };
    const finalize = (actual: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof) => {
      const request = {
        snapshot: actual.snapshot,
        context: workspace.context,
        goal: native.request.goal,
        candidate: { root: proof.root, applications: proof.applications.map(({ id }) => id) },
        store: Object.fromEntries(proof.applications.map((app) => [app.id, app])),
      };
      const admission = admitExplanationProfile(request);
      if (!admission.ok) {
        if (admission.status === 'inconclusive') throw new FiniteCompetitionInterruption(admission.reason);
        throw Error(admission.reason);
      }
      const rendered = renderExplanationProfile(admission);
      const artifactAudit = auditExplanationProfile(request, structuredClone(rendered));
      if (!artifactAudit.ok) {
        if (artifactAudit.status === 'inconclusive') throw new FiniteCompetitionInterruption(artifactAudit.reason);
        throw Error(artifactAudit.reason);
      }
      return finalizePresentation({ rendered, solution: { steps: [...rendered.steps] }, artifactAudit }, proof, actual.snapshot);
    };
    const previous = appLocale();
    try {
      for (const locale of ['en', 'ru'] as const) {
        setAppLocale(locale);
        const result = proved(
          compete({
            plans: [plan],
            context: workspace.context,
            authority: native.manifest.authority,
            registry: workspace.registry,
            renderPolicy,
            teaching: { domain: 'distance-point-plane', weights: SECTION_TEACHING_WEIGHTS },
            finalize,
            gaps: presentationGaps,
            readValue: (_plan, claim) =>
              factKey(claim) === factKey(native.rootClaim) && claim.kind === 'distance-sq' ? claim.value : null,
            equalValues: radEq,
            finite: {
              id: 'native-tetrahedron-full17-depth24',
              plans: [
                {
                  id: plan.id,
                  workspace,
                  roots: [{ fact: native.manifest.rootFact }],
                  depth: 24,
                  graph: 'declared-complete',
                  generation: 'complete',
                },
              ],
            },
          }),
        );
        const oracle = finitePolicyOracle({
          workspace,
          fact: native.manifest.rootFact,
          plan,
          authority: native.manifest.authority,
          objective: () => teachingObjective({ context: workspace.context, registry: workspace.registry, plans: [plan] }),
          finalize,
          gaps: presentationGaps,
        });
        if (oracle.status !== 'complete' || !oracle.winner) throw Error('Expected original finite policy comparison');
        expect(oracle.evaluated).toBe(2);
        expect(result.completion).toMatchObject({ verdict: 'exact-optimum-in-domain', evaluated: 2, retained: 2, publication: 'complete' });
        expect(result.proof.applications).toHaveLength(16);
        expect(result.proof.root).toEqual(oracle.winner.proof.root);
        expect(result.selection?.score).toBe(30);
        expect(presentationGaps(result.finalized)).toEqual([]);
      }
    } finally {
      setAppLocale(previous);
    }
  });

  it('preserves a checked incumbent while a later evaluation remains capped', () => {
    const f = fixture();
    const result = proved(compete({ ...f.request, finite: { ...f.request.finite!, limits: { evaluations: 1 } } }));
    expect(result.completion?.verdict).toBe('bounded-best-found');
    expect(result.completion?.evaluated).toBe(1);
    expect(result.completion?.stops.join(' ')).toContain('evaluations');
    expect(result.search).toBe('bounded');
  });

  it('keeps cancellation and explicit extraction/replay cutoffs incomplete', () => {
    const f = fixture();
    const requests = [
      { ...f.request, finite: { ...f.request.finite!, cancelled: () => true } },
      { ...f.request, finite: { ...f.request.finite!, extractionLimits: { work: 0 } } },
      { ...f.request, limits: { replayOperations: 0 } },
    ];
    for (const request of requests) {
      const result = compete(request);
      expect(result.completion?.verdict).toBe('inconclusive');
      expect(result.completion?.stops.length).toBeGreaterThan(0);
    }
  });

  it('checks manifest dimensions before copying an oversized root vector', () => {
    const f = fixture();
    const roots = Array.from({ length: 4097 }, () => ({ fact: 0 }));
    const result = compete({
      ...f.request,
      finite: { ...f.request.finite!, plans: f.entries.map((entry, index) => (index ? entry : { ...entry, roots })) },
    });
    expect(result.status).toBe('invalid-input');
    expect(result.completion?.verdict).toBe('inconclusive');
    expect(result.completion?.stops.join(' ')).toContain('manifest envelope');
  });

  it('seals teaching weights, admission and plan chapter obligations across callbacks', () => {
    for (const mutation of ['weights', 'teaching', 'chapters'] as const) {
      const f = fixture();
      const weights = { ...TEACHING_WEIGHTS };
      const request: CompetitionRequest<unknown> = {
        ...f.request,
        teaching: {
          domain: 'distance-point-plane',
          weights,
          admits: () => {
            if (mutation === 'weights') weights.ideas++;
            if (mutation === 'teaching') Object.assign(request, { teaching: { domain: 'section' } });
            if (mutation === 'chapters') Object.assign(f.plans[0], { requiredChapters: ['volumes'] });
            return true;
          },
        },
      };
      const result = compete(request);
      expect(result.completion?.verdict).not.toBe('exact-optimum-in-domain');
      expect(result.completion?.stops.join(' ')).toContain('changed');
    }
  });

  it('reports the actual base policy for control enrollment and explicit null weights', () => {
    const f = fixture();
    for (const teaching of [{ domain: 'distance-point-plane' as const }, { domain: 'section' as const, weights: null }]) {
      const result = proved(compete({ ...f.request, teaching }));
      expect(result.completion?.policy).toMatchObject({ authority: 'base', status: 'complete' });
      expect(result.completion?.verdict).toBe('exact-optimum-in-domain');
    }
  });

  it.each(['Replay operation budget', 'Circular point definition'])(
    'keeps final public replay callback interruption incomplete (%s)',
    (message) => {
      const f = fixture();
      const cheap = f.plans.find(({ id }) => id === 'a-cheap')!;
      let calls = 0;
      Object.assign(cheap, {
        goalPolicy: {
          id: 'final-replay-cutoff',
          accept: () => {
            if (++calls > 1) throw Error(message);
            return true;
          },
        },
      });
      const result = compete(f.request);
      expect(result.status).toBe('invalid-input');
      expect(result.completion?.verdict).toBe('inconclusive');
      expect(result.completion?.publication).toBe('incomplete');
      expect(result.completion?.stops.join(' ')).toContain(message);
    },
  );
});
