import { expect, it } from 'vitest';
import { radEq, type Rad } from '../../math/rad';
import { areaHeron, areaRightTriangle } from '../rules/triangleArea';
import { fixtureAuthority, q, R, SHARED, world, X } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { solveOrdinaryFamily } from './ordinaryFamily';
import { PILOT_PROOF_CONTEXT } from './policy';
import { SCHOOL_RENDER_POLICY } from './schoolRenderPolicy';
import type { Claim, RuleId, RuleSpec, Triple } from './types';

const triangle: Triple = ['A', 'B', 'C'];
const perpendicular: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] };
const snapshot = freezeSnapshot({
  ...world(),
  sources: Object.fromEntries(
    [R, X, SHARED, perpendicular].map((claim, index) => [String(index), { claim, origin: { kind: 'template' as const, clause: 'given' } }]),
  ),
});
const seed: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose() {},
  check(actual, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length) return null;
    const given = actual.sources[binding.source];
    return given ? { outputs: [given.claim], introduces: [] } : null;
  },
};
const requestedArea = { kind: 'triangle-area-sq' as const, triangle };
const exactAnswer = q('1/4');

function solveWithPublisher(owner: string, accepts: (rule: RuleId) => boolean) {
  const tried: RuleId[] = [];
  const result = solveOrdinaryFamily<Rad>({
    task: { owner, source: snapshot, context: PILOT_PROOF_CONTEXT, goal: requestedArea },
    rules: [seed, areaRightTriangle, areaHeron],
    authority: fixtureAuthority,
    structureFirst: 0,
    limits: { proposals: 1024 },
    *discovery() {},
    goalPolicy: () => ({
      id: 'requested-area',
      accept: (_source, proof) => proof.root.fact === factKey({ ...requestedArea, value: exactAnswer }),
    }),
    readValue: (claim) => (claim.kind === 'triangle-area-sq' ? claim.value : null),
    equalValues: radEq,
    renderPolicy: () => SCHOOL_RENDER_POLICY,
    finalize(_source, proof) {
      const root = proof.applications.find((application) => application.id === proof.root.app)!;
      tried.push(root.rule);
      if (!accepts(root.rule)) throw Error('Cannot publish this proof');
      return root.rule;
    },
    gaps: () => [],
  });
  return { result, tried };
}

it('publishes a checked alternative when the preferred proof cannot be printed', () => {
  const { result, tried } = solveWithPublisher('ordinary-publication-alternative', (rule) => rule === 'area.heron');
  expect(tried[0]).toBe('area.right-triangle');
  expect(result).toMatchObject({ status: 'proved', finalized: 'area.heron', value: exactAnswer });
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.store[result.proof.root.app].rule).toBe('area.heron');
});

it('reports presentation refusal when every checked contender fails publication', () => {
  const { result, tried } = solveWithPublisher('ordinary-publication-refused', () => false);
  expect(new Set(tried)).toEqual(new Set(['area.right-triangle', 'area.heron']));
  expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
});
