/**
 * An argument saved while the angle family admitted a line in its written order (here the line NK, the endpoints of a line
 * that the family now keeps as the pair KN) is restored as the same argument, for either spelling of the line, without search.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as discovery from '../planning/incrementalSearch';
import { argumentIntentIdentity, parseArgumentIntent } from './codec';
import { createArgumentOperation } from './operation';
import { reconstructArgument } from './reconstruct';
import savedWithLineNK from './lineOrder.v1.fixture.json';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

function taskWith(line: readonly [string, string]) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
  );
  return {
    ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: ['M', 'D', 'D1'] } }),
    method: 'synthetic' as const,
  };
}

it.each([
  ['NK', ['N', 'K']],
  ['KN', ['K', 'N']],
] as const)('restores the argument saved with the line NK for a task whose line is written %s', (written, line) => {
  const parsed = parseArgumentIntent(savedWithLineNK);
  if (parsed.status !== 'ready') throw Error(parsed.reason);
  const stored = parsed.intent;
  expect(stored.goal).toMatchObject({ kind: 'angle', target: { kind: 'line-plane', line: ['N', 'K'] } });
  vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Saved arguments do not rediscover proofs');
  });
  const restored = reconstructArgument('angle-line-plane', taskWith(line), stored, createArgumentOperation());
  expect(restored.status, restored.status === 'published' ? '' : restored.reason).toBe('published');
  if (restored.status !== 'published') throw Error(restored.reason);
  expect(restored.argumentIdentity).toBe(argumentIntentIdentity(stored));
  expect(restored.solution.steps).toHaveLength(3);
  expect(restored.solution.question).toContain(`прямой ${written}`);
});
