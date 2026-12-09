import { expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { captureArgument, createArgumentOperation, reconstructArgument } from '../argumentSelection';
import { proofSemanticSignature } from '../claim/proofQuality';
import * as incrementalSearch from '../planning/incrementalSearch';
import { solve } from '../solvers';

const cases: readonly {
  id: string;
  params: Record<string, string>;
  plane: [string, string, string];
  division: [string, string, string, string];
  squared: string;
  checkRestoration?: true;
}[] = [
  {
    id: 'box',
    params: { a: '3', b: '4', c: '12' },
    plane: ['B', 'D', 'A1'],
    division: ['C', 'C1', '1', '1'],
    squared: '162/13',
    checkRestoration: true,
  },
  { id: 'box', params: { a: '3', b: '4', c: '12' }, plane: ['B', 'D', 'A1'], division: ['C', 'C1', '0', '1'], squared: '72/13' },
  { id: 'box', params: { a: '3', b: '4', c: '12' }, plane: ['B', 'D', 'A1'], division: ['C', 'C1', '1', '0'], squared: '288/13' },
  { id: 'box', params: { a: '3', b: '4', c: '12' }, plane: ['C1', 'D', 'B'], division: ['A1', 'A', '3', '1'], squared: '225/26' },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', h: '4', origin: 'center' },
    plane: ['S', 'A', 'B'],
    division: ['S', 'C', '1', '2'],
    squared: '64/25',
  },
  {
    id: 'pyramid',
    params: { n: '4', a: '6', h: '4', origin: 'center' },
    plane: ['C', 'B', 'S'],
    division: ['D', 'S', '1', '2'],
    squared: '256/25',
  },
];

const casesByMethod = cases.flatMap((example) => {
  const methods = example.id === 'box' ? (['synthetic', 'volume'] as const) : (['synthetic'] as const);
  return methods.map((method) => ({ ...example, method }));
});

it.each(casesByMethod)(
  'derives the distance from a divided $id edge to the plane $plane by $method',
  ({ id, params, plane, division: [a, b, m, n], squared, checkRestoration, method }) => {
    const scene = addPoint(templateScene(id, params), { name: 'K', role: 'aux', def: { kind: 'ratio', a, b, m, n } }).scene;
    const taskKind = 'distance-point-plane';
    const input = { ...assembleSolveInput({ scene, taskKind, slots: { point: ['K'], plane } }), method };
    const outcome = solve(taskKind, input);
    if (!outcome.ok) throw Error(outcome.error);
    const evidence = outcome.diagnostics;
    if (evidence?.kind !== 'semantic-proof') throw Error('Expected an independently replayed school proof');
    const { root, applications, context } = evidence.proof;
    const conclusion = applications.find(({ id }) => id === root.app);
    expect(context.method).toBe(method);
    if (method === 'volume') expect(conclusion?.rule).toBe('distance.from-volume');
    expect(conclusion?.outputs[root.output]).toMatchObject({ point: 'K', value: parseExact(squared) });
    expect(evidence.derivation?.gaps).toEqual([]);
    if (!checkRestoration || method !== 'synthetic') return;

    expect(applications.map(({ rule }) => rule)).toContain('section.scale-as-division');
    const discovery = vi.spyOn(incrementalSearch, 'createIncrementalSearch').mockImplementation(() => {
      throw Error('A saved reflected intercept must replay without discovery');
    });
    try {
      const saved = captureArgument(taskKind, input, outcome, createArgumentOperation());
      if (saved.status !== 'ready') throw Error(saved.reason);
      const restored = reconstructArgument(
        taskKind,
        structuredClone(input),
        JSON.parse(JSON.stringify(saved.intent)),
        createArgumentOperation(),
      );
      if (restored.status !== 'published') throw Error(restored.reason);
      expect(restored.solution.answerTex).toBe(outcome.solution.answerTex);
      expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(evidence.proof));
      expect(restored.diagnostics.derivation?.gaps).toEqual([]);
      expect(discovery).not.toHaveBeenCalled();
    } finally {
      discovery.mockRestore();
    }
  },
);
