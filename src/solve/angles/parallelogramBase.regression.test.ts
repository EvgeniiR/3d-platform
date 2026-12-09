import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { captureArgument, createArgumentOperation, recheckArgument, reconstructArgument } from '../argumentSelection';
import { auditPublishedSolution } from '../claim/presentationFinalize';
import { proofSemanticSignature } from '../claim/proofQuality';
import { FIGURE_AUTHORITY, checkedFigureSource } from '../rules/figureSources';
import { solve } from '../solvers';
import { prepareAngle } from './prepare';

function baseQuestion(params: Record<string, string>, l1 = ['A', 'C'], l2 = ['B', 'D']) {
  const scene = templateScene('parallelepiped', params);
  return {
    ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1, l2 } }),
    method: 'synthetic' as const,
  };
}

it.each([
  [{}, ['A', 'C'], ['B', 'D'], '49/481'],
  [{ a: '5', b: '2', h: '6', foot: 'mid-CD' }, ['D', 'B'], ['C', 'A'], '147/247'],
  [{ angle: '45' }, ['A', 'C'], ['B', 'D'], '49/337'],
  [{ angle: '120' }, ['A', 'C'], ['B', 'D'], '49/481'],
] as const)('proves the angle of the base diagonals when the lateral edges are oblique (%j)', (params, first, second, expected) => {
  const input = baseQuestion(params, [...first], [...second]);
  expect(checkedFigureSource(input.scene!)).toBeNull();
  const result = solve('angle-lines', input);
  if (!result.ok) throw Error(result.error);
  if (result.diagnostics?.kind !== 'semantic-proof' || !result.diagnostics.snapshot) throw Error('Missing checked base proof');
  const { proof, snapshot } = result.diagnostics;
  expect(snapshot.figure?.kind).toBe('parallelogram-base');
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  expect(
    Object.entries(snapshot.points)
      .filter(([, point]) => point.origin === 'given')
      .map(([id]) => id)
      .sort(),
  ).toEqual(['A', 'B', 'C', 'D']);
  expect(proof.applications.some(({ rule }) => rule === 'definition.general-base')).toBe(true);
  const claim = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
  if (claim?.kind !== 'angle') throw Error('Missing proved angle');
  expect(claim.value.cosSign).toBe(1);
  expect(radEq(claim.value.cosSquared, parseExact(expected))).toBe(true);
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it.each([
  ['30', '3/4', 1],
  ['45', '1/2', 1],
  ['60', '1/4', 1],
  ['90', '0', 0],
  ['120', '1/4', -1],
  ['135', '1/2', -1],
  ['150', '3/4', -1],
] as const)('retains the signed cosine of the stated %s-degree base angle', (angle, squared, sign) => {
  const input = baseQuestion({ angle });
  const prepared = prepareAngle('angle-lines', input);
  if (prepared.status !== 'ready' || !prepared.incremental) throw Error('Missing authenticated base');
  const snapshot = prepared.incremental.source;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const admitted = Object.values(snapshot.sources).find(
    ({ origin }) => origin.kind === 'template' && origin.clause === 'stated-base-angle',
  );
  expect(admitted?.claim).toMatchObject({ kind: 'angle', value: { cosSquared: parseExact(squared), cosSign: sign } });
});

it('can reconstruct the selected base proof after an irrelevant change to the lateral edges', () => {
  const input = baseQuestion({});
  const result = solve('angle-lines', input);
  if (!result.ok) throw Error(result.error);
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked base proof');
  const captured = captureArgument('angle-lines', input, result, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  const signature = proofSemanticSignature(result.diagnostics.proof);
  const lateralEdits: Record<string, string>[] = [
    { h: '9', foot: 'mid-CD' },
    { h: '9', foot: 'A', verticalMode: 'height' },
    { volumeUnknown: 'h', volume: '36√3' },
  ];
  for (const params of lateralEdits) {
    const changed = baseQuestion(params);
    const restored = reconstructArgument('angle-lines', changed, captured.intent, createArgumentOperation());
    if (restored.status !== 'published') throw Error(restored.reason);
    expect(restored.solution.answerTex).toBe(result.solution.answerTex);
    expect(restored.argumentIdentity).toBe(captured.publication.argumentIdentity);
    expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(signature);
    expect(restored.diagnostics.snapshot?.figure?.kind).toBe('parallelogram-base');
    const rechecked = recheckArgument('angle-lines', changed, captured.intent, createArgumentOperation());
    expect(rechecked.status).toBe('published');
  }
  const changedBase = baseQuestion({ a: '5', foot: 'A', verticalMode: 'height' });
  expect(reconstructArgument('angle-lines', changedBase, captured.intent, createArgumentOperation())).toMatchObject({
    status: 'stale',
    reason: 'source-fingerprint',
  });
});

it('preserves complete figure authority for a selected argument saved with that source', () => {
  const input = baseQuestion({ foot: 'A', verticalMode: 'height' });
  const result = solve('angle-lines', input);
  const captured = captureArgument('angle-lines', input, result, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  expect(captured.intent.owner.points).toContain('A1');
  const restored = reconstructArgument('angle-lines', structuredClone(input), captured.intent, createArgumentOperation());
  if (restored.status !== 'published') throw Error(restored.reason);
  expect(restored.argumentIdentity).toBe(captured.publication.argumentIdentity);
  expect(restored.diagnostics.snapshot?.figure?.kind).toBe('general-prism');
});

it('refuses a line depending on a top vertex in a base-only source', () => {
  const scene = templateScene('parallelepiped', {});
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
  for (const end of ['A1', 'M']) {
    const input = assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: ['A', end], l2: ['B', 'D'] } });
    expect(prepareAngle('angle-lines', { ...input, method: 'synthetic' })).toEqual({
      status: 'outside-framework',
      reason: 'closure',
    });
  }
});

it('refuses base-only authority when a base side is reconstructed from the volume', () => {
  const input = baseQuestion({ volumeUnknown: 'a', volume: '24√3' });
  expect(prepareAngle('angle-lines', input)).toEqual({ status: 'outside-framework', reason: 'source-mode' });
});
