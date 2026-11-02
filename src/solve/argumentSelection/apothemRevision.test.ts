import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { solve } from '../solvers';
import { stableKey } from '../claim/identity';
import * as discovery from '../planning/incrementalSearch';
import { captureArgument, reconstructArgument } from './reconstruct';
import { createArgumentOperation } from './operation';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
it('rechecks the one historical apothem length port into the full current bundle without rediscovery', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', heightMode: 'apothem', apothem: '5' });
  scene.points.push({ id: 'M', name: 'TeacherM', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['S', 'M'] } }),
    method: 'synthetic' as const,
  };
  const published = solve('segment-length', input);
  expect(published.ok).toBe(true);
  const captured = captureArgument('segment-length', input, published, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  const current = captured.publication.intent,
    at = current.nodes.findIndex((node) => node.rule === 'pyramid.stated-apothem');
  expect(at).toBeGreaterThanOrEqual(0);
  expect(current.nodes[at]).toMatchObject({ revision: 2 });
  expect(current.nodes[at].outputs).toHaveLength(2);
  const historical = {
    ...structuredClone(current),
    nodes: current.nodes.map((node, index) => (index === at ? { ...node, revision: 1, outputs: node.outputs.slice(0, 1) } : node)),
  };
  const before = stableKey([historical, input]);
  const search = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Saved arguments do not rediscover proofs');
  });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const restored = reconstructArgument('segment-length', input, historical, createArgumentOperation());
    expect(restored.status).toBe('published');
    if (restored.status !== 'published') throw Error(restored.reason);
    const app = restored.diagnostics.proof.applications.find((app) => app.rule === 'pyramid.stated-apothem')!;
    expect(app.revision).toBe(2);
    expect(app.outputs).toHaveLength(2);
    expect(app.outputs[0]).toMatchObject({ kind: 'length-sq', value: parseExact('25') });
    expect(app.outputs[1].kind).toBe('orthogonal-directions');
    expect(restored.diagnostics.derivation?.gaps).toEqual([]);
    expect(restored.diagnostics.snapshot!.points.M.name).toBe('TeacherM');
  }
  expect(search).not.toHaveBeenCalled();
  expect(stableKey([historical, input])).toBe(before);
  const rejected = (revision: number, outputs = historical.nodes[at].outputs, premises = historical.nodes[at].premises) => {
    const invalid = {
      ...historical,
      nodes: historical.nodes.map((node, index) => (index === at ? { ...node, revision, outputs, premises } : node)),
    };
    return reconstructArgument('segment-length', input, invalid, createArgumentOperation());
  };
  expect(rejected(2).status).toBe('invalid');
  expect(rejected(1, current.nodes[at].outputs).status).toBe('invalid');
  expect(rejected(3).status).toBe('unsupported');
  expect(rejected(1, undefined, historical.nodes[at].premises.slice(0, 1)).status).toBe('invalid');
  expect(rejected(1, [{ kind: 'length-sq', segment: ['S', 'A'] }]).status).toBe('invalid');
});
