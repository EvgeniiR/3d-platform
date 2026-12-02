import { describe, expect, it } from 'vitest';
import { metricPythagoras } from '../rules/pilotMetric';
import { angleRightTangent } from '../rules/angleMetric';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { application, candidate, fixtureAuthority, graphRule, q, ref, world } from './core.testSupport';
import { auxiliaryId, freezeSnapshot, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { PRIMITIVE_SCHOOL_RULES, primitiveSchoolProofFixture } from './primitiveSchoolProof.testSupport';
import { checkSemanticExplanation, proposeSemanticExplanation, requireCheckedSemanticExplanation } from './semanticExplanation';
import type { SemanticExplanation } from './semanticExplanationTypes';
import type { Claim, ProofSnapshot, ReplayedProof, RuleSpec } from './types';

function fixture() {
  const { id: _id, ...data } = world();
  const claims: readonly Claim[] = [
    { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
    { kind: 'length-sq', segment: ['A', 'B'], value: q('1') },
    { kind: 'length-sq', segment: ['A', 'C'], value: q('1') },
  ];
  const snapshot = freezeSnapshot({
    ...data,
    sources: Object.fromEntries(
      claims.map((claim, index) => [`given${index}`, { claim, origin: { kind: 'template' as const, clause: `given${index}` } }]),
    ),
  });
  const leaves = claims.map((claim, index) => application(snapshot, { kind: 'source.admit', source: `given${index}` }, [], [claim]));
  const root = application(
    snapshot,
    { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    leaves.map((app) => ref(app)),
    [{ kind: 'length-sq', segment: ['B', 'C'], value: q('2') }],
  );
  const graph = candidate([...leaves, root]);
  const sourceRule: RuleSpec = {
    ...graphRule(leaves[0].binding, [], leaves[0].outputs),
    check(sourceSnapshot, binding, premises) {
      return binding.kind === 'source.admit' && !premises.length && sourceSnapshot.sources[binding.source]
        ? { outputs: [sourceSnapshot.sources[binding.source].claim], introduces: [] }
        : null;
    },
  };
  const rules = [sourceRule, metricPythagoras];
  const replayed = replay(snapshot, graph.candidate, graph.store, rules, undefined, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
  if (!replayed.ok) throw Error(replayed.error);
  const proof = replayed.proof;
  const blocks = [
    { id: 'givens', applications: leaves, dependsOn: [] },
    { id: 'calculation', applications: [root], dependsOn: ['givens'] },
  ];
  return { snapshot, proof, proposal: proposeSemanticExplanation(snapshot, proof, blocks), leaves, root };
}
const copy = (proposal: SemanticExplanation): SemanticExplanation => structuredClone(proposal);

describe('independent semantic explanation contract', () => {
  it('checks exact propositions, qualitative support and arithmetic before localization', () => {
    const { snapshot, proof, proposal } = fixture();
    const checked = checkSemanticExplanation(snapshot, proof, proposal);
    expect(checked.gaps).toEqual([]);
    expect(checked.coverage).toEqual({
      applications: 4,
      requiredAssertions: 4,
      checkedAssertions: 4,
      orderedPremises: 3,
      checkedPremises: 3,
    });
    requireCheckedSemanticExplanation(checked);
    expect(() => requireCheckedSemanticExplanation({ ...checked })).toThrow(/not been independently checked/);
    expect(stableKey(checkSemanticExplanation(snapshot, proof, structuredClone(proposal)).proposal)).toBe(stableKey(proposal));
  });

  it('checks the same replayed DAG under every caller application order without accepting invalid edges', () => {
    const { snapshot, proof, proposal, root } = fixture();
    const permutations = <T>(items: readonly T[]): T[][] =>
      items.length
        ? items.flatMap((item, at) => permutations(items.filter((_, index) => index !== at)).map((rest) => [item, ...rest]))
        : [[]];
    const before = stableKey(proof);
    for (const applications of permutations(proof.applications)) {
      const reordered = { ...proof, applications };
      expect(checkSemanticExplanation(snapshot, reordered, proposal).gaps).toEqual([]);
    }
    expect(stableKey(proof)).toBe(before);
    const leaf = proof.applications[0];
    const cyclic = {
      ...proof,
      applications: proof.applications.map((app) => (app.id === leaf.id ? { ...leaf, premises: [ref(leaf)] } : app)),
    };
    expect(() => checkSemanticExplanation(snapshot, cyclic, proposal)).toThrow(/cyclic mathematical proof/);
    const missing = { ...proof, applications: proof.applications.filter((app) => app.id !== leaf.id) };
    expect(() => checkSemanticExplanation(snapshot, missing, proposal)).toThrow(/foreign conclusion evidence/);
    for (const wrong of [
      { ...root.premises[0], fact: 'foreign' },
      { ...root.premises[0], output: 99 },
    ]) {
      const foreign = {
        ...proof,
        applications: proof.applications.map((app) =>
          app.id === root.id ? { ...root, premises: [wrong, ...root.premises.slice(1)] } : app,
        ),
      };
      expect(() => checkSemanticExplanation(snapshot, foreign, proposal)).toThrow(/foreign conclusion evidence/);
    }
  });

  it('rejects a right value attached to a wrong segment or perpendicular direction', () => {
    const { snapshot, proof, proposal } = fixture();
    const wrongSegment = copy(proposal);
    const assertion = wrongSegment.nodes[1].assertions[0];
    Object.assign(assertion, { claim: { kind: 'length-sq', segment: ['A', 'B'], value: q('2') } });
    expect(() => checkSemanticExplanation(snapshot, proof, wrongSegment)).toThrow(/altered assertion/);
    const wrongDirection = copy(proposal);
    Object.assign(wrongDirection.nodes[0].assertions[0], {
      claim: { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
    });
    expect(() => checkSemanticExplanation(snapshot, proof, wrongDirection)).toThrow(/altered assertion/);
    const inventedDiagonals = copy(proposal);
    Object.assign(inventedDiagonals.nodes[1].inferences[0], {
      boxFaceDiagonals: [
        ['A', 'B'],
        ['C', 'D'],
      ],
    });
    expect(() => checkSemanticExplanation(snapshot, proof, inventedDiagonals)).toThrow(/altered box face diagonals/);
    const inventedOctahedron = copy(proposal);
    Object.assign(inventedOctahedron.nodes[1].inferences[0], {
      octahedronDiagonal: { base: ['A', 'B', 'C', 'D'], diagonal: ['A', 'C'], edge: ['A', 'B'], squaredEdge: q('1') },
    });
    expect(() => checkSemanticExplanation(snapshot, proof, inventedOctahedron)).toThrow(/altered octahedron diagonal/);
    const inventedEdgePath = copy(proposal);
    Object.assign(inventedEdgePath.nodes[1].inferences[0], {
      boxEdgePath: [
        ['A', 'B'],
        ['C', 'D'],
      ],
    });
    expect(() => checkSemanticExplanation(snapshot, proof, inventedEdgePath)).toThrow(/altered chain of opposite box edges/);
    const wrongPremise = copy(proposal);
    Object.assign(wrongPremise.nodes[1].inferences[0].premises[0], {
      claim: { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
    });
    expect(() => checkSemanticExplanation(snapshot, proof, wrongPremise)).toThrow(/ordered premise/);
    const reordered = copy(proposal);
    Object.assign(reordered.nodes[1].inferences[0], { premises: [...reordered.nodes[1].inferences[0].premises].reverse() });
    expect(() => checkSemanticExplanation(snapshot, proof, reordered)).toThrow(/ordered premise/);
  });

  it('rejects the correct numeric value and evidence identity on a different plane carrier', () => {
    const { id: _id, ...data } = world();
    const claim: Claim = { kind: 'distance-sq', point: 'D', plane: 'base', value: q('1') };
    const snapshot = freezeSnapshot({
      ...data,
      planes: { ...data.planes, other: { triple: ['A', 'B', 'D'] } },
      sources: { distance: { claim, origin: { kind: 'template', clause: 'distance' } } },
    });
    const app = application(snapshot, { kind: 'source.admit', source: 'distance' }, [], [claim]);
    const graph = candidate([app]);
    const result = replay(snapshot, graph.candidate, graph.store, [graphRule(app.binding, [], [claim])], undefined, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    });
    if (!result.ok) throw Error(result.error);
    const proposal = copy(proposeSemanticExplanation(snapshot, result.proof, [{ id: 'given', applications: [app], dependsOn: [] }]));
    Object.assign(proposal.nodes[0].assertions[0], { claim: { ...claim, plane: 'other' } });
    expect(() => checkSemanticExplanation(snapshot, result.proof, proposal)).toThrow(/altered assertion/);
  });

  it('retains missing qualitative justification and arithmetic operands as explicit obligations', () => {
    const { snapshot, proof, proposal } = fixture();
    const missingPremise = copy(proposal);
    Object.assign(missingPremise.nodes[1].inferences[0], { premises: missingPremise.nodes[1].inferences[0].premises.slice(1) });
    expect(checkSemanticExplanation(snapshot, proof, missingPremise).gaps).toContainEqual(
      expect.objectContaining({ kind: 'premise', detail: 'Missing ordered premise 0' }),
    );
    const missingOperand = copy(proposal);
    const arithmetic = missingOperand.nodes[1].inferences[0].arithmetic;
    Object.assign(arithmetic, { expressions: arithmetic.expressions.slice(1) });
    expect(checkSemanticExplanation(snapshot, proof, missingOperand).gaps).toContainEqual(expect.objectContaining({ kind: 'arithmetic' }));
    const wrongOperand = copy(proposal);
    const operation = wrongOperand.expressions.find((value) => value.kind === 'operation' && value.operation === 'add');
    if (!operation || operation.kind !== 'operation') throw Error('Missing fixture addition');
    Object.assign(operation, { operands: [operation.operands[0], operation.operands[0]] });
    expect(() => checkSemanticExplanation(snapshot, proof, wrongOperand)).toThrow(/altered arithmetic/);
    const borrowedEvidence = copy(proposal);
    const quantity = borrowedEvidence.expressions.find((value) => value.kind === 'quantity' && value.evidence);
    if (!quantity || quantity.kind !== 'quantity') throw Error('Missing concrete arithmetic operand');
    const other = proof.applications.find((app) => app.id !== quantity.evidence!.app && app.outputs[0].kind === 'length-sq');
    if (!other) throw Error('Missing alternative equal-valued premise');
    Object.assign(quantity, { evidence: ref(other) });
    expect(() => checkSemanticExplanation(snapshot, proof, borrowedEvidence)).toThrow(/altered arithmetic/);
  });

  it('checks supported multi-step compression and rejects omitted mathematical ownership or quotient cycles', () => {
    const { snapshot, proof } = fixture();
    const compressed = proposeSemanticExplanation(snapshot, proof, [{ id: 'whole', applications: proof.applications, dependsOn: [] }]);
    expect(checkSemanticExplanation(snapshot, proof, compressed).gaps).toEqual([]);
    const missingSupport = copy(compressed);
    Object.assign(missingSupport.nodes[0].compression, { support: missingSupport.nodes[0].owners.slice(1) });
    expect(checkSemanticExplanation(snapshot, proof, missingSupport).gaps).toContainEqual(
      expect.objectContaining({ kind: 'inference', detail: 'Missing compression justification' }),
    );
    expect(() => checkSemanticExplanation(snapshot, proof, { ...compressed, nodes: [] })).toThrow(/omitted mathematical application/);
    const cyclic = copy(fixture().proposal);
    Object.assign(cyclic.nodes[0], { dependencies: ['calculation'] });
    expect(() => checkSemanticExplanation(snapshot, proof, cyclic)).toThrow(/cyclic or late paragraph dependency/);
  });

  it('records omitted conclusions through detached retention and independent reconstruction', () => {
    const { snapshot, proof, proposal } = fixture();
    const incomplete = copy(proposal);
    Object.assign(incomplete.nodes[1], { assertions: [] });
    Object.assign(incomplete.nodes[1].inferences[0], { conclusions: [] });
    const before = checkSemanticExplanation(snapshot, proof, incomplete);
    const restored = checkSemanticExplanation(snapshot, proof, structuredClone(incomplete));
    expect(restored.gaps).toEqual(before.gaps);
    expect(restored.gaps.filter((gap) => gap.kind === 'assertion')).toHaveLength(2);
    expect(checkSemanticExplanation(snapshot, proof, proposal).gaps).toEqual([]);
  });

  it('checks the exact original tangent operands and rejects a substituted calculation', () => {
    const { request } = primitiveSchoolProofFixture({ mode: 'scalar' });
    const previous = request.store[request.candidate.root.app];
    const archive = new Map(Object.values(request.store).map((app) => [app.id, app]));
    const binding = { kind: 'angle.right-tangent' as const, at: 'B', a: 'A', b: 'D', right: 'A' };
    const checked = angleRightTangent.check(
      request.snapshot,
      binding,
      previous.premises.map((evidence) => archive.get(evidence.app)!.outputs[evidence.output]),
    );
    if (!checked) throw Error('Expected original 3-4 right-triangle tangent theorem');
    const app = application(request.snapshot, binding, previous.premises, checked.outputs);
    const result = replay(
      request.snapshot,
      { root: ref(app), applications: [...request.candidate.applications.filter((id) => id !== previous.id), app.id] },
      { ...request.store, [app.id]: app },
      [...PRIMITIVE_SCHOOL_RULES, angleRightTangent],
      {},
      FIGURE_AUTHORITY,
      { context: request.context },
    );
    if (!result.ok) throw Error(result.error);
    const proposal = proposeSemanticExplanation(request.snapshot, result.proof, [
      { id: 'whole', applications: result.proof.applications, dependsOn: [] },
    ]);
    const semantic = checkSemanticExplanation(request.snapshot, result.proof, proposal);
    expect(semantic.gaps).toEqual([]);
    expect(checkSemanticExplanation(request.snapshot, result.proof, structuredClone(proposal)).gaps).toEqual(semantic.gaps);
    const altered = structuredClone(proposal);
    const operation = altered.expressions.find((expression) => expression.kind === 'operation' && expression.operation === 'divide')!;
    Object.assign(operation, { operation: 'multiply' });
    expect(() => checkSemanticExplanation(request.snapshot, result.proof, altered)).toThrow(/arithmetic operation/);
  });

  it('rejects missing or relocated point introductions and altered definitions', () => {
    const { id: _id, ...data } = world();
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
      point = auxiliaryId(definition);
    const snapshot: ProofSnapshot = freezeSnapshot({ ...data, points: { ...data.points, [point]: { origin: 'auxiliary', definition } } });
    const claim: Claim = { kind: 'division', point, a: 'A', b: 'B', t: q('1/2') };
    const app = application(snapshot, { kind: 'construction.midpoint', point, a: 'A', b: 'B' }, [], [claim], [point]);
    const rule: RuleSpec = { ...graphRule(app.binding, [], [claim]), check: () => ({ outputs: [claim], introduces: [point] }) };
    const graph = candidate([app]);
    const result = replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
    if (!result.ok) throw Error(result.error);
    const proof: ReplayedProof = result.proof,
      proposal = proposeSemanticExplanation(snapshot, proof, [{ id: 'construction', applications: [app], dependsOn: [] }]);
    expect(checkSemanticExplanation(snapshot, proof, proposal).gaps).toEqual([]);
    const missing = copy(proposal);
    Object.assign(missing.nodes[0], { introductions: [] });
    expect(() => checkSemanticExplanation(snapshot, proof, missing)).toThrow(/point introduction/);
    const altered = copy(proposal);
    Object.assign(altered.nodes[0].introductions[0], { definition: { kind: 'midpoint', a: 'A', b: 'C' } });
    expect(() => checkSemanticExplanation(snapshot, proof, altered)).toThrow(/point introduction/);
  });
});
