import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { ANGLE_RULES } from '../angles/registry';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { factKey } from '../claim/identity';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';

const source = (share: string, reversed: boolean, nested = false) => {
  const scene = templateScene('box', { a: '3/2', b: '2sqrt(3)', c: '7' });
  for (const [point, a, b] of [
    ['M', 'A', 'A1'],
    ['N', 'B', 'B1'],
  ]) {
    if (nested) {
      scene.points.push({ id: `${point}P`, name: `${point}P`, role: 'aux', def: { kind: 'midpoint', a, b } });
      scene.points.push({ id: point, name: point, role: 'aux', def: { kind: 'midpoint', a, b: `${point}P` } });
    } else
      scene.points.push({
        id: point,
        name: point,
        role: 'aux',
        def: {
          kind: 'on-line',
          a: reversed ? b : a,
          b: reversed ? a : b,
          t: share,
        },
      });
  }
  return createFigureSnapshot(scene, ['M', 'N'], {}, {})!;
};
const prove = (snapshot: ReturnType<typeof source>, first: readonly [string, string]) => {
  const root = { kind: 'parallel-directions', first, second: ['D', 'C'] } as const;
  return solveOrdinaryFixture({
    snapshot,
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    context: PILOT_PROOF_CONTEXT,
    root,
    goal: (claim) => factKey(claim) === factKey(root),
  });
};
const checked = (result: ReturnType<typeof prove>) => {
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.reason);
  expect(
    replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, ANGLE_RULES, {}, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(true);
  return result.proof;
};
it('opens the direct native carrier parallel premise from the original source declaration', () => {
  const proof = checked(prove(source('1/2', false), ['A', 'B']));
  expect(proof.applications.some(({ rule }) => rule === 'definition.box')).toBe(true);
});
it.each([
  ['1/2', false],
  ['1/4', false],
  ['3/4', true],
] as const)('checks transported and native carrier roles at share %s', (share, reversed) => {
  const proof = checked(prove(source(share, reversed), ['N', 'M']));
  expect(
    proof.applications.some(({ rule }) => rule === 'parallel.midpoint-transfer' || rule === 'section.parallel-division-transfer'),
  ).toBe(true);
});
it('retains every checked nested division before transported carrier reasoning', () => {
  const proof = checked(prove(source('1/2', false, true), ['M', 'N']));
  const outputs = proof.applications.flatMap((application) => application.outputs);
  for (const point of ['M', 'MP', 'N', 'NP'])
    expect(outputs.some((claim) => claim.kind === 'division' && claim.point === point)).toBe(true);
});
it('does not treat unequal shares as a parallel carrier', () => {
  const changed = templateScene('box', { a: '3/2', b: '2sqrt(3)', c: '7' });
  changed.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/4' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'B1', t: '1/3' } },
  );
  expect(prove(createFigureSnapshot(changed, ['M', 'N'], {}, {})!, ['M', 'N']).status).toBe('not-found');
});
