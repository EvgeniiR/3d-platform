import { afterEach, expect, it, vi } from 'vitest';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { captureArgument, reconstructArgument } from './reconstruct';
import { createArgumentOperation } from './operation';
import { ARGUMENT_PROFILE, type ArgumentKind, type StoredArgumentIntent } from './types';
import { proofSemanticSignature } from '../claim/proofQuality';
import { createExplorationExecutor } from '../../app/explorationExecution';
import type { ExplorationResponse } from '../../app/explorationProtocol';
import { createSolverExecutor } from '../../app/solverExecution';
import type { SolverResponse } from '../../app/solverProtocol';
import type { SolveInput } from '../types';
import * as pointPlanePreparation from '../pointPlane/prepare';
import * as solidPreparation from '../solids/prepare';
import * as incrementalSearch from '../planning/incrementalSearch';
import * as methods from '../methods';

afterEach(() => vi.restoreAllMocks());
function selectedSolution(solution: import('../types').Solution) {
  const { routes: _availability, ...selected } = solution;
  return selected;
}
function orderedPartInput(): SolveInput {
  let scene = templateScene('box', { a: '6', b: '8', c: '10' });
  const tetra = ['A', 'B', 'D', 'A1'],
    cut = ['P', 'Q', 'R'];
  cut.forEach((id, at) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'A', b: tetra[at + 1], t: ['1/2', '1/3', '1/4'][at] } }),
  );
  scene = withPolyhedron(withPolyhedron(scene, ['A', ...cut]), [...tetra.slice(1), ...cut]);
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'volume-ratio',
      slots: { numerator: [polyhedronId([...tetra.slice(1), ...cut])], denominator: [polyhedronId(['A', ...cut])] },
    }),
    method: 'synthetic',
  };
}
const fixtures: readonly { readonly id: string; readonly kind: ArgumentKind; input(): SolveInput }[] = [
  {
    id: 'reversed-prism-line-plane-angle',
    kind: 'angle-line-plane',
    input: () => {
      const scene = templateScene('prism', { n: '3', a: '4', h: '6' });
      scene.points.push({ id: 'HeightShare', name: 'TeacherH', role: 'aux', def: { kind: 'ratio', a: 'A1', b: 'A', m: '2', n: '1' } });
      return {
        ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['HeightShare', 'B'], plane: ['A', 'B', 'C'] } }),
        method: 'synthetic',
      };
    },
  },
  {
    id: 'opposite-tetrahedron-perpendicularity',
    kind: 'prove-lines-perpendicular',
    input: () => {
      const scene = templateScene('tetrahedron', { a: '4' });
      scene.points.push({ id: 'TeacherM', name: 'TeacherM', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
      return {
        ...assembleSolveInput({ scene, taskKind: 'prove-lines-perpendicular', slots: { l1: ['A', 'B'], l2: ['C', 'D'] } }),
        method: 'synthetic',
      };
    },
  },
  {
    id: 'tetrahedron-foot',
    kind: 'distance-point-line',
    input: () => ({
      ...assembleSolveInput({ scene: templateScene('tetrahedron', { a: '4' }), slots: { point: ['A'], line: ['B', 'C'] } }),
      method: 'synthetic',
    }),
  },
  {
    id: 'cube-distance-point-plane',
    kind: 'distance-point-plane',
    input: () => ({ ...libraryInput(findLibraryTask('cube-distance-point-plane')!).input, method: 'synthetic' }),
  },
  {
    id: 'independent-volume-distance',
    kind: 'distance-point-plane',
    input: () => ({
      ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '12' }), slots: { point: ['A'], plane: ['B', 'D', 'A1'] } }),
      method: 'volume',
    }),
  },
  {
    id: 'pyramid4-volume',
    kind: 'solid-volume',
    input: () => ({ ...libraryInput(findLibraryTask('pyramid4-volume')!).input, method: 'synthetic' }),
  },
  {
    id: 'box-triangle-area',
    kind: 'triangle-area',
    input: () => ({
      ...assembleSolveInput({ scene: templateScene('box', { a: '6', b: '4', c: '3' }), slots: { tri: ['A', 'C', 'B1'] } }),
      method: 'synthetic',
    }),
  },
  {
    id: 'strict-qualitative-chain',
    kind: 'prove-line-plane-parallel',
    input: () => ({
      ...assembleSolveInput({
        scene: templateScene('box', { a: '3', b: '4', c: '5' }),
        slots: { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] },
      }),
      method: 'synthetic',
    }),
  },
  {
    id: 'cube-face-centre-classification',
    kind: 'polyhedron-kind',
    input: () => ({ ...libraryInput(findLibraryTask('supplement1-cube-polyhedron-kind-face-centres')!).input, method: 'synthetic' }),
  },
  {
    id: 'box-surface-area',
    kind: 'solid-surface-area',
    input: () => ({
      ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), taskKind: 'solid-surface-area', slots: {} }),
      method: 'synthetic',
    }),
  },
  {
    id: 'cube-distance-skew',
    kind: 'distance-skew-lines',
    input: () => ({ ...libraryInput(findLibraryTask('cube-distance-skew')!).input, method: 'synthetic' }),
  },
  { id: 'ordered-tetrahedral-parts', kind: 'volume-ratio', input: orderedPartInput },
  {
    id: 'section-kind',
    kind: 'section-kind',
    input: () => ({ ...libraryInput(findLibraryTask('supplement1-cube-kind-a1bc1')!).input, method: 'synthetic' }),
  },
  {
    id: 'retained-trace-ratio',
    kind: 'segment-plane-ratio',
    input: () => reviewedTraceInput('supplement1-tetrahedron-plane-dm-parallel-an').input,
  },
  { id: 'retained-trace-length', kind: 'segment-plane-length', input: () => reviewedTraceInput('supplement1-box-plane-cm-b1d').input },
  {
    id: 'cube-section-triangle',
    kind: 'section',
    input: () => ({ ...libraryInput(findLibraryTask('cube-section-triangle')!).input, method: 'synthetic' }),
  },
];

