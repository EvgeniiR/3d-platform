/** Actual pre-revision cube-section intent retains its selected proof without searching for a replacement. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import * as discovery from '../planning/incrementalSearch';
import { reconstructArgument } from './reconstruct';
import { parseArgumentIntent } from './codec';
import { createArgumentOperation } from './operation';
import historicalFixture from './bimedianRevision.v1.fixture.json';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

it('rechecks historical bimedian division ports into their exact current complete bundles without rediscovery', () => {
  const task = LIBRARY.find((entry) => entry.id === 'cube-section-hexagon')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  loaded.loaded.scene.points.find((point) => point.name === 'M')!.name = 'TeacherM';
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  const parsed = parseArgumentIntent(historicalFixture);
  if (parsed.status !== 'ready') throw Error(parsed.reason);
  const historical = parsed.intent;
  const bimedians = historical.nodes.flatMap((node, index) => (node.rule === 'section.parallelogram-bimedian' ? [index] : []));
  expect(bimedians).toHaveLength(3);
  for (const index of bimedians) {
    expect(historical.nodes[index].revision).toBe(1);
    expect(historical.nodes[index].outputs).toHaveLength(1);
  }
  const before = stableKey([historical, input]);
  const search = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Saved arguments do not rediscover proofs');
  });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const restored = reconstructArgument('section', input, historical, createArgumentOperation());
    expect(restored.status).toBe('published');
    if (restored.status !== 'published') throw Error(restored.reason);
    const applications = restored.diagnostics.proof.applications.filter((app) => app.rule === 'section.parallelogram-bimedian');
    expect(applications).toHaveLength(3);
    for (const app of applications) {
      expect(app.revision).toBe(2);
      expect(app.outputs).toHaveLength(2);
      expect(app.introduces).toEqual([]);
      if (app.binding.kind !== 'section.parallelogram-bimedian') throw Error('Missing original bimedian binding');
      const division = app.outputs[0];
      expect(division.kind === 'division' && radEq(division.t, parseExact('1/2'))).toBe(true);
      expect(factKey(app.outputs[1])).toBe(
        factKey({ kind: 'on-line', point: app.binding.second, line: [app.binding.first, app.binding.centre] }),
      );
    }
    expect(restored.diagnostics.derivation?.gaps).toEqual([]);
    expect(restored.diagnostics.snapshot!.points.M.name).toBe('TeacherM');
    expect(stableKey(restored.intent)).toBe(stableKey(historical));
    expect(restored.optimization).toBe('not-requested');
  }
  expect(search).not.toHaveBeenCalled();
  expect(stableKey([historical, input])).toBe(before);

  const at = bimedians[0];
  const rejected = (revision: number, outputs: unknown = historical.nodes[at].outputs, premises: unknown = historical.nodes[at].premises) =>
    reconstructArgument(
      'section',
      input,
      {
        ...historical,
        nodes: historical.nodes.map((node, index) => (index === at ? { ...node, revision, outputs, premises } : node)),
      },
      createArgumentOperation(),
    );
  expect(rejected(0).status).toBe('invalid');
  expect(rejected(2).status).toBe('invalid');
  expect(rejected(3).status).toBe('unsupported');
  expect(rejected(1, [...historical.nodes[at].outputs, { kind: 'on-line', point: 'M', line: ['A', 'C'] }]).status).toBe('invalid');
  expect(rejected(1, [{ kind: 'division', point: 'M', a: 'A', b: 'C' }]).status).toBe('invalid');
  expect(rejected(1, undefined, historical.nodes[at].premises.slice(0, -1)).status).toBe('invalid');
  const forbiddenPort = structuredClone(historical);
  const consumer = forbiddenPort.nodes.findIndex((node) => node.premises.some((port) => port.producer === at));
  expect(consumer).toBeGreaterThan(at);
  const forged = {
    ...forbiddenPort,
    nodes: forbiddenPort.nodes.map((node, index) =>
      index === consumer
        ? {
            ...node,
            premises: node.premises.map((port) => (port.producer === at ? { ...port, output: 1 } : port)),
          }
        : node,
    ),
  };
  expect(reconstructArgument('section', input, forged, createArgumentOperation()).status).toBe('invalid');
});
