import { describe, expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { metricPythagoras } from '../rules/pilotMetric';
import { compete, ordinaryRenderPlan, type CompetitionPlan } from './competition';
import {
  decodeConcreteSupport,
  encodeConcreteSupport,
  type ConcreteSupportEncoding,
  type ConcreteSupportEncodingLimits,
  type ConcreteSupportManifest,
} from './concreteSupportEncoding';
import { enumerateTinyConcreteSAT, type TinyConcreteSATLimits } from './concreteSupportEncoding.testSupport';
import { fixtureAuthority as authority, GOAL, graphRule, q, R, SHARED, source, world, X, Y } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { exhaustiveInference } from './inferenceOracle.testSupport';
import { finitePolicyOracle } from './inferencePolicyOracle.testSupport';
import { createInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { proofSemanticSignature } from './proofQuality';
import { teachingObjective } from './teachingObjective';
import { buildSchoolRenderPlan, renderProof } from './render';
import { replay } from './replay';
import type {
  ApplicationStore,
  Candidate,
  Claim,
  CompleteProofObjective,
  ObjectiveRating,
  ProofSnapshot,
  ReplayedProof,
  RuleBinding,
  RuleSpec,
} from './types';

const goalBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const middle: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const left: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const right: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const accept = { id: 'finite-accept', accept: () => true };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);

/** Explicit authored fixture facts; geometric rules still receive their full mathematical hypotheses. */
function admissions(): RuleSpec {
  return {
    ...source(),
    *propose(view) {
      for (const source of Object.keys(view.snapshot.sources)) {
        if (!view.spend()) return;
        yield { binding: { kind: 'source.admit', source }, premises: [] };
      }
    },
    check(snapshot, binding, premises) {
      if (binding.kind !== 'source.admit' || premises.length) return null;
      const fact = snapshot.sources[binding.source];
      return fact ? { outputs: [fact.claim], introduces: [] } : null;
    },
  };
}
function snapshot(sources: Readonly<Record<string, Claim>>): ProofSnapshot {
  return freezeSnapshot({
    ...world(),
    points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
    sources: Object.fromEntries(
      Object.entries(sources).map(([id, claim]) => [id, { claim, origin: { kind: 'template', clause: `fixture-${id}` } }]),
    ),
  });
}
function manifest(workspace: InferenceWorkspace): ConcreteSupportManifest {
  return {
    namespace: workspace.namespace,
    templates: workspace.edges.map((edge) => ({ edge, requires: edge.requires, introduces: edge.introduces })),
    givenPoints: Object.entries(workspace.snapshot.points)
      .filter(([, point]) => point.origin === 'given')
      .map(([id]) => id),
  };
}
function intern(workspace: InferenceWorkspace, binding: RuleBinding, premises: readonly Claim[]) {
  const ids = premises.map((claim) => workspace.fact(factKey(claim))!);
  expect(ids.every((id) => id !== undefined)).toBe(true);
  expect(workspace.intern(binding, ids)).not.toBeNull();
}
function compile(workspace: InferenceWorkspace, fact: number, count: number, view = manifest(workspace)): ConcreteSupportEncoding {
  const result = encodeConcreteSupport(view, fact, count);
  if (result.status !== 'encoded') throw Error(`Encoding failed: ${JSON.stringify(result)}`);
  expect(result.encoding.admission).toBe('structural-only');
  return result.encoding;
}
interface Certificate {
  readonly candidate: Candidate;
  readonly store: ApplicationStore;
  readonly proof: ReplayedProof;
}
const canonical = (certificate: Pick<Certificate, 'candidate' | 'store'>) =>
  stableKey({ candidate: certificate.candidate, store: certificate.store });
function checked(workspace: InferenceWorkspace, support: Parameters<InferenceWorkspace['materialize']>[0]): Certificate | null {
  let concrete: ReturnType<InferenceWorkspace['materialize']>;
  try {
    concrete = workspace.materialize(support);
  } catch (error) {
    if (error instanceof Error && error.message === 'Incompatible concrete inference') return null;
    throw error;
  }
  const result = replay(workspace.snapshot, concrete.candidate, concrete.store, workspace.registry, {}, authority, {
    context,
    goalPolicy: accept,
  });
  if (!result.ok && (/budget/i.test(result.error) || result.error === 'Circular point definition'))
    throw Error(`Finite comparison is inconclusive: ${result.error}`);
  return result.ok ? { ...concrete, proof: result.proof } : null;
}
/** Independent recursive normalization and direct ancestry checks, without reading any CNF gate. */
function structural(
  workspace: InferenceWorkspace,
  support: Parameters<InferenceWorkspace['materialize']>[0],
  bound: number,
): string | null {
  const nodes: { edge: InferenceWorkspace['edges'][number]; refs: { node: number; output: number }[] }[] = [];
  const interned = new Map<string, number>(),
    memo = new Map<Parameters<InferenceWorkspace['materialize']>[0]['node'], number>();
  const visit = (node: Parameters<InferenceWorkspace['materialize']>[0]['node']): number => {
    const previous = memo.get(node);
    if (previous !== undefined) return previous;
    const refs = node.premises.map((ref) => ({ node: visit(ref.node), output: ref.output }));
    const key = stableKey([node.inference, refs]);
    let id = interned.get(key);
    if (id === undefined) {
      id = nodes.length;
      nodes.push({ edge: workspace.edges[node.inference], refs });
      interned.set(key, id);
    }
    memo.set(node, id);
    return id;
  };
  const root = visit(support.node);
  if (nodes.length > bound) return null;
  const given = new Set(
    Object.entries(workspace.snapshot.points)
      .filter(([, point]) => point.origin === 'given')
      .map(([id]) => id),
  );
  const ancestry: Set<number>[] = [],
    owners = new Map<string, number>();
  for (const [i, { edge, refs }] of nodes.entries()) {
    const up = new Set<number>();
    for (const ref of refs) {
      up.add(ref.node);
      for (const ancestor of ancestry[ref.node]) up.add(ancestor);
    }
    for (const ancestor of up) if (edge.outputs.some((fact) => nodes[ancestor].edge.outputs.includes(fact))) return null;
    for (const point of edge.introduces) {
      if (given.has(point) || owners.has(point)) return null;
      owners.set(point, i);
    }
    for (const point of edge.requires)
      if (!given.has(point) && !edge.introduces.includes(point)) {
        const owner = owners.get(point);
        if (owner === undefined || !up.has(owner)) return null;
      }
    ancestry.push(up);
  }
  return stableKey([nodes.map(({ edge, refs }) => [edge.id, refs]), root, support.output]);
}
function reference(workspace: InferenceWorkspace, fact: number, bound: number) {
  const certificates = new Map<string, Certificate>(),
    supports = new Set<string>();
  for (const support of exhaustiveInference(workspace, fact)) {
    const key = structural(workspace, support, bound);
    if (key === null) continue;
    supports.add(key);
    const certificate = checked(workspace, support);
    if (certificate) certificates.set(canonical(certificate), certificate);
  }
  return { certificates, supports };
}
function symbolic(workspace: InferenceWorkspace, fact: number, bound: number, view = manifest(workspace)) {
  const certificates = new Map<string, Certificate>(),
    supports = new Set<string>();
  let models = 0,
    rejected = 0,
    work = 0;
  for (let count = 1; count <= bound; count++) {
    const encoding = compile(workspace, fact, count, view),
      iterator = enumerateTinyConcreteSAT(encoding);
    for (;;) {
      const next = iterator.next();
      if (next.done) {
        expect(next.value.status, JSON.stringify(next.value)).toBe('complete');
        work += next.value.stats.work;
        break;
      }
      models++;
      const decoded = decodeConcreteSupport(encoding, next.value);
      expect(decoded.status).toBe('decoded');
      if (decoded.status !== 'decoded') throw Error(decoded.reason);
      const key = structural(workspace, decoded.support, bound);
      expect(key).not.toBeNull();
      supports.add(key!);
      const todo = [decoded.support.node],
        seen = new Set();
      while (todo.length) {
        const node = todo.pop()!;
        if (seen.has(node)) continue;
        seen.add(node);
        expect(node.namespace).toBe(workspace.namespace);
        expect(node.edge).toBe(workspace.edges[node.inference]);
        todo.push(...node.premises.map((premise) => premise.node));
      }
      const certificate = checked(workspace, decoded.support);
      if (certificate) certificates.set(canonical(certificate), certificate);
      else rejected++;
    }
  }
  const oracle = reference(workspace, fact, bound);
  expect(supports).toEqual(oracle.supports);
  expect(new Set(certificates.keys())).toEqual(new Set(oracle.certificates.keys()));
  return { certificates, supports, models, rejected, work };
}
function repeatedInstances() {
  const ws = createInferenceWorkspace(
    snapshot({ first: R, second: R }),
    context,
    [
      admissions(),
      graphRule(middle, [R], [X]),
      graphRule(left, [X], [Y]),
      graphRule(right, [X], [SHARED]),
      graphRule(goalBinding, [Y, SHARED], [GOAL]),
    ],
    authority,
  );
  for (const source of ['first', 'second']) intern(ws, { kind: 'source.admit', source }, []);
  intern(ws, middle, [R]);
  intern(ws, left, [X]);
  intern(ws, right, [X]);
  intern(ws, goalBinding, [Y, SHARED]);
  return ws;
}

describe('bounded concrete-support CNF lift', () => {
  it('preserves every canonical application certificate through the actual Pythagorean checker', () => {
    const orthogonal: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
    const ws = createInferenceWorkspace(
      snapshot({ first: R, second: R, leg: X, right: orthogonal }),
      context,
      [admissions(), metricPythagoras],
      authority,
    );
    for (const source of ['first', 'second', 'leg', 'right']) intern(ws, { kind: 'source.admit', source }, []);
    intern(ws, middle, [orthogonal, R, X]);
    intern(ws, { ...middle, a: 'C', b: 'B' }, [orthogonal, X, R]);
    const result = symbolic(ws, ws.fact(factKey(SHARED))!, 4);
    expect(result.models).toBe(24);
    expect(result.certificates.size).toBe(4);
    expect(result.rejected).toBe(0);
    expect([...result.certificates.values()].every(({ proof }) => proof.applications.some((app) => app.rule === metricPythagoras.id))).toBe(
      true,
    );
  });

  it('retains two instances of one template with different dependencies and quotients only slot numbering', () => {
    const ws = repeatedInstances(),
      result = symbolic(ws, ws.fact(factKey(GOAL))!, 7);
    expect(result.models).toBe(44);
    expect(result.certificates.size).toBe(4);
    expect(result.rejected).toBe(0);
    const certificates = [...result.certificates.values()];
    expect(certificates.filter(({ proof }) => proof.applications.filter((app) => app.rule === middle.kind).length === 2)).toHaveLength(2);
    expect(
      new Set(
        certificates.map(({ proof }) =>
          stableKey([...new Set(proof.applications.map((app) => stableKey([app.rule, app.binding])))].sort()),
        ),
      ).size,
    ).toBe(3);
  });

  it('keeps original template identities when the manifest order is reversed', () => {
    const ws = repeatedInstances(),
      view = manifest(ws);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 7, { ...view, templates: [...view.templates].reverse() });
    expect(result.models).toBe(44);
    expect(result.supports.size).toBe(4);
    expect(result.certificates.size).toBe(4);
  });

  it('admits one premise-free root and rejects duplicate or disconnected padding slots', () => {
    const ws = createInferenceWorkspace(snapshot({ first: R, unrelated: X }), context, [admissions()], authority);
    for (const source of ['first', 'unrelated']) intern(ws, { kind: 'source.admit', source }, []);
    const result = symbolic(ws, ws.fact(factKey(R))!, 3);
    expect(result.models).toBe(1);
    expect(result.certificates.size).toBe(1);
  });

  it('preserves ordered repeated premise roles using the same or different concrete producers', () => {
    const ws = createInferenceWorkspace(
      snapshot({ first: R, second: R }),
      context,
      [admissions(), graphRule(goalBinding, [R, R], [GOAL])],
      authority,
    );
    for (const source of ['first', 'second']) intern(ws, { kind: 'source.admit', source }, []);
    intern(ws, goalBinding, [R, R]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 3);
    expect(result.models).toBe(6);
    expect(result.supports.size).toBe(4);
    expect(result.certificates.size).toBe(4);
  });

  it('retains two output slots of one shared producer instead of duplicating that application', () => {
    const ws = createInferenceWorkspace(
      world(),
      context,
      [source(), graphRule(middle, [R], [X, Y]), graphRule(goalBinding, [X, Y], [GOAL])],
      authority,
    );
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    intern(ws, middle, [R]);
    intern(ws, goalBinding, [X, Y]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 4);
    expect(result.models).toBe(1);
    expect(result.supports.size).toBe(1);
    expect(result.certificates.size).toBe(1);
    const certificate = [...result.certificates.values()][0],
      root = certificate.store[certificate.proof.root.app];
    expect(root.premises.map((premise) => premise.output)).toEqual([0, 1]);
    expect(root.premises[0].app).toBe(root.premises[1].app);
    expect(certificate.candidate.applications).toHaveLength(3);
  });

  it('requires each owner in the consumer ancestry and shares one identical owner occurrence', () => {
    const snap = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const owner: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const orphan: RuleBinding = { kind: 'incidence.affine', point: 'M', carrier: { kind: 'line', line: ['A', 'B'] } };
    const valid: RuleBinding = { kind: 'metric.pythagoras', at: 'M', a: 'A', b: 'B' };
    const construction: RuleSpec = { ...graphRule(owner, [], [division]), check: () => ({ outputs: [division], introduces: ['M'] }) };
    const ws = createInferenceWorkspace(
      snap,
      context,
      [construction, graphRule(orphan, [], [X]), graphRule(valid, [division], [X]), graphRule(goalBinding, [division, X], [GOAL])],
      authority,
    );
    intern(ws, owner, []);
    intern(ws, orphan, []);
    intern(ws, valid, [division]);
    intern(ws, goalBinding, [division, X]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 3);
    expect(result.certificates.size).toBe(1);
    expect(result.rejected).toBe(0);
    expect([...result.certificates.values()][0].proof.applications.filter((app) => app.introduces.includes('M'))).toHaveLength(1);
  });

  it('excludes genuinely conflicting owners while retaining a normalized same-owner alternative', () => {
    const snap = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' },
      second: RuleBinding = { ...first, a: 'B', b: 'A' };
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const construction: RuleSpec = {
      ...graphRule(first, [], [division, X]),
      check(_snapshot, binding) {
        return { outputs: [division, stableKey(binding) === stableKey(first) ? X : Y], introduces: ['M'] };
      },
    };
    const ws = createInferenceWorkspace(
      snap,
      context,
      [construction, graphRule(right, [Y], [X]), graphRule(goalBinding, [X, Y], [GOAL])],
      authority,
    );
    intern(ws, first, []);
    intern(ws, second, []);
    intern(ws, right, [Y]);
    intern(ws, goalBinding, [X, Y]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 3);
    expect(result.certificates.size).toBe(1);
    expect(result.rejected).toBe(0);
    expect([...result.certificates.values()][0].candidate.applications).toHaveLength(3);
  });

  it.each([false, true])('keeps concrete representation variants abstract until actual rechecking (reject=%s)', (rejectReversed) => {
    const reversed = { ...X, segment: ['C', 'A'] } as Claim;
    const conclusion: RuleSpec = {
      ...graphRule(goalBinding, [X], [GOAL, Y]),
      check(_snapshot, _binding, premises) {
        if (premises.length !== 1 || factKey(premises[0]) !== factKey(X)) return null;
        const reversed = premises[0].kind === 'length-sq' && premises[0].segment[0] === 'C';
        if (rejectReversed && reversed) return null;
        return { outputs: [GOAL, { ...Y, segment: reversed ? ['D', 'A'] : ['A', 'D'] } as Claim], introduces: [] };
      },
    };
    const ws = createInferenceWorkspace(
      world(),
      context,
      [source(), graphRule(middle, [R], [reversed]), graphRule(right, [R], [X]), conclusion],
      authority,
    );
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    intern(ws, right, [R]);
    intern(ws, middle, [R]);
    intern(ws, goalBinding, [X]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 3);
    expect(result.models).toBe(2);
    expect(result.certificates.size).toBe(rejectReversed ? 1 : 2);
    expect(result.rejected).toBe(rejectReversed ? 1 : 0);
    const representations = [...result.certificates.values()]
      .map(({ proof, store }) => store[proof.root.app].outputs[1])
      .map((claim) => (claim.kind === 'length-sq' ? claim.segment.join('') : ''));
    expect(new Set(representations)).toEqual(new Set(rejectReversed ? ['AD'] : ['AD', 'DA']));
  });

  it('excludes semantic ancestor cycles in unused cooutputs and preserves valid co-output slots', () => {
    const bad: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
    const ws = createInferenceWorkspace(
      world(),
      context,
      [source(), graphRule(middle, [R], [X]), graphRule(bad, [X], [GOAL, R]), graphRule(goalBinding, [X], [GOAL, Y])],
      authority,
    );
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    intern(ws, middle, [R]);
    intern(ws, bad, [X]);
    intern(ws, goalBinding, [X]);
    const result = symbolic(ws, ws.fact(factKey(GOAL))!, 3);
    expect(result.certificates.size).toBe(1);
    expect(result.rejected).toBe(0);
    const second = symbolic(ws, ws.fact(factKey(Y))!, 3);
    expect(second.certificates.size).toBe(1);
    expect([...second.certificates.values()][0].proof.root.output).toBe(1);
  });

  it.each(['work', 'variables', 'clauses', 'literals', 'bytes'] as const)('returns no partial formula at the %s boundary', (limit) => {
    const ws = repeatedInstances(),
      result = encodeConcreteSupport(manifest(ws), ws.fact(factKey(GOAL))!, 7, { [limit]: 0 });
    expect(result.status).toBe('inconclusive');
    if (result.status !== 'inconclusive') throw Error('Expected encoding bound');
    expect(result.limit).toBe(limit);
    expect('encoding' in result).toBe(false);
    expect(result.stats[limit]).toBe(0);
  });

  it.each(['work', 'variables', 'clauses', 'literals', 'bytes'] as const)(
    'stops at a positive %s boundary before publishing a formula',
    (limit) => {
      const ws = repeatedInstances(),
        result = encodeConcreteSupport(manifest(ws), ws.fact(factKey(GOAL))!, 7, { [limit]: limit === 'bytes' ? 200 : 1 });
      expect(result.status).toBe('inconclusive');
      if (result.status !== 'inconclusive') throw Error('Expected a positive compile boundary');
      expect(result.limit).toBe(limit);
      expect(result.stats[limit]).toBeLessThanOrEqual(limit === 'bytes' ? 200 : 1);
      expect('encoding' in result).toBe(false);
    },
  );

  it('bounds symbolic dimensions before allocation, rejects mutable graph edges and rejects incomplete models', () => {
    const ws = repeatedInstances(),
      fact = ws.fact(factKey(GOAL))!;
    expect(encodeConcreteSupport(manifest(ws), fact, Number.MAX_SAFE_INTEGER)).toMatchObject({
      status: 'inconclusive',
      limit: 'occurrences',
      stats: { variables: 0 },
    });
    for (const limits of [{ templates: 0 }, { arity: 0 }, { points: 0 }] satisfies Partial<ConcreteSupportEncodingLimits>[])
      expect(encodeConcreteSupport(manifest(ws), fact, 7, limits).status).toBe('inconclusive');
    const mutable = {
      ...manifest(ws),
      templates: [{ edge: { id: 0, premises: [], outputs: [0], estimate: 0 }, requires: [], introduces: [] }],
    };
    expect(encodeConcreteSupport(mutable, 0, 1)).toMatchObject({ status: 'invalid-input', reason: 'Inference edges must be immutable' });
    const encoding = compile(ws, fact, 7);
    expect(decodeConcreteSupport(encoding, []).status).toBe('invalid-model');
    expect(decodeConcreteSupport(encoding, new Array(encoding.variables.length + 1).fill(false)).status).toBe('invalid-model');
    expect(() => encodeConcreteSupport(manifest(ws), fact, 7, { variables: Number.MAX_SAFE_INTEGER })).toThrow(
      'Invalid concrete encoding limit',
    );
  });

  it.each(['work', 'branches', 'models', 'bytes'] as const)('keeps reference SAT truncation typed at its %s boundary', (limit) => {
    const ws = createInferenceWorkspace(world(), context, [source()], authority);
    intern(ws, { kind: 'source.admit', source: 'edge' }, []);
    const iterator = enumerateTinyConcreteSAT(compile(ws, ws.fact(factKey(R))!, 1), {
      [limit]: 0,
    } satisfies Partial<TinyConcreteSATLimits>);
    const result = iterator.next();
    expect(result.done).toBe(true);
    expect(result.value).toMatchObject({ status: 'inconclusive', limit });
  });
});