it.each(fixtures)('restores source-owned $id without plan enumeration or optimization', ({ kind, input: make }) => {
  const input = make(),
    published = solve(kind, input);
  expect(published.ok, published.ok ? '' : published.error).toBe(true);
  if (!published.ok || published.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked production publication');
  const captured = captureArgument(kind, input, published, createArgumentOperation());
  expect(captured.status, captured.status === 'ready' ? '' : captured.reason).toBe('ready');
  if (captured.status !== 'ready') throw Error(captured.reason);
  expect(captured.intent.profile).toBe(ARGUMENT_PROFILE);
  expect(captured.intent.owner.plan).toMatch(/^ordinary\./);
  vi.spyOn(pointPlanePreparation, 'preparePointPlane').mockImplementation(() => {
    throw Error('No point-plane discovery plans');
  });
  vi.spyOn(solidPreparation, 'prepareSolid').mockImplementation(() => {
    throw Error('No solid discovery plans');
  });
  vi.spyOn(incrementalSearch, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('No theorem discovery');
  });
  const restored = reconstructArgument(
    kind,
    structuredClone(input),
    JSON.parse(JSON.stringify(captured.intent)),
    createArgumentOperation(),
  );
  expect(restored.status, restored.status === 'published' ? '' : restored.reason).toBe('published');
  if (restored.status !== 'published') throw Error(restored.reason);
  expect(restored.optimization).toBe('not-requested');
  expect(selectedSolution(restored.solution)).toEqual(selectedSolution(published.solution));
  expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(published.diagnostics.proof));
  expect(restored.usage.ruleChecks).toBe(captured.intent.nodes.length);
  vi.spyOn(methods, 'getMethodOptions').mockReturnValue([]);
  const responses: SolverResponse[] = [];
  createSolverExecutor()(
    {
      id: 1,
      request: {
        key: 'fresh-selected-owner',
        locale: 'ru',
        kind,
        input: structuredClone(input),
        selection: { kind: 'argument', check: 'restore', argument: JSON.parse(JSON.stringify(captured.intent)) },
      },
    },
    (response) => responses.push(response),
  );
  const selected = responses.find((response) => response.type === 'selected');
  expect(selected?.type).toBe('selected');
  if (selected?.type !== 'selected') throw Error('Fresh worker did not publish its selected argument');
  expect(selected.outcome.ok).toBe(true);
  if (selected.outcome.ok) expect(selectedSolution(selected.outcome.solution)).toEqual(selectedSolution(published.solution));
});

