import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solvePointLine } from '../pointLine/solve';
import { solvePointPlane } from '../pointPlane/solve';
import { solveSkew } from '../skew/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { SKEW_RULES } from '../skew/registry';
import type { Candidate, ApplicationStore, ProofSnapshot, ReplayedProof, RuleRegistry } from '../claim/types';

function rejectsMissingRootChecker(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  proof: ReplayedProof,
  rules: RuleRegistry,
) {
  const root = proof.applications.find((application) => application.id === proof.root.app)!;
  expect(
    replay(
      snapshot,
      candidate,
      store,
      rules.map((rule) => (rule.id === root.rule ? { ...rule, check: () => null } : rule)),
      undefined,
      FIGURE_AUTHORITY,
      { context: proof.context },
    ).ok,
  ).toBe(false);
}
it('publishes an exact point-line semantic proof without prepared plans or imperative metric assembly', () => {
  const result = solvePointLine(
    {
      ...assembleSolveInput({ scene: templateScene('tetrahedron', { a: '4' }), slots: { point: ['A'], line: ['B', 'C'] } }),
      method: 'synthetic',
    },
    { rules: POINT_LINE_RULES },
  );
  expect(
    result.status,
    JSON.stringify(result.status === 'proved' ? {} : result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('12'));
  expect(result.rendered.semanticExplanation).toBeDefined();
  expect(result.derivation.gaps).toEqual([]);
  rejectsMissingRootChecker(result.snapshot, result.candidate, result.store, result.proof, POINT_LINE_RULES);
});
it('publishes an independent-volume point-plane argument through the common checked semantic boundary', () => {
  const result = solvePointPlane(
    {
      ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '12' }), slots: { point: ['A'], plane: ['B', 'D', 'A1'] } }),
      method: 'volume',
      chapter: 'volumes',
    },
    { rules: POINT_PLANE_RULES },
  );
  expect(
    result.status,
    JSON.stringify(result.status === 'proved' ? {} : result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('72/13'));
  expect(result.checkedProof.applications.some((application) => application.rule === 'distance.from-volume')).toBe(true);
  expect(result.rendered.semanticExplanation).toBeDefined();
  expect(result.derivation.gaps).toEqual([]);
  rejectsMissingRootChecker(result.snapshot, result.proof, result.applications, result.checkedProof, POINT_PLANE_RULES);
});
it('finds an independent volume for a geometric distance in a relabelled rectangular box', () => {
  const source = templateScene('box', { a: '4', b: '5', c: '7' });
  const scene = { ...source, points: source.points.map((point, index) => ({ ...point, name: String.fromCharCode(75 + index) })) };
  const result = solvePointPlane(
    { ...assembleSolveInput({ scene, slots: { point: ['A'], plane: ['B', 'D', 'C1'] } }), method: 'synthetic' },
    { rules: POINT_PLANE_RULES },
  );
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('19600/2409'));
  expect(result.checkedProof.context.method).toBe('synthetic');
  expect(result.checkedProof.applications.some(({ rule }) => rule === 'volume.base-height')).toBe(true);
  expect(result.checkedProof.applications.some(({ rule }) => rule === 'distance.from-volume')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  rejectsMissingRootChecker(result.snapshot, result.proof, result.applications, result.checkedProof, POINT_PLANE_RULES);
});
it('publishes a common-perpendicular skew argument with original checked midpoint introductions', () => {
  const result = solveSkew(
    {
      ...assembleSolveInput({ scene: templateScene('tetrahedron', { a: '6' }), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } }),
      method: 'synthetic',
    },
    { rules: SKEW_RULES },
  );
  expect(
    result.status,
    JSON.stringify(result.status === 'proved' ? {} : result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('18'));
  expect(result.proof.applications.some((application) => application.rule === 'distance.lines-common-perpendicular')).toBe(true);
  expect(result.rendered.semanticExplanation).toBeDefined();
  expect(result.derivation.gaps).toEqual([]);
  rejectsMissingRootChecker(result.snapshot, result.candidate, result.store, result.proof, SKEW_RULES);
});
it('derives the crossed-face cube distance through an independent volume within the public allowance', () => {
  const result = solveSkew(
    {
      ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } }),
      method: 'synthetic',
      chapter: 'perpendicularity',
    },
    { rules: SKEW_RULES },
  );
  expect(
    result.status,
    JSON.stringify(result.status === 'proved' ? {} : result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('16/3'));
  expect(result.proof.context.method).toBe('synthetic');
  expect(result.proof.applications.some(({ rule }) => rule === 'distance.from-volume')).toBe(true);
  expect(result.rendered.semanticExplanation).toBeDefined();
  expect(result.derivation.gaps).toEqual([]);
  rejectsMissingRootChecker(result.snapshot, result.candidate, result.store, result.proof, SKEW_RULES);
});