describe('concrete CNF candidates under real current publication policy', () => {
  it.each(['control', 'gap-free', 'gapped-fallback', 'signature-tie', 'production-objective'] as const)(
    'agrees with independent enumeration and actual competition in %s selection',
    (mode) => {
      const snap = snapshot({ edge: R });
      const rules = [
        admissions(),
        graphRule(goalBinding, [R], [GOAL], 6),
        graphRule(left, [R], [GOAL], 2),
        graphRule(right, [R], [GOAL], 98),
      ];
      const ws = createInferenceWorkspace(snap, context, rules, authority);
      intern(ws, { kind: 'source.admit', source: 'edge' }, []);
      for (const binding of [goalBinding, left, right]) intern(ws, binding, [R]);
      const result = symbolic(ws, ws.fact(factKey(GOAL))!, 2);
      expect(result.certificates.size).toBe(3);
      const rootRule = (proof: ReplayedProof) => proof.applications.find((app) => app.id === proof.root.app)!.rule;
      const plan: CompetitionPlan = { id: 'concrete-policy', snapshot: snap, rules, goal, goalPolicy: accept };
      const objective = (): CompleteProofObjective => {
        if (mode === 'production-objective') return teachingObjective({ context, registry: rules, plans: [plan] });
        const measured = new Map<string, boolean>();
        return {
          id: 'concrete-policy',
          incomplete: 'control-pool',
          rank: (_plan, proof) => {
            const known = mode !== 'control' || rootRule(proof) !== right.kind;
            measured.set(stableKey(proof.root), known);
            return {
              cost: mode === 'signature-tie' ? 1 : rootRule(proof) === goalBinding.kind ? 1 : rootRule(proof) === left.kind ? 3 : 99,
              signature: rootRule(proof),
              measured: known,
            };
          },
          measurement: () => ({
            rated: measured.size,
            measured: [...measured.values()].filter(Boolean).length,
            unmeasured: [...measured.values()].filter((known) => !known).length,
            rejected: 0,
            unknown: [],
          }),
        };
      };
      const finalize = (
        plan: Pick<CompetitionPlan, 'snapshot'>,
        proof: ReplayedProof,
        renderPlan: Parameters<typeof ordinaryRenderPlan>[0],
      ) => {
        const gapped = mode === 'gapped-fallback' || (mode === 'gap-free' && rootRule(proof) === goalBinding.kind);
        const rendered = renderProof(plan.snapshot, proof, ordinaryRenderPlan(renderPlan), () => ({
          title: 'Distance',
          lines: gapped ? ['The distance follows.'] : ['d=1'],
          note: 'Exact finite publication fixture.',
          cues: [{ kind: 'point', at: proof.points.D, color: 'result' }],
          uses: ['A', 'B', 'C', 'D'],
        }));
        return finalizePresentation(
          { rendered, solution: { steps: rootRule(proof) === right.kind ? [] : [...rendered.steps] } },
          proof,
          plan.snapshot,
        );
      };
      const oracle = finitePolicyOracle({
        workspace: ws,
        fact: ws.fact(factKey(GOAL))!,
        plan,
        authority,
        objective,
        finalize,
        gaps: presentationGaps,
      });
      const production = compete({
        plans: [plan],
        context,
        authority,
        registry: rules,
        renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
        completeObjective: objective(),
        finalize,
        gaps: presentationGaps,
        readValue: (_plan, claim) => (goal(claim) && claim.kind === 'distance-sq' ? claim.value : null),
        equalValues: radEq,
      });
      expect(oracle.status).toBe('complete');
      expect(production.status).toBe('proved');
      if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected finite publication pool');
      const pricing = objective(),
        ranked: { certificate: Certificate; rating: ObjectiveRating }[] = [];
      for (const certificate of result.certificates.values()) {
        const rating = pricing.rank(plan, certificate.proof, rules);
        if ('rejected' in rating) throw Error('Unexpected finite objective rejection');
        ranked.push({ certificate, rating });
      }
      const control = (pricing.measurement?.().unmeasured ?? 0) > 0;
      const published: { certificate: Certificate; score: number; signature: string; gapped: boolean }[] = [];
      for (const { certificate, rating } of ranked) {
        try {
          const renderPlan = buildSchoolRenderPlan(snap, certificate.proof, rules);
          const final = finalize(plan, certificate.proof, renderPlan);
          published.push({
            certificate,
            score: control ? certificate.proof.quality!.cost : rating.cost,
            signature: control ? proofSemanticSignature(certificate.proof) : rating.signature,
            gapped: presentationGaps(final).length > 0,
          });
        } catch {
          /* The actual P03 structural rejection is part of this finite publication domain. */
        }
      }
      published.sort(
        (a, b) =>
          Number(a.gapped) - Number(b.gapped) || a.score - b.score || (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0),
      );
      expect(new Set(published.map(({ certificate }) => canonical(certificate)))).toEqual(new Set(oracle.publishable.map(canonical)));
      expect(published[0].certificate.proof.root).toEqual(oracle.winner!.proof.root);
      expect(production.proof.root).toEqual(oracle.winner!.proof.root);
      expect(published[0].score).toBe(production.selection!.score);
      if (mode !== 'production-objective')
        expect(rootRule(production.proof)).toBe(mode === 'gapped-fallback' || mode === 'signature-tie' ? goalBinding.kind : left.kind);
    },
  );
});