it('rejects altered non-angle output bundles, ordered premises, source dimensions and missing original revisions', () => {
  const fixture = fixtures.find(({ id }) => id === 'box-triangle-area')!;
  const input = fixture.input(),
    published = solve(fixture.kind, input);
  const captured = captureArgument(fixture.kind, input, published, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  type Mutable<T> = T extends readonly (infer I)[] ? Mutable<I>[] : T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
  const mutate = (change: (intent: Mutable<StoredArgumentIntent>) => void) => {
    const intent = JSON.parse(JSON.stringify(captured.intent));
    change(intent);
    expect(reconstructArgument(fixture.kind, input, intent, createArgumentOperation()).status).not.toBe('published');
  };
  mutate((intent) => {
    intent.nodes[intent.root.producer].revision++;
  });
  mutate((intent) => {
    intent.nodes[intent.root.producer].outputs.push({ kind: 'length-sq', segment: ['A', 'B'] });
  });
  mutate((intent) => {
    const node = intent.nodes.find((node) => node.premises.length > 1)!;
    expect(node).toBeDefined();
    [node.premises[0], node.premises[1]] = [node.premises[1], node.premises[0]];
  });
  const changed = fixture.input();
  changed.scene!.template!.params.a = '7';
  expect(reconstructArgument(fixture.kind, changed, captured.intent, createArgumentOperation()).status).not.toBe('published');
});

it('refuses an unrelated selected trace carrier and a different request route after fresh proof replay', () => {
  const input = reviewedTraceInput('supplement1-box-plane-cm-b1d').input;
  const published = solve('segment-plane-length', input),
    captured = captureArgument('segment-plane-length', input, published, createArgumentOperation());
  if (captured.status !== 'ready') throw Error(captured.reason);
  const intent = { ...captured.intent, selectedRoute: { kind: 'traces' as const, sections: [['A', 'B', 'C']] } };
  expect(reconstructArgument('segment-plane-length', input, intent, createArgumentOperation()).status).toBe('invalid');
  expect(
    reconstructArgument(
      'segment-plane-length',
      { ...input, route: { kind: 'traces', sections: [] } },
      captured.intent,
      createArgumentOperation(),
    ),
  ).toMatchObject({ status: 'stale', reason: 'route' });
});

it('reopens the exact selected section through the continuing Explorer owner and common publisher without discovery', () => {
  const input = { ...libraryInput(findLibraryTask('supplement1-cube-kind-a1bc1')!).input, method: 'synthetic' as const };
  const published = solve('section-kind', input),
    captured = captureArgument('section-kind', input, published, createArgumentOperation());
  if (captured.status !== 'ready' || !published.ok || published.diagnostics?.kind !== 'semantic-proof')
    throw Error('Missing selected section');
  const stored = {
    version: 'guided-solution-exploration-v1' as const,
    profile: 'checked-school-proof-v1' as const,
    actions: 'school-proof-moves-v2' as const,
    method: 'synthetic' as const,
    history: [],
    argument: JSON.parse(JSON.stringify(captured.intent)),
  };
  vi.spyOn(incrementalSearch, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('No selected theorem rediscovery');
  });
  const execute = createExplorationExecutor(),
    binding = { key: 'selected-section-common-owner', epoch: 1 };
  let response: ExplorationResponse = execute({
    type: 'create',
    ...binding,
    sequence: 1,
    request: { key: binding.key, locale: 'ru', kind: 'section-kind', input: structuredClone(input), constraints: { method: 'synthetic' } },
    selected: stored,
    resume: [],
  });
  for (let slice = 0; slice < 8 && response.type === 'view' && response.view.status === 'pending'; slice++)
    response = execute({ type: 'advance', ...binding, sequence: slice + 2, session: response.view.binding.session });
  expect(response.type, response.type === 'view' ? '' : JSON.stringify(response)).toBe('view');
  if (response.type !== 'view') throw Error(JSON.stringify(response));
  expect(response.restoring).toBe(false);
  expect(response.restoredSelection?.solution).toEqual(published.solution);
  expect(proofSemanticSignature(response.restoredSelection!.evidence.proof)).toBe(proofSemanticSignature(published.diagnostics.proof));
});
